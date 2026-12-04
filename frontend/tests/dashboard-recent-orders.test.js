import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchRecentOrderCustomerDetails } from "../public/assets/js/utils/recent-order-customers.js";

test("fetches each missing recent-order customer detail once and isolates lookup failures", async () => {
  const requestedIds = [];
  const { customers, failures } = await fetchRecentOrderCustomerDetails([
    { customer_id: 41 },
    { customer_id: "41" },
    { customer_id: 8 },
    { customer_id: 12, customer_name: "Already included" },
    { customer_id: 20, customer_name: "Complete", customer_type: "regular" },
    { customer_id: null },
    { customer_id: "invalid" },
  ], async (customerId) => {
    requestedIds.push(customerId);
    if (customerId === 8) throw new Error("Customer unavailable");
    return customerId === 12
      ? { name: "VIP Customer", customer_type: "VIP" }
      : { name: "Nguyễn An", customer_type: "regular" };
  });

  assert.deepEqual(requestedIds, [41, 8, 12]);
  assert.deepEqual([...customers], [
    ["41", { name: "Nguyễn An", customerType: "regular" }],
    ["12", { name: "VIP Customer", customerType: "vip" }],
  ]);
  assert.equal(failures.length, 1);
  assert.equal(failures[0].customerId, "8");
  assert.equal(failures[0].reason.message, "Customer unavailable");
});
