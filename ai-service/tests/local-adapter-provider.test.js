const assert=require("assert");
const axios=require("axios");
const generation=require("../services/grounded-generation.service");
(async()=>{
  const oldProvider=process.env.LLM_PROVIDER, oldPost=axios.post;
  let captured=null;
  try {
    process.env.LLM_PROVIDER="LOCAL_QWEN_ADAPTER";
    axios.post=async(url,body)=>{captured={url,body};return {data:{answer:"ok",claims:[]}};};
    const rule=await generation.generateDraft({queryProfile:{question:"x"},routePlan:{route:"RULE"},safeEvidence:{metrics:{}},claimContract:{claimableMetrics:[]}});
    assert.strictEqual(rule.status,"bypass"); assert.strictEqual(captured,null);
    const hybrid=await generation.generateDraft({queryProfile:{question:"x"},routePlan:{route:"HYBRID"},safeEvidence:{metrics:{revenue:1}},claimContract:{claimableMetrics:["revenue"]}});
    assert.strictEqual(hybrid.status,"ok"); assert.strictEqual(captured.url,"http://127.0.0.1:8011/generate"); assert.deepStrictEqual(captured.body.safeEvidence.metrics,{revenue:1});
    assert.strictEqual(hybrid.metadata.provider,"local_qwen_adapter");
    axios.post=async()=>({data:{answer:"số liệu không được hỗ trợ",claims:[{type:"numeric",metric:"secret_metric",value:99}]}});
    const rejected=await generation.generateDraft({queryProfile:{question:"x",intent:"revenue"},routePlan:{route:"HYBRID"},safeEvidence:{metrics:{revenue:1}},claimContract:{claimableMetrics:["revenue"]}});
    assert.strictEqual(rejected.metadata.provider,"deterministic_grounded_fallback");
    assert.ok(!rejected.response.claims.some((claim)=>claim.metric === "secret_metric"));
    axios.post=async()=>{const e=new Error("timeout");e.code="ECONNABORTED";throw e;};
    const failed=await generation.generateDraft({queryProfile:{question:"x"},routePlan:{route:"LLM_ASSISTED"},safeEvidence:{},claimContract:{claimableMetrics:[]}});
    assert.strictEqual(failed.status,"ok");
    assert.strictEqual(failed.metadata.provider,"deterministic_grounded_fallback");
    assert.ok(failed.response.answer);
    const noEvidence=await generation.generateDraft({queryProfile:{question:"x",intent:"revenue"},routePlan:{route:"HYBRID"},safeEvidence:{metrics:{}},claimContract:{claimableMetrics:[]}});
    assert.strictEqual(noEvidence.response.claims.length,0);
    assert.ok(!/\d/.test(noEvidence.response.answer));
    console.log("local adapter provider tests passed");
  } finally {axios.post=oldPost;if(oldProvider===undefined) delete process.env.LLM_PROVIDER; else process.env.LLM_PROVIDER=oldProvider;}
})().catch(e=>{console.error(e);process.exit(1);});
