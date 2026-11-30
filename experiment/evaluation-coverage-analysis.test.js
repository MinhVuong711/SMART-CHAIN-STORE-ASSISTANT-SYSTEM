const assert = require("assert");
const { percentile, buildCommonSet, classifyNull } = require("./scripts/evaluation-coverage-analysis");

assert.strictEqual(percentile([3, 1, 2], 0.5), 2);
assert.strictEqual(percentile([], 0.95), null);
const rows = new Map([["Q001", { intent: "revenue" }], ["Q002", { intent: "planning" }]]);
assert.strictEqual(classifyNull({ queryId: "Q001", evaluationReason: "ranking claim unavailable" }, {}, rows), "missing claim");
assert.strictEqual(classifyNull({ queryId: "Q002", evaluationReason: "" }, {}, rows), "planning/qualitative");
const summaries = [
  { mode: "A", _evaluated: [{ record: { queryId: "Q001" }, evaluation: { answerCorrect: true } }, { record: { queryId: "Q002" }, evaluation: { answerCorrect: null } }] },
  { mode: "B", _evaluated: [{ record: { queryId: "Q001" }, evaluation: { answerCorrect: false } }, { record: { queryId: "Q002" }, evaluation: { answerCorrect: true } }] },
  { mode: "C", _evaluated: [{ record: { queryId: "Q001" }, evaluation: { answerCorrect: true } }, { record: { queryId: "Q002" }, evaluation: { answerCorrect: true } }] },
];
const common = buildCommonSet(summaries, rows);
assert.deepStrictEqual(common.queryIds, ["Q001"]);
assert.strictEqual(common.comparison[0].accuracy, 1);
assert.strictEqual(common.comparison[1].accuracy, 0);
console.log("evaluation coverage analysis tests passed");
