// Trains the fallback intent classifier (Naive Bayes on words and character n-grams).
// Data is synthetic: the labelled question banks plus everyday wordings below.
// Run from ai-service:  node training/scripts/train_intent.js
const fs = require("fs");
const path = require("path");
const { features, plain } = require("../../services/sisd.service").intent;

const root = path.join(__dirname, "../..");
const SIMPLE = { stock: "low_stock", stock_value: "stock_value", customer_count: "customers", top_customers: "top_customers", staff_count: "staff", employee_performance: "staff_best", waiting_orders: "waiting", cancelled_products: "cancel", action_plan: "advice", forecast: "forecast", category_revenue: "category", store_info: "store", best_day: "weekday", weekday: "weekday", relative_compare: "compare" };
function target({ label, question }) {
  const q = plain(question);
  if (label === "sales") return /\bdon\b/.test(q) && !/doanh/.test(q) ? "orders" : "revenue";
  if (label === "product_ranking") return /cham|\be\b|it |kem/.test(q) ? "slow" : "top";
  if (label === "insight") return /vi sao|tai sao|nguyen nhan|ly do|do dau/.test(q) ? "why" : "review";
  if (label === "order_status") return /huy/.test(q) ? "cancel" : "none";
  return SIMPLE[label] || "none";
}

// Everyday wordings: every opener x phrase x ending becomes one example.
const PHRASES = {
  revenue: "tiền bán được|thu được mấy đồng|tiền về|tiền vào|két được bao nhiêu|kiếm được bao nhiêu|thu nhập của quán|tiền hàng thu về|bán ra được mấy triệu|hầu bao hôm nay",
  orders: "chốt được mấy đơn|mấy cái bill|bao nhiêu lượt giao dịch|có ai đặt hàng chưa|số hóa đơn|được bao nhiêu cuốc đơn|lên được mấy đơn|khách đặt mấy lần",
  compare: "khá hơn kỳ trước chưa|hơn hay thua hôm qua|có ế hơn tuần rồi không|nhỉnh hơn tháng trước không|đỡ hơn năm ngoái chưa|tụt so với trước không",
  top: "món nào hút khách|hàng nào đi nhanh|cái gì được lấy nhiều|món tủ của quán|hàng nào đắt khách|thứ gì bán vèo vèo|mặt hàng gánh doanh số|đồ nào khách mê",
  slow: "hàng nằm im|đồ đắp chiếu|món không ai ngó|hàng tồn đọng|thứ gì bán ì ạch|mặt hàng nên ngừng nhập|đồ phủ bụi|món ít người đụng tới|hàng nên thanh lý",
  low_stock: "món gì gần cạn|cần lấy thêm hàng gì|kho sắp trống thứ nào|đồ nào sắp đứt hàng|thiếu hàng gì|cái gì cần bổ sung gấp|hàng nào còn lèo tèo",
  stock_value: "chôn bao nhiêu vốn trong kho|hàng trong kho đáng giá mấy tiền|vốn đọng ở kho|kho đang chứa bao nhiêu tiền hàng",
  customers: "người mua đông cỡ nào|mấy người từng ghé|tệp người mua|lượng người quen mua|có bao nhiêu mối",
  top_customers: "khách ruột|mối sộp|ai chịu chi|người mua đậm nhất|khách quen mua nhiều tiền|ai đổ tiền vào quán nhiều nhất|khách xịn nhất",
  staff: "quân số|đội mình mấy người|bên mình mấy đứa làm|số người đang làm|nhân sự đông không",
  staff_best: "ai làm năng nổ nhất|đứa nào chăm nhất|người xử lý nhiều bill nhất|ai gánh việc|nhân viên siêng nhất",
  waiting: "bill nào chưa xong|đơn bị ngâm|còn việc đơn nào tồn|đơn nào chưa ai đụng|đơn đang kẹt",
  cancel: "khách bùng hàng nhiều không|đơn bị bỏ ngang|tỷ lệ boom hàng|bao nhiêu phần trăm đơn xịt|khách quay xe nhiều không",
  review: "quán đang sao rồi|làm ăn khấm khá không|tiệm có sống được không|nhìn chung buôn bán|tổng thể đang ổn hay đuối|sức khỏe cửa tiệm",
  why: "sao vắng thế|cớ gì bán không được|sao tiền về ít|vì đâu ế ẩm|sao khách biến đâu hết|tại đâu mà đuối",
  advice: "giờ làm gì cho khá lên|chỉ mình hướng đi|nên dồn sức vào đâu|tính sao để đỡ ế|bước tiếp theo nên là gì|mách nước giúp",
  forecast: "sắp tới được bao nhiêu|đoán thử tuần sau|tới đây thu cỡ nào|liệu tháng sau ra sao|ước chừng kỳ tới",
  category: "nhóm hàng nào ra tiền|ngành nào gánh quán|loại hàng nào ăn nên làm ra|dòng hàng nào kiếm khá",
  store: "tiệm nằm đường nào|quán ở chỗ nào|số liên lạc của quán|số máy của tiệm|địa chỉ để khách tới",
  weekday: "hôm nào trong tuần đông|ngày nào trong tuần vắng|thứ mấy khách ghé nhiều|cuối tuần hay đầu tuần đắt hàng",
  none: "mấy giờ mở cửa|ai đi làm hôm nay|cho xem ảnh|xuất ra file excel|in ra giấy|quên mật khẩu|giao hàng trễ|đổi ngôn ngữ|máy in kẹt giấy|khách cãi nhau với nhân viên|con chó nhà mình|ăn cơm chưa|giờ nào đông|mua kèm với món gì|đơn bé nhất|đơn khủng nhất|cài app thế nào|đổi ca làm",
};
const OPENERS = ["", "cho hỏi ", "ê ", "xem giúp ", "này, ", "sếp hỏi "];
const ENDINGS = ["", " vậy", " nhỉ", " thế", " hôm nay", " tuần này", " dạo này", " tháng này", " không"];

