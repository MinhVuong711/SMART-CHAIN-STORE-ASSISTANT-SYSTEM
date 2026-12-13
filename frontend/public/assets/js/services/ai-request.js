export function buildAskPayload(question, storeId, storeIds, conversationHistory) {
  const allStores = storeId === "all";
  return {
    question: question.trim(),
    store_id: allStores ? "all" : storeId,
    ...(allStores ? { store_ids: storeIds.map(Number) } : {}),
    ...(Array.isArray(conversationHistory)
      ? { conversationHistory: conversationHistory.slice(-20) }
      : {}),
  };
}
