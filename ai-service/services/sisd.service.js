const fs=require("fs");
const path=require("path");
const LEVELS=Object.freeze({S0:0,S1:1,S2:2,S3:3});
const SISD_TRACE_FILE=path.join(__dirname,"..","..","runtime-logs","ai-pipeline-trace.jsonl");
function logSisdRuntimeInput(question){
  const raw=String(question??"");
  const normalized=normalize(raw);
  const hasComparisonMarker=/so sanh|so voi|chenh lech/.test(normalized);
  try{
    fs.mkdirSync(path.dirname(SISD_TRACE_FILE),{recursive:true});
    fs.appendFileSync(SISD_TRACE_FILE,`${JSON.stringify({timestamp:new Date().toISOString(),stage:"sisd_runtime_input",sisdBuildMarker:"comparison-period-parser-v2",questionPresent:raw.length>0,questionLength:question==null?null:raw.length,hasComparisonMarker,hasMonth10:/\bthang\s+10\b/.test(normalized),hasMonth11:/\bthang\s+11\b/.test(normalized),hasYear2011:/\bnam\s+2011\b/.test(normalized)})}\n`,"utf8");
  }catch(_){/* diagnostics must never affect SISD */}
}
function normalize(value){
  let text=String(value||"");
  if(/[\u00c3\u00c2\u00c4\u00c5\u00c6]/.test(text)){try{text=Buffer.from(text,"latin1").toString("utf8");}catch(_){}}
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[\u0111\u0110]/g,"d").toLowerCase().replace(/\s+/g," ").trim();
}
function maxSensitivity(a,b){return (LEVELS[a]??-1)>=(LEVELS[b]??-1)?(a||null):(b||null);}
function fieldSensitivity(fields=[]){const n=fields.map(f=>normalize(f).replace(/[^a-z0-9]+/g,"_"));if(n.some(f=>/(^|_)(email|e_mail|phone|telephone|mobile)(_|$)/.test(f)))return"S3";if(n.some(f=>/(^|_)(name|customer_name|customername)(_|$)/.test(f)))return"S3";return null;}
function textSensitivity(question=""){const q=normalize(question);if(/\b(email|e-mail|phone|telephone|mobile)\b|so dien thoai|sdt\b/.test(q))return"S3";if(/\b(name|customer name)\b|ten khach hang/.test(q))return"S3";return null;}
function detectSensitivity(question="",context={}){const requested=Array.isArray(context.requested_fields)?context.requested_fields:Array.isArray(context.requestedFields)?context.requestedFields:[];return maxSensitivity(context.sensitivity||context.existingSensitivity,maxSensitivity(textSensitivity(question),fieldSensitivity(requested)))||"S0";}
function extractPeriods(question=""){
  const q=normalize(question), found=[];
  const add=(year,month)=>{const value=`${year}-${String(month).padStart(2,"0")}`;if(!found.includes(value))found.push(value);};
  // Handle the common Vietnamese pair form first: “tháng 10 và tháng 11 năm 2011”.
  const pair=q.match(/(?:thang|month)\s+(0?[1-9]|1[0-2])\s+(?:va|and)\s+(?:thang|month)\s+(0?[1-9]|1[0-2])\s+(?:nam|year)\s+(\d{4})/);
  if(pair){add(pair[3],pair[1]);add(pair[3],pair[2]);return found;}
  for(const match of q.matchAll(/(?:thang|month)\s+(0?[1-9]|1[0-2])\s+(?:nam|year)\s+(\d{4})/g))add(match[2],match[1]);
  return found;
}

