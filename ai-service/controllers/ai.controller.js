const service = require("../services/ai.service");
const { TREND_INSTRUCTION } = require("../services/differential-masking.service");
const axios = require("axios");

function isLoopback(hostname) {
  return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(String(hostname || "").toLowerCase());
}

exports.getExperimentReadiness = ({ adapterReachable = null, adapterStatus = null } = {}) => {
  const provider = String(process.env.LLM_PROVIDER || "gemini").trim().toLowerCase();
  if (["local_qwen_adapter", "local-adapter"].includes(provider)) {
    let endpoint = null;
    try { endpoint = new URL(process.env.LOCAL_ADAPTER_URL || "http://127.0.0.1:8011"); } catch (_) {}
    const localEndpoint = Boolean(endpoint && isLoopback(endpoint.hostname));
    const ready = localEndpoint && adapterReachable === true && adapterStatus === "ok";
    return {
      status: ready ? "ok" : "not_ready",
      ready,
      experimentMode: process.env.EXPERIMENT_MODE === "true",
      provider: "local_qwen_adapter",
      model: process.env.LOCAL_ADAPTER_MODEL || null,
      modelStatus: process.env.LOCAL_ADAPTER_MODEL ? "configured_not_independently_verified" : "unknown_not_reported_by_adapter",
      execution: localEndpoint ? "local" : "unverified",
      endpointHost: endpoint?.hostname || null,
      endpointPort: endpoint?.port || (endpoint?.protocol === "https:" ? "443" : "80"),
      adapterReachable,
      adapterStatus,
      maxAttempts: 1,
    };
  }

  const model = provider === "local" || provider === "local_llm"
    ? (process.env.LOCAL_LLM_MODEL || null)
    : provider === "openai"
      ? (process.env.OPENAI_MODEL || null)
      : (process.env.GEMINI_MODEL || null);
  const configuredAttempts = Number(process.env.EXPERIMENT_LLM_MAX_ATTEMPTS);
  const maxAttempts = Number.isFinite(configuredAttempts) ? Math.max(1, Math.floor(configuredAttempts)) : 2;
  const experimentMode = process.env.EXPERIMENT_MODE === "true";
  const execution = provider === "local" || provider === "local_llm" ? "local" : "external";
  const ready = experimentMode && provider === "local" && Boolean(process.env.LOCAL_LLM_BASE_URL) && Boolean(model) && maxAttempts === 1;
  return { status: ready ? "ok" : "not_ready", ready, experimentMode, provider, model, maxAttempts, execution };
};

exports.experimentHealth = (req, res) => {
  const provider = String(process.env.LLM_PROVIDER || "gemini").trim().toLowerCase();
  if (["local_qwen_adapter", "local-adapter"].includes(provider)) {
    let endpoint;
    try { endpoint = new URL(process.env.LOCAL_ADAPTER_URL || "http://127.0.0.1:8011"); } catch (_) {}
    if (!endpoint || !isLoopback(endpoint.hostname)) {
      const readiness = exports.getExperimentReadiness();
      return res.status(503).json(readiness);
    }
    const baseUrl = `${endpoint.protocol}//${endpoint.host}${endpoint.pathname.replace(/\/$/, "")}`;
    return axios.get(`${baseUrl}/health`, { timeout: 1500 }).then((response) => {
      const adapterStatus = response.data?.status === "ok" ? "ok" : "not_ok";
      const readiness = exports.getExperimentReadiness({ adapterReachable: response.status === 200 && adapterStatus === "ok", adapterStatus });
      return res.status(readiness.ready ? 200 : 503).json(readiness);
    }).catch(() => {
      const readiness = exports.getExperimentReadiness({ adapterReachable: false, adapterStatus: "unreachable" });
      return res.status(503).json(readiness);
    });
  }
  const readiness = exports.getExperimentReadiness();
  return res.status(readiness.ready ? 200 : 503).json(readiness);
};

