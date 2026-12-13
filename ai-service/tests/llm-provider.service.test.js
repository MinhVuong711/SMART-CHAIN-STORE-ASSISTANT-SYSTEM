const assert = require("assert");
const { normalizeStructured, schemaFor } = require("../services/grounded-generation.service");
const { buildGeminiProviderMeta } = require("../services/ai.service");
const { TREND_DIRECTIONS, schemaFor: claimSchemaFor } = require("../services/differential-masking.service");

const result = normalizeStructured({ answer: "10 orders", claims: [{ type: "numeric", metric: "total_orders", value: "10" }] }, ["total_orders"], { promptTokenCount: 2, candidatesTokenCount: 3 });
assert.strictEqual(result.claims[0].value, 10);
assert.deepStrictEqual(result._usageMetadata, { promptTokenCount: 2, candidatesTokenCount: 3 });
assert.strictEqual(schemaFor(["total_orders"]).properties.answer.type, "string");
assert.deepStrictEqual(schemaFor(["total_orders"]).properties.claims.items.properties.value.anyOf, [{ type: "string" }, { type: "number" }]);
assert.strictEqual(normalizeStructured({ answer: "revenue", claims: [{ type: "numeric", metric: "total_revenue", value: 40.4 }] }, ["total_revenue"]).claims[0].value, 40.4);
assert.strictEqual(claimSchemaFor(["total_orders"], true).properties.claims.items.properties.value.type, "STRING");
assert.throws(() => normalizeStructured({ answer: "x", claims: [{ type: "numeric", metric: "revenue", value: "1" }] }, ["total_orders"]), /evidence-backed/);
assert.deepStrictEqual(TREND_DIRECTIONS, ["increase", "decrease", "stable"]);
assert.strictEqual(normalizeStructured({ answer: "trend", claims: [{ type: "trend", metric: "revenue", value: "increase" }] }, ["revenue"]).claims[0].value, "increase");
assert.strictEqual(normalizeStructured({ answer: "trend", claims: [{ type: "trend", metric: "revenue", value: "decrease" }] }, ["revenue"]).claims[0].value, "decrease");
assert.throws(() => normalizeStructured({ answer: "trend", claims: [{ type: "trend", metric: "revenue", value: "revenue" }] }, ["revenue"]), /trend claim value invalid/i);
assert.strictEqual(normalizeStructured({ answer: "ranking", claims: [{ type: "ranking", metric: "top_products", value: "SKU-1" }] }, ["top_products"]).claims[0].value, "SKU-1");

const http503 = buildGeminiProviderMeta({ response: { status: 503, data: { error: { status: "UNAVAILABLE", message: "temporarily unavailable" } } } }, { attempt: 1 });
assert.strictEqual(http503.provider, "gemini");
assert.strictEqual(http503.providerStatus, 503);
assert.strictEqual(http503.providerErrorCode, "UNAVAILABLE");
assert.strictEqual(http503.retryable, true);

const timeout = buildGeminiProviderMeta({ code: "ETIMEDOUT", message: "timeout" }, { attempt: 2 });
assert.strictEqual(timeout.timeout, true);
assert.strictEqual(timeout.providerErrorType, "TIMEOUT");
assert.strictEqual(timeout.retryable, true);

const quota = buildGeminiProviderMeta({ response: { status: 429, data: { error: { status: "RESOURCE_EXHAUSTED", message: "quota exceeded" } } } }, { attempt: 1 });
assert.strictEqual(quota.providerStatus, 429);
assert.strictEqual(quota.retryable, true);

const parse = buildGeminiProviderMeta(new Error("Invalid Gemini JSON"), { status: 200, providerErrorType: "STRUCTURED_PARSE_ERROR", providerErrorCode: "INVALID_JSON", finishReason: "STOP" });
assert.strictEqual(parse.providerStatus, 200);
assert.strictEqual(parse.providerErrorType, "STRUCTURED_PARSE_ERROR");
assert.strictEqual(parse.finishReason, "STOP");

const empty = buildGeminiProviderMeta(new Error("no candidate"), { status: 200, providerErrorType: "EMPTY_CANDIDATE", providerErrorCode: "NO_CANDIDATE" });
assert.strictEqual(empty.providerErrorType, "EMPTY_CANDIDATE");
assert.strictEqual(empty.retryable, true);

const invalidRequest = buildGeminiProviderMeta({ response: { status: 400, data: { error: { status: "INVALID_ARGUMENT", message: "invalid request" } } } }, { attempt: 1 });
assert.strictEqual(invalidRequest.providerStatus, 400);
assert.strictEqual(invalidRequest.retryable, false);

console.log("llm provider tests passed");
