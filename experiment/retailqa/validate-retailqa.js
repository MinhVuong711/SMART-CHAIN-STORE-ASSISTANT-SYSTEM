const fs = require("fs");
const path = require("path");
const file = path.join(__dirname, "retailqa.json");
const rows = JSON.parse(fs.readFileSync(file, "utf8"));
const ids = new Set();
const routes = new Set(["RULE", "HYBRID", "LLM_ASSISTED"]);
for (const row of rows) {
  if (!/^Q\d{3}$/.test(row.id) || ids.has(row.id)) throw new Error(`invalid or duplicate id: ${row.id}`);
  ids.add(row.id);
  if (!row.query || !row.intent || !/^S[1-3]$/.test(row.sensitivity) || !["LOW", "MEDIUM", "HIGH"].includes(row.complexity) || !routes.has(row.expectedRoute)) throw new Error(`invalid schema: ${row.id}`);
  if (!row.groundTruth?.metric || !row.groundTruth?.resolver) throw new Error(`missing resolver: ${row.id}`);
}
if (rows.length < 30 || rows.length > 50) throw new Error("expected 30-50 records");
console.log(`RetailQA validation passed (${rows.length} records)`);