exports.ask = async (req, res) => {
  const abortController = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) abortController.abort();
  });

  try {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { question, store_id, store_ids: requestedStoreIds, conversationHistory = [] } = req.body;

    // validate
    if (typeof question !== "string" || question.trim() === "") {
      return res.status(400).json({ error: "Question is required" });
    }
    const normalizedConversationHistory = Array.isArray(conversationHistory)
      ? conversationHistory.slice(-20)
      : [];

    const role = String(req.user.role || "").toLowerCase();
    if (role === "staff") return res.status(403).json({ error: "Tài khoản Staff không có quyền sử dụng Trợ lý AI." });
    const assignedStoreId = Number(req.user.store_id);
    const access = role === "admin"
      ? { role: "admin", allowAI: true, scope: "ALL_STORES", allowedStoreIds: [], allowCrossStore: true }
      : { role: "manager", allowAI: true, scope: "ASSIGNED_STORE_ONLY", allowedStoreIds: Number.isInteger(assignedStoreId) && assignedStoreId > 0 ? [assignedStoreId] : [], allowCrossStore: false };
    const effectiveStoreId = role === "manager" && (store_id === undefined || store_id === null || store_id === "") ? req.user.store_id : store_id;
    let parsedStoreId;
    let storeIds;
    if (effectiveStoreId === "all") {
      if (role !== "admin") return res.status(403).json({ error: "Manager chỉ được truy cập chi nhánh được phân công." });
      if (!Array.isArray(requestedStoreIds) || !requestedStoreIds.length || requestedStoreIds.length > 100) {
        return res.status(400).json({ error: "store_ids are required for chain-wide questions" });
      }
      storeIds = [...new Set(requestedStoreIds.map(Number))];
      if (storeIds.length !== requestedStoreIds.length || storeIds.some((id) => !Number.isInteger(id) || id <= 0)) {
        return res.status(400).json({ error: "Invalid store_ids" });
      }
      parsedStoreId = "all";
    } else {
      parsedStoreId = Number(effectiveStoreId);
      if (!Number.isInteger(parsedStoreId) || parsedStoreId <= 0) {
        return res.status(400).json({ error: "Invalid store_id" });
      }
      if (role !== "admin" && assignedStoreId !== parsedStoreId) {
        return res.status(403).json({ error: "Forbidden" });
      }
    }

    if (role === "manager") {
      if (!access.allowedStoreIds.length) return res.status(403).json({ error: "Tài khoản Manager chưa được gán chi nhánh." });
      storeIds = [access.allowedStoreIds[0]];
    }

    const token = req.headers.authorization?.split(" ")[1];

    const explicitStores = [...String(question).matchAll(/(?:store|c(?:u|ử)a\s*h(?:a|à)ng)\s*#?\s*(\d+)/gi)].map((m) => Number(m[1]));
    if (explicitStores.length && parsedStoreId !== "all" && explicitStores.some((id) => id !== parsedStoreId)) {
      if (role !== "admin") return res.json({ answer: require("../services/evidence-orchestration.service").DENIED_OTHER_STORES });
      return res.json({ answer: `Bạn đang chọn Store ${parsedStoreId}. Câu hỏi đang nhắc đến Store ${explicitStores.find((id) => id !== parsedStoreId)}; vui lòng đổi dropdown sang đúng cửa hàng hoặc hỏi trong phạm vi Store ${parsedStoreId}.` });
    }

    // Explicit multi-period comparison requests must enter the canonical
    // pipeline directly; do not let legacy ask clarification treat them as
    // a single missing timeRange.
    const isMultiPeriodComparison = /so s\u00e1nh.*th\u00e1ng\s+\d+.*th\u00e1ng\s+\d+.*n\u0103m\s+\d{4}/iu.test(question)
      || /so sanh.*thang\s+\d+.*thang\s+\d+.*nam\s+\d{4}/i.test(question);
    if (isMultiPeriodComparison) {
      const result = await service.runPipeline({
        question: question.trim(), storeId: parsedStoreId, storeIds,
        user: { ...req.user, access, conversationHistory: normalizedConversationHistory }, token,
        runtime: "production", signal: abortController.signal,
      });
      return res.json({ answer: result.reason === "AUTH_DENIED" ? require("../services/evidence-orchestration.service").DENIED_OTHER_STORES : result.answer });
    }

    const answer = await service.ask({
      question: question.trim(),
      store_id: parsedStoreId,
      store_ids: storeIds,
      user: { ...req.user, access },
      token,
      conversationHistory: normalizedConversationHistory,
      signal: abortController.signal,
    });

    res.json({ answer });
  } catch (err) {
    if (abortController.signal.aborted) return;
    console.error("AI error:", err.message);
    res.status(500).json({ error: err.message || "AI service error" });
  }
};

exports.experimentGenerate = async (req, res) => {
  if (process.env.EXPERIMENT_MODE !== "true") return res.status(404).json({ error: "Not found" });
  const { query, route, safeEvidence, claimableMetrics } = req.body || {};
  if (typeof query !== "string" || !safeEvidence || !Array.isArray(claimableMetrics)) {
    return res.status(400).json({ error: "query, safeEvidence and claimableMetrics are required" });
  }
  try {
    const systemPrompt = `Return ONLY this exact JSON object: {"answer":"short answer","claims":[{"type":"numeric|trend|ranking","metric":"one allowed metric","value":"value"}]}. The answer and claims fields are required. Every claim must contain exactly type, metric, and value; do not add fields such as date_range. Use only claimable metrics: ${claimableMetrics.join(", ")}. Route: ${String(route || "LLM_ASSISTED")}. ${TREND_INSTRUCTION} If there is no verifiable claim, use claims: []. Answer briefly and do not invent facts.`;
    const response = await service.callLLM(systemPrompt, `${query}\nSafeEvidence: ${JSON.stringify(safeEvidence)}`, claimableMetrics);
    return res.json({ answer: response.answer, claims: response.claims, usageMetadata: response._usageMetadata || null, provider: response.provider || null, model: response.model || null, execution: response.provider === "local" ? "local" : response.provider ? "external" : null, latencyMs: response.latencyMs ?? null, inputTokens: response.inputTokens ?? response._usageMetadata?.promptTokenCount ?? null, outputTokens: response.outputTokens ?? response._usageMetadata?.candidatesTokenCount ?? null });
  } catch (error) {
    const provider = error.providerMeta || { status: error.response?.status || null, code: error.code || "PROVIDER_ERROR", message: "provider error", attempt: null };
    return res.status(502).json({ error: "PROVIDER_ERROR", provider });
  }
};
