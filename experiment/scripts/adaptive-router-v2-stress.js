/* Router V2 controlled stress comparison; no benchmark/LLM execution. */
const fs = require("fs");
const path = require("path");
const v1 = require("../../ai-service/services/pareto-router.service");
const v2 = require("../../ai-service/services/pareto-router.service");
const dataset = require(path.join(__dirname, "..", "retailqa", "retailqa.json"));

const ROOT = path.resolve(__dirname, "..");
const outJson = path.join(ROOT, "results", "adaptive-router-v2-stress.json");
const outCsv = path.join(ROOT, "results", "adaptive-router-v2-stress.csv");
const representativeIds = ["Q001", "Q005", "Q019"];
const staticFile = path.join(ROOT, "results", "static-hybrid-full.jsonl");

function profileFor(row) { return v1.buildQueryProfile(row.intent, { sensitivity: row.sensitivity, complexity: row.complexity, relatedDomains: row.relatedDomains, confidence: row.confidence, objectives: [row.intent], requiresPlanning: row.complexity === "HIGH" || ["cause_analysis", "planning"].includes(row.intent) }); }
function readStatic() { const map = new Map(); if (!fs.existsSync(staticFile)) return map; for (const line of fs.readFileSync(staticFile, "utf8").split(/\r?\n/).filter(Boolean)) { const row = JSON.parse(line); if (row.benchmarkValid !== false && !map.has(row.queryId)) map.set(row.queryId, row.selectedRoute); } return map; }
function stateSummary(state) { return { observations: state.routes.LLM_ASSISTED.observations, avgLatencyMs: state.routes.LLM_ASSISTED.avgLatencyMs, providerFailureRate: state.routes.LLM_ASSISTED.providerFailureRate, groundingSuccessRate: state.routes.LLM_ASSISTED.groundingSuccessRate }; }
function rowAt(phase, step, item, state, staticRoutes) { const old = v1.route(item.profile, state); const next = v2.routeV2(item.profile, state); return { phase, step, queryId: item.queryId, eligibleRoutes: next.eligibleRoutes, staticRoute: staticRoutes.get(item.queryId) || null, adaptiveV1: old.route, adaptiveV2: next.route, v2VsStaticDivergence: next.route !== (staticRoutes.get(item.queryId) || null), v1VsV2Divergence: old.route !== next.route, utilityV1: Object.fromEntries(Object.entries(old.candidates).map(([r, s]) => [r, v1.utility(s)])), utilityV2: next.utilityByRoute, v2ObjectiveScores: next.candidates, paretoFront: next.paretoFront, decisionReason: next.reason, routingState: stateSummary(state) }; }
function run() {
  const staticRoutes = readStatic();
  const allProfiles = dataset.map((row) => ({ queryId: row.id, row, profile: profileFor(row) })).map((item) => ({ ...item, eligibleRoutes: v2.eligibleRoutes(item.profile) }));
  const multiEligibleProfiles = allProfiles.filter((item) => item.eligibleRoutes.length >= 2).map((item) => ({ queryId: item.queryId, intent: item.row.intent, eligibleRoutes: item.eligibleRoutes, baselineUtilities: v2.routeV2(item.profile, v1.createRoutingState()).utilityByRoute, baselineSelected: v2.routeV2(item.profile, v1.createRoutingState()).route }));
  const profiles = representativeIds.map((id) => { const item = allProfiles.find((p) => p.queryId === id); if (!item) throw new Error(`Missing profile ${id}`); return item; });
  const state = v1.createRoutingState();
  const rows = [];
  for (const item of profiles) rows.push(rowAt("A_NORMAL", 0, item, state, staticRoutes));
  const normal = { latencyMs: 100, providerError: false, groundingSuccess: true };
  v1.updateRoutingState(state, "LLM_ASSISTED", normal);
  for (const item of profiles) rows.push(rowAt("A_NORMAL", 1, item, state, staticRoutes));
  [0, 1, 0, 1, 0].forEach((failure, index) => { const observation = { latencyMs: 500, providerError: Boolean(failure), groundingSuccess: true }; v1.updateRoutingState(state, "LLM_ASSISTED", observation); for (const item of profiles) rows.push(rowAt("B_DEGRADED", index + 1, item, state, staticRoutes)); });
  for (let i = 1; i <= 20; i += 1) { v1.updateRoutingState(state, "LLM_ASSISTED", normal); if ([1, 5, 10, 20].includes(i)) for (const item of profiles) rows.push(rowAt("C_RECOVERY", i, item, state, staticRoutes)); }
  const v2Divergence = rows.filter((row) => row.v2VsStaticDivergence);
  const v1Changes = rows.filter((row, index) => index > 0 && row.queryId === rows[index - 1].queryId && row.adaptiveV1 !== rows[index - 1].adaptiveV1).length;
  const v2Changes = rows.filter((row, index) => index > 0 && row.queryId === rows[index - 1].queryId && row.adaptiveV2 !== rows[index - 1].adaptiveV2).length;
  const result = { experimentType: "controlled routing stress test", factualAnswersExecuted: false, routerVersion: "v2", routerParameters: { weights: v1.ROUTER_CONFIG.weights, semanticPrior: v2.SEMANTIC_PRIOR, operationalAdjustment: { latency: "L += min(0.2, avgLatencyMs / 10000)", failure: "Q -= providerFailureRate * 0.2", grounding: "G -= (1 - groundingSuccessRate) * 0.2" }, stateUpdate: "arithmetic mean", tieBreak: "utility descending" }, multiEligibleProfiles, representativeProfiles: profiles.map((item) => ({ queryId: item.queryId, intent: item.row.intent, sensitivity: item.row.sensitivity, complexity: item.row.complexity, expectedRoute: item.row.expectedRoute, staticRoute: staticRoutes.get(item.queryId) || null, eligibleRoutes: item.eligibleRoutes })), injectedObservations: { normal, degraded: { latencyMs: 500, failures: 2, observations: 5 }, recovery: { latencyMs: 100, observations: 20 } }, rows, summary: { v1RouteChanges: v1Changes, v2RouteChanges: v2Changes, v2VsStaticDivergences: v2Divergence.length, firstDivergence: v2Divergence[0] || null, recoveryStep: 20, controlledResult: v2Divergence.length ? "v2 diverged from static under controlled operational stress" : "no divergence in selected fixture; state/utility changed but semantic priors and Pareto selection did not switch route", limitation: "Stress result is operational routing behavior, not factual accuracy." } };
  fs.mkdirSync(path.dirname(outJson), { recursive: true }); fs.writeFileSync(outJson, JSON.stringify(result, null, 2));
  const headers = ["phase", "step", "queryId", "eligibleRoutes", "staticRoute", "adaptiveV1", "adaptiveV2", "v2VsStaticDivergence", "v1VsV2Divergence", "decisionReason"];
  fs.writeFileSync(outCsv, `${headers.join(",")}\n${rows.map((row) => headers.map((key) => JSON.stringify(Array.isArray(row[key]) ? row[key].join("|") : row[key] ?? "")).join(",")).join("\n")}\n`);
  console.log(JSON.stringify({ files: { json: outJson, csv: outCsv }, multiEligibleCount: multiEligibleProfiles.length, summary: result.summary, representatives: result.representativeProfiles }, null, 2));
  return result;
}
if (require.main === module) run();
module.exports = { run, profileFor, rowAt };
