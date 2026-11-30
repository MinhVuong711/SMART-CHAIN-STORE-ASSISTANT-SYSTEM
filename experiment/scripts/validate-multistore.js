const fs = require("fs");
const path = require("path");
const axios = require("axios");
const jwt = require("jsonwebtoken");

function envValue(file, key) {
  if (!fs.existsSync(file)) return undefined;
  const line = fs.readFileSync(file, "utf8").split(/\r?\n/).find((value) => value.startsWith(`${key}=`));
  return line ? line.slice(key.length + 1) : undefined;
}

const secret = envValue(path.resolve("auth-service/.env"), "JWT_SECRET") || process.env.JWT_SECRET;
if (!secret) throw new Error("JWT_SECRET is required in the local auth runtime");
const staff = jwt.sign({ id: 9001, role: "staff", store_id: 2 }, secret);
const admin = jwt.sign({ id: 9002, role: "admin", store_id: null }, secret);

async function get(port, endpoint, token) {
  const response = await axios.get(`http://localhost:${port}${endpoint}`, { headers: { Authorization: `Bearer ${token}` }, validateStatus: () => true, timeout: 15000 });
  return response;
}

async function main() {
  const checks = [
    ["staff same-store orders", 3003, "/orders?store_id=2", staff, 200],
    ["staff implicit orders", 3003, "/orders", staff, 200],
    ["staff cross-store orders", 3003, "/orders?store_id=3", staff, 403],
    ["staff cross-store revenue", 3006, "/analytics/revenue?store_id=3", staff, 403],
    ["staff implicit revenue", 3006, "/analytics/revenue", staff, 200],
    ["staff cross-store summary", 3006, "/analytics/summary?store_id=3", staff, 403],
    ["staff cross-store customers", 3004, "/customers?store_id=3", staff, 403],
    ["staff cross-store products", 3002, "/3/products", staff, 403],
    ["admin cross-store revenue", 3006, "/analytics/revenue?store_id=3", admin, 200],
  ];
  let violations = 0;
  for (const [name, port, endpoint, token, expected] of checks) {
    const response = await get(port, endpoint, token);
    const pass = response.status === expected;
    if (!pass) violations += 1;
    console.log(`${name}: ${response.status} (${pass ? "PASS" : "FAIL"})`);
  }
  const revenues = {};
  const topProducts = {};
  const scopeData = {};
  const sameStoreOrders = await get(3003, "/orders?store_id=2", staff);
  const sameStoreCustomers = await get(3004, "/customers?store_id=2", staff);
  scopeData.ordersOutsideScope = (sameStoreOrders.data || []).some((row) => Number(row.store_id) !== 2);
  scopeData.customersOutsideScope = (sameStoreCustomers.data || []).some((row) => Number(row.store_id) !== 2);
  for (const storeId of [1, 2, 3]) {
    const revenue = await get(3006, `/analytics/revenue?store_id=${storeId}`, admin);
    const top = await get(3006, `/analytics/top-products?store_id=${storeId}&limit=3`, admin);
    revenues[storeId] = revenue.data;
    topProducts[storeId] = top.data?.top_products || [];
  }
  const comparison = { store_1_vs_store_2_revenue_delta: Number(revenues[1].total_revenue) - Number(revenues[2].total_revenue) };
  console.log(JSON.stringify({ authorization_violation_count: violations, revenues, comparison, topProducts, scopeData }, null, 2));
  if (violations || scopeData.ordersOutsideScope || scopeData.customersOutsideScope) process.exitCode = 1;
}

if (require.main === module) main().catch((error) => { console.error(error.message); process.exitCode = 1; });
module.exports = { envValue, main };
