// Isolated Mall Customer evidence adapter. It does not touch Retail database/schema.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const RESULT_DIR = path.join(ROOT, 'experiment', 'results');
const DATASET = path.join(ROOT, 'experiment', 'datasets', 'Mall_Customers.csv');

function readJson(name) { return JSON.parse(fs.readFileSync(path.join(RESULT_DIR, name), 'utf8')); }
function readCsv(name) {
  const lines = fs.readFileSync(path.join(RESULT_DIR, name), 'utf8').trim().split(/\r?\n/);
  const headers = lines.shift().split(',');
  return lines.map((line) => {
    const values = line.split(','); const row = {};
    headers.forEach((h, i) => { row[h] = values[i]; });
    return row;
  });
}

function load() {
  const audit = readJson('mall-dataset-audit.json');
  const selected = readJson('mall-selected-k.json');
  const profiles = readCsv('mall-cluster-profiles.csv').map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, ['cluster_id', 'customer_count', 'avg_age', 'avg_income', 'avg_spending', 'min_income', 'max_income', 'min_spending', 'max_spending', 'female_count', 'male_count'].includes(key) ? Number(value) : value])));
  const data = fs.readFileSync(DATASET, 'utf8').trim().split(/\r?\n/).slice(1).map((line) => line.split(','));
  const clusterCounts = Object.fromEntries(profiles.map((row) => [String(row.cluster_id), row.customer_count]));
  return { audit, selected, profiles, data, clusterCounts };
}

function numericClaims(metrics, names) { return names.filter((metric) => metrics[metric] !== undefined).map((metric) => ({ type: 'numeric', metric, value: metrics[metric] })); }

function getEvidence(intent) {
  const source = load();
  const metrics = {
    customer_count: source.audit.rows,
    avg_age: source.audit.numeric_summary.Age.mean,
    avg_income: source.audit.numeric_summary['Annual Income (k$)'].mean,
    avg_spending: source.audit.numeric_summary['Spending Score (1-100)'].mean,
    male_count: source.audit.gender_counts.Male || 0,
    female_count: source.audit.gender_counts.Female || 0,
    selected_k: source.selected.selected_k,
    silhouette: source.selected.selected_metrics.silhouette,
    davies_bouldin: source.selected.selected_metrics.davies_bouldin,
    cluster_count: source.selected.selected_k,
    cluster_counts: source.clusterCounts,
  };
  const records = source.profiles;
  source.profiles.forEach((row) => {
    metrics[`cluster_count_${row.cluster_id}`] = row.customer_count;
    metrics[`cluster_${row.cluster_id}_customer_count`] = row.customer_count;
    metrics[`cluster_${row.cluster_id}_avg_age`] = row.avg_age;
    metrics[`cluster_${row.cluster_id}_avg_income`] = row.avg_income;
    metrics[`cluster_${row.cluster_id}_avg_spending`] = row.avg_spending;
  });
  const behavior = source.profiles.slice().sort((a, b) => (b.avg_spending + b.avg_income) - (a.avg_spending + a.avg_income))[0];
  metrics.selected_behavior_cluster = behavior.cluster_id;
  if (intent === 'customer_validation') return { domain: 'mall_customer', intent, source: 'Mall_Customers.csv', metrics, records, required_fields: ['Annual Income (k$)', 'Spending Score (1-100)'], validationError: 'ERROR_REQUIRED_FIELD_MISSING' };
  return { domain: 'mall_customer', intent, source: 'Mall_Customers.csv', metrics, records, required_fields: [] };
}

function answerFor(intent, evidence) {
  const m = evidence.metrics; const profiles = evidence.records;
  if (evidence.validationError) return { answer: evidence.validationError, claims: [], validationError: evidence.validationError };
  if (intent === 'customer_statistics') return { answer: `There are ${m.customer_count} customers; average age ${m.avg_age.toFixed(2)}, average income ${m.avg_income.toFixed(2)} k$, and average spending ${m.avg_spending.toFixed(2)}.`, claims: numericClaims(m, ['customer_count', 'avg_age', 'avg_income', 'avg_spending', 'male_count', 'female_count']) };
  if (intent === 'customer_segmentation') return { answer: `K=${m.selected_k}; cluster sizes: ${Object.entries(m.cluster_counts).map(([k, v]) => `${k}:${v}`).join(', ')}.`, claims: [{ type: 'numeric', metric: 'selected_k', value: m.selected_k }, ...profiles.map((p) => ({ type: 'numeric', metric: `cluster_count_${p.cluster_id}`, value: p.customer_count }))] };
  if (intent === 'customer_ranking') {
    const income = profiles.slice().sort((a, b) => b.avg_income - a.avg_income).map((p) => p.cluster_id);
    const spending = profiles.slice().sort((a, b) => b.avg_spending - a.avg_spending).map((p) => p.cluster_id);
    const largest = profiles.slice().sort((a, b) => b.customer_count - a.customer_count).map((p) => p.cluster_id);
    return { answer: `Income ranking ${income.join(' > ')}; spending ranking ${spending.join(' > ')}; largest cluster ${largest[0]}.`, claims: [{ type: 'ranking', metric: 'avg_income', label: 'cluster_id', items: income }, { type: 'ranking', metric: 'avg_spending', label: 'cluster_id', items: spending }, { type: 'ranking', metric: 'customer_count', label: 'cluster_id', items: largest }] };
  }
  if (intent === 'customer_comparison') {
    const highIncome = profiles.filter((p) => p.avg_income >= 60).sort((a, b) => b.avg_spending - a.avg_spending);
    return { answer: highIncome.map((p) => `cluster ${p.cluster_id}: income ${p.avg_income.toFixed(2)}, spending ${p.avg_spending.toFixed(2)}`).join('; '), claims: highIncome.flatMap((p) => [{ type: 'numeric', metric: `cluster_${p.cluster_id}_avg_income`, value: p.avg_income }, { type: 'numeric', metric: `cluster_${p.cluster_id}_avg_spending`, value: p.avg_spending }]) };
  }
  if (intent === 'customer_behavior') {
    const best = profiles.slice().sort((a, b) => (b.avg_spending + b.avg_income) - (a.avg_spending + a.avg_income))[0];
    return { answer: `Cluster ${best.cluster_id} has the strongest combined income/spending evidence.`, claims: [{ type: 'numeric', metric: `cluster_${best.cluster_id}_avg_income`, value: best.avg_income }, { type: 'numeric', metric: `cluster_${best.cluster_id}_avg_spending`, value: best.avg_spending }, { type: 'numeric', metric: `cluster_count_${best.cluster_id}`, value: best.customer_count }, { type: 'numeric', metric: 'selected_behavior_cluster', value: best.cluster_id }] };
  }
  return { answer: null, claims: [], validationError: 'UNSUPPORTED_INTENT' };
}

module.exports = { load, getEvidence, answerFor };
