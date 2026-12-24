const PRODUCT_SERVICE_URL = process.env.PRODUCT_SERVICE_URL;
const CUSTOMER_SERVICE_URL = process.env.CUSTOMER_SERVICE_URL;

const db = require("../db");
const axios = require("axios");
const jwt = require("jsonwebtoken");

function stockToken(user) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw orderError("JWT_SECRET is required for internal inventory requests", 500);
  return jwt.sign(
    { id: Number(user.id), role: user.role, store_id: Number(user.store_id), service: "order-service" },
    secret,
    { expiresIn: "2m" },
  );
}

function orderError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

// Đơn của nhân viên có giá trị vượt ngưỡng này là "đơn ngoại lệ": phải được quản lý/Admin
// duyệt trước khi nhân viên bấm Hoàn thành. Đơn thường nhân viên hoàn thành ngay tại quầy.
const APPROVAL_THRESHOLD = Number(process.env.ORDER_APPROVAL_THRESHOLD) > 0
  ? Number(process.env.ORDER_APPROVAL_THRESHOLD)
  : 10000000;
const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || "http://127.0.0.1:3001";

exports.APPROVAL_THRESHOLD = APPROVAL_THRESHOLD;

function requiresManagerApproval(user, total) {
  return user.role === "staff" && Number(total) > APPROVAL_THRESHOLD;
}
exports.requiresManagerApproval = requiresManagerApproval;

// Sản phẩm ngừng bán (is_active = 0) không được bán thêm.
// Khi sửa đơn, sản phẩm đã có sẵn trong đơn được giữ hoặc giảm số lượng,
// nhưng không được thêm mới hay tăng số lượng.
function isInactiveProduct(product) {
  return product?.is_active !== undefined && product?.is_active !== null && Number(product.is_active) === 0;
}