const rows = [];
const seen = new Set();
const add = (label, question, weight = 1) => { if (!seen.has(question)) { seen.add(question); rows.push([label, question, weight]); } };
for (const name of ["question-bank", "scenarios", "scenarios-extra", "scenarios-flows", "scenarios-synonyms"]) {
  const file = path.join(root, `training/${name}.jsonl`);
  if (fs.existsSync(file)) for (const line of fs.readFileSync(file, "utf8").trim().split("\n")) { const row = JSON.parse(line); add(target(row), row.question); }
}
for (const [label, list] of Object.entries(PHRASES)) for (const phrase of list.split("|")) for (const opener of OPENERS) for (const ending of ENDINGS) add(label, `${opener}${phrase}${ending}`);

const counts = {}, totals = {}, df = new Map();
for (const [label, question] of rows) for (const feature of features(question)) {
  (counts[label] ||= new Map()).set(feature, (counts[label].get(feature) || 0) + 1);
  df.set(feature, (df.get(feature) || 0) + 1);
}
const vocabulary = [...df].filter(([, n]) => n >= 4).map(([f]) => f);
const keep = new Set(vocabulary);
const labels = Object.keys(counts).sort();
for (const label of labels) totals[label] = [...counts[label]].reduce((s, [f, n]) => s + (keep.has(f) ? n : 0), 0);
const table = {};
for (const feature of vocabulary) table[feature] = labels.flatMap((label, i) => (counts[label].get(feature) ? [i, counts[label].get(feature)] : []));
const out = path.join(root, "training/intent-model.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ labels, totals: labels.map((l) => totals[l]), table }));
console.log(JSON.stringify({ examples: rows.length, labels: labels.length, features: vocabulary.length, sizeMB: +(fs.statSync(out).size / 1e6).toFixed(1) }));
