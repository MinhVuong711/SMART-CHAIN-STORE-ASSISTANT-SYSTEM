const assert = require("assert");
const { FAILURE_CATEGORIES, classifyFailure, modeGroundedness } = require("./scripts/groundedness-analysis");

assert.ok(FAILURE_CATEGORIES.includes("UNKNOWN"));
assert.strictEqual(classifyFailure(
  { groundTruth: { type: "numeric" }, claims: [{ type: "numeric", metric: "x", value: 2 }] },
  { answerCorrect: false, evaluationReason: "structured numeric claim" },
  { intent: "revenue" },
), "FACTUAL_NUMERIC_MISMATCH");
assert.strictEqual(classifyFailure(
  { groundTruth: { type: "numeric" }, claims: [] },
  { answerCorrect: null, evaluationReason: "structured claims unavailable", reanchorStatus: "FAIL" },
  { intent: "summary" },
), "MISSING_CLAIM");
assert.strictEqual(classifyFailure(
  { groundTruth: { type: "evidence" }, claims: [{ type: "numeric", metric: "x", value: 1 }] },
  { answerCorrect: null, evaluationReason: "NON_DETERMINISTIC", reanchorStatus: "FAIL" },
  { intent: "cause_analysis" },
), "QUALITATIVE_CAUSE_ANALYSIS");
assert.strictEqual(classifyFailure(
  { groundTruth: { type: "evidence" }, claims: [{ type: "ranking", metric: "top_products", value: "token" }] },
  { answerCorrect: null, evaluationReason: "NON_DETERMINISTIC", reanchorStatus: "FAIL", reanchorIssues: ["ranking claim conflicts with evidence"] },
  { intent: "top_products" },
), "CLAIM_CONTRACT_MISMATCH");
assert.strictEqual(classifyFailure(
  { groundTruth: { type: "numeric" }, claims: [] },
  { answerCorrect: null, evaluationReason: "unexplained", reanchorStatus: "FAIL" },
  { intent: "general" },
), "MISSING_CLAIM");
const summary = modeGroundedness("FIXTURE", { evaluated: [
  { record: { queryId: "A", llmUsed: true, reanchorStatus: "FAIL", claims: [] }, evaluation: { answerCorrect: null, reanchorStatus: "FAIL", evaluationReason: "structured claims unavailable" } },
  { record: { queryId: "B", llmUsed: true, reanchorStatus: "FAIL", claims: [{ type: "numeric", metric: "x", value: 1 }] }, evaluation: { answerCorrect: false, reanchorStatus: "FAIL", evaluationReason: "structured numeric claim" } },
  { record: { queryId: "C", llmUsed: true, reanchorStatus: "REPAIR", claims: [{ type: "numeric", metric: "x", value: 1 }] }, evaluation: { answerCorrect: true, reanchorStatus: "REPAIR" } },
] }, new Map([["A", { intent: "summary" }], ["B", { intent: "revenue" }], ["C", { intent: "revenue" }]]));
assert.strictEqual(summary.fail, 2);
assert.strictEqual(summary.factualFail, 1);
assert.strictEqual(summary.repairSuccessCount, 1);
assert.notStrictEqual(summary.fail, summary.factualFail);
console.log("groundedness analysis tests passed");
