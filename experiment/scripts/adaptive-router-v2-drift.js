/* Controlled sequential workload for Router V2. No services, network or LLM calls. */
const fs = require("fs");
const path = require("path");
const routerV1 = require("../../ai-service/services/pareto-router.service");
const routerV2 = require("../../ai-service/services/pareto-router.service");

const ROOT = path.resolve(__dirname, "..");
const DATASET_FILE = path.join(ROOT, "retailqa", "retailqa.json");
const STATIC_FILE = path.join(ROOT, "results", "static-hybrid-full.jsonl");
const OUT_JSON = path.join(ROOT, "results", "adaptive-router-v2-drift.json");
const OUT_CSV = path.join(ROOT, "results", "adaptive-router-v2-drift.csv");
const OUT_PROFILE_CSV = path.join(ROOT, "results", "adaptive-router-v2-drift-profile.csv");
const SEED = 42;
const PHASE_SIZE = 60;
const PROFILE_IDS = ["Q001", "Q005", "Q019"];

function mulberry32(seed) {
  return () => { let t = seed += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

function shuffle(items, seed) {
  const output = [...items]; const random = mulberry32(seed);
  for (let i = output.length - 1; i > 0; i -= 1) { const j = Math.floor(random() * (i + 1)); [output[i], output[j]] = [output[j], output[i]]; }
  return output;
}

function samplePhase(ids, seed, size = PHASE_SIZE) {
  const output = []; let cycle = 0;
  while (output.length < size) {
    output.push(...shuffle(ids, seed + cycle));
    cycle += 1;
  }
  return output.slice(0, size);
}

function profileFor(row) {
  return routerV1.buildQueryProfile(row.intent, {
    sensitivity: row.sensitivity,
    complexity: row.complexity,
    relatedDomains: row.relatedDomains,
    confidence: row.confidence,
    objectives: [row.intent],
    requiresPlanning: row.complexity === "HIGH" || ["cause_analysis", "planning"].includes(row.intent),
  });
}

function readStaticRoutes(file = STATIC_FILE) {
  const routes = new Map(); const conflicts = [];
  if (!fs.existsSync(file)) return { routes, conflicts };
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean)) {
    const row = JSON.parse(line);
    if (row.benchmarkValid === false || !row.queryId || !row.selectedRoute) continue;
    if (!routes.has(row.queryId)) routes.set(row.queryId, row.selectedRoute);
    else if (routes.get(row.queryId) !== row.selectedRoute) conflicts.push({ queryId: row.queryId, first: routes.get(row.queryId), later: row.selectedRoute });
  }
  return { routes, conflicts };
}

function buildSequence(dataset, seed = SEED) {
  const ids = dataset.map((row) => row.id);
  const phases = [
    { name: "A_NORMAL", start: 1, queryIds: samplePhase(ids, seed) },
    { name: "B_DEGRADED", start: PHASE_SIZE + 1, queryIds: samplePhase(ids, seed + 1) },
    { name: "C_RECOVERY", start: PHASE_SIZE * 2 + 1, queryIds: samplePhase(ids, seed + 2) },
  ];
  return phases.flatMap((phase) => phase.queryIds.map((queryId, index) => ({ phase: phase.name, phaseIndex: index + 1, sequenceIndex: phase.start + index, queryId })));
}

function stateView(state) {
  return Object.fromEntries(Object.entries(state.routes).map(([route, value]) => [route, {
    observations: value.observations,
    avgLatencyMs: value.avgLatencyMs,
    providerFailureRate: value.providerFailureRate,
    groundingSuccessRate: value.groundingSuccessRate,
    avgInputTokens: value.avgInputTokens,
    avgOutputTokens: value.avgOutputTokens,
  }]));
}

function observationFor(phase) {
  if (phase === "B_DEGRADED") return { route: "LLM_ASSISTED", latencyMs: 2500, providerError: true, groundingSuccess: false };
  return { route: "LLM_ASSISTED", latencyMs: 100, providerError: false, groundingSuccess: true };
}

function utilityByRoute(decision) { return decision.utilityByRoute; }

function aggregateDistribution(rows, routeField) {
  return ["RULE", "HYBRID", "LLM_ASSISTED"].reduce((acc, route) => { acc[route] = rows.filter((row) => row[routeField] === route).length; return acc; }, {});
}

function profileDistribution(rows) {
  const byIntent = {}; const byId = {};
  for (const row of rows) { byIntent[row.intent] = (byIntent[row.intent] || 0) + 1; byId[row.queryId] = (byId[row.queryId] || 0) + 1; }
  return { intent: byIntent, queryId: byId };
}

