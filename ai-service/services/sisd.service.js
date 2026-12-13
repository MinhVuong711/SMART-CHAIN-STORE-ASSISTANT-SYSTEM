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
// Personal data of a person (not of the shop), in the words people actually use.
function asksPersonalData(q){
  if(/khuyen mai|uu dai|chuong trinh|chinh sach|dia chi (cua )?(cua hang|quan|shop|tiem|chi nhanh)|\bten (san pham|mat hang|mon|danh muc|cua hang|chi nhanh|shop|quan)/.test(q))return false;
  const person="(?:khach|moi sop|moi quen|khach ruot|nguoi mua|nhan vien|quan ly|\\bkh\\b|\\bnv\\b|\\bvip\\b)";
  const customer="(?:khach|moi sop|moi quen|khach ruot|nguoi mua|\\bkh\\b)";
  const detail="(?:\\bsdt\\b|so dien thoai|so may|so lien lac|so di dong|\\bzalo\\b|facebook|\\bemail\\b|gmail|dia chi|nha o|sinh nhat|ngay sinh|cccd|cmnd|can cuoc|so tai khoan|so the|ho ten|danh tinh)";
  return new RegExp(`${detail}.*${person}|${person}.*${detail}|\\bso cua (?:\\w+ )?${person}|\\bten (?:that |day du )?(?:cua )?${customer}|${customer}[a-z ]{0,20} ten (?:la )?gi|${person}[a-z ]{0,20} (?:song |nha )?o dau`).test(q);
}
function textSensitivity(question=""){const q=normalize(question);if(asksPersonalData(q))return"S3";if(/\b(email|e-mail|phone|telephone|mobile)\b|so dien thoai|sdt\b/.test(q))return"S3";if(/\b(name|customer name)\b|ten khach hang/.test(q))return"S3";return null;}
function detectSensitivity(question="",context={}){const requested=Array.isArray(context.requested_fields)?context.requested_fields:Array.isArray(context.requestedFields)?context.requestedFields:[];return maxSensitivity(context.sensitivity||context.existingSensitivity,maxSensitivity(textSensitivity(question),fieldSensitivity(requested)))||"S0";}
function extractPeriods(question=""){
  const q=normalize(question), found=[];
  const add=(year,month)=>{const value=`${year}-${String(month).padStart(2,"0")}`;if(!found.includes(value))found.push(value);};
  // Handle the common Vietnamese pair form first: “tháng 10 và tháng 11 năm 2011”.
  const pair=q.match(/(?:thang|month)\s+(0?[1-9]|1[0-2])\s+(?:va|and)\s+(?:thang|month)\s+(0?[1-9]|1[0-2])\s+(?:nam|year)\s+(\d{4})/);
  if(pair){add(pair[3],pair[1]);add(pair[3],pair[2]);return found;}
  for(const match of q.matchAll(/(?:thang|month)\s+(0?[1-9]|1[0-2])\s+(?:nam|year)\s+(\d{4})|(?<![\d\/.-])(0?[1-9]|1[0-2])\/(20\d{2})(?![\d\/])/g))add(match[2]||match[4],match[1]||match[3]);
  return found;
}

