/* Offline groundedness analysis. It never calls an LLM or mutates benchmark JSONL. */
const fs = require("fs");
const path = require("path");
const {
  dataset,
  summarizeBenchmarkRecords,
} = require("../run-experiment");

const ROOT = path.resolve(__dirname, "..");
const RESULT_DIR = path.join(ROOT, "results");
const CONFIG = { provider: "gemini", model: "gemini-3.6-flash" };
const INPUTS = {
  STATIC_HYBRID: path.join(RESULT_DIR, "static-hybrid-full.jsonl"),
  ADAPTIVE_RULE_LLM: path.join(RESULT_DIR, "adaptive-full-v4.jsonl"),
};

const FAILURE_CATEGORIES = [
  "FACTUAL_NUMERIC_MISMATCH",
  "FACTUAL_TREND_MISMATCH",
  "FACTUAL_RANKING_MISMATCH",
  "MISSING_CLAIM",
  "UNVERIFIABLE_METRIC",
  "UNSUPPORTED_CLAIM",
  "NON_DETERMINISTIC",
  "QUALITATIVE_CAUSE_ANALYSIS",
  "QUALITATIVE_PLANNING",
  "CLAIM_CONTRACT_MISMATCH",
  "EVIDENCE_MISSING",
  "EVIDENCE_SHAPE_BUG",
  "UNKNOWN",
];

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map(JSON.parse);
}

function compactClaim(claim) {
  if (!claim || typeof claim !== "object") return null;
  return { type: claim.type || null, metric: claim.metric || null, value: claim.value ?? null };
}

function claimList(record) {
  return (Array.isArray(record.claims) ? record.claims : []).map(compactClaim).filter(Boolean);
}

function firstIssue(evaluation, record) {
  const issues = evaluation?.reanchorIssues || record?.reanchorIssues || [];
  return issues.length ? String(issues[0]) : "";
}

function factualCategory(type) {
  if (type === "trend") return "FACTUAL_TREND_MISMATCH";
  if (type === "ranking") return "FACTUAL_RANKING_MISMATCH";
  return "FACTUAL_NUMERIC_MISMATCH";
}

function classifyFailure(record, evaluation, row) {
  const answerCorrect = evaluation?.answerCorrect;
  const reason = String(evaluation?.evaluationReason || record?.evaluationReason || "").toLowerCase();
  const issue = firstIssue(evaluation, record).toLowerCase();
  const claims = claimList(record);
  const intent = row?.intent || record?.predictedIntent || null;

  if (answerCorrect === false) return factualCategory(record?.groundTruth?.type);
  if (intent === "cause_analysis") return "QUALITATIVE_CAUSE_ANALYSIS";
  if (intent === "planning") return "QUALITATIVE_PLANNING";
  if (!claims.length || reason.includes("claims unavailable") || reason.includes("claim unavailable")) return "MISSING_CLAIM";
  if (issue.includes("evidence missing")) return "EVIDENCE_MISSING";
  if (issue.includes("ranking claim conflicts") || issue.includes("numeric claim conflicts")) return "CLAIM_CONTRACT_MISMATCH";
  if (record?.groundTruth?.type === "evidence" && (intent === "top_products" || intent === "customers")) return "EVIDENCE_SHAPE_BUG";
  if (reason.includes("unsupported")) return "UNSUPPORTED_CLAIM";
  if (reason.includes("metric unavailable") || reason.includes("identifiers unavailable") || reason.includes("unverifiable")) return "UNVERIFIABLE_METRIC";
  if (reason.includes("non_deterministic") || reason.includes("non-deterministic")) return "NON_DETERMINISTIC";
  return "UNKNOWN";
}

function latestEvaluated(file) {
  const raw = readJsonl(file);
  const summary = summarizeBenchmarkRecords(raw, CONFIG);
  return { raw, valid: summary.valid, evaluated: summary.evaluated };
}

