const assert = require("assert");
const { route, buildQueryProfile, createRoutingState, updateRoutingState } = require("../services/pareto-router.service");

const cases = [
  [{ intent: "revenue", scores: { Q: 0.9, G: 0.99 }, constraints: { allowedRoutes: ["RULE"] } }, "RULE"],
  [{ intent: "revenue_daily", constraints: { allowedRoutes: ["RULE"] } }, "RULE"],
  [{ intent: "top_products", constraints: { allowedRoutes: ["HYBRID"] } }, "HYBRID"],
  [{ intent: "summary", constraints: { allowedRoutes: ["HYBRID"] } }, "HYBRID"],
  [{ intent: "orders", hardConstraints: { P: 0.8 } }, "LLM_ASSISTED"],
  [{ intent: "customers", hardConstraints: { L: 0.8 } }, "LLM_ASSISTED"],
  [{ openEnded: true, objectives: ["planning"] }, "LLM_ASSISTED"],
  [{ requiresPlanning: true, hardConstraints: { G: 0.8 } }, "HYBRID"],
  [{ constraints: { route: ["RULE", "HYBRID"] } }, "HYBRID"],
  [{ hardConstraints: { Q: 0.95 } }, "LLM_ASSISTED"],
];

for (const [profile, expected] of cases) assert.strictEqual(route(profile).route, expected);
assert.strictEqual(route(buildQueryProfile("revenue", { complexity: "LOW" })).route, "RULE");
assert.strictEqual(route(buildQueryProfile("summary", { complexity: "MEDIUM" })).route, "HYBRID");
assert.strictEqual(route(buildQueryProfile("revenue", { complexity: "LOW" })).route, "RULE");
assert.strictEqual(route(buildQueryProfile("summary", { complexity: "MEDIUM" })).route, "HYBRID");
const state = createRoutingState();
const initial = route({ intent: "general", evidenceAvailable: false, requiresPlanning: false }, state);
updateRoutingState(state, "LLM_ASSISTED", { latencyMs: 9000, providerError: true, groundingSuccess: false, inputTokens: 100, outputTokens: 50 });
const observed = route({ intent: "general", evidenceAvailable: false, requiresPlanning: false }, state);
assert.notStrictEqual(initial.candidates.LLM_ASSISTED.L, observed.candidates.LLM_ASSISTED.L);
assert.ok(observed.candidates.LLM_ASSISTED.Q < initial.candidates.LLM_ASSISTED.Q);
assert.ok(route(buildQueryProfile("customers", { sensitivity: "S3", complexity: "HIGH" })).candidates.LLM_ASSISTED.P > route(buildQueryProfile("customers", { sensitivity: "S1", complexity: "HIGH" })).candidates.LLM_ASSISTED.P);
console.log(`router tests passed (${cases.length} profiles)`);
