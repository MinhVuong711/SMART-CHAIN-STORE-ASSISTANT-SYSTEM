import api from '../core/api-client.js';

export async function askQuestion(question, storeId, options = {}) {
  if (typeof question !== "string" || !question.trim()) throw new Error("QUESTION_REQUIRED");
  const { storeIds, ...requestOptions } = options;
  const allStores = storeId === "all";
  const id = Number(storeId);
  if (!allStores && (!Number.isInteger(id) || id <= 0)) throw new Error("INVALID_STORE");
  if (allStores && (!Array.isArray(storeIds) || !storeIds.length
    || storeIds.some((store) => !Number.isInteger(Number(store)) || Number(store) <= 0))) {
    throw new Error("INVALID_STORES");
  }
  const { data } = await api.post("/ai/ask", {
    question: question.trim(),
    store_id: allStores ? "all" : id,
    ...(allStores ? { store_ids: storeIds.map(Number) } : {}),
  }, requestOptions);
  return data;
}
