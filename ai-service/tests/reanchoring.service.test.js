const assert = require("assert");
const { reanchor } = require("../services/semantic-reanchoring.service");

const evidence = { metrics: { total_revenue: 100 }, records: [
  { name: "A", total_quantity: 10 }, { name: "B", total_quantity: 5 },
] };
assert.strictEqual(reanchor({ answer: "100", claims: [{ type: "numeric", metric: "total_revenue", value: 100 }] }, evidence).status, "PASS");
assert.strictEqual(reanchor({ answer: "98", claims: [{ type: "numeric", metric: "total_revenue", value: 98 }] }, evidence).status, "REPAIR");
assert.strictEqual(reanchor({ answer: "900", claims: [{ type: "numeric", metric: "total_revenue", value: 900 }] }, evidence).status, "FAIL");
assert.strictEqual(reanchor({ answer: "top", claims: [{ type: "ranking", metric: "total_quantity", items: ["A", "B"] }] }, evidence).status, "PASS");
assert.strictEqual(reanchor({ answer: "top", claims: [{ type: "ranking", metric: "total_quantity", value: "A" }] }, evidence).status, "PASS");
assert.strictEqual(reanchor({ answer: "top", claims: [{ type: "ranking", metric: "total_quantity", value: "[A]" }] }, evidence).status, "FAIL");
const numericRankEvidence = { records: [{ cluster_id: 2, customer_count: 10 }, { cluster_id: 4, customer_count: 5 }], metrics: { customer_count: [{ cluster_id: 2, customer_count: 10 }, { cluster_id: 4, customer_count: 5 }] } };
assert.strictEqual(reanchor({ answer: "top", claims: [{ type: "ranking", metric: "customer_count", label: "cluster_id", value: "[2]" }] }, numericRankEvidence).status, "PASS");
assert.strictEqual(reanchor({ answer: "top", claims: [{ type: "ranking", metric: "total_quantity", items: ["A", "C"] }] }, evidence).status, "REPAIR");
const rankedNumericEvidence = { metrics: { order_count: [{ id: 42, order_count: 398 }, { id: 7, order_count: 200 }] }, records: [{ id: 42, order_count: 398 }, { id: 7, order_count: 200 }] };
assert.strictEqual(reanchor({ answer: "top", claims: [{ type: "numeric", metric: "order_count", value: 398 }] }, rankedNumericEvidence).status, "PASS");
assert.strictEqual(reanchor({ answer: "trend", claims: [{ type: "trend", metric: "missing", direction: "increasing" }] }, evidence).status, "FAIL");
const trendEvidence = { metrics: { revenue: [10, 20, 30] }, records: [] };
assert.strictEqual(reanchor({ answer: "up", claims: [{ type: "trend", metric: "revenue", value: "increase" }] }, trendEvidence).status, "PASS");
assert.strictEqual(reanchor({ answer: "down", claims: [{ type: "trend", metric: "revenue", value: "decrease" }] }, trendEvidence).status, "REPAIR");
assert.strictEqual(reanchor({ answer: "bad", claims: [{ type: "trend", metric: "revenue", value: "revenue" }] }, trendEvidence).status, "FAIL");
const customerHistoryEvidence = { metrics: { customer_history: [{ id: 1 }, { id: 2 }] }, supportingMetrics: { customer_count: 2, customer_records_truncated: true }, records: [{ id: 1 }, { id: 2 }] };
assert.strictEqual(reanchor({ answer: "customers", claims: [{ type: "numeric", metric: "customer_count", value: 2 }, { type: "numeric", metric: "customer_records_truncated", value: 1 }] }, customerHistoryEvidence).status, "PASS");
assert.strictEqual(reanchor({ answer: "customers", claims: [{ type: "numeric", metric: "customer_count", value: 2 }, { type: "numeric", metric: "customer_records_truncated", value: 0 }] }, customerHistoryEvidence).status, "FAIL");
assert.strictEqual(reanchor({ answer: "customers", claims: [{ type: "numeric", metric: "unsupported_metric", value: 2 }] }, customerHistoryEvidence).status, "FAIL");
console.log("reanchoring tests passed");
