const assert = require("assert");
const fs = require("fs");
const { MODES, dataset, runExperiment, runMode, rebuildRoutingState, applyRecordObservation, buildRoutingObservation, buildResolverRequest, minimizeEvidence, mapMaskedClaims, buildEvaluationPayload, evaluateClaims, reevaluateRecord, summarizeBenchmarkRecords, reconcileBenchmarkFiles, providerConfigFromEnv, recordMatchesProviderConfig, isBenchmarkAnswerValid, isRoutingObservationValid, liveLlmAdapter, assertExperimentReadiness } = require("./run-experiment");
const axios = require("axios");
const { createRoutingState } = require("../ai-service/services/pareto-router.service");

(async () => {
  const rows = require("./retailqa/retailqa.json").slice(0, 2);
  const output = await runExperiment({ rows, output: "./experiment/results/runner-test.jsonl", resolve: async () => ({ resolved: false, reason: "test transport" }) });
  assert.strictEqual(output.length, rows.length * MODES.length);
  assert.strictEqual(new Set(output.map((record) => record.mode)).size, 4);
  assert.ok(output.every((record) => record.groundTruthResolved === false && record.groundTruth.value === null));
  console.log(`runner tests passed (${output.length} records)`);
})().catch((error) => { console.error(error); process.exitCode = 1; });

