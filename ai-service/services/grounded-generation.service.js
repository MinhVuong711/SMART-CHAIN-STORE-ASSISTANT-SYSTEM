const axios = require("axios");
const claimContract = require("./differential-masking.service");

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

const ADAPTER_PROFILE_FIELDS = ["question", "intent", "metrics", "aggregation", "timeRange", "timePolicy", "periods", "comparison"];
const SUMMARY_METRICS = new Set(["revenue", "total_revenue", "orders", "total_orders", "order_count", "customers", "customer_count"]);
const COMPARISON_PROFILE_METRICS = new Set(["revenue", "total_revenue", "orders", "total_orders", "order_count"]);
const COMPARISON_METRIC = /^(?:revenue|total_revenue|orders|total_orders|order_count)_\d{4}_\d{2}$/;
const COMPARISON_ROW_METRICS = new Set(["revenue", "total_revenue", "orders", "total_orders", "order_count"]);
const COMMENTARY_METRICS = new Set(["revenue_direction", "orders_direction", "buyers_direction", "average_order_value_direction", "cancelled_orders_direction", "product_units_direction"]);
const OBSERVATION_DIRECTIONS = new Set(["increase", "decrease", "stable"]);

function adapterPeriod(value) {
  if (typeof value === "string" && /^(?:\d{4}-\d{2}|\d{4}-\d{2}-\d{2})$/.test(value)) return value;
  return null;
}

// Only Module 5 task semantics cross this boundary. Authenticated user/access,
// history, store identifiers, route scores, filters and raw evidence rows stay
// in the trusted Node pipeline.
function projectAdapterPayload({ queryProfile = {}, routePlan = {}, safeEvidence = {}, claimContract: contract = {} }) {
  const intent = typeof queryProfile.intent === "string" ? queryProfile.intent : "";
  const isComparison = intent === "comparison";
  const isSummary = intent === "summary";
  const isTrend = intent === "trend";
  const isCommentary = intent === "commentary";
  const isInventory = intent === "inventory_analysis" && contract.taskType === "inventory_snapshot";
  const inventoryMetrics = new Set(["active_product_count", "zero_stock_product_count", "unknown_stock_product_count", "positive_stock_product_count", "negative_stock_product_count"]);
  const taskMetrics = isComparison ? COMPARISON_PROFILE_METRICS : isSummary ? SUMMARY_METRICS : isTrend ? new Set(["revenue"]) : isCommentary ? COMMENTARY_METRICS : isInventory ? inventoryMetrics : new Set();
  const metricsInEvidence = safeEvidence.metrics && typeof safeEvidence.metrics === "object" ? safeEvidence.metrics : {};
  const requestedClaimable = Array.isArray(contract.claimableMetrics) ? contract.claimableMetrics : [];
  const allowedMetric = (metric) => typeof metric === "string"
    && (isComparison ? (metric === "comparison" || COMPARISON_METRIC.test(metric)) : taskMetrics.has(metric));
  const projectedMetrics = {};
  for (const metric of requestedClaimable) {
    if (metric === "comparison" && isComparison && metricsInEvidence.comparison && typeof metricsInEvidence.comparison === "object") {
      const comparison = {};
      for (const [period, row] of Object.entries(metricsInEvidence.comparison)) {
        if (!adapterPeriod(period) || !row || typeof row !== "object") continue;
        const values = {};
        for (const [key, value] of Object.entries(row)) {
          if (COMPARISON_ROW_METRICS.has(key) && typeof value === "number" && Number.isFinite(value)) values[key] = value;
        }
        if (Object.keys(values).length) comparison[period] = values;
      }
      if (Object.keys(comparison).length) projectedMetrics.comparison = comparison;
      continue;
    }
    if (!allowedMetric(metric) || !Object.prototype.hasOwnProperty.call(metricsInEvidence, metric)) continue;
    const value = metricsInEvidence[metric];
    if (isTrend && metric === "revenue" && Array.isArray(value)) {
      const series = value.map((row) => ({ date: adapterPeriod(row?.date), revenue: row?.revenue }))
        .filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date || "") && typeof row.revenue === "number" && Number.isFinite(row.revenue))
        .sort((a, b) => a.date.localeCompare(b.date));
      if (series.length >= 2) projectedMetrics.revenue = series;
    } else if (typeof value === "number" && Number.isFinite(value)) projectedMetrics[metric] = value;
    else if (isCommentary && typeof value === "string" && OBSERVATION_DIRECTIONS.has(value)) projectedMetrics[metric] = value;
  }
  const claimableMetrics = requestedClaimable.filter((metric) => allowedMetric(metric) && Object.prototype.hasOwnProperty.call(projectedMetrics, metric));
  const query = {};
  for (const field of ADAPTER_PROFILE_FIELDS) {
    const value = queryProfile[field];
    if (field === "question" || field === "intent" || field === "aggregation" || field === "timeRange" || field === "timePolicy") {
      if (typeof value === "string") query[field] = value;
    } else if (field === "metrics" && Array.isArray(value)) {
      query.metrics = value.filter((metric) => typeof metric === "string" && taskMetrics.has(metric));
    } else if (field === "periods" && Array.isArray(value)) {
      query.periods = value.map(adapterPeriod).filter(Boolean);
    } else if (field === "comparison" && isComparison && value && typeof value === "object") {
      query.comparison = Object.fromEntries(["currentPeriod", "comparisonPeriod"].filter((key) => adapterPeriod(value[key])).map((key) => [key, value[key]]));
    }
  }
  const evidence = {
    ...(safeEvidence.status === "available" ? { status: "available" } : {}),
    ...(Array.isArray(safeEvidence.periods) ? { periods: safeEvidence.periods.map(adapterPeriod).filter(Boolean) } : {}),
    ...(Array.isArray(safeEvidence.period) ? { period: safeEvidence.period.map(adapterPeriod).filter(Boolean) } : typeof safeEvidence.period === "string" && adapterPeriod(safeEvidence.period) ? { period: safeEvidence.period } : {}),
    metrics: projectedMetrics,
  };
  const projectedContract = { claimableMetrics };
  if (Array.isArray(contract.requiredMetrics)) projectedContract.requiredMetrics = contract.requiredMetrics.filter((metric) => allowedMetric(metric));
  if (Array.isArray(contract.trendDirections)) projectedContract.trendDirections = contract.trendDirections.filter((value) => ["increase", "decrease", "stable"].includes(value));
  if (isCommentary) {
    projectedContract.taskType = "commentary";
    projectedContract.observationDirections = [...OBSERVATION_DIRECTIONS];
    const windows = contract.observationWindows && typeof contract.observationWindows === "object" ? contract.observationWindows : {};
    projectedContract.observationWindows = Object.fromEntries(claimableMetrics.filter((metric) => {
      const window = windows[metric]; return typeof window?.period === "string" && typeof window?.comparisonPeriod === "string";
    }).map((metric) => [metric, windows[metric]]));
  }
  if (isInventory) {
    projectedContract.taskType = "inventory_snapshot";
    projectedContract.snapshot = "current";
  }
  return { queryProfile: query, routePlan: { ...(typeof routePlan.route === "string" ? { route: routePlan.route } : {}) }, safeEvidence: evidence, claimContract: projectedContract };
}

