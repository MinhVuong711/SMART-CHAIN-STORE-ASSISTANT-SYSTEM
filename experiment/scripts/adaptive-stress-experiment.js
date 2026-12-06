/*
 * Controlled routing stress test.  This is not a factual/LLM benchmark:
 * observations are synthetic operational telemetry only (latency/failure).
 */
const fs = require("fs");
const path = require("path");
const router = require("../../ai-service/services/pareto-router.service");

const ROOT = path.resolve(__dirname, "..");
const OUT_JSON = path.join(ROOT, "results", "adaptive-stress-test.json");
const OUT_CSV = path.join(ROOT, "results", "adaptive-stress-test.csv");
const DATASET = require(path.join(ROOT, "retailqa", "retailqa.json"));
const PROFILE_IDS = ["Q001", "Q005", "Q019"];
const STATIC_FILE = path.join(ROOT, "results", "static-hybrid-full.jsonl");

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function readStatic() {
  if (!fs.existsSync(STATIC_FILE)) return new Map();
  const rows = fs.readFileSync(STATIC_FILE, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse);
  const map = new Map();
  for (const row of rows) if (row.benchmarkValid !== false && !map.has(row.queryId)) map.set(row.queryId, row);
  return map;
}
function profileFor(row) {
  return router.buildQueryProfile(row.intent, {
    sensitivity: row.sensitivity,
    complexity: row.complexity,
    relatedDomains: row.relatedDomains,
    confidence: row.confidence,
    objectives: [row.intent],
    requiresPlanning: row.complexity === "HIGH" || ["cause_analysis", "planning"].includes(row.intent),
  });
}
function stateView(state) {
  return Object.fromEntries(Object.entries(state.routes).map(([route, value]) => [route, { observations: value.observations, avgLatencyMs: value.avgLatencyMs, providerFailureRate: value.providerFailureRate, groundingSuccessRate: value.groundingSuccessRate }]));
}
function decision(profile, state) {
  const d = router.route(profile, state);
  return { selectedRoute: d.route, reason: d.reason, objectiveScores: d.candidates, utility: Object.fromEntries(Object.entries(d.candidates).map(([name, scores]) => [name, router.utility(scores)])), paretoFront: d.paretoFront };
}
function addStep(rows, phase, step, profiles, state, staticRoutes, observation) {
  for (const item of profiles) {
    const d = decision(item.profile, state);
    rows.push({ phase, step, queryId: item.queryId, intent: item.row.intent, staticRoute: staticRoutes.get(item.queryId) || null, adaptiveRoute: d.selectedRoute, adaptiveDivergenceFromBaseline: d.selectedRoute !== item.baselineRoute, adaptiveVsStaticDivergence: d.selectedRoute !== (staticRoutes.get(item.queryId) || null), objectiveScores: d.objectiveScores, utility: d.utility, paretoFront: d.paretoFront, reason: d.reason, state: stateView(state), observation: observation || null });
  }
}
function run() {
  const staticRoutes = readStatic();
  const profiles = PROFILE_IDS.map((queryId) => {
    const row = DATASET.find((item) => item.id === queryId);
    if (!row) throw new Error(`Missing RetailQA profile ${queryId}`);
    const profile = profileFor(row);
    const baseline = router.route(profile, router.createRoutingState());
    return { queryId, row, profile, baselineRoute: baseline.route, baselineDecision: decision(profile, router.createRoutingState()) };
  });
  const staticRouteMap = new Map(profiles.map((item) => [item.queryId, staticRoutes.get(item.queryId)?.selectedRoute || null]));
  const rows = [];
  const state = router.createRoutingState();
  for (const item of profiles) addStep(rows, "A_NORMAL", 0, [item], state, staticRouteMap, null);
  const normal = { route: "LLM_ASSISTED", latencyMs: 100, providerError: false, groundingSuccess: true };
  router.updateRoutingState(state, "LLM_ASSISTED", normal);
  for (const item of profiles) addStep(rows, "A_NORMAL", 1, [item], state, staticRouteMap, normal);
  const degradedObservations = [0, 1, 0, 1, 0].map((failure) => ({ route: "LLM_ASSISTED", latencyMs: 500, providerError: Boolean(failure), groundingSuccess: true }));
  degradedObservations.forEach((observation, index) => { router.updateRoutingState(state, "LLM_ASSISTED", observation); for (const item of profiles) addStep(rows, "B_DEGRADED", index + 1, [item], state, staticRouteMap, observation); });
  const recoveryObservations = Array.from({ length: 20 }, () => normal);
  recoveryObservations.forEach((observation, index) => { router.updateRoutingState(state, "LLM_ASSISTED", observation); if ([1, 5, 10, 20].includes(index + 1)) for (const item of profiles) addStep(rows, "C_RECOVERY", index + 1, [item], state, staticRouteMap, observation); });
  const divergence = rows.filter((row) => row.adaptiveVsStaticDivergence);
  const result = {
    experimentType: "controlled routing stress test",
    factualAnswersExecuted: false,
    profiles: profiles.map((item) => ({ queryId: item.queryId, intent: item.row.intent, sensitivity: item.row.sensitivity, complexity: item.row.complexity, expectedBaselineRoute: item.row.expectedRoute, baselineAdaptiveRoute: item.baselineRoute, staticRoute: staticRouteMap.get(item.queryId), queryProfile: item.profile })),
    routerParameters: { weights: router.ROUTER_CONFIG.weights, candidateBaselines: router.ROUTER_CONFIG.candidates, latencyPenalty: "L += min(0.2, avgLatencyMs / 10000)", failurePenalty: "Q -= providerFailureRate * 0.2", groundingPenalty: "G -= (1 - groundingSuccessRate) * 0.2", stateUpdate: "arithmetic mean over observations; provider failure is binary per observation", tieBreak: "utility descending; route insertion order on exact ties" },
    phases: { A_NORMAL: { observations: 1, injected: normal }, B_DEGRADED: { observations: degradedObservations }, C_RECOVERY: { observations: recoveryObservations.length, injected: normal } },
    rows,
    summary: { staticRouteChanges: 0, adaptiveRouteChanges: new Set(rows.map((row) => `${row.queryId}:${row.adaptiveRoute}`)).size - profiles.length, adaptiveVsStaticDivergences: divergence.length, firstDivergence: divergence[0] || null, recoveryStep: null, finalState: stateView(state), controlledResult: divergence.length ? "adaptive diverged from static under operational stress" : "no route divergence; utility/state changed but policy route overrides remained decisive" },
  };
  const recovered = rows.filter((row) => row.phase === "C_RECOVERY");
  result.summary.recoveryStep = recovered.length ? recovered[recovered.length - 1].step : null;
  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  fs.writeFileSync(OUT_JSON, JSON.stringify(result, null, 2));
  const headers = ["phase", "step", "queryId", "staticRoute", "adaptiveRoute", "adaptiveDivergenceFromBaseline", "adaptiveVsStaticDivergence", "reason"];
  fs.writeFileSync(OUT_CSV, `${headers.join(",")}\n${rows.map((row) => headers.map((key) => JSON.stringify(row[key] ?? "")).join(",")).join("\n")}\n`);
  console.log(JSON.stringify({ files: { json: OUT_JSON, csv: OUT_CSV }, profiles: result.profiles, summary: result.summary }, null, 2));
  return result;
}
if (require.main === module) run();
module.exports = { run, profileFor, decision, stateView };
