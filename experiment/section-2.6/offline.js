#!/usr/bin/env node
// Offline experiments for section 2.6: runs the production modules, no database and no LLM.
// usage: node offline.js <output.json>
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const service = (name) => require(path.join(ROOT, "ai-service", "services", name));
const sisd = service("sisd.service");
const router = service("pareto-router.service");
const reanchoring = service("semantic-reanchoring.service");
const canary = require(path.join(ROOT, "experiment", "scripts", "privacy-canary-analysis.js"));
const readJson = (...parts) => JSON.parse(fs.readFileSync(path.join(ROOT, "experiment", ...parts), "utf8"));

const retail = [].concat(readJson("retailqa", "retailqa.json").queries || readJson("retailqa", "retailqa.json"));
const labelled = readJson("sisd", "sisd-labeled-dataset.json").records;
const admin = { role: "admin", access: { role: "admin", allowAI: true, allowCrossStore: true } };
const canonical = (intent) => (intent === "revenue_daily" ? "revenue" : intent);
const profileOf = (question) => sisd.analyze({ question, user: admin, storeId: 1 }).profile;
const countBy = (rows, key) => rows.reduce((acc, row) => { acc[row[key]] = (acc[row[key]] || 0) + 1; return acc; }, {});

// --- datasets ---------------------------------------------------------------
const mall = fs.readFileSync(path.join(ROOT, "experiment", "datasets", "Mall_Customers.csv"), "utf8").trim().split(/\r?\n/);
const datasets = {
  retailqa: { size: retail.length, intent: countBy(retail, "intent"), sensitivity: countBy(retail, "sensitivity"), complexity: countBy(retail, "complexity"), expectedRoute: countBy(retail, "expectedRoute") },
  sisd: { size: labelled.length, intent: countBy(labelled, "intent"), sensitivity: countBy(labelled, "sensitivity"), variantType: countBy(labelled, "variantType"), families: new Set(labelled.map((r) => r.templateFamily)).size },
  mall: { rows: mall.length - 1, columns: mall[0].split(",") },
};

// --- SISD predictions (current rules) ----------------------------------------
const predict = (rows, textKey) => rows.map((row) => {
  const profile = profileOf(row[textKey]);
  return { id: row.id, family: row.templateFamily || null, intent: row.intent, predictedIntent: canonical(profile.intent), sensitivity: row.sensitivity, predictedSensitivity: typeof profile.sensitivity === "string" ? profile.sensitivity : "S0" };
});
const sisdPredictions = { retailqa: predict(retail, "query"), labelled: predict(labelled, "text") };

// --- routing -------------------------------------------------------------------
const profiles = retail.map((row) => profileOf(row.query));
const stateAfter = (observations) => {
  const state = router.createRoutingState();
  for (const [times, observation] of observations) for (let i = 0; i < times; i += 1) router.updateRoutingState(state, "LLM_ASSISTED", observation);
  return state;
};
const healthy = { latencyMs: 800, providerError: false, groundingSuccess: true };
const slow = { latencyMs: 9000, providerError: false, groundingSuccess: true };
const failing = { latencyMs: 9000, providerError: true, groundingSuccess: false };
const scenarios = { normal: [], llm_slow: [[20, slow]], llm_failing: [[20, failing]], recovered: [[20, failing], [40, healthy]] };
const planned = (profile, state) => router.plan({ queryProfile: profile, routingState: state }).route;
const threshold = (profile) => ({ LOW: "RULE", MEDIUM: "HYBRID", HIGH: "LLM_ASSISTED" }[profile.complexity] || "HYBRID");
const configs = {
  rule_only: () => "RULE",
  llm_only: () => "LLM_ASSISTED",
  fixed_hybrid: () => "HYBRID",
  threshold: (profile) => threshold(profile),
  pareto_static: (profile) => planned(profile, router.createRoutingState()),
  pareto_adaptive: (profile, state) => planned(profile, state),
};
const routing = {};
for (const [scenario, observations] of Object.entries(scenarios)) {
  const state = stateAfter(observations);
  routing[scenario] = {};
  for (const [name, choose] of Object.entries(configs)) {
    const routes = profiles.map((profile) => choose(profile, state));
    routing[scenario][name] = {
      agreement: routes.filter((route, i) => route === retail[i].expectedRoute).length,
      llmRoutes: routes.filter((route) => route === "LLM_ASSISTED").length,
      distribution: countBy(routes.map((route) => ({ route })), "route"),
    };
  }
}

