import api from '../core/api-client.js';
import { buildAskPayload } from './ai-request.js';

export async function askQuestion(question, storeId, options = {}) {
  if (typeof question !== "string" || !question.trim()) throw new Error("QUESTION_REQUIRED");
  const { storeIds, conversationHistory, ...requestOptions } = options;
  const allStores = storeId === "all";
  const id = Number(storeId);
  if (!allStores && (!Number.isInteger(id) || id <= 0)) throw new Error("INVALID_STORE");
  if (allStores && (!Array.isArray(storeIds) || !storeIds.length
    || storeIds.some((store) => !Number.isInteger(Number(store)) || Number(store) <= 0))) {
    throw new Error("INVALID_STORES");
  }
  const { data } = await api.post("/ai/ask", buildAskPayload(
    question,
    allStores ? "all" : id,
    storeIds,
    conversationHistory,
  ), requestOptions);
  return data;
}
