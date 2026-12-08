const assert = require("assert");
const mallEvidence = require("../services/evidence-orchestration.service");
const evidence = mallEvidence.getMallEvidence("customer_comparison");
assert.ok(evidence.metrics.cluster_1_avg_age !== undefined);
assert.ok(evidence.metrics.cluster_1_customer_count !== undefined);
for (const row of evidence.records) {
  assert.strictEqual(evidence.metrics[`cluster_${row.cluster_id}_avg_age`], row.avg_age);
  assert.strictEqual(evidence.metrics[`cluster_${row.cluster_id}_customer_count`], row.customer_count);
}
console.log("mall evidence mapping tests passed");
