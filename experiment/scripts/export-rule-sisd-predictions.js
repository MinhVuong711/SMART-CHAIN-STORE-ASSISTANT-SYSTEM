const fs = require("fs");
const path = require("path");
const intentService = require("../../ai-service/services/intent.service");

const CANONICAL = new Set(["revenue", "summary", "trend", "comparison", "top_products", "orders", "customers", "cause_analysis", "planning"]);
function canonicalize(intent) { return intent === "revenue_daily" ? "revenue" : intent; }

function run(inputFile, outputFile, repeat = 0) {
  const payload = JSON.parse(fs.readFileSync(inputFile, "utf8"));
  const records = payload.records || payload;
  const started = process.hrtime.bigint();
  let predictions = records.map((row) => canonicalize(intentService.detect(row.text)));
  for (let iteration = 0; iteration < repeat; iteration += 1) predictions = records.map((row) => canonicalize(intentService.detect(row.text)));
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  const result = {
    predictions: records.map((row, index) => ({ id: row.id, predictedIntent: predictions[index], productionIntent: intentService.detect(row.text) })),
    inference: { repetitions: repeat + 1, totalQueries: records.length * (repeat + 1), totalMs: elapsedMs, msPerQuery: elapsedMs / (records.length * (repeat + 1)) },
    outsideCanonicalCount: predictions.filter((intent) => !CANONICAL.has(intent)).length,
  };
  fs.writeFileSync(outputFile, `${JSON.stringify(result, null, 2)}\n`);
  return result;
}

if (require.main === module) {
  const [, , inputFile, outputFile, repeatArg] = process.argv;
  if (!inputFile || !outputFile) throw new Error("Usage: node export-rule-sisd-predictions.js INPUT OUTPUT [REPEAT]");
  console.log(JSON.stringify(run(path.resolve(inputFile), path.resolve(outputFile), Number(repeatArg || 0))));
}

module.exports = { CANONICAL, canonicalize, run };
