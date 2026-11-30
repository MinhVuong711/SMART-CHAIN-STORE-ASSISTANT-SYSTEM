const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const RESULTS = path.join(ROOT, "results");
const DATASET = path.join(ROOT, "retailqa", "retailqa.json");
const MODES = ["RULE_ONLY", "STATIC_HYBRID", "ADAPTIVE_RULE_LLM"];
const RESULT_FILES = {
  RULE_ONLY: path.join(RESULTS, "rule-only-full.jsonl"),
  STATIC_HYBRID: path.join(RESULTS, "static-hybrid-full.jsonl"),
  ADAPTIVE_RULE_LLM: path.join(RESULTS, "adaptive-full-v4.jsonl"),
};
const OUT = {
  candidates: path.join(RESULTS, "analysis-rubric-candidates.json"),
  blind: path.join(RESULTS, "analysis-rubric-blind.csv"),
  blindMap: path.join(RESULTS, "analysis-rubric-blind-map.json"),
  scoring: path.join(RESULTS, "analysis-rubric-scoring.csv"),
  human: path.join(RESULTS, "analysis-rubric-human-scoring.csv"),
};

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map((line, index) => {
    try { return JSON.parse(line); } catch (error) { throw new Error(`${file}:${index + 1}: ${error.message}`); }
  });
}

function isValidRecord(record) {
  return record.groundTruthResolved === true
    && record.benchmarkValid !== false
    && record.benchmarkAnswerValid !== false
    && record.reanchorStatus !== "PROVIDER_ERROR"
    && record.retryable !== true;
}

function latestValidByQuery(rows) {
  const latest = new Map();
  for (const row of rows) if (isValidRecord(row)) latest.set(row.queryId, row);
  return latest;
}

function sha256(value) {
  return crypto.createHash("sha256").update(String(value ?? ""), "utf8").digest("hex");
}

function compact(value, depth = 0) {
  if (value == null || typeof value !== "object") return value;
  if (depth > 1) return Array.isArray(value) ? { arrayLength: value.length } : { objectKeys: Object.keys(value).slice(0, 30) };
  if (Array.isArray(value)) return { arrayLength: value.length, sample: value.slice(0, 3).map((item) => compact(item, depth + 1)) };
  return Object.fromEntries(Object.entries(value).slice(0, 30).map(([key, item]) => [key, compact(item, depth + 1)]));
}

function evidenceSummary(record) {
  const payload = record.evaluationPayload || {};
  return {
    metrics: compact(payload.metrics || {}),
    trend: compact(payload.trend || null),
    ranking: compact(payload.ranking || null),
    recordCount: Array.isArray(payload.records) ? payload.records.length : 0,
    recordFields: Array.isArray(payload.records) && payload.records[0] ? Object.keys(payload.records[0]) : [],
    groundTruth: compact(record.groundTruth || {}),
  };
}

function classify(query, record) {
  if (query.intent === "cause_analysis") return "QUALITATIVE_ANALYSIS";
  if (query.intent === "planning") return "PLANNING";
  if (record.groundTruthResolved !== true) return "MISSING_GROUND_TRUTH";
  const reason = String(record.evaluationReason || "").toLowerCase();
  if (!record.answer || (record.llmUsed && !Array.isArray(record.claims))) return "INSUFFICIENT_OUTPUT";
  if (reason.includes("claim") || reason.includes("structured") || reason.includes("unavailable") || record.reanchorStatus === "FAIL") return "CLAIM_CONTRACT_FAILURE";
  if (reason.includes("non_deterministic") || record.groundTruth?.type === "evidence") return "NON_DETERMINISTIC";
  return "NON_DETERMINISTIC";
}

