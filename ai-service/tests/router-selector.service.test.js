const assert = require("assert");
const { routeForVersion } = require("../services/pareto-router.service");
const router = require("../services/pareto-router.service");

const profile = { intent: "comparison", lookup: false, evidenceAvailable: true, requiresPlanning: false };
assert.strictEqual(routeForVersion(profile, router.createRoutingState(), "v1").version, "v1");
assert.strictEqual(routeForVersion(profile, router.createRoutingState(), "v2").version, "v2");
assert.strictEqual(routeForVersion(profile, router.createRoutingState(), "unknown").version, "v1");
console.log("router selector tests passed");
