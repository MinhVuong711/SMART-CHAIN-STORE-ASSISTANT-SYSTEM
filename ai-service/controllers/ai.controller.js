const service = require("../services/ai.service");
const { TREND_INSTRUCTION } = require("../services/claim-contract.service");

exports.getExperimentReadiness = () => {
  const provider = String(process.env.LLM_PROVIDER || "gemini").toLowerCase();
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

    const { question, store_id, store_ids: requestedStoreIds } = req.body;

    // validate
    if (typeof question !== "string" || question.trim() === "") {
      return res.status(400).json({ error: "Question is required" });
    }

    let parsedStoreId;
    let storeIds;
    if (store_id === "all") {
      if (req.user.role !== "admin") return res.status(403).json({ error: "Forbidden" });
      if (!Array.isArray(requestedStoreIds) || !requestedStoreIds.length || requestedStoreIds.length > 100) {
        return res.status(400).json({ error: "store_ids are required for chain-wide questions" });
      }
      storeIds = [...new Set(requestedStoreIds.map(Number))];
      if (storeIds.length !== requestedStoreIds.length || storeIds.some((id) => !Number.isInteger(id) || id <= 0)) {
        return res.status(400).json({ error: "Invalid store_ids" });
      }
      parsedStoreId = "all";
    } else {
      parsedStoreId = Number(store_id);
      if (!Number.isInteger(parsedStoreId) || parsedStoreId <= 0) {
        return res.status(400).json({ error: "Invalid store_id" });
      }
      if (req.user.role !== "admin" && Number(req.user.store_id) !== parsedStoreId) {
        return res.status(403).json({ error: "Forbidden" });
      }
    }

    const token = req.headers.authorization?.split(" ")[1];

    const answer = await service.ask({
      question: question.trim(),
      store_id: parsedStoreId,
      store_ids: storeIds,
      user: req.user,
      token,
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
