const assert = require("assert");
const router = require("../ai-service/services/pareto-router.service");
const { profileFor, decision } = require("./scripts/adaptive-stress-experiment");
const dataset = require("./retailqa/retailqa.json");

const q001 = dataset.find((row) => row.id === "Q001");
const profile = profileFor(q001);
const initial = decision(profile, router.createRoutingState());
const state = router.createRoutingState();
router.updateRoutingState(state, "LLM_ASSISTED", { latencyMs: 500, providerError: true, groundingSuccess: true });
const degraded = decision(profile, state);
assert.strictEqual(initial.selectedRoute, "RULE");
assert.strictEqual(degraded.selectedRoute, "RULE");
assert.notStrictEqual(initial.utility.LLM_ASSISTED, degraded.utility.LLM_ASSISTED);

const staticState = router.createRoutingState();
router.updateRoutingState(staticState, "LLM_ASSISTED", { latencyMs: 500, providerError: true, groundingSuccess: true });
const again = decision(profile, staticState);
assert.strictEqual(again.selectedRoute, degraded.selectedRoute);
console.log("adaptive stress experiment tests passed");
