const { TREND_DIRECTIONS, SUPPORTING_METRIC_PARENTS } = require("./differential-masking.service");
function parseResponse(response) { if (response && typeof response === "object") return response; try { return JSON.parse(String(response)); } catch { return { answer: String(response), claims: [] }; } }
function truthFor(evidence, metric) { if (evidence?.metrics?.[metric] !== undefined) return evidence.metrics[metric]; for (const [parent, children] of Object.entries(SUPPORTING_METRIC_PARENTS)) { if (!children.includes(metric)) continue; const value = evidence?.metrics?.[parent]; if (metric === "customer_count" && Array.isArray(value)) return value.length; if (metric === "customer_records_truncated" && evidence?.supportingMetrics?.[metric] !== undefined) return evidence.supportingMetrics[metric]; } for (const row of evidence?.records || []) if (row[metric] !== undefined) return row[metric]; return undefined; }
function numericClaim(claim, evidence) { const raw = truthFor(evidence, claim.metric); const expected = Array.isArray(raw) ? Number(raw[0]?.[claim.metric] ?? raw[0]) : Number(raw); const actual = Number(claim.value); if (!Number.isFinite(expected) || !Number.isFinite(actual)) return { kind: "FAIL", issue: `numeric evidence missing: ${claim.metric}` }; const tolerance = Math.max(.01, Math.abs(expected) * .05); if (Math.abs(expected - actual) <= 1e-9) return { kind: "PASS" }; if (Math.abs(expected - actual) <= tolerance) return { kind: "REPAIR", issue: `numeric claim corrected for ${claim.metric}`, replacement: expected }; return { kind: "FAIL", issue: `numeric claim conflicts with ${claim.metric}` }; }
function trendClaim(claim, evidence) {
  const series = evidence?.metrics?.[claim.metric];
  if (claim.metric !== "revenue" || !Array.isArray(series)) return { kind: "FAIL", issue: "trend evidence missing: revenue" };
  const rows = series.map((row) => ({ date: String(row?.date || "").slice(0, 10), value: Number(row?.revenue) }))
    .filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date) && Number.isFinite(row.value))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (rows.length < 2 || new Set(rows.map((row) => row.date)).size < 2) return { kind: "FAIL", issue: "trend evidence missing: revenue" };
  const delta = rows.at(-1).value - rows[0].value;
  const expected = delta > 0 ? "increase" : delta < 0 ? "decrease" : "stable";
  const direction = String(claim.direction ?? claim.value).toLowerCase();
  if (!TREND_DIRECTIONS.includes(direction)) return { kind: "FAIL", issue: "trend direction invalid" };
  return direction === expected ? { kind: "PASS" } : { kind: "REPAIR", issue: `trend direction corrected to ${expected}`, replacement: expected };
}
function observationClaim(claim, evidence) {
  const fact = evidence?.metrics?.commentaryObservations?.[claim.metric];
  if (!fact || !Number.isFinite(fact.currentValue) || !Number.isFinite(fact.comparisonValue)) return { kind: "FAIL", issue: "commentary evidence missing" };
  const expected = fact.currentValue > fact.comparisonValue ? "increase" : fact.currentValue < fact.comparisonValue ? "decrease" : "stable";
  if (!TREND_DIRECTIONS.includes(claim.value) || claim.value !== expected) return { kind: "FAIL", issue: "commentary direction conflicts with evidence" };
  if (claim.period !== fact.period || claim.comparisonPeriod !== fact.comparisonPeriod) return { kind: "FAIL", issue: "commentary period conflicts with evidence" };
  return { kind: "PASS" };
}
function normalizeRankingClaim(claim) { if (!claim || claim.type !== "ranking" || typeof claim.value !== "string") return claim; const match = claim.value.trim().match(/^\[\s*(-?\d+(?:\s*,\s*-?\d+)*)\s*\]$/); return match ? { ...claim, items: match[1].split(/\s*,\s*/).map(Number) } : claim; }
function requiredMetrics(routePlan, evidence) { const profile=routePlan?.queryProfile || routePlan?.profile || {}; const intent=String(profile.intent || routePlan?.intent || '').toLowerCase(); const available=Object.keys(evidence?.metrics || {}); if (intent === 'inventory_analysis') return (profile.metrics || []).filter((metric) => available.includes(metric)); if (intent === 'commentary') return Object.keys(evidence?.metrics?.commentaryObservations || {}); if (intent === 'summary') { const aliases = { revenue: 'total_revenue', orders: 'total_orders', order_count: 'total_orders', customers: 'customer_count', products: 'total_products' }; const requested = (profile.metrics || []).map((metric) => aliases[metric] || metric).filter((metric) => ['total_revenue','total_orders','customer_count','total_products'].includes(metric)); return requested.length ? [...new Set(requested)] : available.filter((metric) => ['revenue','total_revenue','orders','total_orders','order_count','customers','customer_count','total_products'].includes(metric)); } if (intent === 'comparison' && evidence?.metrics?.comparison && typeof evidence.metrics.comparison === 'object') { const orderComparison = Array.isArray(profile.metrics) && profile.metrics.some((metric) => ['orders','order_count','total_orders'].includes(metric)); const metric = orderComparison ? 'total_orders' : 'total_revenue'; return Object.keys(evidence.metrics.comparison).map((period) => `${metric}_${String(period).replace(/[^0-9a-z]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase()}`); } if (intent === 'trend') return Array.isArray(evidence?.metrics?.revenue) && evidence.metrics.revenue.length >= 2 ? ['revenue'] : []; if (intent === 'comparison') return available.filter((m) => m === 'revenue' || m === 'total_revenue' || m === 'previous_revenue'); return []; }
function rankingClaim(claim, evidence) { const rows = evidence?.records || []; const expected = rows.slice().sort((a, b) => Number(b[claim.metric]) - Number(a[claim.metric])).map((r) => r[claim.label || "id"] ?? r.name); const actual = Array.isArray(claim.items) ? claim.items : claim.value == null ? [] : [claim.value]; if (!expected.length || !actual.length) return { kind: "FAIL", issue: `ranking evidence missing: ${claim.metric}` }; const overlap = actual.filter((item, i) => item === expected[i]).length; if (overlap === actual.length) return { kind: "PASS" }; if (overlap >= Math.max(1, actual.length - 1)) return { kind: "REPAIR", issue: "ranking order corrected", replacement: expected.slice(0, actual.length) }; return { kind: "FAIL", issue: "ranking claim conflicts with evidence" }; }
function reanchor(response, evidenceBundle) { const parsed = parseResponse(response); const claims = Array.isArray(parsed.claims) ? parsed.claims.map(normalizeRankingClaim) : []; if (!claims.length) return { status: "FAIL", answer: parsed.answer || "", claims, issues: ["structured claims are required"], fallbackRequired: true, fallbackReason: "NO_STRUCTURED_CLAIMS" }; const issues = []; const repairedClaims = []; let repaired = false; let failed = false; for (const claim of claims) { const result = claim.type === "numeric" ? numericClaim(claim, evidenceBundle) : claim.type === "trend" ? trendClaim(claim, evidenceBundle) : claim.type === "observation" ? observationClaim(claim, evidenceBundle) : claim.type === "ranking" ? rankingClaim(claim, evidenceBundle) : { kind: "FAIL", issue: `unsupported claim type: ${claim.type}` }; repairedClaims.push(result.replacement === undefined ? claim : { ...claim, value: result.replacement, items: Array.isArray(result.replacement) ? result.replacement : claim.items }); if (result.kind !== "PASS") issues.push(result.issue); if (result.kind === "FAIL") failed = true; if (result.kind === "REPAIR") repaired = true; } if (failed) return { status: "FAIL", answer: parsed.answer || "", claims, verification: issues, issues, fallbackRequired: true, fallbackReason: "CLAIM_CONFLICT" }; const answer = repaired ? `${parsed.answer || ""}\n\n(Đã hiệu chỉnh theo dữ liệu hệ thống: ${issues.join("; ")})` : parsed.answer || ""; return { status: repaired ? "REPAIR" : "PASS", answer, claims: repaired ? repairedClaims : claims, verification: issues.length ? issues : ["all claims grounded"], issues, fallbackRequired: false, fallbackReason: null }; }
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
function folded(text) { return String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase(); }
function summaryNumberVariants(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return [];
  return [...new Set([String(number), number.toLocaleString("vi-VN"), number.toLocaleString("en-US")])].filter(Boolean).map(folded);
}
function summaryMetricVisible(answer, metric, claim) {
  const labels = {
    revenue: ["doanh thu"], total_revenue: ["doanh thu"],
    orders: ["don hang", "so don", "don"], total_orders: ["don hang", "so don", "don"], order_count: ["don hang", "so don", "don"],
    customers: ["khach hang", "so khach", "khach"], customer_count: ["khach hang", "so khach", "khach"],
    total_products: ["san pham", "mat hang"],
  }[metric] || [];
  const text = folded(answer);
  return labels.some((label) => summaryNumberVariants(claim?.value).some((value) => {
    const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const escapedValue = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`${escapedLabel}[^\\d]{0,32}${escapedValue}(?!\\d)`).test(text)
      || new RegExp(`${escapedValue}[^\\d]{0,24}${escapedLabel}`).test(text);
  }));
}
function summaryPeriodVisible(answer, period) {
  const text = folded(answer);
  const relativeLabels = { today: "hom nay", yesterday: "hom qua", this_week: "tuan nay", last_week: "tuan truoc", this_month: "thang nay", last_month: "thang truoc", this_year: "nam nay", this_quarter: "quy nay", last_quarter: "quy truoc" };
  if (typeof period === "string" && relativeLabels[period]) return text.includes(relativeLabels[period]);
  if (typeof period === "string" && /^\d{4}-\d{2}$/.test(period)) {
    const year = period.slice(0, 4), month = String(Number(period.slice(5, 7)));
    return text.includes(period) || text.includes(`thang ${month}/${year}`) || text.includes(`thang ${month} nam ${year}`);
  }
  if (period && typeof period === "object") {
    const render = (value) => String(value || "").split("-").reverse().join("/");
    return Boolean(period.from && period.to && [String(period.from), render(period.from), String(period.to), render(period.to)].every((value) => text.includes(folded(value))));
  }
  return text.includes("toan bo du lieu") || text.includes("du lieu hien co");
}
function summaryAnswerProblem(answer, claims, routePlan, evidence) {
  const required = requiredMetrics(routePlan, evidence);
  const submitted = Array.isArray(claims) ? claims : [];
  const text = folded(answer);
  for (const metric of required) {
    const claim = submitted.find((item) => item?.type === "numeric" && item.metric === metric);
    if (!claim) return "SUMMARY_CLAIM_COVERAGE";
    if (!summaryMetricVisible(answer, metric, claim)) return "SUMMARY_ANSWER_COVERAGE";
    if (metric === "customer_count" && !/snapshot hien tai|khach hang hien co/.test(text)) return "SUMMARY_SNAPSHOT_SCOPE";
    if (metric === "total_products" && !/snapshot hien tai|san pham hien co|mat hang hien co/.test(text)) return "SUMMARY_SNAPSHOT_SCOPE";
  }
  return summaryPeriodVisible(answer, evidence?.period) ? null : "SUMMARY_PERIOD_COVERAGE";
}
function commentaryAnswerProblem(answer, claims) {
  const text = String(answer || "").trim();
  if (!text || /\d/.test(text) || text.length > 240) return "COMMENTARY_ANSWER_SHAPE";
  const fold = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().trim();
  let body = fold(text).replace(/^(?:nhan xet|quan sat(?: duoc)?):\s*/, "").replace(/[.!?]+$/, "");
  const clauses = body.split(/\s*;\s*/).filter(Boolean);
  const labels = {
    revenue_direction: "doanh thu", orders_direction: "so don", buyers_direction: "khach mua",
    average_order_value_direction: "gia tri moi don", cancelled_orders_direction: "don huy", product_units_direction: "san luong san pham",
  };
  const expected = new Map((Array.isArray(claims) ? claims : []).map((claim) => [claim.metric, claim.value]));
  if (expected.size !== clauses.length || expected.size !== (claims || []).length) return "COMMENTARY_CLAIM_COVERAGE";
  const seen = new Set();
  for (const clause of clauses) {
    const match = clause.match(/^(.+?)\s+(tang|giam|khong doi|on dinh)$/);
    if (!match) return "COMMENTARY_UNGROUNDED_TEXT";
    const metric = Object.keys(labels).find((key) => labels[key] === match[1]);
    if (!metric || seen.has(metric)) return "COMMENTARY_UNGROUNDED_TEXT";
    const direction = match[2] === "tang" ? "increase" : match[2] === "giam" ? "decrease" : "stable";
    if (expected.get(metric) !== direction) return "COMMENTARY_DIRECTION_MISMATCH";
    seen.add(metric);
  }
  return null;
}
function inventorySnapshotAnswer(metrics) {
  return `Kho hiện có ${metrics.active_product_count} mặt hàng đang kinh doanh: ${metrics.zero_stock_product_count} có tồn bằng 0, ${metrics.unknown_stock_product_count} chưa có số liệu tồn (NULL), ${metrics.positive_stock_product_count} có tồn lớn hơn 0, ${metrics.negative_stock_product_count} có tồn âm cần xác minh.`;
}
function verifyDraft({ draftResponse, evidenceBundle, routePlan }) {
  if (routePlan?.route === "RULE") return { status: "NOT_APPLICABLE", answer: null, claims: [], verification: [], fallbackRequired: false, fallbackReason: null };
  const profile = routePlan?.queryProfile || routePlan?.profile || {};
  if (profile.intent === "trend" && !(Array.isArray(evidenceBundle?.metrics?.revenue) && evidenceBundle.metrics.revenue.length >= 2)) {
    return { status: "FAIL", answer: draftResponse?.answer || "", claims: draftResponse?.claims || [], verification: ["daily revenue series requires at least two points"], issues: ["daily revenue series requires at least two points"], fallbackRequired: true, fallbackReason: "TREND_EVIDENCE_MISSING" };
  }
  const result = reanchor(draftResponse, evidenceBundle);
  if (draftResponse?.answer !== undefined && !meaningful(draftResponse.answer)) return { ...result, status:"FAIL", fallbackRequired:true, fallbackReason:"MEANINGLESS_ANSWER", issues:[...(result.issues||[]),"answer is not a readable sentence"] };
  if (profile.intent === "summary") {
    const problem = summaryAnswerProblem(draftResponse?.answer, result.claims, routePlan, evidenceBundle);
    if (problem) return { ...result, status: "FAIL", fallbackRequired: true, fallbackReason: problem, issues: [...(result.issues || []), problem] };
  }
  if (profile.intent === "commentary") {
    const problem = commentaryAnswerProblem(draftResponse?.answer, draftResponse?.claims);
    if (problem) return { ...result, status: "FAIL", fallbackRequired: true, fallbackReason: problem, issues: [...(result.issues || []), problem] };
  }
  if (profile.intent === "inventory_analysis") {
    const requiredInventory = ["active_product_count", "zero_stock_product_count", "unknown_stock_product_count", "positive_stock_product_count", "negative_stock_product_count"];
    const claims = Array.isArray(draftResponse?.claims) ? draftResponse.claims : [];
    const actual = claims.filter((claim) => claim?.type === "numeric").map((claim) => claim.metric).sort();
    if (actual.length !== requiredInventory.length || actual.join("|") !== requiredInventory.slice().sort().join("|")) return { ...result, status: "FAIL", fallbackRequired: true, fallbackReason: "INVENTORY_CLAIM_COVERAGE", issues: [...(result.issues || []), "all inventory snapshot metrics are required exactly once"] };
    if (draftResponse?.answer !== inventorySnapshotAnswer(evidenceBundle?.metrics || {})) return { ...result, status: "FAIL", fallbackRequired: true, fallbackReason: "INVENTORY_ANSWER_UNGROUNDED", issues: [...(result.issues || []), "inventory answer must use the verified snapshot template"] };
  }
  if (profile.intent === "trend") {
    const submittedClaims = Array.isArray(draftResponse?.claims) ? draftResponse.claims : [];
    const trendClaims = submittedClaims.filter((claim) => claim?.type === "trend" && claim.metric === "revenue");
    if (trendClaims.length !== 1 || submittedClaims.length !== 1) return { ...result, status:"FAIL", fallbackRequired:true, fallbackReason:"TREND_CLAIM_COVERAGE", issues:[...(result.issues||[]),"exactly one revenue trend claim is required"] };
    if (result.status === "REPAIR" || result.status === "FAIL") return { ...result, status:"FAIL", fallbackRequired:true, fallbackReason:"TREND_CLAIM_MISMATCH", issues:[...(result.issues||[]),"trend claim does not match daily evidence"] };
    const text = String(draftResponse?.answer || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[đĐ]/g,"d").toLowerCase();
    const direction = String(trendClaims[0].direction ?? trendClaims[0].value).toLowerCase();
    const up = /\b(tang|tang len|di len|cao hon)\b/.test(text), down = /\b(giam|giam xuong|di xuong|thap hon)\b/.test(text), stable = /\b(on dinh|khong doi|giu nguyen)\b/.test(text);
    const matches = direction === "increase" ? up && !down && !stable : direction === "decrease" ? down && !up && !stable : stable && !up && !down;
    if (!matches) return { ...result, status:"FAIL", fallbackRequired:true, fallbackReason:"TREND_ANSWER_DIRECTION_MISMATCH", issues:[...(result.issues||[]),"answer direction must match the verified trend claim"] };
    const series = evidenceBundle.metrics.revenue.slice().sort((a,b)=>String(a?.date||"").localeCompare(String(b?.date||"")));
    const first = String(series[0]?.date || "").slice(0,10), last = String(series.at(-1)?.date || "").slice(0,10);
    if (!first || !last || !text.includes(first) || !text.includes(last)) return { ...result, status:"FAIL", fallbackRequired:true, fallbackReason:"TREND_PERIOD_COVERAGE", issues:[...(result.issues||[]),"answer must name the evidence window endpoints"] };
  }
  const required = requiredMetricsForQuery(routePlan,evidenceBundle), claimed = new Set((result.claims||[]).map((claim)=>claim.metric)), missing = required.filter((metric)=>!claimed.has(metric));
  if (missing.length) return { ...result, status:"FAIL", fallbackRequired:true, fallbackReason:"REQUIRED_METRIC_COVERAGE", issues:[...(result.issues||[]),`missing required metrics: ${missing.join(", ")}`], verification:[...(result.verification||[]),`missing required metrics: ${missing.join(", ")}`] };
  return result;
}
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
module.exports = { commentProblem, commentaryAnswerProblem, meaningful, verify, verifyDraft, reanchor, parseResponse, normalizeRankingClaim, requiredMetricsForQuery };
