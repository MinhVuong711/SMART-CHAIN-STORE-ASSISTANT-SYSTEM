const fs = require('fs');
const path = require('path');
const routerService = require('../../ai-service/services/pareto-router.service');
const maskingService = require('../../ai-service/services/differential-masking.service');
const reanchoringService = require('../../ai-service/services/semantic-reanchoring.service');
const mallEvidence = require('../../ai-service/services/evidence-orchestration.service');
const { callLLM } = require('../../ai-service/services/grounded-generation.service');

const INTENT_MAP = {
  mall_explanation: 'customer_comparison',
  mall_planning: 'customer_behavior',
};

function buildSafeEvidence(evidence) {
  const masked = maskingService.mask(evidence, { required: ['customer_count'] });
  const metrics = {
    customer_count: evidence.metrics.customer_count,
    selected_k: evidence.metrics.selected_k,
    cluster_count: evidence.metrics.cluster_count,
    cluster_counts: evidence.metrics.cluster_counts,
  };
  const records = (masked.records || evidence.records || []).map((row) => ({
    cluster_id: row.cluster_id,
    customer_count: row.customer_count,
    avg_age: row.avg_age,
    avg_income: row.avg_income,
    avg_spending: row.avg_spending,
    semantic_label: row.description,
  }));
  for (const row of records) {
    metrics[`cluster_${row.cluster_id}_customer_count`] = row.customer_count;
    metrics[`cluster_${row.cluster_id}_avg_age`] = row.avg_age;
    metrics[`cluster_${row.cluster_id}_avg_income`] = row.avg_income;
    metrics[`cluster_${row.cluster_id}_avg_spending`] = row.avg_spending;
  }
  return {
    domain: evidence.domain,
    source: evidence.source,
    metrics,
    selected_k: evidence.metrics.selected_k,
    clusters: Object.fromEntries(records.map((row) => [String(row.cluster_id), { customer_count: row.customer_count, avg_age: row.avg_age, avg_income: row.avg_income, avg_spending: row.avg_spending, semantic_label: row.semantic_label }])),
    records,
    masking: { suppressedFields: ['CustomerID', 'Gender'], rawRowsExcluded: true },
  };
}

function promptFor(query, safeEvidence) {
  return {
    system: 'Return only the production JSON contract {"answer": string, "claims": array}. Use only SafeEvidence. Never invent numbers. A claim metric must be one of the supplied metric keys. For numeric claims, copy the exact value from SafeEvidence; do not use cluster IDs as numeric values. For ranking claims, use the cluster_id in the value only when a ranking is directly supported. Always write the exact cluster_id when referring to a cluster. Put deterministic facts first in answer under FACTUAL_BASIS. Put recommendations under RECOMMENDATIONS and state that they are conditional, not causal. If evidence is insufficient, answer INSUFFICIENT_EVIDENCE and return no claims.',
    user: JSON.stringify({ query: query.question, safeEvidence, outputGuidance: { factualBasisRequired: true, recommendationsSeparate: true, uncertaintyRequired: query.queryProfile?.requiresPlanning === true } }),
  };
}

