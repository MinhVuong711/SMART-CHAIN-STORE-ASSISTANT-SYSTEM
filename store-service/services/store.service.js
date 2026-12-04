const db = require("../db");
const redis = require("../utils/redis");

// helper clear cache
async function clearStoreCache() {
  try {
    const stream = redis.scanIterator({
      MATCH: "stores:*",
      COUNT: 100,
    });

    const keys = [];
    for await (const key of stream) {
      keys.push(key);
    }

    if (keys.length > 0) {
      for (const key of keys) {
        await redis.del(key);
      }
    }
  } catch (err) {
    console.error("clearStoreCache error:", err.message);
  }
}

// CREATE STORE
exports.create = async (data) => {
  let { name, address, phone } = data;

  name = name?.trim();
  address = address?.trim();
  phone = phone?.trim();

  // validate chuẩn hơn
  if (!name || name.length === 0) {
    throw new Error("Store name is required");
  }

  try {
    const [result] = await db.query(
      "INSERT INTO stores (name, address, phone) VALUES (?, ?, ?)",
      [name, address || null, phone || null],
    );

    await clearStoreCache();

    return {
      message: "Store created",
      id: result.insertId,
    };
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      throw new Error("Store name already exists");
    }
    throw err;
  }
};

// GET ALL
exports.getAll = async (page = 1, limit = 10) => {
  const cacheKey = `stores:v2:${page}:${limit}`;

  try {
    const cached = await redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }
  } catch (err) {
    console.error("store cache get error:", err.message);
  }

  const offset = (page - 1) * limit;

  const [rows] = await db.query(
    "SELECT * FROM stores WHERE is_deleted=0 ORDER BY id ASC LIMIT ? OFFSET ?",
    [limit, offset],
  );

  try {
    await redis.set(cacheKey, JSON.stringify(rows), {
      EX: 60,
    });
  } catch (err) {
    console.error("store cache set error:", err.message);
  }

  return rows;
};

// GET BY ID
exports.getById = async (id) => {
  const [rows] = await db.query(
    "SELECT * FROM stores WHERE id=? AND is_deleted=0",
    [id],
  );

  return rows[0];
};

// UPDATE
exports.update = async (id, data) => {
  let updates = [];
  let params = [];

  if (data.name !== undefined) {
    if (data.name === null || typeof data.name !== "string") {
      throw new Error("Store name must be a string");
    }

    const name = data.name.trim();

    if (!name) {
      throw new Error("Store name cannot be empty");
    }

    updates.push("name=?");
    params.push(name);
  }

  if (data.address !== undefined) {
    if (data.address !== null && typeof data.address !== "string") {
      throw new Error("Store address must be a string or null");
    }
    updates.push("address=?");
    params.push(data.address === null ? null : data.address.trim());
  }

  if (data.phone !== undefined) {
    if (data.phone !== null && typeof data.phone !== "string") {
      throw new Error("Store phone must be a string or null");
    }
    updates.push("phone=?");
    params.push(data.phone === null ? null : data.phone.trim());
  }

  if (updates.length === 0) {
    throw new Error("No data to update");
  }

  let query = `UPDATE stores SET ${updates.join(", ")} WHERE id=? AND is_deleted=0`;
  params.push(id);

  const [result] = await db.query(query, params);

  await clearStoreCache();

  return result;
};

// DELETE (soft delete)
exports.remove = async (id) => {
  const [result] = await db.query("UPDATE stores SET is_deleted=1 WHERE id=?", [
    id,
  ]);

  await clearStoreCache();

  return result;
};
