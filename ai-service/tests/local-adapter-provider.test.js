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
    const hybrid=await generation.generateDraft({queryProfile:{question:"x",intent:"summary"},routePlan:{route:"HYBRID"},safeEvidence:{metrics:{revenue:1}},claimContract:expectedClaimContract});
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
      routePlan:{route:"HYBRID",queryProfile:{user:{email:"synthetic-user@example.invalid"},storeId:999,hardConstraints:{secretMarker:"never-send"}},scores:{private:"route-score"}},safeEvidence:{...comparisonSafeEvidence,source:"analytics",filters:{store_id:999},records:[{email:"synthetic-row@example.invalid",total_revenue:500}]},claimContract:comparisonContract,
    });
    assert.deepStrictEqual(captured.body.claimContract,comparisonContract);
    assert.deepStrictEqual(captured.body.safeEvidence,comparisonSafeEvidence);
    assert.deepStrictEqual(captured.body.routePlan,{route:"HYBRID"});
    assert.deepStrictEqual(captured.body.queryProfile,{question:"comparison",intent:"comparison",metrics:["revenue"],periods:["2011-10","2011-11"]});
    assert.ok(!JSON.stringify(captured.body).includes("synthetic-user@example.invalid"));
    assert.ok(!JSON.stringify(captured.body).includes("synthetic-row@example.invalid"));
    assert.ok(!JSON.stringify(captured.body).includes("never-send"));
    assert.ok(!Object.hasOwn(captured.body,"conversationHistory"));
    assert.strictEqual(reanchoring.verifyDraft({draftResponse:comparisonDraft.response,evidenceBundle:comparisonEvidence,routePlan:{route:"HYBRID",queryProfile:{intent:"comparison",metrics:["revenue"]}}}).status,"PASS");
    const commentaryWindow={period:"2025-02-01/2025-02-28",comparisonPeriod:"2025-01-01/2025-01-31"};
    const commentarySafe={status:"available",metrics:{revenue_direction:"increase",orders_direction:"decrease"}};
    const commentaryContract={taskType:"commentary",claimableMetrics:["revenue_direction","orders_direction"],requiredMetrics:["revenue_direction","orders_direction"],observationDirections:["increase","decrease","stable"],observationWindows:{revenue_direction:commentaryWindow,orders_direction:commentaryWindow}};
    axios.post=async(url,body)=>{captured={url,body};return {data:{answer:"Nhận xét: doanh thu tăng; số đơn giảm.",claims:[
      {type:"observation",metric:"revenue_direction",value:"increase",...commentaryWindow},
      {type:"observation",metric:"orders_direction",value:"decrease",...commentaryWindow},
    ]}};};
    const commentaryDraft=await generation.generateDraft({queryProfile:{question:"Viết nhận xét ngắn chỉ từ các fact so sánh được cấp.",intent:"commentary",metrics:["revenue_direction","orders_direction"],user:{email:"user@example.invalid"},access:{role:"admin"},storeId:1,conversationHistory:[{content:"history"}]},routePlan:{route:"HYBRID",scores:{secret:"no"}},safeEvidence:commentarySafe,claimContract:commentaryContract});
    assert.deepStrictEqual(captured.body.queryProfile,{question:"Viết nhận xét ngắn chỉ từ các fact so sánh được cấp.",intent:"commentary",metrics:["revenue_direction","orders_direction"]});
    assert.deepStrictEqual(captured.body.safeEvidence,{status:"available",metrics:{revenue_direction:"increase",orders_direction:"decrease"}});
    assert.deepStrictEqual(captured.body.claimContract,commentaryContract);
    assert.ok(!JSON.stringify(captured.body).includes("user@example.invalid"));
    assert.ok(!JSON.stringify(captured.body).includes("history"));
    assert.ok(!JSON.stringify(captured.body).includes("storeId"));
    const commentaryModule6=reanchoring.verifyDraft({draftResponse:commentaryDraft.response,evidenceBundle:{metrics:{commentaryObservations:{revenue_direction:{currentValue:120,comparisonValue:100,...commentaryWindow},orders_direction:{currentValue:8,comparisonValue:10,...commentaryWindow}}}},routePlan:{route:"HYBRID",queryProfile:{intent:"commentary"}}});
    assert.strictEqual(commentaryModule6.status,"PASS");
    const productWindow={period:"2025-03-01/2025-03-31",comparisonPeriod:"2025-01-29/2025-02-28"};
    const productSafe={status:"available",metrics:{product_units_direction:"increase"}};
    const productContract={taskType:"commentary",claimableMetrics:["product_units_direction"],requiredMetrics:["product_units_direction"],observationDirections:["increase","decrease","stable"],observationWindows:{product_units_direction:productWindow}};
    axios.post=async(url,body)=>{captured={url,body};return {data:{answer:"Nhan xet: san luong san pham tang.",claims:[{type:"observation",metric:"product_units_direction",value:"increase",...productWindow}]}};};
    const productDraft=await generation.generateDraft({queryProfile:{question:"synthetic product commentary",intent:"commentary",metrics:["product_units_direction"],user:{email:"hidden@example.invalid"},conversationHistory:[{content:"private history"}]},routePlan:{route:"HYBRID"},safeEvidence:productSafe,claimContract:productContract});
    assert.deepStrictEqual(captured.body.safeEvidence,productSafe);
    assert.deepStrictEqual(captured.body.claimContract,productContract);
    assert.ok(!JSON.stringify(captured.body).includes("hidden@example.invalid"));
    assert.ok(!JSON.stringify(captured.body).includes("private history"));
    assert.strictEqual(reanchoring.verifyDraft({draftResponse:productDraft.response,evidenceBundle:{metrics:{commentaryObservations:{product_units_direction:{currentValue:34,comparisonValue:21,...productWindow}}}},routePlan:{route:"HYBRID",queryProfile:{intent:"commentary"}}}).status,"PASS");
    const trendSeries=[{date:"2025-01-02",revenue:12},{date:"2025-01-01",revenue:10}];
    const trendSafe={status:"available",period:{from:"2025-01-01",to:"2025-01-02"},metrics:{revenue:trendSeries,total_revenue:22},records:[{date:"2025-01-01",revenue:10,email:"trend-row@example.invalid"}]};
    const trendContract={claimableMetrics:["revenue"],requiredMetrics:["revenue"],trendDirections:["increase","decrease","stable"]};
    axios.post=async(url,body)=>{captured={url,body};return {data:{answer:"Doanh thu tăng từ 2025-01-01 đến 2025-01-02.",claims:[{type:"trend",metric:"revenue",value:"increase"}]}};};
    const trendDraft=await generation.generateDraft({queryProfile:{question:"Xu hướng doanh thu",intent:"trend",metrics:["revenue"],user:{email:"question-context@example.invalid"},periods:[]},routePlan:{route:"HYBRID",queryProfile:{user:{email:"route@example.invalid"}}},safeEvidence:trendSafe,claimContract:trendContract,conversationHistory:[{content:"history sentinel"}]});
    assert.deepStrictEqual(captured.body.safeEvidence.metrics,{revenue:[{date:"2025-01-01",revenue:10},{date:"2025-01-02",revenue:12}]});
    assert.deepStrictEqual(captured.body.claimContract,trendContract);
    assert.ok(!JSON.stringify(captured.body).includes("example.invalid"));
    assert.ok(!JSON.stringify(captured.body).includes("history sentinel"));
    assert.strictEqual(reanchoring.verifyDraft({draftResponse:trendDraft.response,evidenceBundle:{metrics:{revenue:trendSeries}},routePlan:{route:"HYBRID",queryProfile:{intent:"trend"}}}).status,"PASS");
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

    let incompatiblePathCalls=0;
    axios.post=async()=>{incompatiblePathCalls+=1;throw new Error("unexpected provider request");};
    const interpreted=await generation.chooseIntent({question:"unclassified question",menu:[{id:"revenue",question:"revenue",hint:"lookup"}]});
    const comment=await generation.generateComment({question:"comment",facts:["revenue increased" ]});
    assert.strictEqual(interpreted,null,"the structured adapter is not an intent-classification endpoint");
    assert.strictEqual(comment.status,"skipped","the structured adapter is not a free-text comment endpoint");
    let commentaryCloudCalls=0;
    axios.post=async()=>{commentaryCloudCalls+=1;throw new Error("commentary must not call a non-local provider");};
    process.env.LLM_PROVIDER="gemini";
    const blockedCommentary=await generation.generateDraft({queryProfile:{question:"synthetic",intent:"commentary"},routePlan:{route:"HYBRID"},safeEvidence:{status:"available",metrics:{revenue_direction:"increase"}},claimContract:{taskType:"commentary",claimableMetrics:["revenue_direction"]}});
    assert.strictEqual(blockedCommentary.status,"error");
    assert.strictEqual(blockedCommentary.reason,"COMMENTARY_REQUIRES_LOCAL_ADAPTER");
    assert.strictEqual(commentaryCloudCalls,0,"commentary must not call Gemini/cloud when local adapter is not selected");
    assert.strictEqual(incompatiblePathCalls,0,"incompatible helper paths must not call any provider or cloud endpoint");
    console.log("local adapter provider tests passed");
  } finally {axios.post=oldPost;if(oldProvider===undefined) delete process.env.LLM_PROVIDER; else process.env.LLM_PROVIDER=oldProvider;if(oldModel===undefined) delete process.env.LOCAL_ADAPTER_MODEL; else process.env.LOCAL_ADAPTER_MODEL=oldModel;}
})().catch(e=>{console.error(e);process.exit(1);});
