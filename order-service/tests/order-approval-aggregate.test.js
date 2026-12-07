const assert = require("node:assert/strict");

const calls = [];
const dbPath = require.resolve("../db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    async query(sql, params) {
      calls.push({ sql, params });
      return [[
        { created_by: "17", approved_orders: "4" },
        { created_by: 23, approved_orders: 2 },
      ]];
    },
  },
};

const service = require("../services/order.service");

async function run() {
  const monthly = await service.getEmployeeApprovals(5, "2026-03");
  assert.deepEqual(monthly, [
    { employee_id: 17, approved_orders: 4 },
    { employee_id: 23, approved_orders: 2 },
  ]);
  assert.deepEqual(calls[0].params, [5, "2026-03-01 00:00:00", "2026-03-01 00:00:00"]);
  assert.match(calls[0].sql, /status IN \('pending', 'completed'\)/);
  assert.match(calls[0].sql, /is_deleted = 0/);
  assert.match(calls[0].sql, /COALESCE\(approved_at, completed_at, created_at\)/);
  assert.match(calls[0].sql, /GROUP BY created_by/);

  await service.getEmployeeApprovals(5, { from: "2026-03-01", to: "2026-03-31" });
  assert.deepEqual(calls[1].params, [
    5,
    "2026-03-01 00:00:00",
    "2026-03-31 00:00:00",
  ]);
  assert.match(calls[1].sql, /COALESCE\(approved_at, completed_at, created_at\) < DATE_ADD\(\?, INTERVAL 1 DAY\)/);
  console.log("order approval aggregate tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
