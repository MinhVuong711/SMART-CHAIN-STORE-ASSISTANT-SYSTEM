const db = require("../db");

function productError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

// GET ALL
exports.getAll = async (store_id) => {
  const [rows] = await db.query(
    "SELECT * FROM products WHERE store_id=? AND is_deleted=0 ORDER BY id DESC",
    [store_id],
  );
  return rows;
};

// GET BY ID
exports.getById = async (id, store_id) => {
  const [rows] = await db.query(
    "SELECT * FROM products WHERE id=? AND store_id=? AND is_deleted=0",
    [id, store_id],
  );

  return rows[0];
};

exports.getCategories = async () => {
  const [rows] = await db.query(
    "SELECT id, name FROM product_categories ORDER BY name, id",
  );
  return rows;
};

exports.createCategory = async (name) => {
  const normalizedName = typeof name === "string" ? name.trim() : "";
  if (!normalizedName) throw productError("Category name is required", 400);
  if (normalizedName.length > 100) throw productError("Category name must be 100 characters or fewer", 400);
  try {
    const [result] = await db.query(
      "INSERT INTO product_categories (name) VALUES (?)",
      [normalizedName],
    );
    return { id: result.insertId, name: normalizedName };
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") throw productError("Category name already exists", 409);
    throw error;
  }
};

exports.updateCategory = async (id, name) => {
  const categoryId = Number(id);
  const normalizedName = typeof name === "string" ? name.trim() : "";
  if (!Number.isInteger(categoryId) || categoryId <= 0) throw productError("Invalid category ID", 400);
  if (!normalizedName) throw productError("Category name is required", 400);
  if (normalizedName.length > 100) throw productError("Category name must be 100 characters or fewer", 400);
  try {
    const [categories] = await db.query(
      "SELECT id FROM product_categories WHERE id = ?",
      [categoryId],
    );
    if (!categories.length) return { found: false, affectedRows: 0 };
    const [result] = await db.query(
      "UPDATE product_categories SET name = ? WHERE id = ?",
      [normalizedName, categoryId],
    );
    return { ...result, found: true };
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") throw productError("Category name already exists", 409);
    throw error;
  }
};

exports.deleteCategory = async (id) => {
  const categoryId = Number(id);
  if (!Number.isInteger(categoryId) || categoryId <= 0) throw productError("Invalid category ID", 400);
  const [products] = await db.query(
    "SELECT COUNT(*) AS product_count FROM products WHERE category_id = ?",
    [categoryId],
  );
  if (Number(products[0]?.product_count) > 0) {
    throw productError("Cannot delete a category assigned to products", 409);
  }
  try {
    const [result] = await db.query(
      "DELETE FROM product_categories WHERE id = ?",
      [categoryId],
    );
    return result;
  } catch (error) {
    if (error.code === "ER_ROW_IS_REFERENCED_2") {
      throw productError("Cannot delete a category assigned to products", 409);
    }
    throw error;
  }
};

// CREATE PRODUCT
exports.create = async (data) => {
  let {
    name,
    price,
    description,
    store_id,
    stock_quantity = 0,
    stock_capacity = null,
    is_active = true,
    category_id = null,
  } = data;

  // cho service tự bảo vệ bản thân hẹ hẹ
  name = name?.trim();

  if (!name || name.length === 0) {
    throw productError("Product name is required", 400);
  }

  if (!Number.isFinite(price) || price <= 0) {
    throw productError("Invalid price", 400);
  }

  if (!Number.isInteger(Number(store_id))) {
    throw productError("Invalid store_id", 400);
  }

  stock_quantity = Number(stock_quantity);
  stock_capacity = stock_capacity === null || stock_capacity === "" ? null : Number(stock_capacity);
  if (!Number.isInteger(stock_quantity) || stock_quantity < 0
    || (stock_capacity !== null && (!Number.isInteger(stock_capacity) || stock_capacity < 0))) {
    throw productError("Invalid stock quantity or capacity", 400);
  }
  if (stock_capacity !== null && stock_quantity > stock_capacity) {
    throw productError("Tồn kho không được vượt quá sức chứa tối đa.", 400);
  }
  if (typeof is_active !== "boolean" && is_active !== 0 && is_active !== 1) {
    throw productError("Invalid product status", 400);
  }
  const categoryId = category_id === null || category_id === "" ? null : Number(category_id);
  if (categoryId !== null) {
    if (!Number.isInteger(categoryId) || categoryId <= 0) throw productError("Invalid category_id", 400);
    const [categories] = await db.query(
      "SELECT id FROM product_categories WHERE id = ?",
      [categoryId],
    );
    if (!categories.length) throw productError("Category not found", 404);
  }

  const [result] = await db.query(
    "INSERT INTO products (name, price, description, store_id, stock_quantity, stock_capacity, is_active, category_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [name, price, description || null, store_id, stock_quantity, stock_capacity, Number(is_active), categoryId],
  );

  return {
    message: "Created product",
    id: result.insertId,
  };
};

