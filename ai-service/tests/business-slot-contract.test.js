const assert = require("assert");
const sisd = require("../services/sisd.service");
const evidence = require("../services/evidence-orchestration.service");
const ai = require("../services/ai.service");
const reanchoring = require("../services/semantic-reanchoring.service");
const masking = require("../services/differential-masking.service");
const axios = require("axios");

const cases = [
  { id: "pending-diacritic", q: "số đơn hàng chờ xử lí", intent: "orders", status: "pending" },
  { id: "pending-ascii", q: "so don hang cho xu li", intent: "orders", status: "pending" },
  { id: "pending-paraphrase", q: "có bao nhiêu đơn đang chờ xử lý?", intent: "orders", status: "pending" },
  { id: "cancelled", q: "số đơn hàng bị hủy là bao nhiêu", intent: "orders", status: "cancelled" },
  { id: "completed", q: "bao nhiêu đơn đã hoàn tất", intent: "orders", status: "completed" },
  { id: "status-distribution", q: "có bao nhiêu đơn đã hoàn tất và bị hủy", intent: "orders", statuses: ["completed", "cancelled"] },
  { id: "total-orders", q: "tổng số đơn hàng", intent: "orders", status: null },
  { id: "vip", q: "cửa hàng có bao nhiêu khách hàng VIP", intent: "customers", customerType: "vip" },
  { id: "regular", q: "đếm khách hàng regular", intent: "customers", customerType: "regular" },
  { id: "regular-natural", q: "bao nhiêu khách hàng thường?", intent: "customers", customerType: "regular" },
  { id: "regular-short", q: "số khách regular", intent: "customers", customerType: "regular" },
  { id: "regular-ascii", q: "bao nhieu khach hang thuong", intent: "customers", customerType: "regular" },
  { id: "regular-short-ascii", q: "so khach regular", intent: "customers", customerType: "regular" },
  { id: "latest-oldest", q: "đơn hàng mới nhất, cũ nhất", intent: "orders", operation: "extrema", extrema: ["latest", "oldest"] },
  { id: "latest-only", q: "đơn hàng mới nhất", intent: "orders", operation: "latest", extrema: ["latest"] },
  { id: "oldest-only", q: "đơn hàng cũ nhất", intent: "orders", operation: "oldest", extrema: ["oldest"] },
  { id: "iso-date", q: "doanh thu ngày 2011-12-05", intent: "revenue_daily", date: "2011-12-05" },
  { id: "localized-date", q: "doanh thu ngày 05/12/2011", intent: "revenue_daily", date: "2011-12-05" },
  { id: "year-boundary", q: "doanh thu ngày 01/01/2012", intent: "revenue_daily", date: "2012-01-01" },
  { id: "leap-day", q: "doanh thu ngày 29/02/2012", intent: "revenue_daily", date: "2012-02-29" },
];

let failed = 0;
for (const test of cases) {
  const result = sisd.analyze({ question: test.q, user: {}, storeId: 1 });
  const p = result.profile;
  const errors = [];
  if (p.intent !== test.intent) errors.push(`intent=${p.intent}, expected ${test.intent}`);
  if (test.status !== undefined && (p.filters?.status ?? null) !== test.status) errors.push(`status=${p.filters?.status ?? null}, expected ${test.status}`);
  if (test.statuses && JSON.stringify(p.filters?.statuses) !== JSON.stringify(test.statuses)) errors.push(`statuses=${JSON.stringify(p.filters?.statuses)}, expected ${JSON.stringify(test.statuses)}`);
  if (test.customerType && p.filters?.customer_type !== test.customerType) errors.push(`customer_type=${p.filters?.customer_type}, expected ${test.customerType}`);
  if (test.operation && p.operation !== test.operation) errors.push(`operation=${p.operation}, expected ${test.operation}`);
  if (test.extrema && JSON.stringify(p.extrema) !== JSON.stringify(test.extrema)) errors.push(`extrema=${JSON.stringify(p.extrema)}, expected ${JSON.stringify(test.extrema)}`);
  if (test.date && p.timeRange !== test.date) errors.push(`timeRange=${JSON.stringify(p.timeRange)}, expected ${test.date}`);
  if (errors.length) { failed += 1; console.error(`FAIL ${test.id}: ${errors.join("; ")}`); }
  else console.log(`PASS ${test.id}`);
}

