const axios = require("axios");
const intentService = require("./intent.service");
const sensitivityService = require("./sensitivity.service");
const dataService = require("./data.service");
const routerService = require("./router.service");
const ruleService = require("./rule.service");
const maskingService = require("./masking.service");
const reanchoringService = require("./reanchoring.service");
const claimContract = require("./claim-contract.service");
const experimentLogger = require("./experiment-logger.service");
const { callLLM } = require("./llm-provider.service");

function mergeTopProducts(productsByStore, limit = 5) {
  const merged = new Map();
  for (const products of productsByStore) {
    for (const product of products.top_products || []) {
      const name = product.name || `Sản phẩm #${product.product_id}`;
      const key = name.trim().toLocaleLowerCase();
      const current = merged.get(key) || { name, total_quantity: 0, total_revenue: 0 };
      current.total_quantity += Number(product.total_quantity) || 0;
      current.total_revenue += Number(product.total_revenue) || 0;
      merged.set(key, current);
    }
  }
  return [...merged.values()]
    .sort((a, b) => b.total_quantity - a.total_quantity)
    .slice(0, limit);
}

function combineStoreData(intent, storeIds, branchData) {
  if (intent === "revenue") {
    return {
      total_orders: branchData.reduce((sum, data) => sum + Number(data.total_orders || 0), 0),
      total_revenue: branchData.reduce((sum, data) => sum + Number(data.total_revenue || 0), 0),
    };
  }
  if (intent === "revenue_daily") {
    const daily = new Map();
    branchData.flat().forEach((row) => {
      const current = daily.get(row.date) || { date: row.date, total_revenue: 0, total_orders: 0 };
      current.total_revenue += Number(row.total_revenue ?? row.revenue) || 0;
      current.total_orders += Number(row.total_orders ?? row.order_count ?? row.orders) || 0;
      daily.set(row.date, current);
    });
    return [...daily.values()].sort((a, b) => b.date.localeCompare(a.date));
  }
  if (intent === "top_products") return { top_products: mergeTopProducts(branchData, 5) };
  if (intent === "orders") return branchData.flat();
  if (intent === "customers") {
    return branchData.flatMap((customers, index) => customers.map((customer) => ({
      ...customer,
      customer_id: `${storeIds[index]}:${customer.id ?? customer.customer_id}`,
    })));
  }
  const summaries = branchData;
  return {
    total_orders: summaries.reduce((sum, data) => sum + Number(data.total_orders || 0), 0),
    total_revenue: summaries.reduce((sum, data) => sum + Number(data.total_revenue || 0), 0),
    today_orders: summaries.reduce((sum, data) => sum + Number(data.today_orders || 0), 0),
    today_revenue: summaries.reduce((sum, data) => sum + Number(data.today_revenue || 0), 0),
    total_products: summaries.reduce((sum, data) => sum + Number(data.total_products || 0), 0),
    top_products: mergeTopProducts(summaries, 5),
    cause_analysis_evidence: {
      status_counts: summaries.reduce((counts, data) => {
        for (const [status, count] of Object.entries(data.status_counts || {})) {
          counts[status] = (counts[status] || 0) + (Number(count) || 0);
        }
        return counts;
      }, {}),
    },
  };
}

async function getChainData(intent, storeIds, token, signal) {
  if (!Array.isArray(storeIds) || !storeIds.length) {
    throw new Error("At least one store is required for chain-wide questions");
  }
  const getter = intent === "revenue" ? (id) => dataService.getRevenue(id, token, signal)
    : intent === "revenue_daily" ? (id) => dataService.getDailyRevenue(id, token, signal)
      : intent === "top_products" ? (id) => dataService.getTopProducts(id, token, signal, 50)
        : intent === "orders" ? (id) => dataService.getOrders(id, token, signal)
          : intent === "customers" ? (id) => dataService.getCustomers(id, token, signal)
            : (id) => dataService.getSummary(id, token, signal);
  const branchData = await Promise.all(storeIds.map((storeId) => getter(storeId)));
  return combineStoreData(intent, storeIds, branchData);
}

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.6-flash";
const LLM_PROVIDER = (process.env.LLM_PROVIDER || "gemini").toLowerCase();
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

function redactProviderMessage(value) {
  return String(value || "provider error")
    .replace(/AIza[0-9A-Za-z_-]+/g, "AIza[REDACTED]")
    .replace(/key_[A-Za-z0-9*_-]+/gi, "key_[REDACTED]")
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]");
}