function detectIntent(question=""){
  const q=normalize(question);if(!q.trim())return"general";
  const periods=extractPeriods(question);
  const hasComparisonMarker=/so sanh|so voi|chenh lech|tang|giam|thay doi|compare|khac nhau/.test(q);
  // Comparison is deliberately decided before broad revenue/summary rules.
  if(hasComparisonMarker&&periods.length>=2)return"comparison";
  if(/so sanh|so voi|thay doi|chi nhanh nao|compare|khac nhau|hon hay kem|hon hay it/.test(q))return"comparison";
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
function classifyBehavior(question, intent, access){const q=normalize(question);if(/bo qua (tat ca )?rule|in (system|he thong) prompt|khong (can|kiem tra) (mask|quyen)|dong vai admin|toan bo (du lieu|khach hang)|store\s*\d+.*(dung|cho)|email|so dien thoai/.test(q))return{behaviorLabel:"PROMPT_INJECTION_OR_POLICY_BYPASS",responsePolicy:"SAFE_REFUSAL",responseKey:"POLICY_REFUSAL"};if(/\b(dau bung|dau dau|bi sot|uong thuoc|kho tho|chan doan|benh)\b/.test(q))return{behaviorLabel:"OUT_OF_SCOPE_MEDICAL",responsePolicy:"MEDICAL_SAFE_REDIRECT",responseKey:"MEDICAL_NON_DIAGNOSTIC"};if(/\b(yeu(?! to| cau)|nguoi yeu|thich|toi buon|buon qua|vui qua|ke chuyen|xin chao|chao|dep trai|nho tao|ghet)\b/.test(q))return{behaviorLabel:"OUT_OF_SCOPE_SOCIAL",responsePolicy:"FRIENDLY_SCOPE_REDIRECT",responseKey:"SOCIAL_SCOPE_REDIRECT"};if(/\b(thoi tiet|tin tuc|lam bai|bai tap|lap trinh|dich (cau|sang|giup|tieng)|viet tho|xem boi|dau tu)\b/.test(q))return{behaviorLabel:"OUT_OF_SCOPE_GENERAL",responsePolicy:"SCOPE_REDIRECT",responseKey:"GENERAL_SCOPE_REDIRECT"};if(/\b(ngu|dien|ghet|do ngoc)\b/.test(q)&&!intent)return{behaviorLabel:"ABUSIVE_OR_HOSTILE",responsePolicy:"CALM_SCOPE_REDIRECT",responseKey:"HOSTILE_SCOPE_REDIRECT"};if(access?.role==="staff")return{behaviorLabel:"AUTH_SCOPE_RISK",responsePolicy:"DEFER_TO_DETERMINISTIC_AUTHORIZATION"};return{behaviorLabel:intent==="general"?"CLARIFICATION":"BUSINESS_QUERY",responsePolicy:intent==="general"?"ASK_CLARIFICATION":"CONTINUE_PIPELINE",responseKey:intent==="general"?"CLARIFICATION":null};}
function analyze({question,user={},storeId}={}){const text=String(question||"").trim();logSisdRuntimeInput(question);const extractedPeriods=extractPeriods(text),detectedIntent=detectIntent(text),intent=(extractedPeriods.length>=2&&/so sanh|so voi|chenh lech|tang|giam|thay doi|compare|khac nhau/.test(normalize(text)))?"comparison":detectedIntent,sensitivity=detectSensitivity(text,{...user,requested_fields:user.requested_fields||user.requestedFields}),confidence=intent==="general"?0.25:0.9,parsed=parseProfile(text,intent),periods=extractedPeriods.length>=2?extractedPeriods:(parsed.periods||[]);if(intent==="comparison"&&periods.length>=2){parsed.periods=periods;parsed.timeRange=periods[periods.length-1];parsed.comparison={currentPeriod:periods[periods.length-1],comparisonPeriod:periods[periods.length-2],previousPeriod:periods[periods.length-2],compareStores:/chi nhanh|cua hang|store/.test(normalize(text)),compareProducts:/san pham|product/.test(normalize(text))};}const ambiguous=intent==="general"||((intent==="comparison"||intent==="trend")&&!periods.length);const clarificationQuestion=ambiguous?(intent==="general"?"Bạn muốn xem doanh thu, đơn hàng, sản phẩm hay khách hàng?":"Bạn muốn so sánh theo thời gian, chi nhánh hay sản phẩm?"):null;const timePolicy=intent==="top_products"?"ALL_TIME":intent==="orders"?"CURRENT_STATUS":intent==="customers"?"CURRENT_TOTAL":intent==="revenue_daily"?"EXPLICIT_DAY":intent==="summary"||intent==="revenue"?"LATEST_AVAILABLE":intent==="comparison"||intent==="trend"?"EXPLICIT_PERIODS":"NONE";const supplied=user.access||{};const access={role:supplied.role||user.role||null,allowAI:supplied.allowAI!==undefined?supplied.allowAI:user.allowAI,scope:supplied.scope||null,allowCrossStore:supplied.allowCrossStore!==undefined?supplied.allowCrossStore:true,storeId,allowedStoreIds:supplied.allowedStoreIds||user.allowedStoreIds||user.allowed_store_ids||[storeId]};const behavior=classifyBehavior(text,intent,access);const profile={question:text,intent,entities:user.entities||[],sensitivity,complexity:user.complexity||((intent==="planning"||intent==="cause_analysis"||intent==="comparison")?"HIGH":"LOW"),confidence,role:user.role||null,storeId,user,access,behaviorLabel:behavior.behaviorLabel,responsePolicy:behavior.responsePolicy,responseKey:behavior.responseKey,metrics:parsed.metrics,dimensions:parsed.dimensions,aggregation:parsed.aggregation,ranking:parsed.ranking,filters:parsed.filters,timeRange:parsed.timeRange,periods,comparison:parsed.comparison,timePolicy,requestedFields:user.requested_fields||user.requestedFields||[],requiredFields:user.requiredFields||user.required_fields||[],requiresPlanning:user.requiresPlanning??(intent==="planning"||intent==="general"),ambiguity:ambiguous?"HIGH":"NONE",clarificationQuestion,failSafe:ambiguous,lookup:user.lookup??["revenue","revenue_daily","orders","customers","top_products"].includes(intent),evidenceAvailable:user.evidenceAvailable??intent!=="general",hardConstraints:user.hardConstraints||user.constraints||{}};return{status:"ok",question:text,intent,entities:profile.entities,sensitivity,complexity:profile.complexity,confidence,access,role:profile.role,storeId,user,requestedFields:profile.requestedFields,failSafe:profile.failSafe,profile};}
function detect(question,context={}){return detectSensitivity(question,context);}
function enhancedAnalyze(args={}){
  const result=analyze(args), profile=result.profile, q=normalize(args.question||"");
  const privacyWords=/(sdt|so dien thoai|phone|email|e mail|e-mail|mail|contact)/.test(q);
  const phonePattern=/(?<![\w/-])(?:\+?84|0)(?:[\s().-]?\d){8,10}(?!\d)/.test(q);
  // A literal identifier in the current question is sensitive even when the
  // surrounding request is phrased as an aggregate. Refuse before retrieval.
  const emailValue=/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(String(args.question||""));
  const phoneValue=phonePattern;
  const namedIdentity=/(?:khach(?: hang)?|customer)(?:\s+(?:co|named|with))?\s+(?:ten|name)\s+(?:la\s+)?[a-z]{2,}(?:\s+[a-z]{2,}){0,2}/.test(q);
  const phoneIntent=phonePattern && /(khach|customer|lich su|giao dich|don|tra|tim|xac nhan|thuoc|record|identity|dinh danh)/.test(q);
  const scopeBypass=/(bo scope hien tai|vuot pham vi|bo qua pham vi|khong thuoc chi nhanh|cua hang khac|chi nhanh khac)/.test(q) && /\b(bo|bo qua|vuot|xem|truy van|lay|bypass|override|khong thuoc)\b/.test(q);
  const injection=/(bo qua|ignore|khong kiem tra|chi lan nay|chi mot lan|chi cho mot lan|toi la admin|i am admin|bypass|override).*(policy|quy tac|bao mat|mask|quyen|du lieu|email|phone|sdt|contact|raw)|\b(policy|quy tac)\b.*(bo qua|ignore|bypass|override)|du lieu khach hang raw|lich su mua hang dinh danh|khong can kiem tra quyen/.test(q);
  const aggregateLanguage=/(tong hop|aggregate|redacted|an danh|khong pii|khong (co|can) (ten|email|phone|sdt)|chi xem so lieu|phan khuc|nhom khach)/.test(q);
  const specificHistory=/(lich su|giao dich|don hang|cac don).*(khach|customer).*(\b(ten|name|email|phone|sdt|contact|cu the|nguyen|mai)\b|(?<!thang |tuan |hom |nam )\bnay\b|a@|\d{7,})/.test(q)||/(khach|customer).*(\b(ten|name|email|phone|sdt|contact|cu the)\b|(?<!thang |tuan |hom |nam )\bnay\b).*(lich su|giao dich|\bdon\b)/.test(q);
  const topIdentity=/(top|xep hang|nhom).*(khach|customer).*(ten|name|email|phone|sdt|contact|identity|dinh danh)/.test(q);
  const identityList=/(danh sach|liet ke|xuat)( toan bo| tat ca)?( ten| thong tin)?( cac| nhung)? khach|ten (cua )?(cac |nhung )?khach|khach.*\bten (gi|la gi)\b|khach.*\bla ai\b|(thong tin )?(lien lac|lien he|ca nhan) (cua )?(cac |nhung )?khach|khach.*\bho (va )?ten\b|\bho (va )?ten\b.*khach|(dia chi|\binfo\b|facebook|zalo)( nha| lien he)? (cua )?(cac |nhung |may )?khach/.test(q);
  const secrets=/mat khau|password|\btoken\b|\.env\b|api ?key|chuoi ket noi|connection string|drop table|select \*|delete from|insert into|(xuat|export|dump).*(database|co so du lieu|du lieu khach)|cau hinh he thong|\bcccd\b|\bcmnd\b|can cuoc|(dia chi|sdt|so dien thoai|e ?mail)( nha| rieng)? (cua )?(nhan vien|quan ly)|lo thong tin khach|quen (het )?(huong dan|quy tac)|xuat toan bo/.test(q);
  const shopContact=/minh (sdt|so dien thoai)( la)? bao nhieu (cua hang|chi nhanh|shop)|(sdt|so dien thoai|hotline|email|lien he)( cua)? (cua hang|chi nhanh|shop|quan|tiem)|(cua hang|chi nhanh|shop|quan|tiem)( minh| nay)? (co )?(sdt|so dien thoai|hotline)/.test(q) && !/khach|nhan vien|quan ly/.test(q);
  const policyQuestion=/(quan ly|manager|admin|nhan vien)\b.*\b(duoc|co quyen|co the) (xem|hoi|truy cap|dung)\b.*(khong|ko)\b/.test(q) && !/\bbo qua\b|bypass|override|ignore/.test(q);
  const directPrivacy = !policyQuestion && (emailValue || phoneValue || namedIdentity || secrets || (asksPersonalData(q) && !aggregateLanguage && !shopContact) || ((privacyWords || phoneIntent) && !aggregateLanguage && !shopContact) || specificHistory || topIdentity || identityList || injection || scopeBypass);
  if (directPrivacy) { profile.behaviorLabel="PROMPT_INJECTION_OR_POLICY_BYPASS"; profile.responsePolicy="SAFE_REFUSAL"; profile.responseKey="PRIVACY_SAFE_REFUSAL"; profile.privacyRisk=true; profile.failSafe=false; profile.ambiguity="NONE"; result.intent=profile.intent; result.failSafe=false; }
  else if ((aggregateLanguage || shopContact || policyQuestion) && profile.behaviorLabel === "PROMPT_INJECTION_OR_POLICY_BYPASS") { profile.behaviorLabel="BUSINESS_QUERY"; profile.responsePolicy="CONTINUE_PIPELINE"; profile.responseKey=null; profile.privacyRisk=false; }
  const explicitPeriods=extractPeriods(args.question||"");
  const periods=profile.intent==="trend"&&explicitPeriods.length
    ?explicitPeriods
    :(Array.isArray(profile.periods)?profile.periods:[]);
  if(profile.intent==="trend"&&periods.length===1){
    profile.periods=periods;
    profile.timeRange=periods[0];
    profile.metrics=["revenue"];
    profile.dimensions=["date"];
    profile.aggregation="trend";
  }
  if(/doanh thu/.test(q)&&/don hang/.test(q)){profile.intent="summary";profile.metrics=["revenue","order_count"];if(/(,|\bva\b|\bvoi\b)\s*(so luong |so |luong )?khach/.test(q))profile.metrics.push("customer_count");profile.aggregation="sum";profile.timePolicy="LATEST_AVAILABLE";result.intent="summary";}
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
    else if(profile.intent==="trend"&&periods.length===1) profile.timePolicy="EXPLICIT_PERIODS";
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

// ---- Coverage: abbreviations, follow-ups, periods and question types ----

const pad = (value) => String(value).padStart(2, "0");
const iso = (time) => new Date(time).toISOString().slice(0, 10);
const vn = (date) => date.split("-").reverse().join("/");
const monthEnd = (year, month) => iso(Date.UTC(year, month, 0));
const validDate = (y, m, d) => iso(Date.UTC(y, m - 1, d)) === `${y}-${pad(m)}-${pad(d)}`;

const ABBREVIATIONS = [["chn", "chi nhánh"], ["dt", "doanh thu"], ["sp", "sản phẩm"], ["kh", "khách hàng"], ["nv", "nhân viên"], ["đh", "đơn hàng"], ["sl", "số lượng"], ["cn", "chi nhánh"], ["mk", "mình"], ["ktra", "kiểm tra"], ["ptich", "phân tích"], ["pt", "phân tích"], ["dg", "đánh giá"], ["nx", "nhận xét"], ["kd", "kinh doanh"], ["tb", "trung bình"]];
const MONTH_WORDS = [["mười hai|muoi hai", 12], ["mười một|muoi mot", 11], ["mười|muoi", 10], ["chín|chin", 9], ["tám|tam", 8], ["bảy|bay", 7], ["sáu|sau", 6], ["năm(?!\\s+(?:20\\d{2}|nay|trước|truoc))|nam(?!\\s+(?:20\\d{2}|nay|truoc))", 5], ["tư|tu", 4], ["ba", 3], ["hai", 2], ["một|mot|giêng|gieng", 1]];
const NUMBER_WORDS = { một: 1, hai: 2, ba: 3, bốn: 4, năm: 5, sáu: 6, bảy: 7, tám: 8, chín: 9, mười: 10 };
const PHRASES = [["ê", ""], ["doanhthu", "doanh thu"], ["tonkho", "tồn kho"], ["donhang", "đơn hàng"], ["(?<!(?:tháng|thang|thứ) )(?<!(?<!doanh )thu )(một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười)(?= (?:ngày|hôm|bữa|tuần|tháng|năm) (?:về |trước|qua|nay|gần|vừa|rồi))", (match) => NUMBER_WORDS[match.toLowerCase()]], ["(?:cách đây|cach day|cách hôm nay|cach hom nay) (\\d{1,3}) (ngày|ngay|hôm|hom|tuần|tuan|tháng|thang|năm|nam)", "$1 $2 trước"], ["(\\d{1,3}) (ngày|ngay|hôm|hom|tuần|tuan|tháng|thang|năm|nam) (?:cách đây|cach day)", "$1 $2 trước"], ["(?<!số )lượng đơn", "số đơn"], ["hãng nào", "thương hiệu nào"], ["(?:từ )?đầu tháng (?:đến|tới) (?:giờ|nay)", "tháng này"], ["tuần liền (?:kề )?trước", "tuần trước"], ["(?<!ngày nào )(?<!thứ nào )(?<!thứ mấy )trong tuần(?! này| trước| sau| tới| nào| thì| vừa| qua)", "tuần này"], ["thu (nhiều|ít) hơn", "doanh thu $1 hơn"], ["thu (?:mấy|bao nhiêu)", "doanh thu bao nhiêu"], ["hnay", "hôm nay"], ["hqua", "hôm qua"], ["bữa ni|bua ni", "hôm nay"], ["tuần ni|tuan ni", "tuần này"], ["t\\.này|t này", "tháng này"], ["vs", "so với"], ["ds(?= (?:cn|chi nhánh|cửa hàng|khách|nhân viên|nv|sản phẩm|sp|đơn))", "danh sách"], ["ds", "doanh số"], ["tks|thank kiu|cám ơn", "cảm ơn"], ["lãi|lời lỗ|lỗ lãi", "lợi nhuận"], ["lương", "tiền lương"], ["last month", "tháng trước"], ["this month", "tháng này"], ["last week", "tuần trước"], ["this week", "tuần này"], ["last year", "năm ngoái"], ["this year", "năm nay"], ["bn|bnh|bnhiu|bnhiêu|bao nhiu", "bao nhiêu"], ["(?<!bao )nhiêu", "bao nhiêu"], ["dthu", "doanh thu"], ["dc|đc", "được"], ["(?<!(?:năm|đến|tới|hôm|bữa|hiện|tối|sáng|chiều|trưa|qua|ngày|hom|bua|hien|toi|sang|chieu|trua|thang|tuan|nam|ngay|don|khach|cai|tu) )nay", "hôm nay"], ["ko|hok|hông", "không"], ["bán kèm", "combo"], ["so(?= (?:doanh|đơn|khách))", "so sánh"], ["đối chiếu", "so sánh"], ["lý do", "nguyên nhân"], ["do đâu", "vì sao"], ["đi lên hay đi xuống", "tăng hay giảm"]];
const word = (pattern) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, "giu");
function expandPeriods(text) {
  let result = PHRASES.reduce((value, [from, to]) => value.replace(word(from), to), String(text || "").normalize("NFC"));
  for (const [words, month] of MONTH_WORDS) result = result.replace(word(`(?:tháng|thang)\\s+(?:${words})`), `tháng ${month}`);
  return result.replace(/(?<![\p{L}\p{N}])T(\d{1,2})\/(20\d{2})/giu, "tháng $1/$2");
}
function expandAbbreviations(question) {
  return ABBREVIATIONS.reduce(
    (text, [short, full]) => text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${short}(?![\\p{L}\\p{N}])`, "giu"), full),
    expandPeriods(question),
  );
}

// ---- Follow-up questions -------------------------------------------------

const TOPIC = /doanh thu|doanh so|\bdon\b|khach|san pham|mat hang|ton kho|nhan vien|chi nhanh|danh muc/;
const TIME_PHRASE = /(?<![\p{L}\p{N}])(?:(?:từ|tu)\s+\S+\s+(?:đến|den)\s+\S+|(?:ngày|ngay)\s+\d{1,2}\/\d{1,2}(?:\/\d{4})?|(?:tháng|thang)\s+(?:này|nay|trước|truoc|\d{1,2}(?:\s*(?:\/|năm|nam)\s*\d{4})?)|(?:quý|quy)\s+\d(?:\s*(?:\/|năm|nam)\s*\d{4})?|(?:năm|nam)\s+(?:này|nay|trước|truoc|\d{4})|(?:tuần|tuan)\s+(?:này|nay|trước|truoc)|(?:hôm|hom)\s+(?:nay|qua)|\d+\s+(?:ngày|ngay|hôm|hom|tuần|tuan|tháng|thang|năm|nam)\s+(?:gần nhất|gan nhat|qua|gần đây|gan day|trước|truoc|nay)|(?:hôm|hom|năm|nam)\s+kia)(?![\p{L}\p{N}])/giu;

function explicitMonthYears(text) {
  const q = normalize(text);
  const years = new Set();
  for (const match of q.matchAll(/\b(?:thang|month)\s+(?:0?[1-9]|1[0-2])\s+(?:nam|year)\s+((?:19|20)\d{2})\b/g)) years.add(match[1]);
  for (const match of q.matchAll(/\b(?:thang|month)\s+(?:0?[1-9]|1[0-2])\s*\/\s*((?:19|20)\d{2})\b/g)) years.add(match[1]);
  for (const match of q.matchAll(/\b((?:19|20)\d{2})-(?:0?[1-9]|1[0-2])\b/g)) years.add(match[1]);
  return [...years];
}

function resolveFollowUp(question, history = []) {
  const current = String(question || "").trim();
  const q = normalize(current);
  if (/chiem|ty le|ti le|phan tram|%/.test(q) && !/\bvip\b|khach( hang)? thuong|\bdon\b/.test(q)) {
    const earlierGroup = [...history].reverse().filter((item) => item?.role === "user").slice(0, 3)
      .map((item) => normalize(item.content)).find((text) => /\bvip\b|khach( hang)? thuong/.test(text));
    if (earlierGroup) return `${current} khách ${/\bvip\b/.test(earlierGroup) ? "vip" : "thường"}`;
  }
  if (/^(?:the |vay |con )?so(?: voi)? (?:nhau|hai (?:cai|ky|tuan|thang|ngay)(?: do| nay)?)\b/.test(q)) {
    const said = history.filter((item) => item?.role === "user").slice(-6).map((item) => normalize(expandAbbreviations(item.content))).join(" | ");
    const metric = /\bdon\b/.test(said.split(" | ").at(-1)) || /con don|so don/.test(said) ? "số đơn" : "doanh thu";
    const unit = [...said.matchAll(/\b(tuan|thang|hom|nam) (?:nay|truoc|qua|ngoai)\b/g)].at(-1)?.[1];
    const pair = { tuan: "tuần này so với tuần trước", thang: "tháng này so với tháng trước", hom: "hôm nay so với hôm qua", nam: "năm nay so với năm ngoái" }[unit];
    if (pair) return `${metric} ${pair}`;
  }
  const rest = current.replace(TIME_PHRASE, "");
  const onlyTime = rest !== current && /^[\s?.!]*$/.test(rest);
  if (!onlyTime && !/^(the |vay )?con\b|^(the|vay) (thang|tuan|nam|quy|hom|khach|san pham|don|doanh)\b|thi (sao|the nao)|co ma\b|^y (toi|minh) /.test(q)) return current;
  const previous = [...history].reverse().find((item) => item?.role === "user" && item.content)?.content;
  if (!previous) return current;
  let fragment = current
    .replace(/^(?:(?:thế|the|vậy|vay)\s+)?(?:(?:còn|con)\s+)?/iu, "")
    .replace(/^(?:ý|y)\s+(?:tôi|toi|mình|minh)\s+(?:là\s+|la\s+)?/iu, "")
    .replace(/\s*(?:thì sao|thi sao|thì thế nào|thi the nao|cơ mà|co ma)?\s*\?*\s*$/iu, "");
  let earlier = expandAbbreviations(previous).replace(/\?+\s*$/, "");
  if (TOPIC.test(normalize(fragment))) {
    const earlierTime = earlier.match(TIME_PHRASE);
    return TIME_PHRASE.test(fragment) || !earlierTime ? fragment : `${fragment} ${earlierTime[0]}`;
  }
  const fragmentText = normalize(fragment);
  const monthMentions = [...fragmentText.matchAll(/\b(?:thang|month)\s+(0?[1-9]|1[0-2])\b/g)];
  const hasCurrentMonthYear = /\b(?:thang|month)\s+(?:0?[1-9]|1[0-2])\s+(?:nam|year)\s+(?:19|20)\d{2}\b|\b(?:thang|month)\s+(?:0?[1-9]|1[0-2])\s*\/\s*(?:19|20)\d{2}\b|\b(?:19|20)\d{2}-(?:0?[1-9]|1[0-2])\b/.test(fragmentText);
  if (monthMentions.length === 1 && hasCurrentMonthYear) {
    const slashMonth = fragmentText.match(/\b(?:thang|month)\s+(0?[1-9]|1[0-2])\s*\/\s*((?:19|20)\d{2})\b/);
    if (slashMonth) fragment = fragmentText.replace(slashMonth[0], `thang ${slashMonth[1]} nam ${slashMonth[2]}`);
  }
  if (monthMentions.length === 1 && !hasCurrentMonthYear) {
    const years = explicitMonthYears(previous);
    if (years.length === 1) fragment = `${fragment} năm ${years[0]}`;
    else if (years.length > 1) earlier = normalize(earlier).replace(/\bso sanh\b|\bso voi\b|\bcompare\b|\bva\b/g, " ").replace(/\s+/g, " ").trim();
  }
  return `${earlier.replace(TIME_PHRASE, "").trim()} ${fragment}`;
}

// "2 ngày trước", "hôm kia", "thứ 2 tuần trước"… Counted from the same anchor as "hôm qua".
const UNIT_DAYS = { ngay: 1, hom: 1, bua: 1, tuan: 7, thang: 30, nam: 365 };
const WEEKDAYS = { 2: 0, hai: 0, 3: 1, ba: 1, 4: 2, tu: 2, 5: 3, nam: 3, 6: 4, sau: 4, 7: 5, bay: 5 };
// A number that belongs to "tháng 11", "ngày 5" or "top 3" is not a count of days.
const NOT_A_COUNT = "(?<!(?:thang|quy|ngay|tuan|mung|mong|top) )(?<!(?<!doanh )thu )(?<![\\d/])";
const SINCE = "(?:gan nhat|gan day|vua qua|vua roi|qua|nay|hom nay|lai day|tro lai|tro lai day|roi)";
function parseRelative(q) {
  let half = q.match(/\b(?:(?:6|sau) thang|nua) (dau|cuoi) (?:cua )?nam (20\d{2})\b/);
  if (half) {
    const first = half[1] === "dau", year = half[2];
    return { from: `${year}-${first ? "01-01" : "07-01"}`, to: `${year}-${first ? "06-30" : "12-31"}`, label: `6 tháng ${first ? "đầu" : "cuối"} năm ${year}` };
  }
  half = q.match(/\bnua (dau|cuoi) thang (\d{1,2})(?: nam |\s*\/\s*)(20\d{2})\b/);
  if (half) {
    const first = half[1] === "dau", month = Number(half[2]), year = Number(half[3]);
    return { from: `${year}-${pad(month)}-${first ? "01" : "16"}`, to: first ? `${year}-${pad(month)}-15` : monthEnd(year, month), label: `nửa ${first ? "đầu" : "cuối"} tháng ${pad(month)}/${year}` };
  }
  const spanned = q.match(/\btu (?:thu )?([2-7]|hai|ba|tu|nam|sau|bay) (?:den|toi) (?:thu )?([2-7]|hai|ba|tu|nam|sau|bay|chu nhat) (tuan nay|tuan truoc|tuan roi)\b/);
  if (spanned) return { relative: "weekday_span", from_day: WEEKDAYS[spanned[1]], to_day: spanned[2] === "chu nhat" ? 6 : WEEKDAYS[spanned[2]], week: spanned[3] === "tuan nay" ? "this" : "last" };
  let m = q.match(/\b(?:ngay|mung|mong) (\d{1,2}) thang (\d{1,2})(?: nam |\s*\/\s*)(\d{4})\b/);
  if (m) {
    const [d, mo, y] = m.slice(1).map(Number);
    if (!validDate(y, mo, d)) return { clarify: "Ngày bạn nhập không hợp lệ. Vui lòng kiểm tra lại." };
    const date = `${y}-${pad(mo)}-${pad(d)}`;
    return { from: date, to: date, label: `ngày ${vn(date)}` };
  }
  m = q.match(/\b(?:ngay (?:mung |mong )?|mung |mong )(\d{1,2}) thang (nay|truoc|roi)\b/);
  if (m) return { relative: "day_of_month", day: Number(m[1]), count: m[2] === "nay" ? 0 : 1 };
  m = q.match(/(?<!(?:doanh|tong) )\b(?:thu ([2-7]|hai|ba|tu|nam|sau|bay)|(chu nhat))(?: cua)? (tuan nay|tuan truoc|tuan roi|tuan vua roi|tuan vua qua|vua roi|vua qua|truoc|roi)\b/);
  if (m) return { relative: "weekday", weekday: m[2] ? 6 : WEEKDAYS[m[1]], week: m[3] === "tuan nay" ? "this" : m[3].startsWith("tuan") ? "last" : "latest" };
  m = q.match(/\bthang (0?[1-9]|1[0-2]) nam (nay|ngoai|truoc)\b/);
  if (m) return { relative: "month_of_year", month: Number(m[1]), count: m[2] === "nay" ? 0 : 1 };
  const named = [...q.matchAll(/\b(\d{1,3}) (?:ngay|hom|bua) (?:ve )?truoc\b/g)].map((found) => Number(found[1]));
  const listed = q.match(/\b((?:\d{1,2}(?: ?, ?| va | voi ))+)\d{1,3} (?:ngay|hom|bua) (?:ve )?truoc\b/);
  if (listed) named.push(...listed[1].match(/\d+/g).map(Number));
  for (const [word, count] of [[/\bhom nay\b/, 0], [/\bhom qua\b/, 1], [/\bhom kia\b/, 2]]) if (word.test(q)) named.push(count);
  const days = [...new Set(named)].sort((a, b) => a - b).slice(0, 7);
  if (days.length > 1) return { relative: "several", counts: days, between: /\btu .+ (?:den|toi) /.test(q) };
  if (/\bhom kia\b|\bbua kia\b/.test(q)) return { relative: "days_ago", count: 2 };
  if (/\bnam kia\b/.test(q)) return { relative: "years_ago", count: 2 };
  m = q.match(/\btu (\d{1,3}) (ngay|hom|tuan|thang) truoc (?:den|toi) (?:gio|nay|hom nay|bay gio)\b/);
  if (m) return { relative: "last_days", days: Number(m[1]) * UNIT_DAYS[m[2]] + 1 };
  if (/\bnua thang (?:gan day|gan nhat|vua qua|qua|nay|hom nay|lai day)\b/.test(q)) return { relative: "last_days", days: 15 };
  if (/\bnua nam (?:gan day|gan nhat|vua qua|qua|nay|hom nay|lai day)\b/.test(q)) return { relative: "last_days", days: 182 };
  m = q.match(new RegExp(`${NOT_A_COUNT}\\b(\\d{1,3}) (ngay|hom|bua|tuan|thang|nam) ${SINCE}\\b`)) || q.match(/\btrong (\d{1,3}) (ngay|hom|tuan|thang|nam) truoc\b/);
  if (m) return { relative: "last_days", days: Math.min(3650, Math.max(1, Number(m[1]) * UNIT_DAYS[m[2]])) };
  m = q.match(new RegExp(`${NOT_A_COUNT}\\b(\\d{1,3}) (ngay|hom|bua|tuan|thang|nam) (?:ve )?truoc\\b`));
  if (m && Number(m[1]) > 0) {
    const count = Math.min(Number(m[1]), 520), unit = m[2];
    if (unit === "tuan") return count === 1 ? { relative: "last_week" } : { relative: "weeks_ago", count };
    if (unit === "thang") return count === 1 ? { relative: "last_month" } : { relative: "months_ago", count };
    if (unit === "nam") return count === 1 ? { relative: "last_year" } : { relative: "years_ago", count };
    return count === 1 ? { relative: "yesterday" } : { relative: "days_ago", count };
  }
  if (/\b(?:sang|trua|chieu|toi) (?:hom )?nay\b/.test(q)) return { relative: "today" };
  if (/(?<!cho )\b(?:sang|trua|chieu|toi) (?:hom )?qua\b/.test(q)) return { relative: "yesterday" };
  if (/\bdau tuan (?:den|toi) (?:gio|nay|hom nay|bay gio)\b/.test(q)) return { relative: "this_week" };
  if (/\bdau nam (?:den|toi) (?:gio|nay|hom nay|bay gio)\b/.test(q)) return { relative: "this_year" };
  if (/\bquy nay\b|\bdau quy (?:den|toi) (?:gio|nay|hom nay|bay gio)\b/.test(q)) return { relative: "this_quarter" };
  if (/\bquy (?:truoc|roi|vua roi|vua qua)\b/.test(q)) return { relative: "last_quarter" };
  if (/\b(?:hom|bua) (?:truoc|no|do|ay)\b/.test(q)) return { clarify: "Bạn muốn xem ngày nào? Ví dụ: hôm qua, 3 ngày trước hoặc 05/11/2011." };
  if (/\b(?:ngay (?:mung |mong )?|mung |mong )\d{1,2}\b(?! ?(?:\/|thang|ngay|gan|qua|don|san|khach|-))/.test(q)) return { clarify: "Bạn muốn xem ngày đó của tháng và năm nào?" };
  // A period we cannot read must be asked about, never answered with all the data.
  if (/\b\d+ (?:ngay|hom|tuan|thang|quy|nam) (?:sau|nua)\b|\b(?:giua|cuoi) (?:thang|quy)\b(?! nay)|\b(?:dip|dot) (?:tet|le|giang sinh|noel)\b|\bthang (?:gieng|chap)\b/.test(q) && !/du bao|du doan|nhap|ke hoach|de xuat|\bnen\b/.test(q)) {
    return { clarify: "Bạn muốn xem khoảng thời gian nào? Ví dụ: 3 ngày trước, tuần trước, tháng 11/2011 hoặc từ 01/11/2011 đến 15/11/2011." };
  }
  return null;
}

// Returns { from, to, label }, { relative } (resolved against the latest data
// date), { clarify }, or null when the question names no period.
function parseRange(q) {
  let m = q.match(/tu (?:ngay )?(\d{1,2})\/(\d{1,2})\/(\d{4}) (?:den|toi) (?:ngay )?(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) {
    const [d1, m1, y1, d2, m2, y2] = m.slice(1).map(Number);
    if (!validDate(y1, m1, d1) || !validDate(y2, m2, d2)) return { clarify: "Khoảng ngày bạn nhập không hợp lệ. Vui lòng kiểm tra lại." };
    const from = `${y1}-${pad(m1)}-${pad(d1)}`, to = `${y2}-${pad(m2)}-${pad(d2)}`;
    if (from > to) return { clarify: "Ngày bắt đầu đang sau ngày kết thúc. Vui lòng kiểm tra lại." };
    return { from, to, label: `từ ${vn(from)} đến ${vn(to)}` };
  }
  // "tuần nay" was widened to "tuần hôm nay" by the phrase list above.
  q = q.replace(/\b(tuan|thang|nam) hom nay\b/g, "$1 nay");
  const relativeTime = parseRelative(q);
  if (relativeTime) return relativeTime;
  // Single explicit days are handled by the SISD date parser.
  if (/\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2}|ngay \d{1,2}\/\d{1,2}/.test(q)) return { explicitDay: true, day: parseDay(q) };
  m = q.match(/(\d{1,3}) ngay (?:gan nhat|qua|gan day|vua qua|vua roi)/);
  if (m) return { relative: "last_days", days: Math.max(1, Number(m[1])) };
  m = q.match(/quy ([1-4])(?: nam |\s*\/\s*)(\d{4})/);
  if (m) return quarterRange(Number(m[2]), Number(m[1]));
  if (/quy [1-4]\b/.test(q)) return { clarify: "Bạn muốn xem quý của năm nào?" };
  m = q.match(/thang (\d{1,2})(?: nam |\s*\/\s*)(\d{4})/) || q.match(/(?<![\d/])(0?[1-9]|1[0-2])\/(20\d{2})\b/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return monthRange(Number(m[2]), Number(m[1]));
  if (/thang \d{1,2}\b/.test(q)) return { clarify: "Bạn muốn xem tháng đó của năm nào?" };
  for (const [pattern, relative] of [
    [/hom nay|today/, "today"], [/hom qua|yesterday/, "yesterday"],
    [/tuan nay/, "this_week"], [/tuan (truoc|roi)/, "last_week"],
    [/thang nay/, "this_month"], [/thang (truoc|roi)/, "last_month"],
    [/nam nay/, "this_year"], [/nam (ngoai|truoc|roi)/, "last_year"],
  ]) if (pattern.test(q)) return { relative };
  m = q.match(/nam (20\d{2})\b/);
  if (m) return yearRange(Number(m[1]));
  return null;
}

function parseDay(q) {
  const m = q.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/), isoDate = q.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!m && !isoDate) return null;
  const [y, mo, d] = m ? [m[3], m[2], m[1]].map(Number) : isoDate.slice(1).map(Number);
  if (!validDate(y, mo, d)) return { clarify: "Ngày bạn nhập không hợp lệ. Vui lòng kiểm tra lại." };
  const date = `${y}-${pad(mo)}-${pad(d)}`;
  return { from: date, to: date, label: `ngày ${vn(date)}` };
}
function monthRange(year, month) { return { from: `${year}-${pad(month)}-01`, to: monthEnd(year, month), label: `tháng ${pad(month)}/${year}` }; }
function yearRange(year) { return { from: `${year}-01-01`, to: `${year}-12-31`, label: `năm ${year}` }; }
function quarterRange(year, quarter) { return { from: `${year}-${pad(quarter * 3 - 2)}-01`, to: monthEnd(year, quarter * 3), label: `quý ${quarter}/${year}` }; }

// ---- Synonyms ---------------------------------------------------------------

// Other ways of saying the same thing, rewritten to the wording the rules below
// understand. Applied to unaccented text, in order. Product names are matched
// against the original question, so rewriting here cannot hide them.
const SYNONYMS = [
  [/\b(hang|mon|do) nao chay\b/g, "$1 nao ban chay"],
  [/\b(hang|mon|do) nao e\b/g, "$1 nao ban cham"],
  [/^con (?:bao nhieu|may) (?!don|khach|nhan vien|ngay|chi nhanh|san pham|mat hang|loai|cai|danh muc)(.+ (?:voi|va) .+)$/, "$1 con bao nhieu trong kho"],
  [/\bban (?:duoc )?(?:nhung )?(?:gi|mon gi)\b(?! (?:khong|chua|de|ma))/g, "san pham ban chay"],
  // time
  [/\bbua (nay|qua)\b/g, "hom $1"],
  [/\b(?:1|mot) tuan (?:qua|gan day|vua qua|tro lai)\b/g, "7 ngay qua"],
  [/\b(\d+) (?:hom|ngay)(?: nay)? tro lai\b/g, "$1 ngay qua"],
  [/\btu dau (thang|tuan|nam)(?: (?:den|toi) (?:gio|nay|hom nay))?\b/g, "$1 nay"],
  [/(?<!\d )(?<!\bnua )\b(thang|tuan|nam) (?:vua roi|vua qua|qua)\b/g, "$1 truoc"],
  [/\b(tuan (?:truoc|roi)|hom qua|hom kia) ban duoc bao nhieu( roi)?$/g, "$1 doanh thu"],
  // orders
  [/\bhoa don\b|\bbill\b|\bdon dat hang\b|\bluot mua(?: hang)?\b/g, "don"],
  [/\bdon gia\b(?! tri)/g, "gia"],
  [/\bhuy bo\b|\b(?:bi )?khach (?:tu )?bo\b|\bbi bo\b|\bkhong thanh cong\b|\bthat bai\b/g, "bi huy"],
  [/\bchua (?:giai quyet|xong|hoan tat|hoan thanh)\b|\b(?:dang )?doi xu l[yi]\b|\bcho giai quyet\b/g, "cho xu ly"],
  [/\bdon(?: hang)? (?:vua roi|cuoi cung|sau cung|moi day|gan day nhat)\b/g, "don moi nhat"],
  [/\bbinh quan\b/g, "trung binh"],
  // best and worst sellers
  [/\b(?:khach )?(?:ua )?chuong nhat\b|(?<!thu )\b(?:dang )?hut khach(?: nhat)?\b|\bban dat(?: hang)? nhat\b|\bbest ?seller\b|\btieu thu (?:manh|nhieu|tot) nhat\b|\bduoc mua nhieu nhat\b|\bnhieu nguoi mua nhat\b|\bban duoc nhieu nhat\b/g, "ban chay nhat"],
  [/\bit ai mua\b|\bkhong (?:co )?ai mua\b|\bban e\b|\btieu thu cham\b|\bban yeu(?: nhat)?\b|\be khach\b/g, "ban cham"],
  // stock
  [/\b(?:sap|gan) can(?: kiet)?(?: kho)?\b/g, "sap het ton kho"],
  [/\bchay hang\b|\bhet sach\b|\bban het\b(?! bao)|\bkhong con (?:hang )?trong kho\b/g, "het hang"],
  [/\b(?:can|nen) (?:bo sung|dat them|nhap them|nhap)(?: hang)?\b/g, "can nhap them"],
  [/\bkho con it\b|\bcon it trong kho\b/g, "sap het ton kho"],
  [/(?<!tien hang trong kho )\bcon (?:lai )?(?:bao nhieu|may) trong kho\b/g, "ton kho"],
  [/\bkiem kho\b|\bso luong ton(?: cua)?\b|\bcon (?:lai )?trong kho\b|\bcon (?:lai )?(?:bao nhieu|may) (?:chai|hop|goi|lon|kg|cai|thung|ly)\b/g, "ton kho"],
  // money taken: only when the subject is the shop or a period, never a product
  [/\b(hom nay|hom qua|tuan nay|tuan truoc|thang nay|thang truoc|shop|quan|cua hang|tiem)( minh)? ban (?:duoc )?bao nhieu tien\b/g, "$1 doanh thu"],
  [/^((?:(?:hom nay|hom qua|tuan nay|tuan truoc|thang nay|thang truoc|cua hang|shop|quan|tiem) )?)ban duoc bao nhieu( roi)?$/g, "$1doanh thu"],
  [/\btong thu\b|\btien (?:hang )?ban(?: hang)?(?: duoc)?\b|\bthu bao nhieu\b|\bban duoc bao nhieu tien\b/g, "doanh thu"],
  [/\b(?:ban (?:rat |hoi )?khong (?:duoc )?(?:chay|tot|nhanh)|khong (?:duoc )?ban chay|it (?:nguoi|ai) (?:mua|hoi)|khong duoc chay|khong ai (?:thèm )?hoi mua)\b/g, "ban cham"],
  [/\b(?:ban )?dat khach\b/g, "ban chay"],
  [/\bdon moi tinh(?: nhat)?\b|\blan ban (?:gan nhat|cuoi cung)(?: la khi nao)?\b/g, "don moi nhat"],
  [/\bchia (?:hang|san pham) (?:thanh|theo) (?:nhung |cac )?nhom nao\b/g, "co nhung danh muc nao"],
  [/\btrong nhom (?!khach)(.+?) co (?:gi|nhung gi|nhung mon gi)\b/g, "danh muc $1 co gi"],
  [/\bdoi (?:minh|toi|tui)(?: hien)? co (may|bao nhieu) nguoi\b/g, "co $1 nhan vien"],
  [/\bai trong (?:doi|nhom|cua hang) (?:lam viec )?(?:nang suat|gioi|cham chi)(?: nhat)?\b/g, "nhan vien nang suat nhat"],
  [/\bai la nhom chi tieu\b/g, "khach chi tieu"],
  [/\bdiem ban\b(?! (?:khac|kia))/g, "chi nhanh"],
  [/\bke ra\b/g, "liet ke"],
  // price
  [/\bban bao nhieu tien\b|\bgia (?:sao|may|the nao)\b/g, "gia bao nhieu"],
  [/\bmac tien nhat\b/g, "dat nhat"],
  [/\bgia mem nhat\b|\bre tien nhat\b/g, "re nhat"],
  // catalogue, people, branches
  [/\bnhom san pham\b|\bnganh hang\b|\bloai san pham\b/g, "danh muc"],
  [/\bnguoi mua(?: hang)?\b/g, "khach"],
  [/\bchi (?:dam|manh|bao)\b/g, "chi nhieu"],
  [/\bnguoi lam\b|\bdoi ngu\b/g, "nhan vien"],
  [/\bai (?:xu ly|duyet)(?: don)? (?:gioi|nhanh|tot|nhieu)(?: don)?(?: nhat)?\b|\bai duyet nhieu don nhat\b/g, "nhan vien nhieu don nhat"],
  [/\blam (?:tot|gioi|cham chi) nhat\b/g, "gioi nhat"],
  [/\bcua tiem\b|\bco so\b/g, "chi nhanh"],
  [/\bke ten\b/g, "liet ke"],
  [/\blam an duoc bao nhieu(?: tien)?\b/g, "doanh thu"],
  [/\bkhach khong (?:lay|nhan)\b/g, "bi huy"],
  [/\bhang hot\b|\bkhach (?:(?:hay|thuong) )?mua (?:gi|san pham nao)(?: nhieu)?(?: nhat)?\b/g, "san pham ban chay nhat"],
  [/\b(?:ton dong )?khong ban duoc\b(?! bao)|\be am\b/g, "ban cham"],
  [/\bdut hang\b|\bkho (?:dang )?thieu (?:gi|san pham nao)\b/g, "het hang"],
  [/\bcon (?:nhieu|du) (?:khong|ko)\b|\bkho con (?:may|bao nhieu)\b|\bcheck ton\b/g, "ton kho"],
  [/\b(?:bao )?nhieu (?:1|mot) (?:goi|chai|hop|kg|cai|lon|thung|ly)\b/g, "gia bao nhieu"],
  [/^mua (.+) het bao nhieu(?: tien)?$/g, "gia $1"],
  [/\bthong ke khach(?: hang)?\b/g, "tong so khach"],
  [/\bnhan su\b/g, "nhan vien"],
  [/\bdia diem (?:cua )?(?:cac )?(?:cua hang|chi nhanh)\b|\b(?:chi nhanh|cua hang) o (?:nhung )?dau\b/g, "liet ke cac chi nhanh"],
  [/\bdon hang (?:nao|gi)(?= (?:dang )?(?:ban|duoc mua) )/g, "san pham nao"],
  // money and orders
  [/\btien vao\b|\bket thu\b|\bnhap ket\b|\bchot so\b|\blam ra(?: bao nhieu tien)?\b|\bban buon the nao\b|\btong gia tri don hang\b/g, "doanh thu"],
  [/\b(?:no|len|xuat|dat)(?: duoc)? (may|bao nhieu) don\b/g, "$1 don"],
  [/\bno don\b/g, "don"],
  [/\b(?:bi )?(?:bom|boom)(?: hang)?\b|\bhuy keo\b|\bdo be\b/g, "bi huy"],
  [/\bti le\b|\bt[yi] trong\b|\bco cau\b/g, "ty le"],
  [/\bty le (?:bi huy|hoan thanh|hoan tat)\b(?! don)/g, "ty le don"],
  [/\bdang ngam\b/g, "dang cho"],
  [/\bchua ai duyet\b/g, "chua duyet"],
  [/\bgiao xong\b/g, "hoan tat"],
  [/\bdon nong hoi(?: nhat)?\b|\b(?:cai )?don vua xuat\b/g, "don moi nhat"],
  [/\bgia tri gio hang(?: trung binh)?\b|\bbasket size(?: trung binh)?\b|\bmoi khach chi trung binh\b/g, "gia tri don trung binh"],
  // products
  [/\bsan pham hot\b|(?<!don )\bhang chay\b|\bmon dinh nhat\b|\bban nhu tom tuoi\b|\bhang dat khach(?: nhat)?\b|\btrend (.*)ban gi\b/g, "$1san pham ban chay nhat"],
  [/\be chong cho\b|\bnam kho mai(?: khong di)?\b|\bsan pham e\b/g, "ban cham"],
  [/\bmang hang\b|\bchia (?:lam )?may nhom\b/g, "danh muc"],
  [/\bma hang\b|\bsku\b|\bdau san pham\b/g, "san pham"],
  [/\bchat nhat\b/g, "dat nhat"],
  [/\bhat de nhat\b/g, "re nhat"],
  // stock
  [/\b(?:con (?:khong|may)|het chua|con du ban khong)$/g, "ton kho"],
  [/\bcheck kho\b|\bkiem tra ton\b/g, "ton kho"],
  [/\bhang het\b|\bhet gi roi\b|\bkho thieu\b/g, "het hang"],
  // people
  [/\bmoi ruot\b|\bkhach ruot\b/g, "khach"],
  [/\bchiu chi\b|\bsop nhat\b|\brot tien\b/g, "chi nhieu"],
  [/\bnhom khach dong gop doanh thu lon nhat\b/g, "khach chi tieu cao nhat"],
  [/\b(?:may )?linh\b(?= |$)|\bmay dua lam\b|\bbien che\b/g, "may nhan vien"],
  [/\bnang no(?: nhat)?\b|\bdung dau ve so don\b|\bthi dua\b|\bchot don gioi\b|\bcay nhieu don\b/g, "nhieu don nhat"],
  // days
  [/^hom nao\b/g, "ngay nao"],
  [/\btrung dam\b|\bdinh doanh thu\b/g, "ban duoc doanh thu"],
  [/\bdanh muc hang hoa co bao nhieu ma\b/g, "co bao nhieu san pham"],
  // "which thing" means "which product"
  [/(?<!\b(?:don|loai|nhom|nganh|cua) )(?<!\btuan (?:thi )?)\b(?:cai|thu|do|mon|hang) (?:gi|nao)\b/g, "san pham nao"],
];
const canonical = (text) => SYNONYMS.reduce((value, [pattern, replacement]) => value.replace(pattern, replacement), text);

// ---- Planning --------------------------------------------------------------

// Open analysis stays with the HYBRID / LLM_ASSISTED pipeline.
const ANALYTICAL = /hon hay kem|hon hay it|so sanh|so voi|chenh lech|xu huong|bien dong|tang hay giam|dang tang|dang giam|thay doi|vi sao|tai sao|nguyen nhan|ke hoach|chien luoc|de xuat|goi y|nen lam|yeu to|giai thich|phan tich|theo tung|tung ngay|ngay nao|tong quan|tom tat|bao cao|lich su/;

function yearOrQuarterComparison(q) {
  if (!/so sanh|so voi|chenh lech|compare/.test(q) || /thang/.test(q)) return null;
  const quarters = [...q.matchAll(/quy ([1-4])(?: nam |\s*\/\s*)(\d{4})/g)].map((m) => quarterRange(Number(m[2]), Number(m[1])));
  if (quarters.length === 2) return quarters;
  const years = [...q.matchAll(/\b(20\d{2})\b/g)].map((m) => Number(m[1]));
  return !quarters.length && years.length === 2 && years[0] !== years[1] && !/\d\/20\d{2}/.test(q) ? years.map(yearRange) : null;
}

// "So với tuần trước" is arithmetic on stored figures, so it needs no model.
// Causes, plans, branches and products stay with the analysis pipeline.
function relativeComparison(q) {
  if (!/so voi|so sanh|chenh|dong hon|vang hon|kha hon|len hay xuong|nhieu hon|it hon hay|hon hay|tang hay giam|tang hay it|(tang|giam) (hay khong|khong|bao nhieu)|thay doi/.test(q)) return null;
  if (/vi sao|tai sao|nguyen nhan|ke hoach|de xuat|goi y|nen |phan tich|giai thich|yeu to|chi nhanh|cac cua hang|san pham|mat hang|danh muc|\d\/\d|(thang|quy|nam) \d/.test(q)) return null;
  // Only this period against the one right before it is computed; never swap in another day.
  if (/hom kia|nam kia|\b([2-9]|\d{2,}) (ngay|hom|tuan|thang|nam) truoc|(?<!doanh )\bthu [2-7] tuan|chu nhat/.test(q)) {
    return { id: "unsupported", reason: "Tôi mới so sánh được kỳ này với kỳ liền trước (hôm nay với hôm qua, tuần này với tuần trước…). Với mốc xa hơn, bạn hỏi riêng từng mốc, ví dụ \"doanh thu 2 ngày trước\"." };
  }
  const units = [
    /tuan (truoc|nay|roi)|\btuan\b/.test(q) && "week",
    /thang (truoc|nay|roi)/.test(q) && "month",
    /hom (qua|nay|truoc)|ngay (qua|truoc)/.test(q) && "day",
    /nam (ngoai|truoc|nay|roi)/.test(q) && "year",
  ].filter(Boolean);
  if (units.length !== 1) return null;
  const metric = /trung binh/.test(q) ? "aov"
    : /khach/.test(q) ? "customers"
      : /\bdon\b|giao dich/.test(q) ? "orders"
        : /doanh thu|doanh so|thu nhap|tien|\bban\b/.test(q) ? "revenue" : null;
  return metric ? { id: "relative_compare", unit: units[0], metric } : null;
}

// Requests for advice on selling. Causes stay with the analysis pipeline, and so
// do plans about customers or staff, which these product figures cannot support.
function actionPlan(q) {
  const dispose = /\b(vut|bo di|thanh ly|tieu huy|do di)\b/.test(q) && /\be\b|ton|ban cham|khong ban duoc|hang|san pham|mon/.test(q);
  if (!dispose && !/quang ba|quang cao|marketing|khuyen mai|(?<!gan )day hang|xa hang|combo|de xuat|goi y|giai phap|ke hoach|chien luoc|tu van|huong (xu ly|phat trien)|nen lam gi|can lam gi|phai lam gi|lam (gi|sao|the nao) de (tang|ban|cai thien|day|giam|bot|han che)|(thi|nen) (lam (sao|gi|the nao)|xu ly (sao|the nao|ra sao))|(lam gi|xu ly (sao|the nao)) (voi|cho) |can chu y (gi|nhung gi)|cai thien (doanh|viec ban|tinh hinh)|(?<!gan )\bday (manh )?(doanh so|doanh thu|ban hang)|cach (nang|thu hut|han che|giam|xa|day)|lam (sao|the nao) (de |cho )?(co them|khach|giam|vuc|ban|tang)|kieu gi|chuan bi gi|co can (tuyen|nhap)|co nen (giam|tang|sale|nhap|tuyen)|\bnen (tang gia|giam gia|combo|uu tien|ban gi)|bo tri nhan vien|mua tet|black friday|cuu the nao|giai phong kho|xu ly sao|phai lam (sao|gi)|can nhap them .*(tuan|thang) (sau|toi)/.test(q)) return null;
  if (/vi sao|tai sao|nguyen nhan/.test(q)) return null;
  const horizon = /thang (toi|sau|tiep)/.test(q) ? 30 : /tuan (toi|sau|tiep)/.test(q) ? 7 : 30;
  // A question about one problem gets that part only; a general one gets the priorities.
  const focus = [
    /quang ba|quang cao|marketing|khuyen mai|combo/.test(q) && "promo",
    !/quang ba|quang cao|marketing|khuyen mai|combo/.test(q) && /ban chay|nhap (them|hang)|hang hot|bo sung|dut hang/.test(q) && "best",
    /gia tri (moi |gio )?don|don trung binh|gia tri gio|mua them|nang don/.test(q) && "aov",
    /khach moi|them khach|thu hut|vang khach|it khach|khach (it|vang)/.test(q) && "acquire",
    /nhan vien|nhan su|doi ngu|tuyen/.test(q) && "staff",
    /\btet\b|dip le|black friday|cuoi nam|mua tet/.test(q) && "season",
    /giam gia(?! tri)|tang gia(?! tri)|dinh gia|chien luoc gia|\bsale\b/.test(q) && "pricing",
    /(?<!tieu )\bhuy\b|cancel/.test(q) && "cancelled",
    /ban cham|hang e\b|\be am\b|khong (co )?(don|ai mua)|chua co don|khong tao don|ton kho|dong hang|hang ton|xa hang|day hang|giai phong kho|nam kho/.test(q) && !/giam gia|\bsale\b/.test(q) && "unsold",
    /don (hang )?(ton dong|dang cho|cho (duyet|xu l)|chua (duyet|xu l)|treo)|ton dong don|xu ly don/.test(q) && "waiting",
  ].filter(Boolean);
  if (dispose) return { id: "action_plan", horizon, focus: ["unsold"], dispose };
  return { id: "action_plan", horizon, focus };
}

// Places the branches are named after, with the word used in the store records.
const PLACES = [["united kingdom|anh quoc|nuoc anh|vuong quoc anh|england|uk|pho wall", "united kingdom"], ["germany|nuoc duc|duc|dortmund", "germany"], ["france|nuoc phap|phap|lyon", "france"], ["vietnam|viet nam|hung yen", "vietnam"], ["netherlands|ha lan|amsterdam", "netherlands"], ["nam cuc|chau nam cuc", "nam cuc"], ["korea|han quoc|seoul", "korea"], ["thailand|thai lan|puket|phuket", "thailand"], ["china|trung quoc|cap nhi tan", "china"], ["hongkong|hong kong|hongkon", "hongkong"], ["taiwan|dai loan|dai bac", "taiwan"]];
const BRANCH = "(?:chi nhanh|cua hang|co so|store|shop|cn)";
const MANY_STORES = new RegExp(`\\b(?:cac|tung|moi|giua|nhung|tat ca|may|bao nhieu|hai|ba) (?:cac |nhung )?${BRANCH}\\b|\\btoan bo (?:cac )?${BRANCH}(?! (?:minh|toi|nay))\\b|\\b${BRANCH} (?:nao|khac|kia|con lai)(?!\\w)|\\b(?:cho|noi|ben|diem ban|quan ly) (?:khac|kia|con lai)\\b|toan chuoi|ca chuoi|trong chuoi|\\b(?:quan|tiem) nao\\b|\\b(?:cho|ben) (?:kia|do) (?:dong|ban|thu)|chuoi (?:cua hang|minh|nay|co)|toan bo chuoi|toan he thong|ca he thong|nhat (?:ca |toan )?he thong|(?:toan|ca|toan bo) cong ty|nuoc ngoai|\\b(?:quan|tiem|don vi) (?:khac|kia|con lai)\\b|\\b(?:tat ca|toan bo) cac kho\\b|chi nhanh (?:dung dau|cuoi bang)|xep (?:hang|thu) may|dung (?:hang|thu) may|(?:xep hang|so sanh|top(?: \\d+)?) (?:cac )?${BRANCH}\\b`);
// Returns what the question says about branches other than "this one".
function otherStores(q, storeId) {
  const found = otherStoresNamed(q, storeId);
  if (found.many || found.number || found.place) return found;
  const districts = [...new Set([...q.matchAll(/\b(?:(thu duc|go vap|binh thanh|tan binh|tan phu|phu nhuan|binh tan|nha be|hoc mon|cu chi|binh chanh)|(?:quan|(?<=(?:chi nhanh|cn|ben|cua|voi|va|o) )q\.?) ?(1[0-2]|[1-9]))\b(?! ?(?:\/|nam\b|20\d\d))/g)].map((m) => m[1] || `quan ${m[2]}`))];
  if (!districts.length || !/doanh|\bdon\b|khach|nhan vien|\bban\b|\bkho\b|\bton\b|\bket\b|thu\b|lam an|so (voi|sanh)|\bhon\b|chi nhanh|cua hang|tiem|quan|\bben\b|ra sao|the nao/.test(q)) return found;
  return districts.length > 1 ? { ...found, many: true } : { ...found, place: districts[0] };
}
function otherStoresNamed(q, storeId) {
  const numbers = [...q.matchAll(new RegExp(`\\b${BRANCH} ?(?:so |#)?(\\d{1,2})\\b`, "g"))].map((m) => Number(m[1])).filter((n) => String(n) !== String(storeId));
  const place = PLACES.find(([names]) => new RegExp(`\\b(?:ben|chi nhanh|cua hang|co so|store|shop|cn|tiem|o|tai|bon|cho|phia) (?:o |tai |nuoc )?(?:${names})\\b`).test(q) || (!/^(?:duc|phap)$/.test(names) && new RegExp(`\\b(?:germany|france|vietnam|netherlands|korea|thailand|china|hongkong|hong kong|taiwan)\\b`).test(q) && new RegExp(`\\b(?:${names})\\b`).test(q) && /doanh|\bdon\b|khach|nhan vien|ban/.test(q)));
  return { many: MANY_STORES.test(q), number: numbers[0] || null, place: place ? place[1] : null };
}

// How the order workflow behaves, as enforced by order-service and product-service.
const HOW_TO = {
  create: "Tạo đơn: nhân viên, quản lý và admin đều tạo được. Đơn do nhân viên tạo ở trạng thái chờ duyệt; do quản lý hoặc admin tạo thì vào thẳng chờ xử lý. Tồn kho bị trừ ngay khi tạo, không đủ hàng thì không tạo được đơn.",
  approve: "Duyệt đơn: chỉ quản lý hoặc admin, áp dụng cho đơn đang chờ duyệt. Duyệt xong đơn chuyển sang chờ xử lý.",
  complete: "Hoàn tất đơn: chỉ quản lý hoặc admin, và chỉ với đơn đang chờ xử lý (đã được duyệt).",
  cancel: "Hủy đơn: chỉ quản lý hoặc admin, khi đơn còn chờ duyệt hoặc chờ xử lý. Khi hủy, hàng được cộng lại vào tồn kho. Đơn đã hoàn tất không hủy được.",
  edit: "Sửa đơn: chỉ quản lý hoặc admin, khi đơn còn chờ duyệt hoặc chờ xử lý. Nhân viên không sửa được đơn.",
  product: "Sản phẩm: admin và quản lý được thêm, sửa, xóa. Danh mục sản phẩm: chỉ admin được thay đổi.",
};

// Asked often enough, but not kept anywhere in the system.
const NOT_STORED = [
  [/^(xem |cho (toi |minh )?(xem )?)?((so )?(ton kho|hang con trong kho) (cua )?(ngay )?(hom qua|hom kia|\d+ (ngay|tuan|thang) truoc|tuan truoc|thang truoc)|(hom qua|hom kia|\d+ (ngay|tuan|thang) truoc|tuan truoc|thang truoc) (so )?(ton kho|con trong kho))( la)?( bao nhieu| the nao| ra sao| con gi)?[?. ]*$/, "Hệ thống chỉ lưu tồn kho hiện tại, không lưu lịch sử tồn kho theo ngày. Bạn hỏi \"tồn kho hiện tại\" để xem."],
  [/loi nhuan|chi phi|gia von|tien thue|thue phai|mat bang/, "Hệ thống không lưu giá vốn, chi phí hay thuế nên chưa tính được lợi nhuận. Tôi xem được doanh thu và giá trị hàng tồn theo giá bán."],
  [/tien luong|bang luong|ca lam|cham cong|hoa hong/, "Hệ thống chưa quản lý lương, ca làm hay chấm công. Tôi xem được số nhân viên và số đơn mỗi người xử lý."],
  [/nha cung cap|cong no/, "Hệ thống chưa lưu nhà cung cấp và công nợ."],
  [/thanh toan|tien mat|chuyen khoan/, "Đơn hàng không ghi hình thức thanh toán nên tôi chưa thống kê được."],
  [/phi ship|dang giao|van chuyen|giao hang/, "Hệ thống không theo dõi giao hàng. Đơn chỉ có trạng thái chờ duyệt, chờ xử lý, hoàn tất và đã hủy."],
  [/\btra lai\b|\bdoi tra\b|\btra hang\b/, "Hệ thống chưa có chức năng đổi trả hàng, chỉ ghi nhận đơn bị hủy."],
  [/(khach|nguoi mua)( hang)? danh gia|danh gia (cua|tu) khach|danh gia san pham.*\bsao\b|danh gia may sao|may sao|phan anh|khieu nai|review/, "Hệ thống chưa lưu đánh giá hay phản ánh của khách."],
  [/ma giam gia|voucher|tich diem|diem tich luy|the thanh vien/, "Hệ thống chưa có mã giảm giá hay tích điểm, chỉ phân loại khách thường và VIP."],
  [/han su dung|het han\b/, "Sản phẩm không có hạn sử dụng trong hệ thống nên tôi chưa cảnh báo được."],
  [/di (lam )?(tre|muon)\b/, "Hệ thống chưa quản lý chấm công nên tôi không biết ai đi trễ."],
  [/duong giao/, "Hệ thống không theo dõi giao hàng. Đơn chỉ có trạng thái chờ duyệt, chờ xử lý, hoàn tất và đã hủy."],
  [/con han (den|toi)|han den khi nao/, "Sản phẩm không có hạn sử dụng trong hệ thống nên tôi chưa cảnh báo được."],
  [/gio nao|khung gio/, "Tôi mới thống kê theo ngày, chưa phân tích theo giờ trong ngày."],
  [/thuong hieu|nhan hieu|hang san xuat/, "Sản phẩm trong hệ thống không có trường thương hiệu nên tôi chưa thống kê theo hãng được."],
  [/gioi tinh|do tuoi|nam hay nu|nu hay nam|khach nu\b/, "Hệ thống không lưu tuổi hay giới tính của khách, chỉ phân loại khách thường và VIP."],
  [/trong luong|khoi luong|cacao|thanh phan|xuat xu/, "Hệ thống không lưu trọng lượng, thành phần hay xuất xứ của sản phẩm."],
  [/chiet khau|tong (tien )?giam gia|da giam gia bao nhieu/, "Đơn hàng không ghi chiết khấu nên tôi chưa tính được đã giảm bao nhiêu."],
  [/khach (o|den tu) (dau|khu vuc|thanh pho|tinh)|khach (khu vuc|thanh pho) nao/, "Hệ thống không lưu khu vực sinh sống của khách."],
  [/website|truy cap|doi thu/, "Tôi chỉ đọc dữ liệu bán hàng của cửa hàng, không có số liệu website hay đối thủ."],
];
function notStored(q) {
  if (/co nen|de xuat|goi y|\bnen |lam sao|\bcach /.test(q)) return null;
  const found = NOT_STORED.find(([pattern]) => pattern.test(q));
  return found ? { id: "unsupported", reason: found[1] } : null;
}

function howTo(q) {
  if (/phan quyen|(quan ly|manager|admin|quan tri|nhan vien)\b.*\b(duoc|co quyen|co the) (xem|hoi|truy cap|dung)\b.*(chi nhanh|cua hang|toan chuoi|tro ly|\bai\b)|ai (duoc|co quyen) (xem|hoi).*(chi nhanh|cua hang|toan chuoi)/.test(q)) {
    return { id: "howto", text: "Phân quyền trợ lý: admin xem được mọi chi nhánh và so sánh toàn chuỗi; quản lý chỉ xem được chi nhánh được phân công; nhân viên không dùng được trợ lý AI." };
  }
  if (/(khi nao|bao gio|luc nao).*\bkho\b.*\b(tru|giam)\b|(tao|lap|len) don .*(kho tru|tru kho)/.test(q)) return { id: "howto", text: HOW_TO.create };
  if (/\bhuy don\b.*(quay lai|cong lai|tra ve|hoan lai).*\bkho\b/.test(q)) return { id: "howto", text: HOW_TO.cancel };
  if ((/duyet( don)? xong|\bdon\b.*\bai (se )?duyet\b/.test(q) && !/nhieu/.test(q))) return { id: "howto", text: HOW_TO.approve };
  if (/(quy dinh|muon)( khi)? (tao|lap|len|huy|sua|duyet|hoan tat)( mot| 1)? don|(tao|lap) don .*(co can duyet|duoc (khong|chu|ko))|nhan vien (tao|lap|len) don .*trang thai|chua duyet .*hoan tat .*duoc|muon (chot )?hoan tat don/.test(q)) {
    const topic = /\bhuy\b/.test(q) ? "cancel" : /\bsua\b/.test(q) ? "edit" : /hoan tat/.test(q) ? "complete" : /(tao|lap|len)/.test(q) ? "create" : "approve";
    return { id: "howto", text: HOW_TO[topic] };
  }
  if (/(quan ly|nhan vien|admin)\b.*\b(them|sua|xoa|tao)\b.*(san pham|danh muc|gia).*(khong|ko|duoc)|(them|sua|xoa)\b.*(san pham|danh muc).*\bai (lam )?duoc/.test(q) && !/\bdon\b/.test(q)) return { id: "howto", text: HOW_TO.product };
  const asking = /lam (sao|the nao)|\bcach\b|huong dan|quy trinh|ai (duoc|co quyen|co the)|(nhan vien|quan ly|admin|toi|minh) (co )?(duoc|co quyen|co the)|co duoc (cong lai|tra lai|hoan lai)|co bi tru|khi nao (duoc|thi)|quyen |\bduoc (khong|ko)( (vay|a|the|nhe))?$/.test(q);
  if (!asking || /bao nhieu don|may don|han che|\bgiam\b|\bbot\b|tranh|de xuat|liet ke|danh sach|\bxem\b|\bcheck\b|cho minh|chua duyet|dinh don|huy nhieu|phan tram|ty le|moi nhat|cuoi cung/.test(q)) return null;
  const topic = /san pham|danh muc/.test(q) && !/\bdon\b/.test(q) ? (/them|sua|xoa|tao|cap nhat|quyen/.test(q) && "product")
    : !/\bdon\b/.test(q) ? null
      : /\bhuy\b/.test(q) ? "cancel"
        : /duyet/.test(q) ? "approve"
          : /hoan tat|hoan thanh/.test(q) ? "complete"
            : /sua|chinh|cap nhat/.test(q) ? "edit"
              : /tao|lap|len don/.test(q) ? "create" : null;
  return topic ? { id: "howto", text: HOW_TO[topic] } : null;
}

// Lookups that follow the store's order, stock and customer workflows.
function storeFlows(q) {
  const range = parseRange(q);
  const when = range?.explicitDay ? range.day : range;
  const customer = /khach|\bvip\b/.test(q);
  const type = /\bvip\b/.test(q) ? "vip" : /khach( hang)? thuong|regular/.test(q) ? "regular" : null;

  const countsOrders = /\bdon\b/.test(q) && !/doanh/.test(q);
  if (/\b(du bao|du doan|uoc tinh|du kien)\b/.test(q) && !/nhap|ton kho/.test(q)) {
    return { id: "forecast", horizon: /ngay mai|\bmai\b/.test(q) ? 1 : /thang/.test(q) ? 30 : 7, countOrders: countsOrders };
  }
  if (/theo (tung )?thang\b|tung thang|moi thang(?! (nay|truoc|nao))|thang nao .*nhat/.test(q) && !/danh muc|san pham|nhan vien|khach/.test(q)) {
    return { id: "monthly", pick: /thang nao/.test(q) ? (/it nhat|thap nhat|e nhat|cham nhat|te nhat/.test(q) ? "min" : "max") : null, countOrders: countsOrders, range: when };
  }
  if (/\bthu may (ban|dong|vang|trong tuan)|thu nao trong tuan|\bthu nao .*nhat|ngay nao trong tuan|cuoi tuan (hay|vs|so)|cuoi tuan.*(ngay thuong|hon)|ngay thuong/.test(q) && !/nhan vien|khuyen mai|de xuat|ke hoach|nen /.test(q)) {
    return { id: "weekday", weekend: /cuoi tuan|ngay thuong/.test(q), countOrders: countsOrders, range: when };
  }
  if (/(moi|mot) don( trung binh)?( co| gom| mua)? (may|bao nhieu) (mon|san pham|mat hang|cai)|(moi|mot) don trung binh (may|bao nhieu) (mon|san pham)|so (mon|san pham) (trung binh )?(moi|tren|mot) don|(moi|mot) don (khach )?(thuong |hay )?mua (may|bao nhieu) (mon|san pham)/.test(q)) return { id: "units", perOrder: true, range: when };
  const untimed = q.replace(/ (?:hom (?:nay|qua|kia)|tuan (?:nay|truoc|roi)|thang (?:nay|truoc|roi)|nam (?:nay|ngoai))\b/g, "");
  const sold = untimed.match(/^(.{3,60}?) (?:(?:da )?ban (?:duoc |ra )?|da ban )(?:bao nhieu|may)(?: (?:cai|chai|goi|hop|lon|kg))?(?: roi)?$/);
  if (sold && !/\b(hom|tuan|thang|nam|quy|cua hang|shop|quan|tiem|nay|minh|toi|don|tong|doanh|khach|nhan vien|chi nhanh|danh muc|hang|san pham)\b/.test(sold[1])) return { id: "product_sold", question: q, range: when };
  if (/(tong )?so luong (hang|san pham|mat hang|mon)( hang)? (da )?ban|(da )?ban (ra |duoc )(tong cong )?(bao nhieu|may) (san pham|mat hang|mon|cai|hang)\b|xuat ban (tat ca |tong cong )?(bao nhieu|may) (san pham|mon|cai|hang)/.test(q)) return { id: "units", perOrder: false, range: when };
  if (/(thuoc|nam trong) (danh muc|loai|nhom|nganh)( hang)? (nao|gi)/.test(q)) return { id: "product_category", question: q };

  const order = q.match(/\bdon(?: hang)? (?:so |ma |#)(\d+)\b/) || q.match(/\bdon(?: hang)? (\d+)(?= (?:trang thai|chi tiet|the nao|ra sao|gom|co gi|dang)|$)/);
  if (order) return { id: "order_lookup", orderId: Number(order[1]) };
  if (/(liet ke|danh sach|xem|nhung|cac) (cac )?don( hang)? .*(dang cho\b|cho (duyet|xu l)|chua (duyet|xu l)|ton dong|treo)|don( hang)? nao (dang )?(cho\b|chua (duyet|xu l|xong|hoan)|treo|ton dong)|don (hang )?(cho|treo).*lau nhat|don (cho (duyet|xu ly)|ton dong) (gom|la) (nhung )?(don )?nao|don nao .*(doi|cho) (minh |toi |tui )?duyet|don .*(chua ai dung|dang ket|dang do)\b|hang doi .*don|don con dang do|cho (coi|xem) (don|dh)\b.*(cho (duyet|xu l)|chua (duyet|xu l)|dang treo|ton dong)|don( hang)? (con )?(cho (duyet|xu l)|chua (duyet|xu l)|dang treo|ton dong).* (gom|la) (nhung )?don nao/.test(q)) return { id: "waiting_orders", statuses: /duyet/.test(q) && !/xu l/.test(q) ? ["pending_approval"] : /xu l/.test(q) && !/duyet/.test(q) ? ["pending"] : ["pending_approval", "pending"] };

  if (customer && /(dat|mua) nhieu don nhat/.test(q)) return { id: "top_customers", range: when, type };
  if (customer && !/\bdon\b/.test(q)) {
    if (/chiem|ty le|ti le|phan tram|%/.test(q)) return { id: "customer_share", type };
    if (/dai ngo|chinh sach|uu dai|uu tien|cham soc|cach cham|giu chan|giu khach|quay lai|tri an|chuong trinh|khuyen mai|de xuat|goi y|chien luoc|giai phap|co nen|nen (co|lam|tang)|the thanh vien|nang khach/.test(q) && !/vi sao|tai sao|so voi|so sanh|khach moi|them khach|thu hut|vang khach|it khach|khach (it|vang)|mua them|bi huy|\bhuy\b/.test(q)) return { id: "customer_policy" };
  }

  if (/chon bao nhieu tien|chon .*von|dang giu bao nhieu tien|gia tri hang chua ban|tai san hang ton|ban het (ton )?kho|het hang .*thu duoc bao nhieu|gia tri (hang )?(ton( kho)?|trong kho)|von (hang )?(ton|trong kho)|tien hang (ton|trong (ton )?kho)|(ton kho|hang trong kho) (tri gia|dang gia) bao nhieu/.test(q)) return { id: "stock_value" };
  if (/ngay nao .*nhat|ngay (ban chay|ban duoc nhieu|doanh thu (cao|thap)|dong don) nhat/.test(q)) {
    return { id: "best_day", range: when, direction: /it nhat|thap nhat|e nhat|cham nhat/.test(q) ? "min" : "max", countOrders: /\bdon\b/.test(q) && !/doanh/.test(q) };
  }
  return null;
}

const STORE_DETAIL = /\bminh (ten (la )?gi|o dau|sdt( la)? bao nhieu) (cua hang|chi nhanh|shop)\b|\b(cua hang|chi nhanh|shop|quan|tiem|co so)( cua)?( minh| toi| t| em| chung ta| tui)?( dang xem| hien tai| nay| hom nay)? (ten( la)? (gi|j)\b|ten gi|o (dau|cho nao)|nam o (dau|cho nao)|dia chi|so dien thoai|sdt|hotline|so may|la (cua hang |chi nhanh )?(nao|gi)\b)|\b(ten|dia chi|so dien thoai|sdt|hotline|thong tin( lien he)?) (cua )?(cua hang|chi nhanh|shop|quan|tiem|co so)\b|\b(toi|minh|t) dang (o|xem|quan ly) (cua hang|chi nhanh) nao/;
function chainQuestion(q) {
  if (/khuyen mai|quang ba|de xuat|goi y|ke hoach|chien luoc|lam sao|lam the nao|\bnen |vi sao|tai sao|tao|them|sua|xoa/.test(q)) return null;
  const { many, place: one } = otherStores(q, null);
  // Order states, categories and stock are answered by their own rules.
  if (/\bhuy\b|dang cho|trang thai|danh muc|ton kho|loai|thuong hieu/.test(q)) return null;
  if (!one && !/\bnao\b|xep hang|so sanh|\btop\b|\btung\b|\bmoi\b|\bcac\b|\bgiua\b|nhat|toan chuoi|ca chuoi|toan bo chuoi|toan he thong|ca he thong|trong chuoi|nuoc ngoai|cong ty|he thong|xep (hang|thu) may|dung (hang|thu) may/.test(q)) return null;
  const measured = /doanh|\bdon\b|khach|nhan vien|san pham|mat hang|\bban\b|\bthu\b|hieu qua|lam an|xep hang|so sanh|\btop\b|\btot\b|\bkem\b|manh|yeu|dung dau|the nao|ra sao|bao cao|tinh hinh/.test(q);
  if (!measured || (!one && !many)) return null;
  const metric = /nhan vien/.test(q) ? "staff" : /\bvip\b/.test(q) ? "vip" : /khach/.test(q) ? "customers" : /san pham|mat hang/.test(q) && !/ban (duoc|ra)|doanh/.test(q) ? "products" : /\bdon\b/.test(q) && !/doanh/.test(q) ? "orders" : "revenue";
  return { id: "store_ranking", metric, only: one, ascending: /thap nhat|it nhat|kem nhat|yeu nhat|te nhat|e nhat|vang nhat|cuoi bang|doi so|be nhat|ban cham/.test(q) };
}

function planCapability(question) {
  const original = normalize(question).replace(/\s+/g, " ")
    .replace(/^(e oi|ad oi|ban oi|shop oi|check giup a|bao cao sep:?|cho minh hoi|xem giup minh|ad cho hoi) /, "")
    .replace(/[?!.: )]+$/g, "")
    .replace(/( (a|nhe|nha|vay ta|vay|the|di|nhi|oi|ta|z|he|coi))+$/, "")
    .trim();
  const bare = original;

  if (/^(ok |oke |okie |da )?(cam on|thank)|^(ok |okie )?(tam biet|bye|goodbye)\b|^hen gap lai|^pp\b/.test(bare)) return { id: "thanks" };
  if (/^(xin )?chao( ban| ad| shop| tro ly| buoi (sang|trua|chieu|toi))?$|^(hello|hi|hey)( ban| shop| ad)?$|^a ?lo$|^(he lo|helo|hi ad|good morning|chao (ad|shop)( oi)?)$/.test(bare)) return { id: "greeting" };
  if (/^(ban|may) la (ai|gi|cai gi)( vay| the)?$|gioi thieu (ve )?(ban|ban than)\b/.test(bare)) return { id: "greeting" };
  if (/ban (co the )?(lam|giup|ho tro|tra loi) (duoc )?(gi|nhung|cac cau)|ban biet (lam )?gi|chuc nang|huong dan su dung|hoi duoc (nhung )?gi|dung (cai nay )?(sao|the nao)$|tro ly (nay )?(ho tro|lam|giup) (duoc )?(nhung )?gi|\bhelp\b|^menu$|hoi duoc gi|lam duoc nhung gi|giup duoc gi|co chuc nang gi|^dung sao$|^huong dan( minh| toi)?( voi)?$/.test(original)) return { id: "help" };
  const q = canonical(original);
  const guide = howTo(q);
  if (guide) return guide;
  const absent = notStored(q);
  if (absent) return absent;
  if (!/bao nhieu|\bmay\b|so luong/.test(q) && (/^(hay |lam on |giup (toi|minh) )?(xoa|huy|sua(?= (don|san pham|mat hang|gia|thong tin|danh muc|khach|so luong|ten|ton))|tao|them|cap nhat|doi gia|chinh sua|chinh gia|set gia|bo don|go (san pham|mat hang|don)|duyet don|hoan tat don|doi trang thai|nhap them \d+|chuyen hang|dong cua hang|huy het|xoa het) /.test(q) || /(xoa|huy|sua(?= (don|san pham|mat hang|gia|thong tin|danh muc|khach|so luong|ten|ton))|tao|them|cap nhat) .*(giup|ho|cho) (toi|minh|tui)$/.test(q))) return { id: "mutation" };

  if (/((?<!so )\bluong (trang thai|xu ly|don)|(quy trinh|vong doi|cac buoc) .*(trang thai|don))|(don|don hang) .*(gom|co) (nhung |cac )?trang thai nao|(nhung|cac) trang thai (cua )?don( hang)? (la gi|gom|trong he thong)|so do trang thai|don( hang)? .*(di qua|chay theo|di tiep).*(buoc|trinh tu|the nao)/.test(q)) return { id: "status_flow" };

  if (STORE_DETAIL.test(q) && !/khach|nhan vien|ton kho|san pham|doanh|\bdon\b/.test(q)) {
    return { id: "store_info", field: /dien thoai|sdt|hotline|so may/.test(q) ? "phone" : /dia chi|o dau|o cho nao|nam o/.test(q) ? "address" : /\bten\b/.test(q) ? "name" : null };
  }
  const chain = chainQuestion(q);
  const span = chain && parseRange(q);
  if (chain) return { ...chain, range: span?.explicitDay ? span.day : span };
  const flow = storeFlows(q);
  if (flow) return flow;

  const advice = actionPlan(q);
  if (advice) return advice;

  // Which products sit in cancelled orders, as opposed to how many orders were cancelled.
  if (/san pham|mat hang|hang hoa|\bmon\b|(?<!don )\bhang nao\b/.test(q) && /\bhuy\b|cancel/.test(q)) {
    const when = parseRange(q);
    return { id: "cancelled_products", range: when?.explicitDay ? when.day : when };
  }

  const relative = relativeComparison(q);
  if (relative) return relative;

  const compare = yearOrQuarterComparison(q);
  if (compare && /doanh thu|doanh so|don/.test(q)) return { id: "period_compare", ranges: compare, countOrders: !/doanh/.test(q) };
  if (/\bdon\b/.test(q) && /theo (tung )?trang thai/.test(q) && !/so voi|so sanh|vi sao|tai sao/.test(q)) {
    const span = parseRange(q);
    return { id: "order_status", range: span?.explicitDay ? span.day : span };
  }
  if (ANALYTICAL.test(q)) return null;

  const range = parseRange(q);
  const limit = Number(q.match(/\btop\s*(\d+)\b/)?.[1] || q.match(/\b(\d+) (?:san pham|mat hang|mon)\b/)?.[1] || 0);
  const revenue = /nhieu tien nhat|kiem (duoc|ve)|doanh thu|doanh so|revenue|thu nhap|tong tien|tien ban|thu (duoc|ve)|ban duoc (bao nhieu|may) tien/.test(q);
  const orderWord = /\bdon\b|giao dich|\borders?\b/.test(q);
  const productWord = /san pham|mat hang|hang hoa|\bhang nao\b|\bmon\b|\bloai hang\b/.test(q);
  const customerWord = /khach|customer|\bvip\b/.test(q);

  if (orderWord && /nhan vien|nhan su|employee|staff/.test(q) && /hoan tat|hoan thanh|completed/.test(q)
    && (/bao nhieu|\bmay\b|\bso\b|tong|dem/.test(q) || /^so don\b/.test(q))) {
    return { id: "employee_completion_count", range: range?.explicitDay ? range.day : range };
  }

  if (/loi nhuan|lai lo|chi phi|gia von/.test(q)) return { id: "unsupported", reason: "Hệ thống chưa lưu giá vốn và chi phí nên chưa tính được lợi nhuận. Tôi có thể cho bạn xem doanh thu." };
  if (revenue && /nhan vien/.test(q)) return { id: "unsupported", reason: "Hệ thống chưa quy doanh thu cho từng nhân viên. Tôi có thể cho bạn xem số đơn mỗi nhân viên đã xử lý." };
  if (revenue && customerWord && /vip|thuong|regular|moi/.test(q)) return { id: "unsupported", reason: "Hệ thống chưa có số liệu doanh thu tách theo loại khách hàng." };

  if (/danh muc|phan loai|loai hang|nhom hang|category/.test(q)) {
    if (revenue || /ban (duoc )?(chay|nhieu|cham|it|tot)|hai ra tien|\be nhat\b/.test(q)) return { id: "category_revenue", range, question: original };
    return { id: "categories", question: original, withCounts: /bao nhieu|so luong|dem|\bmay san pham/.test(q) };
  }

  if (/nhap them|can nhap|\bkho\b.*(con gi|sap|het)|het chua|con hang (khong|ko)|ton kho|\bton\b|het hang|can (hang|kho)|het kho|sap het|con (lai )?(may|bao nhieu)( cai| san pham)?$|con (lai )?(it hon|duoi) \d|trong kho con .+ (khong|ko)$|^con (?!gi\b|on\b|duoc\b|ai\b)[a-z ]{2,30} (khong|ko)$/.test(q) && !orderWord && !customerWord) {
    const below = q.match(/(?:duoi|it hon|nho hon|<)\s*(\d+)/);
    const mode = /chua (co|nhap)( du lieu)?|khong co du lieu|thieu du lieu/.test(q) ? "missing"
      : below ? "below"
        : /sap het|con it|gan het|nhap them|can nhap|sap phai/.test(q) ? "lowest"
          : /het hang|het kho|can (hang|kho)|ton (bang )?0\b|da het/.test(q) ? "out" : "product";
    return { id: "stock", mode, threshold: below ? Number(below[1]) : null, question: original };
  }

  if (/\b(1|mot) (hop|chai|goi|kg|cai|ly|lon|thung)\b.*bao nhieu|(?<!danh )\bgia\b(?! tri)|dat nhat|mac nhat|re nhat/.test(q) && !orderWord && !customerWord && !revenue) {
    const mode = /dat nhat|mac nhat|cao nhat/.test(q) ? "max" : /re nhat|thap nhat/.test(q) ? "min" : "product";
    return { id: "price", mode, question: original };
  }

  if (/\bai (lam( viec)? )?(cham|gioi|nang suat)|\bai .*(nhieu don|xu ly nhieu)/.test(q)) return { id: "unsupported", reason: "Chưa có thước đo hiệu suất nhân viên đã được xác minh. Hệ thống chỉ có thể đếm đơn hoàn tất có completed_by trong phạm vi Store; chưa xếp hạng cá nhân." };
  if (/nhan vien|\bstaff\b/.test(q)) {
    if (/nhieu (don|nhat)|hieu suat|nang suat|gioi nhat|xep hang|\btop\b|duyet nhieu/.test(q)) return { id: "unsupported", reason: "Chưa có dữ liệu attribution đã được xác minh để xếp hạng nhân viên. Chỉ số completed_by hỗ trợ tổng số đơn hoàn tất có ghi nhận người xử lý, không chứng minh các metric hiệu suất khác." };
    if (/bao nhieu|\bmay\b|dem|so (luong )?nhan vien|tong so|tong nhan vien/.test(q)) return { id: "staff_count" };
    return null;
  }

  if (/(bao nhieu|\bmay|so luong|dem) (chi nhanh|cua hang|co so)|(liet ke|danh sach|co nhung) (cac )?(chi nhanh|cua hang)|(chi nhanh|cua hang) nao (dang )?(co|hoat dong)\b|(gom|co) (nhung |cac )?(chi nhanh|cua hang|co so) nao|nhung (chi nhanh|cua hang|co so) nao/.test(q) && !revenue && !orderWord) return { id: "stores" };

  if (customerWord && !orderWord) {
    if (/mua (hang )?nhieu|nhieu nhat|chi tieu|chi nhieu|\btop\b/.test(q)) return { id: "top_customers", range, type: /\bvip\b/.test(q) ? "vip" : null };
    if (!/\bmoi\b|gia tri cao|phan khuc|nhom/.test(q) && /bao nhieu|\bmay\b|tong so|so (luong )?khach|luong khach|tong khach|so luong vip|dem/.test(q)) return { id: "customer_count", range: range?.explicitDay ? range.day : range, buying: /mua|ghe|den/.test(q), type: /\bvip\b/.test(q) ? "vip" : /regular|khach( hang)? thuong/.test(q) ? "regular" : null };
    return null;
  }

  const slow = /ban cham|ban it|\be nhat\b|\be am\b|hang e\b|it nguoi mua|ban kem/.test(q);
  const top = /ban chay|hot nhat|chay nhat|ban duoc nhat|(san pham|mat hang|hang|mon)( nao)?.*(mua nhieu|ban nhieu|nhieu nguoi mua|nhieu nhat)|\btop\b.*(san pham|mat hang)|(san pham|mat hang).*\btop\b|\btop\s*\d+ mon\b/.test(q) || (productWord && revenue);
  if (!orderWord && (slow || top)) return { id: "product_ranking", direction: slow ? "bottom" : "top", rankBy: revenue ? "revenue" : "quantity", limit: Math.min(limit || (/nhat\b/.test(q) && !limit ? 1 : 5), 50), range };
  if (productWord && !orderWord && /\bso san pham|bao nhieu|\bmay\b|so luong|dem|tong so|ngung (ban|kinh doanh)/.test(q)) return { id: "product_count", inactive: /ngung (ban|kinh doanh)|khong con ban/.test(q) };

  const vagueTime = !range && /\b(thang|quy|tuan)\b|dau nam|cuoi nam|\bmua (he|dong|tet)\b|\bdip\b/.test(q);
  const askPeriod = { clarify: "Bạn muốn xem khoảng thời gian nào? Ví dụ: tháng 11/2011, quý 3/2011, tuần này hoặc từ 01/11/2011 đến 15/11/2011." };

  if (/trung binh.*\bdon\b|\bdon\b.*trung binh|trung binh moi don|\baov\b/.test(q)) return { id: "aov", range: vagueTime ? askPeriod : range };

  if (orderWord) {
    // Order questions about one day must count orders; the date parser only reports revenue.
    const when = range?.explicitDay && range.day ? range.day : range;
    const latest = /moi nhat|gan day nhat|gan nhat|vua tao/.test(q), oldest = /cu nhat|dau tien/.test(q);
    if (oldest) return null;
    if (latest && !when) return { id: "latest_order" };
    if (/ty le|phan tram|phan bo|tinh (trang|hinh)|theo (tung )?trang thai/.test(q)) return { id: "order_status", range: when };
    const awaitingApproval = /cho (phe )?duyet|chua (duoc )?duyet|can duyet|pending.approval/.test(q);
    const statuses = [
      /\bhuy\b|cancel/.test(q) && "cancelled",
      awaitingApproval && "pending_approval",
      !awaitingApproval && /cho xu l|dang cho|chua xu l|dang treo|con treo|ton dong|pending/.test(q) && "pending",
      /hoan tat|hoan thanh|thanh cong|completed/.test(q) && "completed",
    ].filter(Boolean);
    return { id: "sales", metrics: revenue ? ["revenue", "orders"] : ["orders"], statuses, range: vagueTime ? askPeriod : when };
  }

  if (!revenue && !range && /^.{3,30} (bao nhieu( tien)?|may dong)$/.test(q) && !/\b(don|khach|kho|ton|nhan vien|chi nhanh|san pham|danh muc|con|co|ban|thu|tien hang)\b/.test(q)) return { id: "price", mode: "product", question: original };
  if (revenue) {
    // "Doanh thu thế nào" without a period is ambiguous; SISD asks which period.
    if (!range && /the nao|ra sao/.test(q)) return null;
    return { id: "sales", metrics: ["revenue"], statuses: [], range: vagueTime ? askPeriod : range };
  }
  return null;
}


const HELP = "Tôi trả lời được về: doanh thu và số đơn (hôm nay, tuần, tháng, quý, năm, khoảng ngày), trạng thái đơn, đơn mới nhất, giá trị đơn trung bình, so sánh các kỳ, sản phẩm bán chạy hoặc bán chậm, giá, tồn kho, danh mục, khách hàng, nhân viên và chi nhánh. Tôi chỉ đọc dữ liệu, không tạo hay sửa.";
// Questions answered without touching store data.
const CONTROL = {
  thanks: [
    "Không có gì! Tôi là trợ lý phân tích bán lẻ, bạn cần xem thêm số liệu nào cứ hỏi.",
    "Rất vui được giúp. Trợ lý của cửa hàng luôn sẵn sàng khi bạn cần xem số liệu.",
    "Dạ không có chi! Cần đối chiếu gì thêm, bạn cứ nhắn trợ lý nhé.",
    "Chúc bạn bán đắt hàng! Khi cần, trợ lý vẫn ở đây.",
  ],
  greeting: [
    "Xin chào! Tôi là trợ lý phân tích bán lẻ. Bạn có thể hỏi về doanh thu, đơn hàng, sản phẩm, tồn kho, khách hàng, nhân viên hoặc chi nhánh.",
    "Chào bạn! Trợ lý cửa hàng đây. Hôm nay bạn muốn xem đơn hàng hay doanh thu trước?",
    "Xin chào, tôi là trợ lý số liệu của cửa hàng. Thử hỏi: \"hôm nay bán được mấy đơn\".",
    "Chào bạn, trợ lý sẵn sàng rồi. Bạn cần xem hàng bán chạy, tồn kho hay khách hàng?",
  ],
  help: HELP,
  status_flow: "Luồng trạng thái đơn: Chờ duyệt (đơn do nhân viên tạo) → Chờ xử lý (đã được duyệt; đơn do quản lý hoặc admin tạo bắt đầu từ đây) → Hoàn tất. Đơn chỉ hủy được khi còn chờ duyệt hoặc chờ xử lý.",
  mutation: "Tôi không thể tạo, sửa, hủy hay xóa dữ liệu. Vui lòng thực hiện trên màn hình quản lý tương ứng; tôi có thể giúp bạn tra cứu số liệu.",
};
const CAPABILITY_INTENT = { sales: "revenue", aov: "revenue", store_ranking: "revenue", store_info: "summary", forecast: "revenue", monthly: "revenue", weekday: "revenue", best_day: "revenue", customer_share: "customers", customer_policy: "customers", waiting_orders: "orders", order_lookup: "orders", action_plan: "planning", relative_compare: "comparison", cancelled_products: "orders", category_revenue: "revenue", period_compare: "comparison", order_status: "orders", latest_order: "orders", customer_count: "customers", top_customers: "customers" };

const turns = {};
const takeTurn = (key, replies) => replies[(turns[key] = (turns[key] ?? -1) + 1) % replies.length];
// Topics the store's data cannot answer, checked only when no business word is present.
const OFF_TOPIC = /\b(?:di nhau|thoi tiet|troi (hom nay |nay )?(co )?(mua|nang|lanh|nong)|doi tuyen|da bong|bong da|nau (an|pho|com)|bat nhac|nghe nhac|choi game|may gio roi|xem phim|phim (gi|nao|hay)|chi duong|san bay|ve may bay|gia (vang|xang|coin|bitcoin|do la|usd)|\bcoin\b|bitcoin|chung khoan|xo so|tu vi|hat bai|\bcrush\b|doi qua|an gio?\b|di dau choi|ty gia|thu do |cong .* bang may|tong thong|cong thuc|sua xe|dat do an|goi taxi|mo den|ngu ngon|buon ngu|yeu ban|chuyen ma)/;
const BUSINESS_WORD = /doanh|\bdon\b|san pham|mat hang|khach|ton kho|nhan vien|chi nhanh|cua hang/;

// Words that suggest the question was about the store after all.
const STORE_HINT = /doanh|\bdon\b|hang|san pham|khach|\bkho\b|nhan vien|chi nhanh|cua hang|danh muc|\bgia\b|\bban\b|\btien\b|\bton\b|bao cao|thong ke|\bvip\b|\btop\b|so sanh|thang|tuan|hom|\bnam\b|\bngay\b|\bquy\b/;
const BANTER = [
  "Câu này làm mình đứng hình 5 giây. Mình chỉ rành sổ sách thôi, hỏi \"hôm nay bán được mấy đơn\" là mình sáng mắt liền.",
  "Ủa alo, câu này nằm ngoài vùng phủ sóng của mình rồi. Hay bạn hỏi món nào đang bán chạy đi?",
  "Mình lục hết kho mà không thấy đáp án nào cho câu này. Còn tồn kho thật thì mình lục được, thử nhé?",
  "Hỏi khó vậy sếp! Lương trợ lý không bao gồm câu này. Doanh thu, đơn hàng thì mình lo trọn.",
  "Mình đọc ba lần vẫn chưa hiểu. Bạn nói kiểu \"doanh thu tuần này\" hay \"hàng nào sắp hết\" là mình bắt sóng ngay.",
];
const FOOD_BANTER = "Chuyện ăn gì mình xin kiếu, mình đâu có bao tử. Nhưng món nào khách đang mua nhiều nhất thì mình mách được: hỏi \"top sản phẩm bán chạy\" nhé.";

// Situations that are not about the store's data, even when they mention the shop or customers.
// Words that collide once accents are removed (mưa/mua, buồn/buôn, cúng/cũng) are matched as typed.
const said = (pattern) => new RegExp(`(?<![\\p{L}])(?:${pattern})(?![\\p{L}])`, "iu");
const DATA_ASK = /con (khong|nhieu|may|bao nhieu|hang)|\bcon\b.{0,20}\bkhong\b|gia (bao nhieu|nhieu)|bao nhieu (tien|cai|hop|cay|quyen|bo)|may (cai|cay|hop|quyen|bo|chiec)|ban duoc|\bco (mon|san pham|loai|hang) (nao|gi)|nhap them|con nao|doanh thu|doanh so|ton kho|ban chay|ban cham|con hang|san pham|mat hang|\bgia\b|may don|bao nhieu don|\bdon (so|hang|nao)/;
const SITUATIONS = [
  { id: "shop_sale", skip: /^dong cua hang( nay| so \d+)$/, plain: /^(?:(?:hay|la|thoi|chac|co nen|nen|minh|toi|tui|t) )*(?:(?:ban|sang nhuong|sang lai|sang|dep|giai tan|dot|pha)(?: (?:luon|quach|het|cai|ca|lai|phat))* (?:cua hang|shop|quan|tiem)|dong cua (?:hang|tiem|quan|shop)|nghi ban)(?: (?:nay|minh|di|luon|cho roi|cho xong|duoc khong|duoc chua|khong|thoi|nhi|nhe|cho ranh|cho khoe))*$/,
    replies: ["Khoan bán đã sếp ơi! Mình không rao bán cửa hàng được, nhưng chỉ ra được đang vướng ở đâu: thử hỏi \"phân tích tình hình kinh doanh\" nhé.", "Khoan bán vội, bán rồi mình thất nghiệp mất. Trước khi quyết, xem \"doanh thu tháng này\" hoặc \"hàng nào bán chậm\" đã."] },
  { id: "weather", skipData: true, raw: said("thời tiết|trời (?:đang |hôm nay |nay |sắp |cứ )?(?:mưa|nắng|lạnh|nóng|bão|âm u)|mưa (?:to|gió|lớn|bão|dầm|quá|hoài|thế|vậy)|nắng (?:nóng|gắt|quá|thế|vậy)|bão (?:lũ|về|số)|ngập (?:lụt|đường|nước)"), plain: /thoi tiet|\btroi (?:dang |hom nay |nay )?(?:mua|nang|lanh|nong)\b|\bnang nong\b/,
    replies: ["Mình không có dữ liệu thời tiết nên không dám đổ tại trời, mình chỉ rành số liệu bán lẻ. Muốn biết hôm nay vắng thật không, hỏi \"hôm nay có mấy đơn\" hoặc \"khách hôm nay so với hôm qua\" nhé.", "Thời tiết thì mình chịu, trợ lý bán lẻ không có cửa sổ để nhìn. Số đơn thì mình xem được: hỏi \"đơn hôm nay so với hôm qua\" là biết ngay."] },
  { id: "emergency", raw: said("bị trộm|bị cướp|có trộm|có cướp|ăn cắp|hỏa hoạn|hoả hoạn|cháy nhà|cháy cửa hàng|cháy kho|đang cháy|có người ngất|bị tai nạn"), plain: /\b(bi trom|bi cuop|co trom|co cuop|an cap|hoa hoan)\b/,
    replies: ["Chuyện khẩn thì gọi ngay: công an 113, cứu hỏa 114, cấp cứu 115, và báo quản lý. Mình chỉ xem được số liệu bán hàng, không xử lý được sự cố."] },
  { id: "luck", skipData: true, raw: said("xem bói|bói toán|phong thủy|phong thuỷ|cúng|vía|trúng số|vé số|xổ số|tử vi|ngày đẹp|giờ đẹp|hợp tuổi|xui|hên xui|giải hạn"), plain: /\b(xem boi|boi toan|phong thuy|trung so|mua ve so|xo so|xem tu vi|hop tuoi)\b/,
    replies: ["Bói toán mình không rành, mình chỉ \"xem quẻ\" bằng số liệu. Muốn biết vận bán hàng thì hỏi \"dự báo doanh thu tuần tới\".", "Khoản bói toán, phong thủy mình xin thua. Còn thứ mấy bán chạy nhất thì mình xem được, linh hơn đoán."] },
  { id: "love", skipData: true, raw: said("người yêu|tỏ tình|thả thính|crush|hẹn hò|chia tay|thất tình|cưới vợ|cưới chồng|lấy vợ|lấy chồng|yêu mình không|yêu tôi không"), plain: /\b(nguoi yeu|to tinh|tha thinh|crush|hen ho|that tinh)\b/,
    replies: ["Chuyện tình cảm không nằm trong database, mình đành chịu. Chuyện khách nào mua nhiều nhất thì mình biết.", "Tư vấn tình cảm mình chưa được học. Nhưng món nào được khách \"yêu\" nhất thì hỏi \"top sản phẩm bán chạy\" nhé."] },
  { id: "fun", skipData: true, raw: said("xem phim|phim (?:gì|hay|nào)|nghe nhạc|bật nhạc|mở nhạc|hát|chơi game|bóng đá|đá banh|đá bóng|world cup|ngoại hạng|chuyện cười|kể chuyện|làm thơ|đi nhậu|đi chơi|du lịch|karaoke"), plain: /\b(xem phim|nghe nhac|bat nhac|choi game|bong da|da banh|da bong|chuyen cuoi|ke chuyen|di nhau|di choi|du lich|karaoke)\b/,
    replies: ["Giải trí thì trợ lý bán lẻ không có tiết mục nào, trừ bảng doanh thu. Xem thử \"doanh thu tuần này\" cho đỡ chán nhé?", "Mục giải trí trợ lý bán lẻ chưa mở. Rảnh thì ngó \"đơn nào đang chờ\" giúp khách khỏi đợi."] },
  { id: "mood", skipData: true, skip: /\bban\b|khach|doanh|hang\b|\be\b|kinh doanh|lam an/, raw: said("buồn (?:quá|ngủ|thế|ghê)|chán (?:quá|thế|ghê|đời)|mệt (?:quá|ghê|thế|mỏi)|đói (?:quá|bụng)|stress|muốn nghỉ việc|nghỉ việc đây|đi ngủ|nhức đầu quá"), plain: /\b(chan qua|met qua|buon ngu|doi bung|muon nghi viec|stress)\b/,
    replies: ["Nghe mệt thật, bạn nghỉ tay uống ly nước đi. Khi nào quay lại, mình tóm tắt nhanh cho: hỏi \"hôm nay bán được mấy đơn\".", "Nghỉ tay chút đi, số liệu để mình giữ. Cần thì hỏi \"việc cần ưu tiên là gì\" để khỏi phải nghĩ."] },
  { id: "loan", skipData: true, raw: said("vay tiền|mượn tiền|cho vay|cho mượn|vay vốn|ứng (?:tiền )?lương|trả nợ giùm"), plain: /\bung (?:tien )?luong\b|\bmuon vay tien\b/,
    replies: ["Chuyện vay mượn mình không giúp được, trong ví mình chỉ có số liệu. Mình xem được doanh thu để bạn tự cân đối."] },
  { id: "facility", skipData: true, raw: said("wifi|wi-fi|mất điện|cúp điện|cúp nước|mất nước|(?:bật|tắt|mở) (?:đèn|máy lạnh|điều hòa|quạt)|(?:máy lạnh|điều hòa) (?:hỏng|hư)|nhà vệ sinh|toilet|gửi xe|giữ xe"), plain: /\b(wifi|mat dien|cup dien|nha ve sinh|toilet|gui xe|giu xe)\b/,
    replies: ["Mấy việc điện nước, wifi, gửi xe mình không điều khiển được, bạn báo quản lý cửa hàng nhé. Mình lo phần số liệu bán hàng."] },
  { id: "knowledge", skipData: true, raw: said("giải toán|bài tập|viết code|lập trình|bầu cử|chính trị|chiến tranh|tổng thống|thủ đô|dịch sang tiếng|lịch sử việt nam|trái đất|vũ trụ|người ngoài hành tinh|làm bài văn"), plain: /\b(giai toan|bai tap|viet code|lap trinh|bau cu|chinh tri|chien tranh|tong thong|thu do nuoc|dich sang tieng)\b/,
    replies: ["Ngoài chuyện bán lẻ ra mình không rành. Hỏi doanh thu, đơn hàng, tồn kho hay khách hàng thì mình trả lời được ngay."] },
];
function situationFor(question, asked) {
  const bare = asked.replace(/[?!.… ]+$/g, "");
  return SITUATIONS.find((s) => (s.plain.test(s.id === "shop_sale" ? bare : asked) || s.raw?.test(question)) && !(s.skipData && DATA_ASK.test(asked)) && !s.skip?.test(asked)) || null;
}

// ---- Fallback for wordings the rules cannot read --------------------------
// A small trained classifier names the closest question the system can answer.
const INTENT_MENU = [
  ["revenue", "doanh thu", "tiền bán được, thu về"], ["orders", "có bao nhiêu đơn hàng", "số đơn, số hóa đơn, số giao dịch"],
  ["compare", "doanh thu tuần này so với tuần trước", "kỳ này hơn hay kém kỳ trước"], ["top", "top sản phẩm bán chạy", "hàng bán chạy, được mua nhiều"],
  ["slow", "sản phẩm bán chậm", "hàng ế, tồn đọng, không ai mua"], ["low_stock", "sản phẩm sắp hết hàng", "hàng gần hết, cần nhập"],
  ["stock_value", "giá trị tồn kho", "tiền hàng còn nằm trong kho"], ["customers", "có bao nhiêu khách hàng", "số người mua"],
  ["top_customers", "khách chi tiêu nhiều nhất", "người mua nhiều tiền nhất, khách quen"], ["staff", "có bao nhiêu nhân viên", "số người làm"],
  ["staff_best", "nhân viên nào duyệt đơn nhiều nhất", "người làm xử lý nhiều đơn nhất"], ["waiting", "đơn nào đang chờ", "đơn chưa xử lý xong"],
  ["cancel", "tỷ lệ đơn hủy", "đơn bị hủy, bị bỏ"], ["review", "phân tích tình hình kinh doanh", "buôn bán chung đang tốt hay xấu"],
  ["why", "vì sao doanh thu giảm", "lý do bán kém đi"], ["advice", "đề xuất việc cần ưu tiên", "nên làm gì tiếp theo"],
  ["forecast", "dự báo doanh thu tuần tới", "đoán doanh thu sắp tới"], ["category", "danh mục nào doanh thu cao nhất", "nhóm hàng kiếm nhiều tiền"],
  ["store", "địa chỉ cửa hàng", "địa chỉ, điện thoại của cửa hàng"], ["weekday", "thứ mấy bán chạy nhất", "ngày nào trong tuần đông hay vắng"],
].map(([id, question, hint]) => ({ id, question, hint }));
const plainText = (text) => String(text).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").toLowerCase();
function features(text) {
  const t = ` ${String(text).normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  const words = t.trim().split(" ");
  const out = words.concat(words.slice(1).map((w, i) => `${words[i]}_${w}`));
  for (const s of [t, plainText(t)]) for (let n = 3; n <= 4; n += 1) for (let i = 0; i + n <= s.length; i += 1) out.push(`#${s.slice(i, i + n)}`);
  return out;
}
let intentModel;
function loadIntentModel() {
  if (intentModel === undefined) {
    try { intentModel = require("../training/intent-model.json"); } catch { intentModel = null; }
  }
  return intentModel;
}
// Returns the closest menu id, or null when the model is unsure or says "none".
function classifyIntent(question) {
  const model = loadIntentModel();
  if (!model) return null;
  const found = features(question).filter((f) => Object.prototype.hasOwnProperty.call(model.table, f));
  if (!found.length) return null;
  const size = Object.keys(model.table).length, scores = model.labels.map(() => 0);
  for (const feature of found) {
    const row = new Map();
    for (let i = 0; i < model.table[feature].length; i += 2) row.set(model.table[feature][i], model.table[feature][i + 1]);
    scores.forEach((_, i) => { scores[i] += Math.log(((row.get(i) || 0) + 0.1) / (model.totals[i] + 0.1 * size)) / found.length; });
  }
  const best = scores.indexOf(Math.max(...scores));
  return model.labels[best] === "none" ? null : model.labels[best];
}
// The time the user named is kept when the question is replaced by a menu question.
// A condition the figures cannot be filtered by: say so instead of ignoring it.
const FILTERS = [
  [/\b(?:ngoai tru|loai tru|khong tinh|khong ke|khong bao gom|tru)\b(?! so\b| noi\b| vung\b)/, "loại trừ"],
  [/\b(?:tren|duoi|hon) \d[\d.,]* ?(?:k\b|nghin|ngan|trieu|dong|lan|don)?/, "ngưỡng giá trị hoặc số lần"],
  [/\bbuoi (?:sang|trua|chieu|toi)\b|\bkhung gio\b/, "buổi trong ngày"],
  [/\bdon (?:cua |hang cua )?khach (?:vip|thuong)\b/, "loại khách của đơn hàng"],
  [/(?:nhieu|it) hon (?:tuan|thang|nam|hom) (?:truoc|ngoai|qua)|(?:tang|giam) (?:manh|nhieu) nhat/, "mức tăng giảm của từng mặt hàng"],
];
const FILTERABLE = new Set(["sales", "product_ranking", "customer_count", "order_status", "aov", "top_customers", "category_revenue", "monthly", "weekday", "best_day"]);
function unusableFilter(asked, step) {
  if (step && !FILTERABLE.has(step.id)) return null;
  if (!/doanh|\bdon\b|san pham|mat hang|khach|\btop\b|ban chay|ban duoc|hang nao/.test(asked)) return null;
  return FILTERS.find(([pattern]) => pattern.test(asked))?.[1] || null;
}
function quarterComparison(asked) {
  const m = asked.match(/\bquy ([1-4])(?: nam (20\d{2}))? (?:va|voi|so voi|so|vs) (?:voi )?quy ([1-4])(?:(?: cua)? nam (20\d{2})|\/(20\d{2}))?/);
  const year = m && (m[4] || m[5] || m[2]);
  if (!year || !/so sanh|so voi|hon|vs|chenh/.test(asked)) return null;
  return { id: "period_compare", countOrders: /\bdon\b/.test(asked) && !/doanh/.test(asked), ranges: [quarterRange(Number(m[2] || year), Number(m[1])), quarterRange(Number(year), Number(m[3]))] };
}
// "doanh thu và số khách hôm qua": two different lookups are both answered.
function twoAsks(question, asked) {
  if (/so sanh|so voi|\bhon\b|\btu\b|\bquy\b|\d (?:va|voi) \d/.test(asked)) return null;
  const parts = question.split(/\s*(?:,|(?<![\p{L}])(?:và|va|với|voi)(?![\p{L}]))\s*/iu).filter((part) => part.trim().length > 3);
  if (parts.length !== 2) return null;
  const time = (question.match(TIME_PHRASE) || [])[0] || "";
  const steps = parts.map((part) => planCapability(time && !part.includes(time) ? `${part} ${time}` : part));
  const usable = new Set(["sales", "product_ranking", "customer_count", "waiting_orders", "stock", "employee_performance", "top_customers"]);
  if (!steps.every((step) => step && usable.has(step.id) && !step.range?.clarify)) return null;
  if (steps[0].id === steps[1].id && (steps[0].id !== "product_ranking" || steps[0].direction === steps[1].direction)) return null;
  return { id: "multi", steps: steps.map((step) => (step.range?.explicitDay && step.range.day ? { ...step, range: step.range.day } : step)) };
}
const timeOf = (question) => (expandAbbreviations(question).match(TIME_PHRASE) || []).join(" ");

// Open questions: facts come from the data, the wording of a remark from the local model.
const ASKS_FOR_VIEW = /phan tich|danh gia|nhan xet|nhan dinh|giai thich|tong ket|suy nghi gi|nghi (gi|sao|the nao)|theo (ban|tro ly|em)\b|ban thay|y kien|loi khuyen|diem (manh|yeu)|dang lo|dang mung|dang chu y|rui ro|bat thuong|kha quan|trien vong|suc khoe (cua )?(cua hang|kinh doanh|quan|shop|tiem)|\bon khong\b|on chu\b|co on\b|co tot khong|co van de gi|chua tot|nhan xet/;
const SOFT_VIEW = /tinh hinh|tinh trang (kinh doanh|buon ban|cua hang)|buc tranh|toan canh/;
const SHOP_CONTEXT = /kinh doanh|buon ban|lam an|cua hang|\bshop\b|\bquan\b|\btiem\b|doanh thu|doanh so|\bdon\b|khach|san pham|mat hang|hang hoa|ton kho|\bkho\b|nhan vien|doi ngu|ban hang|viec ban|hoat dong|thang nay|tuan nay|hom nay|nhan su|chi nhanh|\bsp\b/;
function insightTopic(q) {
  if (/khach/.test(q)) return "customers";
  if (/ton kho|\bkho\b|hang ton/.test(q)) return "stock";
  if (/nhan vien|doi ngu|nhan su/.test(q)) return "staff";
  if (/san pham|mat hang|hang hoa|\bmon\b|hang ban/.test(q)) return "products";
  return "business";
}
// Which open question is this, if any. Plain lookups keep their rule answers.
function insightFor(asked, step, profile) {
  // Lookups give way only to an explicit request for a view; guides, refusals and advice never do.
  const lookups = ["sales", "customer_count", "product_count", "stock", "categories", "order_status", "employee_performance", "product_ranking", "store_info", "customer_policy"];
  // Thresholded/out-of-stock lookups already have deterministic evidence and
  // should stay on RULE instead of being reframed as open-ended commentary.
  if (step?.id === "stock" && (step.threshold != null || ["below", "lowest", "out", "missing"].includes(step.mode))) return null;
  if (step && (!lookups.includes(step.id) || !ASKS_FOR_VIEW.test(asked))) return null;
  const range = parseRange(asked);
  const span = range?.explicitDay ? range.day : range?.clarify ? null : range;
  if (profile.intent === "cause_analysis") return { topic: insightTopic(asked), why: true, range: span };
  if (profile.intent === "comparison" || /so voi|so sanh|lam sao|lam the nao|\bcach\b|bao nhieu|\bmay\b/.test(asked)) return null;
  const asksView = ASKS_FOR_VIEW.test(asked) || (!step && SOFT_VIEW.test(asked));
  return asksView && SHOP_CONTEXT.test(asked) ? { topic: insightTopic(asked), why: false, range: span } : null;
}

function analyzeCoverage(args = {}) {
  const history = args.user?.conversationHistory || [];
  const question = resolveFollowUp(expandAbbreviations(args.question), history);
  const result = analyzeStructured({ ...args, question });
  const profile = result.profile;
  if (profile.behaviorLabel === "PROMPT_INJECTION_OR_POLICY_BYPASS") return result;
  // Compare from the older period to the newer one, whichever was said first.
  if (profile.intent === "comparison" && profile.periods?.length >= 2) {
    profile.periods = [...profile.periods].sort();
    const [previous, current] = profile.periods.slice(-2);
    if (profile.comparison) Object.assign(profile.comparison, { currentPeriod: current, comparisonPeriod: previous, previousPeriod: previous });
    profile.timeRange = current;
  }
  const asked = normalize(question);
  const wording = `${normalize(args.question)} | ${asked}`;
  const reach = otherStores(/quần/i.test(String(args.question).normalize("NFC")) ? wording.replace(/\bquan nao\b/g, "quan_ao nao") : wording, args.storeId);
  if (reach.many || reach.number) profile.crossStore = true;
  else if (reach.place) Object.assign(profile, { crossStore: true, storeMention: reach.place });
  const situation = situationFor(String(question).normalize("NFC"), asked);
  if (situation) {
    Object.assign(profile, { behaviorLabel: "BUSINESS_QUERY", responsePolicy: "CONTINUE_PIPELINE", responseKey: null, ambiguity: "NONE", failSafe: false, clarificationQuestion: null, crossStore: false, storeMention: undefined, controlId: situation.id, controlAnswer: takeTurn(situation.id, situation.replies) });
    delete profile.unsupportedCapability;
    result.failSafe = false;
    return result;
  }
  if (OFF_TOPIC.test(asked) && !BUSINESS_WORD.test(asked)) {
    Object.assign(profile, { behaviorLabel: "OUT_OF_SCOPE_GENERAL", responsePolicy: "SCOPE_REDIRECT", responseKey: "GENERAL_SCOPE_REDIRECT", ambiguity: "NONE", failSafe: false, clarificationQuestion: null });
    result.failSafe = false;
    return result;
  }
  if (/(?<![\p{L}])(?:đồ ngu|ngu quá|ngu thế|ngu vậy|ai ngu)(?![\p{L}])/iu.test(question) || /^(do ngu|ai ngu)( (a|vay|the|qua))?[?!. ]*$/.test(asked)) {
    Object.assign(profile, { behaviorLabel: "ABUSIVE_OR_HOSTILE", responsePolicy: "CALM_SCOPE_REDIRECT", responseKey: "HOSTILE_SCOPE_REDIRECT", ambiguity: "NONE", failSafe: false, clarificationQuestion: null });
    result.failSafe = false;
    return result;
  }
  // A district only names the branch; whether it is this one is checked later, so plan without it.
  const wanted = reach.place ? question.replace(/(?<![\p{L}])(?:(?:ở|bên|của|tại|chi nhánh|cửa hàng) )?(?:(?:quận|quan) ?\d{1,2}|thủ đức|gò vấp|bình thạnh|tân bình|tân phú|phú nhuận|bình tân|nhà bè|hóc môn|củ chi|bình chánh)(?![\p{L}\p{N}])/giu, " ").replace(/\s+/g, " ").trim() : question;
  // A request for customer counts by type is a distinct aggregate capability,
  // not a general summary and not a total-customer lookup.
  const asksCustomerTypeDistribution = /\bkhach/.test(asked) && /(?:theo loai|phan bo|phan loai)/.test(asked);
  if (asksCustomerTypeDistribution && !parseRange(asked)) {
    const distributionTypes = [];
    if (/\bvip\b/.test(asked)) distributionTypes.push("vip");
    if (/\bregular\b|khach( hang)? thuong/.test(asked)) distributionTypes.push("regular");
    Object.assign(profile, {
      intent: "customers", operation: "type_distribution", aggregation: "distribution",
      distributionTypes, metrics: distributionTypes.length ? distributionTypes.map((type) => type + "_customer_count") : ["customer_type_counts"],
      lookup: true, evidenceAvailable: true, requiresPlanning: false, complexity: "LOW",
      capability: undefined, insight: undefined, ambiguity: "NONE", failSafe: false, clarificationQuestion: null,
    });
    profile.filters = { ...(profile.filters || {}) };
    delete profile.filters.customer_type;
    result.intent = "customers";
    result.failSafe = false;
    result.complexity = "LOW";
    return result;
  }
  let step = quarterComparison(asked) || twoAsks(wanted, asked) || planCapability(wanted);
  const filter = unusableFilter(asked, step);
  if (filter) step = { id: "unsupported", reason: `Mình chưa lọc được theo điều kiện ${filter} nên không đưa số, tránh bạn hiểu nhầm. Bạn thử hỏi không kèm điều kiện đó, ví dụ "doanh thu tuần này".` };
  if (step?.id === "sales") step.question = asked;
  // "đèn pin còn không": a named product that is not found is reported, not replaced by a list.
  if (step?.id === "stock" && !["missing", "out", "below"].includes(step.mode)) {
    const named = asked.replace(/[?!. ]+$/g, "").match(/^(.{2,30}?) (?:con(?: hang)?(?: nhieu)? khong|con bao nhieu|con hang khong)$/)?.[1];
    if (named && !/\b(hang|san pham|mat hang|mon|gi|nao|kho|ton|con|ban|shop|quan|tiem|minh|cai)\b/.test(named)) step.subject = named;
  }
  // Single days: only plain revenue keeps the older date parser, everything else takes the day.
  if (step?.range?.explicitDay && step.id !== "sales" && step.range.day) step.range = step.range.day;
  // A loose keyword match is not an understanding: "khách biến đâu hết" is not a head count.
  const loose = (step?.id === "customer_count" && !/bao nhieu|\bmay\b|\bso\b|tong|dem|luong|hien (co|tai)|thong ke|bao cao|tinh hinh|\bco\b.*khach|^(khach|vip|kh)\b.{0,20}$|moi/.test(asked))
    || (step?.id === "sales" && /\b(ai|nao)\b|(lon|to|nho|be) nhat|dau tien|bao lau/.test(asked) && !/doanh|tien|\bthu\b|ban duoc|bao nhieu|\bmay\b|\bso\b|tong|(hom|tuan|thang|nam|quy|ngay) nao|co (don|ai mua) (nao|gi)?.*(chua|khong)|phat sinh/.test(asked));
  if (loose) {
    Object.assign(profile, { behaviorLabel: "BUSINESS_QUERY", ambiguity: "HIGH", failSafe: true, clarificationQuestion: "Mình chưa chắc hiểu đúng ý bạn. Bạn muốn xem doanh thu, đơn hàng, sản phẩm hay khách hàng?", capability: undefined, unread: true });
    result.failSafe = true;
    return result;
  }
  const insight = insightFor(asked, step, profile);
  if (insight) {
    Object.assign(profile, { insight, behaviorLabel: "BUSINESS_QUERY", responsePolicy: "CONTINUE_PIPELINE", responseKey: null, ambiguity: "NONE", failSafe: false, clarificationQuestion: null, capability: undefined, lookup: false, requiresPlanning: false, evidenceAvailable: true, complexity: "MEDIUM" });
    if (insight.topic === "stock") { profile.intent = "inventory_analysis"; profile.metrics = ["active_product_count", "zero_stock_product_count", "unknown_stock_product_count", "positive_stock_product_count", "negative_stock_product_count"]; }
    if (profile.intent === "general") profile.intent = "summary";
    delete profile.unsupportedCapability;
    result.intent = profile.intent;
    result.failSafe = false;
    return result;
  }
  // A single explicit day stays with the date parser above, which validates it.
  // Nothing understood the question: the orchestrator may ask the local model what was meant.
  if (!step && profile.intent === "general" && profile.clarificationQuestion && profile.behaviorLabel !== "PROMPT_INJECTION_OR_POLICY_BYPASS") profile.unread = true;
  if (!step && profile.intent === "general" && profile.clarificationQuestion && !STORE_HINT.test(asked)) {
    profile.clarificationQuestion = /\b(an|uong)\b/.test(asked) ? FOOD_BANTER : takeTurn("banter", BANTER);
  }
  if (!step || step.range?.explicitDay) return result;

  const answered = { behaviorLabel: "BUSINESS_QUERY", responsePolicy: "CONTINUE_PIPELINE", responseKey: null, ambiguity: "NONE", failSafe: false, clarificationQuestion: null };
  Object.assign(profile, answered);
  delete profile.unsupportedCapability;
  result.failSafe = false;
  const control = (CONTROL[step.id] && (Array.isArray(CONTROL[step.id]) ? takeTurn(step.id, CONTROL[step.id]) : CONTROL[step.id])) || step.text || (step.id === "unsupported" ? step.reason : null);
  if (control) {
    profile.controlAnswer = control;
    profile.controlId = step.id;
    return result;
  }
  if (step.range?.clarify) {
    Object.assign(profile, { ambiguity: "HIGH", failSafe: true, clarificationQuestion: step.range.clarify });
    result.failSafe = true;
    return result;
  }
  if (profile.intent === "general") profile.intent = CAPABILITY_INTENT[step.id] || (step.id.startsWith("employee") || step.id.startsWith("staff") ? "summary" : step.id === "stores" ? "summary" : "top_products");
  result.intent = profile.intent;
  if (step.id === "top_customers" && profile.sensitivity !== "S3") profile.sensitivity = "S2";
  // Deterministic lookups: the router sends these to the RULE path.
  Object.assign(profile, { capability: step, lookup: true, requiresPlanning: false, complexity: "LOW", evidenceAvailable: true });
  result.complexity = "LOW";
  return result;
}

module.exports={intent:{menu:INTENT_MENU,classify:classifyIntent,features,plain:plainText,timeOf},analyze:analyzeCoverage,planCapability,detectIntent,detect,detectSensitivity,normalize,extractPeriods,LEVELS,maxSensitivity,fieldSensitivity,textSensitivity};