function localConfig(env = process.env) {
  const baseUrl = String(env.LOCAL_LLM_BASE_URL || "http://127.0.0.1:11434").trim().replace(/\/$/, "");
  let parsed;
  try { parsed = new URL(baseUrl); } catch { throw localError("LOCAL_LLM_INVALID_URL", "LOCAL_LLM_BASE_URL is not a valid URL"); }
  const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw localError("LOCAL_LLM_INVALID_URL", "LOCAL_LLM_BASE_URL must use http or https");
  if (!localHosts.has(parsed.hostname)) throw localError("LOCAL_LLM_NON_LOCAL_HOST", "LOCAL_LLM_BASE_URL must point to localhost");
  const model = String(env.LOCAL_LLM_MODEL || "").trim();
  if (!model) throw localError("LOCAL_LLM_MODEL_MISSING", "LOCAL_LLM_MODEL is required");
  const timeoutMs = Number(env.LOCAL_LLM_TIMEOUT_MS || 60000);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw localError("LOCAL_LLM_INVALID_TIMEOUT", "LOCAL_LLM_TIMEOUT_MS must be positive");
  const openAiCompatible = parsed.pathname.replace(/\/$/, "").endsWith("/v1");
  return { baseUrl, model, timeoutMs, openAiCompatible, signature: `local:${model}` };
}
function adapterConfig(env = process.env) {
  const baseUrl = String(env.LOCAL_ADAPTER_URL || "http://127.0.0.1:8011").replace(/\/$/, "");
  const timeoutMs = Number(env.LOCAL_ADAPTER_TIMEOUT_MS || 30000);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw localError("LOCAL_ADAPTER_INVALID_TIMEOUT", "LOCAL_ADAPTER_TIMEOUT_MS must be positive");
  try { const parsed = new URL(baseUrl); if (!['http:','https:'].includes(parsed.protocol)) throw new Error(); } catch { throw localError("LOCAL_ADAPTER_INVALID_URL", "LOCAL_ADAPTER_URL is not a valid URL"); }
  const model = String(env.LOCAL_ADAPTER_MODEL || "").trim() || null;
  return { baseUrl, timeoutMs, model, signature: `local-adapter:${model || "unknown-model"}` };
}
async function callLocalAdapter({ queryProfile, routePlan, safeEvidence, claimContract: claimContractInput, signal }) {
  const config = adapterConfig(); const started = Date.now();
  try {
    const payload = projectAdapterPayload({ queryProfile, routePlan, safeEvidence, claimContract: claimContractInput });
    const response = await axios.post(`${config.baseUrl}/generate`, payload, { timeout: config.timeoutMs, signal, headers: { "Content-Type": "application/json" } });
    const normalized = claimContract.normalizeStructured(response.data, claimContractInput?.claimableMetrics || []);
    return { ...normalized, provider: "local_qwen_adapter", model: config.model, experimentConfigSignature: config.signature, latencyMs: Date.now() - started, usageMetadata: response.data.usageMetadata || null, _usageMetadata: response.data.usageMetadata || null };
  } catch (error) {
    const wrapped = localError(error.code === "ECONNABORTED" ? "LOCAL_ADAPTER_TIMEOUT" : (error.response?.data?.error || error.code || "LOCAL_ADAPTER_REQUEST_ERROR"), error.response?.data?.message || "Local Qwen adapter unavailable", { status: error.response?.status || null, timeout: error.code === "ECONNABORTED", retryable: true });
    wrapped.providerMeta.provider = "local_qwen_adapter"; wrapped.providerMeta.model = config.model; wrapped.providerMeta.experimentConfigSignature = config.signature; throw wrapped;
  }
}

