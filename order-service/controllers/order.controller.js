const service = require("../services/order.service");

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function getDateRange(req, res) {
  const { from, to } = req.query;
  if ((from && !validDate(from)) || (to && !validDate(to)) || (from && to && from > to)) {
    res.status(400).json({ error: "from and to must be valid dates in YYYY-MM-DD format" });
    return null;
  }
  return { from, to };
}

// CREATE ORDER
exports.create = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const user = req.user;
    const { items, customer_id } = req.body;

    // validate input sớm
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "Items are required" });
    }

    if (!Number.isInteger(Number(customer_id))) {
      return res.status(400).json({ error: "Invalid customer_id" });
    }

    // check store sớm
    const firstStore = Number(items[0].store_id);

    if (!Number.isInteger(firstStore)) {
      return res.status(400).json({ error: "Invalid store_id in items" });
    }

    if (req.user.role !== "admin" && firstStore !== Number(user.store_id)) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const token = req.headers.authorization?.split(" ")[1];
    const result = await service.create(user, req.body, token);

    res.status(201).json(result);
  } catch (err) {
    console.error(err);

    let status = Number.isInteger(err.statusCode) ? err.statusCode : 500;
    const msg = (err.message || "").toLowerCase();

    if (!Number.isInteger(err.statusCode)) {
      if (msg.includes("not found")) {
        status = 404;
      } else if (
        msg.includes("must") ||
        msg.includes("invalid") ||
        msg.includes("required")
      ) {
        status = 400;
      }
    }

    res.status(status).json({
      error: err.message || "Create order failed",
    });
  }
};

// GET ALL
exports.getAll = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const dateRange = getDateRange(req, res);
    if (!dateRange) return;

    const requestedStatus = String(req.query.status || "").toLowerCase();
    if (requestedStatus && !["pending_approval", "pending", "completed", "cancelled", "canceled"].includes(requestedStatus)) {
      return res.status(400).json({ error: "Invalid status" });
    }
    if (
      (requestedStatus === "cancelled" || requestedStatus === "canceled")
      && !["admin", "manager", "staff"].includes(req.user.role)
    ) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin" ? req.user.store_id : req.query.store_id;
    const parsedStoreId = Number(requestedStoreId);

    if (!Number.isInteger(parsedStoreId)) {
      return res.status(400).json({ error: "Invalid store_id" });
    }

    if (req.user.role !== "admin" && Number(req.user.store_id) !== parsedStoreId) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const requestedLimit = req.query.limit === undefined ? null : Number(req.query.limit);
    if (requestedLimit !== null && (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 50)) {
      return res.status(400).json({ error: "limit must be between 1 and 50" });
    }

    const data = await service.getAll(
      parsedStoreId,
      requestedLimit,
      dateRange.from,
      dateRange.to,
      requestedStatus || null,
    );

    res.json(data);
  } catch (err) {
    console.error(err.message);

    res.status(500).json({
      error: "Failed to fetch orders",
    });
  }
};

exports.getRecent = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin"
      ? req.user.store_id
      : req.query.store_id;
    const storeId = Number(requestedStoreId);
    if (!Number.isInteger(storeId) || storeId <= 0) {
      return res.status(400).json({ error: "Invalid store_id" });
    }
    if (req.user.role !== "admin" && Number(req.user.store_id) !== storeId) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const limit = req.query.limit === undefined ? 5 : Number(req.query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      return res.status(400).json({ error: "limit must be between 1 and 50" });
    }

    const data = await service.getRecent(storeId, limit, req.user);
    return res.json(data);
  } catch (err) {
    if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
    console.error("Failed to fetch recent orders:", err.message);
    return res.status(500).json({ error: "Failed to fetch recent orders" });
  }
};

