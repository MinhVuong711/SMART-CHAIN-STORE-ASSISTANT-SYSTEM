const PRODUCT_SERVICE_URL = process.env.PRODUCT_SERVICE_URL;
const CUSTOMER_SERVICE_URL = process.env.CUSTOMER_SERVICE_URL;

const db = require("../db");
const axios = require("axios");

// CREATE
exports.create = async (user, data, token) => {
  const { items, customer_id } = data;

  // VALIDATE CUSTOMER AND CHECK STORE
  let customerData;
  try {
    const customerRes = await axios.get(
      `${CUSTOMER_SERVICE_URL}/customers/${customer_id}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 3000,
      },
    );
    customerData = customerRes.data;
  } catch (err) {
    throw new Error("Customer not found");
  }

  if (!items || items.length === 0) {
    throw new Error("Order must have items");
  }

  let total = 0;
  let productList = [];

  const firstStore = Number(items[0].store_id);

  if (!Number.isInteger(firstStore)) {
    throw new Error("Invalid store_id");
  }

  if (Number(customerData.store_id) !== firstStore) {
    throw new Error("Customer does not belong to this store");
  }

  if (user.role !== "admin" && firstStore !== user.store_id) {
    throw new Error("Unauthorized store access");
  }

  // VALIDATE ITEMS
  for (let item of items) {
    const productId = Number(item.product_id);
    const storeId = Number(item.store_id);
    const quantity = Number(item.quantity);

    if (
      !Number.isInteger(productId) ||
      !Number.isInteger(storeId) ||
      !Number.isInteger(quantity) ||
      quantity <= 0
    ) {
      throw new Error("Invalid item data");
    }

    if (storeId !== firstStore) {
      throw new Error("All items must belong to same store");
    }
  }

  // GET PRODUCT DATA (PARALLEL)
  let productResponses;

  try {
    productResponses = await Promise.all(
      items.map((item) =>
        axios.get(
          `${PRODUCT_SERVICE_URL}/${item.store_id}/products/${item.product_id}`,
          { timeout: 3000, headers: { Authorization: `Bearer ${token}` } },
        ),
      ),
    );
  } catch (err) {
    throw new Error("One or more products not found");
  }

  // CALCULATE TOTAL
  for (let i = 0; i < items.length; i++) {
    const product = productResponses[i].data;
    const price = product.price;

    total += price * items[i].quantity;

    productList.push({
      product_id: items[i].product_id,
      price,
      quantity: items[i].quantity,
    });
  }

  // TRANSACTION START
  const conn = await db.getConnection();

  try {
    await conn.beginTransaction();

    // INSERT ORDER
    const [orderResult] = await conn.query(
      "INSERT INTO orders (created_by, customer_id, store_id, total_price, status) VALUES (?, ?, ?, ?, ?)",
      [user.id, customer_id, firstStore, total, "pending"],
    );

    const order_id = orderResult.insertId;

    // INSERT ORDER DETAILS
    for (let item of productList) {
      await conn.query(
        "INSERT INTO order_details (order_id, product_id, price, quantity) VALUES (?, ?, ?, ?)",
        [order_id, item.product_id, item.price, item.quantity],
      );
    }

    await conn.commit();

    return {
      message: "Order created",
      order_id,
      total,
    };
  } catch (err) {
    await conn.rollback(); // rollback nếu lỗi
    throw err;
  } finally {
    conn.release(); // trả connection về pool
  }
};

// GET ALL (MULTI-STORE)
exports.getAll = async (store_id) => {
  const [rows] = await db.query(
    "SELECT * FROM orders WHERE store_id=? ORDER BY id DESC",
    [store_id],
  );

  return rows;
};

exports.getProductSalesAggregate = async (store_id, from, to) => {
  const conditions = ["o.store_id = ?"];
  const params = [store_id];
  if (from) { conditions.push("o.created_at >= ?"); params.push(from); }
  if (to) { conditions.push("o.created_at < DATE_ADD(?, INTERVAL 1 DAY)"); params.push(to); }
  const [rows] = await db.query(`SELECT od.product_id, SUM(od.quantity) AS total_quantity, SUM(od.price * od.quantity) AS total_revenue FROM orders o JOIN order_details od ON od.order_id = o.id WHERE ${conditions.join(" AND ")} GROUP BY od.product_id ORDER BY total_quantity DESC`, params);
  return rows;
};

exports.getSummaryAggregate = async (store_id) => {
  const [totals] = await db.query("SELECT COUNT(*) AS total_orders, COALESCE(SUM(total_price), 0) AS total_revenue FROM orders WHERE store_id = ?", [store_id]);
  const [statuses] = await db.query("SELECT COALESCE(status, 'unknown') AS status, COUNT(*) AS count FROM orders WHERE store_id = ? GROUP BY status", [store_id]);
  const [daily] = await db.query("SELECT DATE(created_at) AS date, COUNT(*) AS order_count, COALESCE(SUM(total_price), 0) AS revenue FROM orders WHERE store_id = ? GROUP BY DATE(created_at) ORDER BY date DESC", [store_id]);
  return { total_orders: Number(totals[0].total_orders), total_revenue: Number(totals[0].total_revenue), status_counts: Object.fromEntries(statuses.map((row) => [row.status, Number(row.count)])), daily_revenue: daily.map((row) => ({ date: row.date, order_count: Number(row.order_count), revenue: Number(row.revenue) })) };
};

// GET ORDER DETAILS
exports.getDetails = async (order_id) => {
  // Lấy thông tin order
  const [orders] = await db.query("SELECT * FROM orders WHERE id=?", [
    order_id,
  ]);

  if (orders.length === 0) return null;

  const order = orders[0];

  // Lấy chi tiết items
  const [details] = await db.query(
    "SELECT * FROM order_details WHERE order_id=?",
    [order_id],
  );

  return {
    order,
    items: details,
  };
};
