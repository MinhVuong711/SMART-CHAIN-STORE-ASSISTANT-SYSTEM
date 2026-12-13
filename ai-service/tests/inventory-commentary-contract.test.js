const assert = require("assert");
const ai = require("../services/ai.service");
const masking = require("../services/differential-masking.service");
const generation = require("../services/grounded-generation.service");

const counts = { active_product_count: 9, zero_stock_product_count: 2, unknown_stock_product_count: 3, positive_stock_product_count: 3, negative_stock_product_count: 1 };
const answer = "Kho hiện có 9 mặt hàng đang kinh doanh: 2 có tồn bằng 0, 3 chưa có số liệu tồn (NULL), 3 có tồn lớn hơn 0, 1 có tồn âm cần xác minh.";
const claims = Object.entries(counts).map(([metric, value]) => ({ type: "numeric", metric, value }));

(async () => {
  const evidence = { source: "fixture", period: "current_snapshot", filters: { store_id: 1 }, metrics: { ...counts, inventorySnapshot: counts }, records: [] };
  const protectedResult = masking.protectInventorySnapshot(evidence);
  assert.strictEqual(protectedResult.status, "ok");
  assert.deepStrictEqual(protectedResult.safeEvidence.metrics, counts);
  assert.deepStrictEqual(protectedResult.claimContract.requiredMetrics, Object.keys(counts));
  const projected = generation.projectAdapterPayload({
    queryProfile: { question: "Tóm tắt snapshot tồn kho hiện tại.", intent: "inventory_analysis", metrics: Object.keys(counts), user: { email: "synthetic@example.invalid" } },
    routePlan: { route: "HYBRID" }, safeEvidence: protectedResult.safeEvidence,
    claimContract: protectedResult.claimContract,
  });
  assert.deepStrictEqual(projected.safeEvidence.metrics, counts);
  assert.deepStrictEqual(projected.claimContract.claimableMetrics, Object.keys(counts));
  assert.strictEqual(projected.claimContract.taskType, "inventory_snapshot");
  assert.strictEqual(JSON.stringify(projected).includes("synthetic@example.invalid"), false);

  const run = async (draftResponse) => ai.runPipeline({ question: "Phân tích tồn kho cửa hàng", storeId: 1,
    user: { access: { role: "admin", allowedStoreIds: [1] } },
    evidenceInput: { ...evidence, insight: { topic: "stock", text: answer, remark: null, inventorySnapshot: counts } }, draftInput: draftResponse });

  const valid = await run({ answer, claims });
  assert.strictEqual(valid.queryProfile.intent, "inventory_analysis");
  assert.strictEqual(valid.routePlan.route, "HYBRID");
  assert.strictEqual(valid.verifiedResponse.status, "PASS");
  assert.strictEqual(valid.draftResponse.answer, answer);
  assert.strictEqual(valid.answer, answer);

  const wrongValue = await run({ answer, claims: claims.map((claim) => claim.metric === "zero_stock_product_count" ? { ...claim, value: 7 } : claim) });
  assert.strictEqual(wrongValue.verifiedResponse.status, "FAIL");
  assert.strictEqual(wrongValue.answer, answer);

  const missingMetric = await run({ answer, claims: claims.slice(1) });
  assert.strictEqual(missingMetric.verifiedResponse.status, "FAIL");
  assert.strictEqual(missingMetric.verifiedResponse.fallbackReason, "INVENTORY_CLAIM_COVERAGE");

  const unsupportedText = await run({ answer: `${answer} Nên nhập thêm vì hàng sắp hết.`, claims });
  assert.strictEqual(unsupportedText.verifiedResponse.status, "FAIL");
  assert.strictEqual(unsupportedText.verifiedResponse.fallbackReason, "INVENTORY_ANSWER_UNGROUNDED");

  const inconsistent = masking.protectInventorySnapshot({ metrics: { inventorySnapshot: { ...counts, positive_stock_product_count: 2 } } });
  assert.strictEqual(inconsistent.status, "insufficient");
  console.log("inventory commentary contract fixtures passed; current snapshot only; no provider calls");
})().catch((error) => { console.error(error); process.exit(1); });
