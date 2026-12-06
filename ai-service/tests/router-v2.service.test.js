const assert = require('assert');
const v1 = require('../services/pareto-router.service');
const v2 = require('../services/pareto-router.service');
const { routeForVersion } = require('../services/pareto-router.service');

const single = { intent: 'revenue', hardConstraints: { allowedRoutes: ['RULE'] }, lookup: true, evidenceAvailable: true };
assert.deepStrictEqual(v2.eligibleRoutes(single), ['RULE']);
const singleState = v1.createRoutingState();
v1.updateRoutingState(singleState, 'LLM_ASSISTED', { latencyMs: 9000, providerError: true, groundingSuccess: false });
assert.strictEqual(v2.routeV2(single, singleState).route, 'RULE');
const multi = { intent: 'comparison', lookup: false, evidenceAvailable: true, requiresPlanning: false };
const initial = v2.routeV2(multi, v1.createRoutingState());
assert.ok(initial.eligibleRoutes.length >= 2);
const observed = v2.routeV2(multi, singleState);
assert.notStrictEqual(initial.utilityByRoute.LLM_ASSISTED, observed.utilityByRoute.LLM_ASSISTED);
const privacy = v2.routeV2({ intent: 'customers', hardConstraints: { forbidLLM: true }, evidenceAvailable: true }, v1.createRoutingState());
assert.ok(!privacy.eligibleRoutes.includes('LLM_ASSISTED'));
assert.strictEqual(routeForVersion({ intent: 'revenue', lookup: true }, v1.createRoutingState(), 'v1').version, 'v1');
assert.strictEqual(routeForVersion(multi, v1.createRoutingState(), 'v2').version, 'v2');

const lookup = v1.buildQueryProfile('revenue', { sensitivity: 'S1', complexity: 'LOW', lookup: true, evidenceAvailable: true });
const planning = v1.buildQueryProfile('cause_analysis', { sensitivity: 'S1', complexity: 'HIGH', requiresPlanning: true, evidenceAvailable: true });
assert.strictEqual(v2.routeV2(lookup, v1.createRoutingState()).route, 'RULE');
assert.strictEqual(v2.routeV2(planning, v1.createRoutingState()).route, 'LLM_ASSISTED');

const degraded = v1.createRoutingState();
for (let i = 0; i < 20; i += 1) v1.updateRoutingState(degraded, 'LLM_ASSISTED', { latencyMs: 5000, providerError: true, groundingSuccess: false });
assert.notStrictEqual(v2.routeV2(planning, degraded).route, 'LLM_ASSISTED');

const constrained = v1.buildQueryProfile('customers', { sensitivity: 'S3', complexity: 'HIGH', requiresPlanning: true, evidenceAvailable: true, hardConstraints: { privacyNoLLM: true } });
assert.notStrictEqual(v2.routeV2(constrained, v1.createRoutingState()).route, 'LLM_ASSISTED');
console.log('router v2 tests passed');