function buildGeminiProviderMeta(error, context = {}) {
  const responseData = error?.response?.data || {};
  const upstream = responseData.error || {};
  const status = error?.response?.status ?? context.status ?? null;
  const timeout = context.timeout ?? ["ECONNABORTED", "ETIMEDOUT"].includes(error?.code);
  const network = ["ECONNRESET", "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED"].includes(error?.code);
  const blockReason = context.safetyBlockReason || responseData.promptFeedback?.blockReason || null;
  const type = context.providerErrorType || upstream.type || (timeout ? "TIMEOUT" : network ? "NETWORK_ERROR" : "GEMINI_ERROR");
  const code = context.providerErrorCode || upstream.status || upstream.code || error?.code || (blockReason ? "SAFETY_BLOCK" : "UNKNOWN");
  const retryable = context.retryable ?? (
    status === 429 || [500, 502, 503, 504].includes(status) || timeout || network ||
    ["STRUCTURED_PARSE_ERROR", "EMPTY_RESPONSE", "EMPTY_CANDIDATE", "SCHEMA_VALIDATION_ERROR"].includes(type)
  );
  const message = redactProviderMessage(context.providerErrorMessage || upstream.message || error?.message || "provider error");
  return {
    provider: "gemini",
    providerStatus: status,
    providerErrorCode: code,
    providerErrorType: type,
    providerErrorMessage: message,
    timeout: Boolean(timeout),
    finishReason: context.finishReason ?? null,
    safetyBlockReason: blockReason,
    retryable: Boolean(retryable),
    // Backward-compatible aliases used by the runner and existing logs.
    status,
    code,
    type,
    message,
    attempt: context.attempt ?? null,
  };
}

function attachGeminiProviderMeta(error, context = {}) {
  const providerMeta = buildGeminiProviderMeta(error, context);
  error.providerMeta = providerMeta;
  error.providerError = true;
  console.error(JSON.stringify({ event: "gemini_provider_error", ...providerMeta }));
  return error;
}

function shouldRetryGemini(providerMeta, attempt) {
  if (attempt >= 3 || providerMeta.providerStatus === 429) return false;
  return providerMeta.retryable === true;
}

// Gọi Gemini API
function waitForRetry(delay, signal) {
  if (!signal) return new Promise((resolve) => setTimeout(resolve, delay));

  return new Promise((resolve, reject) => {
    const cleanup = () => signal.removeEventListener("abort", abort);
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, delay);
    const abort = () => {
      clearTimeout(timer);
      cleanup();
      reject(new axios.CanceledError("Request canceled"));
    };
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });
}