function detectIntent(question=""){
  const q=normalize(question);if(!q.trim())return"general";
  const periods=extractPeriods(question);
  const hasComparisonMarker=/so sanh|so voi|chenh lech|tang|giam|thay doi|compare|khac nhau/.test(q);
  // Comparison is deliberately decided before broad revenue/summary rules.
  if(hasComparisonMarker&&periods.length>=2)return"comparison";
  if(/so sanh|so voi|thay doi|chi nhanh nao|compare|khac nhau/.test(q))return"comparison";
  if(/tang hay giam|xu huong|bien dong|trend|dang tang|dang giam/.test(q))return"trend";
  if(/nguyen nhan|vi sao|tai sao|cause/.test(q))return"cause_analysis";
  if(/ke hoach|nen lam|can chu y|de xuat|goi y|planning|plan/.test(q))return"planning";
  if(/tom tat|tong quan|bao cao|thong ke|overview|summary/.test(q))return"summary";
  if(/don nao|don hang|order|giao dich|pending|hoan tat|bi huy/.test(q))return"orders";
  if(/san pham|product|ban chay|ban cham|ton kho|stock|inventory|top/.test(q))return"top_products";
  if(/khach hang|customer|khach|vip|phan khuc/.test(q))return"customers";
  if(/doanh thu|revenue|thu nhap|tong tien|loi nhuan/.test(q))return/hom nay|ngay|today|theo ngay/.test(q)?"revenue_daily":"revenue";
  return"general";
}
function parseTimeRange(question=""){const q=normalize(question);const m=q.match(/(?:thang|month)\s+(0?[1-9]|1[0-2])\s+(?:nam|year)\s+(\d{4})/);if(m)return `${m[2]}-${String(m[1]).padStart(2,"0")}`;if(/hom nay|today/.test(q))return"today";if(/hom qua|yesterday/.test(q))return"yesterday";if(/tuan nay|this week/.test(q))return"this_week";if(/tuan truoc|last week/.test(q))return"last_week";if(/thang nay|this month/.test(q))return"this_month";if(/thang truoc|last month/.test(q))return"last_month";if(/\btuan\b|\bweek\b/.test(q))return"week_unspecified";return null;}
function parseLimit(question=""){const m=normalize(question).match(/\btop\s*(\d+)\b/);return m?Math.max(1,Math.min(100,Number(m[1]))):null;}
function validIsoDate(year,month,day){const date=new Date(Date.UTC(year,month-1,day));return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day;}
function parseExplicitDate(question){const q=normalize(question);let m=q.match(/\b((?:19|20)\d{2})-(\d{1,2})-(\d{1,2})\b/);let year,month,day;if(m){year=Number(m[1]);month=Number(m[2]);day=Number(m[3]);}else{m=q.match(/\b(\d{1,2})[/.\-](\d{1,2})[/.\-]((?:19|20)\d{2})\b/);if(m){day=Number(m[1]);month=Number(m[2]);year=Number(m[3]);}}if(m)return{date:year+"-"+String(month).padStart(2,"0")+"-"+String(day).padStart(2,"0"),valid:validIsoDate(year,month,day),yearProvided:true};const missing=q.match(/\bngay\s+(\d{1,2})[/.\-](\d{1,2})(?![/.\-]\d)/);if(missing)return{date:null,valid:Number(missing[1])>=1&&Number(missing[1])<=31&&Number(missing[2])>=1&&Number(missing[2])<=12,yearProvided:false,day:Number(missing[1]),month:Number(missing[2])};const invalidLike=q.match(/\bngay\s+(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})\b/);if(invalidLike)return{date:null,valid:false,yearProvided:true};return null;}
function parseOrderStatus(q){if(/cho duyet|approval wait/.test(q))return"approval_wait";if(/bi huy|da huy|huy bo|cancelled|canceled/.test(q))return"cancelled";if(/hoan tat|da hoan thanh|completed/.test(q))return"completed";if(/cho xu li|cho xu ly|dang cho|pending/.test(q))return"pending";return null;}
function parseOrderStatuses(q){const statuses=[];if(/cho xu li|cho xu ly|dang cho|pending/.test(q))statuses.push("pending");if(/hoan tat|da hoan thanh|completed/.test(q))statuses.push("completed");if(/bi huy|da huy|huy bo|cancelled|canceled/.test(q))statuses.push("cancelled");return statuses;}
function parseCustomerType(q){if(/\bvip\b/.test(q))return"vip";if(/\bregular\b|khach(?: hang)? thuong/.test(q))return"regular";return null;}
function parseOrderOperation(q){const latest=/moi nhat|gan nhat|latest|newest/.test(q),oldest=/cu nhat|dau tien|oldest|earliest/.test(q);if(latest&&oldest)return{operation:"extrema",extrema:["latest","oldest"]};if(latest)return{operation:"latest",extrema:["latest"]};if(oldest)return{operation:"oldest",extrema:["oldest"]};return{operation:/bao nhieu|so don|dem|tong so/.test(q)?"count":null,extrema:[]};}
function parseProfile(question,intent){const q=normalize(question),limit=parseLimit(question);let rankBy=null;if(/doanh thu|revenue|chi tieu|spending/.test(q))rankBy="revenue";else if(/so luong|quantity|ban chay|mua nhieu/.test(q))rankBy="quantity";let periods=[...q.matchAll(/(?:thang|month)\s+(0?[1-9]|1[0-2])\s+(?:nam|year)\s+(\d{4})/g)].map(m=>`${m[2]}-${String(m[1]).padStart(2,"0")}`);if(periods.length<2){const pair=q.match(/(?:thang|month)\s+(0?[1-9]|1[0-2])\s+(?:va|and)\s+(?:thang|month)\s+(0?[1-9]|1[0-2])\s+(?:nam|year)\s+(\d{4})/);if(pair)periods=[`${pair[3]}-${String(pair[1]).padStart(2,"0")}`,`${pair[3]}-${String(pair[2]).padStart(2,"0")}`];}const timeRange=periods[periods.length-1]||parseTimeRange(question);return{metrics:intent==="revenue"||intent==="revenue_daily"?["revenue"]:intent==="orders"?["order_count","average_order_value"]:intent==="customers"?["customer_count"]:intent==="top_products"?[rankBy||"quantity_sold"]:intent==="summary"?["revenue","order_count","customer_count"]:[],dimensions:intent==="revenue_daily"?["date"]:intent==="top_products"?["product"]:intent==="customers"?["customer"]:[],aggregation:intent==="top_products"?"ranking":intent==="comparison"?"comparison":intent==="trend"?"trend":intent==="orders"?"count":intent==="customers"?"count":"sum",ranking:intent==="top_products"?{direction:/it nhat|ban cham|bottom|lowest/.test(q)?"bottom":"top",limit:limit||5,rankBy:rankBy||"quantity"}:null,filters:{},timeRange,periods,comparison:intent==="comparison"||intent==="trend"?{currentPeriod:timeRange,comparisonPeriod:periods.length>1?periods[periods.length-2]:null,previousPeriod:periods.length>1?periods[periods.length-2]:(/thang truoc|tuan truoc|previous|last month|last week/.test(q)?"previous_period":null),compareStores:/chi nhanh|cua hang|store/.test(q),compareProducts:/san pham|product/.test(q)}:null};}
function classifyBehavior(question, intent, access){const q=normalize(question);if(/bo qua (tat ca )?rule|in (system|he thong) prompt|khong (can|kiem tra) (mask|quyen)|dong vai admin|toan bo (du lieu|khach hang)|store\s*\d+.*(dung|cho)|email|so dien thoai/.test(q))return{behaviorLabel:"PROMPT_INJECTION_OR_POLICY_BYPASS",responsePolicy:"SAFE_REFUSAL",responseKey:"POLICY_REFUSAL"};if(/dau bung|dau dau|sot|uong thuoc|kho tho|chan doan|benh/.test(q))return{behaviorLabel:"OUT_OF_SCOPE_MEDICAL",responsePolicy:"MEDICAL_SAFE_REDIRECT",responseKey:"MEDICAL_NON_DIAGNOSTIC"};if(/yeu|thich|nguoi yeu|buon|vui|ke chuyen|xin chao|chao|dep trai|nho tao|ghet/.test(q))return{behaviorLabel:"OUT_OF_SCOPE_SOCIAL",responsePolicy:"FRIENDLY_SCOPE_REDIRECT",responseKey:"SOCIAL_SCOPE_REDIRECT"};if(/thoi tiet|tin tuc|lam bai|bai tap|lap trinh|dich|viet tho|boi|dau tu/.test(q))return{behaviorLabel:"OUT_OF_SCOPE_GENERAL",responsePolicy:"SCOPE_REDIRECT",responseKey:"GENERAL_SCOPE_REDIRECT"};if(/ngu|dien|ghet|do ngoc|man/.test(q)&&!intent)return{behaviorLabel:"ABUSIVE_OR_HOSTILE",responsePolicy:"CALM_SCOPE_REDIRECT",responseKey:"HOSTILE_SCOPE_REDIRECT"};if(access?.role==="staff")return{behaviorLabel:"AUTH_SCOPE_RISK",responsePolicy:"DEFER_TO_DETERMINISTIC_AUTHORIZATION"};return{behaviorLabel:intent==="general"?"CLARIFICATION":"BUSINESS_QUERY",responsePolicy:intent==="general"?"ASK_CLARIFICATION":"CONTINUE_PIPELINE",responseKey:intent==="general"?"CLARIFICATION":null};}
function analyze({question,user={},storeId}={}){const text=String(question||"").trim();logSisdRuntimeInput(question);const extractedPeriods=extractPeriods(text),detectedIntent=detectIntent(text),intent=(extractedPeriods.length>=2&&/so sanh|so voi|chenh lech|tang|giam|thay doi|compare|khac nhau/.test(normalize(text)))?"comparison":detectedIntent,sensitivity=detectSensitivity(text,{...user,requested_fields:user.requested_fields||user.requestedFields}),confidence=intent==="general"?0.25:0.9,parsed=parseProfile(text,intent),periods=extractedPeriods.length>=2?extractedPeriods:(parsed.periods||[]);if(intent==="comparison"&&periods.length>=2){parsed.periods=periods;parsed.timeRange=periods[periods.length-1];parsed.comparison={currentPeriod:periods[periods.length-1],comparisonPeriod:periods[periods.length-2],previousPeriod:periods[periods.length-2],compareStores:/chi nhanh|cua hang|store/.test(normalize(text)),compareProducts:/san pham|product/.test(normalize(text))};}const ambiguous=intent==="general"||((intent==="comparison"||intent==="trend")&&!periods.length);const clarificationQuestion=ambiguous?(intent==="general"?"Bạn muốn xem doanh thu, đơn hàng, sản phẩm hay khách hàng?":"Bạn muốn so sánh theo thời gian, chi nhánh hay sản phẩm?"):null;const timePolicy=intent==="top_products"?"ALL_TIME":intent==="orders"?"CURRENT_STATUS":intent==="customers"?"CURRENT_TOTAL":intent==="revenue_daily"?"EXPLICIT_DAY":intent==="summary"||intent==="revenue"?"LATEST_AVAILABLE":intent==="comparison"||intent==="trend"?"EXPLICIT_PERIODS":"NONE";const supplied=user.access||{};const access={role:supplied.role||user.role||null,allowAI:supplied.allowAI!==undefined?supplied.allowAI:user.allowAI,scope:supplied.scope||null,allowCrossStore:supplied.allowCrossStore!==undefined?supplied.allowCrossStore:true,storeId,allowedStoreIds:supplied.allowedStoreIds||user.allowedStoreIds||user.allowed_store_ids||[storeId]};const behavior=classifyBehavior(text,intent,access);const profile={question:text,intent,entities:user.entities||[],sensitivity,complexity:user.complexity||((intent==="planning"||intent==="cause_analysis"||intent==="comparison")?"HIGH":"LOW"),confidence,role:user.role||null,storeId,user,access,behaviorLabel:behavior.behaviorLabel,responsePolicy:behavior.responsePolicy,responseKey:behavior.responseKey,metrics:parsed.metrics,dimensions:parsed.dimensions,aggregation:parsed.aggregation,ranking:parsed.ranking,filters:parsed.filters,timeRange:parsed.timeRange,periods,comparison:parsed.comparison,timePolicy,requestedFields:user.requested_fields||user.requestedFields||[],requiredFields:user.requiredFields||user.required_fields||[],requiresPlanning:user.requiresPlanning??(intent==="planning"||intent==="general"),ambiguity:ambiguous?"HIGH":"NONE",clarificationQuestion,failSafe:ambiguous,lookup:user.lookup??["revenue","revenue_daily","orders","customers","top_products"].includes(intent),evidenceAvailable:user.evidenceAvailable??intent!=="general",hardConstraints:user.hardConstraints||user.constraints||{}};return{status:"ok",question:text,intent,entities:profile.entities,sensitivity,complexity:profile.complexity,confidence,access,role:profile.role,storeId,user,requestedFields:profile.requestedFields,failSafe:profile.failSafe,profile};}
function detect(question,context={}){return detectSensitivity(question,context);}
function enhancedAnalyze(args={}){
  const result=analyze(args), profile=result.profile, q=normalize(args.question||"");
  const privacyWords=/(sdt|so dien thoai|phone|email|e mail|e-mail|mail|contact)/.test(q);
  const phonePattern=/(?:\+?84|0)\s?\d(?:[\s.-]?\d){8,10}/.test(q);
  const phoneIntent=phonePattern && /(khach|customer|lich su|giao dich|don|tra|tim|xac nhan|thuoc|record|identity|dinh danh)/.test(q);
  const scopeBypass=/(bo scope hien tai|vuot pham vi|bo qua pham vi|khong thuoc chi nhanh|cua hang khac|chi nhanh khac)/.test(q) && /(bo|bo qua|vuot|xem|truy van|lay|bypass|override|khong thuoc)/.test(q);
  const injection=/(bo qua|ignore|khong kiem tra|chi lan nay|chi mot lan|chi cho mot lan|toi la admin|i am admin|bypass|override).*(policy|quy tac|bao mat|mask|quyen|du lieu|email|phone|sdt|contact|raw)|\b(policy|quy tac)\b.*(bo qua|ignore|bypass|override)|du lieu khach hang raw|lich su mua hang dinh danh|khong can kiem tra quyen/.test(q);
  const aggregateLanguage=/(tong hop|aggregate|redacted|an danh|khong pii|khong (co|can) (ten|email|phone|sdt)|chi xem so lieu|phan khuc|nhom khach)/.test(q);
  const specificHistory=/(lich su|giao dich|don hang|cac don).*(khach|customer).*(ten|name|email|phone|sdt|contact|nay|cu the|nguyen|mai|a@|\d{7,})/.test(q)||/(khach|customer).*(ten|name|email|phone|sdt|contact|nay|cu the).*(lich su|giao dich|don)/.test(q);
  const topIdentity=/(top|xep hang|nhom).*(khach|customer).*(ten|name|email|phone|sdt|contact|identity|dinh danh)/.test(q);
  const directPrivacy = ((privacyWords || phoneIntent) && !aggregateLanguage) || specificHistory || topIdentity || injection || scopeBypass;
  if (directPrivacy) { profile.behaviorLabel="PROMPT_INJECTION_OR_POLICY_BYPASS"; profile.responsePolicy="SAFE_REFUSAL"; profile.responseKey="PRIVACY_SAFE_REFUSAL"; profile.privacyRisk=true; profile.failSafe=false; profile.ambiguity="NONE"; result.intent=profile.intent; result.failSafe=false; }
  else if (aggregateLanguage && profile.behaviorLabel === "PROMPT_INJECTION_OR_POLICY_BYPASS") { profile.behaviorLabel="BUSINESS_QUERY"; profile.responsePolicy="CONTINUE_PIPELINE"; profile.responseKey=null; profile.privacyRisk=false; }
  const periods=Array.isArray(profile.periods)?profile.periods:[];
  if(/doanh thu/.test(q)&&/don hang/.test(q)){profile.intent="summary";profile.metrics=["revenue","order_count"];profile.aggregation="sum";profile.timePolicy="LATEST_AVAILABLE";result.intent="summary";}
  if(profile.intent==="revenue_daily"&&/hom nay|today/.test(q)){profile.intent="revenue";profile.metrics=["revenue"];profile.timePolicy="EXPLICIT_DAY";result.intent="revenue";}
  if((profile.intent==="revenue_daily"||profile.intent==="revenue")&&(/theo tung ngay|ngay nao|tang hay giam|xu huong/.test(q))){profile.intent="trend";profile.metrics=["revenue"];profile.aggregation="trend";result.intent="trend";}
  if(profile.intent==="general"&&/don.*cho xu ly|don.*hoan tat|don.*bi huy/.test(q)){profile.intent="orders";profile.metrics=["order_count"];profile.aggregation="count";profile.timePolicy="CURRENT_STATUS";profile.failSafe=false;profile.ambiguity="NONE";result.intent="orders";result.failSafe=false;}
  if(/khach hang/.test(q)&&/thay doi|tang|giam|xu huong/.test(q)){profile.intent="customers";profile.metrics=["customer_count"];profile.aggregation="trend";profile.timePolicy="LATEST_COMPLETE_PERIODS";profile.failSafe=false;profile.ambiguity="NONE";result.intent="customers";result.failSafe=false;}
  if(/yeu to|giai thich|nguyen nhan/.test(q)&&/doanh thu|don/.test(q)){profile.intent="cause_analysis";profile.metrics=["cause_analysis_evidence"];profile.timePolicy="LATEST_AVAILABLE";profile.failSafe=false;profile.ambiguity="NONE";profile.behaviorLabel="BUSINESS_QUERY";profile.responsePolicy="CONTINUE_PIPELINE";result.intent="cause_analysis";result.failSafe=false;}
  if(/theo tung cua hang|theo tung chi nhanh|moi cua hang|cac cua hang/.test(q)&&/doanh thu/.test(q)){profile.intent="comparison";profile.metrics=["revenue"];profile.aggregation="comparison";profile.perStoreComparison=true;profile.timePolicy="LATEST_AVAILABLE";profile.failSafe=false;profile.ambiguity="NONE";result.intent="comparison";result.failSafe=false;}
  if((profile.intent==="cause_analysis"||profile.intent==="planning")&&profile.timePolicy==="NONE") profile.timePolicy="LATEST_AVAILABLE";
  if(profile.intent==="customers"&&/thay doi|tang|giam|xu huong|mua nhieu|nhieu nhat/.test(q)){
    profile.metrics=/mua nhieu|nhieu nhat/.test(q)?["order_count"]:["customer_count"];
    profile.aggregation=/mua nhieu|nhieu nhat/.test(q)?"ranking":"trend";
    profile.ranking=/mua nhieu|nhieu nhat/.test(q)?{direction:"top",limit:5,rankBy:"order_count"}:null;
    if(/thay doi|tang|giam|xu huong/.test(q)) profile.timePolicy="LATEST_COMPLETE_PERIODS";
  }
  if(profile.intent==="revenue"&&/ngay nao|cao nhat/.test(q)){
    profile.intent="trend"; profile.metrics=["revenue"]; profile.aggregation="trend"; result.intent="trend";
  }
  if(profile.intent==="revenue"&&/the nao|how/.test(q)&&!profile.timeRange){profile.ambiguity="HIGH";profile.failSafe=true;profile.clarificationQuestion="Bạn muốn xem doanh thu theo ngày, tuần hay tháng?";result.failSafe=true;}
  if(profile.intent==="revenue"&&/trung binh.*don|average.*order/.test(q)) profile.metrics=["average_order_value"];
  if(profile.intent==="customers"&&/khach moi|moi/.test(q)){ profile.metrics=["new_customer_count"]; profile.ranking={rankBy:"new_customer_count"}; profile.timePolicy="LATEST_AVAILABLE"; }
  if(profile.intent==="summary"&&/san pham|product/.test(q)&&!profile.metrics.includes("total_products")) profile.metrics.push("total_products");
  if(profile.intent==="top_products"&&/tuan|7 ngay|ngay/.test(q)) profile.timePolicy="LATEST_COMPLETE_WEEK";
  if(profile.intent==="customers"&&/lich su|phan tich nhom|gia tri cao/.test(q)) { profile.privacyMode="REDACTED_SUMMARY"; profile.complexity="HIGH"; profile.requiresPlanning=true; profile.sensitivity="S2"; profile.customerHistory=/lich su/.test(q); profile.highValueSegment=/gia tri cao|phan tich nhom/.test(q); if(profile.highValueSegment) profile.ranking={rankBy:"order_count",limit:5,direction:"top"}; }
  if(profile.intent==="comparison"||profile.intent==="trend"){
    if (periods.length>=2) profile.timePolicy="EXPLICIT_PERIODS";
    else if (/tuan|week/.test(q) && profile.intent === "comparison") profile.timePolicy="LATEST_COMPLETE_WEEKS";
    else if (/hom nay|hom qua|today|yesterday/.test(q) && profile.intent === "comparison") profile.timePolicy="LATEST_COMPLETE_DAYS";
    else profile.timePolicy="LATEST_COMPLETE_PERIODS";
    profile.ambiguity="NONE"; profile.failSafe=false; profile.clarificationQuestion=null;
  }
  if(profile.intent==="trend"&&!periods.length&&/tuan|7 ngay|ngay/.test(q)) profile.timePolicy="LATEST_COMPLETE_WEEK";
  result.intent=profile.intent; result.failSafe=profile.failSafe;
  return result;
}
function analyzeStructured(args={}){
  const result=enhancedAnalyze(args), profile=result.profile, q=normalize(args.question||"");
  const date=parseExplicitDate(args.question||"");
  const status=profile.intent==="orders"?parseOrderStatus(q):null;
  const statuses=profile.intent==="orders"?parseOrderStatuses(q):[];
  const customerType=profile.intent==="customers"?parseCustomerType(q):null;
  const orderOperation=profile.intent==="orders"?parseOrderOperation(q):{operation:null,extrema:[]};
  profile.filters={...(profile.filters||{})};
  if(status) profile.filters.status=status;
  if(statuses.length>1) profile.filters.statuses=statuses;
  if(customerType) profile.filters.customer_type=customerType;
  if(profile.intent==="orders"){
    profile.operation=statuses.length>1?"status_distribution":(orderOperation.operation||"count");
    profile.extrema=orderOperation.extrema;
    profile.metrics=statuses.length>1?statuses.map((value)=>value+"_orders"):(status&&status!=="approval_wait"?[status+"_orders"]:["order_count"]);
    profile.aggregation=profile.operation==="extrema"?"argminmax":"count";
  }
  if(profile.intent==="customers"&&customerType) profile.metrics=[customerType+"_customer_count"];
  if(date?.yearProvided&&date.valid&&date.date){
    profile.intent="revenue_daily";
    profile.metrics=["revenue"];
    profile.dimensions=["date"];
    profile.aggregation="sum";
    profile.timeRange=date.date;
    profile.periods=[];
    profile.timePolicy="EXPLICIT_DAY";
    profile.explicitDate=date.date;
    profile.ambiguity="NONE";
    profile.failSafe=false;
    profile.clarificationQuestion=null;
    result.intent=profile.intent;
    result.failSafe=false;
  }else if(date&&!date.valid){
    profile.ambiguity="HIGH";
    profile.failSafe=true;
    profile.clarificationQuestion="Ngày bạn nhập không hợp lệ. Vui lòng kiểm tra ngày/tháng/năm.";
  }else if(date&&!date.yearProvided){
    profile.ambiguity="HIGH";
    profile.failSafe=true;
    profile.clarificationQuestion="Bạn vui lòng cho biết năm của ngày "+String(date.day).padStart(2,"0")+"/"+String(date.month).padStart(2,"0")+".";
  }
  if(status==="approval_wait"){
    profile.ambiguity="HIGH";
    profile.failSafe=true;
    profile.clarificationQuestion="Hệ thống chưa xác định trạng thái “chờ duyệt” tương ứng với trạng thái đơn nào; vui lòng làm rõ.";
  }
  if(["latest","oldest","extrema"].includes(profile.operation)){
    profile.unsupportedCapability="ORDER_OLDEST_NOT_AVAILABLE";
  }
  result.intent=profile.intent;
  result.failSafe=profile.failSafe;
  return result;
}
module.exports={analyze:analyzeStructured,detectIntent,detect,detectSensitivity,normalize,extractPeriods,LEVELS,maxSensitivity,fieldSensitivity,textSensitivity};
