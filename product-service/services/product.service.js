const db = require("../db");

function productError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

// GET ALL
exports.getAll = async (store_id) => {
  const [rows] = await db.query(
    "SELECT * FROM products WHERE store_id=? ORDER BY id DESC",
    [store_id],
  );
  return rows;
};

// GET BY ID
exports.getById = async (id, store_id) => {
  const [rows] = await db.query(
    "SELECT * FROM products WHERE id=? AND store_id=?",
    [id, store_id],
  );

  return rows[0];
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
  } = data;

  // cho service tự bảo vệ bản thân hẹ hẹ
  name = name?.trim();

  if (!name || name.length === 0) {
    throw new Error("Product name is required");
  }

  if (!Number.isFinite(price) || price <= 0) {
    throw new Error("Invalid price");
  }

  if (!Number.isInteger(Number(store_id))) {
    throw new Error("Invalid store_id");
  }

  stock_quantity = Number(stock_quantity);
  stock_capacity = stock_capacity === null || stock_capacity === "" ? null : Number(stock_capacity);
  if (!Number.isInteger(stock_quantity) || stock_quantity < 0
    || (stock_capacity !== null && (!Number.isInteger(stock_capacity) || stock_capacity < 0))) {
    throw new Error("Invalid stock quantity or capacity");
  }
  if (stock_capacity !== null && stock_quantity > stock_capacity) {
    throw productError("Tồn kho không được vượt quá sức chứa tối đa.", 400);
  }
  if (typeof is_active !== "boolean" && is_active !== 0 && is_active !== 1) {
    throw new Error("Invalid product status");
  }

  const [result] = await db.query(
    "INSERT INTO products (name, price, description, store_id, stock_quantity, stock_capacity, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [name, price, description || null, store_id, stock_quantity, stock_capacity, Number(is_active)],
  );

  return {
    message: "Created product",
    id: result.insertId,
  };
};

// UPDATE PRODUCT
exports.update = async (id, data) => {
  let {
    name,
    price,
    description,
    store_id,
    stock_quantity,
    stock_capacity,
    is_active,
  } = data;

  // VALIDATE ID + STORE_ID
  if (!Number.isInteger(Number(id))) {
    throw new Error("Invalid product id");
  }

  if (!Number.isInteger(Number(store_id))) {
    throw new Error("Invalid store_id");
  }

  let query = "UPDATE products SET ";
  let updates = [];
  let params = [];

  // VALIDATE NAME
  if (name !== undefined) {
    name = name?.trim();

    if (!name) {
      throw new Error("Product name cannot be empty");
    }

    updates.push("name=?");
    params.push(name);
  }

  // VALIDATE PRICE
  if (price !== undefined) {
    if (!Number.isFinite(price) || price <= 0) {
      throw new Error("Invalid price");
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
      throw new Error("Invalid stock quantity");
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
        throw new Error("Invalid stock capacity");
      }
      updates.push("stock_capacity=?");
      params.push(stock_capacity);
    }
  }

  if (is_active !== undefined) {
    if (typeof is_active !== "boolean" && is_active !== 0 && is_active !== 1) {
      throw new Error("Invalid product status");
    }
    updates.push("is_active=?");
    params.push(Number(is_active));
  }

  // safety
  if (updates.length === 0) {
    throw new Error("No fields to update");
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
        "SELECT stock_quantity, stock_capacity FROM products WHERE id=? AND store_id=? FOR UPDATE",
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
        `${query} WHERE id=? AND store_id=?`,
        [...params, id, store_id],
      );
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

  const [result] = await db.query(`${query} WHERE id=? AND store_id=?`, [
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

exports.adjustStock = async (id, storeId, delta) => {
  if (!Number.isInteger(Number(id)) || Number(id) <= 0
    || !Number.isInteger(Number(storeId)) || Number(storeId) <= 0
    || !Number.isInteger(delta) || delta === 0) {
    throw productError("Invalid stock adjustment", 400);
  }

  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [products] = await connection.query(
      "SELECT stock_quantity, stock_capacity FROM products WHERE id=? AND store_id=? FOR UPDATE",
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
      "UPDATE products SET stock_quantity=? WHERE id=? AND store_id=?",
      [nextStock, id, storeId],
    );
    if (result.affectedRows !== 1) {
      throw productError("Không thể cập nhật tồn kho sản phẩm.", 500);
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
    "DELETE FROM products WHERE id=? AND store_id=?",
    [id, store_id],
  );

  return {
    message: "Deleted",
    affectedRows: result.affectedRows,
  };
};