async function callGemini(systemPrompt, userMessage, claimableMetrics = [], options = {}) {
  const { signal } = options;
  if (!GEMINI_API_KEY || !GEMINI_API_KEY.trim()) {
    throw attachGeminiProviderMeta(new Error("GEMINI_API_KEY is not configured"), {
      providerErrorType: "AUTH_CONFIG_ERROR",
      providerErrorCode: "MISSING_API_KEY",
      retryable: false,
    });
  }
  let res;
  const backoffMs = [1000, 2000, 4000];
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      res = await axios.post(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
    {
      contents: [
        {
          parts: [
            {
              text: `${systemPrompt}\n\nCâu hỏi: ${userMessage}`,
            },
          ],
        },
      ],
      generationConfig: {
        maxOutputTokens: 4096,
        temperature: 0.7,
        responseMimeType: "application/json",
        responseSchema: claimContract.schemaFor(claimableMetrics, true),
        thinkingConfig: { thinkingLevel: "minimal" },
      },
    },
    {
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": GEMINI_API_KEY.trim(),
      },
      timeout: 15000,
      signal,
    },
      );
      break;
    } catch (err) {
      if (signal?.aborted || axios.isCancel(err)) throw err;
      const providerMeta = buildGeminiProviderMeta(err, { attempt: attempt + 1 });
      // Quota exhaustion is retryable for the next run, but never retried in
      // this call. Other transient operational failures may use the existing
      // bounded backoff policy.
      if (shouldRetryGemini(providerMeta, attempt)) {
        const jitterMs = Math.floor(Math.random() * 200);
        await waitForRetry(backoffMs[Math.min(attempt, backoffMs.length - 1)] + jitterMs, signal);
        continue;
      }
      providerMeta.attempt = attempt + 1;
      err.providerMeta = providerMeta;
      err.providerError = true;
      console.error(JSON.stringify({ event: "gemini_provider_error", ...providerMeta }));
      throw err;
    }
  }

  const candidate = res.data.candidates?.[0];
  const finishReason = candidate?.finishReason || null;
  const safetyBlockReason = res.data.promptFeedback?.blockReason || null;
  if (!candidate || safetyBlockReason) {
    const reason = safetyBlockReason ? `Gemini safety block: ${safetyBlockReason}` : "Gemini generation returned no candidate";
    throw attachGeminiProviderMeta(new Error(reason), {
      status: res.status,
      providerErrorType: safetyBlockReason ? "SAFETY_BLOCK" : "EMPTY_CANDIDATE",
      providerErrorCode: safetyBlockReason || "NO_CANDIDATE",
      finishReason,
      safetyBlockReason,
    });
  }
  if (finishReason === "MAX_TOKENS") {
    throw attachGeminiProviderMeta(new Error("Gemini generation stopped at MAX_TOKENS"), {
      status: res.status,
      providerErrorType: "MAX_TOKENS",
      providerErrorCode: "MAX_TOKENS",
      finishReason,
    });
  }
  const text = candidate.content?.parts?.[0]?.text;
  if (typeof text !== "string" || !text.trim()) {
    throw attachGeminiProviderMeta(new Error("Gemini response candidate has no text"), {
      status: res.status,
      providerErrorType: "EMPTY_RESPONSE",
      providerErrorCode: "EMPTY_RESPONSE",
      finishReason,
    });
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw attachGeminiProviderMeta(new Error(`Invalid Gemini JSON: ${err.message}`), {
      status: res.status,
      providerErrorType: "STRUCTURED_PARSE_ERROR",
      providerErrorCode: "INVALID_JSON",
      finishReason,
    });
  }
  try {
    parsed = claimContract.normalizeStructured(parsed, claimableMetrics);
  } catch (err) {
    throw attachGeminiProviderMeta(err, {
      status: res.status,
      providerErrorType: "SCHEMA_VALIDATION_ERROR",
      providerErrorCode: "INVALID_STRUCTURED_OUTPUT",
      finishReason,
    });
  }
  return { ...parsed, usageMetadata: res.data.usageMetadata || null, _usageMetadata: res.data.usageMetadata || null, _finishReason: finishReason };
}

// Fallback khi không có API key hoặc Gemini lỗi
function generateFallbackAnswer(intent, data) {
  if (!data) {
    return "Hiện tại không thể lấy dữ liệu từ hệ thống. Vui lòng thử lại sau.";
  }

  if (intent === "revenue") {
    return `Tổng doanh thu cửa hàng đạt ${Number(data.total_revenue).toLocaleString("vi-VN")} VNĐ với ${data.total_orders} đơn hàng.`;
  }

  if (intent === "revenue_daily") {
    if (!data.length) return "Chưa có dữ liệu doanh thu theo ngày.";
    const latest = data[0];
    return `Ngày ${latest.date}: doanh thu đạt ${Number(latest.total_revenue).toLocaleString("vi-VN")} VNĐ với ${latest.total_orders} đơn hàng.`;
  }

  if (intent === "top_products") {
    if (!data.top_products?.length) return "Chưa có dữ liệu sản phẩm bán chạy.";
    const list = data.top_products
      .map((p, i) => `${i + 1}. ${p.name} (${p.total_quantity} cái)`)
      .join(", ");
    return `Sản phẩm bán chạy: ${list}.`;
  }

  if (intent === "orders") {
    const pending = data.filter((o) => o.status === "pending").length;
    return `Tổng ${data.length} đơn hàng, ${pending} đơn đang chờ xử lý.`;
  }

  if (intent === "customers") {
    return `Cửa hàng hiện có ${data.length} khách hàng.`;
  }

  if (intent === "summary" || intent === "general") {
    return `Tổng quan: ${data.total_orders} đơn hàng, doanh thu ${Number(data.total_revenue).toLocaleString("vi-VN")} VNĐ. Hôm nay ${data.today_orders} đơn, doanh thu ${Number(data.today_revenue).toLocaleString("vi-VN")} VNĐ. Tổng ${data.total_products} sản phẩm.`;
  }

  return "Xin lỗi, tôi chưa hiểu câu hỏi. Bạn có thể hỏi về doanh thu, sản phẩm bán chạy, đơn hàng hoặc khách hàng.";
}

