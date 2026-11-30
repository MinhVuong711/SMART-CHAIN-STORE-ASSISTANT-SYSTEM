/*
 * Import Online Retail II CSV into the existing product/order schemas.
 * This script never invents rows: provide --file explicitly. Export the
 * source workbook to CSV first (columns: InvoiceNo, StockCode, Description,
 * Quantity, InvoiceDate, UnitPrice, CustomerID, Country).
 *
 * Example:
 *   node experiment/import-online-retail.js --file C:/data/online-retail.csv --store-id 1
 *
 * Re-runs use --state (default: experiment/results/online-retail-import.json)
 * to skip invoices/products already imported. State is deliberately outside
 * the database because the current schema has no source invoice/stock code.
 */
const fs = require("fs");
const path = require("path");
const mysql = require("../order-service/node_modules/mysql2/promise");

const REQUIRED = ["InvoiceNo", "StockCode", "Description", "Quantity", "InvoiceDate", "UnitPrice", "CustomerID", "Country"];
const HEADER_ALIASES = { InvoiceNo: ["InvoiceNo", "Invoice"], UnitPrice: ["UnitPrice", "Price"], CustomerID: ["CustomerID", "Customer ID"] };

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"' && text[i + 1] === '"' && quoted) { field += '"'; i += 1; continue; }
    if (char === '"') { quoted = !quoted; continue; }
    if (char === "," && !quoted) { row.push(field); field = ""; continue; }
    if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field); field = "";
      if (row.some((value) => value !== "")) rows.push(row);
      row = []; continue;
    }
    field += char;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function loadRows(file) {
  const rows = parseCsv(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  if (!rows.length) throw new Error("Dataset is empty");
  const header = rows[0].map((value) => value.trim());
  const sourceFor = Object.fromEntries(REQUIRED.map((column) => [column, (HEADER_ALIASES[column] || [column]).find((alias) => header.includes(alias))]));
  for (const column of REQUIRED) if (!sourceFor[column]) throw new Error(`Missing column: ${column}`);
  return rows.slice(1).map((values) => {
    const source = Object.fromEntries(header.map((key, index) => [key, values[index] ?? ""]));
    return Object.fromEntries(REQUIRED.map((column) => [column, source[sourceFor[column]]]));
  });
}

function cleanRows(rows) {
  const valid = rows.filter((row) => Number(row.Quantity) > 0 && Number(row.UnitPrice) > 0 && row.InvoiceNo && row.StockCode && row.CustomerID);
  const cancelled = new Set(valid.filter((row) => String(row.InvoiceNo).toUpperCase().startsWith("C")).map((row) => String(row.InvoiceNo).slice(1)));
  return valid.filter((row) => !cancelled.has(String(row.InvoiceNo)) && !String(row.InvoiceNo).toUpperCase().startsWith("C"));
}

function args(argv) {
  const out = { storeId: 1, state: path.join(__dirname, "results", "online-retail-import.json") };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === "--file") out.file = argv[++i];
    else if (argv[i] === "--store-id") out.storeId = Number(argv[++i]);
    else if (argv[i] === "--state") out.state = argv[++i];
  }
  if (!out.file) throw new Error("Usage: --file <CSV path> [--store-id 1] [--state <path>]");
  if (!Number.isInteger(out.storeId) || out.storeId <= 0) throw new Error("store-id must be a positive integer");
  return out;
}

async function run(options) {
  const lockFile = `${options.state}.lock`;
  let lockHandle;
  try {
    lockHandle = fs.openSync(lockFile, "wx");
    fs.writeSync(lockHandle, `${process.pid}\n`);
  } catch (error) {
    throw new Error(`Importer is already running (lock: ${lockFile})`);
  }
  const raw = loadRows(options.file);
  const rows = cleanRows(raw);
  const grouped = new Map();
  for (const row of rows) {
    const invoice = String(row.InvoiceNo);
    if (!grouped.has(invoice)) grouped.set(invoice, []);
    grouped.get(invoice).push(row);
  }
  const state = fs.existsSync(options.state) ? JSON.parse(fs.readFileSync(options.state, "utf8")) : { invoices: {}, products: {} };
  const db = await mysql.createPool({ host: process.env.DB_HOST || "localhost", user: process.env.DB_USER || "root", password: process.env.DB_PASSWORD, database: process.env.DB_NAME || "order_db" });
  const productDb = await mysql.createPool({ host: process.env.PRODUCT_DB_HOST || process.env.DB_HOST || "localhost", user: process.env.PRODUCT_DB_USER || process.env.DB_USER || "root", password: process.env.PRODUCT_DB_PASSWORD || process.env.DB_PASSWORD, database: process.env.PRODUCT_DB_NAME || "product_db" });
  let importedInvoices = 0;
  try {
    fs.mkdirSync(path.dirname(options.state), { recursive: true });
    for (const [invoice, items] of grouped) {
      if (state.invoices[invoice]) continue;
      const productIds = [];
      for (const item of items) {
        const stock = String(item.StockCode);
        let productId = state.products[`${options.storeId}:${stock}`];
        if (!productId) {
          const [existing] = await productDb.query("SELECT id FROM products WHERE store_id=? AND description=? LIMIT 1", [options.storeId, `OnlineRetailStockCode:${stock}`]);
          if (existing[0]) productId = existing[0].id;
        }
        if (!productId) {
          const [created] = await productDb.query("INSERT INTO products (store_id,name,price,description) VALUES (?,?,?,?)", [options.storeId, String(item.Description || stock).trim(), Number(item.UnitPrice), `OnlineRetailStockCode:${stock}`]);
          productId = created.insertId;
        }
        state.products[`${options.storeId}:${stock}`] = productId;
        productIds.push({ productId, quantity: Number(item.Quantity), price: Number(item.UnitPrice) });
      }
      const total = productIds.reduce((sum, item) => sum + item.quantity * item.price, 0);
      const [created] = await db.query("INSERT INTO orders (created_by,customer_id,store_id,total_price,status,created_at) VALUES (?,?,?,?,?,?)", [null, Number(items[0].CustomerID), options.storeId, total, "completed", new Date(items[0].InvoiceDate)]);
      for (const item of productIds) await db.query("INSERT INTO order_details (order_id,product_id,price,quantity) VALUES (?,?,?,?)", [created.insertId, item.productId, item.price, item.quantity]);
      state.invoices[invoice] = created.insertId;
      importedInvoices += 1;
      // Checkpoint each completed invoice (a batch of one) so a completed
      // unit is skipped on restart; never run two importers concurrently.
      fs.writeFileSync(options.state, JSON.stringify(state, null, 2));
    }
  } finally {
    await db.end(); await productDb.end();
    try { fs.closeSync(lockHandle); fs.unlinkSync(lockFile); } catch (_) { /* best effort cleanup */ }
  }
  return { inputRows: raw.length, cleanRows: rows.length, invoices: grouped.size, importedInvoices, storeId: options.storeId };
}

if (require.main === module) run(args(process.argv)).then(console.log).catch((error) => { console.error(error.message); process.exitCode = 1; });
module.exports = { REQUIRED, parseCsv, cleanRows, loadRows, run };
