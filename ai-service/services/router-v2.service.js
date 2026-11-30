// Router V2: semantic flags express priors; Pareto + utility make the final
// decision. ROUTER_V1 remains in router.service.js and is not modified here.
const routerV1 = require("./router.service");

const { ROUTER_CONFIG, createRoutingState, normalizeProfile, utility, dominates, violatesHardConstraints } = routerV1;
const ROUTES = Object.keys(ROUTER_CONFIG.candidates);
const LOWER_IS_BETTER = new Set(["L", "C", "P"]);
const SEMANTIC_PRIOR = Object.freeze({
  lookup: Object.freeze({ RULE: { Q: 0.12, G: 0.08, L: -0.15, C: -0.15, P: -0.2 }, HYBRID: { Q: -0.06 }, LLM_ASSISTED: { Q: -0.12, G: -0.12 } }),
  evidenceAvailable: Object.freeze({ HYBRID: { Q: 0.08, G: 0.06 } }),
  planning: Object.freeze({ LLM_ASSISTED: { Q: 0.08, G: 0.01 }, RULE: { Q: -0.1 } }),
  sensitive: Object.freeze({ LLM_ASSISTED: { P: 0.2 }, HYBRID: { P: 0.08 } }),
});

function clamp(value) { return Math.max(0, Math.min(1, value)); }
function applyDelta(scores, route, deltas) { for (const [key, delta] of Object.entries(deltas || {})) scores[route][key] = clamp(scores[route][key] + delta); }

function eligibleRoutes(profile, candidates = ROUTER_CONFIG.candidates) {
  const constraints = profile.hardConstraints || {};
  let routes = ROUTES.filter((route) => !violatesHardConstraints(route, profile, candidates));
  const allowed = constraints.allowedRoutes || constraints.route;
  if (Array.isArray(allowed)) routes = routes.filter((route) => allowed.includes(route));
  const forbidden = new Set([...(constraints.forbiddenRoutes || []), ...(constraints.forbidRoutes || [])]);
  if (constraints.llmForbidden || constraints.forbidLLM || constraints.privacyNoLLM) forbidden.add("LLM_ASSISTED");
  if (constraints.deterministicOnly || constraints.deterministicBackendRequired) forbidden.add("LLM_ASSISTED");
  routes = routes.filter((route) => !forbidden.has(route));
  if (constraints.requiresEvidence && !profile.evidenceAvailable) routes = routes.filter((route) => route === "RULE");
  if (constraints.requiredCapability) {
    const capability = constraints.requiredCapability;
    if (capability === "rule") routes = routes.filter((route) => route === "RULE");
    if (capability === "llm") routes = routes.filter((route) => route === "LLM_ASSISTED");
    if (capability === "evidence") routes = routes.filter((route) => route !== "RULE");
  }
  return routes;
}

function semanticScores(profile) {
  const scores = Object.fromEntries(ROUTES.map((route) => [route, { ...ROUTER_CONFIG.candidates[route] }]));
  if (profile.lookup) for (const route of ROUTES) applyDelta(scores, route, SEMANTIC_PRIOR.lookup[route]);
  else if (profile.evidenceAvailable) for (const route of ROUTES) applyDelta(scores, route, SEMANTIC_PRIOR.evidenceAvailable[route]);
  if (profile.requiresPlanning || profile.complexity === "HIGH") for (const route of ROUTES) applyDelta(scores, route, SEMANTIC_PRIOR.planning[route]);
  if (profile.sensitivity === "S2" || profile.sensitivity === "S3") for (const route of ROUTES) applyDelta(scores, route, SEMANTIC_PRIOR.sensitive[route]);
  return scores;
}

function applyOperational(scores, state) {
  for (const route of ROUTES) {
    const observation = state.routes[route] || {};
    if (observation.avgLatencyMs != null) scores[route].L = clamp(scores[route].L + Math.min(0.2, observation.avgLatencyMs / 10000));
    scores[route].Q = clamp(scores[route].Q - (observation.providerFailureRate || 0) * 0.2);
    if (observation.groundingSuccessRate != null) scores[route].G = clamp(scores[route].G - (1 - observation.groundingSuccessRate) * 0.2);
  }
  return scores;
}

function semanticPreferredRoute(profile) {
  if (profile.lookup && profile.evidenceAvailable && !profile.requiresPlanning) return "RULE";
  if (profile.requiresPlanning || profile.complexity === "HIGH") return "LLM_ASSISTED";
  if (profile.evidenceAvailable) return "HYBRID";
  return null;
}

function routeV2(profile = {}, state = createRoutingState()) {
  const normalized = normalizeProfile(profile);
  const enriched = { ...normalized, sensitivity: profile.sensitivity, complexity: profile.complexity };
  const eligible = eligibleRoutes(enriched);
  const scores = applyOperational(semanticScores(enriched), state);
  const candidates = (eligible.length ? eligible : ["HYBRID"]).filter((name) => !eligible.length || eligible.includes(name));
  const paretoFront = candidates.filter((name) => !candidates.some((other) => other !== name && dominates(scores[other], scores[name])));
  const finalCandidates = paretoFront.length ? paretoFront : candidates;
  // Empty/default state must still reflect semantic capability priors.  This is
  // a soft tie-break bonus, not a hard route override: operational penalties
  // can still move the decision away from the preferred route.
  const preferredRoute = semanticPreferredRoute(enriched);
  // Keep the prior just large enough to resolve the empty-state ambiguity;
  // planning profiles deliberately receive no bonus so operational evidence
  // can still move them to HYBRID when the LLM degrades.
  const priorMagnitude = enriched.lookup ? 0.08 : (enriched.requiresPlanning || enriched.complexity === "HIGH" ? 0 : 0.1);
  const semanticPriorBonus = Object.fromEntries(ROUTES.map((route) => [route, route === preferredRoute ? priorMagnitude : 0]));
  const effectiveUtility = Object.fromEntries(ROUTES.map((route) => [route, utility(scores[route]) + semanticPriorBonus[route]]));
  const selected = finalCandidates.slice().sort((a, b) => effectiveUtility[b] - effectiveUtility[a])[0];
  return {
    version: "v2",
    route: selected,
    eligibleRoutes: eligible,
    hardConstraints: enriched.hardConstraints || {},
    semanticPrior: { lookup: Boolean(enriched.lookup), evidenceAvailable: Boolean(enriched.evidenceAvailable), requiresPlanning: Boolean(enriched.requiresPlanning), sensitivity: enriched.sensitivity || null },
    candidates: scores,
    paretoFront: finalCandidates,
    utilityByRoute: Object.fromEntries(Object.entries(scores).map(([route, score]) => [route, utility(score)])),
    semanticPriorBonus,
    effectiveUtilityByRoute: effectiveUtility,
    reason: `v2 selected highest effective utility among Pareto-eligible routes (${effectiveUtility[selected].toFixed(3)}; semantic prior=${preferredRoute || "none"})`,
  };
}

module.exports = { ROUTER_V2_CONFIG: ROUTER_CONFIG, SEMANTIC_PRIOR, eligibleRoutes, semanticScores, applyOperational, semanticPreferredRoute, routeV2, utility, LOWER_IS_BETTER };
