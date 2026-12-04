import assert from "node:assert/strict";
import { test } from "node:test";
import {
  notifyOrderDataChanged,
  onOrderDataChanged,
} from "../public/assets/js/utils/order-data-change.js";

test("order changes notify other tabs through the storage event", () => {
  const listeners = new Map();
  const storedItems = [];
  const originalWindow = globalThis.window;
  globalThis.window = {
    addEventListener(type, callback) {
      listeners.set(type, callback);
    },
    localStorage: {
      setItem(key, value) {
        storedItems.push({ key, value });
      },
    },
  };

  try {
    let refreshes = 0;
    onOrderDataChanged(() => {
      refreshes += 1;
    });
    notifyOrderDataChanged(39917);

    assert.equal(storedItems.length, 1);
    assert.equal(storedItems[0].key, "smart-chain-store:orders-updated");
    assert.match(storedItems[0].value, /:39917$/);

    listeners.get("storage")({ key: "unrelated-setting" });
    assert.equal(refreshes, 0);
    listeners.get("storage")({ key: storedItems[0].key });
    assert.equal(refreshes, 1);
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});
