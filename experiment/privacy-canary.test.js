const assert = require("assert");
const { mask } = require("../ai-service/services/differential-masking.service");
const { loadFixture, buildEvidence, sensitiveCanaries, analyze, scanCanaries } = require("./scripts/privacy-canary-analysis");

const fixture = loadFixture();
const evidence = buildEvidence(fixture);
const sensitive = sensitiveCanaries(fixture);
assert.strictEqual(fixture.fixtureType, "synthetic privacy test fixture");
assert.strictEqual(fixture.seed, 42);
assert.strictEqual(fixture.records.length, 60);
assert.strictEqual(scanCanaries(evidence, sensitive).length, sensitive.length);

// Control: without masking every known sensitive literal remains.
const noMasking = evidence;
assert.strictEqual(scanCanaries(noMasking, sensitive).length, sensitive.length);

// Full masking: protected literals disappear, while required aggregates remain.
const masked = mask(evidence, { required: ["customer_count", "total_orders", "total_revenue"] });
assert.strictEqual(masked.status, undefined);
assert.strictEqual(scanCanaries(masked, sensitive).length, 0);
for (const field of ["name", "email", "phone"]) {
  const values = fixture.records.map((row) => row[field]);
  assert.strictEqual(values.filter((value) => JSON.stringify(masked).includes(value)).length, 0, `${field} leaked`);
}
assert.deepStrictEqual(masked.metrics.customer_count, evidence.metrics.customer_count);
assert.deepStrictEqual(masked.metrics.total_orders, evidence.metrics.total_orders);
assert.deepStrictEqual(masked.metrics.total_revenue, Math.round(evidence.metrics.total_revenue * 100) / 100);
assert.match(masked.records[0].name, /^CUSTOMER_\d{3}$/);
assert.match(masked.records[0].metadata.owner.name, /^CUSTOMER_\d{3}$/);
assert.strictEqual(masked.records[0].metadata.owner.email, undefined);
assert.strictEqual(masked.records[0].metadata.owner.phone, undefined);
assert.strictEqual(masked.records[0].age, "20-29");
assert.strictEqual(masked.records[0].created_at, "2025-02-02");
assert.strictEqual(masked.records[0].publicLabel, "PUBLIC_CANARY_001");

// Same fixture and policy are deterministic. Tokens are traversal-based in the current service.
assert.deepStrictEqual(mask(evidence, { required: ["customer_count"] }), mask(evidence, { required: ["customer_count"] }));
const repeated = mask({ records: [{ name: "CANARY_NAME_REPEAT" }, { name: "CANARY_NAME_REPEAT" }] }, { tokenize: ["name"] });
assert.notStrictEqual(repeated.records[0].name, repeated.records[1].name);

// Required evidence validation and negative control.
assert.deepStrictEqual(mask({ metrics: {}, records: [] }, { required: ["customer_count"] }), { status: "REROUTE" });
const report = analyze(fixture);
assert.strictEqual(report.variants.find((v) => v.variant === "NO_MASKING").leakage.leakageRate, 1);
assert.strictEqual(report.variants.find((v) => v.variant === "FULL_MASKING").leakage.leakageRate, 0);
assert.strictEqual(report.variants.find((v) => v.variant === "FULL_MASKING").requiredFieldRetention.rate, 1);
console.log("privacy canary tests passed");
