const assert = require("assert");
const fs = require("fs");
const routerService = require("../ai-service/services/pareto-router.service");

const readJsonl = (file) => fs.readFileSync(file, "utf8").trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
const rows = readJsonl("experiment/results/a5-multistore-pipeline-results.jsonl");
assert.strictEqual(rows.length, 12);
assert.strictEqual(rows.filter((r) => r.authorization_actual === "DENY").length, 3);
for (const id of ["MS005", "MS006", "MS007"]) {
  const row = rows.find((r) => r.query_id === id);
  assert.strictEqual(row.http_status, 403);
  assert.strictEqual(row.retrieval_attempted, false);
  assert.strictEqual(row.selected_route, "NOT_ROUTED_AUTH_DENIED");
}
for (const id of ["MS001", "MS002", "MS003", "MS004", "MS008", "MS009", "MS010", "MS011", "MS012"]) {
  const row = rows.find((r) => r.query_id === id);
  assert.ok(row.ground_truth && row.ground_truth.source);
}
const leakage = fs.readFileSync("experiment/results/a5-multistore-leakage-audit.csv", "utf8").trim().split(/\r?\n/).slice(1);
assert.strictEqual(leakage.length, 12);
assert.ok(leakage.every((line) => line.endsWith(",PASS")));
const deterministic = routerService.buildQueryProfile("comparison", { evidenceAvailable: true, deterministicComparison: true });
assert.strictEqual(routerService.route(deterministic).route, "RULE");
const causal = routerService.buildQueryProfile("comparison", { evidenceAvailable: true, deterministicComparison: false, requiresPlanning: true });
assert.strictEqual(routerService.route(causal).route, "LLM_ASSISTED");
console.log("A5 multistore pipeline tests passed");
