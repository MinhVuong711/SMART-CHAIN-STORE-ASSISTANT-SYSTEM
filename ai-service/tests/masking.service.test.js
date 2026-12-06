const assert = require("assert");
const { mask } = require("../services/differential-masking.service");

const safe = mask({
  source: "customers", period: "current", filters: {}, metrics: {},
  records: [{ name: "An", phone: "090", email: "an@example.com", age: 27, total_revenue: 12.345, created_at: "2026-01-02T10:00:00Z" }],
}, { required: ["name"], tokenize: ["name"], remove: ["phone", "email"] });
assert.strictEqual(safe.records[0].name, "CUSTOMER_001");
assert.strictEqual(safe.records[0].phone, undefined);
assert.strictEqual(safe.records[0].email, undefined);
assert.strictEqual(safe.records[0].age, "20-29");
assert.strictEqual(safe.records[0].total_revenue, 12.35);
assert.strictEqual(safe.records[0].created_at, "2026-01-02");
assert.deepStrictEqual(mask({ metrics: {}, records: [] }, { required: ["total_orders"] }), { status: "REROUTE" });
console.log("masking tests passed");
