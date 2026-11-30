const assert = require("assert");
const controller = require("../controllers/ai.controller");

const keys = ["EXPERIMENT_MODE", "LLM_PROVIDER", "LOCAL_LLM_BASE_URL", "LOCAL_LLM_MODEL", "EXPERIMENT_LLM_MAX_ATTEMPTS"];
const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
try {
  process.env.EXPERIMENT_MODE = "true";
  process.env.LLM_PROVIDER = "local";
  process.env.LOCAL_LLM_BASE_URL = "http://127.0.0.1:11434";
  process.env.LOCAL_LLM_MODEL = "qwen2.5:3b-instruct";
  process.env.EXPERIMENT_LLM_MAX_ATTEMPTS = "1";
  assert.deepStrictEqual(controller.getExperimentReadiness(), {
    status: "ok",
    ready: true,
    experimentMode: true,
    provider: "local",
    model: "qwen2.5:3b-instruct",
    maxAttempts: 1,
    execution: "local",
  });

  process.env.EXPERIMENT_MODE = "false";
  assert.strictEqual(controller.getExperimentReadiness().ready, false);
  console.log("experiment readiness tests passed");
} finally {
  for (const key of keys) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
}
