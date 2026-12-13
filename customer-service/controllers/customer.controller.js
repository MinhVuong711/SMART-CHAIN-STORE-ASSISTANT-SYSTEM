const service = require("../services/customer.service");

//CREATE
exports.create = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { name, phone, store_id } = req.body;

    if (!name || !phone) {
      return res.status(400).json({ error: "Missing name or phone" });
    }

    if (typeof name !== "string" || typeof phone !== "string") {
      return res
        .status(400)
        .json({ error: "Name and phone must be strings" });
    }

    if (name.trim() === "") {
      return res.status(400).json({ error: "Name cannot be empty" });
    }

    // validate phone format
    if (!/^[0-9]{9,11}$/.test(phone.trim())) {
      return res.status(400).json({ error: "Invalid phone format" });
    }

    const user = req.user;
    const targetStoreId = user.role === "admin" ? Number(store_id) : Number(user.store_id);

    if (!Number.isInteger(Number(targetStoreId)) || Number(targetStoreId) <= 0) {
      return res.status(400).json({ error: "Invalid store_id" });
    }
    if (user.role !== "admin" && (!Number.isInteger(Number(user.store_id)) || Number(user.store_id) <= 0)) {
      return res.status(403).json({ error: "Account is not assigned to a store" });
    }

    const customerType = req.body.customer_type ?? "regular";
    if (!["regular", "vip"].includes(customerType)) {
      return res.status(400).json({ error: "customer_type must be regular or vip" });
    }
    const result = await service.create({
      ...req.body,
      store_id: Number(targetStoreId),
      customer_type: customerType || "regular",
    });

    res.status(201).json(result);
  } catch (err) {
    res.status(err.statusCode === 400 ? 400 : 500).json({ error: err.message });
  }
};

// GET ALL
exports.getAll = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const user = req.user;

    let data;
    const queryStoreId = req.query.store_id;

    if (user.role === "admin") {
      if (queryStoreId !== undefined) {
        const parsedStoreId = Number(queryStoreId);

        if (!Number.isInteger(parsedStoreId) || parsedStoreId <= 0) {
          return res.status(400).json({ error: "Invalid store_id" });
        }

        data = await service.getAll(parsedStoreId);
      } else {
        data = await service.getAll();
      }
    }
    // Managers and staff are always scoped to the store in their token.
    else {
      const assignedStoreId = Number(user.store_id);
      if (!Number.isInteger(assignedStoreId) || assignedStoreId <= 0) {
        return res.status(403).json({ error: "Account is not assigned to a store" });
      }
      if (queryStoreId !== undefined && Number(queryStoreId) !== Number(user.store_id)) {
        return res.status(403).json({ error: "Forbidden" });
      }
      data = await service.getAll(assignedStoreId);
    }

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getAggregateCounts = async (req, res) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: "Unauthorized" });
    const requestedStoreId = req.query.store_id === undefined && user.role !== "admin"
      ? user.store_id
      : req.query.store_id;
    const storeId = Number(requestedStoreId);
    if (!Number.isInteger(storeId) || storeId <= 0) return res.status(400).json({ error: "Invalid store_id" });
    if (user.role !== "admin" && Number(user.store_id) !== storeId) return res.status(403).json({ error: "Forbidden" });
    return res.json({ store_id: storeId, ...(await service.getAggregateCounts(storeId)) });
  } catch (err) {
    return res.status(500).json({ error: "Failed to aggregate customer counts" });
  }
};

// GET BY ID
exports.getById = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    // validate id
    if (!Number.isInteger(Number(req.params.id))) {
      return res.status(400).json({ error: "Invalid ID" });
    }

    const user = req.user;
    if (user.role !== "admin" && (!Number.isInteger(Number(user.store_id)) || Number(user.store_id) <= 0)) {
      return res.status(403).json({ error: "Account is not assigned to a store" });
    }

    let data;

    if (user.role === "admin") {
      data = await service.getById(req.params.id); // admin xem tất cả
    } else {
      data = await service.getById(req.params.id, user.store_id); // staff bị giới hạn
    }

    if (!data) {
      return res.status(404).json({ error: "Customer not found" });
    }

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// UPDATE
exports.update = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    // validate id
    if (!Number.isInteger(Number(req.params.id))) {
      return res.status(400).json({ error: "Invalid ID" });
    }

    let { name, phone, email, customer_type: customerType } = req.body;
    if (customerType !== undefined && !["regular", "vip"].includes(customerType)) {
      return res.status(400).json({ error: "customer_type must be regular or vip" });
    }

    if (name !== undefined) {
      if (name === null || typeof name !== "string") {
        return res.status(400).json({ error: "Name must be a string" });
      }
      name = name.trim();
    }

    if (phone !== undefined) {
      if (phone === null || typeof phone !== "string") {
        return res.status(400).json({ error: "Phone must be a string" });
      }
      phone = phone.trim();
    }

    if (email !== undefined && email !== null) {
      if (typeof email !== "string") {
        return res.status(400).json({ error: "Email must be a string or null" });
      }
      email = email.trim();
    }

    // validate body (phải có ít nhất 1 field)
    if (name === undefined && phone === undefined && email === undefined && customerType === undefined) {
      return res.status(400).json({ error: "No data to update" });
    }

    // validate empty string
    if (name !== undefined && name === "") {
      return res.status(400).json({ error: "Name cannot be empty" });
    }

    // validate phone format
    if (phone !== undefined && !/^[0-9]{9,11}$/.test(phone)) {
      return res.status(400).json({ error: "Invalid phone format" });
    }

    const user = req.user;
    if (user.role !== "admin" && (!Number.isInteger(Number(user.store_id)) || Number(user.store_id) <= 0)) {
      return res.status(403).json({ error: "Account is not assigned to a store" });
    }

    const result = await service.update(
      req.params.id,
      { name, phone, email, customer_type: customerType },
      user.role === "admin" ? null : user.store_id,
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Customer not found" });
    }

    res.json({ message: "Updated" });
  } catch (err) {
    res.status(err.statusCode === 400 ? 400 : 500).json({ error: err.message });
  }
};

// DELETE
exports.remove = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    //validate id
    if (!Number.isInteger(Number(req.params.id))) {
      return res.status(400).json({ error: "Invalid ID" });
    }

    const user = req.user;
    if (user.role !== "admin" && (!Number.isInteger(Number(user.store_id)) || Number(user.store_id) <= 0)) {
      return res.status(403).json({ error: "Account is not assigned to a store" });
    }

    const result = await service.remove(
      req.params.id,
      user.role === "admin" ? null : user.store_id,
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Customer not found" });
    }

    res.json({ message: "Deleted" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
