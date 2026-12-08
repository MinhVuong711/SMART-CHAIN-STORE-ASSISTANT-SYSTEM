// Compares Ollama models on the held-out remarks, through the same code the app uses.
//   node training/scripts/evaluate_comment_model.js qwen25-retail-local another-model
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "../..");
process.env.LLM_PROVIDER = "local";
process.env.LOCAL_LLM_BASE_URL = process.env.LOCAL_LLM_BASE_URL || "http://127.0.0.1:11434";
process.env.LOCAL_LLM_COMMENT_TIMEOUT_MS = "180000";
const { generateComment } = require(path.join(root, "services/grounded-generation.service"));
const { commentProblem } = require(path.join(root, "services/semantic-reanchoring.service"));
const rows = fs.readFileSync(path.join(root, "training/datasets/comment-v1/test.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line));

(async () => {
  const out = path.join(root, "training/output");
  fs.mkdirSync(out, { recursive: true });
  for (const model of process.argv.slice(2)) {
    process.env.LOCAL_LLM_MODEL = model;
    const results = [], reasons = {};
    for (const row of rows) {
      const { question, facts, directions } = row.metadata;
      const reply = await generateComment({ question, facts });
      const problem = reply.status === "ok" ? commentProblem(reply.text, { facts, directions }) : reply.reason;
      reasons[problem || "accepted"] = (reasons[problem || "accepted"] || 0) + 1;
      results.push({ question, facts, text: reply.text || null, problem, latencyMs: reply.latencyMs });
    }
    const times = results.map((r) => r.latencyMs).sort((a, b) => a - b);
    fs.writeFileSync(path.join(out, `comment-eval-${model.replace(/[^\w.-]/g, "_")}.jsonl`), results.map((r) => JSON.stringify(r)).join("\n") + "\n");
    console.log(JSON.stringify({ model, n: rows.length, accepted: reasons.accepted || 0, reasons, medianSeconds: times[Math.floor(times.length / 2)] / 1000, p90Seconds: times[Math.floor(times.length * 0.9)] / 1000 }));
  }
})();
