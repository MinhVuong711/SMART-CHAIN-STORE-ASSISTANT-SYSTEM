const authService = require("../services/auth.service");

// REGISTER
exports.register = async (req, res) => {
  try {
    const { username, password, store_id } = req.body;

    // validate required
    if (!username || !password || store_id === undefined) {
      return res.status(400).json({
        error: "username, password, store_id are required",
      });
    }

    // validate format store_id
    if (!Number.isInteger(Number(store_id)) || Number(store_id) <= 0) {
      return res.status(400).json({
        error: "Invalid store_id",
      });
    }

    const result = await authService.register({
      username,
      password,
      store_id: Number(store_id),
    });

    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

// LOGIN
exports.login = async (req, res) => {
  try {
    const { username, password } = req.body;

    // 🔥 thêm validate nhẹ (thiếu là fail sớm)
    if (!username || !password) {
      return res.status(400).json({
        error: "username and password are required",
      });
    }

    const result = await authService.login({ username, password });

    res.json(result);
  } catch (err) {
    res.status(401).json({ error: err.message });
  }
};

exports.getStaffCounts = async (req, res) => {
  try {
    const counts = await authService.getStaffCounts();
    res.json(counts);
  } catch (err) {
    console.error("getStaffCounts error:", err.message);
    res.status(500).json({ error: "Unable to load staff counts" });
  }
};

exports.getStoreStaff = async (req, res) => {
  const storeId = Number(req.params.store_id);
  if (!Number.isInteger(storeId) || storeId <= 0) {
    return res.status(400).json({ error: "Invalid store_id" });
  }
  try {
    const staff = await authService.getStoreStaff(storeId);
    res.json(staff);
  } catch (err) {
    console.error("getStoreStaff error:", err.message);
    res.status(500).json({ error: "Unable to load store staff" });
  }
};

exports.getStoreOrderCreators = async (req, res) => {
  const storeId = Number(req.params.store_id);
  if (!Number.isInteger(storeId) || storeId <= 0) {
    return res.status(400).json({ error: "Invalid store_id" });
  }
  if (req.user.role !== "admin" && Number(req.user.store_id) !== storeId) {
    return res.status(403).json({ error: "Forbidden" });
  }
  try {
    const creators = await authService.getStoreOrderCreators(storeId);
    res.json(creators);
  } catch (err) {
    console.error("getStoreOrderCreators error:", err.message);
    res.status(500).json({ error: "Unable to load order creators" });
  }
};