// --- privacy -------------------------------------------------------------------
const privacy = canary.analyze().variants.map((v) => ({ variant: v.variant, canaries: v.leakage.rawCanaryCount, leaked: v.leakage.leakageCount, retained: v.requiredFieldRetention.rate, rawRecords: v.rawRecords, safeRecords: v.safeRecords, rawBytes: v.rawBytes, safeBytes: v.safeBytes }));

// --- fault injection into drafts (re-anchoring) ----------------------------------
let seed = 42;
const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const between = (low, high) => Math.floor(low + random() * (high - low + 1));
const sign = () => (random() < 0.5 ? -1 : 1);
const money = (value) => value.toLocaleString("vi-VN");
const hybrid = (intent) => ({ route: "HYBRID", queryProfile: { intent } });

function numericCase(change) {
  const revenue = between(5, 900) * 100000;
  const evidence = { metrics: { total_revenue: revenue }, records: [] };
  const claimed = change.claim ? change.claim(revenue) : revenue;
  const written = change.prose ? change.prose(revenue) : claimed;
  const claims = [{ type: "numeric", metric: change.metric || "total_revenue", value: claimed }];
  return { evidence, routePlan: hybrid("revenue"), draft: { answer: `Doanh thu trong kỳ đạt ${money(written)} đồng.`, claims: change.noClaims ? [] : claims } };
}
function trendCase(flip) {
  const start = between(100, 500), step = between(5, 40) * sign();
  const records = [0, 1, 2, 3].map((i) => ({ total_revenue: start + step * i + (step < 0 ? 200 : 0) }));
  const truth = step > 0 ? "increase" : "decrease";
  const direction = flip ? (truth === "increase" ? "decrease" : "increase") : truth;
  return { evidence: { metrics: {}, records }, routePlan: hybrid("trend"), draft: { answer: `Doanh thu đang ${direction === "increase" ? "tăng" : "giảm"} dần.`, claims: [{ type: "trend", metric: "total_revenue", direction }] } };
}
function rankingCase(damage) {
  const base = between(50, 500);
  let quantity = base;
  const records = ["Sữa tươi", "Bánh mì", "Nước suối", "Mì gói", "Dầu ăn"].map((name) => ({ name, total_quantity: (quantity -= between(3, 9)) }));
  const items = damage(records.map((r) => r.name));
  return { evidence: { metrics: {}, records }, routePlan: hybrid("top_products"), draft: { answer: `Bán chạy nhất là ${items.join(", ")}.`, claims: [{ type: "ranking", metric: "total_quantity", label: "name", items }] } };
}
const offBy = (low, high) => (v) => Math.round(v * (1 + sign() * (low + random() * (high - low))));
const swap = (list, a, b) => { const copy = list.slice(); [copy[a], copy[b]] = [copy[b], copy[a]]; return copy; };
const faults = [
  { id: "correct_number", faulty: false, build: () => numericCase({}) },
  { id: "correct_trend", faulty: false, build: () => trendCase(false) },
  { id: "correct_ranking", faulty: false, build: () => rankingCase((x) => x) },
  { id: "number_off_10_90pct", faulty: true, build: () => numericCase({ claim: offBy(0.1, 0.9) }) },
  { id: "number_off_under_5pct", faulty: true, build: () => numericCase({ claim: offBy(0.005, 0.045) }) },
  { id: "unknown_metric", faulty: true, build: () => numericCase({ metric: "profit" }) },
  { id: "no_claims", faulty: true, build: () => numericCase({ noClaims: true }) },
  { id: "trend_reversed", faulty: true, build: () => trendCase(true) },
  { id: "ranking_two_swapped", faulty: true, build: () => rankingCase((x) => swap(x, 0, between(1, 4))) },
  { id: "ranking_wrong_item", faulty: true, build: () => rankingCase((x) => ["Nước ngọt", ...x.slice(1)]) },
  { id: "wrong_number_in_text_only", faulty: true, build: () => numericCase({ prose: offBy(0.1, 0.9) }) },
];
const SAMPLES = 200;
const injection = faults.map((fault) => {
  const outcome = { PASS: 0, REPAIR: 0, FAIL: 0 };
  for (let i = 0; i < SAMPLES; i += 1) {
    const item = fault.build();
    outcome[reanchoring.verifyDraft({ draftResponse: item.draft, evidenceBundle: item.evidence, routePlan: item.routePlan }).status] += 1;
  }
  return { id: fault.id, faulty: fault.faulty, samples: SAMPLES, ...outcome };
});

fs.writeFileSync(process.argv[2], JSON.stringify({ datasets, sisdPredictions, routing, privacy, injection }, null, 2));
console.log("offline experiments done");
