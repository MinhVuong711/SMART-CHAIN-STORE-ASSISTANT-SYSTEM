import assert from "node:assert/strict";
import { test } from "node:test";

const storage = new Map();
globalThis.sessionStorage = {
  getItem(key) {
    return storage.get(key) ?? null;
  },
  setItem(key, value) {
    storage.set(key, String(value));
  },
  removeItem(key) {
    storage.delete(key);
  },
};

const { getInitialStoreId, saveStoreContext, STORE_CONTEXT_KEY } = await import(
  "../public/assets/js/utils/store-context.js"
);
const stores = [{ id: 1 }, { id: 2 }];

test("uses a valid saved branch before the default branch", () => {
  saveStoreContext("2");
  assert.equal(getInitialStoreId({ role: "admin" }, stores), "2");
});

test("defaults admins to Store 1, then the first available branch", () => {
  saveStoreContext("");
  assert.equal(getInitialStoreId({ role: "admin" }, stores), "1");
  assert.equal(getInitialStoreId({ role: "admin" }, [{ id: 3 }]), "3");
});

test("keeps non-admin users scoped to their assigned branch", () => {
  saveStoreContext("2");
  assert.equal(getInitialStoreId({ role: "manager", store_id: 1 }, stores), "1");
});

test("does not reuse a saved branch that is not available", () => {
  saveStoreContext("9");
  assert.equal(getInitialStoreId({ role: "admin" }, stores), "1");
});

test("uses the supplied fallback when no branches exist", () => {
  saveStoreContext("");
  assert.equal(getInitialStoreId({ role: "admin" }, [], "all"), "all");
  assert.equal(sessionStorage.getItem(STORE_CONTEXT_KEY), null);
});