function failureTable(mode, data, rowById) {
  return data.evaluated
    .filter(({ record, evaluation }) => (evaluation.reanchorStatus || record.reanchorStatus) === "FAIL")
    .map(({ record, evaluation }) => {
      const row = rowById.get(record.queryId);
      return {
        mode,
        queryId: record.queryId,
        intent: row?.intent || record.predictedIntent || null,
        route: record.selectedRoute || null,
        reanchorStatus: evaluation.reanchorStatus || record.reanchorStatus || null,
        answerCorrect: evaluation.answerCorrect ?? null,
        failureCategory: classifyFailure(record, evaluation, row),
        evidenceAvailable: Boolean(record.groundTruthResolved),
        groundTruthType: record.groundTruth?.type || null,
        groundTruthMetric: record.groundTruth?.metric || null,
        evaluationReason: evaluation.evaluationReason || record.evaluationReason || null,
        issues: evaluation.reanchorIssues || record.reanchorIssues || [],
        claims: claimList(record),
      };
    });
}

function countBy(items, key) {
  return items.reduce((out, item) => {
    const value = item[key] || "UNKNOWN";
    out[value] = (out[value] || 0) + 1;
    return out;
  }, {});
}

function percent(numerator, denominator) { return denominator ? numerator / denominator : null; }

function modeGroundedness(mode, data, rowById) {
  const responses = data.evaluated.filter(({ record }) => record.llmUsed === true);
  const statuses = countBy(responses.map(({ record, evaluation }) => ({ status: evaluation.reanchorStatus || record.reanchorStatus || "null" })), "status");
  const failures = failureTable(mode, data, rowById);
  const factualFails = failures.filter((item) => item.failureCategory.startsWith("FACTUAL_"));
  const qualitativeFails = failures.filter((item) => ["QUALITATIVE_CAUSE_ANALYSIS", "QUALITATIVE_PLANNING", "NON_DETERMINISTIC"].includes(item.failureCategory));
  const unverifiableFails = failures.filter((item) => ["MISSING_CLAIM", "UNVERIFIABLE_METRIC", "UNSUPPORTED_CLAIM", "CLAIM_CONTRACT_MISMATCH", "EVIDENCE_MISSING", "EVIDENCE_SHAPE_BUG"].includes(item.failureCategory));
  const unknownFails = failures.filter((item) => item.failureCategory === "UNKNOWN");
  const evaluable = responses.filter(({ evaluation }) => evaluation.answerCorrect !== null && evaluation.answerCorrect !== undefined);
  const repairs = responses.filter(({ record, evaluation }) => (evaluation.reanchorStatus || record.reanchorStatus) === "REPAIR");
  const repairSuccess = repairs.filter(({ evaluation }) => evaluation.answerCorrect === true).length;
  return {
    mode,
    llmResponses: responses.length,
    pass: statuses.PASS || 0,
    repair: statuses.REPAIR || 0,
    fail: statuses.FAIL || 0,
    factualFail: factualFails.length,
    unverifiableFail: unverifiableFails.length,
    qualitativeOrNondeterministicFail: qualitativeFails.length,
    unknownFail: unknownFails.length,
    factualFailureRate: percent(factualFails.length, evaluable.length),
    verificationCoverage: percent(evaluable.length, responses.length),
    repairSuccessCount: repairSuccess,
    repairSuccessRate: percent(repairSuccess, repairs.length),
    factualFailIds: factualFails.map((item) => item.queryId),
    unverifiableFailIds: unverifiableFails.map((item) => item.queryId),
    qualitativeFailIds: qualitativeFails.map((item) => item.queryId),
    unknownFailIds: unknownFails.map((item) => item.queryId),
  };
}

