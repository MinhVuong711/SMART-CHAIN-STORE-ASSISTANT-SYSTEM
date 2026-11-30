const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const RESULTS = path.join(ROOT, 'results');
const input = path.join(RESULTS, 'final-rerun-four-mode-results.jsonl');
const rows = fs.readFileSync(input, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line.replace(/^\uFEFF/, '')));
const modes = ['RULE_ONLY', 'STATIC_HYBRID', 'ADAPTIVE_RULE_LLM', 'LLM_ONLY'];

function percentile(values, p) {
  const xs = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!xs.length) return null;
  return xs[Math.min(xs.length - 1, Math.max(0, Math.ceil(xs.length * p) - 1))];
}
function mean(values) {
  const xs = values.filter(Number.isFinite);
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}
function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
function writeCsv(file, headers, data) {
  fs.writeFileSync(file, `${headers.join(',')}\n${data.map(row => headers.map(header => csvEscape(row[header])).join(',')).join('\n')}\n`);
}

const byMode = Object.fromEntries(modes.map(mode => [mode, rows.filter(row => row.mode === mode)]));
const summaries = modes.map(mode => {
  const modeRows = byMode[mode];
  const valid = modeRows.filter(row => row.benchmarkAnswerValid === true);
  const correct = valid.filter(row => row.answerCorrect === true).length;
  const incorrect = valid.filter(row => row.answerCorrect === false).length;
  const nil = valid.length - correct - incorrect;
  const latencies = valid.map(row => Number(row.latencyMs));
  const llm = valid.filter(row => row.llmUsed === true);
  const inputTokens = llm.reduce((sum, row) => sum + (Number.isFinite(Number(row.inputTokens)) ? Number(row.inputTokens) : 0), 0);
  const outputTokens = llm.reduce((sum, row) => sum + (Number.isFinite(Number(row.outputTokens)) ? Number(row.outputTokens) : 0), 0);
  return {
    mode,
    attempted: modeRows.length,
    valid: valid.length,
    ground_truth_resolved: modeRows.filter(row => row.groundTruthResolved === true).length,
    correct,
    incorrect,
    null: nil,
    evaluable: correct + incorrect,
    evaluable_coverage: modeRows.length ? (correct + incorrect) / modeRows.length : null,
    accuracy_evaluable: correct + incorrect ? correct / (correct + incorrect) : null,
    mean_latency_ms: mean(latencies),
    p50_latency_ms: percentile(latencies, 0.5),
    p95_latency_ms: percentile(latencies, 0.95),
    max_latency_ms: latencies.length ? Math.max(...latencies) : null,
    llm_calls: llm.length,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    provider_errors: valid.filter(row => row.providerError).length,
    route_distribution: modeRows.reduce((out, row) => { out[row.selectedRoute] = (out[row.selectedRoute] || 0) + 1; return out; }, {}),
  };
});

writeCsv(path.join(RESULTS, 'final-rerun-four-mode-summary.csv'), [
  'mode', 'attempted', 'valid', 'ground_truth_resolved', 'correct', 'incorrect', 'null', 'evaluable',
  'evaluable_coverage', 'accuracy_evaluable', 'mean_latency_ms', 'p50_latency_ms', 'p95_latency_ms',
  'max_latency_ms', 'llm_calls', 'input_tokens', 'output_tokens', 'provider_errors', 'route_distribution'
], summaries.map(row => ({ ...row, route_distribution: JSON.stringify(row.route_distribution) })));

const modeMaps = Object.fromEntries(modes.map(mode => [mode, new Map(byMode[mode].map(row => [row.queryId, row]))]));
const ids = [...new Set(rows.map(row => row.queryId))].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
const commonIds = ids.filter(id => modes.every(mode => {
  const row = modeMaps[mode].get(id);
  return row?.benchmarkAnswerValid === true && (row.answerCorrect === true || row.answerCorrect === false);
}));
const commonRows = commonIds.map(query_id => ({
  query_id,
  intent: modeMaps.RULE_ONLY.get(query_id)?.predictedIntent || null,
  rule_correct: modeMaps.RULE_ONLY.get(query_id)?.answerCorrect,
  static_correct: modeMaps.STATIC_HYBRID.get(query_id)?.answerCorrect,
  adaptive_correct: modeMaps.ADAPTIVE_RULE_LLM.get(query_id)?.answerCorrect,
  llm_only_correct: modeMaps.LLM_ONLY.get(query_id)?.answerCorrect,
}));
writeCsv(path.join(RESULTS, 'final-rerun-four-mode-common-set.csv'), ['query_id', 'intent', 'rule_correct', 'static_correct', 'adaptive_correct', 'llm_only_correct'], commonRows);

const stageNames = ['retrieval_ms', 'masking_ms', 'llm_ms', 'reanchoring_ms', 'other_ms', 'total_ms'];
const stageRows = [];
for (const mode of modes) {
  const valid = byMode[mode].filter(row => row.benchmarkAnswerValid === true);
  for (const stage of stageNames) {
    const values = valid.map(row => Number(row.timings?.[stage] ?? (stage === 'total_ms' ? row.latencyMs : 0)));
    stageRows.push({ mode, stage, mean_ms: mean(values), p50_ms: percentile(values, 0.5), p95_ms: percentile(values, 0.95), max_ms: values.length ? Math.max(...values) : null });
  }
}
writeCsv(path.join(RESULTS, 'final-rerun-four-mode-latency-stages.csv'), ['mode', 'stage', 'mean_ms', 'p50_ms', 'p95_ms', 'max_ms'], stageRows);