function firstStateSwitch(rows, queryId) {
  const baseline = rows.find((row) => row.queryId === queryId)?.baselineRoute || null;
  const occurrences = rows.filter((row) => row.queryId === queryId);
  const firstSwitch = occurrences.find((row) => row.stateDrivenSwitch) || null;
  const degraded = occurrences.find((row) => row.phase === "B_DEGRADED" && row.stateDrivenSwitch) || null;
  const recovery = firstSwitch
    ? occurrences.find((row) => row.sequenceIndex > firstSwitch.sequenceIndex && row.phase === "C_RECOVERY" && row.adaptiveRoute === baseline && !row.stateDrivenSwitch) || null
    : null;
  return { baselineRoute: baseline, firstStateDrivenSwitch: firstSwitch, firstDegradedSwitch: degraded, firstRecovery: recovery, occurrences };
}

function csvEscape(value) {
  const text = value == null ? "" : typeof value === "string" ? value : JSON.stringify(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function run() {
  const dataset = JSON.parse(fs.readFileSync(DATASET_FILE, "utf8"));
  const byId = new Map(dataset.map((row) => [row.id, row]));
  const staticAudit = readStaticRoutes();
  const sequence = buildSequence(dataset);
  const profiles = new Map(dataset.map((row) => [row.id, profileFor(row)]));
  const baseline = new Map(dataset.map((row) => [row.id, routerV2.routeV2(profiles.get(row.id), routerV1.createRoutingState())]));
  const state = routerV1.createRoutingState();
  const rows = [];
  let previousAdaptiveRoute = null;
  for (const step of sequence) {
    const row = byId.get(step.queryId); const profile = profiles.get(step.queryId); const before = stateView(state); const decision = routerV2.routeV2(profile, state);
    const baselineDecision = baseline.get(step.queryId); const staticRoute = staticAudit.routes.get(step.queryId) || null;
    const observation = observationFor(step.phase);
    const currentRouteState = before["LLM_ASSISTED"];
    rows.push({
      sequenceIndex: step.sequenceIndex,
      phase: step.phase,
      phaseIndex: step.phaseIndex,
      queryId: step.queryId,
      intent: row.intent,
      sensitivity: row.sensitivity || null,
      complexity: row.complexity || null,
      eligibleRoutes: decision.eligibleRoutes,
      staticRoute,
      baselineRoute: baselineDecision.route,
      adaptiveRoute: decision.route,
      adaptiveUtility_RULE: decision.utilityByRoute.RULE,
      adaptiveUtility_HYBRID: decision.utilityByRoute.HYBRID,
      adaptiveUtility_LLM_ASSISTED: decision.utilityByRoute.LLM_ASSISTED,
      objectiveScores: decision.candidates,
      paretoFront: decision.paretoFront,
      routeReason: decision.reason,
      routingStateBefore: before,
      routingStateObservationCount: currentRouteState.observations,
      avgLatencyMs: currentRouteState.avgLatencyMs,
      providerFailureRate: currentRouteState.providerFailureRate,
      groundingSuccessRate: currentRouteState.groundingSuccessRate,
      observation,
      routeChangedFromPrevious: previousAdaptiveRoute == null ? false : previousAdaptiveRoute !== decision.route,
      divergedFromStatic: staticRoute != null && decision.route !== staticRoute,
      stateDrivenSwitch: decision.route !== baselineDecision.route,
      stateTiming: "decision uses S_t; observation updates state to S_(t+1)",
    });
    routerV1.updateRoutingState(state, observation.route, observation);
    rows[rows.length - 1].routingStateAfter = stateView(state);
    previousAdaptiveRoute = decision.route;
  }
  const routeRows = (routeField) => rows.filter((row) => row[routeField]);
  const stateSwitches = rows.filter((row) => row.stateDrivenSwitch);
  const staticDivergences = rows.filter((row) => row.divergedFromStatic);
  const firstSwitchByProfile = Object.fromEntries(PROFILE_IDS.map((id) => [id, firstStateSwitch(rows, id)]));
  const detection = {}; const recovery = {};
  for (const id of PROFILE_IDS) {
    const item = firstSwitchByProfile[id];
    detection[id] = item.firstDegradedSwitch ? item.firstDegradedSwitch.phaseIndex - 1 : null;
    recovery[id] = item.firstRecovery ? item.firstRecovery.phaseIndex - 1 : null;
  }
  const phases = ["A_NORMAL", "B_DEGRADED", "C_RECOVERY"];
  const phaseDistribution = Object.fromEntries(phases.map((phase) => [phase, {
    STATIC_HYBRID: aggregateDistribution(rows.filter((row) => row.phase === phase), "staticRoute"),
    ADAPTIVE_ROUTER_V2: aggregateDistribution(rows.filter((row) => row.phase === phase), "adaptiveRoute"),
  }]));
  const config = {
    seed: SEED,
    sequenceLength: sequence.length,
    phaseBoundaries: { normal: [1, 60], degraded: [61, 120], recovery: [121, 180] },
    weights: routerV1.ROUTER_CONFIG.weights,
    latencyPenalty: "L += min(0.2, avgLatencyMs / 10000)",
    providerFailurePenalty: "Q -= providerFailureRate * 0.2",
    groundingPenalty: "G -= (1 - groundingSuccessRate) * 0.2",
    stateUpdate: "arithmetic mean; decision uses previous state and observation updates next state",
    faultSchedule: { A_NORMAL: observationFor("A_NORMAL"), B_DEGRADED: observationFor("B_DEGRADED"), C_RECOVERY: observationFor("C_RECOVERY") },
    tokenFields: "omitted; token estimates do not affect current V2 decision scores",
  };
  const result = {
    experimentType: "controlled workload drift experiment",
    factualAnswersExecuted: false,
    configuration: config,
    routeProfileEligibility: Object.fromEntries([...profiles.entries()].map(([id, profile]) => [id, { intent: byId.get(id).intent, eligibleRoutes: baseline.get(id).eligibleRoutes, baselineRoute: baseline.get(id).route, lookup: profile.lookup, evidenceAvailable: profile.evidenceAvailable, requiresPlanning: profile.requiresPlanning }])),
    profileDistribution: profileDistribution(sequence.map((step) => ({ ...step, intent: byId.get(step.queryId).intent }))),
    staticRouteAudit: { source: STATIC_FILE, conflicts: staticAudit.conflicts, routes: Object.fromEntries(staticAudit.routes) },
    rows,
    phaseDistribution,
    timelines: firstSwitchByProfile,
    summary: {
      sequenceLength: rows.length,
      phaseCounts: Object.fromEntries(phases.map((phase) => [phase, rows.filter((row) => row.phase === phase).length])),
      staticRouteChangesForProfile: 0,
      staticStateDrivenChanges: 0,
      adaptiveStateDrivenDivergenceCount: stateSwitches.length,
      stateDrivenDivergenceProfiles: [...new Set(stateSwitches.map((row) => row.queryId))],
      adaptiveVsStaticDivergenceCount: staticDivergences.length,
      adaptiveVsStaticDivergenceRate: staticDivergences.length / rows.length,
      firstStateDrivenSwitch: stateSwitches[0] || null,
      detectionDelayByProfile: detection,
      recoveryDelayByProfile: recovery,
      finalRoutingState: stateView(state),
      noLookAhead: true,
    },
    interpretation: {
      stateDrivenSwitches: stateSwitches.length ? "observed" : "NO_STATE_DRIVEN_SWITCH",
      staticBehavior: "Static route for a given profile does not change with operational state.",
      caveat: "This is controlled synthetic telemetry, not production load and not a claim of avoided real provider failures.",
    },
  };
  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  fs.writeFileSync(OUT_JSON, `${JSON.stringify(result, null, 2)}\n`);
  const headers = ["sequenceIndex", "phase", "phaseIndex", "queryId", "intent", "eligibleRoutes", "staticRoute", "baselineRoute", "adaptiveRoute", "adaptiveUtility_RULE", "adaptiveUtility_HYBRID", "adaptiveUtility_LLM_ASSISTED", "routingStateObservationCount", "avgLatencyMs", "providerFailureRate", "groundingSuccessRate", "routeChangedFromPrevious", "divergedFromStatic", "stateDrivenSwitch", "routeReason"];
  fs.writeFileSync(OUT_CSV, `${headers.join(",")}\n${rows.map((row) => headers.map((key) => csvEscape(Array.isArray(row[key]) ? row[key].join("|") : row[key])).join(",")).join("\n")}\n`);
  const profileHeaders = ["phase", "mode", "RULE", "HYBRID", "LLM_ASSISTED"];
  const profileRows = phases.flatMap((phase) => [
    { phase, mode: "STATIC_HYBRID", ...phaseDistribution[phase].STATIC_HYBRID },
    { phase, mode: "ADAPTIVE_ROUTER_V2", ...phaseDistribution[phase].ADAPTIVE_ROUTER_V2 },
  ]);
  fs.writeFileSync(OUT_PROFILE_CSV, `${profileHeaders.join(",")}\n${profileRows.map((row) => profileHeaders.map((key) => csvEscape(row[key])).join(",")).join("\n")}\n`);
  console.log(JSON.stringify({ files: { json: OUT_JSON, csv: OUT_CSV, profileCsv: OUT_PROFILE_CSV }, summary: result.summary, phaseDistribution, timelines: result.timelines }, null, 2));
  return result;
}

if (require.main === module) run();

module.exports = { SEED, PHASE_SIZE, PROFILE_IDS, profileFor, readStaticRoutes, buildSequence, observationFor, stateView, firstStateSwitch, run };
