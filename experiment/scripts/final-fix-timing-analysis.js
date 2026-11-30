const fs=require('fs'), path=require('path');
const root=path.resolve(__dirname,'..'), file=path.join(root,'results','final-fix-adaptive-timing.jsonl');
const rows=fs.readFileSync(file,'utf8').split(/\r?\n/).filter(Boolean).map(JSON.parse);
const keys=['total_ms','auth_context_ms','sisd_ms','router_ms','retrieval_ms','masking_ms','llm_ms','reanchoring_ms','output_guard_ms','other_ms'];
const percentile=(a,p)=>{const s=[...a].sort((x,y)=>x-y); if(!s.length)return null; return s[Math.min(s.length-1,Math.ceil(s.length*p)-1)];};
const stats=k=>{const a=rows.map(r=>Number(r.timings?.[k]??(k==='total_ms'?r.latencyMs:0))); return {mean:a.reduce((x,y)=>x+y,0)/a.length,p50:percentile(a,.5),p95:percentile(a,.95),max:Math.max(...a)};};
const byTotal=[...rows].sort((a,b)=>(b.timings?.total_ms||b.latencyMs)-(a.timings?.total_ms||a.latencyMs)).slice(0,5).map(r=>({query_id:r.queryId,route:r.selectedRoute,total:r.timings?.total_ms||r.latencyMs,retrieval:r.timings?.retrieval_ms||0,masking:r.timings?.masking_ms||0,llm:r.timings?.llm_ms||0,reanchoring:r.timings?.reanchoring_ms||0,other:r.timings?.other_ms||0}));
function dominant(r){const t=r.timings||{}; const vals={llm:t.llm_ms||0,retrieval:t.retrieval_ms||0,reanchoring:t.reanchoring_ms||0}; const max=Math.max(...Object.values(vals)); if(max===0)return 'UNRESOLVED'; const top=Object.entries(vals).filter(([,v])=>v>=max*.8).map(([k])=>k); return top.length>1?'MIXED':top[0]==='llm'?'CONFIRMED_LLM':top[0]==='retrieval'?'CONFIRMED_RETRIEVAL':'CONFIRMED_REANCHOR';}
const summary={run:'ADAPTIVE_INSTRUMENTED_LOCAL',records:rows.length,warmupMs:Number(process.env.FINAL_FIX_OLLAMA_WARMUP_MS||null),stages:Object.fromEntries(keys.map(k=>[k,stats(k)])),dominantComponentCounts:rows.reduce((a,r)=>(a[dominant(r)]=(a[dominant(r)]||0)+1,a),{}),outliers:byTotal};
fs.writeFileSync(path.join(root,'results','final-fix-adaptive-timing-summary.json'),JSON.stringify(summary,null,2));
const headers=Object.keys(byTotal[0]); fs.writeFileSync(path.join(root,'results','final-fix-adaptive-timing-outliers.csv'),headers.join(',')+'\n'+byTotal.map(r=>headers.map(k=>r[k]).join(',')).join('\n')+'\n');
console.log(JSON.stringify(summary,null,2));
