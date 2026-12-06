const fs = require('fs');
const path = require('path');
const v1 = require('../../ai-service/services/pareto-router.service');
const v2 = require('../../ai-service/services/pareto-router.service');

const ROOT = path.resolve(__dirname, '..');
const DATASET = require(path.join(ROOT, 'retailqa', 'retailqa.json'));
const ADAPTIVE_FILE = path.join(ROOT, 'results', 'adaptive-full-v4.jsonl');
const OUT = path.join(ROOT, 'results');

function profileFor(row) {
  return v1.buildQueryProfile(row.intent, {
    sensitivity: row.sensitivity, complexity: row.complexity,
    relatedDomains: row.relatedDomains, confidence: row.confidence,
    objectives: [row.intent],
    requiresPlanning: row.complexity === 'HIGH' || ['cause_analysis', 'planning'].includes(row.intent),
  });
}
function csvEscape(v) { const s = v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
function readAdaptive() { if (!fs.existsSync(ADAPTIVE_FILE)) return []; return fs.readFileSync(ADAPTIVE_FILE, 'utf8').split(/\r?\n/).filter(Boolean).map(JSON.parse).filter(r => r.benchmarkValid !== false); }
function dist(rows, field) { return ['RULE','HYBRID','LLM_ASSISTED'].reduce((a, k) => (a[k] = rows.filter(r => r[field] === k).length, a), {}); }
function stateView(state) { return Object.fromEntries(Object.entries(state.routes).map(([k,v]) => [k, { ...v }])); }
function routeDecision(mode, profile, state) { return mode === 'V2' ? v2.routeV2(profile, state) : v1.route(profile, state); }

function runV1() {
  const records = readAdaptive(); const byId = new Map(records.map(r => [r.queryId, r]));
  const offState = v1.createRoutingState(); const onState = v1.createRoutingState(); const rows = [];
  for (const row of DATASET) {
    const profile = profileFor(row);
    const off = routeDecision('V1', profile, offState);
    const before = stateView(onState); const on = routeDecision('V1', profile, onState);
    const observed = byId.get(row.id)?.routingObservation;
    if (observed && on.route) v1.updateRoutingState(onState, on.route, observed);
    rows.push({ query_id: row.id, route_state_off: off.route, route_state_on: on.route, changed: off.route !== on.route, reason: on.reason, expectedRoute: row.expectedRoute, observationApplied: Boolean(observed) });
  }
  const headers = ['query_id','route_state_off','route_state_on','changed','reason','expectedRoute','observationApplied'];
  fs.writeFileSync(path.join(OUT,'final-fix-v1-state-ablation.csv'), `${headers.join(',')}\n${rows.map(r => headers.map(k=>csvEscape(r[k])).join(',')).join('\n')}\n`);
  const summary = { offDistribution: dist(rows,'route_state_off'), onDistribution: dist(rows,'route_state_on'), divergenceCount: rows.filter(r=>r.changed).length, affectedIds: rows.filter(r=>r.changed).map(r=>r.query_id), estimatedLlmCallsOff: rows.filter(r=>r.route_state_off==='LLM_ASSISTED').length, estimatedLlmCallsOn: rows.filter(r=>r.route_state_on==='LLM_ASSISTED').length, conclusion: rows.some(r=>r.changed) ? 'RoutingState changes at least one decision in this replay.' : 'OFF=ON; this benchmark replay primarily reflects semantic policy, not RoutingState.' };
  fs.writeFileSync(path.join(OUT,'final-fix-v1-state-ablation-summary.json'), JSON.stringify(summary,null,2));
  return { rows, summary };
}

function runV2() {
  const items = DATASET.map(row => ({ row, profile: profileFor(row) }));
  const representative = ['Q001','Q005','Q019'];
  const utilityRows = [];
  for (const item of items.filter(x => representative.includes(x.row.id))) {
    const d = v2.routeV2(item.profile, v1.createRoutingState());
    for (const route of ['RULE','HYBRID','LLM_ASSISTED']) utilityRows.push({ query_id:item.row.id, intent:item.row.intent, lookup:item.profile.lookup, evidenceAvailable:item.profile.evidenceAvailable, requiresPlanning:item.profile.requiresPlanning, route, Q:d.candidates[route].Q, L:d.candidates[route].L, C:d.candidates[route].C, P:d.candidates[route].P, G:d.candidates[route].G, base_utility:d.utilityByRoute[route], semantic_prior_bonus:d.semanticPriorBonus?.[route] || 0, effective_utility:d.effectiveUtilityByRoute?.[route] ?? d.utilityByRoute[route], selected:d.route });
  }
  const uHeaders = Object.keys(utilityRows[0]); fs.writeFileSync(path.join(OUT,'final-fix-v2-utility-before.csv'), `${uHeaders.join(',')}\n${utilityRows.map(r=>uHeaders.map(k=>csvEscape(r[k])).join(',')).join('\n')}\n`);

  const states = { EMPTY: v1.createRoutingState(), NORMAL: v1.createRoutingState(), DEGRADED: v1.createRoutingState(), RECOVERY: v1.createRoutingState() };
  for (let i=0;i<8;i++) v1.updateRoutingState(states.NORMAL,'LLM_ASSISTED',{latencyMs:100,providerError:false,groundingSuccess:true});
  for (let i=0;i<8;i++) v1.updateRoutingState(states.DEGRADED,'LLM_ASSISTED',{latencyMs:5000,providerError:true,groundingSuccess:false});
  for (let i=0;i<8;i++) v1.updateRoutingState(states.RECOVERY,'LLM_ASSISTED',{latencyMs:100,providerError:false,groundingSuccess:true});
  const replay = [];
  for (const phase of Object.keys(states)) for (const item of items) { const d=v2.routeV2(item.profile, states[phase]); replay.push({phase,query_id:item.row.id,intent:item.row.intent,expectedRoute:item.row.expectedRoute,selectedRoute:d.route,utility_RULE:d.effectiveUtilityByRoute?.RULE ?? d.utilityByRoute.RULE,utility_HYBRID:d.effectiveUtilityByRoute?.HYBRID ?? d.utilityByRoute.HYBRID,utility_LLM_ASSISTED:d.effectiveUtilityByRoute?.LLM_ASSISTED ?? d.utilityByRoute.LLM_ASSISTED,paretoFront:d.paretoFront,reason:d.reason}); }
  const rHeaders=Object.keys(replay[0]); fs.writeFileSync(path.join(OUT,'final-fix-v2-state-replay.csv'), `${rHeaders.join(',')}\n${replay.map(r=>rHeaders.map(k=>csvEscape(r[k])).join(',')).join('\n')}\n`);
  const phaseSummary={}; for(const phase of Object.keys(states)){const rr=replay.filter(r=>r.phase===phase); phaseSummary[phase]={distribution:dist(rr,'selectedRoute'),expectedDistribution:dist(rr,'expectedRoute'),divergence:rr.filter(r=>r.selectedRoute!==r.expectedRoute).length,routeIds:rr.filter(r=>r.selectedRoute!==r.expectedRoute).map(r=>r.query_id)};}
  const summary={beforeCalibrationEmpty:{RULE:0,HYBRID:0,LLM_ASSISTED:36},afterEmpty:phaseSummary.EMPTY.distribution,phases:phaseSummary,semanticPriorChange:{lookupBonus:0.08,evidenceBonus:0.1,planningBonus:0,operationalPenaltiesRemainActive:true},stateDrivenDivergence:phaseSummary.DEGRADED.divergence-phaseSummary.EMPTY.divergence};
  fs.writeFileSync(path.join(OUT,'final-fix-v2-summary.json'), JSON.stringify(summary,null,2));
  return { utilityRows, phaseSummary, summary };
}

if (require.main === module) { const v1Result=runV1(); const v2Result=runV2(); console.log(JSON.stringify({v1:v1Result.summary,v2:v2Result.summary},null,2)); }
module.exports={profileFor,runV1,runV2};
