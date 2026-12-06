const fs = require("fs");
const path = require("path");
const { mask } = require("../../ai-service/services/differential-masking.service");

const DEFAULT_FIXTURE = path.join(__dirname, "..", "privacy", "canary-customers.json");
const DEFAULT_JSON = path.join(__dirname, "..", "results", "privacy-canary-analysis.json");
const DEFAULT_CSV = path.join(__dirname, "..", "results", "privacy-canary-analysis.csv");
const SENSITIVE_FIELDS = ["name", "email", "phone"];
const REQUIRED_FIELDS = ["customer_count", "total_orders", "total_revenue"];

function loadFixture(file = DEFAULT_FIXTURE) {
  const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  if (parsed.fixtureType !== "synthetic privacy test fixture" || !Array.isArray(parsed.records)) {
    throw new Error("Expected synthetic privacy test fixture");
  }
  return parsed;
}

function buildEvidence(fixture) {
  const sourceRecords = fixture.records;
  const records = sourceRecords.map((row) => ({
    customerId: row.customerId,
    name: row.name,
    email: row.email,
    phone: row.phone,
    age: row.age,
    annualSpend: row.annualSpend,
    created_at: row.created_at,
    publicLabel: row.publicLabel,
    metadata: { owner: { name: row.name, email: row.email, phone: row.phone } },
  }));
  const totalRevenue = records.reduce((sum, row) => sum + row.annualSpend, 0);
  return {
    source: "mall-customer-canary",
    period: "synthetic",
    filters: { metadata: { owner: { name: records[0].name, email: records[0].email, phone: records[0].phone } } },
    metrics: {
      customer_count: records.length,
      total_orders: records.length * 2,
      total_revenue: totalRevenue,
      public_canary: "PUBLIC_CANARY_001",
    },
    records,
  };
}

function sensitiveCanaries(fixture) {
  return fixture.records.flatMap((row) => [row.name, row.email, row.phone]);
}

function scanCanaries(value, canaries) {
  const serialized = JSON.stringify(value);
  return [...new Set(canaries.filter((canary) => serialized.includes(canary)))];
}

function fieldCanaries(fixture, field) {
  return fixture.records.map((row) => row[field]);
}

function countFieldLeaks(payload, fixture, field) {
  const canaries = fieldCanaries(fixture, field);
  return canaries.filter((canary) => JSON.stringify(payload).includes(canary)).length;
}

function requiredRetention(raw, safe) {
  const retained = REQUIRED_FIELDS.filter((field) => safe?.metrics?.[field] !== undefined);
  return {
    requiredFields: REQUIRED_FIELDS,
    retainedFields: retained,
    retainedCount: retained.length,
    totalCount: REQUIRED_FIELDS.length,
    rate: retained.length / REQUIRED_FIELDS.length,
    rawPresent: REQUIRED_FIELDS.every((field) => raw?.metrics?.[field] !== undefined),
  };
}

function variant(name, evidence, fixture) {
  const safe = name === "NO_MASKING"
    ? evidence
    : mask(evidence, { required: REQUIRED_FIELDS });
  const safeCanaries = scanCanaries(safe, sensitiveCanaries(fixture));
  const fields = Object.fromEntries(SENSITIVE_FIELDS.map((field) => {
    const raw = countFieldLeaks(evidence, fixture, field);
    const leaked = countFieldLeaks(safe, fixture, field);
    return [field, { rawCanaries: raw, leakedCanaries: leaked, leakageRate: raw ? leaked / raw : 0 }];
  }));
  const leakage = { rawCanaryCount: sensitiveCanaries(fixture).length, safeCanaryCount: safeCanaries.length, leakageCount: safeCanaries.length, leakageRate: safeCanaries.length / sensitiveCanaries(fixture).length };
  return {
    variant: name,
    safeEvidenceStatus: safe?.status || "OK",
    rawRecords: evidence.records.length,
    safeRecords: Array.isArray(safe?.records) ? safe.records.length : 0,
    rawBytes: Buffer.byteLength(JSON.stringify(evidence)),
    safeBytes: Buffer.byteLength(JSON.stringify(safe)),
    leakage,
    fields,
    requiredFieldRetention: requiredRetention(evidence, safe),
    negativeControlPreserved: JSON.stringify(safe).includes("PUBLIC_CANARY_001"),
    safeEvidence: safe,
  };
}

function analyze(fixture = loadFixture()) {
  const evidence = buildEvidence(fixture);
  const full = variant("FULL_MASKING", evidence, fixture);
  const noMasking = variant("NO_MASKING", evidence, fixture);
  return {
    fixtureType: fixture.fixtureType,
    seed: fixture.seed,
    sensitiveFields: SENSITIVE_FIELDS,
    requiredFields: REQUIRED_FIELDS,
    syntheticRecords: fixture.records.length,
    variants: [noMasking, full].map(({ safeEvidence, ...report }) => report),
    fieldResults: Object.fromEntries(SENSITIVE_FIELDS.map((field) => [field, {
      noMasking: noMasking.fields[field],
      fullMasking: full.fields[field],
    }])),
    tokenization: "Deterministic traversal tokens (CUSTOMER_###); the current service does not maintain a value-to-token map.",
    notes: [
      "Synthetic privacy test fixture only; not RetailQA or production data.",
      "Leakage is literal canary presence, not a Differential Privacy guarantee.",
    ],
  };
}

function writeReport(report, jsonFile = DEFAULT_JSON, csvFile = DEFAULT_CSV) {
  fs.mkdirSync(path.dirname(jsonFile), { recursive: true });
  fs.writeFileSync(jsonFile, `${JSON.stringify(report, null, 2)}\n`);
  const rows = ["variant,raw_canary_count,safe_canary_count,leakage_count,leakage_rate,required_field_retention,raw_records,safe_records,raw_bytes,safe_bytes"];
  for (const item of report.variants) {
    rows.push([item.variant, item.leakage.rawCanaryCount, item.leakage.safeCanaryCount, item.leakage.leakageCount, item.leakage.leakageRate, item.requiredFieldRetention.rate, item.rawRecords, item.safeRecords, item.rawBytes, item.safeBytes].join(","));
  }
  fs.writeFileSync(csvFile, `${rows.join("\n")}\n`);
}

if (require.main === module) {
  const fixture = loadFixture(process.argv[2] || DEFAULT_FIXTURE);
  const report = analyze(fixture);
  writeReport(report);
  console.log(JSON.stringify(report, null, 2));
}

module.exports = { DEFAULT_FIXTURE, REQUIRED_FIELDS, SENSITIVE_FIELDS, loadFixture, buildEvidence, sensitiveCanaries, scanCanaries, analyze, variant, writeReport };
