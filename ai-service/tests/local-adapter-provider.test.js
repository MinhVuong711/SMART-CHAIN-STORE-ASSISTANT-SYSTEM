const assert=require("assert");
const axios=require("axios");
const generation=require("../services/grounded-generation.service");
const reanchoring=require("../services/semantic-reanchoring.service");
(async()=>{
  const oldProvider=process.env.LLM_PROVIDER, oldModel=process.env.LOCAL_ADAPTER_MODEL, oldPost=axios.post;
  let captured=null;
  try {
    process.env.LLM_PROVIDER="LOCAL_QWEN_ADAPTER";
    delete process.env.LOCAL_ADAPTER_MODEL;
    axios.post=async(url,body)=>{captured={url,body};return {data:{answer:"ok",claims:[]}};};
    const rule=await generation.generateDraft({queryProfile:{question:"x"},routePlan:{route:"RULE"},safeEvidence:{metrics:{}},claimContract:{claimableMetrics:[]}});
    assert.strictEqual(rule.status,"bypass"); assert.strictEqual(captured,null);
    const expectedClaimContract={claimableMetrics:["revenue"],requiredMetrics:["revenue"]};
    const hybrid=await generation.generateDraft({queryProfile:{question:"x"},routePlan:{route:"HYBRID"},safeEvidence:{metrics:{revenue:1}},claimContract:expectedClaimContract});
    assert.strictEqual(hybrid.status,"ok"); assert.strictEqual(captured.url,"http://127.0.0.1:8011/generate"); assert.deepStrictEqual(captured.body.safeEvidence.metrics,{revenue:1});
    assert.deepStrictEqual(captured.body.claimContract,expectedClaimContract);
    assert.strictEqual(hybrid.metadata.provider,"local_qwen_adapter");
    assert.strictEqual(hybrid.metadata.model,null);
    const comparisonEvidence={periods:["2011-10","2011-11"],metrics:{comparison:{"2011-10":{total_revenue:100},"2011-11":{total_revenue:120}},total_revenue_2011_10:100,total_revenue_2011_11:120}};
    const comparisonSafeEvidence={metrics:{comparison:comparisonEvidence.metrics.comparison,total_revenue_2011_10:100,total_revenue_2011_11:120}};
    const comparisonContract={claimableMetrics:["comparison","total_revenue_2011_10","total_revenue_2011_11"]};
    axios.post=async(url,body)=>{
      captured={url,body};
      return {data:{answer:"Revenue increased.",claims:[
        {type:"numeric",metric:"total_revenue_2011_10",value:100},
        {type:"numeric",metric:"total_revenue_2011_11",value:120},
      ]}};
    };
    const comparisonDraft=await generation.generateDraft({
      queryProfile:{question:"comparison",intent:"comparison",metrics:["revenue"],periods:["2011-10","2011-11"]},
      routePlan:{route:"HYBRID"},safeEvidence:comparisonSafeEvidence,claimContract:comparisonContract,
    });
    assert.deepStrictEqual(captured.body.claimContract,comparisonContract);
    assert.deepStrictEqual(captured.body.safeEvidence,comparisonSafeEvidence);
    assert.strictEqual(reanchoring.verifyDraft({draftResponse:comparisonDraft.response,evidenceBundle:comparisonEvidence,routePlan:{route:"HYBRID",queryProfile:{intent:"comparison",metrics:["revenue"]}}}).status,"PASS");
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
  } finally {axios.post=oldPost;if(oldProvider===undefined) delete process.env.LLM_PROVIDER; else process.env.LLM_PROVIDER=oldProvider;if(oldModel===undefined) delete process.env.LOCAL_ADAPTER_MODEL; else process.env.LOCAL_ADAPTER_MODEL=oldModel;}
})().catch(e=>{console.error(e);process.exit(1);});
