const ORDER_DATA_CHANGED_KEY = "smart-chain-store:orders-updated";

export function notifyOrderDataChanged(orderId) {
  try {
    window.localStorage.setItem(ORDER_DATA_CHANGED_KEY, `${Date.now()}:${orderId}`);
  } catch (error) {
    console.warn("Could not notify other tabs that orders changed:", error);
  }
}

export function onOrderDataChanged(callback) {
  window.addEventListener("storage", (event) => {
    if (event.key === ORDER_DATA_CHANGED_KEY) callback();
  });
}
