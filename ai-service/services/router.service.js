// Multi-objective router for selecting the smallest capable answer path.
// Scores are normalized to [0, 1]. Higher Q/G are better; lower L/C/P are better.

const ROUTER_CONFIG = {
  weights: { Q: 0.3, L: 0.15, C: 0.15, P: 0.15, G: 0.25 },
  candidates: {
    RULE: { Q: 0.82, L: 0.98, C: 0.98, P: 0.98, G: 0.98 },
    HYBRID: { Q: 0.9, L: 0.72, C: 0.68, P: 0.82, G: 0.95 },
    LLM_ASSISTED: { Q: 0.96, L: 0.42, C: 0.35, P: 0.45, G: 0.78 },
  },
};

const LOWER_IS_BETTER = new Set(["L", "C", "P"]);
const ROUTES = Object.keys(ROUTER_CONFIG.candidates);
const DEFAULT_ROUTING_STATE = {
  routes: Object.fromEntries(ROUTES.map((route) => [route, { observations: 0, avgLatencyMs: null, providerFailureRate: 0, groundingSuccessRate: null, avgInputTokens: null, avgOutputTokens: null }])),
};

function buildQueryProfile(intent, context = {}) {
  const sensitiveDirectLookup = intent === "customers" && context.sensitivity === "S3";
  return {
    intent,
    sensitivity: context.sensitivity,
    complexity: context.complexity,
    relatedDomains: context.relatedDomains || [],
    confidence: context.confidence ?? null,
    objectives: context.objectives || [intent],
    hardConstraints: context.hardConstraints || context.constraints || {},
    requiresPlanning: context.requiresPlanning ?? (!sensitiveDirectLookup && (intent === "general" || context.complexity === "HIGH")),
    lookup: context.lookup ?? (sensitiveDirectLookup || (["revenue", "revenue_daily", "orders", "customers", "top_products"].includes(intent) && (!context.complexity || context.complexity === "LOW"))),
    evidenceAvailable: context.evidenceAvailable ?? intent !== "general",
    deterministicComparison: Boolean(context.deterministicComparison),
    scores: context.scores || { Q: intent === "general" ? 0.9 : 0.98, G: 0.98 },
  };
}

function numberOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(1, number)) : fallback;
}

function normalizeProfile(profile = {}) {
  const scores = profile.scores || profile;
  const hardConstraints = profile.hardConstraints || profile.constraints || {};
  return {
    scores: Object.fromEntries(
      ["Q", "L", "C", "P", "G"].map((key) => [key, numberOr(scores[key], 0.5)]),
    ),
    hardConstraints,
    objectives: profile.objectives || [],
    intent: profile.intent,
    requiresPlanning: Boolean(profile.requiresPlanning || profile.openEnded),
    lookup: Boolean(profile.lookup),
    evidenceAvailable: Boolean(profile.evidenceAvailable),
    deterministicComparison: Boolean(profile.deterministicComparison),
  };
}

function violatesHardConstraints(route, profile, candidates = ROUTER_CONFIG.candidates) {
  const constraints = profile.hardConstraints;
  const candidate = candidates[route];
  if (constraints.route && Array.isArray(constraints.route) && !constraints.route.includes(route)) return true;
  if (constraints.allowedRoutes && !constraints.allowedRoutes.includes(route)) return true;
  return ["Q", "L", "C", "P", "G"].some((key) => {
    const limit = constraints[key];
    if (limit === undefined) return false;
    return LOWER_IS_BETTER.has(key) ? candidate[key] > limit : candidate[key] < limit;
  });
}

function dominates(left, right) {
  let strictlyBetter = false;
  for (const key of Object.keys(ROUTER_CONFIG.weights)) {
    const leftValue = LOWER_IS_BETTER.has(key) ? 1 - left[key] : left[key];
    const rightValue = LOWER_IS_BETTER.has(key) ? 1 - right[key] : right[key];
    if (leftValue < rightValue) return false;
    if (leftValue > rightValue) strictlyBetter = true;
  }
  return strictlyBetter;
}

function utility(candidate) {
  return Object.entries(ROUTER_CONFIG.weights).reduce((total, [key, weight]) => {
    const value = LOWER_IS_BETTER.has(key) ? 1 - candidate[key] : candidate[key];
    return total + value * weight;
  }, 0);
}

function clamp(value) { return Math.max(0, Math.min(1, value)); }

function createRoutingState(seed = {}) {
  return { routes: { ...DEFAULT_ROUTING_STATE.routes, ...(seed.routes || {}) } };
}