exports.getProductSalesAggregate = async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ error: "Unauthorized" });
    const dateRange = getDateRange(req, res);
    if (!dateRange) return;
    const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin" ? req.user.store_id : req.query.store_id;
    const storeId = Number(requestedStoreId);
    if (!Number.isInteger(storeId) || storeId <= 0) return res.status(400).json({ error: "Invalid store_id" });
    if (req.user.role !== "admin" && Number(req.user.store_id) !== storeId) return res.status(403).json({ error: "Forbidden" });
    const rows = await service.getProductSalesAggregate(storeId, dateRange.from, dateRange.to);
    res.json({ store_id: storeId, product_sales: rows });
  } catch (err) { res.status(500).json({ error: err.message || "Failed to aggregate product sales" }); }
};

exports.getCustomerPurchaseAggregate = async (req, res) => {
  if (!req.user) return res.status(401).json({ error: "Unauthorized" });
  const dateRange = getDateRange(req, res);
  if (!dateRange) return;

  let storeId = null;
  if (req.user.role !== "admin") {
    storeId = Number(req.user.store_id);
    if (!Number.isInteger(storeId) || storeId <= 0) {
      return res.status(403).json({ error: "Account is not assigned to a store" });
    }
    if (req.query.store_id !== undefined && Number(req.query.store_id) !== storeId) {
      return res.status(403).json({ error: "Forbidden" });
    }
  } else if (req.query.store_id !== undefined) {
    storeId = Number(req.query.store_id);
    if (!Number.isInteger(storeId) || storeId <= 0) {
      return res.status(400).json({ error: "Invalid store_id" });
    }
  }

  try {
    const purchaseQuantities = await service.getCustomerPurchaseAggregate(
      storeId,
      dateRange.from,
      dateRange.to,
    );
    return res.json({ store_id: storeId, purchase_quantities: purchaseQuantities });
  } catch (err) {
    console.error("Failed to aggregate customer purchases:", err);
    return res.status(500).json({ error: "Failed to aggregate customer purchases" });
  }
};

exports.getSummaryAggregate = async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ error: "Unauthorized" });
    const dateRange = getDateRange(req, res);
    if (!dateRange) return;
    const today = req.query.today || new Date().toISOString().slice(0, 10);
    const yesterday = req.query.yesterday || null;
    if (!validDate(today) || (yesterday && !validDate(yesterday))) {
      return res.status(400).json({ error: "today and yesterday must be valid dates in YYYY-MM-DD format" });
    }
    const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin" ? req.user.store_id : req.query.store_id;
    const storeId = Number(requestedStoreId);
    if (!Number.isInteger(storeId) || storeId <= 0) return res.status(400).json({ error: "Invalid store_id" });
    if (req.user.role !== "admin" && Number(req.user.store_id) !== storeId) return res.status(403).json({ error: "Forbidden" });
    res.json({ store_id: storeId, ...(await service.getSummaryAggregate(storeId, { ...dateRange, today, yesterday })) });
  } catch (err) { res.status(500).json({ error: err.message || "Failed to aggregate order summary" }); }
};

exports.getNewCustomerAggregate = async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ error: "Unauthorized" });
    const dateRange = getDateRange(req, res);
    if (!dateRange) return;
    const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin" ? req.user.store_id : req.query.store_id;
    const storeId = Number(requestedStoreId);
    if (!Number.isInteger(storeId) || storeId <= 0) return res.status(400).json({ error: "Invalid store_id" });
    if (req.user.role !== "admin" && Number(req.user.store_id) !== storeId) return res.status(403).json({ error: "Forbidden" });
    return res.json({ store_id: storeId, ...(await service.getNewCustomerAggregate(storeId, dateRange.from, dateRange.to)) });
  } catch (err) { return res.status(500).json({ error: err.message || "Failed to aggregate new customers" }); }
};