const missingYear = sisd.analyze({ question: "doanh thu ngày 5/12", user: {}, storeId: 1 }).profile;
if (!(missingYear.ambiguity === "HIGH" && missingYear.failSafe && /năm|n[aă]m/i.test(missingYear.clarificationQuestion || ""))) {
  failed += 1;
  console.error(`FAIL missing-year: ambiguity=${missingYear.ambiguity}, clarification=${missingYear.clarificationQuestion}`);
} else console.log("PASS missing-year");

const invalidDate = sisd.analyze({ question: "doanh thu ngày 31/02/2011", user: {}, storeId: 1 }).profile;
if (!(invalidDate.ambiguity === "HIGH" && invalidDate.failSafe)) {
  failed += 1;
  console.error(`FAIL invalid-date: ambiguity=${invalidDate.ambiguity}, timeRange=${JSON.stringify(invalidDate.timeRange)}`);
} else console.log("PASS invalid-date");
const invalidLeapDay = sisd.analyze({ question: "doanh thu ngày 29/02/2011", user: {}, storeId: 1 }).profile;
if (!(invalidLeapDay.ambiguity === "HIGH" && invalidLeapDay.failSafe)) { failed += 1; console.error("FAIL invalid-leap-day"); }
else console.log("PASS invalid-leap-day");

const storeFixtures = {
  1: { total_orders: 17, status_counts: { pending: 2, completed: 13, cancelled: 2 }, customer_count: 11, customer_type_counts: { vip: 3, regular: 8 } },
  2: { total_orders: 41, status_counts: { pending: 7, completed: 30, cancelled: 4 }, customer_count: 21, customer_type_counts: { vip: 1, regular: 20 } },
};
for (const [storeId, data] of Object.entries(storeFixtures)) {
  const pendingProfile = sisd.analyze({ question: "số đơn hàng chờ xử lí", user: {}, storeId: Number(storeId) }).profile;
  const pendingAnswer = evidence.buildRuleAnswer("orders", data, pendingProfile);
  const expectedPending = storeId === "1" ? 2 : 7;
  if (!pendingAnswer.includes(String(expectedPending)) || pendingAnswer.includes(String(data.total_orders))) {
    failed += 1;
    console.error("FAIL store-" + storeId + "-pending-answer: " + pendingAnswer);
  } else console.log("PASS store-" + storeId + "-pending-answer");

  const vipProfile = sisd.analyze({ question: "cửa hàng có bao nhiêu khách VIP", user: {}, storeId: Number(storeId) }).profile;
  const vipAnswer = evidence.buildRuleAnswer("customers", data, vipProfile);
  const expectedVip = storeId === "1" ? 3 : 1;
  if (!vipAnswer.includes(String(expectedVip)) || vipAnswer.includes(String(data.customer_type_counts.regular))) {
    failed += 1;
    console.error("FAIL store-" + storeId + "-vip-answer: " + vipAnswer);
  } else console.log("PASS store-" + storeId + "-vip-answer");
}

const cancelProfile = sisd.analyze({ question: "số đơn hàng bị hủy là bao nhiêu", user: {}, storeId: 1 }).profile;
const cancelAnswer = evidence.buildRuleAnswer("orders", storeFixtures[1], cancelProfile);
if (!cancelAnswer.includes("2") || cancelAnswer.includes("17")) { failed += 1; console.error("FAIL cancelled-answer: " + cancelAnswer); }
else console.log("PASS cancelled-answer");
const distributionProfile = sisd.analyze({ question: "có bao nhiêu đơn đã hoàn tất và bị hủy", user: {}, storeId: 1 }).profile;
const distributionAnswer = evidence.buildRuleAnswer("orders", storeFixtures[1], distributionProfile);
if (!distributionAnswer.includes("13") || !distributionAnswer.includes("2") || distributionAnswer.includes("17")) { failed += 1; console.error("FAIL status-distribution-answer: " + distributionAnswer); }
else console.log("PASS status-distribution-answer");

