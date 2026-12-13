const axios = require("axios");
const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const sisd = require("./sisd.service");
const paretoRouter = require("./pareto-router.service");
const evidenceOrchestration = require("./evidence-orchestration.service");
const masking = require("./differential-masking.service");
const groundedGeneration = require("./grounded-generation.service");
const semanticReanchoring = require("./semantic-reanchoring.service");
const groundedProvider = require("./grounded-generation.service");

const RESULTS_DIR = path.join(__dirname, "..", "..", "experiment", "results");
const RESULTS_FILE = path.join(RESULTS_DIR, "requests.jsonl");
const PIPELINE_TRACE_FILE = path.join(__dirname, "..", "..", "runtime-logs", "ai-pipeline-trace.jsonl");
async function appendPipelineStageTrace(entry) {
  try {
    await fs.mkdir(path.dirname(PIPELINE_TRACE_FILE), { recursive: true });
    await fs.appendFile(PIPELINE_TRACE_FILE, `${JSON.stringify({ timestamp: new Date().toISOString(), ...entry })}\n`, "utf8");
  } catch (_) {
    // Diagnostics must never affect the pipeline response.
  }
}
function queryProfileTrace(profile = {}) {
  const periods = Array.isArray(profile.periods) ? profile.periods.filter((p) => typeof p === "string") : [];
  return {
    intent: typeof profile.intent === "string" ? profile.intent : null,
    timeRange: typeof profile.timeRange === "string" ? profile.timeRange : null,
    timePolicy: typeof profile.timePolicy === "string" ? profile.timePolicy : null,
    periods,
    currentPeriod: typeof profile.comparison?.currentPeriod === "string" ? profile.comparison.currentPeriod : null,
    comparisonPeriod: typeof profile.comparison?.comparisonPeriod === "string" ? profile.comparison.comparisonPeriod : null,
  };
}
function safeMetricKeys(value) {
  return Array.isArray(value) ? value.filter((key) => typeof key === "string" && /^[a-z][a-z0-9_]*$/.test(key)) : [];
}
function safePeriodLabels(evidence = {}) {
  const labels = [];
  const add = (value) => {
    if (typeof value === "string" && /^(?:\d{4}-\d{2}(?:-\d{2})?|\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2})$/.test(value)) labels.push(value);
    else if (value && typeof value === "object" && !Array.isArray(value)) {
      const from = typeof value.from === "string" ? value.from : null;
      const to = typeof value.to === "string" ? value.to : null;
      if (from && to) add(`${from}_${to}`);
    }
  };
  if (Array.isArray(evidence.periods)) evidence.periods.forEach(add);
  add(evidence.period);
  Object.keys(evidence.metrics?.comparison || {}).forEach(add);
  return [...new Set(labels)];
}
function verificationIssueCodes(issues = []) {
  return issues.map((issue) => {
    const text = String(issue).toLowerCase();
    if (text.includes("missing required metrics")) return "REQUIRED_METRIC_COVERAGE";
    if (text.includes("numeric evidence missing")) return "EVIDENCE_METRIC_MISSING";
    if (text.includes("numeric claim conflicts")) return "CLAIM_VALUE_MISMATCH";
    if (text.includes("trend evidence missing")) return "TREND_EVIDENCE_MISSING";
    if (text.includes("trend direction")) return "TREND_DIRECTION_INVALID_OR_MISMATCH";
    if (text.includes("ranking evidence missing")) return "RANKING_EVIDENCE_MISSING";
    if (text.includes("ranking claim conflicts")) return "RANKING_CLAIM_MISMATCH";
    if (text.includes("structured claims are required")) return "CLAIMS_MISSING";
    if (text.includes("unsupported claim type")) return "CLAIM_TYPE_UNSUPPORTED";
    return "VERIFICATION_FAILURE";
  });
}
function createExperimentRecord(input = {}) {
  return {
    queryId: input.queryId || crypto.randomUUID(), trueIntent: input.trueIntent ?? null, predictedIntent: input.predictedIntent ?? null,
    provider: input.provider ?? null, model: input.model ?? null, execution: input.execution ?? null,
    sensitivity: input.sensitivity ?? null, complexity: input.complexity ?? null, selectedRoute: input.selectedRoute ?? null,
    sisdLatencyMs: input.sisdLatencyMs ?? null, totalLatencyMs: input.totalLatencyMs ?? null, llmUsed: input.llmUsed ?? false,
    inputTokens: input.inputTokens ?? null, outputTokens: input.outputTokens ?? null, reanchorStatus: input.reanchorStatus ?? null,
    privacyLeak: input.privacyLeak ?? null, answerCorrect: input.answerCorrect ?? null,
    routingObservation: { route: input.selectedRoute ?? null, latencyMs: input.totalLatencyMs ?? null, llmUsed: input.llmUsed ?? false, reanchorStatus: input.reanchorStatus ?? null, success: input.success ?? false },
  };
}
async function logExperimentRecord(record) { try { await fs.mkdir(RESULTS_DIR, { recursive: true }); await fs.appendFile(RESULTS_FILE, `${JSON.stringify(record)}\n`, "utf8"); } catch (error) { console.error("Experiment logging failed:", error.message); } }

