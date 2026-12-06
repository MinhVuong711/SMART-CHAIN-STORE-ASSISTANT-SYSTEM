const assert = require("assert");
const axios = require("axios");
const { localConfig, callLocal } = require("../services/grounded-generation.service");

const originalPost = axios.post;
const originalEnv = { ...process.env };

(async () => {
  process.env.LOCAL_LLM_BASE_URL = "http://127.0.0.1:11434";
  process.env.LOCAL_LLM_MODEL = "test-model";
  process.env.LOCAL_LLM_TIMEOUT_MS = "60000";
  assert.strictEqual(localConfig().signature, "local:test-model");
  assert.throws(() => localConfig({ LOCAL_LLM_BASE_URL: "https://example.com", LOCAL_LLM_MODEL: "test-model" }), (error) => error.providerMeta?.providerErrorCode === "LOCAL_LLM_NON_LOCAL_HOST");
  assert.throws(() => localConfig({ LOCAL_LLM_BASE_URL: "http://localhost:11434" }), (error) => error.providerMeta?.providerErrorCode === "LOCAL_LLM_MODEL_MISSING");

  axios.post = async () => ({ status: 200, data: { message: { content: "```json\n{\"answer\":\"10 orders\",\"claims\":[{\"type\":\"numeric\",\"metric\":\"total_orders\",\"value\":\"10\"}]}\n```" }, prompt_eval_count: 7, eval_count: 4 } });
  const result = await callLocal("return JSON", "question", ["total_orders"]);
  assert.strictEqual(result.provider, "local");
  assert.strictEqual(result.model, "test-model");
  assert.strictEqual(result.text.startsWith("```json"), true);
  assert.strictEqual(result.claims[0].value, 10);
  assert.strictEqual(result.inputTokens, 7);
  assert.strictEqual(result.outputTokens, 4);

  axios.post = async () => ({ status: 200, data: { message: { content: "not json" } } });
  await assert.rejects(() => callLocal("return JSON", "question", ["total_orders"]), (error) => error.providerMeta?.providerErrorCode === "LOCAL_LLM_INVALID_JSON");

  axios.post = async () => { const error = new Error("timeout"); error.code = "ETIMEDOUT"; throw error; };
  await assert.rejects(() => callLocal("return JSON", "question", ["total_orders"]), (error) => error.providerMeta?.providerErrorCode === "LOCAL_LLM_TIMEOUT" && error.providerMeta.timeout === true);

  axios.post = originalPost;
  for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key];
  for (const [key, value] of Object.entries(originalEnv)) process.env[key] = value;
  console.log("local llm provider tests passed");
})().catch((error) => {
  axios.post = originalPost;
  console.error(error);
  process.exitCode = 1;
});
