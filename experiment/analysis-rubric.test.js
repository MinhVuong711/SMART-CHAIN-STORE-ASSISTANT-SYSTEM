const assert = require("assert");
const fs = require("fs");
const { prepare, validatePrepared, normalizedScore, sha256 } = require("./scripts/prepare-analysis-rubric");

const first = prepare();
const second = prepare();
assert.strictEqual(validatePrepared(first), true);
assert.deepStrictEqual(first.blindMap, second.blindMap, "blind mapping must be deterministic");
assert.deepStrictEqual(first.result.rubricCandidateIds, ["Q019", "Q020", "Q021", "Q031"]);
assert(first.result.nullAudit.length > first.result.rubricCandidateIds.length, "null audit must not force every null into rubric");
assert.strictEqual(new Set(first.result.rows.map((row) => `${row.queryId}:${row.mode}`)).size, first.result.rows.length);
assert.strictEqual(normalizedScore(8), 1);
assert.strictEqual(normalizedScore(4), 0.5);
assert.strictEqual(normalizedScore(null), "");
for (const row of first.result.rows) {
  assert.strictEqual(row.sourceAnswerHash, sha256(row.answer));
  assert(row.question && row.answer !== undefined);
}
const q019Rule = first.result.rows.find((row) => row.queryId === "Q019" && row.mode === "RULE_ONLY");
assert(q019Rule, "same-query Rule output must be included when available");
assert.strictEqual(q019Rule.answer, first.result.rows.find((row) => row.queryId === "Q019" && row.mode === "RULE_ONLY").answer);
assert(first.scoringRows.every((row) => row.R1 === "" && row.R2 === "" && row.R3 === "" && row.R4 === ""));
assert(first.blindRows.every((row) => !row.mode), "blind rows must hide mode");
assert(first.humanRows.every((row) => !row.mode), "human sheet must hide mode");
assert(!JSON.stringify(first.result).includes("api_key"));
console.log("analysis rubric tests passed");