function csvEscape(value) {
  const text = value == null ? "" : typeof value === "string" ? value : JSON.stringify(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function mulberry32(seed) {
  return () => { let t = seed += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

function shuffle(items, seed) {
  const output = [...items]; const random = mulberry32(seed);
  for (let i = output.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [output[i], output[j]] = [output[j], output[i]]; }
  return output;
}

function normalizedScore(total, max = 8) { return total == null ? "" : Number(total) / max; }

function validatePrepared(prepared) {
  const seen = new Set();
  for (const row of prepared.result.rows) {
    if (!prepared.byQuery.has(row.queryId)) throw new Error(`Unknown query ID: ${row.queryId}`);
    const key = `${row.queryId}:${row.mode}`;
    if (seen.has(key)) throw new Error(`Duplicate rubric row: ${key}`);
    seen.add(key);
    if (row.sourceAnswerHash !== sha256(row.answer)) throw new Error(`Answer hash mismatch: ${key}`);
  }
  for (const [queryId, labels] of Object.entries(prepared.blindMap.cases)) {
    const values = Object.values(labels);
    if (new Set(values.map((entry) => entry.mode)).size !== values.length) throw new Error(`Duplicate blind mode: ${queryId}`);
    if (new Set(Object.keys(labels)).size !== values.length) throw new Error(`Duplicate blind label: ${queryId}`);
  }
  return true;
}

function prepare() {
  const dataset = JSON.parse(fs.readFileSync(DATASET, "utf8"));
  const byQuery = new Map(dataset.map((query) => [query.id, query]));
  const perMode = Object.fromEntries(MODES.map((mode) => [mode, latestValidByQuery(readJsonl(RESULT_FILES[mode]))]));
  const nullAudit = new Map();
  for (const mode of MODES) for (const [queryId, record] of perMode[mode]) {
    if (record.answerCorrect !== null) continue;
    const query = byQuery.get(queryId);
    if (!query) throw new Error(`Unknown query ID in ${mode}: ${queryId}`);
    const entry = nullAudit.get(queryId) || { queryId, intent: query.intent, categories: new Set(), modes: [] };
    entry.categories.add(classify(query, record));
    entry.modes.push({ mode, category: classify(query, record), answerCorrect: null, evaluationReason: record.evaluationReason || null });
    nullAudit.set(queryId, entry);
  }
  const audit = [...nullAudit.values()].map((entry) => ({ ...entry, categories: [...entry.categories].sort(), modes: entry.modes.sort((a, b) => a.mode.localeCompare(b.mode)) }));
  const rubricCandidates = audit.filter((entry) => entry.categories.some((category) => ["QUALITATIVE_ANALYSIS", "PLANNING"].includes(category))).map((entry) => entry.queryId).sort();
  const rows = [];
  const scoringRows = [];
  const blindRows = [];
  const humanRows = [];
  const blindMap = { seed: 42, cases: {}, labels: {} };
  for (const queryId of rubricCandidates) {
    const query = byQuery.get(queryId);
    const available = MODES.filter((mode) => perMode[mode].has(queryId));
    const labels = shuffle(["A", "B", "C"].slice(0, available.length), 42 + queryId.split("Q")[1] * 1);
    blindMap.cases[queryId] = {};
    available.forEach((mode, index) => {
      const record = perMode[mode].get(queryId);
      const label = labels[index];
      const answer = record.answer || "";
      const evidence = evidenceSummary(record);
      const caseId = `${queryId}__${label}`;
      const sourceAnswerHash = sha256(answer);
      const row = {
        caseId, queryId, intent: query.intent, category: classify(query, record), mode,
        question: query.query, answer, sourceAnswerHash, evidence,
        reanchorStatus: record.reanchorStatus || null,
        answerCorrect: record.answerCorrect ?? null,
        evaluationReason: record.evaluationReason || null,
        r1AutoHint: Array.isArray(record.claims) && record.claims.length ? "REVIEW_CLAIMS_AGAINST_EVIDENCE" : "UNAVAILABLE",
      };
      rows.push(row);
      scoringRows.push({ queryId, intent: query.intent, mode, question: query.query, R1: "", R2: "", R3: "", R4: "", total: "", maxScore: 8, normalizedScore: "", notes: "", evidenceRefs: JSON.stringify(Object.keys(evidence.metrics || {})), scorer: "" });
      blindRows.push({ caseId, queryId, blindLabel: label, question: query.query, answer, answerSha256: sourceAnswerHash, evidence: JSON.stringify(evidence), reanchorStatus: record.reanchorStatus || "", r1AutoHint: row.r1AutoHint });
      humanRows.push({ caseId, question: query.query, answer, answerSha256: sourceAnswerHash, evidence: JSON.stringify(evidence), R1: "", R2: "", R3: "", R4: "", notes: "" });
      blindMap.cases[queryId][label] = { mode, sourceAnswerHash };
      blindMap.labels[caseId] = mode;
    });
  }
  const nullCountsByMode = Object.fromEntries(MODES.map((mode) => [mode, [...perMode[mode].values()].filter((record) => record.answerCorrect === null).length]));
  const intentDistribution = Object.fromEntries([...new Set(audit.map((entry) => entry.intent))].sort().map((intent) => [intent, audit.filter((entry) => entry.intent === intent).length]));
  const result = { generatedAt: new Date().toISOString(), sourceFiles: RESULT_FILES, nullCountsByMode, intentDistribution, nullAudit: audit, rubricCandidateIds: rubricCandidates, rubricCandidateCount: rubricCandidates.length, rows };
  return { result, scoringRows, blindRows, humanRows, blindMap, perMode, byQuery, normalizedScore };
}

function writeCsv(file, rows, columns) {
  fs.writeFileSync(file, `${columns.join(",")}\n${rows.map((row) => columns.map((column) => csvEscape(row[column])).join(",")).join("\n")}\n`);
}

function main() {
  const prepared = prepare();
  validatePrepared(prepared);
  fs.mkdirSync(RESULTS, { recursive: true });
  fs.writeFileSync(OUT.candidates, `${JSON.stringify(prepared.result, null, 2)}\n`);
  fs.writeFileSync(OUT.blindMap, `${JSON.stringify(prepared.blindMap, null, 2)}\n`);
  writeCsv(OUT.scoring, prepared.scoringRows, ["queryId", "intent", "mode", "question", "R1", "R2", "R3", "R4", "total", "maxScore", "normalizedScore", "notes", "evidenceRefs", "scorer"]);
  writeCsv(OUT.blind, prepared.blindRows, ["caseId", "queryId", "blindLabel", "question", "answer", "answerSha256", "evidence", "reanchorStatus", "r1AutoHint"]);
  writeCsv(OUT.human, prepared.humanRows, ["caseId", "question", "answer", "answerSha256", "evidence", "R1", "R2", "R3", "R4", "notes"]);
  console.log(JSON.stringify({ nullAudit: prepared.result.nullAudit, rubricCandidateIds: prepared.result.rubricCandidateIds, rows: prepared.result.rows.length, seed: prepared.blindMap.seed }, null, 2));
}

if (require.main === module) main();

module.exports = { MODES, RESULT_FILES, isValidRecord, latestValidByQuery, classify, compact, evidenceSummary, sha256, normalizedScore, shuffle, prepare, validatePrepared, writeCsv };
