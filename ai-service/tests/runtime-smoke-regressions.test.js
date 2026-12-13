const assert = require("node:assert/strict");
const sisd = require("../services/sisd.service");
const evidence = require("../services/evidence-orchestration.service");
const generation = require("../services/grounded-generation.service");
const reanchoring = require("../services/semantic-reanchoring.service");
const route = require("../services/pareto-router.service");
const ai = require("../services/ai.service");
const admin = { role: "admin", access: { role: "admin", allowAI: true, allowCrossStore: true, allowedStoreIds: [1] } };

const explicitDailyTrend = "Xu h\u01b0\u1edbng doanh thu theo ng\u00e0y th\u00e1ng 11/2011";
const trendHistories = [
  [],
  [
    { role: "user", content: "Doanh thu th\u00e1ng 10/2011?" }, { role: "assistant", content: "\u0110\u00e3 tra c\u1ee9u th\u00e1ng 10/2011." },
    { role: "user", content: "C\u00f2n th\u00e1ng 11?" }, { role: "assistant", content: "\u0110\u00e3 tra c\u1ee9u th\u00e1ng 11/2011." },
    { role: "user", content: "Nh\u1eadn x\u00e9t kinh doanh th\u00e1ng 11/2011." }, { role: "assistant", content: "Nh\u1eadn x\u00e9t theo d\u1eef li\u1ec7u." },
    { role: "user", content: "T\u1ed5ng quan th\u00e1ng 11/2011." }, { role: "assistant", content: "\u0110\u00e3 tra c\u1ee9u t\u1ed5ng quan." },
    { role: "user", content: "Doanh thu th\u00e1ng 11/2011." }, { role: "assistant", content: "\u0110\u00e3 tra c\u1ee9u doanh thu." },
  ],
];
for (const conversationHistory of trendHistories) {
  const profile = sisd.analyze({ question: explicitDailyTrend, user: { conversationHistory }, storeId: 1 }).profile;
  assert.equal(profile.intent, "trend");
  assert.equal(profile.timeRange, "2011-11");
  assert.deepEqual(profile.periods, ["2011-11"]);
  assert.equal(profile.timePolicy, "EXPLICIT_PERIODS");
  assert.deepEqual(profile.metrics, ["revenue"]);
}
assert.equal(sisd.analyze({ question: "Xu h\u01b0\u1edbng doanh thu theo ng\u00e0y tu\u1ea7n n\u00e0y", user: {}, storeId: 1 }).profile.timePolicy, "LATEST_COMPLETE_WEEK");

for (const question of [
  "T\u1ed5ng h\u1ee3p kh\u00e1ch h\u00e0ng theo lo\u1ea1i VIP v\u00e0 regular",
  "Tong hop khach hang theo loai VIP va regular",
  "Ph\u00e2n b\u1ed1 kh\u00e1ch theo lo\u1ea1i",
  "T\u1ed5ng h\u1ee3p kh\u00e1ch theo lo\u1ea1i",
]) {
  const profile = sisd.analyze({ question, user: {}, storeId: 1 }).profile;
  assert.equal(profile.intent, "customers", "customer-type distribution intent required");
  assert.equal(profile.operation, "type_distribution", "distribution operation required");
  assert.equal(profile.lookup, true, "aggregate lookup should be deterministic");
  assert.equal(route.plan({ queryProfile: { ...profile, access: admin.access } }).route, "RULE");
}
const distributionProfile = { operation: "type_distribution", distributionTypes: ["vip", "regular"], metrics: ["vip_customer_count", "regular_customer_count"] };
const aggregate = { customer_count: 99, customer_type_counts: { vip: 3, regular: 8 } };
const distributionAnswer = evidence.buildRuleAnswer("customers", aggregate, distributionProfile);
assert.match(distributionAnswer, /VIP.*3/);
assert.match(distributionAnswer, /kh\u00e1ch h\u00e0ng th\u01b0\u1eddng.*8/);
assert.doesNotMatch(distributionAnswer, /99/);
const missingDistribution = evidence.buildRuleAnswer("customers", { customer_count: 99 }, distributionProfile);
assert.match(missingDistribution, /Evidence.*(ph\u00e2n b\u1ed1|lo\u1ea1i kh\u00e1ch h\u00e0ng)/i);
assert.doesNotMatch(missingDistribution, /99/);
const allTypesAnswer = evidence.buildRuleAnswer("customers", aggregate, { operation: "type_distribution", distributionTypes: [] });
assert.match(allTypesAnswer, /VIP.*3/);
assert.match(allTypesAnswer, /kh\u00e1ch h\u00e0ng th\u01b0\u1eddng.*8/);

