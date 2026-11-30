const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run } = require('./scripts/mall-pipeline-bridge');

const mallqa = JSON.parse(fs.readFileSync(path.join(__dirname, 'datasets', 'mallqa.json'), 'utf8')).queries;
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mall-pipeline-'));
const input = path.join(temp, 'mallqa.json');
const output = path.join(temp, 'results.jsonl');
fs.writeFileSync(input, JSON.stringify(mallqa));
run(input, output);
const rows = fs.readFileSync(output, 'utf8').trim().split(/\r?\n/).map(JSON.parse);

assert.strictEqual(rows.length, 13);
assert(rows.every((row) => row.domain === 'mall_customer'));
assert(rows.every((row) => row.llm_used === false));
assert(rows.every((row) => row.selected_route === 'RULE'));
assert(rows.every((row) => row.error !== 'UNSUPPORTED_INTENT'));
assert.strictEqual(rows.filter((row) => row.reanchor_status === 'PASS').length, 12);
assert.strictEqual(rows.filter((row) => row.reanchor_status === 'NOT_APPLICABLE').length, 1);
console.log('mall customer integration tests passed');
