const assert = require("assert");
const axios = require("axios");

process.env.PRODUCT_SERVICE_URL = "http://product.test";
process.env.CUSTOMER_SERVICE_URL = "http://customer.test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "order-stock-test-secret";

const inventory = new Map();
const capacity = new Map();
const stockCalls = [];
const insertedStatuses = [];
let commitCount = 0;
let rollbackCount = 0;
let nextOrderId = 500;
let cancellationOrder = null;

const connection = {
  async beginTransaction() {},
  async commit() {
    commitCount += 1;
  },
  async rollback() {
    rollbackCount += 1;
  },
  release() {},
  async query(sql, params) {
    if (sql.startsWith("INSERT INTO orders")) {
      insertedStatuses.push(params[4]);
      nextOrderId += 1;
      return [{ insertId: nextOrderId }, undefined];
    }
    if (sql.startsWith("INSERT INTO order_details")) {
      return [{ affectedRows: 1 }, undefined];
    }
    if (sql.includes("FROM orders WHERE id = ? AND is_deleted = 0 FOR UPDATE")) {
      return [cancellationOrder ? [{ ...cancellationOrder }] : []];
    }
    if (sql.includes("FROM order_details WHERE order_id = ? GROUP BY product_id")) {
      return [[{ product_id: 10, quantity: 2 }]];
    }
    if (sql.startsWith("INSERT INTO audit_logs")) return [{ affectedRows: 1 }, undefined];
    throw new Error(`Unexpected SQL in order stock test: ${sql}`);
  },
};

const dbPath = require.resolve("../db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: { getConnection: async () => connection },
};
const orderService = require("../services/order.service");

axios.get = async (url) => {
  if (url.startsWith(process.env.CUSTOMER_SERVICE_URL)) {
    return { data: { id: 8, store_id: 7 } };
  }
  const productId = Number(url.match(/products\/(\d+)$/)[1]);
  return { data: { id: productId, store_id: 7, price: 10 } };
};

axios.patch = async (url, body) => {
  const productId = Number(url.match(/products\/(\d+)\/stock$/)[1]);
  stockCalls.push({ productId, delta: body.delta });
  const nextStock = inventory.get(productId) + body.delta;
  if (nextStock < 0) {
    const error = new Error("Insufficient stock");
    error.response = {
      status: 409,
      data: { error: `Không đủ tồn kho: hiện còn ${inventory.get(productId)}.` },
    };
    throw error;
  }
  if (nextStock > capacity.get(productId)) {
    const error = new Error("Stock capacity exceeded");
    error.response = { status: 409, data: { error: "Tồn kho vượt sức chứa." } };
    throw error;
  }
  inventory.set(productId, nextStock);
  return { data: { stock_quantity: nextStock } };
};

async function createOrder(items, user = { id: 4, role: "staff", store_id: 7 }) {
  return orderService.create(
    user,
    { customer_id: 8, items },
    "test-token",
  );
}

async function run() {
  inventory.set(10, 5);
  capacity.set(10, 100);
  stockCalls.length = 0;
  commitCount = 0;
  rollbackCount = 0;

  const created = await createOrder([
    { product_id: 10, store_id: 7, quantity: 3 },
  ]);
  assert.strictEqual(created.order_id, 501);
  assert.strictEqual(created.total, 30);
  assert.strictEqual(inventory.get(10), 2);
  assert.deepStrictEqual(stockCalls, [{ productId: 10, delta: -3 }]);
  assert.strictEqual(commitCount, 1);
  assert.strictEqual(rollbackCount, 0);
  // Đơn thường của nhân viên (≤ 10.000.000 ₫) vào "Chờ xử lý" để hoàn thành ngay tại quầy.
  assert.strictEqual(insertedStatuses.at(-1), "pending");

  // Đơn ngoại lệ (> 10.000.000 ₫) của nhân viên phải chờ quản lý/Admin duyệt.
  inventory.set(10, 5000000);
  capacity.set(10, 6000000);
  await createOrder([{ product_id: 10, store_id: 7, quantity: 1000001 }]);
  assert.strictEqual(insertedStatuses.at(-1), "pending_approval");
  // Đúng 10.000.000 ₫ vẫn là đơn thường; quản lý tạo đơn lớn không cần duyệt.
  await createOrder([{ product_id: 10, store_id: 7, quantity: 1000000 }]);
  assert.strictEqual(insertedStatuses.at(-1), "pending");
  await createOrder([{ product_id: 10, store_id: 7, quantity: 1000001 }], { id: 9, role: "manager", store_id: 7 });
  assert.strictEqual(insertedStatuses.at(-1), "pending");
  capacity.set(10, 100);

  inventory.set(10, 5);
  stockCalls.length = 0;
  commitCount = 0;
  rollbackCount = 0;
  await createOrder([
    { product_id: 10, store_id: 7, quantity: 2 },
    { product_id: 10, store_id: 7, quantity: 3 },
  ]);
  assert.strictEqual(inventory.get(10), 0);
  assert.deepStrictEqual(stockCalls, [{ productId: 10, delta: -5 }]);
  assert.strictEqual(commitCount, 1);

  inventory.set(10, 2);
  stockCalls.length = 0;
  commitCount = 0;
  rollbackCount = 0;
  await assert.rejects(
    createOrder([{ product_id: 10, store_id: 7, quantity: 3 }]),
    (error) => error.statusCode === 409 && /Không đủ tồn kho/.test(error.message),
  );
  assert.strictEqual(inventory.get(10), 2);
  assert.strictEqual(commitCount, 0);
  assert.strictEqual(rollbackCount, 1);

  inventory.set(10, 5);
  inventory.set(20, 2);
  capacity.set(20, 100);
  stockCalls.length = 0;
  commitCount = 0;
  rollbackCount = 0;
  await assert.rejects(
    createOrder([
      { product_id: 10, store_id: 7, quantity: 2 },
      { product_id: 20, store_id: 7, quantity: 3 },
    ]),
    (error) => error.statusCode === 409,
  );
  assert.deepStrictEqual(stockCalls, [
    { productId: 10, delta: -2 },
    { productId: 20, delta: -3 },
    { productId: 10, delta: 2 },
  ]);
  assert.strictEqual(inventory.get(10), 5);
  assert.strictEqual(inventory.get(20), 2);
  assert.strictEqual(commitCount, 0);
  assert.strictEqual(rollbackCount, 1);

  inventory.set(10, 4);
  stockCalls.length = 0;
  commitCount = 0;
  rollbackCount = 0;
  cancellationOrder = { id: 501, store_id: 7, status: "completed" };
  await assert.rejects(
    orderService.cancelOrder(501, { id: 4, role: "manager", store_id: 7 }, "test-token"),
    (error) => error.statusCode === 409,
  );
  assert.strictEqual(inventory.get(10), 4);
  assert.deepStrictEqual(stockCalls, []);
  assert.strictEqual(commitCount, 0);
  assert.strictEqual(rollbackCount, 1);

  inventory.set(10, 5);
  await createOrder(
    [{ product_id: 10, store_id: 7, quantity: 1 }],
    { id: 41, role: "manager", store_id: 7 },
  );
  assert.strictEqual(insertedStatuses.at(-1), "pending");

  console.log("order stock tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