function updateRoutingState(state, routeName, observation = {}) {
  const current = state.routes[routeName] || { ...DEFAULT_ROUTING_STATE.routes.RULE };
  const n = current.observations + 1;
  const avg = (oldValue, nextValue) => nextValue == null ? oldValue : oldValue == null ? nextValue : ((oldValue * current.observations) + nextValue) / n;
  state.routes[routeName] = {
    ...current,
    observations: n,
    avgLatencyMs: avg(current.avgLatencyMs, observation.latencyMs),
    providerFailureRate: ((current.providerFailureRate * current.observations) + (observation.providerError ? 1 : 0)) / n,
    groundingSuccessRate: observation.groundingSuccess == null ? current.groundingSuccessRate : avg(current.groundingSuccessRate, observation.groundingSuccess ? 1 : 0),
    avgInputTokens: avg(current.avgInputTokens, observation.inputTokens),
    avgOutputTokens: avg(current.avgOutputTokens, observation.outputTokens),
  };
  return state;
}

function scoreCandidates(profile, state = createRoutingState()) {
  const scores = Object.fromEntries(ROUTES.map((routeName) => [routeName, { ...ROUTER_CONFIG.candidates[routeName] }]));
  const sensitive = profile.sensitivity === "S2" || profile.sensitivity === "S3";
  if (profile.lookup) {
    scores.RULE.Q = clamp(scores.RULE.Q + 0.12); scores.RULE.G = clamp(scores.RULE.G + 0.08); scores.RULE.L = clamp(scores.RULE.L - 0.15); scores.RULE.C = clamp(scores.RULE.C - 0.15); scores.RULE.P = clamp(scores.RULE.P - 0.2);
    scores.HYBRID.Q = clamp(scores.HYBRID.Q - 0.06); scores.LLM_ASSISTED.Q = clamp(scores.LLM_ASSISTED.Q - 0.12); scores.LLM_ASSISTED.G = clamp(scores.LLM_ASSISTED.G - 0.12);
  } else if (profile.evidenceAvailable) {
    scores.HYBRID.Q = clamp(scores.HYBRID.Q + 0.08); scores.HYBRID.G = clamp(scores.HYBRID.G + 0.06);
  }
  if (profile.requiresPlanning || profile.complexity === "HIGH") {
    scores.LLM_ASSISTED.Q = clamp(scores.LLM_ASSISTED.Q + 0.08); scores.LLM_ASSISTED.G = clamp(scores.LLM_ASSISTED.G + 0.01); scores.RULE.Q = clamp(scores.RULE.Q - 0.1);
  }
  if (sensitive) { scores.LLM_ASSISTED.P = clamp(scores.LLM_ASSISTED.P + 0.2); scores.HYBRID.P = clamp(scores.HYBRID.P + 0.08); }
  for (const routeName of ROUTES) {
    const observation = state.routes[routeName] || {};
    if (observation.avgLatencyMs != null) scores[routeName].L = clamp(scores[routeName].L + Math.min(0.2, observation.avgLatencyMs / 10000));
    scores[routeName].Q = clamp(scores[routeName].Q - (observation.providerFailureRate || 0) * 0.2);
    scores[routeName].G = clamp(scores[routeName].G - (observation.groundingSuccessRate == null ? 0 : (1 - observation.groundingSuccessRate) * 0.2));
  }
  return scores;
}

function route(profile = {}, state = createRoutingState()) {
  const normalized = normalizeProfile(profile);
  const scored = scoreCandidates({ ...normalized, sensitivity: profile.sensitivity, complexity: profile.complexity }, state);
  let candidates = ROUTES.filter((name) => !violatesHardConstraints(name, normalized, scored));
  if (!candidates.length) candidates = ["HYBRID"];

  if (normalized.deterministicComparison && candidates.includes("RULE")) {
    return {
      route: "RULE",
      reason: "authorized multi-store comparison uses deterministic backend aggregates",
      objectives: normalized.objectives,
      candidates: scored,
      paretoFront: candidates,
    };
  }

  candidates = candidates.filter((name, index, all) =>
    !all.some((other) => other !== name && dominates(scored[other], scored[name])),
  );

  // Open-ended planning benefits from the LLM-assisted objective when available.
  if (normalized.requiresPlanning && candidates.includes("LLM_ASSISTED")) {
    return {
      route: "LLM_ASSISTED",
      reason: "open-ended planning/analysis requires LLM assistance after API grounding",
      objectives: normalized.objectives,
      candidates: scored,
      paretoFront: candidates,
    };
  }

  if (normalized.lookup && candidates.includes("RULE")) {
    return { route: "RULE", reason: "direct lookup uses deterministic rule path", objectives: normalized.objectives, candidates: scored, paretoFront: candidates };
  }
  if (normalized.evidenceAvailable && candidates.includes("HYBRID")) {
    return { route: "HYBRID", reason: "analytics evidence is available for LLM interpretation", objectives: normalized.objectives, candidates: scored, paretoFront: candidates };
  }

  const selected = candidates.sort((a, b) => utility(scored[b]) - utility(scored[a]))[0];
  return {
    route: selected,
    reason: `selected from non-dominated candidates by utility (${utility(scored[selected]).toFixed(3)})`,
    objectives: normalized.objectives,
    candidates: scored,
    paretoFront: candidates,
  };
}

module.exports = { route, ROUTER_CONFIG, normalizeProfile, dominates, buildQueryProfile, createRoutingState, updateRoutingState, scoreCandidates, utility, violatesHardConstraints };