// UPDATE PRODUCT
exports.update = async (id, data, actor = null) => {
  let {
    name,
    price,
    description,
    store_id,
    stock_quantity,
    stock_capacity,
    is_active,
    category_id,
  } = data;

  // VALIDATE ID + STORE_ID
  if (!Number.isInteger(Number(id))) {
    throw productError("Invalid product id", 400);
  }

  if (!Number.isInteger(Number(store_id))) {
    throw productError("Invalid store_id", 400);
  }

  let query = "UPDATE products SET ";
  let updates = [];
  let params = [];

  // VALIDATE NAME
  if (name !== undefined) {
    name = name?.trim();

    if (!name) {
      throw productError("Product name cannot be empty", 400);
    }

    updates.push("name=?");
    params.push(name);
  }

  // VALIDATE PRICE
  if (price !== undefined) {
    if (!Number.isFinite(price) || price <= 0) {
      throw productError("Invalid price", 400);
    }

    updates.push("price=?");
    params.push(price);
  }

  // CLEAN DESCRIPTION
  if (description !== undefined) {
    description = description?.trim() || null;

    updates.push("description=?");
    params.push(description);
  }

  if (stock_quantity !== undefined) {
    stock_quantity = Number(stock_quantity);
    if (!Number.isInteger(stock_quantity) || stock_quantity < 0) {
      throw productError("Invalid stock quantity", 400);
    }
    updates.push("stock_quantity=?");
    params.push(stock_quantity);
  }

  if (stock_capacity !== undefined) {
    if (stock_capacity === null || stock_capacity === "") {
      updates.push("stock_capacity=?");
      params.push(null);
    } else {
      stock_capacity = Number(stock_capacity);
      if (!Number.isInteger(stock_capacity) || stock_capacity < 0) {
        throw productError("Invalid stock capacity", 400);
      }
      updates.push("stock_capacity=?");
      params.push(stock_capacity);
    }
  }

  if (is_active !== undefined) {
    if (typeof is_active !== "boolean" && is_active !== 0 && is_active !== 1) {
      throw productError("Invalid product status", 400);
    }
    updates.push("is_active=?");
    params.push(Number(is_active));
  }

  if (category_id !== undefined) {
    const categoryId = category_id === null || category_id === "" ? null : Number(category_id);
    if (categoryId !== null) {
      if (!Number.isInteger(categoryId) || categoryId <= 0) throw productError("Invalid category_id", 400);
      const [categories] = await db.query(
        "SELECT id FROM product_categories WHERE id = ?",
        [categoryId],
      );
      if (!categories.length) throw productError("Category not found", 404);
    }
    updates.push("category_id=?");
    params.push(categoryId);
  }

  // safety
  if (updates.length === 0) {
    throw productError("No fields to update", 400);
  }

  query += updates.join(", ");

  const updatesInventory = stock_quantity !== undefined || stock_capacity !== undefined;
  if (updatesInventory) {
    const connection = await db.getConnection();
    let transactionStarted = false;
    try {
      await connection.beginTransaction();
      transactionStarted = true;
      const [products] = await connection.query(
        "SELECT stock_quantity, stock_capacity FROM products WHERE id=? AND store_id=? AND is_deleted=0 FOR UPDATE",
        [id, store_id],
      );
      if (!products.length) {
        throw productError("Product not found", 404);
      }

      const currentStock = products[0].stock_quantity === null
        ? null
        : Number(products[0].stock_quantity);
      const currentCapacity = products[0].stock_capacity === null
        ? null
        : Number(products[0].stock_capacity);
      const nextStock = stock_quantity === undefined ? currentStock : stock_quantity;
      const nextCapacity = stock_capacity === undefined ? currentCapacity : stock_capacity;
      if (nextStock !== null && nextCapacity !== null && nextStock > nextCapacity) {
        throw productError("Tồn kho không được vượt quá sức chứa tối đa.", 400);
      }

      const [result] = await connection.query(
        `${query} WHERE id=? AND store_id=? AND is_deleted=0`,
        [...params, id, store_id],
      );
      if (actor) {
        const quantityChanged = stock_quantity !== undefined && stock_quantity !== currentStock;
        const capacityChanged = stock_capacity !== undefined && stock_capacity !== currentCapacity;
        if (quantityChanged || capacityChanged) {
          const action = quantityChanged ? "inventory.adjust" : "inventory.capacity.update";
          const metadata = {
            stock_before: currentStock,
            stock_after: nextStock,
            capacity_before: currentCapacity,
            capacity_after: nextCapacity,
          };
          await connection.query(
            `INSERT INTO audit_logs
              (actor_id, actor_role, action, entity_type, entity_id, store_id, metadata)
             VALUES (?, ?, ?, 'product', ?, ?, ?)`,
            [Number(actor.id), actor.role, action, String(id), Number(store_id), JSON.stringify(metadata)],
          );
        }
      }
      await connection.commit();
      transactionStarted = false;
      return {
        message: "Updated",
        affectedRows: result.affectedRows,
        found: true,
      };
    } catch (error) {
      if (transactionStarted) await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  const [result] = await db.query(`${query} WHERE id=? AND store_id=? AND is_deleted=0`, [
    ...params,
    id,
    store_id,
  ]);

  return {
    message: "Updated",
    affectedRows: result.affectedRows,
    found: result.affectedRows > 0,
  };
};

exports.adjustStock = async (id, storeId, delta, actor) => {
  if (!Number.isInteger(Number(id)) || Number(id) <= 0
    || !Number.isInteger(Number(storeId)) || Number(storeId) <= 0
    || !Number.isInteger(delta) || delta === 0) {
    throw productError("Invalid stock adjustment", 400);
  }

  const connection = await db.getConnection();
  const allowDeleted = actor?.service === "order-service";
  const activeProductFilter = allowDeleted ? "" : " AND is_deleted=0";
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [products] = await connection.query(
      `SELECT stock_quantity, stock_capacity FROM products WHERE id=? AND store_id=?${activeProductFilter} FOR UPDATE`,
      [id, storeId],
    );
    if (!products.length) {
      throw productError("Product not found", 404);
    }

    const currentStock = products[0].stock_quantity === null
      ? null
      : Number(products[0].stock_quantity);
    const capacity = products[0].stock_capacity === null
      ? null
      : Number(products[0].stock_capacity);
    if (currentStock === null) {
      throw productError("Chưa cập nhật tồn kho cho sản phẩm này.", 409);
    }

    const nextStock = currentStock + delta;
    if (nextStock < 0) {
      throw productError(`Không đủ tồn kho: hiện còn ${currentStock}, cần ${-delta}.`, 409);
    }
    if (capacity !== null && nextStock > capacity) {
      throw productError("Tồn kho không được vượt quá sức chứa tối đa.", 409);
    }

    const [result] = await connection.query(
      `UPDATE products SET stock_quantity=? WHERE id=? AND store_id=?${activeProductFilter}`,
      [nextStock, id, storeId],
    );
    if (result.affectedRows !== 1) {
      throw productError("Không thể cập nhật tồn kho sản phẩm.", 500);
    }
    if (actor) {
      await connection.query(
        `INSERT INTO audit_logs
          (actor_id, actor_role, action, entity_type, entity_id, store_id, metadata)
         VALUES (?, ?, 'inventory.adjust', 'product', ?, ?, ?)`,
        [Number(actor.id), actor.role, String(id), Number(storeId), JSON.stringify({ delta, stock_before: currentStock, stock_after: nextStock })],
      );
    }

    await connection.commit();
    transactionStarted = false;
    return { stock_quantity: nextStock, stock_capacity: capacity };
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// DELETE PRODUCT
exports.remove = async (id, store_id) => {
  const [result] = await db.query(
    "UPDATE products SET is_deleted=1, deleted_at=NOW() WHERE id=? AND store_id=? AND is_deleted=0",
    [id, store_id],
  );

  return {
    message: "Deleted",
    affectedRows: result.affectedRows,
  };
};
