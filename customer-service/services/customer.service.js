const db = require("../db");

function duplicatePhoneError() {
  const error = new Error("Phone already exists in this store");
  error.statusCode = 400;
  return error;
}

// The customers table has no UNIQUE (store_id, phone) index, so uniqueness among
// active customers of a store is enforced here.
async function phoneExists(storeId, phone, excludeId = null) {
  const params = [storeId, phone];
  let query = "SELECT id FROM customers WHERE store_id = ? AND phone = ? AND is_deleted = 0";
  if (excludeId !== null) {
    query += " AND id <> ?";
    params.push(excludeId);
  }
  const [rows] = await db.query(`${query} LIMIT 1`, params);
  return rows.length > 0;
}

exports.phoneExists = phoneExists;

// CREATE
exports.create = async (data) => {
  let { name, phone, email, store_id, customer_type = "regular" } = data;

  // trim input
  name = name?.trim();
  phone = phone?.trim();
  email = email?.trim();
  if (!["regular", "vip"].includes(customer_type)) {
    throw new Error("Invalid customer type");
  }

  // validate required
  if (!name || !phone) {
    throw new Error("Name and phone are required");
  }

  // validate format phone
  if (!/^[0-9]{9,11}$/.test(phone)) {
    throw new Error("Invalid phone format");
  }

  if (!Number.isInteger(Number(store_id))) {
    throw new Error("Invalid store_id");
  }

  if (await phoneExists(Number(store_id), phone)) {
    throw duplicatePhoneError();
  }

  try {
    const [result] = await db.query(
      "INSERT INTO customers (name, phone, email, store_id, customer_type) VALUES (?, ?, ?, ?, ?)",
      [name, phone, email || null, Number(store_id), customer_type],
    );

    return { id: result.insertId };
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") throw duplicatePhoneError();
    throw err;
  }
};

// GET ALL
exports.getAll = async (store_id) => {
  if (store_id) {
    const [rows] = await db.query(
      "SELECT * FROM customers WHERE store_id = ? AND is_deleted = 0",
      [store_id],
    );
    return rows;
  } else {
    // admin
    const [rows] = await db.query("SELECT * FROM customers WHERE is_deleted = 0");
    return rows;
  }
};

exports.getAggregateCounts = async (store_id) => {
  const [rows] = await db.query(
    "SELECT customer_type, COUNT(*) AS customer_count FROM customers WHERE store_id = ? AND is_deleted = 0 GROUP BY customer_type",
    [store_id],
  );
  const customer_type_counts = Object.fromEntries(rows.map((row) => [
    row.customer_type || "unknown",
    Number(row.customer_count) || 0,
  ]));
  return {
    customer_count: Object.values(customer_type_counts).reduce((total, count) => total + count, 0),
    customer_type_counts,
  };
};

// GET BY ID
exports.getById = async (id, store_id) => {
  if (store_id) {
    const [rows] = await db.query(
      "SELECT * FROM customers WHERE id = ? AND store_id = ? AND is_deleted = 0",
      [id, store_id],
    );
    return rows[0];
  } else {
    // admin
    const [rows] = await db.query("SELECT * FROM customers WHERE id = ? AND is_deleted = 0", [id]);
    return rows[0];
  }
};

//UPDATE
exports.update = async (id, data, store_id) => {
  let query = "UPDATE customers SET ";
  let updates = [];
  let params = [];

  if (data.name !== undefined) {
    updates.push("name=?");
    params.push(data.name.trim());
  }

  if (data.phone !== undefined) {
    updates.push("phone=?");
    params.push(data.phone.trim());
  }

  if (data.email !== undefined) {
    updates.push("email=?");
    params.push(data.email === null ? null : data.email.trim());
  }
  if (data.customer_type !== undefined) {
    if (!["regular", "vip"].includes(data.customer_type)) throw new Error("Invalid customer type");
    updates.push("customer_type=?");
    params.push(data.customer_type);
  }

  if (updates.length === 0) {
    throw new Error("No data to update");
  }

  if (data.phone !== undefined) {
    const [targets] = store_id
      ? await db.query("SELECT store_id FROM customers WHERE id = ? AND store_id = ? AND is_deleted = 0", [id, store_id])
      : await db.query("SELECT store_id FROM customers WHERE id = ? AND is_deleted = 0", [id]);
    if (!targets.length) return { affectedRows: 0 };
    if (await phoneExists(Number(targets[0].store_id), data.phone.trim(), Number(id))) {
      throw duplicatePhoneError();
    }
  }

  query += updates.join(", ");

  if (store_id) {
    query += " WHERE id=? AND store_id=? AND is_deleted=0";
    params.push(id, store_id);
  } else {
    query += " WHERE id=? AND is_deleted=0";
    params.push(id);
  }

  const [result] = await db.query(query, params);
  return result;
};

// Soft delete preserves order references and purchase history.
exports.remove = async (id, store_id) => {
  let result;
  if (store_id) {
    [result] = await db.query(
      "UPDATE customers SET is_deleted=1 WHERE id=? AND store_id=? AND is_deleted=0",
      [id, store_id],
    );
  } else {
    [result] = await db.query("UPDATE customers SET is_deleted=1 WHERE id=? AND is_deleted=0", [id]);
  }

  return result;
};
