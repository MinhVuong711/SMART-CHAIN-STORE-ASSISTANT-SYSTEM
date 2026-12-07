const assert = require("assert");
const { mask, protect } = require("../services/differential-masking.service");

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
const comparisonSafe = protect({ evidenceBundle: { metrics: { comparison: { "2011-10": { total_revenue: 100 }, "2011-11": { total_revenue: 120 } }, total_revenue_2011_10: 100, total_revenue_2011_11: 120 }, records: [] }, queryProfile: {}, routePlan: { route: "HYBRID" } });
assert.ok(comparisonSafe.claimContract.claimableMetrics.includes("total_revenue_2011_10"));
assert.ok(comparisonSafe.claimContract.claimableMetrics.includes("total_revenue_2011_11"));
console.log("masking tests passed");
