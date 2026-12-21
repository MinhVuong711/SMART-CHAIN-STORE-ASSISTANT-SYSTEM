const assert = require("assert");
const axios = require("axios");
const sisd = require("../services/sisd.service");
const ai = require("../services/ai.service");
const evidence = require("../services/evidence-orchestration.service");
const reanchoring = require("../services/semantic-reanchoring.service");

async function run() {
  const summaryEvidence = {
    source: "fixture",
    period: "2026-12",
    metrics: { total_revenue: 79.72, total_orders: 11, customer_count: 5352 },
    records: [],
  };
  const routePlan = {
    route: "HYBRID",
    queryProfile: { intent: "summary", metrics: ["revenue", "order_count", "customer_count"] },
  };
  const claims = [
    { type: "numeric", metric: "total_revenue", value: 79.72 },
    { type: "numeric", metric: "total_orders", value: 11 },
    { type: "numeric", metric: "customer_count", value: 5352 },
  ];
  const dateOnly = reanchoring.verifyDraft({
    draftResponse: { answer: "Kết quả được tổng hợp từ ngày 2026-12.", claims },
    evidenceBundle: summaryEvidence,
    routePlan,
  });
  assert.strictEqual(dateOnly.status, "FAIL");
  assert.strictEqual(dateOnly.fallbackReason, "SUMMARY_ANSWER_COVERAGE");

  const complete = reanchoring.verifyDraft({
    draftResponse: { answer: "Báo cáo tổng quan tháng 12/2026: doanh thu 79,72; 11 đơn hàng; 5.352 khách hàng hiện có.", claims },
    evidenceBundle: summaryEvidence,
    routePlan,
  });
  assert.strictEqual(complete.status, "PASS");
  const wrongValueText = reanchoring.verifyDraft({
    draftResponse: { answer: "Báo cáo tổng quan tháng 12/2026: doanh thu 79,72; 12 đơn hàng; 5.352 khách hàng hiện có.", claims },
    evidenceBundle: summaryEvidence,
    routePlan,
  });
  assert.strictEqual(wrongValueText.status, "FAIL");
  assert.strictEqual(wrongValueText.fallbackReason, "SUMMARY_ANSWER_COVERAGE");
  const ambiguousSnapshot = reanchoring.verifyDraft({
    draftResponse: { answer: "Báo cáo tổng quan tháng 12/2026: doanh thu 79,72; 11 đơn hàng; số khách hàng 5.352.", claims },
    evidenceBundle: summaryEvidence,
    routePlan,
  });
  assert.strictEqual(ambiguousSnapshot.fallbackReason, "SUMMARY_SNAPSHOT_SCOPE");

  const fallback = evidence.buildRuleAnswer("summary", {
    report_period: "2011-11", total_revenue: 980645.75, total_orders: 2386,
    total_products: 4630, customer_count: 5352, daily_revenue: [{ date: "2011-11-30" }],
  });
  assert.match(fallback, /tháng 11\/2011/);
  assert.match(fallback, /980[,.]645/);
  assert.match(fallback, /2\.386 đơn hàng/);
  assert.match(fallback, /5\.352 khách hàng hiện có/);
  assert.doesNotMatch(fallback, /Hôm nay|VNĐ/);

  const noDataAnswer = evidence.buildRuleAnswer("summary", {
    report_period: "2099-01", total_revenue: 0, total_orders: 0, daily_revenue: [],
  });
  assert.match(noDataAnswer, /Không có dữ liệu giao dịch trong tháng 01\/2099/);

  const profile = sisd.analyze({ question: "Báo cáo tổng quan tháng này.", storeId: 1 }).profile;
  assert.strictEqual(profile.timeRange, "this_month");
  const resolved = await evidence.resolveDefaultPeriods(profile, 1, "fixture-token");
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: process.env.REPORT_TIME_ZONE || "Asia/Ho_Chi_Minh",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  assert.strictEqual(resolved.period.from, `${today.slice(0, 7)}-01`);
  assert.strictEqual(resolved.period.to, today);

  const originalGet = axios.get;
  try {
    axios.get = async (url) => {
      if (String(url).includes("/analytics/summary?")) {
        return { data: { total_orders: 8, total_revenue: 120, status_counts: {}, daily_revenue: [] } };
      }
      if (String(url).includes("/customers/aggregate/counts?")) {
        return { data: { customer_count: 17, customer_type_counts: { regular: 16, vip: 1 } } };
      }
      throw new Error("Unexpected fixture request");
    };
    const capabilityResult = await evidence.collectEvidence({
      queryProfile: {
        intent: "summary", metrics: ["revenue", "order_count", "customer_count"],
        access: { role: "admin" },
        capability: { id: "sales", question: "", metrics: ["revenue", "order_count"], statuses: [] },
      },
      routePlan: { route: "RULE" }, storeId: 1, token: "fixture-token",
    });
    assert.strictEqual(capabilityResult.status, "ok");
    assert.strictEqual(capabilityResult.evidence.metrics.customer_count, 17);
    assert.match(capabilityResult.data.answer, /Hiện có 17 khách hàng/);
  } finally {
    axios.get = originalGet;
  }

  const noDataPipeline = await ai.runPipeline({
    question: "Báo cáo tổng quan tháng 11 năm 2011.", storeId: 1,
    user: { access: { allowAI: true, allowCrossStore: true } },
    evidenceInput: { report_period: "2011-11", total_orders: 0, total_revenue: 0, daily_revenue: [] },
    draftInput: { answer: "SHOULD_NOT_BE_USED", claims },
  });
  assert.strictEqual(noDataPipeline.verifiedResponse.status, "NOT_APPLICABLE");
  assert.strictEqual(noDataPipeline.fallbackReason, "SUMMARY_PERIOD_NO_DATA");
  assert.doesNotMatch(noDataPipeline.answer, /SHOULD_NOT_BE_USED/);

  console.log("summary report contract tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
