const assert=require("assert");
const evidence=require("../services/evidence-orchestration.service");
const masking=require("../services/differential-masking.service");
const verify=require("../services/semantic-reanchoring.service");

const rows=[
  {date:"2025-01-03",total_revenue:19},
  {date:"2025-01-01",total_revenue:10},
  {date:"2025-01-02",revenue:14},
];
const series=evidence.dailyRevenueSeries(rows);
assert.deepStrictEqual(series,[{date:"2025-01-01",revenue:10},{date:"2025-01-02",revenue:14},{date:"2025-01-03",revenue:19}]);
const bundle=evidence.toEvidenceBundle("analytics","2025-01",{store_id:1},rows);
bundle.metrics.revenue=series;
const protectedEvidence=masking.protect({evidenceBundle:bundle,queryProfile:{intent:"trend"},routePlan:{route:"HYBRID"}});
assert.deepStrictEqual(protectedEvidence.claimContract.claimableMetrics,["revenue"]);
assert.deepStrictEqual(protectedEvidence.claimContract.requiredMetrics,["revenue"]);
assert.deepStrictEqual(protectedEvidence.safeEvidence.metrics.revenue,series);

const routePlan={route:"HYBRID",queryProfile:{intent:"trend",metrics:["revenue"]}};
const valid={answer:"Doanh thu tăng từ 2025-01-01 đến 2025-01-03.",claims:[{type:"trend",metric:"revenue",value:"increase"}]};
assert.strictEqual(verify.verifyDraft({draftResponse:valid,evidenceBundle:bundle,routePlan}).status,"PASS");
assert.strictEqual(verify.verifyDraft({draftResponse:{...valid,answer:"Doanh thu giảm từ 2025-01-01 đến 2025-01-03."},evidenceBundle:bundle,routePlan}).fallbackReason,"TREND_ANSWER_DIRECTION_MISMATCH");
assert.strictEqual(verify.verifyDraft({draftResponse:{...valid,claims:[{type:"trend",metric:"revenue",value:"decrease"}]},evidenceBundle:bundle,routePlan}).fallbackReason,"TREND_CLAIM_MISMATCH");
assert.strictEqual(verify.verifyDraft({draftResponse:{...valid,claims:[]},evidenceBundle:bundle,routePlan}).fallbackReason,"TREND_CLAIM_COVERAGE");
assert.strictEqual(verify.verifyDraft({draftResponse:{...valid,answer:"Doanh thu tăng.",claims:valid.claims},evidenceBundle:bundle,routePlan}).fallbackReason,"TREND_PERIOD_COVERAGE");
assert.strictEqual(verify.verifyDraft({draftResponse:valid,evidenceBundle:{metrics:{revenue:[{date:"2025-01-01",revenue:10}]}},routePlan}).fallbackReason,"TREND_EVIDENCE_MISSING");
assert.strictEqual(verify.verifyDraft({draftResponse:{...valid,claims:[...valid.claims,{type:"numeric",metric:"total_revenue",value:19}]},evidenceBundle:bundle,routePlan}).fallbackReason,"TREND_CLAIM_COVERAGE");
console.log("trend contract fixtures passed");

(async()=>{
  const ai=require("../services/ai.service"), generation=require("../services/grounded-generation.service");
  const oldCollect=evidence.collectEvidence, oldGenerate=generation.generateDraft;
  let generated=0;
  evidence.collectEvidence=async()=>({status:"ok",data:[],evidence:{metrics:{total_revenue:42},records:[]}});
  generation.generateDraft=async()=>{generated+=1;throw new Error("insufficient trend series reached Module 5");};
  try {
    const result=await ai.runPipeline({question:"Xu hướng doanh thu theo ngày tuần này.",user:{role:"admin",access:{role:"admin",allowCrossStore:true}},storeId:1,token:"synthetic-token"});
    assert.strictEqual(result.queryProfile.intent,"trend");
    assert.strictEqual(result.verifiedResponse.status,"NOT_APPLICABLE");
    assert.strictEqual(result.fallbackReason,"TREND_SERIES_INSUFFICIENT");
    assert.strictEqual(generated,0);
    console.log("insufficient trend evidence stops before Module 5");
  } finally {evidence.collectEvidence=oldCollect;generation.generateDraft=oldGenerate;}
})().catch(error=>{console.error(error);process.exit(1);});
