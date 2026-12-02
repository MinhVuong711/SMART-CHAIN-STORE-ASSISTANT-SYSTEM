const PRODUCT_SERVICE_URL = process.env.PRODUCT_SERVICE_URL;
const CUSTOMER_SERVICE_URL = process.env.CUSTOMER_SERVICE_URL;

const db = require("../db");
const axios = require("axios");

function orderError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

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
      product_id: Number(items[i].product_id),
      price,
      quantity: Number(items[i].quantity),
    });
  }

  // TRANSACTION START
  const conn = await db.getConnection();
  const reservedStock = [];
  let transactionStarted = false;

  try {
    await conn.beginTransaction();
    transactionStarted = true;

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

    const reservationQuantities = new Map();
    for (const item of productList) {
      reservationQuantities.set(
        item.product_id,
        (reservationQuantities.get(item.product_id) || 0) + item.quantity,
      );
    }

    for (const [productId, quantity] of reservationQuantities) {
      try {
        await axios.patch(
          `${PRODUCT_SERVICE_URL}/${firstStore}/products/${productId}/stock`,
          { delta: -quantity },
          {
            timeout: 3000,
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        reservedStock.push({ productId, quantity });
      } catch (error) {
        const statusCode = error.response?.status;
        const message = error.response?.data?.error;
        if (statusCode === 409) {
          throw orderError(message || "Không đủ tồn kho để tạo đơn hàng.", 409);
        }
        if (statusCode === 404) {
          throw orderError("Sản phẩm không còn tồn tại.", 404);
        }
        if (statusCode === 400) {
          throw orderError(message || "Thông tin tồn kho không hợp lệ.", 400);
        }
        if (statusCode === 403) {
          throw orderError("Không có quyền cập nhật tồn kho của cửa hàng này.", 403);
        }
        throw orderError("Không thể kết nối dịch vụ tồn kho; đơn hàng chưa được tạo.", 502);
      }
    }

    await conn.commit();
    transactionStarted = false;

    return {
      message: "Order created",
      order_id,
      total,
    };
  } catch (err) {
    let rollbackError = null;
    if (transactionStarted) {
      try {
        await conn.rollback();
        transactionStarted = false;
      } catch (error) {
        rollbackError = error;
        console.error("Failed to roll back order transaction:", error);
      }
    }

    const compensationErrors = [];
    for (let index = reservedStock.length - 1; index >= 0; index -= 1) {
      const reservation = reservedStock[index];
      try {
        await axios.patch(
          `${PRODUCT_SERVICE_URL}/${firstStore}/products/${reservation.productId}/stock`,
          { delta: reservation.quantity },
          {
            timeout: 3000,
            headers: { Authorization: `Bearer ${token}` },
          },
        );
      } catch (error) {
        compensationErrors.push(error);
        console.error(
          `Failed to restore stock for product ${reservation.productId}:`,
          error,
        );
      }
    }

    if (rollbackError || compensationErrors.length > 0) {
      throw orderError(
        "Đơn hàng chưa được xác nhận và không thể hoàn tác đầy đủ tồn kho. Vui lòng liên hệ quản trị viên.",
        500,
      );
    }
    throw err;
  } finally {
    conn.release();
  }
};

exports.completeOrder = async (orderId, user) => {
  const connection = await db.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [orders] = await connection.query(
      "SELECT id, store_id, status, completed_by, completed_at FROM orders WHERE id = ? FOR UPDATE",
      [orderId],
    );

    if (orders.length === 0) {
      throw orderError("Order not found", 404);
    }

    const order = orders[0];
    if (user.role !== "admin" && Number(order.store_id) !== Number(user.store_id)) {
      throw orderError("Forbidden", 403);
    }

    if (String(order.status).toLowerCase() === "completed") {
      await connection.commit();
      transactionStarted = false;
      return { ...order, already_completed: true };
    }

    if (String(order.status).toLowerCase() !== "pending") {
      throw orderError("Only pending orders can be completed", 409);
    }

    const [updateResult] = await connection.query(
      "UPDATE orders SET status = 'completed', completed_by = ?, completed_at = NOW() WHERE id = ? AND LOWER(status) = 'pending'",
      [user.id, orderId],
    );
    if (updateResult.affectedRows !== 1) {
      throw orderError("Order is no longer pending", 409);
    }
    const [updatedOrders] = await connection.query(
      "SELECT id, store_id, status, completed_by, completed_at FROM orders WHERE id = ?",
      [orderId],
    );
    await connection.commit();
    transactionStarted = false;
    return updatedOrders[0];
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// GET ALL (MULTI-STORE)
exports.getAll = async (store_id, limit = null) => {
  const [rows] = limit === null
    ? await db.query(
      "SELECT * FROM orders WHERE store_id=? ORDER BY id DESC",
      [store_id],
    )
    : await db.query(
      "SELECT * FROM orders WHERE store_id=? ORDER BY created_at DESC, id DESC LIMIT ?",
      [store_id, limit],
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

exports.getSummaryAggregate = async (storeId, { from, to, today, yesterday } = {}) => {
  const conditions = ["store_id = ?"];
  const params = [storeId];
  if (from) {
    conditions.push("created_at >= ?");
    params.push(`${from} 00:00:00`);
  }
  if (to) {
    conditions.push("created_at < DATE_ADD(?, INTERVAL 1 DAY)");
    params.push(`${to} 00:00:00`);
  }
  const where = `WHERE ${conditions.join(" AND ")}`;
  const [totals] = await db.query(
    `SELECT COUNT(*) AS total_orders, COALESCE(SUM(total_price), 0) AS total_revenue FROM orders ${where}`,
    params,
  );
  const [statuses] = await db.query(
    `SELECT COALESCE(status, 'unknown') AS status, COUNT(*) AS count FROM orders ${where} GROUP BY status`,
    params,
  );
  const [daily] = await db.query(
    `SELECT DATE(created_at) AS date, COUNT(*) AS order_count, COALESCE(SUM(total_price), 0) AS revenue FROM orders ${where} GROUP BY DATE(created_at) ORDER BY date DESC`,
    params,
  );
  let todayOrders = 0;
  let todayRevenue = 0;
  let yesterdayOrders = 0;
  let yesterdayRevenue = 0;
  if (today) {
    const [todayRows] = await db.query(
      "SELECT COUNT(*) AS order_count, COALESCE(SUM(total_price), 0) AS revenue FROM orders WHERE store_id = ? AND created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)",
      [storeId, `${today} 00:00:00`, `${today} 00:00:00`],
    );
    todayOrders = Number(todayRows[0].order_count);
    todayRevenue = Number(todayRows[0].revenue);
  }
  if (yesterday) {
    const [yesterdayRows] = await db.query(
      "SELECT COUNT(*) AS order_count, COALESCE(SUM(total_price), 0) AS revenue FROM orders WHERE store_id = ? AND created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)",
      [storeId, `${yesterday} 00:00:00`, `${yesterday} 00:00:00`],
    );
    yesterdayOrders = Number(yesterdayRows[0].order_count);
    yesterdayRevenue = Number(yesterdayRows[0].revenue);
  }
  return {
    total_orders: Number(totals[0].total_orders),
    total_revenue: Number(totals[0].total_revenue),
    today_orders: todayOrders,
    today_revenue: todayRevenue,
    yesterday_orders: yesterdayOrders,
    yesterday_revenue: yesterdayRevenue,
    status_counts: Object.fromEntries(statuses.map((row) => [row.status, Number(row.count)])),
    daily_revenue: daily.map((row) => ({
      date: row.date,
      order_count: Number(row.order_count),
      revenue: Number(row.revenue),
    })),
  };
};

exports.getTopCustomersAggregate = async (storeId, from, to) => {
  const conditions = ["store_id = ?", "status = 'completed'", "customer_id IS NOT NULL"];
  const params = [storeId];
  if (from) {
    conditions.push("completed_at >= ?");
    params.push(`${from} 00:00:00`);
  }
  if (to) {
    conditions.push("completed_at < DATE_ADD(?, INTERVAL 1 DAY)");
    params.push(`${to} 00:00:00`);
  }
  const [rows] = await db.query(
    `SELECT customer_id, COUNT(*) AS completed_orders, COALESCE(SUM(total_price), 0) AS total_spent FROM orders WHERE ${conditions.join(" AND ")} GROUP BY customer_id ORDER BY total_spent DESC, completed_orders DESC, customer_id ASC LIMIT 3`,
    params,
  );
  return rows.map((row) => ({
    customer_id: Number(row.customer_id),
    completed_orders: Number(row.completed_orders),
    total_spent: Number(row.total_spent),
  }));
};

exports.getEmployeeCompletions = async (storeId, month) => {
  const conditions = [
    "store_id = ?",
    "status = 'completed'",
    "completed_by IS NOT NULL",
  ];
  const params = [storeId];
  if (month) {
    const monthStart = `${month}-01 00:00:00`;
    conditions.push(
      "completed_at >= ?",
      "completed_at < DATE_ADD(?, INTERVAL 1 MONTH)",
    );
    params.push(monthStart, monthStart);
  }
  const [rows] = await db.query(
    `SELECT completed_by, COUNT(*) AS completed_orders FROM orders WHERE ${conditions.join(" AND ")} GROUP BY completed_by ORDER BY completed_orders DESC, completed_by ASC`,
    params,
  );
  return rows.map((row) => ({
    employee_id: Number(row.completed_by),
    completed_orders: Number(row.completed_orders),
  }));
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
