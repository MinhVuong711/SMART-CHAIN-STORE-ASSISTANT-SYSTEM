const assert = require("assert");
const ai = require("../services/ai.service");
const evidence = require("../services/evidence-orchestration.service");
const masking = require("../services/differential-masking.service");
const generation = require("../services/grounded-generation.service");
const reanchoring = require("../services/semantic-reanchoring.service");

const metric = "revenue_direction";
const fact = { currentValue: 120, comparisonValue: 100, direction: "increase",
  period: "2025-02-01/2025-02-28", comparisonPeriod: "2025-01-01/2025-01-31" };
const bundle = { source: "synthetic", metrics: { commentaryObservations: { [metric]: fact } }, records: [] };
const validDraft = { answer: "Nhận xét: doanh thu tăng.", claims: [{ type: "observation", metric,
  value: "increase", period: fact.period, comparisonPeriod: fact.comparisonPeriod }] };

(async () => {
  const protectedResult = masking.protectCommentary(bundle);
  assert.strictEqual(protectedResult.status, "ok");
  assert.deepStrictEqual(protectedResult.safeEvidence.metrics, { [metric]: "increase" });
  assert.deepStrictEqual(protectedResult.claimContract.requiredMetrics, [metric]);
  assert.ok(!JSON.stringify(protectedResult).includes("120"));
  assert.ok(!JSON.stringify(protectedResult).includes("100"));
  assert.strictEqual(masking.protectCommentary({ metrics: { commentaryObservations: {
    revenue_direction: { currentValue: null, comparisonValue: 100, direction: "increase", period: fact.period, comparisonPeriod: fact.comparisonPeriod },
  } } }).status, "insufficient", "null aggregate values must not be treated as zero/evidence");
  assert.strictEqual(masking.protectCommentary({ metrics: { commentaryObservations: {
    revenue_direction: { ...fact, direction: "decrease" },
  } } }).status, "insufficient", "direction must be recomputed from the pair of facts");

  const routePlan = { route: "HYBRID", queryProfile: { intent: "commentary" } };
  const good = reanchoring.verifyDraft({ draftResponse: validDraft, evidenceBundle: bundle, routePlan });
  assert.strictEqual(good.status, "PASS");
  for (const invalid of [
    { ...validDraft, claims: [{ ...validDraft.claims[0], value: "decrease" }] },
    { ...validDraft, claims: [{ ...validDraft.claims[0], period: "2025-03-01/2025-03-31" }] },
    { ...validDraft, claims: [] },
    { ...validDraft, answer: "Nhận xét: doanh thu tăng do khuyến mãi." },
    { ...validDraft, answer: "Nhận xét: doanh thu tăng 15%." },
    { ...validDraft, answer: "Nhận xét: doanh thu tăng; khách mua giảm." },
  ]) {
    assert.notStrictEqual(reanchoring.verifyDraft({ draftResponse: invalid, evidenceBundle: bundle, routePlan }).status, "PASS");
  }

  const productMetric = "product_units_direction";
  const productFact = { currentValue: 34, comparisonValue: 21, direction: "increase", period: "2025-03-01/2025-03-31", comparisonPeriod: "2025-01-30/2025-02-28" };
  const productBundle = { source: "synthetic", metrics: { commentaryObservations: { [productMetric]: productFact } }, records: [] };
  const productSafe = masking.protectCommentary(productBundle);
  assert.strictEqual(productSafe.status, "ok");
  assert.deepStrictEqual(productSafe.safeEvidence.metrics, { [productMetric]: "increase" });
  const productDraft = { answer: "Nhan xet: san luong san pham tang.", claims: [{ type: "observation", metric: productMetric, value: "increase", period: productFact.period, comparisonPeriod: productFact.comparisonPeriod }] };
  assert.strictEqual(reanchoring.verifyDraft({ draftResponse: productDraft, evidenceBundle: productBundle, routePlan }).status, "PASS");
  for (const invalid of [
    { ...productDraft, claims: [{ ...productDraft.claims[0], value: "decrease" }] },
    { ...productDraft, claims: [{ ...productDraft.claims[0], period: "2025-04-01/2025-04-30" }] },
    { ...productDraft, answer: "Sản lượng sản phẩm tăng do khuyến mãi." },
  ]) assert.notStrictEqual(reanchoring.verifyDraft({ draftResponse: invalid, evidenceBundle: productBundle, routePlan }).status, "PASS");

  const oldCollect = evidence.collectEvidence;
  try {
    evidence.collectEvidence = async () => ({ status: "ok", data: { insight: { topic: "business", text: "Đối chiếu tổng hợp theo hai kỳ.", remark: null } }, evidence: bundle });
    const request = { question: "Nhận xét doanh thu của cửa hàng", user: { role: "admin", access: { role: "admin", allowCrossStore: true } }, storeId: 1 };
    const accepted = await ai.runPipeline({ ...request, draftInput: validDraft });
    assert.notStrictEqual(accepted.routePlan.route, "RULE");
    assert.strictEqual(accepted.draftResponse.provider, null);
    assert.strictEqual(accepted.verifiedResponse.status, "PASS");
    assert.ok(accepted.answer.includes("doanh thu tăng"));

    const generationFallback = await ai.runPipeline({ ...request, draftInput: { answer: "Nhận xét: doanh thu tăng.", claims: validDraft.claims, _fallback: true, provider: "deterministic_grounded_fallback" } });
    assert.strictEqual(generationFallback.draftResponse, null, "deterministic generation output is not a model draft");
    assert.strictEqual(generationFallback.verifiedResponse.status, "NOT_RUN");
    assert.ok(!generationFallback.answer.includes("Nhận xét: doanh thu tăng."), "the deterministic adapter fallback must not be published as a model commentary draft");

    const rejected = await ai.runPipeline({ ...request, draftInput: { ...validDraft, answer: "Nhận xét: doanh thu tăng do khuyến mãi." } });
    assert.strictEqual(rejected.verifiedResponse.status, "FAIL");
    assert.ok(!rejected.answer.includes("khuyến mãi"));
    assert.ok(rejected.fallbackReason);

    evidence.collectEvidence = async () => ({ status: "ok", data: { insight: { topic: "business", text: "Chưa đủ dữ liệu để nhận xét.", remark: null } }, evidence: { metrics: { commentaryObservations: {} } } });
    const missing = await ai.runPipeline(request);
    assert.strictEqual(missing.verifiedResponse.status, "NOT_APPLICABLE");
    assert.strictEqual(missing.fallbackReason, "COMMENTARY_EVIDENCE_INSUFFICIENT");

    evidence.collectEvidence = async () => ({ status: "ok", data: { insight: { topic: "products", text: "Dữ liệu sản phẩm tổng hợp.", remark: null } }, evidence: productBundle });
    const productRequest = { question: "Nhận xét tình hình sản phẩm cửa hàng", user: { role: "admin", access: { role: "admin", allowCrossStore: true } }, storeId: 1 };
    const productResult = await ai.runPipeline({ ...productRequest, draftInput: productDraft });
    assert.notStrictEqual(productResult.routePlan.route, "RULE");
    assert.strictEqual(productResult.verifiedResponse.status, "PASS");
    assert.ok(productResult.answer.includes("san luong san pham tang"));
    evidence.collectEvidence = async () => ({ status: "ok", data: { insight: { topic: "products", text: "Không đủ chuỗi so sánh sản lượng.", remark: null } }, evidence: { metrics: { commentaryObservations: {} } } });
    const productMissing = await ai.runPipeline(productRequest);
    assert.strictEqual(productMissing.draftResponse, null);
    assert.strictEqual(productMissing.verifiedResponse.status, "NOT_APPLICABLE");
    assert.strictEqual(productMissing.fallbackReason, "COMMENTARY_EVIDENCE_INSUFFICIENT");
  } finally {
    evidence.collectEvidence = oldCollect;
  }
  console.log("commentary structured contract fixtures passed; no external provider calls");
})().catch((error) => { console.error(error); process.exit(1); });
