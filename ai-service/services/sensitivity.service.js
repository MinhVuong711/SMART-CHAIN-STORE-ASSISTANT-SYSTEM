const LEVELS = Object.freeze({ S0: 0, S1: 1, S2: 2, S3: 3 });

function normalize(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
}

function maxSensitivity(left, right) {
  const l = LEVELS[left] == null ? -1 : LEVELS[left];
  const r = LEVELS[right] == null ? -1 : LEVELS[right];
  return l >= r ? (left || null) : (right || null);
}

function fieldSensitivity(fields = []) {
  const normalized = fields.map((field) => normalize(field).replace(/[^a-z0-9]+/g, "_"));
  if (normalized.some((field) => /(^|_)(email|e_mail|phone|telephone|mobile)(_|$)/.test(field))) return "S3";
  if (normalized.some((field) => /(^|_)(name|customer_name|customername)(_|$)/.test(field))) return "S3";
  return null;
}

function textSensitivity(question = "") {
  const q = normalize(question);
  if (/\b(email|e-mail|phone|telephone|mobile)\b/.test(q) || /so dien thoai|sdt\b/.test(q)) return "S3";
  if (/\b(name|customer name)\b/.test(q) || /ten khach hang/.test(q)) return "S3";
  return null;
}

function detect(question = "", context = {}) {
  const requested = Array.isArray(context.requested_fields)
    ? context.requested_fields
    : Array.isArray(context.requestedFields) ? context.requestedFields : [];
  return maxSensitivity(context.sensitivity || context.existingSensitivity || null, maxSensitivity(textSensitivity(question), fieldSensitivity(requested)));
}

module.exports = { LEVELS, normalize, maxSensitivity, fieldSensitivity, textSensitivity, detect };