function assertSellable(product, quantity, allowedQuantity = 0) {
  if (isInactiveProduct(product) && Number(quantity) > Number(allowedQuantity)) {
    const name = product.name ? `"${product.name}"` : `#${product.id}`;
    throw orderError(`Sản phẩm ${name} đã ngừng bán, không thể thêm vào đơn hàng.`, 409);
  }
}
exports.isInactiveProduct = isInactiveProduct;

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

  if (user.role !== "admin" && firstStore !== Number(user.store_id)) {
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
    assertSellable(product, items[i].quantity);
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
  const inventoryToken = stockToken(user);
  const reservedStock = [];
  const initialStatus = requiresManagerApproval(user, total) ? "pending_approval" : "pending";
  let transactionStarted = false;

  try {
    await conn.beginTransaction();
    transactionStarted = true;

    // INSERT ORDER
    const [orderResult] = await conn.query(
      "INSERT INTO orders (created_by, customer_id, store_id, total_price, status) VALUES (?, ?, ?, ?, ?)",
      [user.id, customer_id, firstStore, total, initialStatus],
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
            headers: { Authorization: `Bearer ${inventoryToken}` },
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
      status: initialStatus,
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
            headers: { Authorization: `Bearer ${inventoryToken}` },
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

exports.approveOrder = async (orderId, user) => {
  if (!["admin", "manager"].includes(user.role)) {
    throw orderError("Only managers and administrators can approve orders", 403);
  }

  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [orders] = await connection.query(
      "SELECT id, store_id, status, approved_at FROM orders WHERE id = ? AND is_deleted = 0 FOR UPDATE",
      [orderId],
    );
    if (!orders.length) throw orderError("Order not found", 404);

    const order = orders[0];
    if (user.role !== "admin" && Number(order.store_id) !== Number(user.store_id)) {
      throw orderError("Forbidden", 403);
    }
    if (String(order.status).toLowerCase() === "pending" && order.approved_at) {
      await connection.commit();
      transactionStarted = false;
      return { ...order, already_approved: true };
    }
    if (String(order.status).toLowerCase() !== "pending_approval") {
      throw orderError("Only orders awaiting approval can be approved", 409);
    }

    const [updateResult] = await connection.query(
      "UPDATE orders SET status = 'pending', approved_at = NOW() WHERE id = ? AND LOWER(status) = 'pending_approval'",
      [orderId],
    );
    if (updateResult.affectedRows !== 1) {
      throw orderError("Order is no longer awaiting approval", 409);
    }
    const [updatedOrders] = await connection.query(
      "SELECT id, store_id, status, approved_at FROM orders WHERE id = ?",
      [orderId],
    );
    await connection.query(
      `INSERT INTO audit_logs
        (actor_id, actor_role, action, entity_type, entity_id, store_id, metadata)
       VALUES (?, ?, 'order.approve', 'order', ?, ?, ?)`,
      [Number(user.id), user.role, String(orderId), Number(order.store_id), JSON.stringify({ status_from: order.status, status_to: "pending" })],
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

// Nhân viên nhờ quản lý có mặt tại quầy nhập mã PIN để duyệt đơn ngoại lệ ngay trên máy
// của nhân viên. Audit ghi người duyệt là quản lý (actor), kèm nhân viên yêu cầu.
exports.approveOrderWithPin = async (orderId, user, { managerId, pin }) => {
  if (user.role !== "staff") {
    throw orderError("Chỉ nhân viên dùng mã PIN của quản lý để duyệt đơn; quản lý hãy bấm Duyệt đơn.", 403);
  }
  if (!Number.isInteger(managerId) || managerId <= 0) {
    throw orderError("Vui lòng chọn quản lý duyệt đơn.", 400);
  }
  if (typeof pin !== "string" || !/^\d{6}$/.test(pin)) {
    throw orderError("Mã PIN phải gồm đúng 6 chữ số.", 400);
  }

  const [preview] = await db.query(
    "SELECT id, store_id, status, created_by FROM orders WHERE id = ? AND is_deleted = 0",
    [orderId],
  );
  if (!preview.length) throw orderError("Order not found", 404);
  const target = preview[0];
  if (Number(target.store_id) !== Number(user.store_id)) throw orderError("Forbidden", 403);
  if (Number(target.created_by) !== Number(user.id)) {
    throw orderError("Bạn chỉ có thể xin duyệt đơn do chính mình tạo.", 403);
  }
  if (String(target.status).toLowerCase() !== "pending_approval") {
    throw orderError("Đơn hàng không còn ở trạng thái chờ duyệt.", 409);
  }

  // Xác minh PIN ở auth-service trước khi khóa đơn để không giữ khóa trong lúc gọi mạng.
  let manager;
  try {
    const response = await axios.post(
      `${AUTH_SERVICE_URL}/auth/internal/approval-pin/verify`,
      { manager_id: managerId, store_id: Number(target.store_id), pin },
      { timeout: 5000, headers: { Authorization: `Bearer ${stockToken(user)}` } },
    );
    manager = response.data.manager;
  } catch (error) {
    const statusCode = error.response?.status;
    if ([400, 401, 403, 409, 423].includes(statusCode)) {
      const pinFailure = orderError(error.response.data?.error || "Không thể xác minh mã PIN.", statusCode === 401 ? 422 : statusCode);
      pinFailure.code = error.response.data?.code;
      throw pinFailure;
    }
    if (statusCode === 503) throw orderError(error.response.data?.error || "Chức năng mã PIN chưa sẵn sàng.", 503);
    throw orderError("Không thể kết nối dịch vụ tài khoản để xác minh mã PIN.", 502);
  }

  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [orders] = await connection.query(
      "SELECT id, store_id, status, approved_at FROM orders WHERE id = ? AND is_deleted = 0 FOR UPDATE",
      [orderId],
    );
    if (!orders.length) throw orderError("Order not found", 404);
    const order = orders[0];
    if (String(order.status).toLowerCase() !== "pending_approval") {
      throw orderError("Đơn hàng không còn ở trạng thái chờ duyệt.", 409);
    }
    const [updateResult] = await connection.query(
      "UPDATE orders SET status = 'pending', approved_at = NOW() WHERE id = ? AND LOWER(status) = 'pending_approval'",
      [orderId],
    );
    if (updateResult.affectedRows !== 1) throw orderError("Đơn hàng không còn ở trạng thái chờ duyệt.", 409);
    const [updatedOrders] = await connection.query(
      "SELECT id, store_id, status, approved_at FROM orders WHERE id = ?",
      [orderId],
    );
    await connection.query(
      `INSERT INTO audit_logs
        (actor_id, actor_role, action, entity_type, entity_id, store_id, metadata)
       VALUES (?, 'manager', 'order.approve', 'order', ?, ?, ?)`,
      [Number(manager.id), String(orderId), Number(order.store_id), JSON.stringify({
        status_from: order.status,
        status_to: "pending",
        method: "pin",
        requested_by: Number(user.id),
      })],
    );
    await connection.commit();
    transactionStarted = false;
    return {
      ...updatedOrders[0],
      approved_by: { id: Number(manager.id), name: manager.full_name || manager.username },
    };
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

exports.completeOrder = async (orderId, user) => {
  const connection = await db.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [orders] = await connection.query(
      "SELECT id, store_id, status, created_by, completed_by, completed_at FROM orders WHERE id = ? AND is_deleted = 0 FOR UPDATE",
      [orderId],
    );

    if (orders.length === 0) {
      throw orderError("Order not found", 404);
    }

    const order = orders[0];
    if (user.role !== "admin" && Number(order.store_id) !== Number(user.store_id)) {
      throw orderError("Forbidden", 403);
    }
    // Nhân viên chỉ hoàn thành đơn do chính mình tạo (bán tại quầy, khách đã thanh toán).
    if (user.role === "staff" && Number(order.created_by) !== Number(user.id)) {
      throw orderError("Bạn chỉ có thể hoàn thành đơn do chính mình tạo.", 403);
    }
    if (user.role === "staff" && String(order.status).toLowerCase() === "pending_approval") {
      throw orderError("Đơn vượt ngưỡng cần quản lý duyệt trước khi hoàn thành.", 409);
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
    await connection.query(
      `INSERT INTO audit_logs
        (actor_id, actor_role, action, entity_type, entity_id, store_id, metadata)
       VALUES (?, ?, 'order.complete', 'order', ?, ?, ?)`,
      [Number(user.id), user.role, String(orderId), Number(order.store_id), JSON.stringify({ status_from: order.status, status_to: "completed" })],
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

async function validateOrderContents(user, storeId, customerId, items, token, existingQuantities = new Map()) {
  if (!Array.isArray(items) || items.length === 0) {
    throw orderError("Order must contain at least one product", 400);
  }
  const customerResponse = await axios.get(`${CUSTOMER_SERVICE_URL}/customers/${customerId}`, {
    timeout: 3000,
    headers: { Authorization: `Bearer ${token}` },
  });
  if (Number(customerResponse.data.store_id) !== storeId) {
    throw orderError("Customer does not belong to this store", 400);
  }
  const normalizedItems = items.map((item) => {
    const productId = Number(item.product_id);
    const itemStoreId = Number(item.store_id === undefined ? storeId : item.store_id);
    const quantity = Number(item.quantity);
    if (!Number.isInteger(productId) || productId <= 0
      || itemStoreId !== storeId
      || !Number.isInteger(quantity) || quantity <= 0) {
      throw orderError("Invalid order item", 400);
    }
    return { product_id: productId, store_id: itemStoreId, quantity };
  });
  const responses = await Promise.all(normalizedItems.map((item) => axios.get(
    `${PRODUCT_SERVICE_URL}/${storeId}/products/${item.product_id}`,
    { timeout: 3000, headers: { Authorization: `Bearer ${token}` } },
  )));
  const consolidated = new Map();
  responses.forEach((response, index) => {
    const item = normalizedItems[index];
    const entry = consolidated.get(item.product_id) || {
      product_id: item.product_id,
      price: Number(response.data.price),
      quantity: 0,
    };
    if (!Number.isFinite(entry.price) || entry.price <= 0) {
      throw orderError("Invalid product price", 502);
    }
    entry.quantity += item.quantity;
    entry.product = response.data;
    consolidated.set(item.product_id, entry);
  });
  for (const entry of consolidated.values()) {
    assertSellable(entry.product, entry.quantity, existingQuantities.get(entry.product_id) || 0);
  }
  const productList = [...consolidated.values()].map(({ product, ...item }) => item);
  return {
    productList,
    total: productList.reduce((sum, item) => sum + item.price * item.quantity, 0),
  };
}

async function applyStockDelta(storeId, productId, delta, token) {
  if (!delta) return;
  await axios.patch(
    `${PRODUCT_SERVICE_URL}/${storeId}/products/${productId}/stock`,
    { delta },
    { timeout: 3000, headers: { Authorization: `Bearer ${token}` } },
  );
}

exports.updateOrder = async (orderId, user, data, token) => {
  if (user.role === "staff") throw orderError("Staff cannot edit orders", 403);
  const customerId = Number(data.customer_id);
  if (!Number.isInteger(customerId) || customerId <= 0) {
    throw orderError("Invalid customer_id", 400);
  }
  const connection = await db.getConnection();
  let storeId;
  const stockChanges = [];
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [orders] = await connection.query(
      "SELECT id, store_id, status FROM orders WHERE id = ? AND is_deleted = 0 FOR UPDATE",
      [orderId],
    );
    if (!orders.length) throw orderError("Order not found", 404);
    const order = orders[0];
    if (user.role !== "admin" && Number(order.store_id) !== Number(user.store_id)) {
      throw orderError("Forbidden", 403);
    }
    if (!["pending", "pending_approval"].includes(String(order.status).toLowerCase())) {
      throw orderError("Only pending orders can be edited", 409);
    }
    storeId = Number(order.store_id);
    const [oldRows] = await connection.query(
      "SELECT product_id, SUM(quantity) AS quantity FROM order_details WHERE order_id = ? GROUP BY product_id",
      [orderId],
    );
    const oldQuantities = new Map(oldRows.map((row) => [Number(row.product_id), Number(row.quantity)]));
    // Sản phẩm đã có trong đơn được phép giữ hoặc giảm dù nay đã ngừng bán.
    const { productList, total } = await validateOrderContents(
      user,
      storeId,
      customerId,
      data.items,
      token,
      oldQuantities,
    );
    const newQuantities = new Map(productList.map((item) => [item.product_id, item.quantity]));
    const productIds = new Set([...oldQuantities.keys(), ...newQuantities.keys()]);
    for (const productId of productIds) {
      const delta = (oldQuantities.get(productId) || 0) - (newQuantities.get(productId) || 0);
      if (delta) {
        await applyStockDelta(storeId, productId, delta, stockToken(user));
        stockChanges.push({ productId, delta });
      }
    }
    await connection.query(
      "UPDATE orders SET customer_id = ?, total_price = ? WHERE id = ? AND is_deleted = 0",
      [customerId, total, orderId],
    );
    await connection.query("DELETE FROM order_details WHERE order_id = ?", [orderId]);
    for (const item of productList) {
      await connection.query(
        "INSERT INTO order_details (order_id, product_id, price, quantity) VALUES (?, ?, ?, ?)",
        [orderId, item.product_id, item.price, item.quantity],
      );
    }
    await connection.query(
      `INSERT INTO audit_logs
        (actor_id, actor_role, action, entity_type, entity_id, store_id, metadata)
       VALUES (?, ?, 'order.edit', 'order', ?, ?, ?)`,
      [Number(user.id), user.role, String(orderId), storeId, JSON.stringify({
        status: order.status,
        total_price: total,
        previous_items: oldRows,
        updated_items: productList,
      })],
    );
    await connection.commit();
    transactionStarted = false;
    return { id: orderId, store_id: storeId, customer_id: customerId, total_price: total, status: order.status };
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    const compensationErrors = [];
    for (let index = stockChanges.length - 1; index >= 0; index -= 1) {
      const change = stockChanges[index];
      try {
        await applyStockDelta(storeId, change.productId, -change.delta, stockToken(user));
      } catch (compensationError) {
        compensationErrors.push(compensationError);
        console.error("Failed to compensate stock for order edit:", compensationError);
      }
    }
    if (compensationErrors.length) {
      throw orderError("Order edit failed and inventory compensation was incomplete; contact an administrator", 500);
    }
    throw error;
  } finally {
    connection.release();
  }
};

exports.cancelOrder = async (orderId, user, token) => {
  if (user.role === "staff") throw orderError("Staff cannot cancel orders", 403);
  const connection = await db.getConnection();
  const stockChanges = [];
  let transactionStarted = false;
  let storeId;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [orders] = await connection.query(
      "SELECT id, store_id, status FROM orders WHERE id = ? AND is_deleted = 0 FOR UPDATE",
      [orderId],
    );
    if (!orders.length) throw orderError("Order not found", 404);
    const order = orders[0];
    storeId = Number(order.store_id);
    if (user.role !== "admin" && storeId !== Number(user.store_id)) {
      throw orderError("Forbidden", 403);
    }
    if (!["pending", "pending_approval"].includes(String(order.status).toLowerCase())) {
      throw orderError("Only pending orders can be cancelled", 409);
    }
    const [items] = await connection.query(
      "SELECT product_id, SUM(quantity) AS quantity FROM order_details WHERE order_id = ? GROUP BY product_id",
      [orderId],
    );
    for (const item of items) {
      const delta = Number(item.quantity);
      await applyStockDelta(storeId, Number(item.product_id), delta, stockToken(user));
      stockChanges.push({ productId: Number(item.product_id), delta });
    }
    await connection.query(
      "UPDATE orders SET status = 'cancelled', is_deleted = 1, deleted_at = NOW(), deleted_by = ? WHERE id = ? AND is_deleted = 0",
      [Number(user.id), orderId],
    );
    await connection.query(
      `INSERT INTO audit_logs
        (actor_id, actor_role, action, entity_type, entity_id, store_id, metadata)
       VALUES (?, ?, 'order.cancel', 'order', ?, ?, ?)`,
      [Number(user.id), user.role, String(orderId), storeId, JSON.stringify({ status_from: order.status, status_to: "cancelled" })],
    );
    await connection.commit();
    transactionStarted = false;
    return { id: orderId, store_id: storeId, status: "cancelled", is_deleted: 1 };
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    const compensationErrors = [];
    for (let index = stockChanges.length - 1; index >= 0; index -= 1) {
      const change = stockChanges[index];
      try {
        await applyStockDelta(storeId, change.productId, -change.delta, stockToken(user));
      } catch (compensationError) {
        compensationErrors.push(compensationError);
        console.error("Failed to compensate stock for order cancellation:", compensationError);
      }
    }
    if (compensationErrors.length) {
      throw orderError("Order cancellation failed and inventory compensation was incomplete; contact an administrator", 500);
    }
    throw error;
  } finally {
    connection.release();
  }
};

// GET ALL (MULTI-STORE)
exports.getAll = async (store_id, limit = null, from = null, to = null, status = null) => {
  const conditions = ["store_id = ?"];
  const values = [Number(store_id)];
  if (status === "cancelled" || status === "canceled") {
    conditions.push("LOWER(status) IN ('cancelled', 'canceled')");
  } else {
    conditions.push("is_deleted = 0");
  }
  addDateRangeConditions(conditions, values, "created_at", from, to);
  if (status && status !== "cancelled" && status !== "canceled") {
    conditions.push("LOWER(status) = ?");
    values.push(String(status).toLowerCase());
  }

  const [rows] = limit === null
    ? await db.query(
      `SELECT orders.* FROM orders WHERE ${conditions.join(" AND ")} ORDER BY id DESC`,
      values,
    )
    : await db.query(
      `SELECT orders.* FROM orders WHERE ${conditions.join(" AND ")} ORDER BY created_at DESC, id DESC LIMIT ?`,
      [...values, limit],
    );

  return attachCompletedByRole(rows, Number(store_id));
};

// completed_by_role = vai trò trong audit "order.complete" mới nhất khớp mã đơn, cửa hàng
// và người hoàn thành. Trước đây tính bằng subquery cho từng đơn (quét toàn bộ audit_logs
// mỗi dòng, rất chậm); nay đọc audit của cửa hàng một lần rồi ghép, kết quả giữ nguyên.
async function attachCompletedByRole(rows, storeId) {
  if (!rows.length) return rows;
  const [audits] = await db.query(
    `SELECT audit.id, CAST(audit.entity_id AS UNSIGNED) AS order_id, audit.actor_id, audit.actor_role
       FROM audit_logs AS audit
      WHERE audit.entity_type = 'order'
        AND audit.action = 'order.complete'
        AND audit.store_id = ?
      ORDER BY audit.id DESC`,
    [storeId],
  );
  const latestRole = new Map();
  for (const audit of audits) {
    const key = `${Number(audit.order_id)}:${Number(audit.actor_id)}`;
    if (!latestRole.has(key)) latestRole.set(key, audit.actor_role);
  }
  return rows.map((row) => ({
    ...row,
    completed_by_role: row.completed_by == null
      ? null
      : latestRole.get(`${Number(row.id)}:${Number(row.completed_by)}`) ?? null,
  }));
}

exports.getRecent = async (store_id, limit = 5, user = null) => {
  if (!Number.isInteger(Number(store_id)) || Number(store_id) <= 0) {
    throw orderError("Invalid store_id", 400);
  }
  if (!user || (user.role !== "admin" && Number(user.store_id) !== Number(store_id))) {
    throw orderError("Forbidden", 403);
  }
  if (!Number.isInteger(Number(limit)) || Number(limit) < 1 || Number(limit) > 50) {
    throw orderError("limit must be between 1 and 50", 400);
  }

  const [rows] = await db.query(
    "SELECT * FROM orders WHERE store_id=? AND is_deleted=0 ORDER BY created_at DESC, id DESC LIMIT ?",
    [Number(store_id), Number(limit)],
  );
  return rows;
};

function addDateRangeConditions(conditions, params, column, from, to) {
  const normalizedFrom = from && from.length === 10 ? `${from} 00:00:00` : from?.replace("T", " ");
  const normalizedTo = to && to.length === 10 ? `${to} 00:00:00` : to?.replace("T", " ");
  if (from) {
    conditions.push(`${column} >= ?`);
    params.push(normalizedFrom);
  }
  if (to && to.length === 10) {
    conditions.push(`${column} < DATE_ADD(?, INTERVAL 1 DAY)`);
    params.push(normalizedTo);
  } else if (to) {
    conditions.push(`${column} <= ?`);
    params.push(normalizedTo);
  }
}

exports.getCustomerPurchaseAggregate = async (storeId = null, from, to) => {
  const conditions = ["o.is_deleted = 0", "o.status = 'completed'", "o.customer_id IS NOT NULL"];
  const params = [];
  if (storeId !== null && storeId !== undefined) {
    conditions.unshift("o.store_id = ?");
    params.push(Number(storeId));
  }
  addDateRangeConditions(conditions, params, "o.completed_at", from, to);
  const [rows] = await db.query(
    `SELECT o.customer_id, COALESCE(SUM(od.quantity), 0) AS purchase_quantity
     FROM orders o USE INDEX (idx_orders_store_deleted_status_customer)
     JOIN order_details od ON od.order_id = o.id
     WHERE ${conditions.join(" AND ")}
     GROUP BY o.customer_id
     ORDER BY purchase_quantity DESC, o.customer_id ASC`,
    params,
  );
  return rows.map((row) => ({
    customer_id: Number(row.customer_id),
    purchase_quantity: Number(row.purchase_quantity),
  }));
};

exports.getNewCustomerAggregate = async (storeId, from, to) => {
  const conditions = [];
  const params = [Number(storeId)];
  if (from) { conditions.push("first_order.first_completed_at >= ?"); params.push(`${from} 00:00:00`); }
  if (to) { conditions.push("first_order.first_completed_at < DATE_ADD(?, INTERVAL 1 DAY)"); params.push(`${to} 00:00:00`); }
  const [rows] = await db.query(`SELECT COUNT(*) AS new_customer_count FROM (SELECT o.customer_id, MIN(o.completed_at) AS first_completed_at FROM orders o WHERE o.store_id = ? AND o.is_deleted = 0 AND o.status = 'completed' AND o.customer_id IS NOT NULL GROUP BY o.customer_id) first_order ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""}`, params);
  return { new_customer_count: Number(rows[0]?.new_customer_count || 0) };
};

// Doanh thu chỉ ghi nhận khi đơn đã hoàn thành (Staff tạo đơn, Manager hoặc Admin bấm Hoàn thành)
// và được tính vào ngày hoàn thành, khớp với phiếu báo cáo chốt ca. Đơn cũ chưa có completed_at
// thì lấy ngày tạo. Số đơn vẫn đếm theo ngày tạo.
const REVENUE_DATE = "COALESCE(completed_at, created_at)";

exports.getProductSalesAggregate = async (store_id, from, to) => {
  const conditions = ["o.store_id = ?", "o.is_deleted = 0", "o.status = 'completed'"];
  const params = [store_id];
  addDateRangeConditions(conditions, params, `COALESCE(o.completed_at, o.created_at)`, from, to);
  const [rows] = await db.query(`SELECT od.product_id, SUM(od.quantity) AS total_quantity, SUM(od.price * od.quantity) AS total_revenue FROM orders o JOIN order_details od ON od.order_id = o.id WHERE ${conditions.join(" AND ")} GROUP BY od.product_id ORDER BY total_quantity DESC`, params);
  return rows;
};

function dateKey(value) {
  if (value instanceof Date) {
    const pad = (number) => String(number).padStart(2, "0");
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  return String(value).slice(0, 10);
}

// Gộp số đơn theo ngày tạo và doanh thu theo ngày hoàn thành thành một chuỗi theo ngày (mới nhất trước).
function mergeDailyRows(countRows, revenueRows) {
  const byDate = new Map();
  const entry = (date) => {
    const key = dateKey(date);
    if (!byDate.has(key)) byDate.set(key, { date: key, order_count: 0, revenue: 0 });
    return byDate.get(key);
  };
  countRows.forEach((row) => { entry(row.date).order_count = Number(row.order_count) || 0; });
  revenueRows.forEach((row) => { entry(row.date).revenue = Number(row.revenue) || 0; });
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

exports.mergeDailyRows = mergeDailyRows;

exports.getSummaryAggregate = async (storeId, { from, to, today, yesterday } = {}) => {
  const conditions = ["store_id = ?", "is_deleted = 0"];
  const params = [storeId];
  addDateRangeConditions(conditions, params, "created_at", from, to);
  const where = `WHERE ${conditions.join(" AND ")}`;
  const revenueConditions = ["store_id = ?", "is_deleted = 0", "status = 'completed'"];
  const revenueParams = [storeId];
  addDateRangeConditions(revenueConditions, revenueParams, REVENUE_DATE, from, to);
  const revenueWhere = `WHERE ${revenueConditions.join(" AND ")}`;
  const statusConditions = ["store_id = ?", "(is_deleted = 0 OR LOWER(status) IN ('cancelled', 'canceled'))"];
  const statusParams = [storeId];
  addDateRangeConditions(statusConditions, statusParams, "created_at", from, to);
  const dayCount = (day) => db.query(
    "SELECT COUNT(*) AS order_count FROM orders WHERE store_id = ? AND is_deleted = 0 AND created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)",
    [storeId, `${day} 00:00:00`, `${day} 00:00:00`],
  );
  const dayRevenue = (day) => db.query(
    `SELECT COALESCE(SUM(total_price), 0) AS revenue FROM orders WHERE store_id = ? AND is_deleted = 0 AND status = 'completed' AND ${REVENUE_DATE} >= ? AND ${REVENUE_DATE} < DATE_ADD(?, INTERVAL 1 DAY)`,
    [storeId, `${day} 00:00:00`, `${day} 00:00:00`],
  );
  const empty = Promise.resolve([[]]);
  const [
    [totals],
    [revenueTotals],
    [statuses],
    [dailyCounts],
    [dailyRevenue],
    [todayCountRows],
    [todayRevenueRows],
    [yesterdayCountRows],
    [yesterdayRevenueRows],
  ] = await Promise.all([
    db.query(`SELECT COUNT(*) AS total_orders FROM orders ${where}`, params),
    db.query(`SELECT COALESCE(SUM(total_price), 0) AS total_revenue FROM orders ${revenueWhere}`, revenueParams),
    db.query(
      `SELECT COALESCE(status, 'unknown') AS status, COUNT(*) AS count FROM orders WHERE ${statusConditions.join(" AND ")} GROUP BY status`,
      statusParams,
    ),
    db.query(`SELECT DATE(created_at) AS date, COUNT(*) AS order_count FROM orders ${where} GROUP BY DATE(created_at)`, params),
    db.query(
      `SELECT DATE(${REVENUE_DATE}) AS date, COALESCE(SUM(total_price), 0) AS revenue FROM orders ${revenueWhere} GROUP BY DATE(${REVENUE_DATE})`,
      revenueParams,
    ),
    today ? dayCount(today) : empty,
    today ? dayRevenue(today) : empty,
    yesterday ? dayCount(yesterday) : empty,
    yesterday ? dayRevenue(yesterday) : empty,
  ]);
  return {
    total_orders: Number(totals[0].total_orders),
    total_revenue: Number(revenueTotals[0]?.total_revenue) || 0,
    today_orders: Number(todayCountRows[0]?.order_count) || 0,
    today_revenue: Number(todayRevenueRows[0]?.revenue) || 0,
    yesterday_orders: Number(yesterdayCountRows[0]?.order_count) || 0,
    yesterday_revenue: Number(yesterdayRevenueRows[0]?.revenue) || 0,
    status_counts: Object.fromEntries(statuses.map((row) => [row.status, Number(row.count)])),
    daily_revenue: mergeDailyRows(dailyCounts, dailyRevenue),
  };
};

exports.getTopCustomersAggregate = async (storeId, from, to) => {
  const conditions = ["store_id = ?", "is_deleted = 0", "status = 'completed'", "customer_id IS NOT NULL"];
  const params = [storeId];
  addDateRangeConditions(conditions, params, "completed_at", from, to);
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

exports.getEmployeeCompletions = async (storeId, period) => {
  const conditions = [
    "store_id = ?",
    "is_deleted = 0",
    "status = 'completed'",
    "completed_by IS NOT NULL",
  ];
  const params = [storeId];
  if (typeof period === "string" && period) {
    const monthStart = `${period}-01 00:00:00`;
    conditions.push(
      "completed_at >= ?",
      "completed_at < DATE_ADD(?, INTERVAL 1 MONTH)",
    );
    params.push(monthStart, monthStart);
  } else if (period && typeof period === "object") {
    addDateRangeConditions(conditions, params, "completed_at", period.from, period.to);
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

exports.getEmployeeApprovals = async (storeId, period) => {
  const conditions = [
    "store_id = ?",
    "is_deleted = 0",
    "status IN ('pending', 'completed')",
    "created_by IS NOT NULL",
  ];
  const params = [storeId];
  const performanceDate = "COALESCE(approved_at, completed_at, created_at)";
  if (typeof period === "string" && period) {
    const monthStart = `${period}-01 00:00:00`;
    conditions.push(
      `${performanceDate} >= ?`,
      `${performanceDate} < DATE_ADD(?, INTERVAL 1 MONTH)`,
    );
    params.push(monthStart, monthStart);
  } else if (period && typeof period === "object") {
    addDateRangeConditions(conditions, params, performanceDate, period.from, period.to);
  }
  const kpiRuleStart = await getKpiRuleStart();
  if (!kpiRuleStart) {
    const [rows] = await db.query(
      `SELECT created_by, COUNT(*) AS approved_orders FROM orders WHERE ${conditions.join(" AND ")} GROUP BY created_by ORDER BY approved_orders DESC, created_by ASC`,
      params,
    );
    return rows.map((row) => ({
      employee_id: Number(row.created_by),
      approved_orders: Number(row.approved_orders),
    }));
  }

  // Đơn tạo trước mốc áp dụng: giữ cách tính cũ. Đơn tạo từ mốc: chỉ cộng khi đơn đã hoàn
  // thành, nằm trong phiếu chốt ca được Admin duyệt và không bị Admin bỏ tick; ghi công cho
  // credited_to của phiếu (người tạo đơn nếu là nhân viên, ngược lại người hoàn thành),
  // theo thời điểm hoàn thành.
  const legacyConditions = [...conditions, "created_at < ?"];
  const legacyParams = [...params, kpiRuleStart];
  const newConditions = [
    "o.store_id = ?",
    "o.is_deleted = 0",
    "o.status = 'completed'",
    "COALESCE(report_order.credited_to, o.completed_by) IS NOT NULL",
    "report_order.legacy_rule = 0",
    "o.created_at >= ?",
  ];
  const newParams = [Number(storeId), kpiRuleStart];
  if (typeof period === "string" && period) {
    const monthStart = `${period}-01 00:00:00`;
    newConditions.push("o.completed_at >= ?", "o.completed_at < DATE_ADD(?, INTERVAL 1 MONTH)");
    newParams.push(monthStart, monthStart);
  } else if (period && typeof period === "object") {
    addDateRangeConditions(newConditions, newParams, "o.completed_at", period.from, period.to);
  }
  const [rows] = await db.query(
    `SELECT employee_id, COUNT(*) AS approved_orders FROM (
       SELECT created_by AS employee_id FROM orders WHERE ${legacyConditions.join(" AND ")}
       UNION ALL
       SELECT COALESCE(report_order.credited_to, o.completed_by) AS employee_id
         FROM orders o
         JOIN daily_report_orders report_order ON report_order.order_id = o.id AND report_order.included = 1
         JOIN daily_reports report ON report.id = report_order.report_id AND report.status = 'approved'
        WHERE ${newConditions.join(" AND ")}
     ) kpi
     GROUP BY employee_id ORDER BY approved_orders DESC, employee_id ASC`,
    [...legacyParams, ...newParams],
  );
  return rows.map((row) => ({
    employee_id: Number(row.employee_id),
    approved_orders: Number(row.approved_orders),
  }));
};

// Mốc áp dụng quy tắc KPI theo báo cáo chốt ca; null nếu chưa chạy migration
// add_daily_shift_reports.sql (khi đó giữ nguyên cách tính cũ).
async function getKpiRuleStart() {
  try {
    const [rows] = await db.query("SELECT kpi_rule_started_at FROM kpi_rule_settings WHERE id = 1");
    return rows[0]?.kpi_rule_started_at || null;
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE" || error.code === "ER_BAD_FIELD_ERROR") return null;
    throw error;
  }
}
exports.getKpiRuleStart = getKpiRuleStart;

// GET ORDER DETAILS
exports.getDetails = async (order_id) => {
  // Lấy thông tin order
  const [orders] = await db.query(
    "SELECT * FROM orders WHERE id=? AND (is_deleted=0 OR LOWER(status) IN ('cancelled', 'canceled'))",
    [
    order_id,
    ],
  );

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

exports.getCustomerHistory = async (customerId, storeId) => {
  const [rows] = await db.query(
    `SELECT id, created_by, store_id, customer_id, total_price, status, created_at, completed_at
     FROM orders
     WHERE customer_id = ? AND store_id = ? AND is_deleted = 0
     ORDER BY created_at DESC, id DESC`,
    [customerId, storeId],
  );
  return rows;
};
