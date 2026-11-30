const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const RESULTS_DIR = path.join(__dirname, "..", "..", "experiment", "results");
const RESULTS_FILE = path.join(RESULTS_DIR, "requests.jsonl");
exports.log = async (record) => { try { await fs.mkdir(RESULTS_DIR, { recursive: true }); await fs.appendFile(RESULTS_FILE, `${JSON.stringify(record)}\n`, "utf8"); } catch (err) { console.error("Experiment logging failed:", err.message); } };
exports.createRecord = (input = {}) => ({
  queryId: input.queryId || crypto.randomUUID(), trueIntent: input.trueIntent ?? null, predictedIntent: input.predictedIntent ?? null,
  provider: input.provider ?? null, model: input.model ?? null, execution: input.execution ?? null,
  sensitivity: input.sensitivity ?? null, complexity: input.complexity ?? null, selectedRoute: input.selectedRoute ?? null,
  sisdLatencyMs: input.sisdLatencyMs ?? null, totalLatencyMs: input.totalLatencyMs ?? null, llmUsed: input.llmUsed ?? false,
  inputTokens: input.inputTokens ?? null, outputTokens: input.outputTokens ?? null, reanchorStatus: input.reanchorStatus ?? null,
  privacyLeak: input.privacyLeak ?? null, answerCorrect: input.answerCorrect ?? null,
  routingObservation: { route: input.selectedRoute ?? null, latencyMs: input.totalLatencyMs ?? null, llmUsed: input.llmUsed ?? false, reanchorStatus: input.reanchorStatus ?? null, success: input.success ?? false },
});
exports.RESULTS_FILE = RESULTS_FILE;
