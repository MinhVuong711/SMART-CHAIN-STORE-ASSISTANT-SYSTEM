const service = require("../services/analytics.service");

// GET REVENUE
exports.getRevenue = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin" ? req.user.store_id : req.query.store_id;
    const parsedStoreId = Number(requestedStoreId);

    if (!Number.isInteger(parsedStoreId) || parsedStoreId <= 0) {
      return res.status(400).json({ error: "Invalid store_id" });
    }

    // staff chỉ xem store mình
    if (req.user.role !== "admin" && req.user.store_id !== parsedStoreId) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const token = req.headers.authorization?.split(" ")[1];
    const data = await service.getRevenue(parsedStoreId, token);

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// GET DAILY REVENUE
exports.getDailyRevenue = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin" ? req.user.store_id : req.query.store_id;
    const parsedStoreId = Number(requestedStoreId);

    if (!Number.isInteger(parsedStoreId) || parsedStoreId <= 0) {
      return res.status(400).json({ error: "Invalid store_id" });
    }

    if (req.user.role !== "admin" && req.user.store_id !== parsedStoreId) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const token = req.headers.authorization?.split(" ")[1];
    const data = await service.getDailyRevenue(parsedStoreId, token);

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getRevenueComparison = async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ error: "Unauthorized" });
    const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin" ? req.user.store_id : req.query.store_id;
    const storeId = Number(requestedStoreId);
    if (!Number.isInteger(storeId) || storeId <= 0) return res.status(400).json({ error: "Invalid store_id" });
    if (req.user.role !== "admin" && req.user.store_id !== storeId) return res.status(403).json({ error: "Forbidden" });
    const token = req.headers.authorization?.split(" ")[1];
    const data = await service.getRevenueComparison(storeId, token, {
      current_from: req.query.current_from,
      current_to: req.query.current_to,
      previous_from: req.query.previous_from,
      previous_to: req.query.previous_to,
    });
    res.json(data);
  } catch (err) { res.status(500).json({ error: err.message }); }
};

// GET TOP PRODUCTS
exports.getTopProducts = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { limit = 5 } = req.query;
    const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin" ? req.user.store_id : req.query.store_id;
    const parsedStoreId = Number(requestedStoreId);
    const parsedLimit = Number(limit);

    if (!Number.isInteger(parsedStoreId) || parsedStoreId <= 0) {
      return res.status(400).json({ error: "Invalid store_id" });
    }

    if (!Number.isInteger(parsedLimit) || parsedLimit <= 0 || parsedLimit > 50) {
      return res.status(400).json({ error: "limit must be between 1 and 50" });
    }

    if (req.user.role !== "admin" && req.user.store_id !== parsedStoreId) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const token = req.headers.authorization?.split(" ")[1];
    const data = await service.getTopProducts(
      parsedStoreId,
      parsedLimit,
      token,
    );

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// GET SUMMARY
exports.getSummary = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const requestedStoreId = req.query.store_id === undefined && req.user.role !== "admin" ? req.user.store_id : req.query.store_id;
    const parsedStoreId = Number(requestedStoreId);

    if (!Number.isInteger(parsedStoreId) || parsedStoreId <= 0) {
      return res.status(400).json({ error: "Invalid store_id" });
    }

    if (req.user.role !== "admin" && req.user.store_id !== parsedStoreId) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const token = req.headers.authorization?.split(" ")[1];
    const data = await service.getSummary(parsedStoreId, token);

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