exports.getTopCustomersAggregate = async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ error: "Unauthorized" });
    const dateRange = getDateRange(req, res);
    if (!dateRange) return;
    const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin" ? req.user.store_id : req.query.store_id;
    const storeId = Number(requestedStoreId);
    if (!Number.isInteger(storeId) || storeId <= 0) return res.status(400).json({ error: "Invalid store_id" });
    if (req.user.role !== "admin" && Number(req.user.store_id) !== storeId) return res.status(403).json({ error: "Forbidden" });
    const customers = await service.getTopCustomersAggregate(storeId, dateRange.from, dateRange.to);
    res.json({ store_id: storeId, top_customers: customers });
  } catch (err) { res.status(500).json({ error: err.message || "Failed to aggregate top customers" }); }
};

exports.completeOrder = async (req, res) => {
  if (!req.user) return res.status(401).json({ error: "Unauthorized" });

  const orderId = Number(req.params.order_id);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ error: "Invalid order_id" });
  }

  try {
    const order = await service.completeOrder(orderId, req.user);
    return res.json({ order });
  } catch (err) {
    const statusCode = Number.isInteger(err.statusCode) ? err.statusCode : 500;
    if (statusCode === 500) console.error("Failed to complete order:", err);
    return res.status(statusCode).json({
      error: err.message || "Failed to complete order",
    });
  }
};

exports.approveOrder = async (req, res) => {
  if (!req.user) return res.status(401).json({ error: "Unauthorized" });

  const orderId = Number(req.params.order_id);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ error: "Invalid order_id" });
  }

  try {
    const order = await service.approveOrder(orderId, req.user);
    return res.json({ order });
  } catch (err) {
    const statusCode = Number.isInteger(err.statusCode) ? err.statusCode : 500;
    if (statusCode === 500) console.error("Failed to approve order:", err);
    return res.status(statusCode).json({
      error: err.message || "Failed to approve order",
    });
  }
};

// Ngưỡng đơn ngoại lệ để giao diện hiển thị đúng cấu hình của order-service.
exports.getApprovalSettings = (req, res) => res.json({ approval_threshold: service.APPROVAL_THRESHOLD });

exports.approveOrderWithPin = async (req, res) => {
  if (!req.user) return res.status(401).json({ error: "Unauthorized" });

  const orderId = Number(req.params.order_id);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ error: "Invalid order_id" });
  }

  try {
    const order = await service.approveOrderWithPin(orderId, req.user, {
      managerId: Number(req.body?.manager_id),
      pin: typeof req.body?.pin === "string" ? req.body.pin.trim() : req.body?.pin,
    });
    return res.json({ order });
  } catch (err) {
    const statusCode = Number.isInteger(err.statusCode) ? err.statusCode : 500;
    if (statusCode === 500) console.error("Failed to approve order with PIN:", err);
    return res.status(statusCode).json({
      error: statusCode === 500 ? "Không thể duyệt đơn bằng mã PIN." : err.message,
      ...(err.code ? { code: err.code } : {}),
    });
  }
};

exports.getEmployeeCompletions = async (req, res) => {
  if (!req.user) return res.status(401).json({ error: "Unauthorized" });

  const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin"
    ? req.user.store_id
    : req.query.store_id;
  const storeId = Number(requestedStoreId);
  if (!Number.isInteger(storeId) || storeId <= 0) {
    return res.status(400).json({ error: "Invalid store_id" });
  }
  if (req.user.role !== "admin" && Number(req.user.store_id) !== storeId) {
    return res.status(403).json({ error: "Forbidden" });
  }

  const month = String(req.query.month || "");
  const dateRange = getDateRange(req, res);
  if (!dateRange) return;
  if (month && (dateRange.from || dateRange.to)) {
    return res.status(400).json({ error: "Use either month or from/to, not both" });
  }
  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return res.status(400).json({ error: "month must use YYYY-MM format" });
  }

  try {
    const period = month || dateRange;
    const completions = await service.getEmployeeCompletions(storeId, period);
    return res.json({ store_id: storeId, month: month || null, completions });
  } catch (err) {
    console.error("Failed to aggregate employee completions:", err);
    return res.status(500).json({ error: "Failed to aggregate employee completions" });
  }
};