(async () => {
  const previous = Object.fromEntries(["EXPERIMENT_MODE", "LLM_PROVIDER", "LOCAL_LLM_MODEL", "EXPERIMENT_LLM_MAX_ATTEMPTS"].map((key) => [key, process.env[key]]));
  const previousGet = axios.get;
  try {
    process.env.EXPERIMENT_MODE = "true";
    process.env.LLM_PROVIDER = "local";
    process.env.LOCAL_LLM_MODEL = "qwen2.5:3b-instruct";
    process.env.EXPERIMENT_LLM_MAX_ATTEMPTS = "1";
    axios.get = async () => ({ status: 200, data: { ready: true, experimentMode: true, provider: "local", model: "qwen2.5:3b-instruct", maxAttempts: 1, execution: "local" } });
    const readiness = await assertExperimentReadiness({ aiServiceUrl: "http://ai.test" });
    assert.strictEqual(readiness.ready, true);
    axios.get = async () => ({ status: 503, data: { ready: false, experimentMode: false, provider: "local", model: "qwen2.5:3b-instruct", maxAttempts: 1, execution: "local" } });
    await assert.rejects(() => assertExperimentReadiness({ aiServiceUrl: "http://ai.test" }), /EXPERIMENT_RUNTIME_NOT_READY/);
    console.log("runner experiment readiness tests passed");
  } finally {
    axios.get = previousGet;
    for (const key of Object.keys(previous)) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });

(async () => {
  const previousAttempts = process.env.EXPERIMENT_LLM_MAX_ATTEMPTS;
  const previousPost = axios.post;
  try {
    process.env.EXPERIMENT_LLM_MAX_ATTEMPTS = "1";
    let calls = 0;
    axios.post = async () => {
      calls += 1;
      const error = new Error("schema failure");
      error.response = { status: 502, data: { error: "PROVIDER_ERROR", provider: { provider: "local", providerStatus: 200, providerErrorCode: "LOCAL_LLM_SCHEMA_VALIDATION_ERROR", providerErrorType: "SCHEMA_VALIDATION_ERROR", providerErrorMessage: "invalid claim", timeout: false, retryable: true, attempt: calls, status: 200, code: "LOCAL_LLM_SCHEMA_VALIDATION_ERROR", type: "SCHEMA_VALIDATION_ERROR", message: "invalid claim" } } };
      throw error;
    };
    await assert.rejects(() => liveLlmAdapter({ query: "test" }, { metrics: {} }), (error) => error.providerMeta?.attempt === 1);
    assert.strictEqual(calls, 1);

    calls = 0;
    process.env.EXPERIMENT_LLM_MAX_ATTEMPTS = "1";
    axios.post = async () => {
      calls += 1;
      const error = new Error("timeout");
      error.code = "ECONNABORTED";
      throw error;
    };
    await assert.rejects(() => liveLlmAdapter({ query: "test" }, { metrics: {} }), (error) => error.providerMeta?.attempt === 1 && error.providerMeta?.providerErrorCode === "LOCAL_LLM_TIMEOUT");
    assert.strictEqual(calls, 1);

    calls = 0;
    delete process.env.EXPERIMENT_LLM_MAX_ATTEMPTS;
    axios.post = async () => {
      calls += 1;
      if (calls === 1) { const error = new Error("timeout"); error.code = "ECONNABORTED"; throw error; }
      return { data: { answer: "ok", claims: [] } };
    };
    const response = await liveLlmAdapter({ query: "test" }, { metrics: {} });
    assert.strictEqual(calls, 2);
    assert.strictEqual(response._llmAttemptCount, 2);
    console.log("local llm max-attempt tests passed");
  } finally {
    axios.post = previousPost;
    if (previousAttempts === undefined) delete process.env.EXPERIMENT_LLM_MAX_ATTEMPTS;
    else process.env.EXPERIMENT_LLM_MAX_ATTEMPTS = previousAttempts;
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });

(() => {
  const records = Array.from({ length: 1000 }, (_, index) => ({ id: index + 1, name: `CUSTOMER_${index + 1}`, phone: null, email: null, store_id: 1, order_count: 1000 - index }));
  const evidence = { source: "/customers", period: "experiment", filters: { store_id: 1 }, metrics: { order_count: records }, records };
  const minimized = minimizeEvidence(evidence, { groundTruth: { type: "ranking", metric: "order_count" } });
  assert.strictEqual(minimized.recordCountBefore, 1000);
  assert.strictEqual(minimized.recordCountAfter, 5);
  assert.deepStrictEqual(minimized.evidence.records.map((record) => record.order_count), [1000, 999, 998, 997, 996]);
  assert.deepStrictEqual(Object.keys(minimized.evidence.records[0]).sort(), ["email", "id", "name", "order_count", "phone", "store_id"].sort());
  assert.ok(Buffer.byteLength(JSON.stringify(minimized.evidence)) < Buffer.byteLength(JSON.stringify(evidence)));
  const claimableMetrics = [...new Set([Object.keys(minimized.evidence.metrics), ...minimized.evidence.records.flatMap((record) => Object.keys(record))].flat())];
  assert.ok(claimableMetrics.includes("order_count"));
  const dependencyErrorState = createRoutingState();
  applyRecordObservation(dependencyErrorState, { selectedRoute: "HYBRID", groundTruthResolved: false, routingObservationValid: false, error: "HTTP 413" });
  assert.strictEqual(dependencyErrorState.routes.HYBRID.observations, 0);
  console.log("evidence minimization tests passed");
})();

(() => {
  const records = Array.from({ length: 5878 }, (_, index) => ({ id: index + 1, name: `CUSTOMER_${index + 1}`, phone: "removed", email: "removed", store_id: 1 }));
  const evidence = { source: "/customers", period: "experiment", filters: { store_id: 1 }, metrics: { customer_history: records }, records };
  const minimized = minimizeEvidence(evidence, { intent: "customers", groundTruth: { type: "records", metric: "customer_history" } });
  assert.strictEqual(minimized.recordCountBefore, 5878);
  assert.strictEqual(minimized.recordCountAfter, 50);
  assert.deepStrictEqual(minimized.fieldsAfter, ["id", "name"]);
  assert.strictEqual(minimized.evidence.metrics.customer_count, 5878);
  assert.strictEqual(minimized.evidence.metrics.customer_records_truncated, true);
  console.log("customer history minimization tests passed");
})();

(() => {
  const os = require("os");
  const path = require("path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "adaptive-reconcile-"));
  const canonicalPath = path.join(dir, "canonical.jsonl");
  const fragmentPath = path.join(dir, "fragment.jsonl");
  const cfg = { provider: "gemini", model: "gemini-3.6-flash" };
  const valid = { queryId: "Q025", mode: "ADAPTIVE_RULE_LLM", provider: "gemini", model: "gemini-3.6-flash", benchmarkAnswerValid: true, benchmarkValid: true, groundTruthResolved: true, selectedRoute: "LLM_ASSISTED", reanchorStatus: "FAIL", answer: "answer" };
  const quota = { queryId: "Q026", mode: "ADAPTIVE_RULE_LLM", provider: "gemini", model: "gemini-3.6-flash", benchmarkAnswerValid: false, benchmarkValid: false, routingObservationValid: false, retryable: true, providerStatus: 429, providerError: { code: "RESOURCE_EXHAUSTED", status: 429 }, selectedRoute: "HYBRID", answer: "PROVIDER_ERROR" };
  fs.writeFileSync(canonicalPath, `${JSON.stringify({ ...valid, queryId: "Q001", selectedRoute: "RULE", mode: "ADAPTIVE_RULE_LLM" })}\n`, "utf8");
  fs.writeFileSync(fragmentPath, `${JSON.stringify(valid)}\n${JSON.stringify(quota)}\n`, "utf8");
  const merged = reconcileBenchmarkFiles(canonicalPath, fragmentPath, cfg);
  assert.strictEqual(merged.appended.length, 2);
  assert.strictEqual(merged.canonical.filter((record) => isBenchmarkAnswerValid(record)).length, 2);
  const state = rebuildRoutingState(merged.canonical, [{ id: "Q001" }, { id: "Q025" }, { id: "Q026" }], ["ADAPTIVE_RULE_LLM"], cfg);
  assert.strictEqual(state.routes.LLM_ASSISTED.observations, 1);
  assert.strictEqual(state.routes.HYBRID.observations, 0);
  const completed = new Set(merged.canonical.filter(isBenchmarkAnswerValid).map((record) => record.queryId));
  assert.strictEqual(completed.has("Q025"), true);
  assert.strictEqual(completed.has("Q026"), false);
  assert.strictEqual(["Q025", "Q026"].find((queryId) => !completed.has(queryId)), "Q026");
  console.log("checkpoint reconcile tests passed");
})();

(() => {
  const truth = Array.from({ length: 60 }, (_, index) => ({ id: index + 1, name: null }));
  const row = { groundTruth: { type: "records", metric: "customer_history" } };
  const payload = buildEvaluationPayload(row, truth);
  assert.strictEqual(evaluateClaims(row, payload, [{ type: "numeric", metric: "customer_count", value: 60 }, { type: "numeric", metric: "customer_records_truncated", value: 0 }]).value, false);
  assert.strictEqual(evaluateClaims(row, payload, [{ type: "numeric", metric: "customer_count", value: 60 }, { type: "numeric", metric: "customer_records_truncated", value: 1 }]).value, true);
  console.log("customer history supporting metric evaluation tests passed");
})();

(() => {
  const customerTruth = Array.from({ length: 60 }, (_, index) => ({ id: index + 1, name: null }));
  const q025 = { queryId: "Q025", mode: "ADAPTIVE_RULE_LLM", provider: "gemini", model: "gemini-3.6-flash", predictedIntent: "customers", selectedRoute: "LLM_ASSISTED", groundTruthResolved: true, benchmarkAnswerValid: true, groundTruth: { type: "records", metric: "customer_history", value: customerTruth }, claims: [{ type: "numeric", metric: "customer_count", value: 60 }, { type: "numeric", metric: "customer_records_truncated", value: 0 }], reanchorStatus: "FAIL", answerCorrect: null, answer: "customers" };
  const q022 = { queryId: "Q022", mode: "ADAPTIVE_RULE_LLM", provider: "gemini", model: "gemini-3.6-flash", predictedIntent: "customers", selectedRoute: "HYBRID", groundTruthResolved: true, benchmarkAnswerValid: true, groundTruth: { type: "ranking", metric: "order_count", value: [{ id: 14911, name: null, order_count: 398 }, { id: 12748, name: null, order_count: 336 }] }, claims: [{ type: "ranking", metric: "order_count", value: 14911 }, { type: "numeric", metric: "order_count", value: 398 }], reanchorStatus: "FAIL", answerCorrect: null, answer: "top customer" };
  const q025Before = JSON.stringify(q025);
  const q025Eval = reevaluateRecord(q025);
  const q022Eval = reevaluateRecord(q022);
  assert.strictEqual(q025Eval.answerCorrect, false);
  assert.strictEqual(q022Eval.answerCorrect, true);
  assert.strictEqual(q022Eval.reanchorStatus, "PASS");
  assert.strictEqual(JSON.stringify(q025), q025Before);
  const providerError = { queryId: "Q026", mode: "ADAPTIVE_RULE_LLM", provider: "gemini", model: "gemini-3.6-flash", selectedRoute: "HYBRID", benchmarkAnswerValid: false, routingObservationValid: true, providerError: { code: "EACCES" }, answer: "PROVIDER_ERROR" };
  const summary = summarizeBenchmarkRecords([q025, q022, providerError], { provider: "gemini", model: "gemini-3.6-flash" });
  assert.deepStrictEqual(summary.counts, { true: 1, false: 1, null: 0 });
  assert.strictEqual(summary.evaluable, 2);
  console.log("legacy benchmark re-evaluation tests passed");
})();

(async () => {
  let called = false;
  const row = { id: "Q-GUARD", query: "large evidence", intent: "general", sensitivity: "S1", complexity: "MEDIUM", expectedRoute: "HYBRID", groundTruth: { type: "evidence", metric: "payload", resolver: "test" } };
  const result = await runMode(row, "LLM_ONLY", {
    resolve: async () => ({ resolved: true, source: "test", value: Array.from({ length: 500 }, (_, index) => ({ id: index, text: "x".repeat(500) })) }),
    llm: async () => { called = true; return { answer: "unexpected", claims: [] }; },
  });
  assert.strictEqual(called, false);
  assert.strictEqual(result.providerError.code, "EVIDENCE_TOO_LARGE");
  assert.strictEqual(result.routingObservationValid, false);
  assert.strictEqual(result.benchmarkAnswerValid, false);
  const state = rebuildRoutingState([result], [row], ["LLM_ONLY"]);
  assert.strictEqual(state.routes.LLM_ASSISTED.observations, 0);
  console.log("evidence size guard tests passed");
})().catch((error) => { console.error(error); process.exitCode = 1; });

(() => {
  const evidence = { metrics: { order_count: [{ id: 14911, order_count: 398 }, { id: 14912, order_count: 200 }] }, records: [{ id: 14911, name: null, order_count: 398 }, { id: 14912, name: null, order_count: 200 }] };
  const safe = { records: [{ id: 14911, name: "CUSTOMER_002", order_count: 398 }, { id: 14912, name: "CUSTOMER_003", order_count: 200 }] };
  const mapped = mapMaskedClaims([{ type: "ranking", metric: "order_count", value: "CUSTOMER_002" }], safe, evidence);
  assert.strictEqual(mapped[0].value, 14911);
  console.log("masked ranking claim mapping tests passed");
})();

(() => {
  const gemini = { provider: "gemini", model: "gemini-3.6-flash", experimentConfigSignature: "gemini:gemini-3.6-flash" };
  const openaiFailure = { queryId: "Q007", mode: "ADAPTIVE_RULE_LLM", provider: "openai", model: "gpt-6-luna", experimentConfigSignature: "openai:gpt-6-luna", selectedRoute: "HYBRID", benchmarkValid: false, benchmarkAnswerValid: false, routingObservationValid: true, reanchorStatus: "PROVIDER_ERROR", providerStatus: "EACCES", providerError: { code: "EACCES" }, latencyMs: 100 };
  const geminiFailure = { ...openaiFailure, provider: "gemini", model: "gemini-3.6-flash", experimentConfigSignature: "gemini:gemini-3.6-flash", providerStatus: 503, providerError: { status: 503, code: "UNAVAILABLE" } };
  const cfg = providerConfigFromEnv(gemini);
  assert.strictEqual(recordMatchesProviderConfig(openaiFailure, cfg), false);
  assert.strictEqual(recordMatchesProviderConfig(geminiFailure, cfg), true);
  const state = rebuildRoutingState([openaiFailure, geminiFailure], dataset.slice(0, 8), ["ADAPTIVE_RULE_LLM"], cfg);
  assert.strictEqual(state.routes.HYBRID.observations, 1);
  assert.strictEqual(state.routes.HYBRID.providerFailureRate, 1);
  console.log("provider configuration isolation tests passed");
})();

(() => {
  const oldAnalytics = process.env.ANALYTICS_SERVICE_URL;
  const oldOrder = process.env.ORDER_SERVICE_URL;
  const oldCustomer = process.env.CUSTOMER_SERVICE_URL;
  process.env.ANALYTICS_SERVICE_URL = "http://analytics.test";
  process.env.ORDER_SERVICE_URL = "http://order.test";
  process.env.CUSTOMER_SERVICE_URL = "http://customer.test";
  const q005 = dataset.find((row) => row.id === "Q005");
  const comparison = buildResolverRequest(q005, { storeId: 1 });
  assert.strictEqual(comparison.endpoint, "/analytics/revenue/compare");
  assert.deepStrictEqual(comparison.params, { store_id: 1, limit: 5, current_from: "2011-12-05", current_to: "2011-12-09", previous_from: "2011-11-28", previous_to: "2011-12-02" });
  const trend = buildResolverRequest(dataset.find((row) => row.id === "Q007"), { storeId: 1 });
  assert.deepStrictEqual(trend.params, { store_id: 1, limit: 5, from: "2011-12-03", to: "2011-12-09" });
  const missingPeriod = buildResolverRequest({ ...q005, groundTruth: { ...q005.groundTruth, period: undefined } }, { storeId: 1 });
  assert.match(missingPeriod.error, /missing required comparison period metadata/);
  const resolverSpecs = dataset.map((row) => buildResolverRequest(row, { storeId: 1 }));
  assert.strictEqual(resolverSpecs.filter((spec) => spec.error).length, 0);
  if (oldAnalytics === undefined) delete process.env.ANALYTICS_SERVICE_URL; else process.env.ANALYTICS_SERVICE_URL = oldAnalytics;
  if (oldOrder === undefined) delete process.env.ORDER_SERVICE_URL; else process.env.ORDER_SERVICE_URL = oldOrder;
  if (oldCustomer === undefined) delete process.env.CUSTOMER_SERVICE_URL; else process.env.CUSTOMER_SERVICE_URL = oldCustomer;
  console.log("benchmark period resolver tests passed");
})();

(() => {
  const rows = require("./retailqa/retailqa.json").slice(0, 2);
  const valid = { queryId: rows[0].id, mode: "ADAPTIVE_RULE_LLM", benchmarkValid: true, selectedRoute: "RULE", routingObservation: { latencyMs: 10, providerError: false, groundingSuccess: true, inputTokens: null, outputTokens: null } };
  const duplicate = { ...valid, latencyMs: 20 };
  const quota = { queryId: rows[1].id, mode: "ADAPTIVE_RULE_LLM", benchmarkValid: false, retryable: true, providerError: { status: 429, code: "RESOURCE_EXHAUSTED" }, providerStatus: 429, selectedRoute: "HYBRID", routingObservation: { latencyMs: 9000, providerError: true, groundingSuccess: false, inputTokens: 100, outputTokens: 20 } };
  const state = rebuildRoutingState([valid, duplicate, quota], rows, ["ADAPTIVE_RULE_LLM"]);
  assert.strictEqual(state.routes.RULE.observations, 1);
  assert.strictEqual(state.routes.HYBRID.observations, 0);
  const unchanged = createRoutingState();
  applyRecordObservation(unchanged, quota);
  assert.strictEqual(unchanged.routes.HYBRID.observations, 0);
  console.log("routing state rebuild tests passed");
})();

(() => {
  const factualFail = { queryId: "Q004", mode: "ADAPTIVE_RULE_LLM", benchmarkValid: true, selectedRoute: "HYBRID", reanchorStatus: "FAIL", latencyMs: 50, inputTokens: 10, outputTokens: 5 };
  const providerTimeout = { queryId: "Q005", mode: "ADAPTIVE_RULE_LLM", benchmarkValid: true, selectedRoute: "HYBRID", reanchorStatus: "PROVIDER_ERROR", providerStatus: 504, providerError: { status: 504, code: "ETIMEDOUT" }, latencyMs: 100, inputTokens: 10, outputTokens: 5 };
  const quota = { queryId: "Q006", mode: "ADAPTIVE_RULE_LLM", benchmarkValid: false, retryable: true, selectedRoute: "HYBRID", reanchorStatus: "PROVIDER_ERROR", providerStatus: 429, providerError: { status: 429, code: "RESOURCE_EXHAUSTED" }, latencyMs: 1000, inputTokens: 100, outputTokens: 20 };
  const pass = { queryId: "Q007", mode: "ADAPTIVE_RULE_LLM", benchmarkValid: true, selectedRoute: "HYBRID", reanchorStatus: "PASS", latencyMs: 20, inputTokens: 10, outputTokens: 5 };

  const failObservation = buildRoutingObservation(factualFail);
  assert.strictEqual(failObservation.providerFailureObservation, false);
  assert.strictEqual(failObservation.groundingObservation, false);
  const failState = createRoutingState();
  applyRecordObservation(failState, factualFail);
  assert.strictEqual(failState.routes.HYBRID.providerFailureRate, 0);
  assert.strictEqual(failState.routes.HYBRID.groundingSuccessRate, 0);

  const timeoutObservation = buildRoutingObservation(providerTimeout);
  assert.strictEqual(timeoutObservation.providerFailureObservation, true);
  assert.strictEqual(timeoutObservation.groundingObservation, null);
  const timeoutState = createRoutingState();
  applyRecordObservation(timeoutState, providerTimeout);
  assert.strictEqual(timeoutState.routes.HYBRID.providerFailureRate, 1);
  assert.strictEqual(timeoutState.routes.HYBRID.groundingSuccessRate, null);

  const quotaState = createRoutingState();
  applyRecordObservation(quotaState, quota);
  assert.strictEqual(quotaState.routes.HYBRID.observations, 0);
  assert.strictEqual(quotaState.routes.HYBRID.providerFailureRate, 0);
  assert.strictEqual(quotaState.routes.HYBRID.groundingSuccessRate, null);

  const passState = createRoutingState();
  applyRecordObservation(passState, pass);
  assert.strictEqual(passState.routes.HYBRID.groundingSuccessRate, 1);
  console.log("provider/grounding observation tests passed");
})();

(() => {
  const provider503 = { queryId: "Q005", mode: "ADAPTIVE_RULE_LLM", selectedRoute: "HYBRID", providerError: { status: 503, code: "UNAVAILABLE" }, providerStatus: 503, reanchorStatus: "PROVIDER_ERROR", answer: "PROVIDER_ERROR", benchmarkAnswerValid: false, routingObservationValid: true, latencyMs: 100 };
  const recovered = { queryId: "Q005", mode: "ADAPTIVE_RULE_LLM", selectedRoute: "HYBRID", providerError: null, providerStatus: null, reanchorStatus: "PASS", answer: "grounded answer", groundTruthResolved: true, benchmarkAnswerValid: true, routingObservationValid: true, latencyMs: 80, inputTokens: 12, outputTokens: 8 };
  const factualFail = { queryId: "Q004", mode: "ADAPTIVE_RULE_LLM", selectedRoute: "HYBRID", reanchorStatus: "FAIL", answer: "answer with a wrong claim", groundTruthResolved: true, benchmarkAnswerValid: true, routingObservationValid: true, latencyMs: 70, inputTokens: 10, outputTokens: 6 };
  const quota = { queryId: "Q006", mode: "ADAPTIVE_RULE_LLM", selectedRoute: "HYBRID", providerError: { status: 429, code: "RESOURCE_EXHAUSTED" }, providerStatus: 429, reanchorStatus: "PROVIDER_ERROR", answer: "PROVIDER_ERROR", benchmarkAnswerValid: false, routingObservationValid: false, retryable: true };
  const unresolved = { queryId: "Q008", mode: "ADAPTIVE_RULE_LLM", selectedRoute: "HYBRID", groundTruthResolved: false, answer: "GROUND_TRUTH_UNAVAILABLE", benchmarkAnswerValid: false, routingObservationValid: true };
  const rows = [{ id: "Q004" }, { id: "Q005" }, { id: "Q006" }];

  assert.strictEqual(isRoutingObservationValid(provider503), true);
  assert.strictEqual(isBenchmarkAnswerValid(provider503), false);
  assert.strictEqual(isBenchmarkAnswerValid(recovered), true);
  assert.strictEqual(isBenchmarkAnswerValid(factualFail), true);
  assert.strictEqual(isRoutingObservationValid(quota), false);
  assert.strictEqual(isRoutingObservationValid(unresolved), false);

  const resumed = rebuildRoutingState([provider503, provider503, recovered, recovered, quota], rows, ["ADAPTIVE_RULE_LLM"]);
  assert.strictEqual(resumed.routes.HYBRID.observations, 2);
  assert.strictEqual(resumed.routes.HYBRID.providerFailureRate, 0.5);
  assert.strictEqual(resumed.routes.HYBRID.groundingSuccessRate, 1);

  const uninterrupted = createRoutingState();
  applyRecordObservation(uninterrupted, provider503);
  applyRecordObservation(uninterrupted, recovered);
  assert.deepStrictEqual(resumed.routes.HYBRID, uninterrupted.routes.HYBRID);

  const factualState = createRoutingState();
  applyRecordObservation(factualState, factualFail);
  assert.strictEqual(factualState.routes.HYBRID.providerFailureRate, 0);
  assert.strictEqual(factualState.routes.HYBRID.groundingSuccessRate, 0);

  const quotaState = createRoutingState();
  applyRecordObservation(quotaState, quota);
  assert.strictEqual(quotaState.routes.HYBRID.observations, 0);
  console.log("provider retry/benchmark validity tests passed");
})();

(async () => {
  const row = require("./retailqa/retailqa.json").find((item) => item.id === "Q004");
  const output = "./experiment/results/resume-quota-test.jsonl";
  fs.mkdirSync("./experiment/results", { recursive: true });
  fs.writeFileSync(output, `${JSON.stringify({ queryId: "Q004", mode: "ADAPTIVE_RULE_LLM", providerError: { status: 429, code: "RESOURCE_EXHAUSTED" }, providerStatus: 429, retryable: true, benchmarkValid: false })}\n`);
  const records = await runExperiment({ rows: [row], modes: ["ADAPTIVE_RULE_LLM"], resume: true, output, resolve: async () => ({ resolved: true, source: "test", value: [{ total_revenue: 1 }, { total_revenue: 2 }] }), llm: async () => ({ answer: "up", claims: [{ type: "trend", metric: "total_revenue", value: "increase" }] }) });
  assert.strictEqual(records.length, 1);
  assert.strictEqual(records[0].queryId, "Q004");
  assert.strictEqual(records[0].benchmarkValid, true);
  assert.strictEqual(fs.readFileSync(output, "utf8").trim().split(/\r?\n/).length, 2);
  console.log("resume quota retry test passed");
})().catch((error) => { console.error(error); process.exitCode = 1; });

(async () => {
  const row = require("./retailqa/retailqa.json").find((item) => item.id === "Q005");
  const output = "./experiment/results/provider-retry-test.jsonl";
  fs.mkdirSync("./experiment/results", { recursive: true });
  fs.writeFileSync(output, `${JSON.stringify({ queryId: "Q005", mode: "ADAPTIVE_RULE_LLM", selectedRoute: "HYBRID", providerError: { status: 503, code: "UNAVAILABLE" }, providerStatus: 503, reanchorStatus: "PROVIDER_ERROR", answer: "PROVIDER_ERROR", groundTruthResolved: true, routingObservationValid: true, benchmarkAnswerValid: false, benchmarkValid: false, latencyMs: 100 })}\n`);
  const records = await runExperiment({
    rows: [row],
    modes: ["ADAPTIVE_RULE_LLM"],
    resume: true,
    output,
    resolve: async () => ({ resolved: true, source: "test", value: 123 }),
    llm: async () => ({ answer: "123", claims: [{ type: "numeric", metric: row.groundTruth.metric, value: 123 }] }),
  });
  assert.strictEqual(records.length, 1);
  assert.strictEqual(records[0].benchmarkAnswerValid, true);
  assert.strictEqual(records[0].providerError, null);
  assert.deepStrictEqual(records[0].claims, [{ type: "numeric", metric: row.groundTruth.metric, value: 123 }]);
  assert.deepStrictEqual(records[0].claimsBeforeReanchor, records[0].claims);
  assert.strictEqual(records[0].answerBeforeReanchor, records[0].answerBeforeReanchoring);
  assert.strictEqual(records[0].answerAfterReanchor, records[0].answer);
  assert.ok(!JSON.stringify(records[0].claims).includes("SafeEvidence"));
  assert.strictEqual(records[0].routingStateBefore.observations, 1);
  assert.strictEqual(records[0].routingStateAfter.observations, 2);
  assert.strictEqual(fs.readFileSync(output, "utf8").trim().split(/\r?\n/).length, 2);
  console.log("provider failure recovery resume test passed");
})().catch((error) => { console.error(error); process.exitCode = 1; });
