const service = require("../services/product.service");

exports.getCategories = async (req, res) => {
  try {
    const categories = await service.getCategories();
    return res.json(categories);
  } catch (error) {
    console.error("Failed to load product categories:", error);
    return res.status(500).json({ error: "Unable to load product categories" });
  }
};

exports.createCategory = async (req, res) => {
  try {
    const category = await service.createCategory(req.body?.name);
    return res.status(201).json(category);
  } catch (error) {
    const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
    if (statusCode >= 500) console.error("Failed to create product category:", error);
    return res.status(statusCode).json({ error: statusCode >= 500 ? "Unable to create product category" : error.message });
  }
};

exports.updateCategory = async (req, res) => {
  try {
    const result = await service.updateCategory(req.params.id, req.body?.name);
    if (result.found === false) return res.status(404).json({ error: "Category not found" });
    return res.json({ message: "Category updated" });
  } catch (error) {
    const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
    if (statusCode >= 500) console.error("Failed to update product category:", error);
    return res.status(statusCode).json({ error: statusCode >= 500 ? "Unable to update product category" : error.message });
  }
};

exports.deleteCategory = async (req, res) => {
  try {
    const result = await service.deleteCategory(req.params.id);
    if (result.affectedRows === 0) return res.status(404).json({ error: "Category not found" });
    return res.json({ message: "Category deleted" });
  } catch (error) {
    const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
    if (statusCode >= 500) console.error("Failed to delete product category:", error);
    return res.status(statusCode).json({ error: statusCode >= 500 ? "Unable to delete product category" : error.message });
  }
};

// GET ALL
exports.getAll = async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ error: "Unauthorized" });
    const { store_id } = req.params;

    // validate store_id
    if (!Number.isInteger(Number(store_id))) {
      return res.status(400).json({ error: "Invalid store_id" });
    }
    if (req.user.role !== "admin" && Number(req.user.store_id) !== Number(store_id)) {
      return res.status(403).json({ error: "Forbidden: wrong store" });
    }

    const data = await service.getAll(Number(store_id));

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// GET BY ID
exports.getById = async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ error: "Unauthorized" });
    const { id, store_id } = req.params;

    // validate id
    if (!Number.isInteger(Number(id))) {
      return res.status(400).json({ error: "Invalid ID" });
    }

    // validate store_id
    if (!Number.isInteger(Number(store_id))) {
      return res.status(400).json({ error: "Invalid store_id" });
    }
    if (req.user.role !== "admin" && Number(req.user.store_id) !== Number(store_id)) {
      return res.status(403).json({ error: "Forbidden: wrong store" });
    }

    const data = await service.getById(Number(id), Number(store_id));

    if (!data) {
      return res.status(404).json({ error: "Product not found" });
    }

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// CREATE (ADMIN + STAFF)
exports.create = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { store_id } = req.params;
    const {
      name,
      price,
      description = "",
      stock_quantity = 0,
      stock_capacity = null,
      is_active = true,
    } = req.body;

    const parsedStoreId = Number(store_id);
    const parsedPrice = Number(price);
    const parsedStockQuantity = Number(stock_quantity);
    const parsedStockCapacity = stock_capacity === null || stock_capacity === ""
      ? null
      : Number(stock_capacity);

    if (typeof name !== "string") {
      return res.status(400).json({ error: "Product name must be a string" });
    }

    if (description !== undefined && description !== null && typeof description !== "string") {
      return res
        .status(400)
        .json({ error: "Description must be a string or null" });
    }

    // validate input
    if (
      name.trim() === "" ||
      isNaN(parsedPrice) ||
      parsedPrice <= 0 ||
      !Number.isInteger(parsedStoreId) ||
      !Number.isInteger(parsedStockQuantity) ||
      parsedStockQuantity < 0 ||
      (parsedStockCapacity !== null && (!Number.isInteger(parsedStockCapacity) || parsedStockCapacity < 0)) ||
      (typeof is_active !== "boolean" && is_active !== 0 && is_active !== 1)
    ) {
      return res.status(400).json({ error: "Invalid data" });
    }

    // CHECK QUYỀN STORE
    if (req.user.role !== "admin" && Number(req.user.store_id) !== parsedStoreId) {
      return res.status(403).json({ error: "Forbidden: wrong store" });
    }

    const result = await service.create({
      name,
      price: parsedPrice,
      description,
      store_id: parsedStoreId,
      stock_quantity: parsedStockQuantity,
      stock_capacity: parsedStockCapacity,
      is_active: Boolean(is_active),
      category_id: req.body?.category_id ?? null,
    });

    res.status(201).json(result);
  } catch (err) {
    const statusCode = Number.isInteger(err.statusCode) ? err.statusCode : 500;
    if (statusCode >= 500) console.error("Failed to create product:", err);
    res.status(statusCode).json({ error: statusCode >= 500 ? "Unable to create product" : err.message });
  }
};

