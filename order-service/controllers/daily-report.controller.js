const service = require("../services/daily-report.service");

const STATUSES = ["submitted", "approved", "rejected", "missing"];
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const HISTORY_MAX_MONTHS = 12;

function positiveId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function handle(res, error, fallback) {
  const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
  if (statusCode === 500) console.error(fallback, error);
  return res.status(statusCode).json({
    error: statusCode === 500 ? fallback : error.message,
    ...(error.code && statusCode < 500 ? { code: error.code } : {}),
  });
}

exports.preview = async (req, res) => {
  try {
    return res.json(await service.preview(req.user, String(req.query.date || "")));
  } catch (error) {
    return handle(res, error, "Không thể tổng hợp báo cáo chốt ca.");
  }
};

exports.submit = async (req, res) => {
  try {
    const report = await service.submit(req.user, {
      reportDate: String(req.body?.report_date || ""),
      managerNote: req.body?.manager_note,
    });
    return res.status(201).json({ report });
  } catch (error) {
    return handle(res, error, "Không thể gửi báo cáo chốt ca.");
  }
};

exports.list = async (req, res) => {
  const status = String(req.query.status || "");
  if (status && !STATUSES.includes(status)) return res.status(400).json({ error: "Invalid status" });
  const month = String(req.query.month || "");
  if (month && !MONTH_PATTERN.test(month)) {
    return res.status(400).json({ error: "month must use YYYY-MM format" });
  }
  let storeId = null;
  if (req.query.store_id !== undefined && req.query.store_id !== "") {
    storeId = positiveId(req.query.store_id);
    if (!storeId) return res.status(400).json({ error: "Invalid store_id" });
    if (req.user.role !== "admin" && storeId !== Number(req.user.store_id)) {
      return res.status(403).json({ error: "Forbidden" });
    }
  }
  try {
    return res.json(await service.list(req.user, { storeId, status: status || null, month: month || null }));
  } catch (error) {
    return handle(res, error, "Không thể tải danh sách báo cáo chốt ca.");
  }
};

// Phạm vi cửa hàng: quản lý chỉ cửa hàng mình; Admin có thể bỏ trống (tất cả cửa hàng).
function requestedStoreId(req, res) {
  if (req.query.store_id === undefined || req.query.store_id === "") return { storeId: null };
  const storeId = positiveId(req.query.store_id);
  if (!storeId) {
    res.status(400).json({ error: "Invalid store_id" });
    return null;
  }
  if (req.user.role !== "admin" && storeId !== Number(req.user.store_id)) {
    res.status(403).json({ error: "Forbidden" });
    return null;
  }
  return { storeId };
}

exports.managerKpi = async (req, res) => {
  const month = String(req.query.month || "");
  if (!MONTH_PATTERN.test(month)) return res.status(400).json({ error: "month must use YYYY-MM format" });
  const scope = requestedStoreId(req, res);
  if (!scope) return undefined;
  try {
    return res.json(await service.managerKpi(req.user, { storeId: scope.storeId, month }));
  } catch (error) {
    return handle(res, error, "Không thể tải KPI quản lý.");
  }
};

exports.managerKpiHistory = async (req, res) => {
  const months = req.query.months === undefined || req.query.months === "" ? 6 : Number(req.query.months);
  if (!Number.isInteger(months) || months < 1 || months > HISTORY_MAX_MONTHS) {
    return res.status(400).json({ error: `months must be an integer from 1 to ${HISTORY_MAX_MONTHS}` });
  }
  const toMonth = String(req.query.to_month || "");
  if (toMonth && !MONTH_PATTERN.test(toMonth)) return res.status(400).json({ error: "to_month must use YYYY-MM format" });
  const scope = requestedStoreId(req, res);
  if (!scope) return undefined;
  try {
    return res.json(await service.managerKpiHistory(req.user, { storeId: scope.storeId, months, toMonth: toMonth || null }));
  } catch (error) {
    return handle(res, error, "Không thể tải lịch sử KPI quản lý.");
  }
};

exports.detail = async (req, res) => {
  const reportId = positiveId(req.params.report_id);
  if (!reportId) return res.status(400).json({ error: "Invalid report_id" });
  try {
    return res.json({ report: await service.detail(req.user, reportId) });
  } catch (error) {
    return handle(res, error, "Không thể tải báo cáo chốt ca.");
  }
};

exports.approve = async (req, res) => {
  const reportId = positiveId(req.params.report_id);
  if (!reportId) return res.status(400).json({ error: "Invalid report_id" });
  const excluded = req.body?.excluded_order_ids ?? [];
  if (!Array.isArray(excluded)) return res.status(400).json({ error: "excluded_order_ids must be an array" });
  try {
    return res.json({ report: await service.approve(req.user, reportId, excluded) });
  } catch (error) {
    return handle(res, error, "Không thể duyệt báo cáo chốt ca.");
  }
};

exports.reject = async (req, res) => {
  const reportId = positiveId(req.params.report_id);
  if (!reportId) return res.status(400).json({ error: "Invalid report_id" });
  try {
    return res.json({ report: await service.reject(req.user, reportId, req.body?.reason) });
  } catch (error) {
    return handle(res, error, "Không thể từ chối báo cáo chốt ca.");
  }
};

exports.rate = async (req, res) => {
  const reportId = positiveId(req.params.report_id);
  if (!reportId) return res.status(400).json({ error: "Invalid report_id" });
  try {
    return res.json({ report: await service.rate(req.user, reportId, req.body?.rating, req.body?.comment) });
  } catch (error) {
    return handle(res, error, "Không thể lưu đánh giá báo cáo.");
  }
};

exports.notifications = async (req, res) => {
  try {
    return res.json(await service.notifications(req.user));
  } catch (error) {
    return handle(res, error, "Không thể tải thông báo báo cáo chốt ca.");
  }
};

exports.markRead = async (req, res) => {
  const notificationId = positiveId(req.params.notification_id);
  if (!notificationId) return res.status(400).json({ error: "Invalid notification_id" });
  try {
    return res.json(await service.markRead(req.user, notificationId));
  } catch (error) {
    return handle(res, error, "Không thể cập nhật thông báo.");
  }
};

exports.markAllRead = async (req, res) => {
  try {
    return res.json(await service.markAllRead(req.user));
  } catch (error) {
    return handle(res, error, "Không thể cập nhật thông báo.");
  }
};
