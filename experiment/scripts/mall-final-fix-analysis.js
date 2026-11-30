const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'results', 'mall-final-evidence');
function read(name) { const file=path.join(dir,name); if(!fs.existsSync(file)) return new Map(); const rows=fs.readFileSync(file,'utf8').split(/\r?\n/).filter(Boolean).map(JSON.parse); return new Map(rows.map(r=>[r.query_id,r])); }
function status(r) { return r?.reanchor_status || (r?.error ? 'N/A' : 'N/A'); }
function csv(v) { const s=v==null?'':typeof v==='string'?v:JSON.stringify(v); return /[",\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s; }
function run() {
  const before=read('mall-rule-llm-results-v2.jsonl'); const after=read('mall-rule-llm-after-mapping-fix.jsonl');
  const ids=['MLLM001','MLLM002','MLLM003','MLLM004','MLLM005','MLLM006'];
  const rows=ids.map(id=>({query_id:id,before_status:status(before.get(id)),after_status:status(after.get(id)),mapping_fixed:Boolean(after.get(id)?.evidence_before?.metrics?.cluster_1_avg_age!==undefined),schema_fixed:after.get(id)?.error !== 'LOCAL_LLM_SCHEMA_VALIDATION_ERROR',remaining_issue:after.get(id)?.error || (after.get(id)?.reanchor_issues||[]).join('; ') || null}));
  const headers=Object.keys(rows[0]); fs.writeFileSync(path.join(dir,'mall-before-after-fix.csv'),`${headers.join(',')}\n${rows.map(r=>headers.map(k=>csv(r[k])).join(',')).join('\n')}\n`);
  const analysis=ids.map(id=>{const r=after.get(id)||{}; return {query_id:id,status:status(r),mapping_fixed:Boolean(r.evidence_before?.metrics?.cluster_1_avg_age!==undefined),schema_fixed:r.error !== 'LOCAL_LLM_SCHEMA_VALIDATION_ERROR',remaining_issue:r.error || (r.reanchor_issues||[]).join('; ') || null,claims_count:Array.isArray(r.claims)?r.claims.length:0,latency_ms:r.latency_ms||null};});
  const aHeaders=Object.keys(analysis[0]); fs.writeFileSync(path.join(dir,'mall-after-fix-analysis.csv'),`${aHeaders.join(',')}\n${analysis.map(r=>aHeaders.map(k=>csv(r[k])).join(',')).join('\n')}\n`);
  const summary={before:{PASS:[...before.values()].filter(r=>r.reanchor_status==='PASS').length,REPAIR:[...before.values()].filter(r=>r.reanchor_status==='REPAIR').length,FAIL:[...before.values()].filter(r=>r.reanchor_status==='FAIL').length,NA:[...before.values()].filter(r=>!['PASS','REPAIR','FAIL'].includes(r.reanchor_status)).length},after:{PASS:[...after.values()].filter(r=>r.reanchor_status==='PASS').length,REPAIR:[...after.values()].filter(r=>r.reanchor_status==='REPAIR').length,FAIL:[...after.values()].filter(r=>r.reanchor_status==='FAIL').length,NA:[...after.values()].filter(r=>!['PASS','REPAIR','FAIL'].includes(r.reanchor_status)).length},rows};
  console.log(JSON.stringify(summary,null,2)); return summary;
}
if(require.main===module) run(); module.exports={run};