// UPDATE (ADMIN + STAFF)
exports.update = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { id, store_id } = req.params;
    const { name, price, description, stock_quantity, stock_capacity, is_active, category_id } = req.body;

    const parsedId = Number(id);
    const parsedStoreId = Number(store_id);
    const parsedPrice = price !== undefined ? Number(price) : undefined;
    const parsedStockQuantity = stock_quantity !== undefined ? Number(stock_quantity) : undefined;
    const parsedStockCapacity = stock_capacity === undefined
      ? undefined
      : stock_capacity === null || stock_capacity === ""
        ? null
        : Number(stock_capacity);

    // validate id
    if (!Number.isInteger(parsedId)) {
      return res.status(400).json({ error: "Invalid ID" });
    }

    // validate store_id
    if (!Number.isInteger(parsedStoreId)) {
      return res.status(400).json({ error: "Invalid store_id" });
    }

    if (name !== undefined && (name === null || typeof name !== "string")) {
      return res.status(400).json({ error: "Product name must be a string" });
    }

    if (description !== undefined && description !== null && typeof description !== "string") {
      return res
        .status(400)
        .json({ error: "Description must be a string or null" });
    }
    if (parsedStockQuantity !== undefined
      && (!Number.isInteger(parsedStockQuantity) || parsedStockQuantity < 0)) {
      return res.status(400).json({ error: "Invalid stock_quantity" });
    }
    if (parsedStockCapacity !== undefined && parsedStockCapacity !== null
      && (!Number.isInteger(parsedStockCapacity) || parsedStockCapacity < 0)) {
      return res.status(400).json({ error: "Invalid stock_capacity" });
    }
    if (is_active !== undefined && typeof is_active !== "boolean" && is_active !== 0 && is_active !== 1) {
      return res.status(400).json({ error: "Invalid is_active" });
    }

    // CHECK QUYỀN STORE
    if (req.user.role !== "admin" && Number(req.user.store_id) !== parsedStoreId) {
      return res.status(403).json({ error: "Forbidden: wrong store" });
    }

    // phải có ít nhất 1 field
    if (
      name === undefined &&
      parsedPrice === undefined &&
      description === undefined &&
      parsedStockQuantity === undefined &&
      parsedStockCapacity === undefined &&
      is_active === undefined &&
      category_id === undefined
    ) {
      return res.status(400).json({ error: "No data to update" });
    }

    // validate price
    if (parsedPrice !== undefined && (isNaN(parsedPrice) || parsedPrice <= 0)) {
      return res.status(400).json({ error: "Invalid price" });
    }

    const result = await service.update(parsedId, {
      name,
      price: parsedPrice,
      description,
      store_id: parsedStoreId,
      stock_quantity: parsedStockQuantity,
      stock_capacity: parsedStockCapacity,
      is_active: is_active === undefined ? undefined : Boolean(is_active),
      category_id,
    }, req.user);

    if (result.found === false || (result.found !== true && result.affectedRows === 0)) {
      return res.status(404).json({ error: "Product not found" });
    }

    res.json({ message: "Updated successfully" });
  } catch (err) {
    const statusCode = Number.isInteger(err.statusCode) ? err.statusCode : 500;
    if (statusCode >= 500) console.error(err);
    res.status(statusCode).json({
      error: statusCode >= 500 ? "Update failed" : err.message,
    });
  }
};

// ADJUST STOCK ATOMICALLY (ADMIN + STAFF)
exports.adjustStock = async (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const parsedId = Number(req.params.id);
  const parsedStoreId = Number(req.params.store_id);
  const delta = req.body?.delta;

  if (!Number.isInteger(parsedId) || parsedId <= 0
    || !Number.isInteger(parsedStoreId) || parsedStoreId <= 0) {
    return res.status(400).json({ error: "Invalid product or store ID" });
  }
  if (!Number.isInteger(delta) || delta === 0) {
    return res.status(400).json({ error: "delta must be a non-zero integer" });
  }
  if (req.user.role === "staff" && req.user.service !== "order-service") {
    return res.status(403).json({ error: "Staff cannot adjust inventory directly" });
  }
  if (req.user.role !== "admin" && Number(req.user.store_id) !== parsedStoreId) {
    return res.status(403).json({ error: "Forbidden: wrong store" });
  }

  try {
    const inventory = await service.adjustStock(parsedId, parsedStoreId, delta, req.user);
    res.json({ product_id: parsedId, ...inventory });
  } catch (err) {
    const statusCode = Number.isInteger(err.statusCode) ? err.statusCode : 500;
    if (statusCode >= 500) console.error(err);
    res.status(statusCode).json({
      error: statusCode >= 500 ? "Unable to update product inventory" : err.message,
    });
  }
};

// DELETE (ADMIN + STAFF)
exports.remove = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { id, store_id } = req.params;

    const parsedId = Number(id);
    const parsedStoreId = Number(store_id);

    // validate id
    if (!Number.isInteger(parsedId)) {
      return res.status(400).json({ error: "Invalid ID" });
    }

    // validate store_id
    if (!Number.isInteger(parsedStoreId)) {
      return res.status(400).json({ error: "Invalid store_id" });
    }

    // CHECK QUYỀN STORE
    if (req.user.role !== "admin" && Number(req.user.store_id) !== parsedStoreId) {
      return res.status(403).json({ error: "Forbidden: wrong store" });
    }

    const result = await service.remove(parsedId, parsedStoreId);

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Product not found" });
    }

    res.json({ message: "Deleted successfully" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
