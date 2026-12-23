const assert = require("node:assert/strict");
const axios = require("axios");

process.env.JWT_SECRET = "order-counter-flow-test-secret";

let order;
const audits = [];
const pinCalls = [];
const connection = {
  async beginTransaction() {},
  async commit() {},
  async rollback() {},
  release() {},
  async query(sql, params) {
    if (sql.includes("FOR UPDATE")) return [order ? [{ ...order }] : []];
    if (sql.startsWith("UPDATE orders SET status = 'completed'")) {
      order = { ...order, status: "completed", completed_by: params[0], completed_at: "2026-12-22 10:00:00" };
      return [{ affectedRows: 1 }];
    }
    if (sql.startsWith("UPDATE orders SET status = 'pending'")) {
      order = { ...order, status: "pending", approved_at: "2026-12-22 09:00:00" };
      return [{ affectedRows: 1 }];
    }
    if (sql.startsWith("SELECT id, store_id, status")) return [[{ ...order }]];
    if (sql.startsWith("INSERT INTO audit_logs")) {
      audits.push({ sql, params });
      return [{ affectedRows: 1 }];
    }
    throw new Error(`Unexpected SQL in counter flow test: ${sql}`);
  },
};

const dbPath = require.resolve("../db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    getConnection: async () => connection,
    async query(sql) {
      if (sql.startsWith("SELECT id, store_id, status, created_by FROM orders")) return [order ? [{ ...order }] : []];
      throw new Error(`Unexpected pool SQL in counter flow test: ${sql}`);
    },
  },
};

axios.post = async (url, body, options) => {
  pinCalls.push({ url, body, options });
  if (body.pin === "123456") {
    return { data: { manager: { id: 8, username: "manager2", full_name: "Quản lý Hai", store_id: body.store_id } } };
  }
  const error = new Error("PIN rejected");
  error.response = body.pin === "000000"
    ? { status: 423, data: { error: "Mã PIN đang tạm khóa", code: "PIN_LOCKED" } }
    : { status: 401, data: { error: "Mã PIN không đúng. Còn 4 lần thử.", code: "PIN_INVALID" } };
  throw error;
};

const service = require("../services/order.service");
const daily = require("../services/daily-report.service");

