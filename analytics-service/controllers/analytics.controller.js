const service = require("../services/analytics.service");

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function getPeriod(req, res) {
  const month = String(req.query.month || "");
  const from = req.query.from;
  const to = req.query.to;
  if (month && (from || to)) {
    res.status(400).json({ error: "Use either month or from/to, not both" });
    return null;
  }
  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    res.status(400).json({ error: "month must use YYYY-MM format" });
    return null;
  }
  if ((from && !validDate(from)) || (to && !validDate(to)) || (from && to && from > to)) {
    res.status(400).json({ error: "from and to must be valid dates in YYYY-MM-DD format and from must not be after to" });
    return null;
  }
  return month || {
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  };
}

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

    const period = getPeriod(req, res);
    if (period === null) return;
    const token = req.headers.authorization?.split(" ")[1];
    const data = await service.getDailyRevenue(parsedStoreId, token, period);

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

    if (req.user.role !== "admin" && Number(req.user.store_id) !== parsedStoreId) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const period = getPeriod(req, res);
    if (period === null) return;
    const token = req.headers.authorization?.split(" ")[1];
    const data = await service.getTopProducts(
      parsedStoreId,
      parsedLimit,
      token,
      period,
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

    const period = getPeriod(req, res);
    if (period === null) return;
    const topLimit = req.query.top_limit === undefined ? 5 : Number(req.query.top_limit);
    if (!Number.isInteger(topLimit) || topLimit < 1 || topLimit > 50) {
      return res.status(400).json({ error: "top_limit must be between 1 and 50" });
    }
    const token = req.headers.authorization?.split(" ")[1];
    const data = await service.getSummary(parsedStoreId, token, period, topLimit);

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getEmployeePerformance = async (req, res) => {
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

  const period = getPeriod(req, res);
  if (period === null) return;

  try {
    const token = req.headers.authorization?.split(" ")[1];
    const data = await service.getEmployeePerformance(storeId, period, token);
    return res.json(data);
  } catch (err) {
    console.error("Failed to load employee performance:", err);
    return res.status(502).json({ error: "Failed to load employee performance" });
  }
};

exports.getTopCustomers = async (req, res) => {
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
  const period = getPeriod(req, res);
  if (period === null) return;

  try {
    const token = req.headers.authorization?.split(" ")[1];
    const data = await service.getTopCustomers(storeId, period, token);
    return res.json(data);
  } catch (err) {
    console.error("Failed to load top customers:", err);
    return res.status(502).json({ error: "Failed to load top customers" });
  }
};