async function run(inputFile, outputFile) {
  const queries = JSON.parse(fs.readFileSync(inputFile, 'utf8')).queries;
  const state = routerService.createRoutingState();
  const rows = [];
  const localModel = String(process.env.LOCAL_LLM_MODEL || '').trim() || null;
  const provider = String(process.env.LLM_PROVIDER || 'local').toLowerCase();
  for (const query of queries) {
    const started = process.hrtime.bigint();
    const intent = INTENT_MAP[query.intent] || 'customer_behavior';
    const evidence = mallEvidence.getEvidence(intent);
    const safeEvidence = buildSafeEvidence(evidence);
    const requested = query.queryProfile || {};
    const profile = routerService.buildQueryProfile(intent, {
      sensitivity: requested.sensitivity,
      complexity: requested.complexity,
      relatedDomains: requested.relatedDomains,
      confidence: requested.confidence,
      objectives: requested.objectives,
      lookup: requested.lookup,
      evidenceAvailable: requested.evidenceAvailable,
      requiresPlanning: requested.requiresPlanning,
      hardConstraints: requested.hardConstraints,
    });
    const decision = routerService.route(profile, state);
    const row = {
      query_id: query.id,
      question: query.question,
      domain: 'mall_customer',
      detected_intent: intent,
      query_profile: profile,
      selected_route: decision.route,
      route_reason: decision.reason,
      routing_state: JSON.parse(JSON.stringify(state)),
      evidence_before: evidence,
      safe_evidence: safeEvidence,
      llm_called: false,
      provider: provider === 'local' || provider === 'local_llm' ? 'local' : provider,
      model: localModel,
      raw_llm_answer: null,
      factual_claims: [],
      verified_answer: null,
      final_answer: null,
      reanchor_status: null,
      latency_ms: null,
      error: null,
    };
    if (!localModel) {
      row.error = 'MALL_RULE_LLM_BLOCKED_NO_LOCAL_MODEL';
      row.latency_ms = Number(process.hrtime.bigint() - started) / 1e6;
      rows.push(row);
      continue;
    }
    try {
      process.env.LLM_PROVIDER = 'local';
      const prompt = promptFor(query, safeEvidence);
      row.llm_called = true;
      const response = await callLLM(prompt.system, prompt.user, Object.keys(safeEvidence.metrics));
      row.raw_llm_answer = response.text || response.answer || null;
      const anchored = reanchoringService.reanchor(response, { ...evidence, records: safeEvidence.records });
      row.verified_answer = anchored.answer;
      row.final_answer = anchored.answer;
      row.reanchor_status = anchored.status;
      row.error = anchored.status === 'FAIL' ? 'REANCHOR_FAIL' : null;
      row.provider = response.provider || 'local';
      row.model = response.model || localModel;
      row.input_tokens = response.inputTokens ?? null;
      row.output_tokens = response.outputTokens ?? null;
      row.prompt_tokens = row.input_tokens;
      row.completion_tokens = row.output_tokens;
      row.claims = response.claims || [];
      row.factual_claims = response.claims || [];
      row.reanchor_issues = anchored.issues || [];
      row.latency_ms = Number(process.hrtime.bigint() - started) / 1e6;
      routerService.updateRoutingState(state, decision.route, { latencyMs: row.latency_ms, groundingSuccess: anchored.status === 'PASS' || anchored.status === 'REPAIR', inputTokens: row.input_tokens, outputTokens: row.output_tokens });
    } catch (error) {
      row.reanchor_status = 'NOT_APPLICABLE';
      row.error = error.providerMeta?.providerErrorCode || error.code || error.message || 'LOCAL_LLM_ERROR';
      row.provider_error = error.providerMeta ? { provider: error.providerMeta.provider || 'local', status: error.providerMeta.providerStatus ?? null, code: error.providerMeta.providerErrorCode || error.providerMeta.code || null, type: error.providerMeta.providerErrorType || error.providerMeta.type || null, timeout: Boolean(error.providerMeta.timeout), retryable: Boolean(error.providerMeta.retryable), message: error.providerMeta.providerErrorMessage || error.providerMeta.message || null } : null;
      row.latency_ms = Number(process.hrtime.bigint() - started) / 1e6;
    }
    rows.push(row);
  }
  fs.writeFileSync(outputFile, `${rows.map((row) => JSON.stringify(row)).join('\n')}\n`);
  return rows;
}

if (require.main === module) {
  const [, , inputFile, outputFile] = process.argv;
  if (!inputFile || !outputFile) throw new Error('Usage: node mall-rule-llm-experiment.js INPUT OUTPUT');
  run(inputFile, outputFile).then((rows) => console.log(JSON.stringify({ rows: rows.length, outputFile }))).catch((error) => { console.error(error.message); process.exitCode = 1; });
}

module.exports = { run, buildSafeEvidence };
