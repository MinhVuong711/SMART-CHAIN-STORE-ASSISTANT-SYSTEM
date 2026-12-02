const axios = require("axios");
const claimContract = require("./claim-contract.service");

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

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

const schemaFor = (claimableMetrics) => claimContract.schemaFor(claimableMetrics, false);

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
  if (provider === "openai") return callOpenAI(systemPrompt, userMessage, claimableMetrics, options);
  if (provider === "local" || provider === "local_llm") return callLocal(systemPrompt, userMessage, claimableMetrics, options);
  const { callGemini } = require("./ai.service");
  return callGemini(systemPrompt, userMessage, claimableMetrics, options);
}

module.exports = { callLLM, callOpenAI, callLocal, localConfig, normalizeStructured, schemaFor, stripJsonFence };
