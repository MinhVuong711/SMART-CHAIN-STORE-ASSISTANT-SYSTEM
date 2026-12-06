/* Frozen-grid sensitivity analysis for Router V2; operational telemetry only. */
const fs = require("fs");
const path = require("path");
const v1 = require("../../ai-service/services/pareto-router.service");
const v2 = require("../../ai-service/services/pareto-router.service");
const dataset = require(path.join(__dirname, "..", "retailqa", "retailqa.json"));

const LATENCIES = Object.freeze([100, 500, 1000, 2000, 5000, 10000]);
const FAILURES = Object.freeze([0, 0.1, 0.25, 0.5, 0.75, 1]);
const PROFILE_IDS = ["Q001", "Q005", "Q019"];
const ROOT = path.resolve(__dirname, "..");
const STATIC_FILE = path.join(ROOT, "results", "static-hybrid-full.jsonl");
const OUT_JSON = path.join(ROOT, "results", "adaptive-router-v2-sensitivity.json");
const OUT_CSV = path.join(ROOT, "results", "adaptive-router-v2-sensitivity.csv");

function profileFor(row) { return v1.buildQueryProfile(row.intent, { sensitivity: row.sensitivity, complexity: row.complexity, relatedDomains: row.relatedDomains, confidence: row.confidence, objectives: [row.intent], requiresPlanning: row.complexity === "HIGH" || ["cause_analysis", "planning"].includes(row.intent) }); }
function staticRoutes() { const map = new Map(); if (!fs.existsSync(STATIC_FILE)) return map; for (const line of fs.readFileSync(STATIC_FILE, "utf8").split(/\r?\n/).filter(Boolean)) { const row = JSON.parse(line); if (row.benchmarkValid !== false && !map.has(row.queryId)) map.set(row.queryId, row.selectedRoute); } return map; }
function stateFor(latencyMs, failureRate) {
  const state = v1.createRoutingState();
  const count = 20;
  const failures = Math.round(failureRate * count);
  for (let i = 0; i < count; i += 1) v1.updateRoutingState(state, "LLM_ASSISTED", { latencyMs, providerError: i < failures, groundingSuccess: true });
  return state;
}
function decisionMargin(decision) {
  const values = decision.paretoFront.map((route) => decision.utilityByRoute[route]).sort((a, b) => b - a);
  return values.length > 1 ? values[0] - values[1] : null;
}
function evaluateCell(item, staticMap, latencyMs, failureRate) {
  const state = stateFor(latencyMs, failureRate);
  const decision = v2.routeV2(item.profile, state);
  const baseline = item.baseline.route;
  const staticRoute = staticMap.get(item.queryId) || null;
  return { latencyMs, failureRate, queryId: item.queryId, eligibleRoutes: decision.eligibleRoutes, staticRoute, baselineRoute: baseline, selectedRoute: decision.route, adaptiveStateDivergence: decision.route !== baseline, policyDivergence: decision.route !== staticRoute, utility: decision.utilityByRoute, objectiveScores: decision.candidates, paretoFront: decision.paretoFront, dominatedRoutes: Object.keys(decision.candidates).filter((route) => !decision.paretoFront.includes(route)), decisionMargin: decisionMargin(decision), routingState: state.routes.LLM_ASSISTED };
}
function gridFor(item, staticMap) { return LATENCIES.flatMap((latencyMs) => FAILURES.map((failureRate) => evaluateCell(item, staticMap, latencyMs, failureRate))); }
function firstSwitch(grid) { const baseline = grid[0].baselineRoute; return grid.find((cell) => cell.selectedRoute !== baseline) || null; }
function sequenceFor(item, boundary) {
  if (!boundary) return [];
  const state = v1.createRoutingState(); const rows = [];
  const push = (phase, step) => { const decision = v2.routeV2(item.profile, state); rows.push({ phase, step, selectedRoute: decision.route, utility: decision.utilityByRoute, decisionMargin: decisionMargin(decision), routingState: state.routes.LLM_ASSISTED }); };
  v1.updateRoutingState(state, "LLM_ASSISTED", { latencyMs: 100, providerError: false, groundingSuccess: true }); push("NORMAL", 0);
  for (let i = 0; i < 20; i += 1) v1.updateRoutingState(state, "LLM_ASSISTED", { latencyMs: boundary.latencyMs, providerError: i < Math.round(boundary.failureRate * 20), groundingSuccess: true });
  push("JUST_BEYOND_BOUNDARY", 1);
  for (let i = 1; i <= 30; i += 1) { v1.updateRoutingState(state, "LLM_ASSISTED", { latencyMs: 100, providerError: false, groundingSuccess: true }); push("RECOVERY", i); }
  return rows;
}
function run() {
  const staticMap = staticRoutes();
  const items = PROFILE_IDS.map((queryId) => { const row = dataset.find((item) => item.id === queryId); if (!row) throw new Error(`Missing profile ${queryId}`); const profile = profileFor(row); return { queryId, row, profile, baseline: v2.routeV2(profile, v1.createRoutingState()) }; });
  const grids = Object.fromEntries(items.map((item) => [item.queryId, gridFor(item, staticMap)]));
  const switches = Object.fromEntries(items.map((item) => [item.queryId, firstSwitch(grids[item.queryId])]));
  const result = { experimentType: "Adaptive Router V2 sensitivity / threshold experiment", factualAnswersExecuted: false, frozenConfig: { weights: v1.ROUTER_CONFIG.weights, semanticPrior: v2.SEMANTIC_PRIOR, latencyLevelsMs: LATENCIES, failureRates: FAILURES, latencyPenalty: "L += min(0.2, avgLatencyMs / 10000)", providerFailurePenalty: "Q -= providerFailureRate * 0.2", groundingPenalty: "G -= (1 - groundingSuccessRate) * 0.2", stateUpdate: "20 independent observations per cell; arithmetic mean", tieBreak: "utility descending" }, profiles: items.map((item) => ({ queryId: item.queryId, intent: item.row.intent, sensitivity: item.row.sensitivity, expectedRoute: item.row.expectedRoute, staticRoute: staticMap.get(item.queryId) || null, eligibleRoutes: item.baseline.eligibleRoutes, baselineRoute: item.baseline.route, baselineUtility: item.baseline.utilityByRoute, baselineMargin: decisionMargin(item.baseline) })), grid: grids, thresholds: Object.fromEntries(items.map((item) => [item.queryId, switches[item.queryId] ? { baselineRoute: item.baseline.route, firstChangedRoute: switches[item.queryId].selectedRoute, minimumLatencyAtSwitch: switches[item.queryId].latencyMs, minimumFailureAtSwitch: switches[item.queryId].failureRate, decisionMarginAtSwitch: switches[item.queryId].decisionMargin } : { baselineRoute: item.baseline.route, result: "NO_ROUTE_SWITCH_WITHIN_TESTED_RANGE" }])), sequences: Object.fromEntries(items.map((item) => [item.queryId, sequenceFor(item, switches[item.queryId])])), summary: {} };
  const cells = items.length * LATENCIES.length * FAILURES.length;
  const policyDivergences = Object.values(grids).flat().filter((cell) => cell.policyDivergence).length;
  const adaptiveDivergences = Object.values(grids).flat().filter((cell) => cell.adaptiveStateDivergence).length;
  result.summary = { controlledDecisions: cells, policyDivergencesVsStatic: policyDivergences, adaptiveStateDivergences: adaptiveDivergences, profilesWithRouteSwitch: Object.entries(switches).filter(([, value]) => Boolean(value)).map(([id]) => id), profilesWithoutRouteSwitch: Object.entries(switches).filter(([, value]) => !value).map(([id]) => id), staticRouteChanges: 0, minimumObservedSwitch: Object.values(switches).filter(Boolean).sort((a, b) => a.latencyMs - b.latencyMs || a.failureRate - b.failureRate)[0] || null, interpretation: adaptiveDivergences ? "Router V2 selected a route different from its own baseline under at least one independent degraded state." : "RoutingState changed utility but no decision boundary occurred within the frozen grid; penalties are insufficient to change final route in this tested range." };
  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true }); fs.writeFileSync(OUT_JSON, JSON.stringify(result, null, 2));
  const rows = Object.values(grids).flat(); const headers = ["queryId", "latencyMs", "failureRate", "eligibleRoutes", "staticRoute", "baselineRoute", "selectedRoute", "adaptiveStateDivergence", "policyDivergence", "decisionMargin"]; fs.writeFileSync(OUT_CSV, `${headers.join(",")}\n${rows.map((row) => headers.map((key) => JSON.stringify(Array.isArray(row[key]) ? row[key].join("|") : row[key] ?? "")).join(",")).join("\n")}\n`);
  console.log(JSON.stringify({ files: { json: OUT_JSON, csv: OUT_CSV }, thresholds: result.thresholds, summary: result.summary }, null, 2));
  return result;
}
if (require.main === module) run();
module.exports = { LATENCIES, FAILURES, stateFor, decisionMargin, evaluateCell, firstSwitch, sequenceFor, run };
