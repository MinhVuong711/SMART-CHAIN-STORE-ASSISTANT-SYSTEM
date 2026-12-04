const assert = require("assert");

let order;
let updateCount;
let rollbackCount;

const connection = {
  async beginTransaction() {},
  async commit() {},
  async rollback() {
    rollbackCount += 1;
  },
  release() {},
  async query(sql, params) {
    if (sql.includes("FOR UPDATE")) return [order ? [{ ...order }] : []];
    if (sql.startsWith("UPDATE orders SET status")) {
      updateCount += 1;
      order = {
        ...order,
        status: "completed",
        completed_by: params[0],
        completed_at: "2026-03-10 12:00:00",
      };
      return [{ affectedRows: 1 }];
    }
    if (sql.startsWith("SELECT id, store_id, status, completed_by, completed_at")) {
      return [[{ ...order }]];
    }
    if (sql.startsWith("INSERT INTO audit_logs")) return [{ affectedRows: 1 }];
    throw new Error(`Unexpected SQL in order completion test: ${sql}`);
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

async function run() {
  order = { id: 21, store_id: 5, status: "pending", completed_by: null, completed_at: null };
  updateCount = 0;
  rollbackCount = 0;
  const completed = await orderService.completeOrder(21, { id: 42, role: "manager", store_id: 5 });
  assert.strictEqual(completed.status, "completed");
  assert.strictEqual(completed.completed_by, 42);
  assert.strictEqual(completed.completed_at, "2026-03-10 12:00:00");
  assert.strictEqual(updateCount, 1);

  const repeated = await orderService.completeOrder(21, { id: 43, role: "manager", store_id: 5 });
  assert.strictEqual(repeated.already_completed, true);
  assert.strictEqual(repeated.completed_by, 42);
  assert.strictEqual(updateCount, 1);

  await assert.rejects(
    orderService.completeOrder(21, { id: 44, role: "manager", store_id: 6 }),
    (error) => error.statusCode === 403,
  );
  order = { id: 21, store_id: 5, status: "cancelled", completed_by: null, completed_at: null };
  await assert.rejects(
    orderService.completeOrder(21, { id: 42, role: "manager", store_id: 5 }),
    (error) => error.statusCode === 409,
  );
  order = null;
  await assert.rejects(
    orderService.completeOrder(404, { id: 42, role: "manager", store_id: 5 }),
    (error) => error.statusCode === 404,
  );
  assert.strictEqual(rollbackCount, 3);
  console.log("order completion tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
