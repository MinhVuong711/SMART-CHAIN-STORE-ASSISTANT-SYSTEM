export const STORE_CONTEXT_KEY = "smart_chain_store_id";

export function getInitialStoreId(user, stores, fallback = "") {
  if (user?.role !== "admin") {
    return String(user?.store_id || "");
  }

  const savedStoreId = sessionStorage.getItem(STORE_CONTEXT_KEY);
  if (savedStoreId && stores.some((store) => String(store.id) === savedStoreId)) {
    return savedStoreId;
  }

  const defaultStore = stores.find((store) => Number(store.id) === 1) || stores[0];
  return defaultStore ? String(defaultStore.id) : fallback;
}

export function saveStoreContext(storeId, allStoresValue = "") {
  if (storeId && storeId !== allStoresValue) {
    sessionStorage.setItem(STORE_CONTEXT_KEY, String(storeId));
  } else {
    sessionStorage.removeItem(STORE_CONTEXT_KEY);
  }
}
