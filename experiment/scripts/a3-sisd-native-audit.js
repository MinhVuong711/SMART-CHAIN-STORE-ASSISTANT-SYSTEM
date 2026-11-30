const fs = require("fs");
const path = require("path");
const dataset = require("../retailqa/retailqa.json");
const intentService = require("../../ai-service/services/intent.service");
const sensitivityService = require("../../ai-service/services/sensitivity.service");
const router = require("../../ai-service/services/router.service");
const runner = require("../run-experiment");

const OUT = path.join(__dirname, "..", "results");
const write = (name, value) => fs.writeFileSync(path.join(OUT, name), value, "utf8");
const csvCell = (value) => {
  const text = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const csv = (headers, rows) => [headers.join(","), ...rows.map((row) => headers.map((h) => csvCell(row[h])).join(","))].join("\n") + "\n";

function labeledProfile(row) {
  return router.buildQueryProfile(row.intent, {
    sensitivity: row.sensitivity,
    complexity: row.complexity,
    relatedDomains: row.relatedDomains,
    confidence: row.confidence,
    objectives: [row.intent],
    requiresPlanning: row.sensitivity !== "S3" && (["cause_analysis", "planning"].includes(row.intent) || row.complexity === "HIGH"),
  });
}

function nativeProfile(row) {
  const detectedIntent = intentService.detect(row.query);
  const detectedSensitivity = sensitivityService.detect(row.query);
  // Production currently does not infer calibrated complexity/confidence.
  return {
    detectedIntent,
    detectedSensitivity,
    profile: router.buildQueryProfile(detectedIntent, {
      sensitivity: detectedSensitivity,
      complexity: undefined,
      confidence: null,
      objectives: undefined,
      requiresPlanning: undefined,
      lookup: undefined,
      evidenceAvailable: undefined,
    }),
  };
}

function lineageMarkdown() {
  return `# A3 RetailQA input lineage\n\n` +
    `The legacy benchmark fixture contains semantic labels. The production path used for SISD_NATIVE receives only the raw question (plus normal authorized context); expectedRoute is evaluation metadata and is never passed to the native Router decision.\n\n` +
    `| Field | Source benchmark cũ | Production SISD tự sinh? | Có bị label leakage không? |\n|---|---|---|---|\n` +
    `| intent | RetailQA.intent | Yes, keyword detector | YES in legacy runner; NO in SISD_NATIVE |\n` +
    `| sensitivity | RetailQA.sensitivity | Only explicit PII S3 rule added in production | YES in legacy runner; NO in SISD_NATIVE |\n` +
    `| complexity | RetailQA.complexity | No calibrated detector; null/pass-through | YES in legacy runner; NO in SISD_NATIVE |\n` +
    `| confidence | Not present in RetailQA rows | No calibrated probability; null | No fabricated value |\n` +
    `| lookup | Not a RetailQA label | Derived by QueryProfile builder from detected intent/context | No expectedRoute input |\n` +
    `| evidenceAvailable | Not a RetailQA label | QueryProfile default: intent != general | No expectedRoute input |\n` +
    `| requiresPlanning | Not a RetailQA label | Existing production default/intent context | Legacy runner derives it from labeled complexity; native path does not |\n` +
    `| expectedRoute | RetailQA.expectedRoute | No; evaluation/reference only | NO for native Router selection |\n\n` +
    `## Legacy integration finding\n\n` +
    `experiment/run-experiment.js currently calls intentService.detect(row.query) but then passes RetailQA sensitivity, complexity, objectives and a requiresPlanning expression derived from labels into QueryProfile. Therefore the historical benchmark is PRELABELED_PROFILE_USED = YES. The SISD_NATIVE audit below removes those labeled fields from Router input.\n`;
}

async function runNativeEndToEnd(rows) {
  const output = [];
  for (const item of rows) {
    const { row, native } = item;
    const nativeRow = { ...row, intent: native.detectedIntent, sensitivity: undefined, complexity: undefined, confidence: undefined };
    try {
      const result = await runner.runMode(nativeRow, "SISD_NATIVE", {
        routingProfile: native.profile,
        resolve: runner.resolveGroundTruth,
        llm: runner.liveLlmAdapter,
        storeId: process.env.EXPERIMENT_STORE_ID || 1,
        providerConfig: { provider: process.env.LLM_PROVIDER || "local", model: process.env.LOCAL_LLM_MODEL || null },
      });
      output.push({
        query_id: row.id, question: row.query, labeled_intent: row.intent,
        detected_intent: native.detectedIntent, detected_sensitivity: native.detectedSensitivity,
        detected_complexity: native.profile.complexity ?? null, confidence: native.profile.confidence ?? null,
        selected_route: result.selectedRoute, llm_called: Boolean(result.llmUsed), answer: result.answer,
        ground_truth: result.groundTruth, answer_correct: result.answerCorrect,
        reanchor_status: result.reanchorStatus, latency_ms: result.latencyMs, error: result.error || result.providerError || null,
        groundTruthResolved: result.groundTruthResolved, benchmarkAnswerValid: result.benchmarkAnswerValid,
      });
    } catch (error) {
      output.push({ query_id: row.id, question: row.query, labeled_intent: row.intent, detected_intent: native.detectedIntent, detected_sensitivity: native.detectedSensitivity, detected_complexity: native.profile.complexity ?? null, confidence: native.profile.confidence ?? null, selected_route: native.nativeRoute, llm_called: false, answer: null, ground_truth: null, answer_correct: null, reanchor_status: null, latency_ms: null, error: error.message, groundTruthResolved: false, benchmarkAnswerValid: false });
    }
  }
  return output;
}

function summarizeNativeEndToEnd(records) {
  const valid = records.filter((record) => record.groundTruthResolved && record.benchmarkAnswerValid);
  const counts = { true: 0, false: 0, null: 0 };
  for (const record of valid) counts[String(record.answer_correct)] = (counts[String(record.answer_correct)] || 0) + 1;
  const latencies = valid.map((record) => record.latency_ms).filter(Number.isFinite).sort((a, b) => a - b);
  const percentile = (p) => latencies.length ? latencies[Math.min(latencies.length - 1, Math.ceil(latencies.length * p) - 1)] : null;
  const routes = Object.fromEntries(["RULE", "HYBRID", "LLM_ASSISTED"].map((route) => [route, records.filter((record) => record.selected_route === route).length]));
  const evaluable = counts.true + counts.false;
  return { status: records.length === 36 ? (valid.length === 36 ? "COMPLETE" : "COMPLETE_WITH_PROVIDER_ERRORS") : "PARTIAL_OR_BLOCKED", total: records.length, valid: valid.length, correct: counts.true, incorrect: counts.false, null: counts.null + (records.length - valid.length), coverage: evaluable / records.length, validRunRate: valid.length / records.length, evaluable: evaluable, evaluableAccuracy: evaluable ? counts.true / evaluable : null, overallSuccess: counts.true / records.length, routes, llmCalls: records.filter((record) => record.llm_called).length, pass: valid.filter((record) => record.reanchor_status === "PASS").length, repair: valid.filter((record) => record.reanchor_status === "REPAIR").length, fail: valid.filter((record) => record.reanchor_status === "FAIL").length, notApplicable: valid.filter((record) => !record.reanchor_status).length, providerErrors: records.filter((record) => record.error && record.error.providerErrorCode).length, latencyMeanMs: latencies.length ? latencies.reduce((a, b) => a + b, 0) / latencies.length : null, p50Ms: percentile(0.5), p95Ms: percentile(0.95), maxMs: latencies.length ? latencies[latencies.length - 1] : null };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const rows = dataset.map((row) => {
    const native = nativeProfile(row);
    const labeled = router.route(labeledProfile(row));
    const selected = router.route(native.profile);
    return {
      row,
      native,
      labeledRoute: labeled.route,
      nativeRoute: selected.route,
      nativeReason: selected.reason,
      profile: native.profile,
      labeledDecision: labeled,
      nativeDecision: selected,
    };
  });

  write("a3-retailqa-input-lineage.md", lineageMarkdown());

  const profileHeaders = ["query_id", "question", "labeled_intent", "detected_intent", "labeled_sensitivity", "detected_sensitivity", "labeled_complexity", "detected_complexity", "confidence", "lookup", "evidenceAvailable", "requiresPlanning", "expectedRoute", "selectedRoute", "intent_match", "sensitivity_match", "complexity_match", "route_policy_match"];
  write("a3-sisd-native-profiles.csv", csv(profileHeaders, rows.map(({ row, native, nativeRoute, profile }) => ({
    query_id: row.id, question: row.query, labeled_intent: row.intent, detected_intent: native.detectedIntent,
    labeled_sensitivity: row.sensitivity, detected_sensitivity: native.detectedSensitivity,
    labeled_complexity: row.complexity, detected_complexity: profile.complexity ?? null,
    confidence: profile.confidence ?? null, lookup: profile.lookup, evidenceAvailable: profile.evidenceAvailable,
    requiresPlanning: profile.requiresPlanning, expectedRoute: row.expectedRoute, selectedRoute: nativeRoute,
    intent_match: native.detectedIntent === row.intent, sensitivity_match: native.detectedSensitivity === row.sensitivity,
    complexity_match: profile.complexity === row.complexity, route_policy_match: nativeRoute === row.expectedRoute,
  }))));

  const labels = [...new Set(dataset.map((row) => row.intent))].sort();
  const confusionRows = [];
  const confusion = new Map();
  for (const item of rows) {
    const key = `${item.row.intent}|${item.native.detectedIntent}`;
    confusion.set(key, (confusion.get(key) || 0) + 1);
  }
  for (const label of labels) for (const detected of [...labels, "general", "revenue_daily"]) {
    const count = confusion.get(`${label}|${detected}`) || 0;
    if (count) confusionRows.push({ labeled_intent: label, detected_intent: detected, count });
  }
  write("a3-retailqa-intent-confusion.csv", csv(["labeled_intent", "detected_intent", "count"], confusionRows));

  const routeRows = rows.map(({ row, native, labeledRoute, nativeRoute, nativeReason }) => ({
    query_id: row.id, question: row.query, labeled_intent: row.intent, detected_intent: native.detectedIntent,
    prelabeled_route: labeledRoute, sisd_native_route: nativeRoute,
    intent_changed: native.detectedIntent !== row.intent,
    route_changed: labeledRoute !== nativeRoute,
    reason: nativeReason,
  }));
  write("a3-profile-route-differences.csv", csv(["query_id", "question", "labeled_intent", "detected_intent", "prelabeled_route", "sisd_native_route", "intent_changed", "route_changed", "reason"], routeRows));

  const sensitivityLabels = ["S0", "S1", "S2", "S3"];
  const sensitivityStats = {};
  for (const label of sensitivityLabels) {
    const tp = rows.filter((x) => x.row.sensitivity === label && x.native.detectedSensitivity === label).length;
    const fp = rows.filter((x) => x.row.sensitivity !== label && x.native.detectedSensitivity === label).length;
    const fn = rows.filter((x) => x.row.sensitivity === label && x.native.detectedSensitivity !== label).length;
    sensitivityStats[label] = { tp, fp, fn, precision: tp + fp ? tp / (tp + fp) : null, recall: tp + fn ? tp / (tp + fn) : null, f1: tp && (2 * tp + fp + fn) ? (2 * tp) / (2 * tp + fp + fn) : null };
  }
  const s3 = sensitivityStats.S3;
  const under = rows.filter((x) => x.native.detectedSensitivity == null && x.row.sensitivity !== "S0").length;
  const sensitivityEvaluation = {
    implementation: "deterministic explicit-PII rule; no ML",
    examples: ["name", "email/e-mail", "phone/telephone/mobile", "số điện thoại/so dien thoai"],
    labeledDistribution: Object.fromEntries(sensitivityLabels.map((label) => [label, rows.filter((x) => x.row.sensitivity === label).length])),
    detectedDistribution: Object.fromEntries([null, "S3"].map((label) => [label || "null", rows.filter((x) => x.native.detectedSensitivity === label).length])),
    byLabel: sensitivityStats,
    s3RecallBefore: 0,
    s3RecallAfter: s3.recall,
    s3Precision: s3.precision,
    s3F1: s3.f1,
    underClassificationRate: under / rows.length,
    underClassificationDefinition: "null prediction for a labeled non-S0 sensitivity",
  };
  write("a3-sensitivity-evaluation.json", JSON.stringify(sensitivityEvaluation, null, 2) + "\n");

  const routeDist = (key) => Object.fromEntries(["RULE", "HYBRID", "LLM_ASSISTED"].map((route) => [route, rows.filter((x) => x[key] === route).length]));
  const changed = rows.filter((x) => x.labeledRoute !== x.nativeRoute).map((x) => x.row.id);
  const intentCorrect = rows.filter((x) => x.native.detectedIntent === x.row.intent).length;

  const endToEndRecords = await runNativeEndToEnd(rows);
  write("a3-sisd-native-retail-results-final.jsonl", endToEndRecords.map((record) => JSON.stringify(record)).join("\n") + "\n");
  const endToEndSummary = summarizeNativeEndToEnd(endToEndRecords);
  const summary = {
    status: endToEndSummary.status,
    total: rows.length,
    intentCorrect,
    intentAccuracy: intentCorrect / rows.length,
    majorConfusionPairs: confusionRows.slice().sort((a, b) => b.count - a.count).slice(0, 12),
    sensitivity: sensitivityEvaluation,
    preLabeledExpectedRouteDistribution: Object.fromEntries(["RULE", "HYBRID", "LLM_ASSISTED"].map((route) => [route, rows.filter((x) => x.row.expectedRoute === route).length])),
    preLabeledRouterDistribution: routeDist("labeledRoute"),
    a2ControlledV1Distribution: { RULE: 9, HYBRID: 17, LLM_ASSISTED: 10 },
    sisdNativeDistribution: routeDist("nativeRoute"),
    routeChangedCount: changed.length,
    routeChangedIds: changed,
    routeChangedExplanation: "Differences reflect raw-question SISD profiles versus the legacy labeled-profile input; they are not route-error labels.",
    endToEnd: endToEndSummary,
  };
  write("a3-sisd-native-summary.json", JSON.stringify(summary, null, 2) + "\n");

  const thesis = `# A3 SISD-native RetailQA audit\n\n` +
    `## Scope\n\nThe legacy RetailQA runner used fixture labels for sensitivity and complexity when constructing QueryProfile. This audit runs the production keyword intent detector and the deterministic explicit-PII sensitivity rule from raw questions; expectedRoute is evaluation metadata only.\n\n` +
    `## Results\n\n- Intent correct: ${intentCorrect}/${rows.length} (${(intentCorrect / rows.length * 100).toFixed(2)}%).\n- Pre-labeled expected route distribution: RULE ${summary.preLabeledExpectedRouteDistribution.RULE}, HYBRID ${summary.preLabeledExpectedRouteDistribution.HYBRID}, LLM_ASSISTED ${summary.preLabeledExpectedRouteDistribution.LLM_ASSISTED}.\n- Router with labeled profile: RULE ${summary.preLabeledRouterDistribution.RULE}, HYBRID ${summary.preLabeledRouterDistribution.HYBRID}, LLM_ASSISTED ${summary.preLabeledRouterDistribution.LLM_ASSISTED}.\n- Prior A2 controlled V1 artifact: RULE 9, HYBRID 17, LLM_ASSISTED 10. It used an earlier profile variant without the S3 planning exclusion; this is not a new label or expectedRoute change.\n- Router with SISD-native profile: RULE ${summary.sisdNativeDistribution.RULE}, HYBRID ${summary.sisdNativeDistribution.HYBRID}, LLM_ASSISTED ${summary.sisdNativeDistribution.LLM_ASSISTED}.\n- Route changes: ${changed.length}/${rows.length}; IDs: ${changed.join(", ") || "none"}.\n\n` +
    `## Sensitivity\n\nThe new rule targets explicit name/email/phone requests. S3 recall before the rule was 0% in the prior ML benchmark; this RetailQA audit reports the measured post-rule precision/recall in a separate in-domain fixture. S0-S2 are not fabricated: the production detector returns null unless an explicit S3 signal is present.\n\n` +
    `## Complexity and confidence\n\nProduction does not currently provide a calibrated complexity classifier or intent probability. SISD_NATIVE therefore records complexity and confidence as null; no HIGH/MEDIUM/LOW or probability values are inferred from labels.\n\n` +
    `## End-to-end status\n\nThe SISD-native run uses only localhost Retail services and the local Ollama provider. Status: ${endToEndSummary.status}. Metrics are reported separately from the frozen pre-labeled benchmark.\n\n` +
    `## Limitation\n\nThe historical benchmark measures a pipeline with pre-labeled profile metadata. The native run measures behavior when QueryProfile is produced from raw questions. The old benchmark is not invalid, but it does not isolate SISD semantic classification error.\n`;
  write("a3-sisd-thesis.md", thesis);

  console.log(JSON.stringify({ status: summary.status, intentCorrect, intentAccuracy: summary.intentAccuracy, preLabeledExpected: summary.preLabeledExpectedRouteDistribution, preLabeledRouter: summary.preLabeledRouterDistribution, sisdNative: summary.sisdNativeDistribution, routeChanged: changed.length, s3: { precision: s3.precision, recall: s3.recall, f1: s3.f1 }, endToEnd: summary.endToEnd }));
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
