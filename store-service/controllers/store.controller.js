const service = require("../services/store.service");

// CREATE STORE (admin only)
exports.create = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { name, address, phone } = req.body;

    if (!name) {
      return res.status(400).json({ error: "Store name is required" });
    }

    if (typeof name !== "string") {
      return res.status(400).json({ error: "Store name must be a string" });
    }

    if (name.trim() === "") {
      return res.status(400).json({ error: "Store name cannot be empty" });
    }

    if (address !== undefined && address !== null && typeof address !== "string") {
      return res
        .status(400)
        .json({ error: "Store address must be a string or null" });
    }
    if (phone !== undefined && phone !== null && typeof phone !== "string") {
      return res.status(400).json({ error: "Store phone must be a string or null" });
    }

    const result = await service.create({ name, address, phone });

    res.status(201).json(result);
  } catch (err) {
    if (err.message.includes("exists")) {
      return res.status(400).json({ error: err.message });
    }

    res.status(500).json({ error: err.message });
  }
};

// GET ALL (admin only)
exports.getAll = async (req, res) => {
  try {
    let { page = 1, limit = 10 } = req.query;

    page = Number(page);
    limit = Number(limit);

    if (!Number.isInteger(page) || page <= 0) {
      return res.status(400).json({ error: "Invalid page" });
    }

    if (!Number.isInteger(limit) || limit <= 0) {
      return res.status(400).json({ error: "Invalid limit" });
    }

    const data = await service.getAll(page, limit);

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// GET BY ID (all roles are restricted to their assigned store)
exports.getById = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: "Invalid ID" });
    }
    if (req.user.role !== "admin" && Number(req.user.store_id) !== id) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const data = await service.getById(id);

    if (!data) {
      return res.status(404).json({ error: "Store not found" });
    }

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// UPDATE (managers can update contact details for their own store)
exports.update = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const id = Number(req.params.id);

    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: "Invalid ID" });
    }

    const { name, address, phone } = req.body;
    if (req.user.role === "manager" && Number(req.user.store_id) !== id) {
      return res.status(403).json({ error: "Forbidden" });
    }
    if (req.user.role === "manager" && name !== undefined) {
      return res.status(403).json({ error: "Managers cannot change the store name" });
    }

    if (name === undefined && address === undefined && phone === undefined) {
      return res.status(400).json({ error: "No data to update" });
    }

    if (name !== undefined) {
      if (name === null || typeof name !== "string") {
        return res.status(400).json({ error: "Store name must be a string" });
      }

      if (name.trim() === "") {
        return res.status(400).json({ error: "Store name cannot be empty" });
      }
    }

    if (address !== undefined && address !== null && typeof address !== "string") {
      return res
        .status(400)
        .json({ error: "Store address must be a string or null" });
    }
    if (phone !== undefined && phone !== null && typeof phone !== "string") {
      return res.status(400).json({ error: "Store phone must be a string or null" });
    }

    const result = await service.update(id, { name, address, phone });

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Store not found" });
    }

    res.json({ message: "Updated successfully" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// DELETE (soft delete - admin only)
exports.remove = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const id = Number(req.params.id);

    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: "Invalid ID" });
    }

    const result = await service.remove(id);

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Store not found" });
    }

    res.json({ message: "Deleted successfully" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
