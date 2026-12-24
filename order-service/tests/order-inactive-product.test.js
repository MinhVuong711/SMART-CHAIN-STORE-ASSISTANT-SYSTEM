const assert = require("assert");
const axios = require("axios");

process.env.PRODUCT_SERVICE_URL = "http://product.test";
process.env.CUSTOMER_SERVICE_URL = "http://customer.test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "order-inactive-test-secret";

// Sản phẩm 10 đang bán, sản phẩm 30 đã ngừng bán.
const products = new Map([
  [10, { id: 10, store_id: 7, name: "Sữa tươi", price: 10, is_active: 1 }],
  [30, { id: 30, store_id: 7, name: "Kẹo dẻo", price: 5, is_active: 0 }],
]);
const stockCalls = [];
const insertedDetails = [];
let existingDetails = [];
let commitCount = 0;
let rollbackCount = 0;
let nextOrderId = 900;

const connection = {
  async beginTransaction() {},
  async commit() { commitCount += 1; },
  async rollback() { rollbackCount += 1; },
  release() {},
  async query(sql, params) {
    if (sql.startsWith("INSERT INTO orders")) {
      nextOrderId += 1;
      return [{ insertId: nextOrderId }, undefined];
    }
    if (sql.startsWith("INSERT INTO order_details")) {
      insertedDetails.push({ product_id: params[1], quantity: params[3] });
      return [{ affectedRows: 1 }, undefined];
    }
    if (sql.includes("FROM orders WHERE id = ? AND is_deleted = 0 FOR UPDATE")) {
      return [[{ id: params[0], store_id: 7, status: "pending" }]];
    }
    if (sql.includes("FROM order_details WHERE order_id = ? GROUP BY product_id")) {
      return [existingDetails.map((row) => ({ ...row }))];
    }
    if (sql.startsWith("UPDATE orders SET customer_id")) return [{ affectedRows: 1 }, undefined];
    if (sql.startsWith("DELETE FROM order_details")) return [{ affectedRows: 1 }, undefined];
    if (sql.trim().startsWith("INSERT INTO audit_logs")) return [{ affectedRows: 1 }, undefined];
    throw new Error(`Unexpected SQL in inactive product test: ${sql}`);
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
  if (url.startsWith(process.env.CUSTOMER_SERVICE_URL)) return { data: { id: 8, store_id: 7 } };
  const productId = Number(url.match(/products\/(\d+)$/)[1]);
  return { data: { ...products.get(productId) } };
};
axios.patch = async (url, body) => {
  const productId = Number(url.match(/products\/(\d+)\/stock$/)[1]);
  stockCalls.push({ productId, delta: body.delta });
  return { data: {} };
};

const staff = { id: 4, role: "staff", store_id: 7 };
const manager = { id: 9, role: "manager", store_id: 7 };

function reset(details = []) {
  stockCalls.length = 0;
  insertedDetails.length = 0;
  existingDetails = details;
  commitCount = 0;
  rollbackCount = 0;
}

function editOrder(items) {
  return orderService.updateOrder(901, manager, { customer_id: 8, items }, "test-token");
}

const inactiveRejection = (error) => error.statusCode === 409 && /ngừng bán/.test(error.message);

async function run() {
  assert.strictEqual(orderService.isInactiveProduct({ is_active: 0 }), true);
  assert.strictEqual(orderService.isInactiveProduct({ is_active: 1 }), false);
  assert.strictEqual(orderService.isInactiveProduct({}), false);

  // Tạo đơn chỉ gồm sản phẩm đang bán: bình thường.
  reset();
  await orderService.create(staff, { customer_id: 8, items: [{ product_id: 10, store_id: 7, quantity: 2 }] }, "test-token");
  assert.strictEqual(commitCount, 1);
  assert.deepStrictEqual(stockCalls, [{ productId: 10, delta: -2 }]);

  // Tạo đơn có sản phẩm ngừng bán: bị chặn trước khi trừ kho, không ghi đơn.
  reset();
  await assert.rejects(
    orderService.create(staff, { customer_id: 8, items: [
      { product_id: 10, store_id: 7, quantity: 1 },
      { product_id: 30, store_id: 7, quantity: 1 },
    ] }, "test-token"),
    inactiveRejection,
  );
  assert.deepStrictEqual(stockCalls, []);
  assert.strictEqual(commitCount, 0);
  assert.deepStrictEqual(insertedDetails, []);

  // Manager và Admin cũng không được bán sản phẩm ngừng bán.
  reset();
  await assert.rejects(
    orderService.create(manager, { customer_id: 8, items: [{ product_id: 30, store_id: 7, quantity: 1 }] }, "test-token"),
    inactiveRejection,
  );
  assert.deepStrictEqual(stockCalls, []);

  // Sửa đơn: thêm mới sản phẩm ngừng bán thì bị chặn, không đụng tồn kho.
  reset([{ product_id: 10, quantity: 2 }]);
  await assert.rejects(
    editOrder([{ product_id: 10, quantity: 2 }, { product_id: 30, quantity: 1 }]),
    inactiveRejection,
  );
  assert.deepStrictEqual(stockCalls, []);
  assert.strictEqual(commitCount, 0);
  assert.strictEqual(rollbackCount, 1);

  // Sửa đơn: sản phẩm ngừng bán đã có sẵn trong đơn được giữ nguyên số lượng.
  reset([{ product_id: 10, quantity: 2 }, { product_id: 30, quantity: 3 }]);
  await editOrder([{ product_id: 10, quantity: 1 }, { product_id: 30, quantity: 3 }]);
  assert.strictEqual(commitCount, 1);
  assert.deepStrictEqual(stockCalls, [{ productId: 10, delta: 1 }]);

  // Sửa đơn: được giảm số lượng sản phẩm ngừng bán, kho được cộng trả.
  reset([{ product_id: 30, quantity: 3 }]);
  await editOrder([{ product_id: 30, quantity: 1 }]);
  assert.strictEqual(commitCount, 1);
  assert.deepStrictEqual(stockCalls, [{ productId: 30, delta: 2 }]);

  // Sửa đơn: không được tăng số lượng sản phẩm ngừng bán.
  reset([{ product_id: 30, quantity: 1 }]);
  await assert.rejects(editOrder([{ product_id: 30, quantity: 2 }]), inactiveRejection);
  assert.deepStrictEqual(stockCalls, []);
  assert.strictEqual(commitCount, 0);

  console.log("order inactive product tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
