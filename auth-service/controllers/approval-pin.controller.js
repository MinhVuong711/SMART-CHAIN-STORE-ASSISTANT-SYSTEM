const service = require("../services/approval-pin.service");

function positiveId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function sendError(res, error, fallback) {
  const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
  if (statusCode >= 500 && statusCode !== 503) console.error(fallback, error);
  return res.status(statusCode).json({
    error: statusCode >= 500 && statusCode !== 503 ? fallback : error.message,
    ...(error.code && statusCode < 500 ? { code: error.code } : {}),
  });
}

exports.getStatus = async (req, res) => {
  const employeeId = positiveId(req.params.employee_id);
  if (!employeeId) return res.status(400).json({ error: "Invalid employee_id" });
  try {
    return res.json(await service.getPinStatus(req.user, employeeId));
  } catch (error) {
    return sendError(res, error, "Không thể tải trạng thái mã PIN.");
  }
};

exports.setPin = async (req, res) => {
  const employeeId = positiveId(req.params.employee_id);
  if (!employeeId) return res.status(400).json({ error: "Invalid employee_id" });
  try {
    const result = await service.setPin(req.user, employeeId, req.body?.pin);
    return res.json({ message: "Đã cập nhật mã PIN duyệt đơn.", ...result });
  } catch (error) {
    return sendError(res, error, "Không thể cập nhật mã PIN.");
  }
};

// Xem lại mã PIN sau khi xác thực mật khẩu; không cho token nội bộ giữa các service.
exports.reveal = async (req, res) => {
  if (req.user?.service) return res.status(403).json({ error: "Forbidden" });
  const employeeId = positiveId(req.params.employee_id);
  if (!employeeId) return res.status(400).json({ error: "Invalid employee_id" });
  res.set("Cache-Control", "no-store");
  try {
    return res.json(await service.revealPin(req.user, employeeId, req.body?.password));
  } catch (error) {
    return sendError(res, error, "Không thể hiển thị mã PIN.");
  }
};

// Chỉ nhận token nội bộ do order-service ký (có trường service); token người dùng bị từ chối.
exports.verify = async (req, res) => {
  if (req.user?.service !== "order-service") {
    return res.status(403).json({ error: "Forbidden" });
  }
  const managerId = positiveId(req.body?.manager_id);
  const storeId = positiveId(req.body?.store_id);
  if (!managerId || !storeId) {
    return res.status(400).json({ error: "manager_id và store_id không hợp lệ." });
  }
  try {
    const manager = await service.verifyPin({ managerId, storeId, pin: req.body?.pin });
    return res.json({ manager });
  } catch (error) {
    return sendError(res, error, "Không thể xác minh mã PIN.");
  }
};
