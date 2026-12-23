const axios = require("axios");
const jwt = require("jsonwebtoken");
const db = require("../db");
const { getKpiRuleStart } = require("./order.service");

const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || "http://127.0.0.1:3001";
const STORE_SERVICE_URL = process.env.STORE_SERVICE_URL || "http://127.0.0.1:3005";

// Chốt ca lúc 17:00. Ca của ngày D gồm các đơn hoàn thành trong [D-1 17:00, D 17:00);
// phiếu ngày D chỉ được lập sau 17:00 ngày D, nên danh sách đơn của ca không còn thay đổi.
const SHIFT_CLOSE_TIME = "17:00:00";
// Hạn gửi phiếu ngày D: 12:00 trưa ngày D+1. Gửi lần đầu sau hạn vẫn được nhận nhưng phiếu
// bị gắn nhãn "Gửi muộn" và ngày đó không được tính KPI quản lý (KPI nhân viên vẫn tính khi duyệt).
const REPORT_DEADLINE_TIME = "12:00:00";
const NOTE_MAX_LENGTH = 2000;
const REASON_MAX_LENGTH = 500;

function reportError(message, statusCode, code) {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (code) error.code = code;
  return error;
}

function wrapMissingTables(error) {
  if (error && (error.code === "ER_NO_SUCH_TABLE" || error.code === "ER_BAD_FIELD_ERROR")) {
    return reportError("Chưa cài đặt chức năng báo cáo chốt ca (thiếu migration add_daily_shift_reports.sql).", 503);
  }
  return error;
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function previousDate(value) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function nextDate(value) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function shiftWindow(reportDate) {
  return {
    start: `${previousDate(reportDate)} ${SHIFT_CLOSE_TIME}`,
    end: `${reportDate} ${SHIFT_CLOSE_TIME}`,
  };
}

function reportDeadline(reportDate) {
  return `${nextDate(reportDate)} ${REPORT_DEADLINE_TIME}`;
}

// Phiếu gửi muộn: lần gửi đầu tiên sau hạn (thời gian dạng "YYYY-MM-DD HH:mm:ss" so sánh được theo chuỗi).
function isLateSubmission(reportDate, firstSubmittedAt) {
  return Boolean(firstSubmittedAt) && String(firstSubmittedAt) > reportDeadline(reportDate);
}

// Các ngày đã chốt ca trong [fromDate, toDate], mới nhất trước.
function closedDatesBetween(fromDate, toDate, clock, limit = Infinity) {
  const shiftClosed = clock.now_text >= `${clock.today} ${SHIFT_CLOSE_TIME}`;
  const lastClosed = shiftClosed ? clock.today : previousDate(clock.today);
  const dates = [];
  let date = toDate && toDate < lastClosed ? toDate : lastClosed;
  while (date >= fromDate && dates.length < limit) {
    dates.push(date);
    date = previousDate(date);
  }
  return dates;
}

function formatLocalDateTime(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function managerStoreId(user) {
  const storeId = Number(user.store_id);
  if (!Number.isInteger(storeId) || storeId <= 0) {
    throw reportError("Tài khoản quản lý chưa được phân công cửa hàng.", 403);
  }
  return storeId;
}

async function writeAudit(connection, user, action, reportId, storeId, metadata) {
  await connection.query(
    `INSERT INTO audit_logs
      (actor_id, actor_role, action, entity_type, entity_id, store_id, metadata)
     VALUES (?, ?, ?, 'daily_report', ?, ?, ?)`,
    [Number(user.id), user.role, action, String(reportId), Number(storeId), JSON.stringify(metadata || {})],
  );
}

// Danh sách id nhân viên (role staff) của cửa hàng, lấy từ auth-service bằng token nội bộ
// mang quyền của quản lý đang lập phiếu. Dùng để ghi KPI cho người bán trực tiếp.
function internalToken(user, storeId) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw reportError("JWT_SECRET is required for internal requests", 500);
  return jwt.sign(
    {
      id: Number(user.id),
      role: user.role,
      store_id: storeId === null || storeId === undefined ? null : Number(storeId),
      service: "order-service",
    },
    secret,
    { expiresIn: "2m" },
  );
}

async function storeStaffIds(user, storeId) {
  const token = internalToken(user, storeId);
  try {
    const response = await axios.get(`${AUTH_SERVICE_URL}/auth/employees`, {
      params: { store_id: Number(storeId) },
      timeout: 5000,
      headers: { Authorization: `Bearer ${token}` },
    });
    const employees = Array.isArray(response.data?.employees) ? response.data.employees : [];
    return new Set(employees.filter((employee) => employee.role === "staff").map((employee) => Number(employee.id)));
  } catch (error) {
    throw reportError("Không thể tải danh sách nhân viên để ghi KPI. Vui lòng thử lại sau.", 502);
  }
}

// Cửa hàng trong phạm vi xem (đang hoạt động) lấy từ store-service: quản lý chỉ cửa hàng mình,
// Admin một cửa hàng hoặc tất cả. created_date dùng để không tính các ngày trước khi mở cửa hàng.
async function scopeStores(user, storeId) {
  const headers = { Authorization: `Bearer ${internalToken(user, user.store_id)}` };
  let rows;
  try {
    if (storeId) {
      const response = await axios.get(`${STORE_SERVICE_URL}/stores/${Number(storeId)}`, { timeout: 5000, headers });
      rows = response.data ? [response.data] : [];
    } else {
      const response = await axios.get(`${STORE_SERVICE_URL}/stores`, { params: { page: 1, limit: 100 }, timeout: 5000, headers });
      rows = Array.isArray(response.data) ? response.data : [];
    }
  } catch (error) {
    if (error.response?.status === 404) return [];
    throw reportError("Không thể tải danh sách cửa hàng. Vui lòng thử lại sau.", 502);
  }
  return rows
    .filter((store) => store && Number(store.id) > 0 && !Number(store.is_deleted))
    .map((store) => ({
      id: Number(store.id),
      name: store.name || `Cửa hàng #${store.id}`,
      created_date: formatLocalDateTime(store.created_at)?.slice(0, 10) || null,
    }));
}

function scopeStoreId(user, storeId) {
  if (user.role === "manager") return managerStoreId(user);
  return storeId || null;
}

// Người được ghi KPI của một đơn: người tạo đơn nếu là nhân viên (người bán trực tiếp),
// ngược lại (quản lý/Admin tạo đơn) là người hoàn thành.
function creditedEmployee(createdBy, completedBy, staffIds) {
  if (createdBy !== null && staffIds.has(Number(createdBy))) return Number(createdBy);
  return completedBy === null ? null : Number(completedBy);
}

async function databaseNow(connection) {
  const [rows] = await connection.query(
    "SELECT DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s') AS now_text, DATE_FORMAT(NOW(), '%Y-%m-%d') AS today",
  );
  return rows[0];
}

// Tổng hợp đơn của một ca: đơn hoàn thành (kèm cờ ngoại lệ), số đơn hủy và đơn còn treo.
async function collectShift(connection, storeId, reportDate, kpiRuleStart, staffIds) {
  const window = shiftWindow(reportDate);
  const [orders] = await connection.query(
    `SELECT id, created_by, completed_by, total_price, completed_at, approved_at, created_at
       FROM orders
      WHERE store_id = ? AND is_deleted = 0 AND status = 'completed'
        AND completed_at >= ? AND completed_at < ?
      ORDER BY completed_at ASC, id ASC`,
    [storeId, window.start, window.end],
  );
  const [[cancelled]] = await connection.query(
    `SELECT COUNT(*) AS count FROM orders
      WHERE store_id = ? AND LOWER(status) IN ('cancelled', 'canceled')
        AND deleted_at >= ? AND deleted_at < ?`,
    [storeId, window.start, window.end],
  );
  const [[open]] = await connection.query(
    `SELECT COUNT(*) AS count FROM orders
      WHERE store_id = ? AND is_deleted = 0 AND status IN ('pending', 'pending_approval')
        AND created_at < ?`,
    [storeId, window.end],
  );
  const ruleStart = kpiRuleStart ? new Date(kpiRuleStart).getTime() : null;
  const items = orders.map((order) => {
    const createdBy = order.created_by === null ? null : Number(order.created_by);
    const completedBy = order.completed_by === null ? null : Number(order.completed_by);
    // Đơn tạo trước mốc áp dụng: KPI đã tính theo quy tắc cũ, phiếu chỉ ghi nhận doanh thu.
    const legacyRule = ruleStart !== null && new Date(order.created_at).getTime() < ruleStart;
    return {
      order_id: Number(order.id),
      created_by: createdBy,
      completed_by: completedBy,
      credited_to: creditedEmployee(createdBy, completedBy, staffIds),
      total_price: Number(order.total_price),
      completed_at: order.completed_at,
      // Đơn ngoại lệ: được tạo theo quy tắc mới và đã phải qua bước duyệt.
      requires_approval: Boolean(order.approved_at) && !legacyRule,
      legacy_rule: legacyRule,
    };
  });
  return {
    window,
    items,
    summary: {
      order_count: items.length,
      total_revenue: items.reduce((sum, item) => sum + item.total_price, 0),
      exception_count: items.filter((item) => item.requires_approval).length,
      cancelled_count: Number(cancelled.count) || 0,
      open_count: Number(open.count) || 0,
    },
  };
}

function itemPayload(item) {
  return {
    order_id: Number(item.order_id),
    created_by: item.created_by === null ? null : Number(item.created_by),
    completed_by: item.completed_by === null ? null : Number(item.completed_by),
    total_price: Number(item.total_price),
    completed_at: formatLocalDateTime(item.completed_at),
    requires_approval: Boolean(Number(item.requires_approval)),
    included: item.included === undefined ? true : Boolean(Number(item.included)),
    credited_to: item.credited_to === null || item.credited_to === undefined
      ? (item.completed_by === null ? null : Number(item.completed_by))
      : Number(item.credited_to),
    legacy_rule: Boolean(Number(item.legacy_rule || 0)),
  };
}

const REPORT_COLUMNS = `id, store_id, DATE_FORMAT(report_date, '%Y-%m-%d') AS report_date,
  DATE_FORMAT(period_start, '%Y-%m-%d %H:%i:%s') AS period_start,
  DATE_FORMAT(period_end, '%Y-%m-%d %H:%i:%s') AS period_end,
  status, order_count, total_revenue, exception_count, cancelled_count, open_count,
  manager_note, submitted_by, DATE_FORMAT(submitted_at, '%Y-%m-%d %H:%i:%s') AS submitted_at,
  DATE_FORMAT(COALESCE(first_submitted_at, submitted_at), '%Y-%m-%d %H:%i:%s') AS first_submitted_at,
  reviewed_by, DATE_FORMAT(reviewed_at, '%Y-%m-%d %H:%i:%s') AS reviewed_at, reject_reason,
  rating, rating_comment, rated_by, DATE_FORMAT(rated_at, '%Y-%m-%d %H:%i:%s') AS rated_at`;

function reportPayload(row) {
  const late = isLateSubmission(row.report_date, row.first_submitted_at || row.submitted_at);
  return {
    id: Number(row.id),
    store_id: Number(row.store_id),
    report_date: row.report_date,
    period_start: row.period_start,
    period_end: row.period_end,
    status: row.status,
    order_count: Number(row.order_count),
    total_revenue: Number(row.total_revenue),
    exception_count: Number(row.exception_count),
    cancelled_count: Number(row.cancelled_count),
    open_count: Number(row.open_count),
    manager_note: row.manager_note,
    submitted_by: Number(row.submitted_by),
    submitted_at: row.submitted_at,
    reviewed_by: row.reviewed_by === null ? null : Number(row.reviewed_by),
    reviewed_at: row.reviewed_at,
    reject_reason: row.reject_reason,
    rating: row.rating === null ? null : Number(row.rating),
    rating_comment: row.rating_comment,
    rated_by: row.rated_by === null ? null : Number(row.rated_by),
    rated_at: row.rated_at,
    first_submitted_at: row.first_submitted_at || row.submitted_at,
    deadline: reportDeadline(row.report_date),
    late,
    // KPI nhân viên của các đơn trong phiếu chỉ được tính khi Admin duyệt.
    kpi_counted: row.status === "approved",
    // KPI quản lý: ngày có phiếu được duyệt và gửi đúng hạn.
    manager_kpi_counted: row.status === "approved" && !late,
  };
}

// Đơn được cộng KPI theo phiếu: còn tick và không thuộc quy tắc cũ.
function countsForKpi(item) {
  return item.included && !item.legacy_rule;
}

function employeeBreakdown(items) {
  const byEmployee = new Map();
  for (const item of items) {
    const key = item.credited_to === null ? "unknown" : String(item.credited_to);
    const entry = byEmployee.get(key) || {
      employee_id: item.credited_to,
      order_count: 0,
      revenue: 0,
      kpi_orders: 0,
    };
    entry.order_count += 1;
    entry.revenue += item.total_price;
    if (countsForKpi(item)) entry.kpi_orders += 1;
    byEmployee.set(key, entry);
  }
  return [...byEmployee.values()].sort((a, b) => b.order_count - a.order_count
    || Number(a.employee_id) - Number(b.employee_id));
}

function assertCanReadReport(user, report) {
  if (user.role === "admin") return;
  if (user.role === "manager" && Number(report.store_id) === Number(user.store_id)) return;
  throw reportError("Forbidden", 403);
}

async function loadReport(connection, reportId, lock = false) {
  const [rows] = await connection.query(
    `SELECT ${REPORT_COLUMNS} FROM daily_reports WHERE id = ?${lock ? " FOR UPDATE" : ""}`,
    [reportId],
  );
  if (!rows.length) throw reportError("Không tìm thấy báo cáo chốt ca.", 404);
  return rows[0];
}

async function loadItems(connection, reportId) {
  const [rows] = await connection.query(
    `SELECT order_id, created_by, completed_by, total_price, completed_at, requires_approval, included,
            credited_to, legacy_rule
       FROM daily_report_orders WHERE report_id = ? ORDER BY completed_at ASC, order_id ASC`,
    [reportId],
  );
  return rows.map(itemPayload);
}

async function reportDetail(connection, reportId) {
  const report = reportPayload(await loadReport(connection, reportId));
  const items = await loadItems(connection, reportId);
  return {
    ...report,
    kpi_order_count: items.filter(countsForKpi).length,
    items,
    employees: employeeBreakdown(items),
  };
}

exports.shiftWindow = shiftWindow;

// Xem trước phiếu của ngày được chọn (chỉ quản lý của cửa hàng).
exports.preview = async (user, reportDate) => {
  if (!validDate(reportDate)) throw reportError("Ngày báo cáo không hợp lệ (YYYY-MM-DD).", 400);
  const storeId = managerStoreId(user);
  try {
    const kpiRuleStart = await getKpiRuleStart();
    if (!kpiRuleStart) throw reportError("Chưa cài đặt chức năng báo cáo chốt ca (thiếu migration add_daily_shift_reports.sql).", 503);
    const clock = await databaseNow(db);
    const staffIds = await storeStaffIds(user, storeId);
    const shift = await collectShift(db, storeId, reportDate, kpiRuleStart, staffIds);
    const [existingRows] = await db.query(
      `SELECT id, status, reject_reason,
              DATE_FORMAT(COALESCE(first_submitted_at, submitted_at), '%Y-%m-%d %H:%i:%s') AS first_submitted_at
         FROM daily_reports WHERE store_id = ? AND report_date = ?`,
      [storeId, reportDate],
    );
    const existing = existingRows[0] || null;
    const firstReportDate = formatLocalDateTime(kpiRuleStart).slice(0, 10);
    let blockReason = null;
    if (reportDate < firstReportDate) {
      blockReason = `Chỉ lập báo cáo từ ngày áp dụng quy trình chốt ca (${firstReportDate}).`;
    } else if (clock.now_text < shift.window.end) {
      blockReason = `Chưa đến giờ chốt ca (17:00 ngày ${reportDate}).`;
    } else if (existing && existing.status !== "rejected") {
      blockReason = existing.status === "approved"
        ? "Báo cáo ngày này đã được Admin duyệt."
        : "Báo cáo ngày này đã gửi và đang chờ Admin duyệt.";
    }
    const items = shift.items.map((item) => itemPayload({ ...item, included: 1 }));
    const deadline = reportDeadline(reportDate);
    // Gửi lại phiếu bị từ chối giữ mốc lần gửi đầu; phiếu mới gửi sau hạn thì bị gắn "Gửi muộn".
    const late = existing ? isLateSubmission(reportDate, existing.first_submitted_at) : clock.now_text > deadline;
    return {
      store_id: storeId,
      report_date: reportDate,
      period_start: shift.window.start,
      period_end: shift.window.end,
      now: clock.now_text,
      today: clock.today,
      first_report_date: firstReportDate,
      deadline,
      late,
      can_submit: blockReason === null,
      block_reason: blockReason,
      existing: existing
        ? { id: Number(existing.id), status: existing.status, reject_reason: existing.reject_reason }
        : null,
      ...shift.summary,
      items,
      employees: employeeBreakdown(items),
    };
  } catch (error) {
    throw wrapMissingTables(error);
  }
};

// Quản lý gửi phiếu; phiếu bị từ chối được gửi lại (lập lại danh sách đơn và ghi chú mới).
exports.submit = async (user, { reportDate, managerNote }) => {
  if (!validDate(reportDate)) throw reportError("Ngày báo cáo không hợp lệ (YYYY-MM-DD).", 400);
  const note = typeof managerNote === "string" ? managerNote.trim() : "";
  if (!note) throw reportError("Vui lòng nhập tình trạng báo cáo.", 400);
  if (note.length > NOTE_MAX_LENGTH) throw reportError(`Tình trạng báo cáo tối đa ${NOTE_MAX_LENGTH} ký tự.`, 400);
  const storeId = managerStoreId(user);

  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    const kpiRuleStart = await getKpiRuleStart();
    if (!kpiRuleStart) throw reportError("Chưa cài đặt chức năng báo cáo chốt ca (thiếu migration add_daily_shift_reports.sql).", 503);
    // Gọi auth-service trước khi mở transaction để không giữ khóa trong lúc gọi mạng.
    const staffIds = await storeStaffIds(user, storeId);
    await connection.beginTransaction();
    transactionStarted = true;
    const clock = await databaseNow(connection);
    const window = shiftWindow(reportDate);
    const firstReportDate = formatLocalDateTime(kpiRuleStart).slice(0, 10);
    if (reportDate < firstReportDate) {
      throw reportError(`Chỉ lập báo cáo từ ngày áp dụng quy trình chốt ca (${firstReportDate}).`, 409);
    }
    if (clock.now_text < window.end) {
      throw reportError(`Chưa đến giờ chốt ca (17:00 ngày ${reportDate}).`, 409, "SHIFT_NOT_CLOSED");
    }
    const [existingRows] = await connection.query(
      "SELECT id, status FROM daily_reports WHERE store_id = ? AND report_date = ? FOR UPDATE",
      [storeId, reportDate],
    );
    const existing = existingRows[0] || null;
    if (existing && existing.status !== "rejected") {
      throw reportError(existing.status === "approved"
        ? "Báo cáo ngày này đã được Admin duyệt."
        : "Báo cáo ngày này đã gửi và đang chờ Admin duyệt.", 409, "REPORT_EXISTS");
    }

    const shift = await collectShift(connection, storeId, reportDate, kpiRuleStart, staffIds);
    const values = [
      shift.summary.order_count,
      shift.summary.total_revenue,
      shift.summary.exception_count,
      shift.summary.cancelled_count,
      shift.summary.open_count,
      note,
      Number(user.id),
    ];
    let reportId;
    if (existing) {
      reportId = Number(existing.id);
      await connection.query(
        `UPDATE daily_reports
            SET status = 'submitted', order_count = ?, total_revenue = ?, exception_count = ?,
                cancelled_count = ?, open_count = ?, manager_note = ?, submitted_by = ?,
                first_submitted_at = COALESCE(first_submitted_at, submitted_at), submitted_at = NOW(),
                reviewed_by = NULL, reviewed_at = NULL, reject_reason = NULL,
                rating = NULL, rating_comment = NULL, rated_by = NULL, rated_at = NULL
          WHERE id = ?`,
        [...values, reportId],
      );
      await connection.query("DELETE FROM daily_report_orders WHERE report_id = ?", [reportId]);
    } else {
      const [result] = await connection.query(
        `INSERT INTO daily_reports
          (store_id, report_date, period_start, period_end, status, order_count, total_revenue,
           exception_count, cancelled_count, open_count, manager_note, submitted_by, submitted_at, first_submitted_at)
         VALUES (?, ?, ?, ?, 'submitted', ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [storeId, reportDate, window.start, window.end, ...values],
      );
      reportId = Number(result.insertId);
    }
    if (shift.items.length) {
      await connection.query(
        `INSERT INTO daily_report_orders
          (report_id, order_id, store_id, created_by, completed_by, total_price, completed_at, requires_approval, included,
           credited_to, legacy_rule)
         VALUES ?`,
        [shift.items.map((item) => [
          reportId,
          item.order_id,
          storeId,
          item.created_by,
          item.completed_by,
          item.total_price,
          item.completed_at,
          item.requires_approval ? 1 : 0,
          1,
          item.credited_to,
          item.legacy_rule ? 1 : 0,
        ])],
      );
    }
    await writeAudit(connection, user, existing ? "daily_report.resubmit" : "daily_report.submit", reportId, storeId, {
      report_date: reportDate,
      order_count: shift.summary.order_count,
      total_revenue: shift.summary.total_revenue,
      late: reportPayload((await loadReport(connection, reportId))).late,
    });
    await connection.commit();
    transactionStarted = false;
    return reportDetail(db, reportId);
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    // Hai quản lý cùng cửa hàng gửi phiếu cùng ngày đồng thời: UNIQUE(store_id, report_date) chặn bản thứ hai.
    if (error && error.code === "ER_DUP_ENTRY") {
      throw reportError("Báo cáo ngày này vừa được gửi bởi quản lý khác của cửa hàng.", 409, "REPORT_EXISTS");
    }
    throw wrapMissingTables(error);
  } finally {
    connection.release();
  }
};

function monthRange(month) {
  const from = `${month}-01`;
  const [year, monthNumber] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
  return { from, to: last };
}

async function firstReportDateOf() {
  const kpiRuleStart = await getKpiRuleStart();
  return kpiRuleStart ? formatLocalDateTime(kpiRuleStart).slice(0, 10) : null;
}

// Ngày cửa hàng phải nộp phiếu trong [fromDate, toDate]: đã chốt ca, từ ngày áp dụng quy trình
// và từ ngày mở cửa hàng.
function requiredDates(store, firstReportDate, fromDate, toDate, clock, limit) {
  const starts = [firstReportDate, fromDate, store.created_date].filter(Boolean).sort();
  return closedDatesBetween(starts[starts.length - 1], toDate, clock, limit);
}

// Ngày đã chốt ca mà cửa hàng chưa gửi phiếu (phiếu bị từ chối thuộc trạng thái "Bị từ chối").
// overdue = đã qua hạn 12:00 hôm sau.
function missingFromReports(stores, reportKeys, { firstReportDate, fromDate, toDate, clock, limitPerStore }) {
  const missing = [];
  for (const store of stores) {
    for (const date of requiredDates(store, firstReportDate, fromDate, toDate, clock, limitPerStore)) {
      if (reportKeys.has(`${store.id}|${date}`)) continue;
      const deadline = reportDeadline(date);
      missing.push({
        store_id: store.id,
        store_name: store.name,
        report_date: date,
        deadline,
        overdue: clock.now_text > deadline,
      });
    }
  }
  return missing.sort((a, b) => (a.report_date < b.report_date ? 1 : a.report_date > b.report_date ? -1 : a.store_id - b.store_id));
}

async function missingReports(user, storeId, { fromDate = null, toDate = null, limitPerStore = Infinity } = {}) {
  const firstReportDate = await firstReportDateOf();
  if (!firstReportDate) return [];
  const stores = await scopeStores(user, scopeStoreId(user, storeId));
  if (!stores.length) return [];
  const clock = await databaseNow(db);
  const lowest = [firstReportDate, fromDate].filter(Boolean).sort().pop();
  const [rows] = await db.query(
    `SELECT store_id, DATE_FORMAT(report_date, '%Y-%m-%d') AS report_date
       FROM daily_reports WHERE store_id IN (?) AND report_date >= ?${toDate ? " AND report_date <= ?" : ""}`,
    [stores.map((store) => store.id), lowest, ...(toDate ? [toDate] : [])],
  );
  const reportKeys = new Set(rows.map((row) => `${Number(row.store_id)}|${row.report_date}`));
  return missingFromReports(stores, reportKeys, { firstReportDate, fromDate, toDate, clock, limitPerStore });
}

const MISSING_LIST_LIMIT = 400;

exports.list = async (user, { storeId, status, month }) => {
  const range = month ? monthRange(month) : null;
  try {
    if (status === "missing") {
      const missing = await missingReports(user, storeId, { fromDate: range?.from || null, toDate: range?.to || null });
      return { reports: [], missing: missing.slice(0, MISSING_LIST_LIMIT), missing_count: missing.length, manager_kpi: [] };
    }

    const conditions = [];
    const params = [];
    if (user.role === "manager") {
      conditions.push("store_id = ?");
      params.push(managerStoreId(user));
    } else if (storeId !== null && storeId !== undefined) {
      conditions.push("store_id = ?");
      params.push(storeId);
    }
    if (status) {
      conditions.push("status = ?");
      params.push(status);
    }
    if (range) {
      conditions.push("report_date >= ?", "report_date <= ?");
      params.push(range.from, range.to);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const [rows] = await db.query(
      `SELECT ${REPORT_COLUMNS} FROM daily_reports ${where} ORDER BY report_date DESC, id DESC LIMIT 400`,
      params,
    );
    const reports = rows.map(reportPayload);
    // KPI quản lý theo bộ lọc hiện tại: ngày có phiếu được duyệt và gửi đúng hạn.
    const managerKpi = new Map();
    for (const report of reports) {
      const entry = managerKpi.get(report.submitted_by) || { manager_id: report.submitted_by, kpi_days: 0, approved_days: 0, late_days: 0 };
      if (report.kpi_counted) entry.approved_days += 1;
      if (report.manager_kpi_counted) entry.kpi_days += 1;
      if (report.late) entry.late_days += 1;
      managerKpi.set(report.submitted_by, entry);
    }
    // Số ngày chưa gửi trong cùng phạm vi để hiện gợi ý trên màn danh sách; lỗi tải cửa hàng không chặn danh sách.
    let missingCount = null;
    try {
      missingCount = (await missingReports(user, storeId, { fromDate: range?.from || null, toDate: range?.to || null })).length;
    } catch (error) {
      missingCount = null;
    }
    return {
      reports,
      missing_count: missingCount,
      manager_kpi: [...managerKpi.values()].filter((entry) => entry.approved_days || entry.late_days || entry.kpi_days),
    };
  } catch (error) {
    throw wrapMissingTables(error);
  }
};

// ---------- KPI quản lý theo tháng ----------
function emptyKpiTotals() {
  return {
    required_days: 0,
    submitted_days: 0,
    on_time_days: 0,
    late_days: 0,
    missing_days: 0,
    overdue_missing_days: 0,
    pending_days: 0,
    approved_days: 0,
    rejected_days: 0,
    kpi_days: 0,
    rating_total: 0,
    rated_days: 0,
  };
}

function addReportToTotals(totals, report) {
  totals.submitted_days += 1;
  if (report.late) totals.late_days += 1;
  else totals.on_time_days += 1;
  if (report.status === "submitted") totals.pending_days += 1;
  if (report.status === "approved") totals.approved_days += 1;
  if (report.status === "rejected") totals.rejected_days += 1;
  if (report.manager_kpi_counted) totals.kpi_days += 1;
  if (report.rating) {
    totals.rating_total += report.rating;
    totals.rated_days += 1;
  }
}

function kpiRate(kpiDays, requiredDays) {
  return requiredDays ? Math.round((kpiDays / requiredDays) * 1000) / 10 : null;
}

function finishTotals(totals) {
  const { rating_total: ratingTotal, ...rest } = totals;
  return {
    ...rest,
    average_rating: totals.rated_days ? Math.round((ratingTotal / totals.rated_days) * 10) / 10 : null,
    // Tỉ lệ ngày đạt KPI quản lý trên số ngày phải nộp phiếu.
    kpi_rate: kpiRate(totals.kpi_days, totals.required_days),
  };
}

// Tổng hợp KPI quản lý trong [fromDate, toDate] cho từng cửa hàng và từng quản lý (người gửi phiếu).
function summarizeKpi({ stores, reports, firstReportDate, fromDate, toDate, clock }) {
  const reportKeys = new Set(reports.map((report) => `${report.store_id}|${report.report_date}`));
  const result = [];
  for (const store of stores) {
    const totals = emptyKpiTotals();
    const required = firstReportDate ? requiredDates(store, firstReportDate, fromDate, toDate, clock) : [];
    totals.required_days = required.length;
    for (const date of required) {
      if (reportKeys.has(`${store.id}|${date}`)) continue;
      totals.missing_days += 1;
      if (clock.now_text > reportDeadline(date)) totals.overdue_missing_days += 1;
    }
    const managers = new Map();
    for (const report of reports) {
      if (report.store_id !== store.id || report.report_date < fromDate || report.report_date > toDate) continue;
      addReportToTotals(totals, report);
      const managerTotals = managers.get(report.submitted_by) || emptyKpiTotals();
      addReportToTotals(managerTotals, report);
      managers.set(report.submitted_by, managerTotals);
    }
    result.push({
      store_id: store.id,
      store_name: store.name,
      ...finishTotals(totals),
      managers: [...managers.entries()]
        .map(([managerId, managerTotals]) => {
          // Tỉ lệ riêng của quản lý: ngày tính KPI / ngày phải nộp của cửa hàng họ gửi phiếu.
          const { required_days: _required, missing_days: _missing, overdue_missing_days: _overdue, kpi_rate: _rate, ...rest } = finishTotals(managerTotals);
          return { manager_id: managerId, ...rest, required_days: totals.required_days, kpi_rate: kpiRate(rest.kpi_days, totals.required_days) };
        })
        .sort((a, b) => b.kpi_days - a.kpi_days || a.manager_id - b.manager_id),
    });
  }
  return result;
}

function combineStoreTotals(storeRows) {
  const totals = emptyKpiTotals();
  for (const row of storeRows) {
    for (const key of Object.keys(totals)) {
      if (key === "rating_total") totals.rating_total += (row.average_rating || 0) * row.rated_days;
      else totals[key] += row[key] || 0;
    }
  }
  return finishTotals(totals);
}

async function loadKpiData(user, storeId, fromDate, toDate) {
  const firstReportDate = await firstReportDateOf();
  if (!firstReportDate) throw reportError("Chưa cài đặt chức năng báo cáo chốt ca (thiếu migration add_daily_shift_reports.sql).", 503);
  const stores = await scopeStores(user, scopeStoreId(user, storeId));
  const clock = await databaseNow(db);
  if (!stores.length) return { stores, reports: [], firstReportDate, clock };
  const [rows] = await db.query(
    `SELECT ${REPORT_COLUMNS} FROM daily_reports
      WHERE store_id IN (?) AND report_date >= ? AND report_date <= ?`,
    [stores.map((store) => store.id), fromDate, toDate],
  );
  return { stores, reports: rows.map(reportPayload), firstReportDate, clock };
}

const KPI_RULE = {
  shift_close_time: SHIFT_CLOSE_TIME.slice(0, 5),
  deadline_time: REPORT_DEADLINE_TIME.slice(0, 5),
  description: "Ngày tính KPI quản lý = ngày có phiếu được Admin duyệt và gửi trước 12:00 hôm sau.",
};

// KPI quản lý của một tháng (Admin: mọi cửa hàng hoặc một cửa hàng; quản lý: cửa hàng mình).
exports.managerKpi = async (user, { storeId, month }) => {
  const range = monthRange(month);
  try {
    const data = await loadKpiData(user, storeId, range.from, range.to);
    const stores = summarizeKpi({ ...data, fromDate: range.from, toDate: range.to });
    return { month, rule: KPI_RULE, now: data.clock.now_text, totals: combineStoreTotals(stores), stores };
  } catch (error) {
    throw wrapMissingTables(error);
  }
};

function recentMonths(today, count) {
  const [year, month] = today.split("-").map(Number);
  const months = [];
  for (let index = 0; index < count; index += 1) {
    const date = new Date(Date.UTC(year, month - 1 - index, 1));
    months.push(date.toISOString().slice(0, 7));
  }
  return months;
}

// Lịch sử KPI quản lý theo tháng (mới nhất trước), mỗi tháng kèm số liệu từng quản lý.
exports.managerKpiHistory = async (user, { storeId, months, toMonth }) => {
  try {
    const clock = await databaseNow(db);
    const endMonth = toMonth && toMonth < clock.today.slice(0, 7) ? toMonth : clock.today.slice(0, 7);
    const list = recentMonths(`${endMonth}-01`, months);
    const fromDate = monthRange(list[list.length - 1]).from;
    const toDate = monthRange(list[0]).to;
    const data = await loadKpiData(user, storeId, fromDate, toDate);
    const history = list.map((month) => {
      const range = monthRange(month);
      const stores = summarizeKpi({ ...data, fromDate: range.from, toDate: range.to });
      const managers = new Map();
      for (const store of stores) {
        for (const manager of store.managers) {
          const entry = managers.get(manager.manager_id) || { manager_id: manager.manager_id, store_ids: [], required_days: 0, submitted_days: 0, on_time_days: 0, late_days: 0, approved_days: 0, kpi_days: 0 };
          entry.store_ids.push(store.store_id);
          for (const key of ["required_days", "submitted_days", "on_time_days", "late_days", "approved_days", "kpi_days"]) entry[key] += manager[key];
          entry.kpi_rate = kpiRate(entry.kpi_days, entry.required_days);
          managers.set(manager.manager_id, entry);
        }
      }
      return {
        month,
        ...combineStoreTotals(stores),
        managers: [...managers.values()].sort((a, b) => b.kpi_days - a.kpi_days || a.manager_id - b.manager_id),
      };
    }).filter((entry) => entry.required_days || entry.submitted_days);
    return { rule: KPI_RULE, now: data.clock.now_text, months: history };
  } catch (error) {
    throw wrapMissingTables(error);
  }
};

exports.detail = async (user, reportId) => {
  try {
    const report = await loadReport(db, reportId);
    assertCanReadReport(user, report);
    return reportDetail(db, reportId);
  } catch (error) {
    throw wrapMissingTables(error);
  }
};

async function adminReview(user, reportId, action, apply) {
  if (user.role !== "admin") throw reportError("Chỉ Admin duyệt báo cáo chốt ca.", 403);
  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const report = await loadReport(connection, reportId, true);
    const metadata = await apply(connection, report);
    await connection.query(
      "INSERT INTO daily_report_notifications (report_id, store_id, event, actor_id) VALUES (?, ?, ?, ?)",
      [reportId, Number(report.store_id), action, Number(user.id)],
    );
    await writeAudit(connection, user, `daily_report.${action === "approved" ? "approve" : action === "rejected" ? "reject" : "rate"}`, reportId, report.store_id, {
      report_date: report.report_date,
      ...metadata,
    });
    await connection.commit();
    transactionStarted = false;
    return reportDetail(db, reportId);
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw wrapMissingTables(error);
  } finally {
    connection.release();
  }
}

// Duyệt phiếu: mọi đơn được tick sẵn; đơn Admin bỏ tick không được tính KPI.
exports.approve = (user, reportId, excludedOrderIds = []) => adminReview(user, reportId, "approved", async (connection, report) => {
  if (report.status !== "submitted") {
    throw reportError(report.status === "approved" ? "Báo cáo đã được duyệt." : "Báo cáo đã bị từ chối, chờ quản lý gửi lại.", 409);
  }
  const excluded = [...new Set(excludedOrderIds.map(Number))];
  if (excluded.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw reportError("Danh sách đơn bỏ tick không hợp lệ.", 400);
  }
  if (excluded.length) {
    const [rows] = await connection.query(
      "SELECT order_id, legacy_rule FROM daily_report_orders WHERE report_id = ? AND order_id IN (?)",
      [reportId, excluded],
    );
    if (rows.length !== excluded.length) throw reportError("Có đơn bỏ tick không thuộc báo cáo này.", 400);
    if (rows.some((row) => Number(row.legacy_rule) === 1)) {
      throw reportError("Đơn tạo trước khi áp dụng quy trình chốt ca tính KPI theo quy tắc cũ, không bỏ tick được.", 400);
    }
  }
  await connection.query("UPDATE daily_report_orders SET included = 1 WHERE report_id = ?", [reportId]);
  if (excluded.length) {
    await connection.query(
      "UPDATE daily_report_orders SET included = 0 WHERE report_id = ? AND order_id IN (?)",
      [reportId, excluded],
    );
  }
  await connection.query(
    "UPDATE daily_reports SET status = 'approved', reviewed_by = ?, reviewed_at = NOW(), reject_reason = NULL WHERE id = ?",
    [Number(user.id), reportId],
  );
  return { excluded_order_ids: excluded };
});

exports.reject = (user, reportId, reason) => adminReview(user, reportId, "rejected", async (connection, report) => {
  const text = typeof reason === "string" ? reason.trim() : "";
  if (!text) throw reportError("Vui lòng nhập lý do từ chối.", 400);
  if (text.length > REASON_MAX_LENGTH) throw reportError(`Lý do từ chối tối đa ${REASON_MAX_LENGTH} ký tự.`, 400);
  if (report.status !== "submitted") {
    throw reportError(report.status === "approved" ? "Báo cáo đã được duyệt, không thể từ chối." : "Báo cáo đã bị từ chối trước đó.", 409);
  }
  await connection.query(
    "UPDATE daily_reports SET status = 'rejected', reviewed_by = ?, reviewed_at = NOW(), reject_reason = ? WHERE id = ?",
    [Number(user.id), text, reportId],
  );
  return { reason: text };
});

// Đánh giá không bắt buộc (1–5 sao, kèm nhận xét); có thể đánh giá khi phiếu đang chờ hoặc đã duyệt.
exports.rate = (user, reportId, rating, comment) => adminReview(user, reportId, "rated", async (connection, report) => {
  const stars = Number(rating);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw reportError("Đánh giá phải từ 1 đến 5 sao.", 400);
  const text = typeof comment === "string" ? comment.trim() : "";
  if (text.length > REASON_MAX_LENGTH) throw reportError(`Nhận xét tối đa ${REASON_MAX_LENGTH} ký tự.`, 400);
  if (report.status === "rejected") throw reportError("Báo cáo đã bị từ chối, không thể đánh giá.", 409);
  await connection.query(
    "UPDATE daily_reports SET rating = ?, rating_comment = ?, rated_by = ?, rated_at = NOW() WHERE id = ?",
    [stars, text || null, Number(user.id), reportId],
  );
  return { rating: stars };
});

// Thông báo trên header: Admin thấy phiếu cần duyệt; quản lý thấy phiếu đã được duyệt,
// bị từ chối hoặc được đánh giá, kèm nhắc lập phiếu khi đã qua 17:00 mà chưa gửi.
// Đơn ngoại lệ đang chờ quản lý/Admin duyệt (quản lý: cửa hàng mình; Admin: mọi cửa hàng).
const PENDING_ORDER_LIMIT = 10;

async function pendingApprovalOrders(storeId) {
  const where = storeId === null ? "" : " AND store_id = ?";
  const params = storeId === null ? [] : [storeId];
  const [[count]] = await db.query(
    `SELECT COUNT(*) AS count FROM orders WHERE is_deleted = 0 AND status = 'pending_approval'${where}`,
    params,
  );
  const [rows] = await db.query(
    `SELECT id, store_id, created_by, total_price, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at
       FROM orders WHERE is_deleted = 0 AND status = 'pending_approval'${where}
      ORDER BY created_at DESC, id DESC LIMIT ${PENDING_ORDER_LIMIT}`,
    params,
  );
  return {
    count: Number(count.count) || 0,
    items: rows.map((row) => ({
      id: Number(row.id),
      store_id: Number(row.store_id),
      created_by: row.created_by === null ? null : Number(row.created_by),
      total_price: Number(row.total_price),
      created_at: row.created_at,
    })),
  };
}

exports.notifications = async (user) => {
  try {
    if (user.role === "admin") {
      const [[count]] = await db.query("SELECT COUNT(*) AS count FROM daily_reports WHERE status = 'submitted'");
      const [rows] = await db.query(
        `SELECT ${REPORT_COLUMNS} FROM daily_reports WHERE status = 'submitted'
          ORDER BY submitted_at DESC, id DESC LIMIT 20`,
      );
      return {
        role: "admin",
        unread_count: Number(count.count) || 0,
        items: rows.map(reportPayload),
        pending_orders: await pendingApprovalOrders(null),
        // Cửa hàng đã quá hạn gửi phiếu (12:00 hôm sau) mà chưa gửi, trong REMINDER_LOOKBACK_DAYS ngày gần nhất.
        missing_reports: await overdueMissingForAdmin(user),
      };
    }

    const storeId = managerStoreId(user);
    const [[count]] = await db.query(
      "SELECT COUNT(*) AS count FROM daily_report_notifications WHERE store_id = ? AND read_at IS NULL",
      [storeId],
    );
    const [rows] = await db.query(
      `SELECT notification.id, notification.report_id, notification.event,
              DATE_FORMAT(notification.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
              notification.read_at IS NOT NULL AS is_read,
              DATE_FORMAT(report.report_date, '%Y-%m-%d') AS report_date, report.status,
              report.rating, report.rating_comment, report.reject_reason
         FROM daily_report_notifications AS notification
         JOIN daily_reports AS report ON report.id = notification.report_id
        WHERE notification.store_id = ?
        ORDER BY notification.created_at DESC, notification.id DESC LIMIT 20`,
      [storeId],
    );
    const clock = await databaseNow(db);
    const reminders = await missingReportDates(storeId, clock);
    return {
      role: "manager",
      unread_count: Number(count.count) || 0,
      // Các ngày đã chốt ca nhưng chưa gửi phiếu hoặc phiếu bị từ chối (mới nhất trước).
      shift_reminders: reminders,
      shift_reminder: reminders[0] || null,
      pending_orders: await pendingApprovalOrders(storeId),
      items: rows.map((row) => ({
        id: Number(row.id),
        report_id: Number(row.report_id),
        event: row.event,
        created_at: row.created_at,
        is_read: Number(row.is_read) === 1,
        report_date: row.report_date,
        status: row.status,
        rating: row.rating === null ? null : Number(row.rating),
        rating_comment: row.rating_comment,
        reject_reason: row.reject_reason,
      })),
    };
  } catch (error) {
    throw wrapMissingTables(error);
  }
};

// Ngày đã chốt ca (từ ngày áp dụng quy trình, tối đa REMINDER_LOOKBACK_DAYS ngày gần nhất)
// mà cửa hàng chưa gửi phiếu hoặc phiếu bị từ chối.
const REMINDER_LOOKBACK_DAYS = 31;

function reminderDates(firstReportDate, clock) {
  const shiftClosed = clock.now_text >= `${clock.today} ${SHIFT_CLOSE_TIME}`;
  const dates = [];
  let date = shiftClosed ? clock.today : previousDate(clock.today);
  while (date >= firstReportDate && dates.length < REMINDER_LOOKBACK_DAYS) {
    dates.push(date);
    date = previousDate(date);
  }
  return dates;
}

async function overdueMissingForAdmin(user) {
  try {
    const missing = await missingReports(user, null, { limitPerStore: REMINDER_LOOKBACK_DAYS });
    const overdue = missing.filter((entry) => entry.overdue);
    return { count: overdue.length, items: overdue.slice(0, 20) };
  } catch (error) {
    // Không tải được cửa hàng thì chuông vẫn hiển thị các mục khác.
    return { count: 0, items: [], unavailable: true };
  }
}

async function missingReportDates(storeId, clock) {
  const kpiRuleStart = await getKpiRuleStart();
  if (!kpiRuleStart) return [];
  const dates = reminderDates(formatLocalDateTime(kpiRuleStart).slice(0, 10), clock);
  if (!dates.length) return [];
  const [rows] = await db.query(
    `SELECT DATE_FORMAT(report_date, '%Y-%m-%d') AS report_date, status
       FROM daily_reports WHERE store_id = ? AND report_date IN (?)`,
    [storeId, dates],
  );
  const statusByDate = new Map(rows.map((row) => [row.report_date, row.status]));
  return dates
    .filter((date) => !statusByDate.has(date) || statusByDate.get(date) === "rejected")
    .map((date) => ({
      report_date: date,
      status: statusByDate.get(date) || null,
      deadline: reportDeadline(date),
      overdue: clock.now_text > reportDeadline(date),
    }));
}
exports.reminderDates = reminderDates;
exports.reportDeadline = reportDeadline;
exports.isLateSubmission = isLateSubmission;
exports.closedDatesBetween = closedDatesBetween;
exports.missingFromReports = missingFromReports;
exports.summarizeKpi = summarizeKpi;
exports.monthRange = monthRange;
exports.recentMonths = recentMonths;
exports.creditedEmployee = creditedEmployee;

exports.markRead = async (user, notificationId) => {
  const storeId = managerStoreId(user);
  try {
    const [result] = await db.query(
      "UPDATE daily_report_notifications SET read_at = NOW() WHERE id = ? AND store_id = ? AND read_at IS NULL",
      [notificationId, storeId],
    );
    return { updated: result.affectedRows };
  } catch (error) {
    throw wrapMissingTables(error);
  }
};

exports.markAllRead = async (user) => {
  const storeId = managerStoreId(user);
  try {
    const [result] = await db.query(
      "UPDATE daily_report_notifications SET read_at = NOW() WHERE store_id = ? AND read_at IS NULL",
      [storeId],
    );
    return { updated: result.affectedRows };
  } catch (error) {
    throw wrapMissingTables(error);
  }
};
