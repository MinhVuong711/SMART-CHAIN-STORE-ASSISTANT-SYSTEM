/* Offline evaluation/reporting layer. It never mutates benchmark JSONL. */
const fs = require("fs");
const path = require("path");
const { dataset, summarizeBenchmarkRecords, reevaluateRecord, isBenchmarkAnswerValid } = require("../run-experiment");

const TOTAL = dataset.length;
const ROOT = path.resolve(__dirname, "..");
const RESULT_DIR = path.join(ROOT, "results");
const CONFIG = { provider: "gemini", model: "gemini-3.6-flash" };
const INPUTS = {
  RULE_ONLY: path.join(RESULT_DIR, "rule-only-full.jsonl"),
  STATIC_HYBRID: path.join(RESULT_DIR, "static-hybrid-full.jsonl"),
  ADAPTIVE_RULE_LLM: path.join(RESULT_DIR, "adaptive-full-v4.jsonl"),
};

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse);
}

function pct(value, denominator) { return denominator ? value / denominator : null; }

function percentile(values, p) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)];
}

function classifyNull(record, evaluation, rowById) {
  const reason = String(evaluation?.evaluationReason || record?.evaluationReason || "").toLowerCase();
  const intent = rowById.get(record.queryId)?.intent;
  if (intent === "cause_analysis") return "cause_analysis";
  if (intent === "planning") return "planning/qualitative";
  if (reason.includes("non_deterministic") || reason.includes("non-deterministic")) return "NON_DETERMINISTIC";
  if (reason.includes("claim unavailable") || reason.includes("missing claim") || reason.includes("claims unavailable")) return "missing claim";
  if (reason.includes("unverifiable") || reason.includes("metric unavailable") || reason.includes("identifiers unavailable")) return "unverifiable metric";
  if (reason.includes("unsupported")) return "unsupported claim";
  if (reason.includes("planning") || reason.includes("qualitative")) return "planning/qualitative";
  return "UNKNOWN";
}

function latestEvaluated(file) {
  const raw = readJsonl(file);
  const summary = summarizeBenchmarkRecords(raw, CONFIG);
  const evaluated = new Map(summary.evaluated.map((item) => [item.record.queryId, item]));
  return { raw, valid: summary.valid, evaluated: [...evaluated.values()] };
}

function modeSummary(mode, file, rowById) {
  const data = latestEvaluated(file);
  const counts = { true: 0, false: 0, null: 0 };
  const nullReasons = new Map();
  const intent = new Map();
  const reanchorRaw = { PASS: 0, REPAIR: 0, FAIL: 0, null: 0 };
  const reanchorEvaluated = { PASS: 0, REPAIR: 0, FAIL: 0, null: 0 };
  const factualFails = [];
  for (const { record, evaluation } of data.evaluated) {
    const value = evaluation.answerCorrect == null ? "null" : String(Boolean(evaluation.answerCorrect));
    counts[value] += 1;
    const row = rowById.get(record.queryId);
    const bucket = intent.get(row?.intent || "UNKNOWN") || { intent: row?.intent || "UNKNOWN", total: 0, true: 0, false: 0, null: 0, evaluable: 0 };
    bucket.total += 1; bucket[value] += 1; bucket.evaluable += value === "null" ? 0 : 1; intent.set(bucket.intent, bucket);
    if (value === "null") {
      const reason = classifyNull(record, evaluation, rowById);
      const item = nullReasons.get(reason) || { mode, reason, count: 0, queryIds: [] };
      item.count += 1; item.queryIds.push(record.queryId); nullReasons.set(reason, item);
    }
    if (value === "false") factualFails.push({ queryId: record.queryId, intent: row?.intent || null, route: record.selectedRoute || null, reanchorStatus: evaluation.reanchorStatus || record.reanchorStatus || null, evaluationReason: evaluation.evaluationReason || record.evaluationReason || null, type: record.groundTruth?.type || null });
    const rawStatus = record.reanchorStatus || "null"; reanchorRaw[rawStatus] = (reanchorRaw[rawStatus] || 0) + 1;
    const evaluatedStatus = evaluation.reanchorStatus || "null"; reanchorEvaluated[evaluatedStatus] = (reanchorEvaluated[evaluatedStatus] || 0) + 1;
  }
  const latencies = data.valid.map((record) => Number(record.latencyMs)).filter(Number.isFinite);
  const inputTokens = data.valid.reduce((sum, record) => sum + (Number(record.inputTokens) || 0), 0);
  const outputTokens = data.valid.reduce((sum, record) => sum + (Number(record.outputTokens) || 0), 0);
  const llmCalls = data.valid.filter((record) => record.llmUsed === true).length;
  const selectedRoutes = data.valid.reduce((out, record) => { const route = record.selectedRoute || "UNKNOWN"; out[route] = (out[route] || 0) + 1; return out; }, {});
  return {
    mode, total: TOTAL, valid: data.valid.length, correct: counts.true, incorrect: counts.false, null: counts.null,
    evaluable: counts.true + counts.false, correctOverTotal: pct(counts.true, TOTAL), evaluableCoverage: pct(counts.true + counts.false, TOTAL), accuracyOnEvaluable: pct(counts.true, counts.true + counts.false),
    llmCalls, llmCallRate: pct(llmCalls, TOTAL), selectedRoutes, latency: { avg: latencies.length ? latencies.reduce((a, b) => a + b, 0) / latencies.length : null, p50: percentile(latencies, 0.5), p95: percentile(latencies, 0.95) },
    inputTokensTotal: inputTokens, inputTokensAvg: llmCalls ? inputTokens / llmCalls : 0, outputTokensTotal: outputTokens, outputTokensAvg: llmCalls ? outputTokens / llmCalls : 0,
    nullReasons: [...nullReasons.values()], intent: [...intent.values()].sort((a, b) => a.intent.localeCompare(b.intent)), factualFails, reanchoring: { raw: reanchorRaw, reevaluated: reanchorEvaluated }, rawRecords: data.raw.length,
  };
}