function caseStudy(data, queryId) {
  const item = data.evaluated.find(({ record }) => record.queryId === queryId);
  if (!item) return null;
  const { record, evaluation } = item;
  return {
    queryId,
    beforeClaims: (record.claimsBeforeReanchor || record.claims || []).map(compactClaim).filter(Boolean),
    reanchorStatus: evaluation.reanchorStatus || record.reanchorStatus || null,
    issues: evaluation.reanchorIssues || record.reanchorIssues || [],
    afterAnswerCorrect: evaluation.answerCorrect ?? null,
    evaluationReason: evaluation.evaluationReason || record.evaluationReason || null,
  };
}

function analyze() {
  const rowById = new Map(dataset.map((row) => [row.id, row]));
  const modes = {};
  const failures = {};
  const dataByMode = {};
  for (const [mode, file] of Object.entries(INPUTS)) {
    const data = latestEvaluated(file);
    dataByMode[mode] = data;
    failures[mode] = failureTable(mode, data, rowById);
    modes[mode] = modeGroundedness(mode, data, rowById);
  }

  return {
    generatedAt: new Date().toISOString(),
    source: Object.fromEntries(Object.entries(INPUTS)),
    rawJsonlMutated: false,
    failureCategories: FAILURE_CATEGORIES,
    modes,
    failures,
    repairCases: {
      STATIC_HYBRID: ["Q026", "Q034"].map((id) => caseStudy(dataByMode.STATIC_HYBRID, id)).filter(Boolean),
      ADAPTIVE_RULE_LLM: ["Q026", "Q034"].map((id) => caseStudy(dataByMode.ADAPTIVE_RULE_LLM, id)).filter(Boolean),
    },
    q025: {
      queryId: "Q025",
      route: "LLM_ASSISTED",
      evidence: "customer_history evidence; minimized records plus supporting metrics",
      claim: { metric: "customer_records_truncated", value: 0 },
      evidenceCompatibleValue: true,
      whyIncorrect: "the claim says no truncation while evidence metadata indicates truncation",
      static: caseStudy(dataByMode.STATIC_HYBRID, "Q025"),
      adaptive: caseStudy(dataByMode.ADAPTIVE_RULE_LLM, "Q025"),
    },
    outputGuard: {
      currentProductionFlow: "ai.service.ask -> reanchoringService.reanchor -> FAIL => ruleService.answer(intent, data)",
      pass: "returns anchored answer",
      repair: "returns repaired anchored answer",
      fail: "returns deterministic Rule answer; it does not return the unsupported LLM answer to the production user",
      providerError: "returns PROVIDER_ERROR marker and logs redacted provider metadata",
      experimentRunner: "run-experiment keeps the LLM answer/status for audit records; this is not the production user path",
      requiredChange: false,
    },
  };
}

function csvEscape(value) {
  const text = value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function writeOutputs(result) {
  fs.mkdirSync(RESULT_DIR, { recursive: true });
  const jsonPath = path.join(RESULT_DIR, "groundedness-analysis.json");
  const csvPath = path.join(RESULT_DIR, "groundedness-analysis.csv");
  fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2));
  const headers = ["Mode", "Query", "Intent", "Route", "Reanchor", "AnswerCorrect", "FailureCategory", "EvidenceAvailable"];
  const rows = [headers.join(",")];
  for (const mode of Object.keys(result.failures)) {
    for (const item of result.failures[mode]) {
      rows.push([item.mode, item.queryId, item.intent, item.route, item.reanchorStatus, item.answerCorrect, item.failureCategory, item.evidenceAvailable].map(csvEscape).join(","));
    }
  }
  fs.writeFileSync(csvPath, `${rows.join("\n")}\n`);
  return { jsonPath, csvPath };
}

if (require.main === module) {
  const result = analyze();
  const files = writeOutputs(result);
  console.log(JSON.stringify({ files, modes: result.modes, outputGuard: result.outputGuard }, null, 2));
}

module.exports = { FAILURE_CATEGORIES, readJsonl, classifyFailure, latestEvaluated, failureTable, modeGroundedness, analyze, writeOutputs };
