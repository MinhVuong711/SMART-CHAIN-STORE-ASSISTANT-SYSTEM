const service = require("../services/order.service");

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

    if (req.user.role !== "admin" && firstStore !== user.store_id) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const token = req.headers.authorization?.split(" ")[1];
    const result = await service.create(user, req.body, token);

    res.status(201).json(result);
  } catch (err) {
    console.error(err);

    let status = 500;
    const msg = (err.message || "").toLowerCase();

    if (msg.includes("not found")) {
      status = 404;
    } else if (
      msg.includes("must") ||
      msg.includes("invalid") ||
      msg.includes("required")
    ) {
      status = 400;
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

    const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin" ? req.user.store_id : req.query.store_id;
    const parsedStoreId = Number(requestedStoreId);

    if (!Number.isInteger(parsedStoreId)) {
      return res.status(400).json({ error: "Invalid store_id" });
    }

    if (req.user.role !== "admin" && req.user.store_id !== parsedStoreId) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const data = await service.getAll(parsedStoreId);

    res.json(data);
  } catch (err) {
    console.error(err.message);

    res.status(500).json({
      error: "Failed to fetch orders",
    });
  }
};

exports.getProductSalesAggregate = async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ error: "Unauthorized" });
    const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin" ? req.user.store_id : req.query.store_id;
    const storeId = Number(requestedStoreId);
    if (!Number.isInteger(storeId) || storeId <= 0) return res.status(400).json({ error: "Invalid store_id" });
    if (req.user.role !== "admin" && req.user.store_id !== storeId) return res.status(403).json({ error: "Forbidden" });
    const rows = await service.getProductSalesAggregate(storeId, req.query.from, req.query.to);
    res.json({ store_id: storeId, product_sales: rows });
  } catch (err) { res.status(500).json({ error: err.message || "Failed to aggregate product sales" }); }
};

exports.getSummaryAggregate = async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ error: "Unauthorized" });
    const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin" ? req.user.store_id : req.query.store_id;
    const storeId = Number(requestedStoreId);
    if (!Number.isInteger(storeId) || storeId <= 0) return res.status(400).json({ error: "Invalid store_id" });
    if (req.user.role !== "admin" && req.user.store_id !== storeId) return res.status(403).json({ error: "Forbidden" });
    res.json({ store_id: storeId, ...(await service.getSummaryAggregate(storeId)) });
  } catch (err) { res.status(500).json({ error: err.message || "Failed to aggregate order summary" }); }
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

    // staff chỉ xem order thuộc store mình
    if (
      req.user.role !== "admin" &&
      data.order.store_id !== req.user.store_id
    ) {
      return res.status(403).json({ error: "Forbidden" });
    }

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