const reportLines = [];
reportLines.push('# Controlled four-mode rerun');
reportLines.push('');
reportLines.push('- Run timestamp: 2026-11-16 (Asia/Saigon client time; local run artifacts were generated in one sequential session).');
reportLines.push('- Dataset: canonical RetailQA, 36 queries per mode.');
reportLines.push('- Mode order: RULE_ONLY → STATIC_HYBRID → ADAPTIVE_RULE_LLM → LLM_ONLY.');
reportLines.push('- Provider: local Ollama only; model `qwen2.5:3b-instruct`; temperature 0; timeout 120000 ms; max attempts 1.');
reportLines.push('- Warm-up: one direct local Ollama request before the first mode; warm-up was excluded from benchmark timings.');
reportLines.push('- Adaptive implementation: current benchmark Router V1 (`router.service.js`); V2 artifacts remain a separate controlled analysis.');
reportLines.push('- Exact invocation: `node -e "require(\'./experiment/run-experiment\').runExperiment({modes:[MODE],output:OUTPUT,preflight:false})"` with the environment above and an internal admin `EXPERIMENT_TOKEN`; no token/secret is stored in results.');
reportLines.push('');
reportLines.push('## Quality');
reportLines.push('');
reportLines.push('| Mode | Attempted | Valid | Ground truth | Correct | Incorrect | Null | Evaluable coverage | Evaluable accuracy |');
reportLines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const s of summaries) reportLines.push(`| ${s.mode} | ${s.attempted} | ${s.valid} | ${s.ground_truth_resolved} | ${s.correct} | ${s.incorrect} | ${s.null} | ${(s.evaluable_coverage * 100).toFixed(2)}% | ${(s.accuracy_evaluable * 100).toFixed(2)}% |`);
reportLines.push('');
reportLines.push('## Latency');
reportLines.push('');
reportLines.push('| Mode | Mean ms | P50 ms | P95 ms | Max ms |');
reportLines.push('|---|---:|---:|---:|---:|');
for (const s of summaries) reportLines.push(`| ${s.mode} | ${s.mean_latency_ms.toFixed(2)} | ${s.p50_latency_ms.toFixed(2)} | ${s.p95_latency_ms.toFixed(2)} | ${s.max_latency_ms.toFixed(2)} |`);
reportLines.push('');
reportLines.push('## LLM usage');
reportLines.push('');
reportLines.push('| Mode | Calls | Input tokens | Output tokens |');
reportLines.push('|---|---:|---:|---:|');
for (const s of summaries) reportLines.push(`| ${s.mode} | ${s.llm_calls} | ${s.input_tokens} | ${s.output_tokens} |`);
reportLines.push('');
reportLines.push(`## Common evaluable set (${commonIds.length} queries)`);
reportLines.push('');
reportLines.push(commonIds.join(', ') || 'None');
reportLines.push('');
for (const mode of modes) {
  const correct = commonRows.filter(row => row[mode === 'RULE_ONLY' ? 'rule_correct' : mode === 'STATIC_HYBRID' ? 'static_correct' : mode === 'ADAPTIVE_RULE_LLM' ? 'adaptive_correct' : 'llm_only_correct'] === true).length;
  reportLines.push(`- ${mode}: ${correct}/${commonIds.length} (${commonIds.length ? (correct / commonIds.length * 100).toFixed(2) : 'N/A'}%)`);
}
reportLines.push('');
reportLines.push('## Runtime anomalies');
reportLines.push('');
reportLines.push('The first attempt was discarded from the controlled artifact because analytics was started without downstream URLs and returned 403/500 resolver errors. The final run used the corrected local runtime, resolved ground truth 36/36 for every mode, and recorded no provider/network errors. This is a runtime correction, not a change to ground truth or evaluator.');
reportLines.push('');
reportLines.push('The controlled run permits latency comparison under the stated local conditions only. It does not establish external pricing, production throughput, or model superiority.');
fs.writeFileSync(path.join(RESULTS, 'final-rerun-four-mode-report.md'), `${reportLines.join('\n')}\n`);

const commonCounts = Object.fromEntries(modes.map(mode => {
  const key = mode === 'RULE_ONLY' ? 'rule_correct' : mode === 'STATIC_HYBRID' ? 'static_correct' : mode === 'ADAPTIVE_RULE_LLM' ? 'adaptive_correct' : 'llm_only_correct';
  const correct = commonRows.filter(row => row[key] === true).length;
  return [mode, { correct, incorrect: commonIds.length - correct, accuracy: commonIds.length ? correct / commonIds.length : null }];
}));
const summary = { generatedAt: new Date().toISOString(), datasetQueries: 36, model: 'qwen2.5:3b-instruct', provider: 'local', timeoutMs: 120000, maxAttempts: 1, warmupExcluded: true, adaptiveRouter: 'V1 current benchmark router', modes: summaries, commonSet: { size: commonIds.length, ids: commonIds, counts: commonCounts } };
fs.writeFileSync(path.join(RESULTS, 'final-rerun-four-mode-summary.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ records: rows.length, summary: summaries, commonSet: commonIds.length }));