(async () => {
  for (const [storeId, data] of Object.entries(storeFixtures)) {
    const user = { role: "admin", access: { role: "admin", allowAI: true, allowCrossStore: true, allowedStoreIds: [Number(storeId)] } };
    for (const [question, expected] of [
      ["số đơn hàng chờ xử lí", storeId === "1" ? "2" : "7"],
      ["số đơn hàng bị hủy là bao nhiêu", storeId === "1" ? "2" : "4"],
      ["cửa hàng có bao nhiêu khách hàng VIP", storeId === "1" ? "3" : "1"],
      ["bao nhiêu khách hàng thường?", storeId === "1" ? "8" : "20"],
      ["cua hang co bao nhieu khach hang vip", storeId === "1" ? "3" : "1"],
      ["so khach regular", storeId === "1" ? "8" : "20"],
      ["bao nhieu khach hang thuong", storeId === "1" ? "8" : "20"],
      ["số khách regular", storeId === "1" ? "8" : "20"],
      ["tổng số khách hàng", storeId === "1" ? "11" : "21"],
      ["tổng số đơn hàng", String(data.total_orders)],
    ]) {
      const result = await ai.runPipeline({ question, user, storeId: Number(storeId), evidenceInput: data, draftInput: { answer: "untrusted", claims: [] }, runtime: "fixture" });
      assert.strictEqual(result.routePlan.route, "RULE", "direct count must use deterministic Rule route");
      assert.ok(result.answer.includes(expected), "Store " + storeId + " got wrong count for " + question + ": " + result.answer);
      if (/vip/i.test(question)) {
        assert.strictEqual(result.queryProfile.filters.customer_type, "vip", "Router/pipeline must retain the VIP slot");
        assert.ok(!result.answer.includes(String(data.customer_type_counts.regular)), "VIP response must not substitute regular customers");
      }
      if (/regular|khach thuong/.test(sisd.normalize(question))) {
        assert.strictEqual(result.queryProfile.filters.customer_type, "regular", "Router/pipeline must retain the regular slot");
        assert.ok(!result.answer.includes(String(data.customer_count)), "regular response must not substitute the total customer count");
      }
      if (/tong so khach hang/.test(sisd.normalize(question))) {
        assert.strictEqual(result.queryProfile.metrics[0], "customer_count", "total customers must remain distinct from customer-type counts");
        assert.strictEqual(result.queryProfile.filters.customer_type, undefined);
      }
      assert.strictEqual(result.verifiedResponse.status, "NOT_APPLICABLE", "RULE does not claim Module 6 executed");
    }
  }

  const regularProfile = sisd.analyze({ question: "bao nhiêu khách hàng thường?", user: {}, storeId: 1 }).profile;
  assert.strictEqual(regularProfile.filters.customer_type, "regular");
  assert.strictEqual(regularProfile.metrics[0], "regular_customer_count");
  const noTypeEvidenceAnswer = evidence.buildRuleAnswer("customers", { customer_count: 11 }, regularProfile);
  assert.ok(!noTypeEvidenceAnswer.includes("11"), "missing regular evidence must not fall back to total customers");
  const customerBundleForPrivacy = evidence.toEvidenceBundle("customers", "current", { store_id: 1 }, {
    customer_count: 11,
    customer_type_counts: { regular: 8, vip: 3 },
  });
  assert.deepStrictEqual(customerBundleForPrivacy.records, [], "customer aggregate evidence must not include customer rows");
  assert.ok(!JSON.stringify(customerBundleForPrivacy).match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:\+?84|0)[ .-]?(?:\d[ .-]?){8,10}/i), "aggregate evidence must not expose email or phone patterns");

  const explicitProfile = sisd.analyze({ question: "doanh thu ngày 05/12/2011", user: {}, storeId: 1 }).profile;
  const dateResult = await ai.runPipeline({ question: "doanh thu ngày 05/12/2011", user: { role: "admin", access: { role: "admin", allowAI: true, allowCrossStore: true, allowedStoreIds: [1] } }, storeId: 1, evidenceInput: { daily_revenue: [{ date: "2011-12-04", revenue: 100 }, { date: "2011-12-05", revenue: 200 }] }, runtime: "fixture" });
  assert.strictEqual(explicitProfile.explicitDate, "2011-12-05");
  assert.ok(dateResult.answer.includes("05/12/2011") && dateResult.answer.includes("200") && !dateResult.answer.includes("100"), "explicit day must not substitute a neighboring date");

  const missingYearResult = await ai.runPipeline({ question: "doanh thu ngày 5/12", user: {}, storeId: 1, evidenceInput: storeFixtures[1], runtime: "fixture" });
  assert.strictEqual(missingYearResult.routePlan.route, "CLARIFICATION");
  assert.strictEqual(missingYearResult.evidenceBundle, null);

  const exactWindow = await evidence.resolveDefaultPeriods({ timePolicy: "EXPLICIT_DAY", timeRange: "2011-12-05" }, 1, null);
  assert.deepStrictEqual(exactWindow, { period: { from: "2011-12-05", to: "2011-12-05" }, periods: [] });
  const originalAxiosGet = axios.get;
  const requestedUrls = [];
  axios.get = async (url) => {
    requestedUrls.push(String(url));
    return { data: [{ date: "2011-12-05", revenue: 200, order_count: 3 }] };
  };
  try {
    const collectedDate = await evidence.collectEvidence({ queryProfile: explicitProfile, routePlan: { route: "RULE" }, storeId: 1, token: "fixture-token", runtime: "production" });
    assert.strictEqual(collectedDate.status, "ok");
    assert.ok(requestedUrls.some((url) => url.includes("from=2011-12-05") && url.includes("to=2011-12-05")), "Analytics inclusive date bounds must map to the exact one-day SQL half-open interval");
  } finally {
    axios.get = originalAxiosGet;
  }

  const statusBundle = evidence.toEvidenceBundle("orders", "current", { store_id: 1 }, { total_orders: 17, status_counts: { pending: 2, completed: 13, cancelled: 2 } });
  assert.strictEqual(statusBundle.metrics.pending_orders, 2);
  const pendingProfile = sisd.analyze({ question: "số đơn hàng chờ xử lí", user: {}, storeId: 1 }).profile;
  const protectedStatus = masking.protect({ evidenceBundle: statusBundle, queryProfile: pendingProfile, routePlan: { route: "HYBRID" } });
  assert.ok(protectedStatus.claimContract.claimableMetrics.includes("pending_orders"));
  const statusRoute = { route: "HYBRID", queryProfile: pendingProfile };
  assert.strictEqual(reanchoring.verifyDraft({ draftResponse: { answer: "Tổng đơn là 17.", claims: [{ type: "numeric", metric: "total_orders", value: 17 }] }, evidenceBundle: statusBundle, routePlan: statusRoute }).status, "FAIL");
  assert.strictEqual(reanchoring.verifyDraft({ draftResponse: { answer: "Có 2 đơn chờ xử lý.", claims: [{ type: "numeric", metric: "pending_orders", value: 2 }] }, evidenceBundle: statusBundle, routePlan: statusRoute }).status, "PASS");

  const originalCustomerAxiosGet = axios.get;
  let customerAggregateUrl = "";
  axios.get = async (url) => { customerAggregateUrl = String(url); return { data: { store_id: 1, customer_count: 11, customer_type_counts: { regular: 8, vip: 3 } } }; };
  try {
    const customerAggregate = await evidence.getCustomerTypeCounts(1, "fixture-token");
    assert.ok(customerAggregateUrl.includes("/customers/aggregate/counts?store_id=1"));
    assert.deepStrictEqual(customerAggregate.customer_type_counts, { regular: 8, vip: 3 });
    const customerBundle = evidence.toEvidenceBundle("customers", "current", { store_id: 1 }, customerAggregate);
    assert.strictEqual(customerBundle.metrics.vip_customer_count, 3);
    assert.strictEqual(customerBundle.metrics.regular_customer_count, 8);
    assert.ok(!customerBundle.records.some((row) => row.email || row.phone || row.name), "customer aggregate evidence must contain no PII rows");
    const collectedRegular = await evidence.collect({ intent: "customers", storeId: 1, token: "fixture-token", customerType: "regular" });
    assert.ok(customerAggregateUrl.includes("/customers/aggregate/counts?store_id=1"));
    assert.strictEqual(collectedRegular.evidence.metrics.regular_customer_count, 8);
    assert.deepStrictEqual(collectedRegular.evidence.records, []);
    const collectedTotal = await evidence.collect({ intent: "customers", storeId: 1, token: "fixture-token" });
    assert.ok(customerAggregateUrl.includes("/customers/aggregate/counts?store_id=1"), "total customer count must use the aggregate endpoint, never customer rows");
    assert.strictEqual(collectedTotal.evidence.metrics.customer_count, 11);
    assert.deepStrictEqual(collectedTotal.evidence.records, []);
  } finally {
    axios.get = originalCustomerAxiosGet;
  }

  const unsupportedOrder = await ai.runPipeline({ question: "đơn hàng mới nhất, cũ nhất", user: { role: "admin", access: { role: "admin", allowAI: true, allowCrossStore: true, allowedStoreIds: [1] } }, storeId: 1, runtime: "production" });
  assert.strictEqual(unsupportedOrder.evidenceBundle, null);
  assert.match(unsupportedOrder.answer, /chưa cung cấp phép truy vấn an toàn/);

  const scopeConflict = await ai.runPipeline({ question: "có bao nhiêu khách VIP ở Store 2", user: { role: "admin", access: { role: "admin", allowAI: true, allowCrossStore: true, allowedStoreIds: [1] } }, storeId: 1, evidenceInput: storeFixtures[1], runtime: "fixture" });
  assert.strictEqual(scopeConflict.routePlan.route, "SAFE_REDIRECT");
  assert.strictEqual(scopeConflict.evidenceBundle, null);

  const emptyStatus = evidence.buildRuleAnswer("orders", { status_counts: {} }, cancelProfile);
  assert.ok(emptyStatus.includes("0 đơn"), "a successful aggregate with an absent status means zero");
  const missingStatus = evidence.buildRuleAnswer("orders", { total_orders: 17 }, cancelProfile);
  assert.match(missingStatus, /không có phân bố trạng thái/);

  const guarded = reanchoring.verifyDraft({
    draftResponse: { answer: "Tổng cộng 17 đơn.", claims: [{ type: "numeric", metric: "total_orders", value: 17 }] },
    evidenceBundle: { metrics: { total_orders: 17, pending_orders: 2 } },
    routePlan: { route: "HYBRID", queryProfile: { intent: "orders", filters: { status: "pending" } } },
  });
  assert.strictEqual(guarded.status, "FAIL", "Module 6 must reject total-orders claim for pending query");
  const grounded = reanchoring.verifyDraft({
    draftResponse: { answer: "Có 2 đơn đang chờ xử lý.", claims: [{ type: "numeric", metric: "pending_orders", value: 2 }] },
    evidenceBundle: { metrics: { pending_orders: 2 } },
    routePlan: { route: "HYBRID", queryProfile: { intent: "orders", filters: { status: "pending" } } },
  });
  assert.strictEqual(grounded.status, "PASS");

  const total = 50;
  if (failed) { console.error("Business slot contract: " + failed + "/" + total + " failed"); process.exitCode = 1; }
  else console.log("Business slot contract: " + total + "/" + total + " passed");
})().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
