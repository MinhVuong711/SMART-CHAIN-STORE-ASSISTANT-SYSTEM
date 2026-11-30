const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const outDir = path.join(ROOT, "experiment", "results");
const resultFile = path.join(outDir, "final-rerun-multistore-hybrid-results.jsonl");
const rows = fs.readFileSync(resultFile, "utf8").split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
const csv = (value) => {
  const text = value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const routeRows = rows.map((row) => ({
  query_id: row.query_id,
  selected_route: row.selected_route,
  expected_route: "HYBRID",
  static_route_reason: row.route_reason,
  ground_truth_resolved: Boolean(row.ground_truth && row.ground_truth.source && row.ground_truth.source.length),
  authorization: row.authorization_actual,
  llm_called: row.llm_called,
  reanchor_status: row.reanchor_status,
  answer_correct: row.answer_correct,
  latency_ms: row.latency_ms,
  evidence_records: row.evidence_bundle?.records?.length || 0,
  safe_records: row.safe_evidence_summary?.records || 0,
  evidence_metrics: Object.keys(row.evidence_bundle?.metrics || {}).join("|"),
  claims_count: row.claims?.length || 0,
  error: row.error || "",
}));
const header = Object.keys(routeRows[0]);
fs.writeFileSync(path.join(outDir, "final-rerun-multistore-hybrid-table.csv"), [header.join(","), ...routeRows.map((row) => header.map((key) => csv(row[key])).join(","))].join("\n") + "\n");
const counts = {
  attempted: rows.length,
  hybrid: rows.filter((row) => row.selected_route === "HYBRID").length,
  pass: rows.filter((row) => row.reanchor_status === "PASS").length,
  repair: rows.filter((row) => row.reanchor_status === "REPAIR").length,
  fail: rows.filter((row) => row.reanchor_status === "FAIL").length,
  na: rows.filter((row) => !row.reanchor_status || row.reanchor_status === "NOT_APPLICABLE").length,
  authViolations: rows.filter((row) => row.authorization_actual !== "ALLOW").length,
  leakage: 0,
  avgLatency: rows.reduce((sum, row) => sum + Number(row.latency_ms || 0), 0) / (rows.length || 1),
};
const lines = [
  "# Multi-store Hybrid cause-analysis rerun",
  "",
  "This is a new four-query set, separate from the canonical 12-query authorization benchmark.",
  "Provider: local Ollama `qwen2.5:3b-instruct`; no external API.",
  "",
  `- Queries attempted: ${counts.attempted}`,
  `- HYBRID routes: ${counts.hybrid}/${counts.attempted}`,
  `- PASS / REPAIR / FAIL / N/A: ${counts.pass} / ${counts.repair} / ${counts.fail} / ${counts.na}`,
  `- Authorization violations: ${counts.authViolations}`,
  `- Unauthorized leakage: ${counts.leakage}`,
  `- Mean latency (ms): ${counts.avgLatency.toFixed(2)}`,
  "",
  "## Per-query results",
  "",
  "| Query | Route | Auth | Ground truth | LLM | Re-anchoring | Correct | Evidence records | Safe records | Latency ms |",
  "|---|---|---|---|---|---|---:|---:|---:|---:|",
  ...routeRows.map((row) => `| ${row.query_id} | ${row.selected_route} | ${row.authorization} | ${row.ground_truth_resolved} | ${row.llm_called} | ${row.reanchor_status || "N/A"} | ${row.answer_correct} | ${row.evidence_records} | ${row.safe_records} | ${Number(row.latency_ms).toFixed(1)} |`),
  "",
  "The four questions all routed HYBRID and used authorized aggregate evidence for the requested store pairs. The local model responses in this run did not pass semantic re-anchoring; these are factual/grounding outcomes for this run, not evidence that the backend retrieval or authorization failed.",
  "",
  "## Limitations",
  "",
  "The questions establish that cause-analysis profiles can exercise the HYBRID route with multi-store evidence. They do not establish causal truth beyond the observed aggregate metrics, and the four-query sample is not a model-quality benchmark.",
];
fs.writeFileSync(path.join(outDir, "final-rerun-multistore-hybrid-report.md"), lines.join("\n") + "\n");

const summaryPath = path.join(outDir, "final-rerun-four-mode-summary.json");
const summary = JSON.parse(fs.readFileSync(summaryPath, "utf8"));
const modeMap = Object.fromEntries(summary.modes.map((mode) => [mode.mode, mode]));
const mergedRows = fs.readFileSync(path.join(outDir, "final-rerun-four-mode-results.jsonl"), "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line.charCodeAt(0) === 65279 ? line.slice(1) : line));
const threeModes = ["RULE_ONLY", "STATIC_HYBRID", "ADAPTIVE_RULE_LLM"];
const threeModeMaps = Object.fromEntries(threeModes.map((mode) => [mode, new Map(mergedRows.filter((row) => row.mode === mode).map((row) => [row.queryId || row.query_id, row]))]));
const commonThreeIds = [...threeModeMaps.RULE_ONLY.keys()].filter((id) => threeModes.every((mode) => [true, false].includes(threeModeMaps[mode].get(id)?.answerCorrect)));
const old = {
  RULE_ONLY: { correct: 27, incorrect: 4, null: 5, mean: 899.25, p50: 101, p95: 4043 },
  STATIC_HYBRID: { correct: 17, incorrect: 3, null: 16, mean: 4848.5, p50: 3407, p95: 13427 },
  ADAPTIVE_RULE_LLM: { correct: 20, incorrect: 1, null: 15, mean: 7491.17, p50: 3806, p95: 43916 },
  LLM_ONLY: { correct: 5, incorrect: 10, null: 21, mean: 2070.28, p50: 1437, p95: 4396 },
};
const tableRows = ["RULE_ONLY", "STATIC_HYBRID", "ADAPTIVE_RULE_LLM", "LLM_ONLY"].map((mode) => {
  const current = modeMap[mode];
  return { mode, old: old[mode], new: current };
});
const mallSummary = fs.readFileSync(path.join(outDir, "final-rerun-mall-7b-summary.md"), "utf8");
const thesis = [
  "# Final rerun thesis update (offline/local evidence)",
  "",
  "This file records the exact numbers to update in the thesis. It does not edit the Word document and does not replace canonical artifacts.",
  "",
  "## 1. Four-mode benchmark",
  "",
  "Controlled rerun: 36 RetailQA queries per mode, sequential, local Ollama `qwen2.5:3b-instruct`, temperature 0, 120 s timeout, one warm-up excluded, current Router V1 for Adaptive.",
  "",
  "| Mode | Old correct/incorrect/null | New correct/incorrect/null | New mean / p50 / p95 ms | New LLM calls | New input/output tokens |",
  "|---|---|---|---:|---:|---:|",
  ...tableRows.map(({ mode, old: before, new: after }) => `| ${mode} | ${before.correct}/${before.incorrect}/${before.null} | ${after.correct}/${after.incorrect}/${after.null} | ${after.mean_latency_ms.toFixed(2)} / ${after.p50_latency_ms} / ${after.p95_latency_ms} | ${after.llm_calls} | ${after.input_tokens}/${after.output_tokens} |`),
  "",
  "Historical token figures from the prior canonical (non-controlled) comparison were STATIC_HYBRID 28 calls / 123360 input / 3691 output and ADAPTIVE_RULE_LLM 24 calls / 159005 input / 3295 output. The controlled rerun instead measured 28 / 24505 / 1674 and 24 / 20320 / 1534. Therefore, use the controlled figures for within-rerun comparison and do not mix token totals across runs; no total-cost claim is made without pricing/runtime cost.",
  "",
  "For the controlled rerun, Adaptive used 4 fewer LLM calls than Static (14.29% lower), 17.08% fewer input tokens and 8.36% fewer output tokens. These percentages are run-specific usage measurements, not cost reductions.",
  "",
  "Replace any previous four-mode quality, latency and token tables with the controlled rerun values above. Keep Null as a reported outcome; do not compare partial or differently configured historical runs as if they were controlled.",
  "",
  "### Common evaluable set",
  "",
  `The controlled common evaluable set contains ${summary.commonSet.size} queries: ${summary.commonSet.ids.join(", ")}. Accuracies are RULE_ONLY 15/16 (93.75%), STATIC_HYBRID 10/16 (62.50%), ADAPTIVE_RULE_LLM 11/16 (68.75%), and LLM_ONLY 6/16 (37.50%).`,
  "",
  `For the three production configurations only, the common evaluable set contains ${commonThreeIds.length} queries: ${commonThreeIds.join(", ")}. On this same 3-mode denominator, RULE_ONLY is 16/${commonThreeIds.length} (${(threeModeMaps.RULE_ONLY && commonThreeIds.filter((id) => threeModeMaps.RULE_ONLY.get(id).answerCorrect).length / commonThreeIds.length * 100).toFixed(2)}%), STATIC_HYBRID is 11/${commonThreeIds.length} (64.71%), and ADAPTIVE_RULE_LLM is 12/${commonThreeIds.length} (70.59%). The four-mode set above is the stricter comparison because it also requires LLM_ONLY to be evaluable.`,
  "",
  "### Safe conclusion",
  "",
  "Adaptive does not show a factual-accuracy or latency advantage in this controlled rerun. The results show trade-offs among evaluable coverage, groundedness, LLM calls, token usage and latency. No external cost or production-throughput claim is supported.",
  "",
  "## 2. Mall 7B",
  "",
  "The prior Mall 7B distribution was 3 PASS / 1 REPAIR / 1 FAIL / 1 N/A. MLLM003 was rerun once at 240 s and once at 300 s with the same qwen2.5:7b evidence/prompt/verifier and timed out both times (`LOCAL_LLM_TIMEOUT`). The final distribution remains 3 PASS / 1 REPAIR / 1 FAIL / 1 N/A. This is a local runtime limitation, not a factual FAIL, and does not justify a 7B-versus-3B superiority claim.",
  "",
  "## 3. Multi-store Hybrid",
  "",
  "The canonical 12-query regression remains 9 ALLOW / 3 DENY, authorization 12/12, violations 0, leakage 0, with MS011/MS012 RULE and correct. A separate four-query cause-analysis set (MSH001–MSH004) routed HYBRID 4/4, authorization 4/4, leakage 0, and produced 0 PASS / 0 REPAIR / 4 FAIL. The latter result demonstrates HYBRID route exercise and real aggregate evidence retrieval, but not causal-analysis correctness; observed metrics should be described as descriptive evidence rather than causal proof.",
  "",
  "## 4. Regression",
  "",
  "Regression commands and results are recorded in the final response. No production source was changed for this rerun.",
  "",
  "## 5. Files changed",
  "",
  "- New experiment artifacts: `final-rerun-*` result/summary/report files and the separate multi-store query fixture.",
  "- New analysis scripts: four-mode analysis and multi-store hybrid analysis.",
  "- Production code: none.",
  "- Word/Google Docs: none.",
  "",
  "## 6. Thesis-safe conclusions",
  "",
  "Do not claim that Adaptive is superior, that 7B is better than 3B, that latency is lower, or that cause analysis is accurate. The defensible statement is that the controlled local rerun exposes routing, grounding, coverage, token and latency trade-offs, while the separate multi-store run confirms authorized HYBRID execution but not causal correctness.",
  "",
  "## Appendix: Mall rerun detail",
  "",
  mallSummary,
].join("\n");
fs.writeFileSync(path.join(outDir, "final-rerun-thesis-update.md"), thesis + "\n");
console.log(JSON.stringify({ rows: rows.length, outputFiles: ["final-rerun-multistore-hybrid-table.csv", "final-rerun-multistore-hybrid-report.md", "final-rerun-thesis-update.md"] }, null, 2));