function localError(code, message, meta = {}) {
  const error = new Error(message);
  error.providerError = true;
  error.providerMeta = { provider: "local", providerStatus: meta.status ?? null, providerErrorCode: code, providerErrorType: meta.type || "LOCAL_PROVIDER_ERROR", providerErrorMessage: message, timeout: Boolean(meta.timeout), retryable: Boolean(meta.retryable), ...meta, code, type: meta.type || "LOCAL_PROVIDER_ERROR", message };
  return error;
}

function stripJsonFence(value) {
  const text = String(value || "").trim();
  const match = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : text;
}
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.6-flash";

const schemaFor = (claimableMetrics) => claimContract.schemaFor(claimableMetrics, false);

function redactProviderMessage(value) {
  return String(value || "provider error")
    .replace(/AIza[0-9A-Za-z_-]+/g, "AIza[REDACTED]")
    .replace(/key_[A-Za-z0-9*_-]+/gi, "key_[REDACTED]")
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]");
}

function providerMeta(error, context = {}) {
  const body = error?.response?.data || {};
  const upstream = body.error || {};
  const status = error?.response?.status ?? context.status ?? null;
  const timeout = context.timeout ?? ["ECONNABORTED", "ETIMEDOUT"].includes(error?.code);
  const network = ["ECONNRESET", "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED"].includes(error?.code);
  const type = context.providerErrorType || upstream.type || (timeout ? "TIMEOUT" : network ? "NETWORK_ERROR" : "GEMINI_ERROR");
  const code = context.providerErrorCode || upstream.status || upstream.code || error?.code || "UNKNOWN";
  const retryable = context.retryable ?? (status === 429 || [500, 502, 503, 504].includes(status) || timeout || network || ["STRUCTURED_PARSE_ERROR", "EMPTY_RESPONSE", "EMPTY_CANDIDATE", "SCHEMA_VALIDATION_ERROR"].includes(type));
  return { provider: "gemini", providerStatus: status, providerErrorCode: code, providerErrorType: type, providerErrorMessage: redactProviderMessage(context.providerErrorMessage || upstream.message || error?.message || "provider error"), timeout: Boolean(timeout), finishReason: context.finishReason ?? null, safetyBlockReason: context.safetyBlockReason || body.promptFeedback?.blockReason || null, retryable: Boolean(retryable), status, code, type, message: redactProviderMessage(context.providerErrorMessage || upstream.message || error?.message), attempt: context.attempt ?? null };
}

function attachProviderMeta(error, context = {}) {
  error.providerMeta = providerMeta(error, context);
  error.providerError = true;
  console.error(JSON.stringify({ event: "gemini_provider_error", ...error.providerMeta }));
  return error;
}

function waitForRetry(delay, signal) {
  if (!signal) return new Promise((resolve) => setTimeout(resolve, delay));
  return new Promise((resolve, reject) => { const timer = setTimeout(resolve, delay); const abort = () => { clearTimeout(timer); reject(new axios.CanceledError("Request canceled")); }; signal.addEventListener("abort", abort, { once: true }); });
}

