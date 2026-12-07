const assert = require("assert");
const db = require("../db");
const service = require("../services/customer.service");
const controller = require("../controllers/customer.controller");

const originalQuery = db.query;
let sqlSeen = "";
let paramsSeen = null;
db.query = async (sql, params) => {
  sqlSeen = sql;
  paramsSeen = params;
  return [[
    { customer_type: "regular", customer_count: 8 },
    { customer_type: "vip", customer_count: 3 },
  ]];
};

function responseRecorder() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

(async () => {
  try {
    const result = await service.getAggregateCounts(1);
    assert.deepStrictEqual(paramsSeen, [1]);
    assert.match(sqlSeen, /customer_type, COUNT\(\*\)/i);
    assert.match(sqlSeen, /store_id = \?/i);
    assert.match(sqlSeen, /is_deleted = 0/i);
    assert.doesNotMatch(sqlSeen, /SELECT\s+\*/i);
    assert.deepStrictEqual(result, { customer_count: 11, customer_type_counts: { regular: 8, vip: 3 } });

    const denied = responseRecorder();
    await controller.getAggregateCounts({ user: { role: "manager", store_id: 1 }, query: { store_id: "2" } }, denied);
    assert.strictEqual(denied.statusCode, 403);
    assert.strictEqual(denied.body.error, "Forbidden");

    const missingStore = responseRecorder();
    await controller.getAggregateCounts({ user: { role: "admin" }, query: {} }, missingStore);
    assert.strictEqual(missingStore.statusCode, 400);

    const scoped = responseRecorder();
    await controller.getAggregateCounts({ user: { role: "staff", store_id: 1 }, query: {} }, scoped);
    assert.strictEqual(scoped.statusCode, 200);
    assert.deepStrictEqual(scoped.body, { store_id: 1, customer_count: 11, customer_type_counts: { regular: 8, vip: 3 } });
    console.log("Customer aggregate counts tests passed");
  } finally {
    db.query = originalQuery;
  }
})().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
