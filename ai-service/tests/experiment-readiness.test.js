const assert = require("assert");
const controller = require("../controllers/ai.controller");
const axios = require("axios");

(async () => {
const keys = ["EXPERIMENT_MODE", "LLM_PROVIDER", "LOCAL_LLM_BASE_URL", "LOCAL_LLM_MODEL", "LOCAL_ADAPTER_URL", "LOCAL_ADAPTER_MODEL", "EXPERIMENT_LLM_MAX_ATTEMPTS"];
const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
const oldAxiosGet = axios.get;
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

  process.env.LLM_PROVIDER = "LOCAL_QWEN_ADAPTER";
  process.env.LOCAL_ADAPTER_URL = "http://127.0.0.1:8012";
  delete process.env.LOCAL_ADAPTER_MODEL;
  const configured = controller.getExperimentReadiness({ adapterReachable: true, adapterStatus: "ok" });
  assert.deepStrictEqual({ provider: configured.provider, execution: configured.execution, model: configured.model, modelStatus: configured.modelStatus, ready: configured.ready, endpointHost: configured.endpointHost, endpointPort: configured.endpointPort }, {
    provider: "local_qwen_adapter", execution: "local", model: null, modelStatus: "unknown_not_reported_by_adapter", ready: true, endpointHost: "127.0.0.1", endpointPort: "8012",
  });

  let responseBody;
  const response = { status(code) { this.statusCode = code; return this; }, json(value) { responseBody = value; return this; } };
  axios.get = async (url, options) => {
    assert.strictEqual(url, "http://127.0.0.1:8012/health");
    assert.strictEqual(options.timeout, 1500);
    return { status: 200, data: { status: "ok", model: "must-not-be-inferred" } };
  };
  await controller.experimentHealth({}, response);
  assert.strictEqual(response.statusCode, 200);
  assert.strictEqual(responseBody.provider, "local_qwen_adapter");
  assert.strictEqual(responseBody.execution, "local");
  assert.strictEqual(responseBody.adapterReachable, true);
  assert.strictEqual(responseBody.model, null);
  console.log("experiment readiness tests passed");
} finally {
  axios.get = oldAxiosGet;
  for (const key of keys) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
}
})().catch((error) => { console.error(error); process.exitCode = 1; });
