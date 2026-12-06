const assert = require("node:assert/strict");
const { ask } = require("../services/ai.service");

const evidence = { source: "fixture", period: "2011-11", metrics: { total_revenue: 980645.75, total_orders: 2386 }, records: [] };
const user = { role: "admin", access: { role: "admin", allowAI: true, allowCrossStore: true, allowedStoreIds: [1] } };

async function inspect(name, input) {
  const result = await runPipeline({ ...input, user, storeId: 1, runtime: "fixture" });
  const answerKeys = ["answer", "finalAnswer"].filter((key) => typeof result[key] === "string");
  console.log(JSON.stringify({
    branch: name,
    resultKeys: Object.keys(result),
    verifiedKeys: Object.keys(result.verifiedResponse || {}),
    draftKeys: Object.keys(result.draftResponse || {}),
    answerFields: answerKeys,
    answer: answerKeys.length ? result[answerKeys[0]] : null,
    claims: result.verifiedResponse?.claims || result.draftResponse?.claims || [],
    status: result.verifiedResponse?.status || result.status || null,
  }));
}

(async () => {
  const comparisonEvidence = { source: "fixture", period: ["2011-10", "2011-11"], metrics: { comparison: { "2011-10": { total_revenue: 824766.22 }, "2011-11": { total_revenue: 980645.75 } } }, records: [] };
  const answer = await ask({
    question: "So sánh doanh thu tháng 10 và tháng 11 năm 2011, nêu nhận xét ngắn.",
    user,
    store_id: 1,
    store_ids: undefined,
    token: "fixture-token",
    evidenceInput: comparisonEvidence,
    conversationHistory: [],
  });
  assert.equal(typeof answer, "string");
  assert.ok(answer.includes("2011-10"));
  assert.ok(answer.includes("2011-11"));
  assert.ok(answer.includes("155.879,53"));
  console.log(JSON.stringify({ status: "PASS", answer }));
})().catch((error) => { console.error(JSON.stringify({ status: "FAIL", error: error.message })); process.exitCode = 1; });
