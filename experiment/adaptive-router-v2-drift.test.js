const assert = require("assert");
const router = require("../ai-service/services/pareto-router.service");
const v2 = require("../ai-service/services/pareto-router.service");
const { SEED, PHASE_SIZE, profileFor, buildSequence, observationFor, readStaticRoutes, run } = require("./scripts/adaptive-router-v2-drift");
const dataset = require("./retailqa/retailqa.json");

const sequence = buildSequence(dataset, SEED);
assert.strictEqual(sequence.length, 180);
assert.deepStrictEqual(sequence.filter((step) => step.phase === "A_NORMAL").length, 60);
assert.deepStrictEqual(sequence.filter((step) => step.phase === "B_DEGRADED").length, 60);
assert.deepStrictEqual(sequence.filter((step) => step.phase === "C_RECOVERY").length, 60);
assert.deepStrictEqual(sequence, buildSequence(dataset, SEED));
for (const queryId of ["Q001", "Q005", "Q019"]) assert(sequence.some((step) => step.queryId === queryId));

const q001 = dataset.find((row) => row.id === "Q001");
const profile = profileFor(q001);
const baseline = v2.routeV2(profile, router.createRoutingState());
const state = router.createRoutingState();
const before = v2.routeV2(profile, state);
router.updateRoutingState(state, observationFor("B_DEGRADED").route, observationFor("B_DEGRADED"));
const after = v2.routeV2(profile, state);
assert.strictEqual(before.route, baseline.route);
assert.notStrictEqual(before.utilityByRoute.LLM_ASSISTED, after.utilityByRoute.LLM_ASSISTED);
assert.strictEqual(state.routes.LLM_ASSISTED.observations, 1);

const stateAtBoundary = router.createRoutingState();
router.updateRoutingState(stateAtBoundary, "LLM_ASSISTED", observationFor("A_NORMAL"));
const decisionUsesPreviousState = v2.routeV2(profile, stateAtBoundary);
assert.strictEqual(typeof decisionUsesPreviousState.route, "string");
assert.strictEqual(readStaticRoutes().conflicts instanceof Array, true);
const result = run();
assert.deepStrictEqual(result.summary.phaseCounts, { A_NORMAL: 60, B_DEGRADED: 60, C_RECOVERY: 60 });
assert.strictEqual(result.summary.noLookAhead, true);
assert.strictEqual(result.rows[60].routingStateBefore.LLM_ASSISTED.observations, 60);
assert.strictEqual(result.rows[120].routingStateBefore.LLM_ASSISTED.observations, 120);
for (const row of result.rows) {
  for (const key of ["adaptiveUtility_RULE", "adaptiveUtility_HYBRID", "adaptiveUtility_LLM_ASSISTED"]) assert(Number.isFinite(row[key]));
  assert.strictEqual(typeof row.stateDrivenSwitch, "boolean");
}
for (const queryId of ["Q001", "Q005", "Q019"]) {
  const routes = new Set(result.rows.filter((row) => row.queryId === queryId).map((row) => row.staticRoute));
  assert.strictEqual(routes.size, 1);
}
console.log("adaptive router v2 drift tests passed");
