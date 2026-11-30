// Evidence minimization for LLM routes. This is masking/generalization,
// not Differential Privacy: values remain deterministic and auditable.

const SENSITIVITY_DEFAULTS = {
  fields: null,
  required: [],
  remove: ["phone", "email"],
  tokenize: ["name", "customer_name"],
  generalize: ["age"],
};

function tokenFor(index) {
  return `CUSTOMER_${String(index + 1).padStart(3, "0")}`;
}

function normalizeMoney(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number * 100) / 100 : value;
}

function normalizeDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 10);
}

function maskValue(key, value, sensitivity, tokenIndex) {
  const lower = key.toLowerCase();
  if (sensitivity.remove.includes(lower)) return undefined;
  if (sensitivity.tokenize.includes(lower)) return tokenFor(tokenIndex);
  if (sensitivity.generalize.includes(lower) && Number.isFinite(Number(value))) {
    const age = Number(value);
    return `${Math.floor(age / 10) * 10}-${Math.floor(age / 10) * 10 + 9}`;
  }
  if (/(amount|price|revenue|money|total)/i.test(key)) return normalizeMoney(value);
  if (/(date|created_at|updated_at|period)/i.test(key)) return normalizeDate(value);
  return value;
}

function sanitize(value, sensitivity, state, key = "") {
  if (Array.isArray(value)) return value.map((item) => sanitize(item, sensitivity, state, key));
  if (!value || typeof value !== "object") return maskValue(key, value, sensitivity, state.nextToken++);
  const result = {};
  for (const [childKey, childValue] of Object.entries(value)) {
    if (sensitivity.fields && !sensitivity.fields.includes(childKey) && key === "") continue;
    const masked = childValue && typeof childValue === "object"
      ? sanitize(childValue, sensitivity, state, childKey)
      : maskValue(childKey, childValue, sensitivity, state.nextToken++);
    if (masked !== undefined) result[childKey] = masked;
  }
  return result;
}

exports.mask = (evidenceBundle, sensitivity = {}) => {
  const config = { ...SENSITIVITY_DEFAULTS, ...sensitivity };
  config.remove = [...new Set(config.remove.map((key) => key.toLowerCase()))];
  config.tokenize = [...new Set(config.tokenize.map((key) => key.toLowerCase()))];
  config.generalize = [...new Set(config.generalize.map((key) => key.toLowerCase()))];
  for (const field of config.required) {
    if (evidenceBundle?.metrics?.[field] === undefined && !evidenceBundle?.records?.some((row) => row[field] !== undefined)) {
      return { status: "REROUTE" };
    }
  }
  return { source: evidenceBundle.source, period: evidenceBundle.period, filters: sanitize(evidenceBundle.filters || {}, config, { nextToken: 0 }), metrics: sanitize(evidenceBundle.metrics || {}, config, { nextToken: 0 }), records: sanitize(evidenceBundle.records || [], config, { nextToken: 0 }) };
};