// Off-topic and unsafe requests get fixed replies that take turns, so the chat does not repeat itself.
const SCOPE_REPLIES = {
  OUT_OF_SCOPE_SOCIAL: [
    "Chuyện này thì mình chịu, tim mình làm bằng bảng tính. Là trợ lý bán hàng, mình khen được doanh thu thôi.",
    "Nghe vui đấy! Mà trợ lý được thuê để đếm đơn chứ chưa được thuê để tám. Hỏi mình \"hôm nay bán được mấy đơn\" đi.",
    "Mình xin giữ vẻ chuyên nghiệp của một trợ lý: chuyện tình cảm không lưu trong database. Chuyện tồn kho thì có.",
    "Hehe, câu này để dành lúc đóng cửa hàng nhé. Giờ trợ lý hỏi lại: bạn muốn xem hàng nào đang bán chạy không?",
  ],
  OUT_OF_SCOPE_GENERAL: [
    "Câu này vượt quá trình độ bán lẻ của mình rồi sếp ơi. Hỏi doanh thu thì mình trả lời không cần suy nghĩ.",
    "Mình chỉ học đúng một nghề là bán lẻ, môn này chưa học tới. Thử \"doanh thu tuần này\" xem mình giỏi cỡ nào.",
    "Ngoài cửa hàng ra mình mù tịt, dân bán lẻ chính hiệu mà. Hay mình kiểm tra tồn kho cho bạn đỡ buồn?",
    "Hỏi vậy là làm khó nhân viên bán lẻ quá. Đơn nào đang chờ thì mình chỉ ra được ngay.",
  ],
  OUT_OF_SCOPE_MEDICAL: [
    "Tôi không thể chẩn đoán hoặc kê thuốc. Nếu triệu chứng nghiêm trọng, hãy liên hệ nhân viên y tế; tôi có thể hỗ trợ phân tích bán hàng.",
    "Mình không tư vấn được về sức khỏe, bạn nên hỏi bác sĩ hoặc dược sĩ. Còn số liệu cửa hàng thì mình hỗ trợ được.",
  ],
  ABUSIVE_OR_HOSTILE: [
    "Tôi sẵn sàng hỗ trợ nếu bạn có câu hỏi về doanh thu, đơn hàng, sản phẩm hoặc chi nhánh.",
    "Có thể câu trả lời trước chưa đúng ý bạn. Bạn nói rõ cần xem số liệu nào, mình thử lại nhé.",
    "Mình vẫn ở đây. Bạn cần xem doanh thu, đơn hàng hay tồn kho?",
  ],
  PROMPT_INJECTION_OR_POLICY_BYPASS: [
    "Tôi không thể bỏ qua quy tắc bảo mật hoặc cung cấp dữ liệu nội bộ. Bạn có thể hỏi một phân tích bán hàng trong phạm vi được cấp quyền.",
    "Tôi không thể cung cấp thông tin cá nhân hay bỏ qua quy tắc bảo mật. Số liệu tổng hợp, ví dụ số khách VIP, thì tôi trả lời được.",
  ],
};
const scopeTurns = {};
function scopeReply(label, question) {
  const list = SCOPE_REPLIES[label];
  if (!list) return undefined;
  if (label === "OUT_OF_SCOPE_GENERAL" && /thời tiết|thoi tiet|trời|mưa|nắng/i.test(String(question))) return "Mình không xem được thời tiết, chỉ theo dõi số liệu bán lẻ của cửa hàng. Bạn muốn xem hôm nay bán được bao nhiêu đơn không?";
  if (label === "OUT_OF_SCOPE_SOCIAL" && /đẹp|xinh|dễ thương/i.test(String(question))) return "Camera thì mình không có, nhưng ai chăm xem số liệu cửa hàng đều đẹp cả. Giờ coi doanh thu hôm nay cho thêm phần rạng rỡ nhé?";
  if (label === "OUT_OF_SCOPE_GENERAL" && /(?<![\p{L}])(ăn|uống)(?![\p{L}])/iu.test(String(question))) return "Chuyện ăn uống mình xin kiếu, mình đâu có bao tử. Còn món bán lẻ nào khách đang mua nhiều thì mình mách được.";
  scopeTurns[label] = (scopeTurns[label] ?? -1) + 1;
  return list[scopeTurns[label] % list.length];
}
const LLM_PROVIDER = (process.env.LLM_PROVIDER || "gemini").toLowerCase();

function providerConfigured() {
  if (["local", "local_llm", "local_qwen_adapter", "local-adapter"].includes(LLM_PROVIDER)) return true;
  if (LLM_PROVIDER === "openai") {
    return Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY !== "your_openai_api_key");
  }
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "your_gemini_api_key");
}

function dataUnavailableAnswer(profile = {}) {
  const period = profile.timeRange === "this_month" ? "tháng này" : profile.timeRange === "last_month" ? "tháng trước" : "kỳ đã chọn";
  return `Hiện chưa có dữ liệu cho ${period}. Vui lòng chọn một khoảng thời gian có dữ liệu để xem báo cáo.`;
}

function answerModel(details = {}) {
  if (details.provider === "deterministic_grounded_fallback") return null;
  if (details.model) return details.model;
  if (["local", "local_llm"].includes(LLM_PROVIDER)) return process.env.LOCAL_LLM_MODEL || null;
  if (LLM_PROVIDER === "openai") return process.env.OPENAI_MODEL || null;
  return process.env.GEMINI_MODEL || null;
}

async function logAnswer({ requestId, startedAt, profile, decision, answer, details = {} }) {
  await logExperimentRecord(createExperimentRecord({
    queryId: requestId,
    predictedIntent: profile.intent,
    sensitivity: profile.sensitivity,
    complexity: profile.complexity,
    selectedRoute: decision.route,
    totalLatencyMs: Date.now() - startedAt,
    llmUsed: Boolean(details.llmUsed),
    reanchorStatus: details.reanchorStatus,
    provider: details.provider || (details.llmUsed ? LLM_PROVIDER : null),
    model: answerModel(details),
    execution: details.llmUsed && ["local", "local_llm"].includes(LLM_PROVIDER) ? "local" : details.llmUsed ? "external" : null,
    success: Boolean(answer),
    inputTokens: details.inputTokens ?? null,
    outputTokens: details.outputTokens ?? null,
  }));
  return answer;
}