async function callGemini(systemPrompt, userMessage, claimableMetrics = [], options = {}) {
  if (!GEMINI_API_KEY || !GEMINI_API_KEY.trim()) throw attachProviderMeta(new Error("GEMINI_API_KEY is not configured"), { providerErrorType: "AUTH_CONFIG_ERROR", providerErrorCode: "MISSING_API_KEY", retryable: false });
  const backoff = [1000, 2000, 4000]; let response;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      response = await axios.post(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, { contents: [{ parts: [{ text: `${systemPrompt}\n\nCâu hỏi: ${userMessage}` }] }], generationConfig: { maxOutputTokens: 4096, temperature: 0.7, responseMimeType: "application/json", responseSchema: claimContract.schemaFor(claimableMetrics, true), thinkingConfig: { thinkingLevel: "minimal" } } }, { headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY.trim() }, timeout: 15000, signal: options.signal });
      break;
    } catch (error) {
      if (options.signal?.aborted || axios.isCancel(error)) throw error;
      const meta = providerMeta(error, { attempt: attempt + 1 });
      if (meta.providerStatus !== 429 && meta.retryable && attempt < 3) { await waitForRetry(backoff[Math.min(attempt, 2)] + Math.floor(Math.random() * 200), options.signal); continue; }
      error.providerMeta = { ...meta, attempt: attempt + 1 }; error.providerError = true; console.error(JSON.stringify({ event: "gemini_provider_error", ...error.providerMeta })); throw error;
    }
  }
  const candidate = response.data.candidates?.[0]; const finishReason = candidate?.finishReason || null; const block = response.data.promptFeedback?.blockReason || null;
  if (!candidate || block) throw attachProviderMeta(new Error(block ? `Gemini safety block: ${block}` : "Gemini generation returned no candidate"), { status: response.status, providerErrorType: block ? "SAFETY_BLOCK" : "EMPTY_CANDIDATE", providerErrorCode: block || "NO_CANDIDATE", finishReason, safetyBlockReason: block });
  if (finishReason === "MAX_TOKENS") throw attachProviderMeta(new Error("Gemini generation stopped at MAX_TOKENS"), { status: response.status, providerErrorType: "MAX_TOKENS", providerErrorCode: "MAX_TOKENS", finishReason });
  const text = candidate.content?.parts?.[0]?.text;
  if (typeof text !== "string" || !text.trim()) throw attachProviderMeta(new Error("Gemini response candidate has no text"), { status: response.status, providerErrorType: "EMPTY_RESPONSE", providerErrorCode: "EMPTY_RESPONSE", finishReason });
  let parsed; try { parsed = JSON.parse(text); } catch (error) { throw attachProviderMeta(new Error(`Invalid Gemini JSON: ${error.message}`), { status: response.status, providerErrorType: "STRUCTURED_PARSE_ERROR", providerErrorCode: "INVALID_JSON", finishReason }); }
  try { parsed = claimContract.normalizeStructured(parsed, claimableMetrics); } catch (error) { throw attachProviderMeta(error, { status: response.status, providerErrorType: "SCHEMA_VALIDATION_ERROR", providerErrorCode: "INVALID_STRUCTURED_OUTPUT", finishReason }); }
  return { ...parsed, provider: "gemini", model: GEMINI_MODEL, usageMetadata: response.data.usageMetadata || null, _usageMetadata: response.data.usageMetadata || null, _finishReason: finishReason };
}

function normalizeStructured(parsed, claimableMetrics, usageMetadata = null) {
  const normalized = claimContract.normalizeStructured(parsed, claimableMetrics);
  return { answer: normalized.answer, claims: normalized.claims, usageMetadata, _usageMetadata: usageMetadata };
}

async function callOpenAI(systemPrompt, userMessage, claimableMetrics = [], options = {}) {
  if (!OPENAI_API_KEY || OPENAI_API_KEY === "your_openai_api_key") throw new Error("OPENAI_API_KEY is not configured");
  try {
    const response = await axios.post("https://api.openai.com/v1/responses", {
      model: OPENAI_MODEL,
      instructions: systemPrompt,
      input: userMessage,
      max_output_tokens: 4096,
      text: { format: { type: "json_schema", name: "sisd_answer", strict: true, schema: schemaFor(claimableMetrics) } },
    }, { headers: { Authorization: `Bearer ${OPENAI_API_KEY.trim()}`, "Content-Type": "application/json" }, timeout: 30000, signal: options.signal });
    const text = response.data.output_text || response.data.output?.flatMap((item) => item.content || []).find((item) => item.type === "output_text")?.text;
    const parsed = JSON.parse(text);
    const usage = response.data.usage ? { promptTokenCount: response.data.usage.input_tokens ?? null, candidatesTokenCount: response.data.usage.output_tokens ?? null, totalTokenCount: response.data.usage.total_tokens ?? null } : null;
    return normalizeStructured(parsed, claimableMetrics, usage);
  } catch (error) {
    if (options.signal?.aborted || axios.isCancel(error)) throw error;
    if (error.response) {
      const wrapped = new Error("OpenAI provider error");
      wrapped.providerError = true;
      const rawMessage = error.response.data?.error?.message || "provider error";
      const safeMessage = String(rawMessage).replace(/key_[A-Za-z0-9*_-]+/gi, "key_[REDACTED]");
      const upstream = error.response.data?.error || {};
      wrapped.providerMeta = { status: error.response.status, type: upstream.type || "OPENAI_ERROR", code: upstream.code || "OPENAI_ERROR", param: upstream.param || null, message: safeMessage, attempt: 1 };
      throw wrapped;
    }
    throw error;
  }
}

