// Deterministic semantic checks against API evidence. The LLM never validates itself.
const { TREND_DIRECTIONS, SUPPORTING_METRIC_PARENTS } = require("./claim-contract.service");

function parseResponse(response) {
  if (response && typeof response === "object") return response;
  try { return JSON.parse(String(response)); } catch { return { answer: String(response), claims: [] }; }
}

function truthFor(evidence, metric) {
  if (evidence?.metrics?.[metric] !== undefined) return evidence.metrics[metric];
  for (const [parent, children] of Object.entries(SUPPORTING_METRIC_PARENTS)) {
    if (!children.includes(metric)) continue;
    const parentValue = evidence?.metrics?.[parent];
    if (metric === "customer_count" && Array.isArray(parentValue)) return parentValue.length;
    if (metric === "customer_records_truncated" && evidence?.supportingMetrics?.[metric] !== undefined) return evidence.supportingMetrics[metric];
  }
  for (const row of evidence?.records || []) if (row[metric] !== undefined) return row[metric];
  return undefined;
}

function numericClaim(claim, evidence) {
  const rawExpected = truthFor(evidence, claim.metric);
  const expected = Array.isArray(rawExpected) ? Number(rawExpected[0]?.[claim.metric] ?? rawExpected[0]) : Number(rawExpected);
  const actual = Number(claim.value);
  if (!Number.isFinite(expected) || !Number.isFinite(actual)) return { kind: "FAIL", issue: `numeric evidence missing: ${claim.metric}` };
  const tolerance = Math.max(0.01, Math.abs(expected) * 0.05);
  if (Math.abs(expected - actual) <= 1e-9) return { kind: "PASS" };
  if (Math.abs(expected - actual) <= tolerance) return { kind: "REPAIR", issue: `numeric claim corrected for ${claim.metric}`, replacement: expected };
  return { kind: "FAIL", issue: `numeric claim conflicts with ${claim.metric}` };
}

function trendClaim(claim, evidence) {
  const metricSeries = evidence?.metrics?.[claim.metric];
  const rows = Array.isArray(metricSeries) ? metricSeries : (evidence?.records || []);
  if (rows.length < 2 || !claim.metric) return { kind: "FAIL", issue: `trend evidence missing: ${claim.metric || "unknown"}` };
  const values = rows.map((row) => typeof row === "object" ? Number(row[claim.metric]) : Number(row)).filter(Number.isFinite);
  if (values.length < 2) return { kind: "FAIL", issue: `trend evidence missing: ${claim.metric}` };
  const delta = values[values.length - 1] - values[0];
  const expected = delta > 0 ? "increase" : delta < 0 ? "decrease" : "stable";
  const direction = claim.direction ?? claim.value;
  if (!TREND_DIRECTIONS.includes(String(direction).toLowerCase())) return { kind: "FAIL", issue: `trend direction invalid: ${direction}` };
  if (String(direction).toLowerCase() === expected) return { kind: "PASS" };
  return { kind: "REPAIR", issue: `trend direction corrected to ${expected}`, replacement: expected };
}

// Parser-boundary normalization only: accept an exact numeric-list syntax
// emitted by some local models, without interpreting arbitrary prose or
// changing ranking verification semantics.
function normalizeRankingClaim(claim) {
  if (!claim || claim.type !== "ranking" || typeof claim.value !== "string") return claim;
  const match = claim.value.trim().match(/^\[\s*(-?\d+(?:\s*,\s*-?\d+)*)\s*\]$/);
  if (!match) return claim;
  return { ...claim, items: match[1].split(/\s*,\s*/).map(Number) };
}

function rankingClaim(claim, evidence) {
  const rows = evidence?.records || [];
  const expected = rows.slice().sort((a, b) => Number(b[claim.metric]) - Number(a[claim.metric])).map((row) => row[claim.label || "id"] ?? row.name);
  const actual = Array.isArray(claim.items) ? claim.items : claim.value == null ? [] : [claim.value];
  if (!expected.length || !actual.length) return { kind: "FAIL", issue: `ranking evidence missing: ${claim.metric}` };
  const overlap = actual.filter((item, index) => item === expected[index]).length;
  if (overlap === actual.length) return { kind: "PASS" };
  if (overlap >= Math.max(1, actual.length - 1)) return { kind: "REPAIR", issue: "ranking order corrected", replacement: expected.slice(0, actual.length) };
  return { kind: "FAIL", issue: "ranking claim conflicts with evidence" };
}

exports.reanchor = (llmResponse, evidenceBundle) => {
  const parsed = parseResponse(llmResponse);
  const claims = Array.isArray(parsed.claims) ? parsed.claims.map(normalizeRankingClaim) : [];
  if (!claims.length) return { status: "FAIL", answer: parsed.answer || "", issues: ["structured claims are required"] };
  const issues = [];
  let repaired = false;
  let failed = false;
  for (const claim of claims) {
    const result = claim.type === "numeric" ? numericClaim(claim, evidenceBundle)
      : claim.type === "trend" ? trendClaim(claim, evidenceBundle)
        : claim.type === "ranking" ? rankingClaim(claim, evidenceBundle)
          : { kind: "FAIL", issue: `unsupported claim type: ${claim.type}` };
    if (result.kind !== "PASS") issues.push(result.issue);
    if (result.kind === "FAIL") failed = true;
    if (result.kind === "REPAIR") repaired = true;
  }
  if (failed) {
    return { status: "FAIL", answer: parsed.answer || "", issues };
  }
  let answer = parsed.answer || "";
  if (repaired) answer += `\n\n(Đã hiệu chỉnh theo dữ liệu hệ thống: ${issues.join("; ")})`;
  return { status: repaired ? "REPAIR" : "PASS", answer, issues };
};

exports.normalizeRankingClaim = normalizeRankingClaim;