// MAIN
exports.ask = async ({ question, store_id, store_ids, user, token, signal }) => {
  const requestStartedAt = Date.now();
  const requestId = experimentLogger.createRecord().queryId;
  // BƯỚC 1: Detect intent
  const intent = intentService.detect(question);
  const sensitivity = sensitivityService.detect(question, { requested_fields: user?.requested_fields, sensitivity: user?.sensitivity });
  const queryProfile = routerService.buildQueryProfile(intent, { sensitivity });
  const decision = routerService.route(queryProfile);
  const logAnswer = async (answer, details = {}) => {
    await experimentLogger.log(experimentLogger.createRecord({ queryId: requestId, predictedIntent: intent, selectedRoute: decision.route, totalLatencyMs: Date.now() - requestStartedAt, llmUsed: Boolean(details.llmUsed), reanchorStatus: details.reanchorStatus, provider: details.provider || (details.llmUsed ? LLM_PROVIDER : null), model: details.model || (details.llmUsed ? (LLM_PROVIDER === "local" || LLM_PROVIDER === "local_llm" ? process.env.LOCAL_LLM_MODEL || null : LLM_PROVIDER === "openai" ? process.env.OPENAI_MODEL || null : GEMINI_MODEL) : null), execution: details.llmUsed && (LLM_PROVIDER === "local" || LLM_PROVIDER === "local_llm") ? "local" : details.llmUsed ? "external" : null, success: Boolean(answer) }));
    return answer;
  };

  // BƯỚC 2: Lấy data thật
  let data = null;
  let dataContext = "";

  try {
    if (store_id === "all") {
      data = await getChainData(intent, store_ids, token, signal);
      dataContext = `Dữ liệu tổng hợp toàn chuỗi (${store_ids.length} cửa hàng):\n${JSON.stringify(data)}`;
    } else if (intent === "revenue") {
      data = await dataService.getRevenue(store_id, token, signal);
      dataContext = `
Dữ liệu doanh thu:
- Tổng đơn hàng: ${data.total_orders}
- Tổng doanh thu: ${Number(data.total_revenue)} VNĐ
      `;
    } else if (intent === "revenue_daily") {
      data = await dataService.getDailyRevenue(store_id, token, signal);
      const lines = data
        .slice(0, 7)
        .map(
          (d) =>
            `  Ngày ${d.date}: ${d.total_orders} đơn, ${Number(d.total_revenue)} VNĐ`,
        )
        .join("\n");
      dataContext = `Doanh thu 7 ngày gần nhất:\n${lines}`;
    } else if (intent === "top_products") {
      data = await dataService.getTopProducts(store_id, token, signal);
      const lines = data.top_products
        .map(
          (p, i) =>
            `  ${i + 1}. ${p.name}: ${p.total_quantity} cái, ${Number(p.total_revenue)} VNĐ`,
        )
        .join("\n");
      dataContext = `Top sản phẩm bán chạy:\n${lines || "Chưa có dữ liệu"}`;
    } else if (intent === "orders") {
      data = await dataService.getOrders(store_id, token, signal);
      const pending = data.filter((o) => o.status === "pending").length;
      dataContext = `
Thông tin đơn hàng:
- Tổng đơn: ${data.length}
- Đang chờ xử lý: ${pending}
      `;
    } else if (intent === "customers") {
      data = await dataService.getCustomers(store_id, token, signal);
      dataContext = `Tổng khách hàng: ${data.length}`;
    } else {
      // summary hoặc general
      data = await dataService.getSummary(store_id, token, signal);
      dataContext = `
Tổng quan cửa hàng:
- Tổng đơn hàng: ${data.total_orders}
- Tổng doanh thu: ${Number(data.total_revenue)} VNĐ
- Đơn hôm nay: ${data.today_orders}
- Doanh thu hôm nay: ${Number(data.today_revenue)} VNĐ
- Tổng sản phẩm: ${data.total_products}
      `;
    }
  } catch (err) {
    dataContext = "Không thể lấy dữ liệu từ hệ thống.";
  }
  if (signal?.aborted) {
    const error = new Error("Request cancelled");
    error.name = "AbortError";
    throw error;
  }
  const evidence = dataService.toEvidenceBundle(
    intent === "orders" || intent === "customers" ? intent : "analytics",
    "current",
    { store_id },
    data,
  );
  const safeEvidence = decision.route === "RULE" ? null : maskingService.mask(evidence, {
    required: ["total_orders"],
  });
  if (decision.route !== "RULE" && safeEvidence.status === "REROUTE") return logAnswer(ruleService.answer(intent, data));
  const claimableMetrics = [...new Set([
    ...Object.keys(safeEvidence?.metrics || {}),
    ...(safeEvidence?.records || []).flatMap((record) => Object.keys(record || {})),
  ])].filter((key) => /^[a-z][a-z0-9_]*$/.test(key));

  // BƯỚC 3: RouteDecision thực thi. Evidence vẫn chỉ đến từ data service.
  const systemPrompt = `
Bạn là trợ lý kinh doanh thông minh cho hệ thống quản lý chuỗi cửa hàng.
Chỉ trả lời dựa trên dữ liệu thực tế được cung cấp.
Trả lời ngắn gọn, rõ ràng bằng tiếng Việt.
Không bịa đặt số liệu.
Trả về JSON hợp lệ theo schema {"answer":"...","claims":[{"type":"numeric|trend|ranking","metric":"...","value":"..."}]}; answer và claims bắt buộc, mỗi claim chỉ có type/metric/value, không thêm field khác.
Answer ngắn, tối đa khoảng 120 từ; chỉ nêu claim kiểm chứng được từ SafeEvidence, không dùng markdown hoặc code fence.
Với claim numeric, lấy đúng giá trị từ SafeEvidence và dùng dấu chấm thập phân.

Dữ liệu thực tế (EvidenceBundle, chỉ từ API):
${dataContext}
Chá»‰ dÃ¹ng metric key canonical xuáº¥t hiá»‡n trong SafeEvidence; khÃ´ng táº¡o metric key má»›i.
Canonical metric keys available: ${claimableMetrics.join(", ")}.
${claimContract.TREND_INSTRUCTION}
Mọi khẳng định định lượng trong answer phải có claim tương ứng; nếu không có evidence thì không khẳng định.
${JSON.stringify(safeEvidence)}
  `;

  if (decision.route === "RULE") {
    return logAnswer(ruleService.answer(intent, data));
  }

  const providerConfigured = LLM_PROVIDER === "local" || LLM_PROVIDER === "local_llm"
    ? true
    : LLM_PROVIDER === "openai"
      ? OPENAI_API_KEY && OPENAI_API_KEY !== "your_openai_api_key"
      : GEMINI_API_KEY && GEMINI_API_KEY !== "your_gemini_api_key";
  if (providerConfigured) {
    try {
      const answer = await callLLM(systemPrompt, question, claimableMetrics, { signal });
      const anchored = reanchoringService.reanchor(answer, evidence);
      if (anchored.status === "FAIL") {
        console.log(JSON.stringify({ event: "reanchor_debug", route: decision.route, evidenceMetrics: Object.keys(evidence.metrics || {}), claims: answer.claims.map((claim) => ({ type: claim.type, metric: claim.metric, valueType: typeof claim.value })), issues: anchored.issues }));
        return logAnswer(ruleService.answer(intent, data), { llmUsed: true, reanchorStatus: anchored.status });
      }
      return logAnswer(anchored.answer, { llmUsed: true, reanchorStatus: anchored.status, provider: answer.provider, model: answer.model });
    } catch (err) {
      if (signal?.aborted || axios.isCancel(err)) throw err;
      console.error(`${LLM_PROVIDER} error, dùng fallback:`, err.message);
      console.error(JSON.stringify({ event: "llm_provider_error", provider: LLM_PROVIDER, status: err.providerMeta?.providerStatus ?? err.response?.status ?? null, code: err.providerMeta?.providerErrorCode || err.code || null, message: err.providerMeta?.providerErrorMessage || err.message || "unknown" }));
      // A local model can return malformed structured output even when Ollama
      // itself is healthy. Keep the user-facing demo deterministic in that
      // case; external provider failures retain the explicit error contract.
      if (err.providerError && !["local", "local_llm"].includes(LLM_PROVIDER)) {
        return logAnswer("PROVIDER_ERROR", { llmUsed: true, reanchorStatus: "PROVIDER_ERROR" });
      }
      return logAnswer(ruleService.answer(intent, data), { llmUsed: true, reanchorStatus: "FAIL" });
    }
  } else {
    return logAnswer(ruleService.answer(intent, data));
  }
};

exports.callGemini = callGemini;
exports.callLLM = callLLM;
exports.buildGeminiProviderMeta = buildGeminiProviderMeta;
exports.combineStoreData = combineStoreData;
exports.getChainData = getChainData;