async function callLocal(systemPrompt, userMessage, claimableMetrics = [], options = {}) {
  const config = localConfig();
  const started = Date.now();
  const payload = config.openAiCompatible
    ? {
      model: config.model,
      messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userMessage }],
      temperature: 0,
      response_format: { type: "json_object" },
    }
    : {
      model: config.model,
      messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userMessage }],
      stream: false,
      format: claimContract.schemaFor(claimableMetrics, false),
      options: { temperature: 0 },
    };
  const endpoint = config.openAiCompatible ? `${config.baseUrl}/chat/completions` : `${config.baseUrl}/api/chat`;
  let response;
  try {
    response = await axios.post(endpoint, payload, { headers: { "Content-Type": "application/json" }, timeout: config.timeoutMs, signal: options.signal });
  } catch (error) {
    if (options.signal?.aborted || axios.isCancel(error)) throw error;
    const status = error.response?.status ?? null;
    const timeout = error.code === "ECONNABORTED" || error.code === "ETIMEDOUT";
    throw localError(timeout ? "LOCAL_LLM_TIMEOUT" : (error.code || "LOCAL_LLM_REQUEST_ERROR"), timeout ? "Local LLM request timed out" : "Local LLM request failed", { status, timeout, retryable: timeout || status >= 500 });
  }
  const body = response.data || {};
  const content = body.message?.content || body.choices?.[0]?.message?.content || body.response || body.output_text || (typeof body === "string" ? body : null);
  if (typeof content !== "string" || !content.trim()) throw localError("LOCAL_LLM_EMPTY_RESPONSE", "Local LLM returned no response", { status: response.status, retryable: true });
  let parsed;
  try { parsed = JSON.parse(stripJsonFence(content)); } catch (error) { throw localError("LOCAL_LLM_INVALID_JSON", "Local LLM returned malformed JSON", { status: response.status, type: "STRUCTURED_PARSE_ERROR", retryable: true }); }
  let normalized;
  try { normalized = claimContract.normalizeStructured(parsed, claimableMetrics); } catch (error) { throw localError("LOCAL_LLM_SCHEMA_VALIDATION_ERROR", error.message, { status: response.status, type: "SCHEMA_VALIDATION_ERROR", retryable: true }); }
  const usage = body.usage ? { promptTokenCount: body.usage.prompt_tokens ?? null, candidatesTokenCount: body.usage.completion_tokens ?? null, totalTokenCount: body.usage.total_tokens ?? null } : {
    promptTokenCount: body.prompt_eval_count ?? null,
    candidatesTokenCount: body.eval_count ?? null,
    totalTokenCount: (body.prompt_eval_count != null && body.eval_count != null) ? body.prompt_eval_count + body.eval_count : null,
  };
  return { text: content, answer: normalized.answer, claims: normalized.claims, inputTokens: usage.promptTokenCount, outputTokens: usage.candidatesTokenCount, model: config.model, provider: "local", latencyMs: Date.now() - started, usageMetadata: usage, _usageMetadata: usage, experimentConfigSignature: config.signature };
}

async function callLLM(systemPrompt, userMessage, claimableMetrics = [], options = {}) {
  const provider = (process.env.LLM_PROVIDER || "gemini").toLowerCase();
  if (provider === "local_qwen_adapter" || provider === "local-adapter") return callLocalAdapter(options);
  if (provider === "openai") return callOpenAI(systemPrompt, userMessage, claimableMetrics, options);
  if (provider === "local" || provider === "local_llm") return callLocal(systemPrompt, userMessage, claimableMetrics, options);
  return callGemini(systemPrompt, userMessage, claimableMetrics, options);
}

function buildPrompt({ safeEvidence, claimableMetrics = [], route, question, claimContract = {} }) {
  if (claimContract.taskType === "inventory_snapshot") {
    return `Return JSON with a non-empty answer and exactly one numeric claim for each required metric: ${claimContract.requiredMetrics.join(", ")}. Copy values from SafeEvidence exactly. Use only current snapshot facts; distinguish stock=0, stock=NULL/unknown, stock>0, and stock<0 (negative values require verification). Do not infer low/high stock, trends, causes, or recommendations. Never treat NULL as zero. Question: ${question || ""}\nSafeEvidence: ${JSON.stringify(safeEvidence)}\nClaimContract: ${JSON.stringify(claimContract)}`;
  }
  if (claimContract.taskType === "commentary") {
    return `Return JSON with a non-empty answer and observation claims only. Use only metrics ${claimableMetrics.join(", ")}. Each claim value must equal SafeEvidence.metrics and its period/comparisonPeriod must equal ClaimContract.observationWindows. Write only clauses in the form metric label plus increase/decrease/stable direction; include no numbers, dates, causes, recommendations, or extra facts. Do not infer causation. Question: ${question || ""}\nSafeEvidence: ${JSON.stringify(safeEvidence)}\nClaimContract: ${JSON.stringify(claimContract)}`;
  }
  return `Answer only from SafeEvidence. Return JSON with answer and claims. Claims use only canonical metrics: ${claimableMetrics.join(", ")}. Trend values must be increase, decrease, or stable. Route: ${route || "LLM_ASSISTED"}. Question: ${question || ""}\nSafeEvidence:\n${JSON.stringify(safeEvidence)}`;
}

function formatVietnameseNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(number);
}

function normalizePresentation(answer, claims = []) {
  let text = String(answer || "");
  const labels = { revenue: "doanh thu", total_revenue: "doanh thu", total_orders: "số đơn hàng", order_count: "số đơn hàng", orders: "số đơn hàng", customer_count: "số khách hàng", customers: "số khách hàng" };
  for (const claim of claims) {
    if (!claim || !labels[claim.metric]) continue;
    text = text.replace(new RegExp(`\\b${claim.metric}\\b`, "gi"), labels[claim.metric]);
    const formatted = formatVietnameseNumber(claim.value);
    if (formatted && String(claim.value) !== formatted) text = text.replace(new RegExp(String(claim.value).replace(".", "\\."), "g"), formatted);
  }
  return text;
}

function fallbackPeriod(queryProfile, safeEvidence) {
  return queryProfile?.timeRange || safeEvidence?.period || "kỳ dữ liệu hiện có";
}

/* A provider failure must still produce a useful, evidence-only answer.  This
 * deliberately lives next to generation: it is not an LLM retry and it never
 * invents a metric that is absent from both SafeEvidence and the contract. */
function deterministicGroundedFallback({ queryProfile = {}, safeEvidence = {}, claimContract = {}, error }) {
  const metrics = safeEvidence?.metrics && typeof safeEvidence.metrics === "object" ? safeEvidence.metrics : {};
  const allowed = new Set(Array.isArray(claimContract?.claimableMetrics) ? claimContract.claimableMetrics : []);
  const claims = [];
  const period = fallbackPeriod(queryProfile, safeEvidence);
  const addNumeric = (metric, label) => {
    if (!allowed.has(metric) || metrics[metric] === undefined) return null;
    const value = Number(metrics[metric]);
    if (!Number.isFinite(value)) return null;
    claims.push({ type: "numeric", metric, value });
    return `${label} ${formatVietnameseNumber(value)}`;
  };
  const intent = String(queryProfile.intent || "summary").toLowerCase();
  const parts = [];
  if (intent === "comparison" && metrics.comparison && typeof metrics.comparison === "object") {
    const periods = Object.entries(metrics.comparison);
    if (periods.length >= 2) {
      const rendered = periods.slice(0, 2).map(([p, row]) => {
        const metric = queryProfile.metrics?.some((name) => ["orders", "order_count", "total_orders"].includes(name)) ? "total_orders" : "total_revenue";
        const periodKey = String(p).replace(/[^0-9a-z]+/gi, "_").replace(/^_+|_+$/g, "").toLowerCase();
        const claimMetric = `${metric}_${periodKey}`;
        const value = Number(metrics[claimMetric] ?? row?.[metric] ?? (metric === "total_revenue" ? row?.revenue : row?.order_count));
        if (!allowed.has(claimMetric) || metrics[claimMetric] === undefined) return null;
        if (!Number.isFinite(value)) return null;
        claims.push({ type: "numeric", metric: claimMetric, value });
        return { period: p, value, metric };
      }).filter(Boolean);
      if (rendered.length >= 2) {
        const delta = rendered[1].value - rendered[0].value;
        const pct = rendered[0].value ? Math.abs(delta) / rendered[0].value * 100 : null;
        const fmt = formatVietnameseNumber;
        return {
          answer: `Doanh thu tháng ${rendered[0].period} là ${fmt(rendered[0].value)} VNĐ; tháng ${rendered[1].period} là ${fmt(rendered[1].value)} VNĐ. Chênh lệch ${fmt(Math.abs(delta))} VNĐ, ${delta >= 0 ? "tăng" : "giảm"}${pct === null ? "" : ` ${fmt(pct)}%`}.`,
          claims, _fallback: true, provider: "deterministic_grounded_fallback", status: "fallback",
        };
      }
    }
  }
  if (intent === "trend") {
    const series = Array.isArray(metrics.revenue) ? metrics.revenue : [];
    const points = series.map((row) => ({ date: String(row?.date || "").slice(0, 10), value: Number(row?.revenue) }))
      .filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date) && Number.isFinite(row.value))
      .sort((a, b) => a.date.localeCompare(b.date));
    if (allowed.has("revenue") && points.length >= 2 && new Set(points.map((row) => row.date)).size >= 2) {
      const first = points[0], last = points.at(-1), delta = last.value - first.value;
      const direction = delta > 0 ? "increase" : delta < 0 ? "decrease" : "stable";
      const wording = direction === "increase" ? "t\u0103ng" : direction === "decrease" ? "gi\u1ea3m" : "\u1ed5n \u0111\u1ecbnh";
      return {
        answer: "Doanh thu ng\u00e0y " + first.date + " l\u00e0 " + formatVietnameseNumber(first.value) + "; ng\u00e0y " + last.date + " l\u00e0 " + formatVietnameseNumber(last.value) + ". Xu h\u01b0\u1edbng " + wording + " trong kho\u1ea3ng d\u1eef li\u1ec7u n\u00e0y.",
        claims: [{ type: "trend", metric: "revenue", direction }], _fallback: true,
        provider: "deterministic_grounded_fallback", status: "fallback",
      };
    }
  }
  if (["revenue", "revenue_daily", "summary", "comparison", "trend"].includes(intent)) {
    const revenue = addNumeric("revenue", "doanh thu") || addNumeric("total_revenue", "doanh thu");
    if (revenue) parts.push(`${revenue} VND`);
  }
  if (["orders", "summary", "comparison"].includes(intent)) {
    const orders = addNumeric("orders", "số đơn hàng") || addNumeric("total_orders", "số đơn hàng") || addNumeric("order_count", "số đơn hàng");
    if (orders) parts.push(orders);
  }
  if (["customers", "summary", "comparison", "customer_history"].includes(intent)) {
    const customers = addNumeric("customers", "số khách hàng") || addNumeric("customer_count", "số khách hàng");
    if (customers) parts.push(customers);
  }
  if (intent === "top_products" || intent === "ranking") {
    const rows = Array.isArray(safeEvidence.records) ? safeEvidence.records.slice(0, 5) : [];
    const metric = ["order_count", "total_orders", "revenue", "total_revenue"].find((key) => allowed.has(key));
    if (metric && rows.length) {
      const label = rows.map((row) => row.name || row.product_name || row.id).filter(Boolean);
      if (label.length) { claims.push({ type: "ranking", metric, value: label.join(", ") }); parts.push(`sản phẩm nổi bật: ${label.join(", ")}`); }
    }
  }
  const answer = parts.length
    ? `Theo dữ liệu đã được xác minh trong ${period}, ${parts.join("; ")}.`
    : "Hiện chưa có đủ dữ liệu đã được xác minh để trả lời câu hỏi này. Vui lòng nêu rõ khoảng thời gian hoặc chỉ số cần xem.";
  return { answer, claims, _fallback: true, provider: "deterministic_grounded_fallback", status: "fallback", adapterError: redactProviderMessage(error?.providerMeta?.message || error?.message || "provider unavailable") };
}