async function run() {
  const staff = { id: 5, role: "staff", store_id: 1 };
  const otherStaff = { id: 6, role: "staff", store_id: 1 };

  // Ngưỡng đơn ngoại lệ: > 10.000.000 ₫ và chỉ áp dụng cho nhân viên.
  assert.equal(service.requiresManagerApproval(staff, 10000000), false);
  assert.equal(service.requiresManagerApproval(staff, 10000001), true);
  assert.equal(service.requiresManagerApproval({ role: "manager" }, 50000000), false);

  // Nhân viên hoàn thành ngay đơn thường của chính mình.
  order = { id: 70, store_id: 1, status: "pending", created_by: 5, completed_by: null, completed_at: null };
  await assert.rejects(service.completeOrder(70, otherStaff), (error) => error.statusCode === 403);
  const completed = await service.completeOrder(70, staff);
  assert.equal(completed.status, "completed");
  assert.equal(completed.completed_by, 5);
  assert.match(audits.at(-1).sql, /'order\.complete'/);
  assert.equal(audits.at(-1).params[1], "staff");

  // Đơn hoàn thành không được hủy (luồng hủy chỉ nhận đơn chờ).
  await assert.rejects(service.cancelOrder(70, { id: 8, role: "manager", store_id: 1 }, "t"), (error) => error.statusCode === 409);

  // Đơn ngoại lệ chưa duyệt: nhân viên không được hoàn thành.
  order = { id: 71, store_id: 1, status: "pending_approval", created_by: 5, approved_at: null };
  await assert.rejects(service.completeOrder(71, staff), (error) => error.statusCode === 409);

  // Duyệt bằng PIN: kiểm tra đầu vào, quyền và kết quả xác minh.
  await assert.rejects(service.approveOrderWithPin(71, { id: 8, role: "manager", store_id: 1 }, { managerId: 8, pin: "123456" }), (error) => error.statusCode === 403);
  await assert.rejects(service.approveOrderWithPin(71, staff, { managerId: 8, pin: "12ab" }), (error) => error.statusCode === 400);
  await assert.rejects(service.approveOrderWithPin(71, otherStaff, { managerId: 8, pin: "123456" }), (error) => error.statusCode === 403);
  await assert.rejects(service.approveOrderWithPin(71, staff, { managerId: 8, pin: "111111" }), (error) => error.statusCode === 422 && error.code === "PIN_INVALID");
  await assert.rejects(service.approveOrderWithPin(71, staff, { managerId: 8, pin: "000000" }), (error) => error.statusCode === 423);
  assert.equal(order.status, "pending_approval");

  const approved = await service.approveOrderWithPin(71, staff, { managerId: 8, pin: "123456" });
  assert.equal(approved.status, "pending");
  assert.deepEqual(approved.approved_by, { id: 8, name: "Quản lý Hai" });
  const pinCall = pinCalls.at(-1);
  assert.match(pinCall.url, /\/auth\/internal\/approval-pin\/verify$/);
  assert.deepEqual(pinCall.body, { manager_id: 8, store_id: 1, pin: "123456" });
  const approvalAudit = audits.at(-1);
  assert.match(approvalAudit.sql, /VALUES \(\?, 'manager', 'order\.approve'/);
  assert.equal(approvalAudit.params[0], 8);
  assert.deepEqual(JSON.parse(approvalAudit.params[3]), {
    status_from: "pending_approval",
    status_to: "pending",
    method: "pin",
    requested_by: 5,
  });

  // Sau khi quản lý duyệt, nhân viên bấm Hoàn thành.
  const done = await service.completeOrder(71, staff);
  assert.equal(done.status, "completed");

  // Ca chốt 17:00: phiếu ngày D gồm [D-1 17:00, D 17:00).
  assert.deepEqual(daily.shiftWindow("2026-12-22"), { start: "2026-12-21 17:00:00", end: "2026-12-22 17:00:00" });
  assert.deepEqual(daily.shiftWindow("2027-01-01"), { start: "2026-12-31 17:00:00", end: "2027-01-01 17:00:00" });
  assert.deepEqual(daily.shiftWindow("2028-03-01"), { start: "2028-02-29 17:00:00", end: "2028-03-01 17:00:00" });

  // KPI ghi cho người bán trực tiếp (người tạo là nhân viên); quản lý/Admin tạo thì ghi người hoàn thành.
  const staffIds = new Set([5, 6]);
  assert.equal(daily.creditedEmployee(5, 8, staffIds), 5); // staff bán, quản lý bấm hoàn thành
  assert.equal(daily.creditedEmployee(5, 5, staffIds), 5);
  assert.equal(daily.creditedEmployee(8, 6, staffIds), 6); // quản lý tạo, staff hoàn thành
  assert.equal(daily.creditedEmployee(8, 8, staffIds), 8);
  assert.equal(daily.creditedEmployee(null, 6, staffIds), 6);

  // Nhắc lập phiếu: mọi ngày đã chốt ca từ ngày áp dụng (mới nhất trước).
  assert.deepEqual(daily.reminderDates("2026-12-20", { today: "2026-12-22", now_text: "2026-12-22 17:00:00" }),
    ["2026-12-22", "2026-12-21", "2026-12-20"]);
  assert.deepEqual(daily.reminderDates("2026-12-20", { today: "2026-12-22", now_text: "2026-12-22 16:59:59" }),
    ["2026-12-21", "2026-12-20"]);
  assert.deepEqual(daily.reminderDates("2026-12-22", { today: "2026-12-22", now_text: "2026-12-22 09:00:00" }), []);
  assert.equal(daily.reminderDates("2026-01-01", { today: "2026-12-22", now_text: "2026-12-22 18:00:00" }).length, 31);

  // Hạn gửi phiếu ngày D: 12:00 ngày D+1; gửi lần đầu sau hạn là "Gửi muộn".
  assert.equal(daily.reportDeadline("2026-12-22"), "2026-12-23 12:00:00");
  assert.equal(daily.reportDeadline("2026-12-31"), "2027-01-01 12:00:00");
  assert.equal(daily.isLateSubmission("2026-12-22", "2026-12-22 17:30:00"), false);
  assert.equal(daily.isLateSubmission("2026-12-22", "2026-12-23 12:00:00"), false);
  assert.equal(daily.isLateSubmission("2026-12-22", "2026-12-23 12:00:01"), true);
  assert.equal(daily.isLateSubmission("2026-12-22", null), false);

  // Ngày chưa gửi phiếu theo cửa hàng; bỏ qua ngày trước khi mở cửa hàng; overdue khi quá hạn.
  const clock = { today: "2026-12-23", now_text: "2026-12-23 12:30:00" };
  assert.deepEqual(daily.closedDatesBetween("2026-12-20", null, clock), ["2026-12-22", "2026-12-21", "2026-12-20"]);
  assert.deepEqual(daily.closedDatesBetween("2026-12-01", "2026-12-21", clock, 2), ["2026-12-21", "2026-12-20"]);
  const stores = [
    { id: 1, name: "Store 1", created_date: "2020-01-01" },
    { id: 2, name: "Store 2", created_date: "2026-12-22" },
  ];
  const missing = daily.missingFromReports(stores, new Set(["1|2026-12-22", "1|2026-12-21"]), {
    firstReportDate: "2026-12-21", fromDate: null, toDate: null, clock, limitPerStore: 31,
  });
  assert.deepEqual(missing.map((entry) => [entry.store_id, entry.report_date, entry.overdue]), [[2, "2026-12-22", true]]);
  const beforeDeadline = daily.missingFromReports(stores, new Set(), {
    firstReportDate: "2026-12-22", fromDate: null, toDate: null, clock: { today: "2026-12-23", now_text: "2026-12-23 11:00:00" },
  });
  assert.deepEqual(beforeDeadline.map((entry) => entry.overdue), [false, false]);

  // KPI quản lý: chỉ ngày được duyệt và gửi đúng hạn; phiếu gửi muộn vẫn được duyệt (KPI nhân viên).
  const report = (storeId, date, status, submittedBy, firstSubmittedAt, rating = null) => ({
    store_id: storeId, report_date: date, status, submitted_by: submittedBy, rating,
    late: daily.isLateSubmission(date, firstSubmittedAt),
    manager_kpi_counted: status === "approved" && !daily.isLateSubmission(date, firstSubmittedAt),
  });
  const kpi = daily.summarizeKpi({
    stores: [stores[0]],
    reports: [
      report(1, "2026-12-20", "approved", 8, "2026-12-20 18:00:00", 5),
      report(1, "2026-12-21", "approved", 8, "2026-12-22 15:00:00", 3),
      report(1, "2026-12-22", "submitted", 9, "2026-12-22 19:00:00"),
    ],
    firstReportDate: "2026-12-20", fromDate: "2026-12-01", toDate: "2026-12-31", clock,
  })[0];
  assert.equal(kpi.required_days, 3);
  assert.equal(kpi.missing_days, 0);
  assert.equal(kpi.late_days, 1);
  assert.equal(kpi.approved_days, 2);
  assert.equal(kpi.kpi_days, 1);
  assert.equal(kpi.average_rating, 4);
  assert.equal(kpi.kpi_rate, 33.3);
  assert.deepEqual(kpi.managers.map((manager) => [manager.manager_id, manager.kpi_days, manager.late_days]), [[8, 1, 1], [9, 0, 0]]);
  // Tỉ lệ riêng của quản lý tính trên số ngày phải nộp của cửa hàng.
  assert.deepEqual(kpi.managers.map((manager) => [manager.required_days, manager.kpi_rate]), [[3, 33.3], [3, 0]]);
  assert.deepEqual(daily.monthRange("2028-02"), { from: "2028-02-01", to: "2028-02-29" });
  assert.deepEqual(daily.recentMonths("2026-01-15", 3), ["2026-01", "2025-12", "2025-11"]);

  console.log("order counter flow tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
