const assert = require("assert");
const axios = require("axios");

process.env.ORDER_SERVICE_URL = "http://orders.test";
process.env.PRODUCT_SERVICE_URL = "http://products.test";
process.env.CUSTOMER_SERVICE_URL = "http://customers.test";
process.env.ANALYTICS_SERVICE_URL = "http://analytics.test";

const dataService = require("../services/evidence-orchestration.service");

async function run() {
  const originalGet = axios.get;
  const controller = new AbortController();
  const requestedUrls = [];
  axios.get = async (url, options) => {
    requestedUrls.push(url);
    assert.strictEqual(options.signal, controller.signal);
    return { data: [] };
  };

  try {
    await dataService.getSummary(1, "token", controller.signal);
    await dataService.getRevenue(1, "token", controller.signal);
    await dataService.getDailyRevenue(1, "token", controller.signal);
    await dataService.getTopProducts(1, "token", controller.signal);
    await dataService.getOrders(1, "token", controller.signal);
    await dataService.getCustomers(1, "token", controller.signal);
    await dataService.getProducts(1, "token", controller.signal);
    await dataService.getEvidence("orders", 1, "token", controller.signal);
    assert.strictEqual(requestedUrls.length, 8);
    console.log("data service cancellation tests passed");
  } finally {
    axios.get = originalGet;
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
