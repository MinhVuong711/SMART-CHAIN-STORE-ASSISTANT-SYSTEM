const assert = require("node:assert/strict");

const statements = [];
const storeOrders = [
  { id: 8, store_id: 4, created_by: 18, completed_by: 1, completed_by_role: "admin" },
  { id: 9, store_id: 4, created_by: 17 },
];
const recentOrder = { id: 8, store_id: 4, created_by: 18, completed_by: 1 };
const cancelledOrder = {
  id: 10,
  store_id: 4,
  created_by: 18,
  status: "cancelled",
  is_deleted: 1,
};
const database = {
  async query(sql, params) {
    statements.push({ sql, params });
    if (sql.includes("SELECT * FROM orders WHERE id=?")) {
      return [[params[0] === cancelledOrder.id ? { ...cancelledOrder } : { ...storeOrders[0] }]];
    }
    if (sql.includes("SELECT * FROM order_details WHERE order_id=?")) {
      return [[{ id: 1, order_id: params[0], product_id: 3 }]];
    }
    if (sql.includes("AS completed_by_role FROM orders WHERE store_id")) {
      if (sql.includes("LOWER(status) IN ('cancelled', 'canceled')")) return [[{ ...cancelledOrder }]];
      return sql.includes("created_at >=") ? [[...storeOrders]] : [[storeOrders[0]]];
    }
    if (sql.includes("SELECT * FROM orders WHERE store_id")) return [[recentOrder]];
    throw new Error(`Unexpected SQL in recent orders test: ${sql}`);
  },
};

const dbPath = require.resolve("../db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: database,
};

const orderService = require("../services/order.service");
const controller = require("../controllers/order.controller");

function response() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

async function run() {
  const staff = { id: 17, role: "staff", store_id: 4 };
  const storeOrderList = await orderService.getAll(4, 5, "2026-03-01", "2026-03-31");
  assert.deepStrictEqual(storeOrderList, storeOrders);
  assert(!statements[0].sql.includes("created_by = ?"));
  assert(statements[0].sql.includes("AS completed_by_role"));
  assert(statements[0].sql.includes("audit.action = 'order.complete'"));
  assert(statements[0].sql.includes("CAST(audit.entity_id AS UNSIGNED) = orders.id"));
  assert(statements[0].sql.includes("created_at >= ?"));
  assert(statements[0].sql.includes("created_at < DATE_ADD(?, INTERVAL 1 DAY)"));
  assert.deepStrictEqual(statements[0].params, [
    4,
    "2026-03-01 00:00:00",
    "2026-03-31 00:00:00",
    5,
  ]);

  const cancelledList = await orderService.getAll(4, null, "2026-03-01", "2026-03-31", "cancelled");
  assert.deepStrictEqual(cancelledList, [cancelledOrder]);
  assert(statements[1].sql.includes("LOWER(status) IN ('cancelled', 'canceled')"));
  assert(!statements[1].sql.includes("is_deleted = 0"));
  assert(statements[1].sql.includes("created_at >= ?"));
  assert.deepStrictEqual(statements[1].params, [
    4,
    "2026-03-01 00:00:00",
    "2026-03-31 00:00:00",
  ]);

  const filteredResponse = response();
  await controller.getAll({
    user: staff,
    query: { store_id: "4", from: "2026-03-01", to: "2026-03-31" },
  }, filteredResponse);
  assert.strictEqual(filteredResponse.statusCode, 200);
  assert.deepStrictEqual(filteredResponse.body, storeOrders);
  assert.deepStrictEqual(statements[2].params, [
    4,
    "2026-03-01 00:00:00",
    "2026-03-31 00:00:00",
  ]);

  const invalidDateResponse = response();
  await controller.getAll({
    user: staff,
    query: { store_id: "4", from: "2026-04-31" },
  }, invalidDateResponse);
  assert.strictEqual(invalidDateResponse.statusCode, 400);
  const crossStoreResponse = response();
  await controller.getAll({
    user: staff,
    query: { store_id: "5" },
  }, crossStoreResponse);
  assert.strictEqual(crossStoreResponse.statusCode, 403);

  const managerCancelledResponse = response();
  await controller.getAll({
    user: { id: 41, role: "manager", store_id: 4 },
    query: { store_id: "4", status: "cancelled" },
  }, managerCancelledResponse);
  assert.strictEqual(managerCancelledResponse.statusCode, 200);
  assert.deepStrictEqual(managerCancelledResponse.body, [cancelledOrder]);
  const adminCancelledResponse = response();
  await controller.getAll({
    user: { id: 1, role: "admin", store_id: null },
    query: { store_id: "4", status: "cancelled" },
  }, adminCancelledResponse);
  assert.strictEqual(adminCancelledResponse.statusCode, 200);
  assert.deepStrictEqual(adminCancelledResponse.body, [cancelledOrder]);
  const staffCancelledResponse = response();
  await controller.getAll({
    user: staff,
    query: { store_id: "4", status: "cancelled" },
  }, staffCancelledResponse);
  assert.strictEqual(staffCancelledResponse.statusCode, 200);
  assert.deepStrictEqual(staffCancelledResponse.body, [cancelledOrder]);

  const staffCrossStoreCancelledResponse = response();
  await controller.getAll({
    user: staff,
    query: { store_id: "5", status: "cancelled" },
  }, staffCrossStoreCancelledResponse);
  assert.strictEqual(staffCrossStoreCancelledResponse.statusCode, 403);

  const recentOrders = await orderService.getRecent(4, 5, staff);
  assert.deepStrictEqual(recentOrders, [recentOrder]);
  assert(!statements[6].sql.includes("created_by"));
  assert.deepStrictEqual(statements[6].params, [4, 5]);

  await assert.rejects(orderService.getRecent(5, 5, staff), { statusCode: 403 });

  const forbiddenResponse = response();
  await controller.getRecent({
    user: staff,
    query: { store_id: "5", limit: "5" },
  }, forbiddenResponse);
  assert.strictEqual(forbiddenResponse.statusCode, 403);

  const detailsResponse = response();
  await controller.getDetails({
    user: staff,
    params: { order_id: "8" },
  }, detailsResponse);
  assert.strictEqual(detailsResponse.statusCode, 200);
  assert.strictEqual(detailsResponse.body.order.created_by, 18);

  const otherStoreDetailsResponse = response();
  await controller.getDetails({
    user: { id: 19, role: "staff", store_id: 5 },
    params: { order_id: "8" },
  }, otherStoreDetailsResponse);
  assert.strictEqual(otherStoreDetailsResponse.statusCode, 403);

  const cancelledDetailsResponse = response();
  await controller.getDetails({
    user: { id: 41, role: "manager", store_id: 4 },
    params: { order_id: String(cancelledOrder.id) },
  }, cancelledDetailsResponse);
  assert.strictEqual(cancelledDetailsResponse.statusCode, 200);
  assert.strictEqual(cancelledDetailsResponse.body.order.status, "cancelled");

  console.log("order list and recent tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