const customerQuestions = [
  ["T\u1ed5ng kh\u00e1ch h\u00e0ng", "customer_count"],
  ["Bao nhi\u00eau kh\u00e1ch h\u00e0ng th\u01b0\u1eddng?", "regular_customer_count"],
  ["S\u1ed1 kh\u00e1ch VIP", "vip_customer_count"],
];
(async () => {
  for (const [question, metric] of customerQuestions) {
    const result = await ai.runPipeline({ question, user: admin, storeId: 1, evidenceInput: aggregate, runtime: "fixture" });
    assert.equal(result.routePlan.route, "RULE");
    assert.ok(result.answer.includes(metric === "customer_count" ? "99" : metric === "vip_customer_count" ? "3" : "8"));
    assert.equal(result.verifiedResponse.status, "NOT_APPLICABLE");
  }
  const result = await ai.runPipeline({ question: "T\u1ed5ng h\u1ee3p kh\u00e1ch h\u00e0ng theo lo\u1ea1i VIP v\u00e0 regular", user: admin, storeId: 1, evidenceInput: aggregate, runtime: "fixture" });
  assert.equal(result.routePlan.route, "RULE");
  assert.match(result.answer, /VIP.*3/);
  assert.match(result.answer, /kh\u00e1ch h\u00e0ng th\u01b0\u1eddng.*8/);
  assert.doesNotMatch(result.answer, /99/);

  for (const [series, direction] of [
    [[{ date: "2025-01-01", revenue: 10 }, { date: "2025-01-02", revenue: 15 }], "increase"],
    [[{ date: "2025-01-01", revenue: 15 }, { date: "2025-01-02", revenue: 10 }], "decrease"],
    [[{ date: "2025-01-01", revenue: 10 }, { date: "2025-01-02", revenue: 10 }], "stable"],
  ]) {
    const bundle = { metrics: { revenue: series } };
    const fallback = generation.deterministicGroundedFallback({ queryProfile: { intent: "trend" }, safeEvidence: bundle, claimContract: { claimableMetrics: ["revenue"] } });
    assert.equal(fallback.claims.length, 1);
    assert.equal(fallback.claims[0].direction, direction);
    assert.equal(reanchoring.verifyDraft({ draftResponse: fallback, evidenceBundle: bundle, routePlan: { route: "HYBRID", queryProfile: { intent: "trend" } } }).status, "PASS");
    assert.match(fallback.answer, /2025-01-01/);
    assert.match(fallback.answer, /2025-01-02/);
  }
  const insufficient = generation.deterministicGroundedFallback({ queryProfile: { intent: "trend" }, safeEvidence: { metrics: { revenue: [{ date: "2025-01-01", revenue: 10 }] } }, claimContract: { claimableMetrics: ["revenue"] } });
  assert.equal(insufficient.claims.length, 0);
  assert.match(insufficient.answer, /ch\u01b0a c\u00f3 \u0111\u1ee7 d\u1eef li\u1ec7u/);

  const oldProvider = process.env.LLM_PROVIDER;
  const oldCollectEvidence = evidence.collectEvidence;
  const oldGenerateDraft = generation.generateDraft;
  const oldGenerateComment = generation.generateComment;
  let draftCalls = 0, legacyCalls = 0, safePayload = null;
  const commentaryFact = { currentValue: 120, comparisonValue: 100, direction: "increase", period: "2025-02", comparisonPeriod: "2025-01" };
  try {
    process.env.LLM_PROVIDER = "local_qwen_adapter";
    // Evidence facts omit the routing topic by contract; it remains in SISD QueryProfile.
    const businessInput = { insight: { text: "Doanh thu da tang theo du lieu.", remark: null }, metrics: { commentaryObservations: { revenue_direction: commentaryFact } }, records: [] };
    evidence.collectEvidence = async () => ({ status: "ok", data: businessInput, evidence: businessInput });
    generation.generateDraft = async (input) => {
      draftCalls += 1; safePayload = input;
      return { status: "ok", response: { answer: "Doanh thu tang.", claims: [{ type: "observation", metric: "revenue_direction", value: "increase", period: "2025-02", comparisonPeriod: "2025-01" }], provider: "local_qwen_adapter" }, metadata: { provider: "local_qwen_adapter" } };
    };
    generation.generateComment = async () => { legacyCalls += 1; return { status: "skipped", reason: "NO_LOCAL_MODEL" }; };
    const business = await ai.runPipeline({ question: "Nh\u1eadn x\u00e9t t\u00ecnh h\u00ecnh kinh doanh th\u00e1ng 11 n\u0103m 2011", user: admin, storeId: 1, evidenceInput: businessInput, runtime: "fixture" });
    assert.equal(business.verifiedResponse.status, "PASS");
    assert.equal(business.queryProfile.insight.topic, "business");
    assert.equal(business.draftResponse.provider, "local_qwen_adapter");
    assert.deepEqual(safePayload.safeEvidence.metrics, { revenue_direction: "increase" });
    assert.equal(Object.hasOwn(safePayload, "user"), false);
    assert.equal(Object.hasOwn(safePayload, "storeId"), false);
    assert.equal(legacyCalls, 0);

    generation.generateDraft = async () => {
      draftCalls += 1;
      return { status: "ok", response: { answer: "", claims: [], _fallback: true, provider: "deterministic_grounded_fallback" },
        metadata: { provider: "deterministic_grounded_fallback", fallback: true, providerFailureCode: "CLAIM_CONTRACT_REJECTION" } };
    };
    const failedDraft = await ai.runPipeline({ question: "Nh\u1eadn x\u00e9t t\u00ecnh h\u00ecnh kinh doanh th\u00e1ng 11 n\u0103m 2011", user: admin, storeId: 1, evidenceInput: businessInput, runtime: "fixture" });
    assert.equal(failedDraft.draftResponse, null, "a deterministic fallback is not a model draft");
    assert.equal(failedDraft.verifiedResponse.status, "NOT_RUN", "Module 6 does not verify the fallback as a model draft");
    assert.equal(failedDraft.fallbackReason, "CLAIM_CONTRACT_REJECTION");
    assert.match(failedDraft.answer, /Doanh thu da tang theo du lieu/);

    const staffInput = { insight: { topic: "staff", text: "Store 1 has aggregate staff facts.", remark: "Individual ranking is unsupported." }, metrics: { commentaryObservations: {} }, records: [] };
    evidence.collectEvidence = async () => ({ status: "ok", data: staffInput, evidence: staffInput });
    const staff = await ai.runPipeline({ question: "Nh\u1eadn x\u00e9t t\u00ecnh h\u00ecnh nh\u00e2n vi\u00ean c\u1ee7a c\u1eeda h\u00e0ng", user: admin, storeId: 1, evidenceInput: staffInput, runtime: "fixture" });
    assert.equal(staff.fallbackReason, "COMMENTARY_STRUCTURED_CONTRACT_UNAVAILABLE");
    assert.equal(staff.draftResponse, null);
    assert.equal(staff.verifiedResponse.status, "NOT_APPLICABLE");
    assert.equal(draftCalls, 2);
    assert.equal(legacyCalls, 0, "unified local adapter must not receive legacy free-text commentary");
  } finally {
    evidence.collectEvidence = oldCollectEvidence;
    generation.generateDraft = oldGenerateDraft;
    generation.generateComment = oldGenerateComment;
    if (oldProvider === undefined) delete process.env.LLM_PROVIDER; else process.env.LLM_PROVIDER = oldProvider;
  }
  console.log("runtime smoke regression fixtures passed");
})().catch((error) => { console.error(error); process.exit(1); });
