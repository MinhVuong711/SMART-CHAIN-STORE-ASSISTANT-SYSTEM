const assert = require("assert");
const evidenceService = require("../services/evidence-orchestration.service");
const rule = evidenceService;
const data = evidenceService;

// Rule engine is synchronous and has no axios/LLM dependency.
assert.match(rule.answer("revenue", { total_revenue: 10, total_orders: 1 }), /10/);
assert.deepStrictEqual(
  data.toEvidenceBundle("analytics", "current", { store_id: 1 }, { total_orders: 2, total_revenue: 20 }),
  { source: "analytics", period: "current", filters: { store_id: 1 }, metrics: { total_orders: 2, total_revenue: 20 }, records: [] },
);
// LLM-assisted input is represented by an EvidenceBundle; no business data is synthesized.
const evidence = data.toEvidenceBundle("analytics", "current", { store_id: 1 }, { total_orders: 0 });
assert.strictEqual(evidence.metrics.total_orders, 0);
console.log("route execution tests passed");