async function generate({ question, route, routePlan, queryProfile, safeEvidence, claimableMetrics = [], claimContract: claimContractInput, signal, draftInput }) {
  if (draftInput !== undefined && draftInput !== null) return { status: "ok", response: typeof draftInput === "string" ? JSON.parse(draftInput) : draftInput, metadata: { mode: "fixture" } };
  if (route === "RULE") return { status: "bypass", reason: "RULE_ROUTE_NO_LLM" };
  const provider = String(process.env.LLM_PROVIDER || "").trim().toLowerCase();
  if (["commentary", "inventory_snapshot"].includes(claimContractInput?.taskType) && !["local_qwen_adapter", "local-adapter"].includes(provider)) {
    return { status: "error", reason: `${claimContractInput.taskType.toUpperCase()}_REQUIRES_LOCAL_ADAPTER`, response: null, metadata: { provider: "not_called" } };
  }
  try { const options = { signal, queryProfile, routePlan, safeEvidence, claimContract: claimContractInput || { claimableMetrics } }; const response = await callLLM(buildPrompt({ safeEvidence, claimableMetrics, route, question, claimContract: options.claimContract }), question, claimableMetrics, options); response.answer = normalizePresentation(response.answer, response.claims); return { status: "ok", response, metadata: { provider: response.provider, model: response.model, usageMetadata: response._usageMetadata || response.usageMetadata || null } }; } catch (error) {
    const fallback = deterministicGroundedFallback({ queryProfile, safeEvidence, claimContract: claimContractInput || { claimableMetrics }, error });
    return { status: "ok", response: fallback, metadata: { provider: "deterministic_grounded_fallback", status: "fallback", fallback: true, providerFailureCode: typeof (error?.providerMeta?.providerErrorCode || error?.providerMeta?.code || error?.code) === "string" ? (error.providerMeta?.providerErrorCode || error.providerMeta?.code || error.code) : null, providerFailureType: typeof (error?.providerMeta?.providerErrorType || error?.providerMeta?.type) === "string" ? (error.providerMeta?.providerErrorType || error.providerMeta?.type) : null, adapterError: redactProviderMessage(error?.providerMeta?.providerErrorMessage || error?.providerMeta?.message || error?.message || "provider unavailable") } };
  }
}

