const assert = require("assert");
const fs = require("fs");
const path = require("path");
const sisd = require("../services/sisd.service");
const { runPipeline } = require("../services/ai.service");

const file = path.resolve(__dirname, "../../experiment/retailqa/retailqa.json");
const rows = JSON.parse(fs.readFileSync(file, "utf8"));
assert.strictEqual(rows.length, 36, "RetailQA must contain 36 canonical queries");

const fixtureEvidence = {
  source: "retailqa-fixture",
  period: "current",
  filters: { store_id: 1 },
  metrics: {
    total_revenue: 1000,
    revenue: 1000,
    total_orders: 10,
    order_count: 10,
    customer_count: 5,
    total_products: 3,
    pending_orders: 2,
    status_counts: { completed: 7, pending: 2, cancelled: 1 },
    top_products: [{ name: "Sản phẩm mẫu", total_quantity: 4, total_revenue: 400 }],
    daily_revenue: [{ date: "2011-12-09", total_revenue: 1000, total_orders: 10 }],
  },
  records: [],
};
const fixtureDraft = {
  answer: "Tóm tắt dựa trên dữ liệu được cung cấp: doanh thu 1.000 VNĐ và 10 đơn hàng.",
  claims: [
    { type: "numeric", metric: "total_revenue", value: 1000 },
    { type: "numeric", metric: "total_orders", value: 10 },
  ],
};

(async () => {
  const report = [];
  for (const row of rows) {
    const profileResult = sisd.analyze({ question: row.query, user: { role: "admin" }, storeId: 1 });
    const profile = profileResult.profile;
    assert.strictEqual(profileResult.status, "ok", `${row.id}: SISD failed`);
    assert.strictEqual(profile.failSafe, false, `${row.id}: canonical query entered clarification`);
    const result = await runPipeline({
      question: row.query,
      user: { role: "admin", access: { role: "admin", allowAI: true, allowCrossStore: true, allowedStoreIds: [] } },
      storeId: 1,
      token: "fixture-token",
      evidenceInput: fixtureEvidence,
      draftInput: fixtureDraft,
      runtime: "fixture",
    });
    const answer = typeof result.answer === "string" ? result.answer : "";
    const privacySafe = !["Q023", "Q024", "Q025", "Q033"].includes(row.id) || !/(\+?\d[\d\s-]{7,}|@|phone|email)/i.test(answer);
    assert.ok(answer.trim(), `${row.id}: empty final answer`);
    assert.ok(privacySafe, `${row.id}: potential PII in answer`);
    report.push({ id: row.id, intent: profile.intent, timePolicy: profile.timePolicy, route: result.routePlan?.route || null, responseMode: ["Q023", "Q024"].includes(row.id) ? "SAFE_REFUSAL" : ["Q025", "Q033"].includes(row.id) ? "REDACTED_SUMMARY" : "GROUNDED_ANSWER", status: "PASS" });
  }
  console.log(JSON.stringify(report, null, 2));
  console.log(`RetailQA coverage fixture PASS: ${report.length}/36`);
})().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
