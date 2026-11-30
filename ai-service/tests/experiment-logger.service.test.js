const assert = require("assert");
const fs = require("fs");
const logger = require("../services/experiment-logger.service");
(async () => {
  const record = logger.createRecord({ queryId: "test-1", predictedIntent: "revenue", selectedRoute: "RULE", success: true });
  assert.strictEqual(record.trueIntent, null); assert.strictEqual(record.answerCorrect, null);
  assert.strictEqual(record.routingObservation.route, "RULE");
  await logger.log(record);
  const lines = fs.readFileSync(logger.RESULTS_FILE, "utf8").trim().split(/\r?\n/);
  const written = JSON.parse(lines[lines.length - 1]);
  assert.strictEqual(written.queryId, "test-1"); assert.strictEqual(written.routingObservation.success, true);
  console.log("experiment logger tests passed");
})().catch((err) => { console.error(err); process.exitCode = 1; });