async function generateDraft({ queryProfile, routePlan, safeEvidence, claimContract, draftInput, signal }) {
  return generate({ question: queryProfile?.question, queryProfile, routePlan, route: routePlan?.route, safeEvidence, claimableMetrics: claimContract?.claimableMetrics || [], claimContract: claimContract, draftInput, signal });
}

const COMMENT_SYSTEM = "Bạn là trợ lý của một cửa hàng bán lẻ. Chỉ dựa vào SỐ LIỆU, viết đúng MỘT câu tiếng Việt ngắn nhận xét để trả lời CÂU HỎI. Giữ đúng chiều tăng hay giảm như SỐ LIỆU. Không khuyên, không viết con số, không nói về điều SỐ LIỆU không nhắc tới.";
// Keep the first sentence and drop the labels the model likes to put in front of it.
const firstSentence = (text) => String(text || "").replace(/\s+/g, " ").replace(/^[\s\-•*"]*(?:(?:câu\s*\d+|nhận xét|trả lời)\s*:\s*)*/i, "").split(/(?<=[.!?])\s+/)[0].trim();
const commentCache = new Map();
// Only a model on this machine is asked: no store data goes to an outside service.
async function generateComment({ question, facts, signal }) {
  const provider = String(process.env.LLM_PROVIDER || "").trim().toLowerCase();
  if (!["local", "local_llm"].includes(provider) || !facts?.length) return { status: "skipped", reason: "NO_LOCAL_MODEL" };
  const started = Date.now();
  try {
    const config = localConfig();
    const user = `SỐ LIỆU:\n- ${facts.join("\n- ")}\nCÂU HỎI: ${question}`;
    const key = `${config.model}\n${user}`;
    if (commentCache.has(key)) return { status: "ok", text: commentCache.get(key), provider: "local", cached: true, latencyMs: 0 };
    const messages = [{ role: "system", content: COMMENT_SYSTEM }, { role: "user", content: user }];
    const payload = config.openAiCompatible
      ? { model: config.model, messages, temperature: 0.2, max_tokens: 70 }
      : { model: config.model, messages, stream: false, keep_alive: "30m", options: { temperature: 0.2, num_predict: 70, num_ctx: 1024 } };
    const endpoint = config.openAiCompatible ? `${config.baseUrl}/chat/completions` : `${config.baseUrl}/api/chat`;
    const timeout = Number(process.env.LOCAL_LLM_COMMENT_TIMEOUT_MS || 25000);
    const response = await axios.post(endpoint, payload, { headers: { "Content-Type": "application/json" }, timeout, signal });
    const text = firstSentence(config.openAiCompatible ? response.data?.choices?.[0]?.message?.content : response.data?.message?.content);
    if (!text) return { status: "error", reason: "LOCAL_LLM_EMPTY_RESPONSE", latencyMs: Date.now() - started };
    if (commentCache.size >= 200) commentCache.delete(commentCache.keys().next().value);
    commentCache.set(key, text);
    return { status: "ok", text, provider: "local", latencyMs: Date.now() - started };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: "error", reason: error.code || "LOCAL_LLM_REQUEST_ERROR", latencyMs: Date.now() - started };
  }
}

// The local model picks which supported question was meant. Only the question is sent.
async function chooseIntent({ question, menu, signal }) {
  const provider = String(process.env.LLM_PROVIDER || "").trim().toLowerCase();
  if (!["local", "local_llm"].includes(provider)) return null;
  try {
    const config = localConfig();
    if (config.openAiCompatible) return null;
    const system = `Bạn xếp câu hỏi của người bán hàng vào đúng một mục. Chỉ trả lời bằng số của mục. Nếu câu hỏi cần thứ không có trong các mục (giờ giấc, ảnh, máy móc, chuyện riêng, cách dùng phần mềm) thì trả lời 0.\n0. không thuộc mục nào\n${menu.map((item, i) => `${i + 1}. ${item.question} (${item.hint})`).join("\n")}`;
    const model = process.env.LOCAL_LLM_INTENT_MODEL || "qwen2.5:3b-instruct";
    const response = await axios.post(`${config.baseUrl}/api/chat`, { model, stream: false, keep_alive: "30m", options: { temperature: 0, num_predict: 4, num_ctx: 2048 }, messages: [{ role: "system", content: system }, { role: "user", content: question }] }, { timeout: Number(process.env.LOCAL_LLM_INTENT_TIMEOUT_MS || 15000), signal });
    const number = Number(String(response.data?.message?.content || "").match(/\d+/)?.[0] || 0);
    return menu[number - 1]?.id || null;
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  }
}

module.exports = { chooseIntent, generateComment, generate, generateDraft, callLLM, callGemini, callOpenAI, callLocal, localConfig, normalizeStructured, schemaFor, stripJsonFence, providerMeta, buildProviderMeta: providerMeta, redactProviderMessage, deterministicGroundedFallback, normalizePresentation, projectAdapterPayload };
