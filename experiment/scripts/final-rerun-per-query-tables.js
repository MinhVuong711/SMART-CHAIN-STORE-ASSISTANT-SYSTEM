const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const input = path.join(ROOT, "experiment", "results", "final-rerun-four-mode-results.jsonl");
const outDir = path.join(ROOT, "experiment", "results");
const canonicalQueries = JSON.parse(fs.readFileSync(path.join(ROOT, "experiment", "retailqa", "retailqa.json"), "utf8"));
const queryTextById = Object.fromEntries(canonicalQueries.map((query) => [query.id, query.query]));
const expected = {
  RULE_ONLY: { correct: 27, incorrect: 4, null: 5 },
  STATIC_HYBRID: { correct: 11, incorrect: 6, null: 19 },
  ADAPTIVE_RULE_LLM: { correct: 14, incorrect: 6, null: 16 },
  LLM_ONLY: { correct: 6, incorrect: 11, null: 19 },
};
const modes = Object.keys(expected);
const rows = fs.readFileSync(input, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line.charCodeAt(0) === 65279 ? line.slice(1) : line));
const ids = [...new Set(rows.map((row) => row.queryId))].sort();
if (rows.length !== 144 || ids.length !== 36 || modes.some((mode) => rows.filter((row) => row.mode === mode).length !== 36)) {
  throw new Error(`Invalid controlled artifact shape: records=${rows.length}, queryIds=${ids.length}`);
}
for (const mode of modes) {
  const rs = rows.filter((row) => row.mode === mode);
  const actual = {
    correct: rs.filter((row) => row.answerCorrect === true).length,
    incorrect: rs.filter((row) => row.answerCorrect === false).length,
    null: rs.filter((row) => row.answerCorrect == null).length,
  };
  if (JSON.stringify(actual) !== JSON.stringify(expected[mode])) throw new Error(`${mode} aggregate mismatch: ${JSON.stringify(actual)} != ${JSON.stringify(expected[mode])}`);
}
const byMode = Object.fromEntries(modes.map((mode) => [mode, new Map(rows.filter((row) => row.mode === mode).map((row) => [row.queryId, row]))]));
const status = (row) => row.answerCorrect === true ? "CORRECT" : row.answerCorrect === false ? "INCORRECT" : "NULL";
const csv = (value) => {
  const text = value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const field = (row, key) => Object.prototype.hasOwnProperty.call(row, key) ? row[key] : "";
const headers = [
  "queryId", "query", "rule_status", "static_status", "adaptive_status", "llm_only_status",
  "rule_route", "static_route", "adaptive_route", "llm_only_route",
  "rule_latency_ms", "static_latency_ms", "adaptive_latency_ms", "llm_only_latency_ms",
  "static_reanchor_status", "adaptive_reanchor_status", "llm_only_reanchor_status",
  "static_llm_called", "adaptive_llm_called", "llm_only_llm_called",
];
const perQuery = ids.map((id) => {
  const rule = byMode.RULE_ONLY.get(id); const stat = byMode.STATIC_HYBRID.get(id); const adapt = byMode.ADAPTIVE_RULE_LLM.get(id); const llm = byMode.LLM_ONLY.get(id);
  return {
    queryId: id,
    query: rule.query || stat.query || adapt.query || llm.query || queryTextById[id] || "[query text unavailable]",
    rule_status: status(rule), static_status: status(stat), adaptive_status: status(adapt), llm_only_status: status(llm),
    rule_route: field(rule, "selectedRoute"), static_route: field(stat, "selectedRoute"), adaptive_route: field(adapt, "selectedRoute"), llm_only_route: field(llm, "selectedRoute"),
    rule_latency_ms: field(rule, "latencyMs"), static_latency_ms: field(stat, "latencyMs"), adaptive_latency_ms: field(adapt, "latencyMs"), llm_only_latency_ms: field(llm, "latencyMs"),
    static_reanchor_status: field(stat, "reanchorStatus"), adaptive_reanchor_status: field(adapt, "reanchorStatus"), llm_only_reanchor_status: field(llm, "reanchorStatus"),
    static_llm_called: field(stat, "llmUsed"), adaptive_llm_called: field(adapt, "llmUsed"), llm_only_llm_called: field(llm, "llmUsed"),
  };
});
fs.writeFileSync(path.join(outDir, "final-rerun-four-mode-per-query.csv"), [headers.join(","), ...perQuery.map((row) => headers.map((key) => csv(row[key])).join(","))].join("\n") + "\n");
const mdRows = perQuery.map((row) => `| ${row.queryId} | ${String(row.query).replace(/\|/g, "\\|")} | ${row.rule_status} | ${row.static_status} | ${row.adaptive_status} | ${row.llm_only_status} |`);
const md = [
  "# Controlled four-mode per-query results",
  "",
  "Statuses, routes and timing are computed directly from the controlled JSONL: `CORRECT`, `INCORRECT`, or `NULL`. Query text is joined by queryId from the canonical RetailQA input because the raw result rows do not contain a query-text field.",
  "",
  "| ID | Query | Rule | Static | Adaptive | LLM-only |",
  "|---|---|---|---|---|---|",
  ...mdRows,
  "",
  "## Aggregate validation",
  "",
  ...modes.flatMap((mode) => [`${mode}:`, `- Correct ${expected[mode].correct}`, `- Incorrect ${expected[mode].incorrect}`, `- Null ${expected[mode].null}`, ""]),
  "All four aggregates match the controlled rerun canonical values.",
].join("\n");
fs.writeFileSync(path.join(outDir, "final-rerun-four-mode-per-query.md"), md + "\n");
const highlights = ["Q005", "Q022", "Q023", "Q024", "Q025", "Q026", "Q034"];
const highlightRows = highlights.map((id) => {
  const records = Object.fromEntries(modes.map((mode) => [mode, byMode[mode].get(id)]));
  return { id, query: records.RULE_ONLY.query || queryTextById[id] || "[query text unavailable]", records };
});
const highlightLines = [
  "# Highlighted controlled queries",
  "",
  "Statuses, routes, verification/re-anchoring fields, errors and evaluation reasons are read from `final-rerun-four-mode-results.jsonl`; query text is joined from canonical RetailQA by queryId because it is not stored in the raw result rows. Historical groundedness audits are not mixed into these statuses.",
  "",
];
for (const item of highlightRows) {
  highlightLines.push(`## ${item.id}`, "", `**Query:** ${item.query}`, "", "| Mode | Status | Selected route | Re-anchoring | LLM called | Error | Evaluation reason |", "|---|---|---|---|---|---|---|");
  for (const mode of modes) {
    const row = item.records[mode];
    highlightLines.push(`| ${mode} | ${status(row)} | ${row.selectedRoute ?? ""} | ${row.reanchorStatus ?? ""} | ${row.llmUsed ?? ""} | ${row.error ?? ""} | ${row.evaluationReason ?? ""} |`);
  }
  highlightLines.push("");
}
fs.writeFileSync(path.join(outDir, "final-rerun-highlighted-query-results.md"), highlightLines.join("\n") + "\n");
console.log(JSON.stringify({ records: rows.length, queryIds: ids.length, outputs: ["final-rerun-four-mode-per-query.csv", "final-rerun-four-mode-per-query.md", "final-rerun-highlighted-query-results.md"] }, null, 2));