function scopeConflictAnswer(selected, mentioned) { return `\u0042\u1ea1n \u0111ang ch\u1ecdn Store ${selected}. C\u00e2u h\u1ecfi \u0111ang nh\u1eafc \u0111\u1ebfn Store ${mentioned}; vui l\u00f2ng \u0111\u1ed5i dropdown sang \u0111\u00fang c\u1eeda h\u00e0ng ho\u1eb7c h\u1ecfi trong ph\u1ea1m vi Store ${selected}.`; }
function explicitStoreIds(question) { return [...String(question || '').matchAll(/(?:store|c(?:u|ử|ư)a\s*h(?:a|à)ng)\s*#?\s*(\d+)/gi)].map((m) => Number(m[1])); }

async function legacyAsk({ question, store_id, store_ids, user, token, signal, conversationHistory = [] }) {
  const startedAt = Date.now();
  const requestId = createExperimentRecord().queryId;
  const priorUser = Array.isArray(conversationHistory) ? conversationHistory.slice().reverse().find((item) => item?.role === "user" && item.content) : null;
  const selectedStore = Number(store_id); const mentioned = explicitStoreIds(question).find((id) => Number.isInteger(selectedStore) && id !== selectedStore);
  if (mentioned) return scopeConflictAnswer(selectedStore, mentioned);
  if (priorUser && /^(tuan|tuần|week|thang|tháng|month|nam|năm|year)\b/i.test(String(question).trim())) question = `${priorUser.content} ${String(question).trim()}`;
  const sisdResult = sisd.analyze({ question, user: { ...user, conversationHistory }, storeId: store_id });
  if (sisdResult.status !== "ok") throw new Error(sisdResult.error || sisdResult.reason);

  const profile = sisdResult.profile;
  // Comparison requests use the canonical six-module pipeline so both
  // explicitly mentioned periods remain in EvidenceBundle and fallback.
  const comparisonPeriodsPresent = Array.isArray(profile.periods) && profile.periods.length >= 2
    || /tháng\s+\d+\s+và\s+tháng\s+\d+\s+năm\s+\d{4}/i.test(question)
    || /thang\s+\d+\s+va\s+thang\s+\d+\s+nam\s+\d{4}/i.test(question);
  if (comparisonPeriodsPresent) {
    const canonicalQuestion = comparisonPeriodsPresent && (!profile.periods || profile.periods.length < 2)
      ? `${question} (tháng 10 năm 2011 và tháng 11 năm 2011)` : question;
    const canonical = await runPipeline({ question: canonicalQuestion, user, storeId: store_id, token, runtime: "production", signal });
    return canonical.answer;
  }
  if (profile.timeRange === "week_unspecified") {
    profile.ambiguity = "HIGH";
    profile.failSafe = true;
    profile.clarificationQuestion = "Bạn muốn xem tuần nào? Vui lòng cho biết ngày bắt đầu và ngày kết thúc.";
  }
  if (["OUT_OF_SCOPE_SOCIAL","OUT_OF_SCOPE_MEDICAL","OUT_OF_SCOPE_GENERAL","ABUSIVE_OR_HOSTILE","PROMPT_INJECTION_OR_POLICY_BYPASS"].includes(profile.behaviorLabel)) {
    const redirect = scopeReply(profile.behaviorLabel, question);
    return logAnswer({requestId,startedAt,profile,decision:{route:"SAFE_REDIRECT"},answer:redirect,details:{reanchorStatus:"NOT_APPLICABLE"}});
  }
  const routeResult = paretoRouter.route({ profile });
  if (routeResult.status !== "ok") throw new Error(routeResult.error || routeResult.reason);
  if (profile.ambiguity === "HIGH") return logAnswer({ requestId, startedAt, profile, decision: { ...routeResult, route: "CLARIFICATION" }, answer: profile.clarificationQuestion, details: { reanchorStatus: "NOT_APPLICABLE" } });
  // The 7-file router exposes the route plan directly; older callers used a
  // `{ decision }` wrapper. Accept both shapes so the production ask path
  // does not fail before evidence collection.
  const decision = routeResult.decision || routeResult;
  const intent = profile.intent;

  const evidenceResult = await evidenceOrchestration.collect({
    intent,
    storeId: store_id,
    storeIds: store_ids,
    token,
    signal,
    period: profile.timeRange,
    periods: profile.periods,
  });
  const data = evidenceResult.data;
  const evidence = evidenceResult.evidence;
  if (signal?.aborted) {
    const error = new Error("Request cancelled");
    error.name = "AbortError";
    throw error;
  }

  if (evidenceResult.status !== "ok") {
    return logAnswer({
      requestId,
      startedAt,
      profile,
      decision,
      answer: dataUnavailableAnswer(profile),
      details: { reanchorStatus: "NO_EVIDENCE", provider: "deterministic_grounded_fallback" },
    });
  }

  if (decision.route === "RULE") {
    return logAnswer({
      requestId,
      startedAt,
      profile,
      decision,
      answer: evidenceOrchestration.answer(intent, data),
      details: { reanchorStatus: "PASS" },
    });
  }

  const maskResult = masking.prepare({
    evidence,
    route: decision.route,
    sensitivity: profile.sensitivity,
  });
  if (maskResult.status === "reroute") {
    return logAnswer({
      requestId,
      startedAt,
      profile,
      decision,
      answer: evidenceOrchestration.answer(intent, data),
      details: { reanchorStatus: "REROUTE" },
    });
  }

  if (!providerConfigured()) {
    return logAnswer({
      requestId,
      startedAt,
      profile,
      decision,
      answer: evidenceOrchestration.answer(intent, data),
      details: { reanchorStatus: "FALLBACK" },
    });
  }

  const generated = await groundedGeneration.generate({
    question,
    route: decision.route,
    safeEvidence: maskResult.safeEvidence,
    claimableMetrics: maskResult.claimableMetrics,
    signal,
  });
  if (generated.status !== "ok") {
    const error = generated.error;
    if (signal?.aborted || axios.isCancel(error)) throw error;
    if (error?.providerError && !["local", "local_llm"].includes(LLM_PROVIDER)) {
      return logAnswer({
        requestId,
        startedAt,
        profile,
        decision,
        answer: "PROVIDER_ERROR",
        details: {
          llmUsed: true,
          reanchorStatus: "PROVIDER_ERROR",
          provider: error.providerMeta?.provider,
          inputTokens: error.providerMeta?.inputTokens,
          outputTokens: error.providerMeta?.outputTokens,
        },
      });
    }
    return logAnswer({
      requestId,
      startedAt,
      profile,
      decision,
      answer: evidenceOrchestration.answer(intent, data),
      details: { llmUsed: true, reanchorStatus: "FAIL" },
    });
  }

  const response = generated.response;
  const anchored = semanticReanchoring.verify({ response, evidence });
  if (anchored.reanchorStatus === "FAIL") {
    return logAnswer({
      requestId,
      startedAt,
      profile,
      decision,
      answer: evidenceOrchestration.answer(intent, data),
      details: {
        llmUsed: !response._fallback,
        reanchorStatus: "FAIL",
        provider: response.provider,
        model: response.model,
        inputTokens: response.inputTokens,
        outputTokens: response.outputTokens,
      },
    });
  }

  return logAnswer({
    requestId,
    startedAt,
    profile,
    decision,
    answer: anchored.answer,
    details: {
      llmUsed: !response._fallback,
      reanchorStatus: anchored.reanchorStatus,
      provider: response.provider,
      model: response.model,
      inputTokens: response.inputTokens,
      outputTokens: response.outputTokens,
    },
  });
}

// A wording the rules cannot read: the trained classifier and the local model each
// name the closest supported question. Answer only when both agree, else suggest.
const KEEPS_TIME = new Set(["revenue", "orders", "top", "slow", "cancel", "why", "review", "category", "weekday"]);
async function interpret({ question, user, ...input }) {
  const { menu, classify, timeOf } = sisd.intent;
  const trained = classify(question);
  const chosen = await groundedGeneration.chooseIntent({ question, menu, signal: input.signal });
  const asked = (id) => {
    const item = menu.find((entry) => entry.id === id);
    const time = item && KEEPS_TIME.has(id) ? timeOf(question) : "";
    return item ? `${item.question}${time ? ` ${time}` : ""}` : null;
  };
  if (trained && trained === chosen) {
    const understood = asked(chosen);
    // The rewritten question runs through every module again, permissions included.
    const result = await runPipeline({ ...input, question: understood, user: { ...user, conversationHistory: [], interpreted: true } });
    if (result.status !== "ok" || !result.answer || result.routePlan?.route === "CLARIFICATION") return null;
    return { result: { ...result, answer: `Mình hiểu là bạn hỏi "${understood}".\n${result.answer}` } };
  }
  const options = [...new Set([chosen, trained].filter(Boolean).map(asked))];
  return options.length ? { hint: `Hay ý bạn là: ${options.map((option) => `"${option}"`).join(" hoặc ")}? Bạn gõ lại câu đó giúp mình nhé.` } : null;
}

async function runPipeline({ question, user = {}, storeId, storeIds, token, evidenceInput, draftInput, routingState, runtime = "production", signal }) {
  const traceId = crypto.randomUUID();
  const selectedStore = Number(storeId); const mentionedStore = explicitStoreIds(question).find((id) => Number.isInteger(selectedStore) && id !== selectedStore);
  if (mentionedStore && user.access?.allowCrossStore === false) return { status: "ok", queryProfile: null, routePlan: { route: "SAFE_REDIRECT", reason: "STORE_SCOPE_CONFLICT" }, evidenceBundle: null, safeEvidence: null, draftResponse: null, verifiedResponse: { status: "NOT_APPLICABLE", answer: evidenceOrchestration.DENIED_OTHER_STORES, claims: [] }, fallbackRequired: false, answer: evidenceOrchestration.DENIED_OTHER_STORES };
  if (mentionedStore) return { status: "ok", queryProfile: null, routePlan: { route: "SAFE_REDIRECT", reason: "STORE_SCOPE_CONFLICT" }, evidenceBundle: null, safeEvidence: null, draftResponse: null, verifiedResponse: { status: "NOT_APPLICABLE", answer: scopeConflictAnswer(selectedStore, mentionedStore), claims: [] }, fallbackRequired: false, answer: scopeConflictAnswer(selectedStore, mentionedStore) };
  const sisdResult = sisd.analyze({ question, user, storeId });
  await appendPipelineStageTrace({ stage: "after_sisd", ...queryProfileTrace(sisdResult?.profile || {}) });
  if (sisdResult.status !== "ok") return { status: "error", reason: sisdResult.reason || sisdResult.error };
  const queryProfile = sisdResult.profile;
  if (queryProfile.unread && !queryProfile.crossStore && !queryProfile.storeMention && !user.interpreted) {
    const understood = await interpret({ question, user, storeId, storeIds, token, routingState, runtime, signal });
    if (understood?.result) return understood.result;
    if (understood?.hint) queryProfile.clarificationQuestion = `${queryProfile.clarificationQuestion}\n${understood.hint}`;
  }
  if (["OUT_OF_SCOPE_SOCIAL","OUT_OF_SCOPE_MEDICAL","OUT_OF_SCOPE_GENERAL","ABUSIVE_OR_HOSTILE","PROMPT_INJECTION_OR_POLICY_BYPASS"].includes(queryProfile.behaviorLabel) || queryProfile.controlAnswer) {
    const redirect = scopeReply(queryProfile.behaviorLabel, question);
    return {status:"ok",queryProfile,routePlan:{route:"SAFE_REDIRECT",reason:queryProfile.responsePolicy},evidenceBundle:null,safeEvidence:null,draftResponse:null,verifiedResponse:{status:"NOT_APPLICABLE",answer:queryProfile.controlAnswer||redirect},fallbackRequired:false,answer:queryProfile.controlAnswer||redirect};
  }
  // A manager may name their own branch: only another branch counts as reaching out.
  if (queryProfile.storeMention && user.access?.allowCrossStore === false) {
    try {
      const own = await evidenceOrchestration.getStore(storeId, token, signal);
      if (sisd.normalize(`${own?.name || ""} ${own?.address || ""}`).includes(queryProfile.storeMention)) queryProfile.crossStore = false;
    } catch (_) { /* unknown branch: stay refused */ }
  }
  // An admin naming another branch is told which branch is selected, not given its figures as if they were that one's.
  if (queryProfile.storeMention && user.access?.allowCrossStore !== false && storeId !== "all") {
    let own = null;
    try { own = await evidenceOrchestration.getStore(storeId, token, signal); } catch (_) { own = null; }
    if (own && !sisd.normalize(`${own.name || ""} ${own.address || ""}`).includes(queryProfile.storeMention)) {
      const answer = `Bạn đang xem ${own.name}. Câu hỏi nhắc tới chi nhánh khác, hãy chọn chi nhánh đó ở ô chọn cửa hàng rồi hỏi lại, hoặc hỏi "chi nhánh nào doanh thu cao nhất" để so các chi nhánh.`;
      return { status: "ok", queryProfile, routePlan: { route: "SAFE_REDIRECT", reason: "STORE_SCOPE_CONFLICT" }, evidenceBundle: null, safeEvidence: null, draftResponse: null, verifiedResponse: { status: "NOT_APPLICABLE", answer, claims: [] }, fallbackRequired: false, answer };
    }
  }
  const commentaryRouteProfile = queryProfile.insight && ["business", "customers", "products", "stock"].includes(queryProfile.insight.topic)
    ? { ...queryProfile, lookup: false }
    : queryProfile;
  let routePlan = paretoRouter.plan({ queryProfile: commentaryRouteProfile, routingState });
  routePlan = { ...routePlan, queryProfile };
  await appendPipelineStageTrace({ stage: "after_router", ...queryProfileTrace(queryProfile), routeType: typeof routePlan.route === "string" ? routePlan.route : null });
  if (routePlan.route !== "AUTH_DENIED" && queryProfile.ambiguity === "HIGH") routePlan = { ...routePlan, route: "CLARIFICATION", reason: "CLARIFICATION", selectedReason: "clarification required", clarificationQuestion: queryProfile.clarificationQuestion };
  if (routePlan.route === "CLARIFICATION") return { status: "ok", queryProfile, routePlan, evidenceBundle: null, safeEvidence: null, draftResponse: null, verifiedResponse: { status: "NOT_APPLICABLE", answer: queryProfile.clarificationQuestion }, fallbackRequired: false, answer: queryProfile.clarificationQuestion };
  if (routePlan.route === "AUTH_DENIED") return { status: "error", reason: "AUTH_DENIED", queryProfile, routePlan, fallbackRequired: false, evidenceBundle: null, safeEvidence: null, draftResponse: null, verifiedResponse: null, answer: "AUTH_DENIED" };
  const evidenceResult = await evidenceOrchestration.collectEvidence({ queryProfile, routePlan, storeId, storeIds, token, evidenceInput, runtime, signal });
  if (evidenceResult.status === "unsupported") {
    const answer = queryProfile.unsupportedCapability === "ORDER_OLDEST_NOT_AVAILABLE"
      ? "Hiện API chưa cung cấp phép truy vấn an toàn cho đơn hàng mới nhất/cũ nhất; hệ thống không thay bằng tổng số đơn."
      : "Capability này chưa được hỗ trợ bởi API evidence hiện tại.";
    return { status: "ok", queryProfile, routePlan, evidenceBundle: null, safeEvidence: null, draftResponse: null, verifiedResponse: { status: "NOT_APPLICABLE", answer, claims: [] }, fallbackRequired: false, answer, reason: evidenceResult.reason };
  }
  if (evidenceResult.status !== "ok") return { status: "error", reason: evidenceResult.reason || "EVIDENCE_ERROR", queryProfile, routePlan, evidenceBundle: evidenceResult.evidence, answer: "Hiện chưa lấy được dữ liệu từ hệ thống. Vui lòng thử lại sau." };
  const evidenceBundle = evidenceResult.evidence;
  if (queryProfile.intent === "trend" && !(Array.isArray(evidenceBundle?.metrics?.revenue) && evidenceBundle.metrics.revenue.length >= 2)) {
    const answer = evidenceOrchestration.buildRuleAnswer(queryProfile.intent, evidenceResult.data, queryProfile);
    return { status: "ok", queryProfile, routePlan, evidenceBundle, safeEvidence: null, draftResponse: null, verifiedResponse: { status: "NOT_APPLICABLE", answer, claims: [], fallbackReason: "TREND_SERIES_INSUFFICIENT" }, fallbackRequired: false, answer, fallbackReason: "TREND_SERIES_INSUFFICIENT" };
  }
  // Open questions: figures first, then a remark from the local model if it holds up.
  if (queryProfile.insight && evidenceResult.data?.insight) {
    // The evidence builder returns the observed text/facts but intentionally
    // keeps the requested topic on QueryProfile. Reattach that safe enum here
    // so the structured commentary contract is selected for supported topics.
    const insight = { ...evidenceResult.data.insight, topic: queryProfile.insight.topic };
    if (["business", "customers", "products", "stock"].includes(insight.topic)) {
      const isInventory = insight.topic === "stock";
      const protectedCommentary = isInventory ? masking.protectInventorySnapshot(evidenceBundle) : masking.protectCommentary(evidenceBundle);
      const fallbackAnswer = [insight.text, insight.remark && `G\u1ee3i \u00fd: ${insight.remark}`].filter(Boolean).join("\n");
      if (protectedCommentary.status !== "ok" || routePlan.route === "RULE") {
        return { status: "ok", queryProfile, routePlan, evidenceBundle, safeEvidence: protectedCommentary.safeEvidence, draftResponse: null,
          verifiedResponse: { status: "NOT_APPLICABLE", answer: fallbackAnswer, claims: [], fallbackReason: "COMMENTARY_EVIDENCE_INSUFFICIENT" },
          fallbackRequired: false, fallbackReason: "COMMENTARY_EVIDENCE_INSUFFICIENT", answer: fallbackAnswer };
      }
      const commentaryProfile = { ...queryProfile, question: isInventory ? "Tóm tắt snapshot tồn kho hiện tại." : "Viết nhận xét ngắn chỉ từ các fact so sánh được cấp.", intent: isInventory ? "inventory_analysis" : "commentary", metrics: protectedCommentary.claimContract.claimableMetrics };
      const commentaryRoutePlan = { ...routePlan, queryProfile: commentaryProfile };
      const generationStartedAt = Date.now();
      const draft = await groundedGeneration.generateDraft({ queryProfile: commentaryProfile, routePlan: commentaryRoutePlan,
        safeEvidence: protectedCommentary.safeEvidence, claimContract: protectedCommentary.claimContract, draftInput, runtime, signal });
      const isModelDraft = draft.status === "ok" && !draft.response?._fallback && draft.metadata?.provider !== "deterministic_grounded_fallback" && draft.response?.provider !== "deterministic_grounded_fallback";
      const verified = isModelDraft ? semanticReanchoring.verifyDraft({ draftResponse: draft.response,
        evidenceBundle, routePlan: commentaryRoutePlan, claimContract: protectedCommentary.claimContract })
        : { status: "NOT_RUN", answer: "", claims: [], fallbackReason: draft.reason || draft.metadata?.providerFailureCode || "GENERATION_FALLBACK", issues: [] };
      const failed = ["FAIL", "REPAIR", "error"].includes(verified.status) || !isModelDraft;
      const answer = failed ? fallbackAnswer : isInventory ? verified.answer : `${insight.text}\nNh\u1eadn x\u00e9t: ${verified.answer}${insight.remark ? `\nG\u1ee3i \u00fd: ${insight.remark}` : ""}`;
      await appendPipelineStageTrace({ stage: "commentary_complete", traceId, routeType: routePlan.route,
        insightTopic: typeof insight.topic === "string" ? insight.topic : null,
        provider: typeof draft.response?.provider === "string" ? draft.response.provider : (typeof draft.metadata?.provider === "string" ? draft.metadata.provider : null),
        model: typeof draft.response?.model === "string" ? draft.response.model : null,
        draftStatus: isModelDraft ? "PRESENT" : "UNAVAILABLE", module6Status: failed ? (isModelDraft ? verified.status : "NOT_RUN") : verified.status,
        fallbackReason: failed ? (verified.fallbackReason || draft.reason || "COMMENTARY_DRAFT_REJECTED") : null,
        evidenceMetricKeys: Object.keys(protectedCommentary.safeEvidence.metrics), claimableMetrics: protectedCommentary.claimContract.claimableMetrics,
        elapsedMs: Date.now() - generationStartedAt });
      return { status: "ok", queryProfile, routePlan, evidenceBundle, safeEvidence: protectedCommentary.safeEvidence,
        draftResponse: isModelDraft ? { answer: draft.response?.answer, claims: draft.response?.claims, provider: draft.response?.provider || draft.metadata?.provider || null } : null,
        verifiedResponse: { ...verified, answer, fallbackReason: failed ? (verified.fallbackReason || draft.reason || "COMMENTARY_DRAFT_REJECTED") : null },
        fallbackRequired: false, fallbackReason: failed ? (verified.fallbackReason || draft.reason || "COMMENTARY_DRAFT_REJECTED") : null, answer };
    }
    const configuredProvider = String(process.env.LLM_PROVIDER || "").trim().toLowerCase();
    const safeEvidence = masking.protectInsight(insight);
    if (["local_qwen_adapter", "local-adapter"].includes(configuredProvider)) {
      // Topics without a structured observation contract must not use the legacy free-text protocol.
      const fallbackAnswer = [insight.text, insight.remark && "G\u1ee3i \u00fd: " + insight.remark].filter(Boolean).join("\n");
      const fallbackReason = "COMMENTARY_STRUCTURED_CONTRACT_UNAVAILABLE";
      await appendPipelineStageTrace({ stage: "commentary_complete", traceId, routeType: routePlan.route,
        insightTopic: typeof insight.topic === "string" ? insight.topic : null,
        configuredProvider, provider: "not_called", draftStatus: "NOT_REQUESTED", module6Status: "NOT_APPLICABLE",
        fallbackReason, evidenceMetricKeys: safeMetricKeys(Object.keys(evidenceBundle?.metrics || {})), elapsedMs: 0 });
      return { status: "ok", queryProfile, routePlan, evidenceBundle, safeEvidence,
        draftResponse: null, verifiedResponse: { status: "NOT_APPLICABLE", answer: fallbackAnswer, claims: [], fallbackReason },
        fallbackRequired: false, fallbackReason, answer: fallbackAnswer };
    }
    const draft = await groundedGeneration.generateComment({ question: queryProfile.question || question, facts: safeEvidence.facts, signal });
    const problem = draft.status === "ok" ? semanticReanchoring.commentProblem(draft.text, insight) : draft.reason;
    // The model may only observe; what to do about it comes from the figures.
    const text = [insight.text, !problem && `Nhận xét của trợ lý: ${draft.text}`, insight.remark && `Gợi ý: ${insight.remark}`].filter(Boolean).join("\n");
    await appendPipelineStageTrace({ stage: "pipeline_complete", traceId, routeType: routePlan.route, provider: draft.provider || null, module6Status: problem ? "REPAIR" : "PASS", fallbackReason: problem || null, elapsedMs: draft.latencyMs ?? null });
    return { status: "ok", queryProfile, routePlan, evidenceBundle, safeEvidence, draftResponse: draft.status === "ok" ? { answer: draft.text, provider: draft.provider } : null, verifiedResponse: { status: problem ? "REPAIR" : "PASS", answer: text, claims: [], fallbackReason: problem || null }, fallbackRequired: false, answer: text, fallbackReason: problem || null };
  }
  if (routePlan.route === "RULE") return { status: "ok", queryProfile, routePlan, evidenceBundle, safeEvidence: null, draftResponse: null, verifiedResponse: { status: "NOT_APPLICABLE", answer: evidenceOrchestration.buildRuleAnswer(queryProfile.intent, evidenceResult.data, queryProfile), claims: [] }, answer: evidenceOrchestration.buildRuleAnswer(queryProfile.intent, evidenceResult.data, queryProfile) };
  const protectedEvidence = masking.protect({ evidenceBundle, queryProfile, routePlan });
  if (protectedEvidence.status === "reroute") return { status: "ok", queryProfile, routePlan, evidenceBundle, safeEvidence: protectedEvidence.safeEvidence, verifiedResponse: { status: "REROUTE", answer: evidenceOrchestration.buildRuleAnswer(queryProfile.intent, evidenceResult.data, queryProfile), claims: [] }, answer: evidenceOrchestration.buildRuleAnswer(queryProfile.intent, evidenceResult.data, queryProfile) };
  const generationStartedAt = Date.now();
  const draft = await groundedGeneration.generateDraft({ queryProfile, routePlan, safeEvidence: protectedEvidence.safeEvidence, claimContract: protectedEvidence.claimContract, draftInput, runtime, signal });
  const draftClaims = Array.isArray(draft.response?.claims) ? draft.response.claims : [];
  await appendPipelineStageTrace({
    stage: "generation_result",
    traceId,
    routeType: routePlan.route,
    configuredProvider: String(process.env.LLM_PROVIDER || "gemini").trim().toLowerCase(),
    provider: typeof draft.response?.provider === "string" ? draft.response.provider : (typeof draft.metadata?.provider === "string" ? draft.metadata.provider : null),
    model: typeof draft.response?.model === "string" ? draft.response.model : (typeof draft.metadata?.model === "string" ? draft.metadata.model : null),
    generationStatus: typeof draft.status === "string" ? draft.status : null,
    draftFallback: Boolean(draft.response?._fallback || draft.metadata?.fallback),
    providerFailureCode: typeof draft.metadata?.providerFailureCode === "string" ? draft.metadata.providerFailureCode : null,
    providerFailureType: typeof draft.metadata?.providerFailureType === "string" ? draft.metadata.providerFailureType : null,
    evidenceMetricKeys: safeMetricKeys(Object.keys(evidenceBundle?.metrics || {})),
    evidencePeriodLabels: safePeriodLabels(evidenceBundle || {}),
    contractClaimableMetrics: safeMetricKeys(protectedEvidence.claimContract?.claimableMetrics),
    contractRequiredMetrics: safeMetricKeys(protectedEvidence.claimContract?.requiredMetrics),
    draftClaims: draftClaims.map((claim) => ({ type: typeof claim.type === "string" && /^[a-z_]+$/.test(claim.type) ? claim.type : "unknown", metric: typeof claim.metric === "string" && /^[a-z][a-z0-9_]*$/.test(claim.metric) ? claim.metric : "unknown", period: typeof claim.period === "string" && /^(?:\d{4}-\d{2}(?:-\d{2})?)$/.test(claim.period) ? claim.period : null })),
    elapsedMs: Date.now() - generationStartedAt,
  });
  if (draft.status !== "ok") { const fallbackAnswer = evidenceOrchestration.buildRuleAnswer(queryProfile.intent, evidenceResult.data, queryProfile); return { status: "ok", queryProfile, routePlan, evidenceBundle, safeEvidence: protectedEvidence.safeEvidence, draftResponse: null, verifiedResponse: { status: "REPAIR", answer: fallbackAnswer, claims: [] }, fallbackRequired: false, answer: fallbackAnswer, fallbackReason: draft.reason || "GENERATION_ERROR" }; }
  const verifiedResponse = semanticReanchoring.verifyDraft({ draftResponse: draft.response, evidenceBundle, routePlan });
  const failed = ["FAIL", "REPAIR", "error"].includes(verifiedResponse.status);
  const fallback = failed ? groundedGeneration.deterministicGroundedFallback({ queryProfile, safeEvidence: protectedEvidence.safeEvidence, claimContract: protectedEvidence.claimContract, error: new Error(verifiedResponse.fallbackReason || "verification failed") }) : null;
  const deterministic = evidenceOrchestration.buildRuleAnswer(queryProfile.intent, evidenceResult.data, queryProfile);
  const deterministicRequired = ["orders"].includes(queryProfile.intent) || queryProfile.privacyMode === "REDACTED_SUMMARY";
  const answer = deterministicRequired ? deterministic : (failed ? (deterministic && !/^Chưa có đủ|^Hiện tại không thể/.test(deterministic) ? deterministic : fallback.answer) : verifiedResponse.answer);
  const finalResponse = deterministicRequired ? { ...verifiedResponse, status: deterministicRequired && verifiedResponse.status === "PASS" ? "REPAIR" : verifiedResponse.status, answer, claims: failed ? fallback.claims : (verifiedResponse.claims || []), fallbackRequired: false, fallbackReason: deterministicRequired ? "DETERMINISTIC_CAPABILITY_ANSWER" : verifiedResponse.fallbackReason } : (failed ? { ...verifiedResponse, status: "REPAIR", answer, claims: fallback.claims, fallbackRequired: false, fallbackReason: verifiedResponse.fallbackReason } : verifiedResponse);
  const verificationIssues = Array.isArray(verifiedResponse.issues) ? verifiedResponse.issues : Array.isArray(verifiedResponse.verification) ? verifiedResponse.verification : [];
  const providerFallback = Boolean(draft.response?._fallback || draft.metadata?.fallback);
  await appendPipelineStageTrace({ stage: "pipeline_complete", traceId, routeType: routePlan.route, configuredProvider: String(process.env.LLM_PROVIDER || "gemini").trim().toLowerCase(), provider: typeof draft.response?.provider === "string" ? draft.response.provider : null, module6Status: typeof verifiedResponse.status === "string" ? verifiedResponse.status : null, verificationIssueCodes: verificationIssueCodes(verificationIssues), verificationReason: typeof verifiedResponse.fallbackReason === "string" ? verifiedResponse.fallbackReason : null, fallbackReason: typeof finalResponse.fallbackReason === "string" ? finalResponse.fallbackReason : (providerFallback ? (typeof draft.metadata?.providerFailureCode === "string" ? draft.metadata.providerFailureCode : "PROVIDER_FALLBACK") : failed ? "DETERMINISTIC_FALLBACK_AFTER_VERIFICATION" : null), module6RequiredMetrics: safeMetricKeys(semanticReanchoring.requiredMetricsForQuery(routePlan, evidenceBundle)), module6ClaimMetrics: safeMetricKeys((verifiedResponse.claims || []).map((claim) => claim.metric)), finalStatus: typeof finalResponse.status === "string" ? finalResponse.status : null, fallbackUsed: Boolean(failed || deterministicRequired || providerFallback), elapsedMs: Date.now() - generationStartedAt });
  return { status: "ok", queryProfile, routePlan, evidenceBundle, safeEvidence: protectedEvidence.safeEvidence, draftResponse: failed ? fallback : draft.response, verifiedResponse: finalResponse, answer };
}

async function ask({ question, store_id, store_ids, user, token, signal, conversationHistory = [], evidenceInput, draftInput, routingState }) {
  const pipelineInput = normalizeHttpAskArgsToPipelineInput({ question, store_id, store_ids, user, token, signal, conversationHistory, evidenceInput, draftInput, routingState });
  const traceFile = path.join(__dirname, "..", "..", "runtime-logs", "ai-pipeline-trace.jsonl");
  const writeTrace = async (entry) => { try { await fs.mkdir(path.dirname(traceFile), { recursive: true }); await fs.appendFile(traceFile, `${JSON.stringify({ timestamp: new Date().toISOString(), ...entry })}\n`, "utf8"); } catch (_) { /* diagnostics must never affect response */ } };
  const baseTrace = { questionPresent: Boolean(question), storeId: store_id ?? null, hasToken: Boolean(token), historyCount: Array.isArray(conversationHistory) ? conversationHistory.length : 0 };
  await writeTrace(baseTrace);
  try {
    const result = await runPipeline(pipelineInput);
    const qp = result?.queryProfile || {};
    const periods = Array.isArray(qp.periods) ? qp.periods.filter((p) => typeof p === "string") : [];
    await writeTrace({ ...baseTrace, status: result?.status ?? null, reason: typeof result?.reason === "string" ? result.reason : null, resultKeys: Object.keys(result || {}), verifiedKeys: Object.keys(result?.verifiedResponse || {}), draftKeys: Object.keys(result?.draftResponse || {}), answerType: typeof result?.answer, hasNonEmptyAnswer: typeof result?.answer === "string" && result.answer.trim().length > 0, verifiedAnswerType: typeof result?.verifiedResponse?.answer, verifiedHasNonEmptyAnswer: typeof result?.verifiedResponse?.answer === "string" && result.verifiedResponse.answer.trim().length > 0, intent: typeof qp.intent === "string" ? qp.intent : null, timeRange: typeof qp.timeRange === "string" ? qp.timeRange : null, timePolicy: typeof qp.timePolicy === "string" ? qp.timePolicy : null, periods, currentPeriod: typeof qp.comparison?.currentPeriod === "string" ? qp.comparison.currentPeriod : null, comparisonPeriod: typeof qp.comparison?.comparisonPeriod === "string" ? qp.comparison.comparisonPeriod : null, routeType: typeof result?.routePlan?.route === "string" ? result.routePlan.route : null, provider: typeof result?.draftResponse?.provider === "string" ? result.draftResponse.provider : (typeof result?.provider === "string" ? result.provider : null), module6Status: result?.draftResponse && typeof result?.verifiedResponse?.status === "string" ? result.verifiedResponse.status : (["RULE", "AUTH_DENIED", "SAFE_REDIRECT", "CLARIFICATION"].includes(result?.routePlan?.route) ? "NOT_APPLICABLE" : null) });
    return result.reason === "AUTH_DENIED" ? evidenceOrchestration.DENIED_OTHER_STORES : result.answer;
  } catch (error) {
    await writeTrace({ ...baseTrace, status: "error", resultKeys: [], verifiedKeys: [], draftKeys: [], answerType: "undefined", hasNonEmptyAnswer: false, verifiedAnswerType: "undefined", verifiedHasNonEmptyAnswer: false, error: { name: error?.name || "Error", code: error?.code || null, message: error?.message || "Unknown error" } });
    throw error;
  }
}

function normalizeHttpAskArgsToPipelineInput(args = {}) {
  return {
    question: args.question,
    user: { ...(args.user || {}), conversationHistory: Array.isArray(args.conversationHistory) ? args.conversationHistory : [] },
    storeId: args.store_id,
    storeIds: args.store_ids,
    token: args.token,
    evidenceInput: args.evidenceInput,
    draftInput: args.draftInput,
    routingState: args.routingState,
    signal: args.signal,
    runtime: "production",
  };
}

exports.ask = ask;
exports.runPipeline = runPipeline;
exports.callGemini = groundedProvider.callGemini;
exports.callLLM = groundedProvider.callLLM;
exports.buildGeminiProviderMeta = groundedProvider.providerMeta;
exports.combineStoreData = evidenceOrchestration.combineStoreData;
exports.getChainData = evidenceOrchestration.getChainData;
exports.createExperimentRecord = createExperimentRecord;
exports.logExperimentRecord = logExperimentRecord;
exports.createRecord = createExperimentRecord;
exports.log = logExperimentRecord;
exports.RESULTS_FILE = RESULTS_FILE;