function buildCommonSet(summaries, rowById) {
  const sets = summaries.map((summary) => new Set(summary._evaluated.filter((item) => item.evaluation.answerCorrect != null).map((item) => item.record.queryId)));
  const ids = [...sets[0]].filter((id) => sets.every((set) => set.has(id))).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  return { count: ids.length, queryIds: ids, comparison: summaries.map((summary) => { const byId = new Map(summary._evaluated.map((item) => [item.record.queryId, item])); const correct = ids.filter((id) => byId.get(id)?.evaluation.answerCorrect === true).length; return { mode: summary.mode, commonSetSize: ids.length, correct, incorrect: ids.length - correct, accuracy: pct(correct, ids.length) }; }) };
}

function analyze() {
  const rowById = new Map(dataset.map((row) => [row.id, row]));
  const details = Object.entries(INPUTS).map(([mode, file]) => ({ mode, file, data: latestEvaluated(file) }));
  const summaries = details.map(({ mode, data }) => { const summary = modeSummary(mode, INPUTS[mode], rowById); summary._evaluated = data.evaluated; return summary; });
  const common = buildCommonSet(summaries, rowById);
  const discrepancies = summaries.map((summary) => ({ mode: summary.mode, expected: { total: TOTAL }, actual: { valid: summary.valid, correct: summary.correct, incorrect: summary.incorrect, null: summary.null, evaluable: summary.evaluable } })).filter((item) => item.actual.correct + item.actual.incorrect + item.actual.null !== TOTAL);
  const routeMatch = summaries.map((summary) => {
    const data = details.find((item) => item.mode === summary.mode).data.valid;
    return { mode: summary.mode, expectedRouteMatch: data.filter((record) => record.expectedRoute && record.selectedRoute === record.expectedRoute).length, selectedRouteDistribution: summary.selectedRoutes };
  });
  const result = { generatedAt: new Date().toISOString(), totalQuestions: TOTAL, metrics: summaries.map(({ _evaluated, ...summary }) => summary), nullAnalysis: summaries.flatMap((summary) => summary.nullReasons), intentAnalysis: summaries.flatMap((summary) => summary.intent.map((item) => ({ mode: summary.mode, ...item }))), commonEvaluableSet: common, routeMatch, discrepancies, reanchoring: Object.fromEntries(summaries.map((summary) => [summary.mode, summary.reanchoring])), factualFails: Object.fromEntries(summaries.map((summary) => [summary.mode, summary.factualFails])), thesisParagraph: "Độ chính xác được báo cáo cùng tỷ lệ bao phủ đánh giá vì không phải mọi câu hỏi đều quy về một nhãn đúng/sai tự động. Vì vậy, nghiên cứu trình bày đồng thời số câu đúng trên tổng 36 câu, số câu đánh giá được và độ chính xác trên tập đánh giá được; so sánh trực tiếp sử dụng thêm tập câu hỏi cùng đánh giá được ở tất cả cấu hình để giảm sai lệch do mẫu số khác nhau." };
  return result;
}

function csvEscape(value) { const text = value == null ? "" : String(value); return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text; }
function writeOutputs(result) {
  fs.mkdirSync(RESULT_DIR, { recursive: true });
  const jsonPath = path.join(RESULT_DIR, "evaluation-coverage-summary.json");
  const csvPath = path.join(RESULT_DIR, "evaluation-coverage-summary.csv");
  fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2));
  const headers = ["Mode", "Total", "Correct", "Incorrect", "Null", "Evaluable", "Correct/Total", "Evaluable Coverage", "Accuracy on Evaluable", "Avg Latency", "P50", "P95", "LLM Calls", "LLM Call Rate"];
  const rows = [headers.join(",")];
  for (const item of result.metrics) rows.push([item.mode, item.total, item.correct, item.incorrect, item.null, item.evaluable, item.correctOverTotal, item.evaluableCoverage, item.accuracyOnEvaluable, item.latency.avg, item.latency.p50, item.latency.p95, item.llmCalls, item.llmCallRate].map(csvEscape).join(","));
  fs.writeFileSync(csvPath, `${rows.join("\n")}\n`);
  return { jsonPath, csvPath };
}

if (require.main === module) { const result = analyze(); const files = writeOutputs(result); console.log(JSON.stringify({ files, metrics: result.metrics.map(({ mode, total, correct, incorrect, null: nullCount, evaluable, correctOverTotal, evaluableCoverage, accuracyOnEvaluable }) => ({ mode, total, correct, incorrect, null: nullCount, evaluable, correctOverTotal, evaluableCoverage, accuracyOnEvaluable })), commonEvaluableSet: result.commonEvaluableSet }, null, 2)); }
module.exports = { TOTAL, readJsonl, percentile, classifyNull, latestEvaluated, modeSummary, buildCommonSet, analyze, writeOutputs };
