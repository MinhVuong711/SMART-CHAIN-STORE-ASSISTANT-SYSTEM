const { TREND_DIRECTIONS, SUPPORTING_METRIC_PARENTS } = require("./differential-masking.service");
function parseResponse(response) { if (response && typeof response === "object") return response; try { return JSON.parse(String(response)); } catch { return { answer: String(response), claims: [] }; } }
function truthFor(evidence, metric) { if (evidence?.metrics?.[metric] !== undefined) return evidence.metrics[metric]; for (const [parent, children] of Object.entries(SUPPORTING_METRIC_PARENTS)) { if (!children.includes(metric)) continue; const value = evidence?.metrics?.[parent]; if (metric === "customer_count" && Array.isArray(value)) return value.length; if (metric === "customer_records_truncated" && evidence?.supportingMetrics?.[metric] !== undefined) return evidence.supportingMetrics[metric]; } for (const row of evidence?.records || []) if (row[metric] !== undefined) return row[metric]; return undefined; }
function numericClaim(claim, evidence) { const raw = truthFor(evidence, claim.metric); const expected = Array.isArray(raw) ? Number(raw[0]?.[claim.metric] ?? raw[0]) : Number(raw); const actual = Number(claim.value); if (!Number.isFinite(expected) || !Number.isFinite(actual)) return { kind: "FAIL", issue: `numeric evidence missing: ${claim.metric}` }; const tolerance = Math.max(.01, Math.abs(expected) * .05); if (Math.abs(expected - actual) <= 1e-9) return { kind: "PASS" }; if (Math.abs(expected - actual) <= tolerance) return { kind: "REPAIR", issue: `numeric claim corrected for ${claim.metric}`, replacement: expected }; return { kind: "FAIL", issue: `numeric claim conflicts with ${claim.metric}` }; }
function trendClaim(claim, evidence) { const series = evidence?.metrics?.[claim.metric]; const rows = Array.isArray(series) ? series : evidence?.records || []; if (rows.length < 2) return { kind: "FAIL", issue: `trend evidence missing: ${claim.metric || "unknown"}` }; const values = rows.map((r) => typeof r === "object" ? Number(r[claim.metric]) : Number(r)).filter(Number.isFinite); if (values.length < 2) return { kind: "FAIL", issue: `trend evidence missing: ${claim.metric}` }; const delta = values[values.length - 1] - values[0]; const expected = delta > 0 ? "increase" : delta < 0 ? "decrease" : "stable"; const direction = String(claim.direction ?? claim.value).toLowerCase(); if (!TREND_DIRECTIONS.includes(direction)) return { kind: "FAIL", issue: `trend direction invalid: ${direction}` }; return direction === expected ? { kind: "PASS" } : { kind: "REPAIR", issue: `trend direction corrected to ${expected}`, replacement: expected }; }
function normalizeRankingClaim(claim) { if (!claim || claim.type !== "ranking" || typeof claim.value !== "string") return claim; const match = claim.value.trim().match(/^\[\s*(-?\d+(?:\s*,\s*-?\d+)*)\s*\]$/); return match ? { ...claim, items: match[1].split(/\s*,\s*/).map(Number) } : claim; }
function requiredMetrics(routePlan, evidence) { const profile=routePlan?.queryProfile || routePlan?.profile || {}; const intent=String(profile.intent || routePlan?.intent || '').toLowerCase(); const available=Object.keys(evidence?.metrics || {}); if (intent === 'summary') return available.filter((m) => ['revenue','total_revenue','orders','total_orders','order_count','customers','customer_count'].includes(m)); if (intent === 'comparison' && evidence?.metrics?.comparison && typeof evidence.metrics.comparison === 'object') { const orderComparison = Array.isArray(profile.metrics) && profile.metrics.some((metric) => ['orders','order_count','total_orders'].includes(metric)); const metric = orderComparison ? 'total_orders' : 'total_revenue'; return Object.keys(evidence.metrics.comparison).map((period) => `${metric}_${String(period).replace(/[^0-9a-z]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase()}`); } if (intent === 'comparison' || intent === 'trend') return available.filter((m) => m === 'revenue' || m === 'total_revenue' || m === 'previous_revenue'); return []; }
function rankingClaim(claim, evidence) { const rows = evidence?.records || []; const expected = rows.slice().sort((a, b) => Number(b[claim.metric]) - Number(a[claim.metric])).map((r) => r[claim.label || "id"] ?? r.name); const actual = Array.isArray(claim.items) ? claim.items : claim.value == null ? [] : [claim.value]; if (!expected.length || !actual.length) return { kind: "FAIL", issue: `ranking evidence missing: ${claim.metric}` }; const overlap = actual.filter((item, i) => item === expected[i]).length; if (overlap === actual.length) return { kind: "PASS" }; if (overlap >= Math.max(1, actual.length - 1)) return { kind: "REPAIR", issue: "ranking order corrected", replacement: expected.slice(0, actual.length) }; return { kind: "FAIL", issue: "ranking claim conflicts with evidence" }; }
function reanchor(response, evidenceBundle) { const parsed = parseResponse(response); const claims = Array.isArray(parsed.claims) ? parsed.claims.map(normalizeRankingClaim) : []; if (!claims.length) return { status: "FAIL", answer: parsed.answer || "", claims, issues: ["structured claims are required"], fallbackRequired: true, fallbackReason: "NO_STRUCTURED_CLAIMS" }; const issues = []; const repairedClaims = []; let repaired = false; let failed = false; for (const claim of claims) { const result = claim.type === "numeric" ? numericClaim(claim, evidenceBundle) : claim.type === "trend" ? trendClaim(claim, evidenceBundle) : claim.type === "ranking" ? rankingClaim(claim, evidenceBundle) : { kind: "FAIL", issue: `unsupported claim type: ${claim.type}` }; repairedClaims.push(result.replacement === undefined ? claim : { ...claim, value: result.replacement, items: Array.isArray(result.replacement) ? result.replacement : claim.items }); if (result.kind !== "PASS") issues.push(result.issue); if (result.kind === "FAIL") failed = true; if (result.kind === "REPAIR") repaired = true; } if (failed) return { status: "FAIL", answer: parsed.answer || "", claims, verification: issues, issues, fallbackRequired: true, fallbackReason: "CLAIM_CONFLICT" }; const answer = repaired ? `${parsed.answer || ""}\n\n(Đã hiệu chỉnh theo dữ liệu hệ thống: ${issues.join("; ")})` : parsed.answer || ""; return { status: repaired ? "REPAIR" : "PASS", answer, claims: repaired ? repairedClaims : claims, verification: issues.length ? issues : ["all claims grounded"], issues, fallbackRequired: false, fallbackReason: null }; }
function verify({ response, evidence }) { const result = reanchor(response, evidence); return { status: result.status === "PASS" ? "ok" : result.status === "REPAIR" ? "repair" : "error", reanchorStatus: result.status, ...result, metadata: { claims: result.claims || [] } }; }
function requiredMetricsForQuery(routePlan, evidence) {
  const profile = routePlan?.queryProfile || routePlan?.profile || {};
  if (profile.intent === "orders" && Array.isArray(profile.filters?.statuses)) return profile.filters.statuses.map((status) => status + "_orders");
  if (profile.intent === "orders" && ["pending", "completed", "cancelled"].includes(profile.filters?.status)) return [profile.filters.status + "_orders"];
  if (profile.intent === "customers" && ["vip", "regular"].includes(profile.filters?.customer_type)) return [profile.filters.customer_type + "_customer_count"];
  return requiredMetrics(routePlan, evidence);
}
function meaningful(text) {
  const value = String(text || "").trim();
  return value.split(/\s+/).length >= 2 && !/[a-z]+_[a-z_]+|\[object Object\]|\bundefined\b|\bNaN\b/.test(value);
}
function verifyDraft({ draftResponse, evidenceBundle, routePlan }) { if (routePlan?.route === "RULE") return { status: "NOT_APPLICABLE", answer: null, claims: [], verification: [], fallbackRequired: false, fallbackReason: null }; const result=reanchor(draftResponse, evidenceBundle); if (draftResponse?.answer !== undefined && !meaningful(draftResponse.answer)) return { ...result, status:"FAIL", fallbackRequired:true, fallbackReason:"MEANINGLESS_ANSWER", issues:[...(result.issues||[]),"answer is not a readable sentence"] }; const required=requiredMetricsForQuery(routePlan,evidenceBundle); const claimed=new Set((result.claims||[]).map((c)=>c.metric)); const missing=required.filter((m)=>!claimed.has(m)); if (missing.length) return { ...result, status:"FAIL", fallbackRequired:true, fallbackReason:"REQUIRED_METRIC_COVERAGE", issues:[...(result.issues||[]),`missing required metrics: ${missing.join(', ')}`], verification:[...(result.verification||[]),`missing required metrics: ${missing.join(', ')}`] }; return result; }
const SUBJECTS = [["average", /giá trị (mỗi |của |trung bình )?(mỗi )?đơn|giá (mỗi )?đơn/], ["cancelled", /h[uủ][yỷ]/], ["revenue", /doanh thu|doanh số|tăng trưởng/], ["buyers", /khách/], ["orders", /đơn|số lượng/]];
// Returns why a free-text remark cannot be shown, or null when it can.
function commentProblem(text, { facts = [], directions = {} } = {}) {
  const value = String(text || "").trim();
  if (!meaningful(value) || value.split(/\s+/).length < 6 || value.length > 420) return "UNREADABLE";
  if (!/[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i.test(value) || /[\u4e00-\u9fff]/.test(value)) return "NOT_VIETNAMESE";
  if (/\d/.test(value)) return "INVENTED_FIGURE";
  if (/vip/i.test(value) && /tăng|giảm|sụt/i.test(value)) return "UNSUPPORTED_TREND";
  // A long word with no accents is not Vietnamese ("static", "marketing"); nor is "đang.static".
  if (/[a-zà-ỹ]\.[a-z]/i.test(value) || value.split(/[\s,;:!?"()]+/).some((token) => /^[a-z]{6,}\.?$/i.test(token))) return "NOT_VIETNAMESE";
  if (!/[.!?]$/.test(value)) return "UNFINISHED";
  const known = facts.join(" ").toLowerCase();
  for (const topic of ["lợi nhuận", "chi phí", "giá vốn", "đối thủ", "thời tiết", "lạm phát", "chất lượng", "giao hàng", "mùa vụ", "quảng cáo", "tiếp thị", "chăm sóc", "dịch vụ", "trải nghiệm", "thương hiệu", "nhu cầu", "giá cả", "nhân viên", "tồn kho", "vip", "h[uủ][yỷ]", "chênh lệch", "phân h[oó]a"]) {
    if (new RegExp(topic, "i").test(value) && !new RegExp(topic, "i").test(known)) return "OUTSIDE_THE_FACTS";
  }
  for (const clause of value.toLowerCase().split(/[.;,!?]| nhưng | tuy | trong khi | mặc dù | còn /)) {
    // Advice may say "to raise revenue"; only statements are checked.
    if (/(^|\s)(nên|cần|hãy|để|giúp|nhằm|phải|muốn)(\s|$)/.test(clause)) continue;
    const up = /tăng(?! cường)|đi lên|khả quan|tích cực|đang tốt|phát triển/.test(clause) && !/không tăng|chưa tăng/.test(clause);
    const down = /giảm|sụt|đi xuống|thấp đi|ít đi/.test(clause) && !/không giảm/.test(clause);
    if (!up && !down) continue;
    if (/vip/.test(clause)) return "UNSUPPORTED_TREND";
    // Every figure named in the clause must have moved that way, not only the first one.
    let rest = clause;
    const named = SUBJECTS.filter(([, pattern]) => {
      if (!pattern.test(rest)) return false;
      rest = rest.replace(new RegExp(pattern.source, "g"), " ");
      return true;
    }).map(([name]) => name);
    const subjects = up && down ? named.slice(0, 1) : named;
    for (const subject of subjects.length ? subjects : ["revenue"]) {
      const direction = directions[subject];
      if (direction === undefined || direction === null || (up && direction <= 0) || (down && direction >= 0)) return "WRONG_DIRECTION";
    }
  }
  return null;
}
module.exports = { commentProblem, meaningful, verify, verifyDraft, reanchor, parseResponse, normalizeRankingClaim, requiredMetricsForQuery };
