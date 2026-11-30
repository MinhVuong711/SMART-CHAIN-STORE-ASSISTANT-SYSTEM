/*
 * Build a deterministic multi-store simulation from Online Retail II.
 *
 * Country is only a source attribute for simulated branches; it is not a
 * claim that the dataset contains real retail branches.  The script is
 * intentionally opt-in: without --apply it only audits the mapping.
 *
 * Example:
 *   node experiment/scripts/build-multistore-dataset.js --file experiment/datasets/online_retail_II_2009_2010.csv --file experiment/datasets/online_retail_II_2010_2011.csv
 *   node experiment/scripts/build-multistore-dataset.js --apply --file ... --file ...
 */
const fs = require("fs");
const path = require("path");
const mysql = require("../../order-service/node_modules/mysql2/promise");
const { loadRows, cleanRows } = require("../import-online-retail");

const DEFAULT_MAPPING = {
  "United Kingdom": 1,
  Germany: 2,
  France: 3,
  EIRE: 4,
  Netherlands: 5,
};
const FALLBACK_STORE_ID = 6;
const STORE_NAMES = {
  1: "Store 1 - United Kingdom",
  2: "Store 2 - Germany",
  3: "Store 3 - France",
  4: "Store 4 - EIRE",
  5: "Store 5 - Netherlands",
  6: "Store 6 - Other Countries",
};

function parseArgs(argv) {
  const out = { files: [], apply: false, state: path.resolve("experiment/results/online-retail-import.json"), manifest: path.resolve("experiment/results/multistore-manifest.json") };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === "--file") out.files.push(argv[++i]);
    else if (argv[i] === "--apply") out.apply = true;
    else if (argv[i] === "--state") out.state = path.resolve(argv[++i]);
    else if (argv[i] === "--manifest") out.manifest = path.resolve(argv[++i]);
  }
  if (!out.files.length) throw new Error("Usage: --file <CSV> [--file <CSV>] [--apply]");
  return out;
}

function countryToStore(country) {
  return DEFAULT_MAPPING[country] || FALLBACK_STORE_ID;
}

function loadSource(files) {
  const grouped = new Map();
  for (const file of files) {
    const rows = cleanRows(loadRows(file));
    for (const row of rows) {
      const invoice = String(row.InvoiceNo);
      const country = String(row.Country || "Unspecified").trim() || "Unspecified";
      if (!grouped.has(invoice)) grouped.set(invoice, { country, rows: [] });
      const invoiceGroup = grouped.get(invoice);
      if (invoiceGroup.country !== country) throw new Error(`Invoice ${invoice} has multiple Country values`);
      invoiceGroup.rows.push(row);
    }
  }
  return grouped;
}

function buildPlan(grouped, state) {
  const plan = [];
  const missing = [];
  for (const [invoice, group] of grouped) {
    const orderId = state.invoices[invoice];
    if (!orderId) { missing.push(invoice); continue; }
    const storeId = countryToStore(group.country);
    const stockCodes = [...new Set(group.rows.map((row) => String(row.StockCode)))];
    const customerId = Number(group.rows[0].CustomerID);
    plan.push({ invoice, orderId: Number(orderId), country: group.country, storeId, customerId, stockCodes });
  }
  return { plan, missing };
}

function summarize(plan, grouped) {
  const stores = {};
  for (const row of plan) {
    stores[row.storeId] ||= { country: row.country, orders: 0, rows: 0, customers: new Set(), products: new Set() };
    const s = stores[row.storeId];
    s.orders += 1; s.rows += grouped.get(row.invoice).rows.length;
    if (Number.isInteger(row.customerId)) s.customers.add(row.customerId);
    for (const stock of row.stockCodes) s.products.add(stock);
  }
  return Object.fromEntries(Object.entries(stores).map(([id, s]) => [id, { country: s.country, orders: s.orders, order_detail_rows: s.rows, customers: s.customers.size, products: s.products.size }]));
}

function readEnv(file) {
  const result = {};
  if (!fs.existsSync(file)) return result;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim(); if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("="); if (index < 0) continue;
    result[trimmed.slice(0, index)] = trimmed.slice(index + 1);
  }
  return result;
}

function dbConfig(envFile, fallbackDb) {
  const env = { ...readEnv(envFile), ...process.env };
  return { host: env.DB_HOST || "localhost", user: env.DB_USER || "root", password: env.DB_PASSWORD || "", database: env.DB_NAME || fallbackDb, waitForConnections: true, connectionLimit: 5 };
}

