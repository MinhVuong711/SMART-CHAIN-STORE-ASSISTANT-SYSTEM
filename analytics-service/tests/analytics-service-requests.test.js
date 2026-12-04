const assert = require("assert");
const axios = require("axios");

process.env.ORDER_SERVICE_URL = "http://orders.test";
process.env.CUSTOMER_SERVICE_URL = "http://customers.test";

const service = require("../services/analytics.service");
const originalGet = axios.get;
const calls = [];

axios.get = async (url, config) => {
  calls.push({ url, config });
  if (url.endsWith("/orders/aggregate/top-customers")) {
    return {
      data: {
        top_customers: [
          { customer_id: 21, completed_orders: 3, total_spent: 900 },
          { customer_id: 22, completed_orders: 1, total_spent: 350 },
        ],
      },
    };
  }
  const customerId = Number(url.split("/").pop());
  return { data: { id: customerId, name: `Khách hàng ${customerId}` } };
};

async function run() {
  try {
    const result = await service.getTopCustomers(
      5,
      { from: "2026-03-01", to: "2026-03-31" },
      "test-token",
    );

    assert.deepStrictEqual(result.top_customers.map(({ name }) => name), [
      "Khách hàng 21",
      "Khách hàng 22",
    ]);
    assert.strictEqual(calls.filter(({ url }) => url.startsWith("http://customers.test/")).length, 2);
    assert(calls.every(({ url }) => !url.endsWith("/customers")));
    assert.deepStrictEqual(calls[0].config.params, {
      store_id: 5,
      from: "2026-03-01",
      to: "2026-03-31",
    });
    console.log("analytics service request tests passed");
  } finally {
    axios.get = originalGet;
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