exports.getEmployeeApprovals = async (req, res) => {
  if (!req.user) return res.status(401).json({ error: "Unauthorized" });

  const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin"
    ? req.user.store_id
    : req.query.store_id;
  const storeId = Number(requestedStoreId);
  if (!Number.isInteger(storeId) || storeId <= 0) {
    return res.status(400).json({ error: "Invalid store_id" });
  }
  if (req.user.role !== "admin" && Number(req.user.store_id) !== storeId) {
    return res.status(403).json({ error: "Forbidden" });
  }

  const month = String(req.query.month || "");
  const dateRange = getDateRange(req, res);
  if (!dateRange) return;
  if (month && (dateRange.from || dateRange.to)) {
    return res.status(400).json({ error: "Use either month or from/to, not both" });
  }
  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return res.status(400).json({ error: "month must use YYYY-MM format" });
  }

  try {
    const period = month || dateRange;
    const approvals = await service.getEmployeeApprovals(storeId, period);
    return res.json({ store_id: storeId, month: month || null, approvals });
  } catch (err) {
    console.error("Failed to aggregate employee approvals:", err);
    return res.status(500).json({ error: "Failed to aggregate employee approvals" });
  }
};

// GET ORDER DETAILS
exports.getDetails = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const order_id = Number(req.params.order_id);

    if (!Number.isInteger(order_id) || order_id <= 0) {
      return res.status(400).json({ error: "Invalid order_id" });
    }

    const data = await service.getDetails(order_id);

    if (!data) {
      return res.status(404).json({ error: "Order not found" });
    }

    // Staff may view orders in their store; order mutations remain restricted to managers and admins.
    if (
      req.user.role !== "admin" &&
      Number(data.order.store_id) !== Number(req.user.store_id)
    ) {
      return res.status(403).json({ error: "Forbidden" });
    }

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.updateOrder = async (req, res) => {
  const orderId = Number(req.params.order_id);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ error: "Invalid order_id" });
  }
  try {
    const token = req.headers.authorization?.split(" ")[1];
    const order = await service.updateOrder(orderId, req.user, req.body || {}, token);
    return res.json({ order });
  } catch (err) {
    const statusCode = Number.isInteger(err.statusCode) ? err.statusCode : 500;
    if (statusCode >= 500) console.error("Failed to update order:", err);
    return res.status(statusCode).json({ error: err.message || "Failed to update order" });
  }
};

exports.cancelOrder = async (req, res) => {
  const orderId = Number(req.params.order_id);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ error: "Invalid order_id" });
  }
  try {
    const token = req.headers.authorization?.split(" ")[1];
    const order = await service.cancelOrder(orderId, req.user, token);
    return res.json({ order });
  } catch (err) {
    const statusCode = Number.isInteger(err.statusCode) ? err.statusCode : 500;
    if (statusCode >= 500) console.error("Failed to cancel order:", err);
    return res.status(statusCode).json({ error: err.message || "Failed to cancel order" });
  }
};

exports.getCustomerHistory = async (req, res) => {
  const customerId = Number(req.params.customer_id);
  if (!Number.isInteger(customerId) || customerId <= 0) {
    return res.status(400).json({ error: "Invalid customer_id" });
  }
  const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin"
    ? req.user.store_id
    : req.query.store_id;
  const storeId = Number(requestedStoreId);
  if (!Number.isInteger(storeId) || storeId <= 0) {
    return res.status(400).json({ error: "Invalid store_id" });
  }
  if (req.user.role !== "admin" && Number(req.user.store_id) !== storeId) {
    return res.status(403).json({ error: "Forbidden" });
  }
  try {
    const history = await service.getCustomerHistory(customerId, storeId);
    return res.json({ customer_id: customerId, store_id: storeId, history });
  } catch (err) {
    return res.status(500).json({ error: "Unable to load customer purchase history" });
  }
};