async function applyPlan(plan, grouped, state, manifestPath) {
  const orderDb = await mysql.createPool(dbConfig(path.resolve("order-service/.env"), "order_db"));
  const productDb = await mysql.createPool(dbConfig(path.resolve("product-service/.env"), "product_db"));
  const customerDb = await mysql.createPool(dbConfig(path.resolve("customer-service/.env"), "customer_db"));
  const manifest = { version: 1, mapping: DEFAULT_MAPPING, fallbackStoreId: FALLBACK_STORE_ID, orders: {}, products: {}, customers: {}, createdAt: new Date().toISOString() };
  try {
    const sourceIds = [...new Set(Object.values(state.products).map(Number))];
    const sourceByStock = new Map();
    for (let i = 0; i < sourceIds.length; i += 500) {
      const [rows] = await productDb.query("SELECT id,name,price,description FROM products WHERE id IN (?)", [sourceIds.slice(i, i + 500)]);
      for (const row of rows) sourceByStock.set(String(row.description).replace(/^OnlineRetailStockCode:/, ""), row);
    }
    const needed = new Map();
    for (const row of plan) {
      manifest.orders[row.orderId] = { invoice: row.invoice, fromStoreId: 1, toStoreId: row.storeId, country: row.country };
      for (const stock of row.stockCodes) needed.set(`${row.storeId}:${stock}`, stock);
    }
    const [existingProducts] = await productDb.query("SELECT id,store_id,description FROM products");
    const productByStoreStock = new Map();
    for (const product of existingProducts) {
      const stock = String(product.description || "").replace(/^OnlineRetailStockCode:/, "");
      if (stock) productByStoreStock.set(`${product.store_id}:${stock}`, product.id);
    }
    const toCreate = [];
    for (const [key, stock] of needed) {
      if (productByStoreStock.has(key)) continue;
      const source = sourceByStock.get(stock);
      if (!source) throw new Error(`Missing source product mapping for StockCode ${stock}`);
      toCreate.push([Number(key.split(":")[0]), source.name, source.price, source.description]);
    }
    for (let i = 0; i < toCreate.length; i += 500) {
      const chunk = toCreate.slice(i, i + 500);
      if (chunk.length) await productDb.query("INSERT INTO products (store_id,name,price,description) VALUES ?", [chunk]);
    }
    const [allProducts] = await productDb.query("SELECT id,store_id,description FROM products");
    for (const product of allProducts) {
      const stock = String(product.description || "").replace(/^OnlineRetailStockCode:/, "");
      if (stock) productByStoreStock.set(`${product.store_id}:${stock}`, product.id);
    }
    const orderStoreRows = plan.map((row) => [row.orderId, row.storeId]);
    await orderDb.query("CREATE TEMPORARY TABLE tmp_multistore_orders (order_id BIGINT PRIMARY KEY, store_id INT NOT NULL)");
    for (let i = 0; i < orderStoreRows.length; i += 1000) await orderDb.query("INSERT INTO tmp_multistore_orders (order_id,store_id) VALUES ? ON DUPLICATE KEY UPDATE store_id=VALUES(store_id)", [orderStoreRows.slice(i, i + 1000)]);
    await orderDb.query("UPDATE orders o JOIN tmp_multistore_orders m ON m.order_id=o.id SET o.store_id=m.store_id");
    await orderDb.query("CREATE TEMPORARY TABLE tmp_multistore_products (source_product_id BIGINT, store_id INT, target_product_id BIGINT, PRIMARY KEY(source_product_id,store_id))");
    const productMapRows = [];
    for (const [key, stock] of needed) productMapRows.push([Number(state.products[`1:${stock}`]), Number(key.split(":")[0]), Number(productByStoreStock.get(key))]);
    for (let i = 0; i < productMapRows.length; i += 1000) await orderDb.query("INSERT INTO tmp_multistore_products VALUES ? ON DUPLICATE KEY UPDATE target_product_id=VALUES(target_product_id)", [productMapRows.slice(i, i + 1000)]);
    await orderDb.query("UPDATE order_details od JOIN orders o ON o.id=od.order_id JOIN tmp_multistore_products m ON m.source_product_id=od.product_id AND m.store_id=o.store_id SET od.product_id=m.target_product_id");
    const customerFirst = new Map();
    for (const row of plan) if (Number.isInteger(row.customerId) && !customerFirst.has(row.customerId)) customerFirst.set(row.customerId, row.storeId);
    const customerRows = [...customerFirst.entries()].map(([id, storeId]) => [id, storeId]);
    await customerDb.query("CREATE TEMPORARY TABLE tmp_multistore_customers (customer_id BIGINT PRIMARY KEY, store_id INT NOT NULL)");
    for (let i = 0; i < customerRows.length; i += 1000) await customerDb.query("INSERT INTO tmp_multistore_customers VALUES ? ON DUPLICATE KEY UPDATE store_id=VALUES(store_id)", [customerRows.slice(i, i + 1000)]);
    await customerDb.query("UPDATE customers c JOIN tmp_multistore_customers m ON m.customer_id=c.id SET c.store_id=m.store_id");
    for (const [key, productId] of productByStoreStock) if (needed.has(key)) manifest.products[key] = { productId, storeId: Number(key.split(":")[0]), stockCode: key.split(":")[1] };
    for (const [customerId, storeId] of customerFirst) manifest.customers[customerId] = { toStoreId: storeId };
    fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    return manifest;
  } finally { await orderDb.end(); await productDb.end(); await customerDb.end(); }
}

async function main(options) {
  const grouped = loadSource(options.files.map((file) => path.resolve(file)));
  const state = JSON.parse(fs.readFileSync(options.state, "utf8"));
  const { plan, missing } = buildPlan(grouped, state);
  const summary = summarize(plan, grouped);
  console.log(JSON.stringify({ sourceField: "Country", mapping: DEFAULT_MAPPING, fallbackStoreId: FALLBACK_STORE_ID, simulatedStores: Object.keys(summary).map(Number).sort((a, b) => a - b), invoices: grouped.size, mappedOrders: plan.length, missingInvoices: missing.length, stores: summary, storeTableProvisioning: fs.existsSync(path.resolve("store-service/.env")) ? "store-service DB configured; provision separately after schema audit" : "skipped: store-service/.env is absent", apply: options.apply }, null, 2));
  if (missing.length) throw new Error(`${missing.length} invoices are missing from importer state`);
  if (options.apply) await applyPlan(plan, grouped, state, options.manifest);
  return { plan, summary };
}

if (require.main === module) main(parseArgs(process.argv)).catch((error) => { console.error(error.message); process.exitCode = 1; });
module.exports = { DEFAULT_MAPPING, FALLBACK_STORE_ID, STORE_NAMES, countryToStore, loadSource, buildPlan, summarize, parseArgs };
