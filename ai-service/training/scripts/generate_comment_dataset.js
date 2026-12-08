// Training data for the model's only job on open questions:
// qualitative facts + question -> one Vietnamese remark.
// Synthetic only: no store records or figures. Run from ai-service:
//   node training/scripts/generate_comment_dataset.js
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "../..");
const source = (file) => fs.readFileSync(path.join(root, "services", file), "utf8");
const SYSTEM = JSON.parse(source("grounded-generation.service.js").match(/const COMMENT_SYSTEM = ("(?:[^"\\]|\\.)*");/)[1]);

// The fact sentences must stay identical to the ones the evidence module writes.
const FACT = {
  selling: "Có một vài mặt hàng bán chạy.",
  noSales: "Trong kỳ không có mặt hàng nào bán được.",
  idle: "Phần lớn mặt hàng không có đơn nào.",
  out: "Có mặt hàng đã hết hàng.",
  noneOut: "Chưa có mặt hàng nào hết hàng.",
  unknown: "Phần lớn mặt hàng chưa được nhập số liệu tồn kho.",
  staff: "Có số liệu số nhân viên và số đơn mỗi người đã duyệt.",
  vip: "Khách VIP chiếm rất ít, phần lớn là khách thường.",
  noPrevious: "Kỳ trước không có đơn nào, vì vậy không được nói tăng hay giảm.",
  cancelled: "Tỷ lệ đơn bị hủy đang cao.",
  small: "Số đơn trong kỳ rất ít.",
};
const evidence = source("evidence-orchestration.service.js");
for (const sentence of Object.values(FACT)) if (!evidence.includes(`"${sentence}"`)) throw new Error(`Fact changed in evidence module: ${sentence}`);
const METRICS = { orders: "Số đơn", revenue: "Doanh thu", buyers: "Số khách mua", average: "Giá trị mỗi đơn" };
const moved = (name, d) => `${name} ${d > 0 ? "tăng" : d < 0 ? "giảm" : "không đổi"} so với kỳ trước.`;

let seed = 42;
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const pick = (list) => list[Math.floor(random() * list.length)];
const chance = (p) => random() < p;
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const plain = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase();

const OPENERS = ["", "", "nhìn chung, ", "theo số liệu, ", "hiện tại, ", "trong kỳ này, ", "có thể thấy ", "số liệu cho thấy "];
const sentence = (...clauses) => `${capital(pick(OPENERS) + clauses.filter(Boolean).join(""))}.`;
const trend = (name, d) => `${name.toLowerCase()} ${d > 0 ? pick(["đang tăng", "đã tăng", "tăng"]) : d < 0 ? pick(["đang giảm", "đã giảm", "giảm"]) : pick(["không đổi", "giữ nguyên"])} so với kỳ trước`;

function business(topic, question) {
  const vip = topic === "customers" && chance(0.6);
  const noPrevious = chance(0.15), high = chance(0.35), small = chance(0.35);
  const directions = { orders: null, revenue: null, buyers: null, average: null, cancelled: null };
  if (!noPrevious) {
    directions.orders = pick([1, 1, -1, -1, 0]);
    directions.revenue = directions.orders === 0 ? pick([1, -1, 0]) : chance(0.8) ? directions.orders : -directions.orders;
    directions.average = directions.orders === 0 ? directions.revenue : directions.orders !== directions.revenue ? directions.revenue : pick([1, -1]);
    directions.buyers = chance(0.8) ? directions.orders : pick([1, -1, 0]);
    directions.cancelled = pick([1, -1, 0]);
  }
  const facts = [vip && FACT.vip, noPrevious && FACT.noPrevious,
    ...(noPrevious ? [] : Object.entries(METRICS).map(([key, name]) => moved(name, directions[key]))),
    high && FACT.cancelled, small && FACT.small].filter(Boolean);

  const asked = plain(question);
  const focus = /huy/.test(asked) && high ? "cancelled" : /khach|\bkh\b/.test(asked) ? "buyers" : /gia tri/.test(asked) ? "average" : /\bdon\b/.test(asked) ? "orders" : "revenue";
  const cancel = high && pick(["đáng chú ý là tỷ lệ đơn bị hủy đang cao", "tỷ lệ đơn bị hủy hiện đang cao", "điểm đáng lo là tỷ lệ đơn bị hủy cao"]);
  const few = small && pick(["số đơn trong kỳ rất ít nên chưa thể kết luận chắc chắn", "số đơn trong kỳ còn rất ít"]);
  const vipText = vip && "khách VIP chiếm rất ít, phần lớn là khách thường";
  const extra = (text) => text && `, ${text}`;
  let target;
  if (noPrevious) {
    const lead = pick(["kỳ trước không có đơn nào nên chưa thể so sánh", "chưa so sánh được vì kỳ trước không có đơn nào"]);
    target = sentence(lead, extra(focus === "buyers" && vipText ? vipText : cancel || few || vipText));
  } else if (focus === "cancelled") {
    target = sentence(cancel, extra(`còn ${trend("Số đơn", directions.orders)}`));
  } else {
    const other = focus === "revenue" ? "orders" : "revenue";
    const joint = directions[focus] === directions[other] ? " và " : ", trong khi ";
    // The verifier refuses a VIP remark next to a trend, so VIP is only mentioned without one.
    const tail = cancel || few;
    target = sentence(trend(METRICS[focus], directions[focus]), tail ? `, ${tail}` : `${joint}${trend(METRICS[other], directions[other]).replace(" so với kỳ trước", "")}`);
  }
  return { facts, directions, target };
}

function products() {
  const sold = chance(0.8), idle = !sold || chance(0.6);
  const facts = [sold ? FACT.selling : FACT.noSales, idle && FACT.idle].filter(Boolean);
  const target = !sold ? sentence(pick(["trong kỳ không có mặt hàng nào bán được", "chưa có mặt hàng nào bán được trong kỳ"]), ", phần lớn mặt hàng không có đơn nào")
    : idle ? sentence("có một vài mặt hàng bán chạy", pick([", nhưng ", ", tuy vậy "]), "phần lớn mặt hàng không có đơn nào")
      : sentence(pick(["cửa hàng có một vài mặt hàng bán chạy trong kỳ", "một vài mặt hàng đang bán chạy trong kỳ này"]));
  return { facts, directions: {}, target };
}

function stock() {
  const out = chance(0.6), unknown = chance(0.6);
  const facts = [out ? FACT.out : FACT.noneOut, unknown && FACT.unknown].filter(Boolean);
  const first = out ? pick(["đã có mặt hàng hết hàng", "một số mặt hàng đã hết hàng"]) : pick(["chưa có mặt hàng nào hết hàng", "hiện chưa mặt hàng nào bị hết hàng"]);
  return { facts, directions: {}, target: sentence(first, unknown && `${pick([", nhưng ", ", đồng thời "])}phần lớn mặt hàng chưa được nhập số liệu tồn kho`) };
}

const staff = () => ({
  facts: [FACT.staff], directions: {},
  target: sentence(pick(["cửa hàng đã có số liệu số nhân viên và số đơn mỗi người đã duyệt", "đã có số liệu về số đơn mà mỗi nhân viên đã duyệt", "số nhân viên và số đơn mỗi người duyệt đã được ghi nhận đầy đủ"])),
});

const scenario = (topic, question) => (topic === "products" ? products() : topic === "stock" ? stock() : topic === "staff" ? staff() : business(topic, question));

// Open-question wordings, kept apart from the 100 test questions.
function wordings() {
  const verbs = ["phân tích", "đánh giá", "nhận xét", "cho ý kiến về", "nhận định giúp mình về", "bạn nghĩ gì về", "xem giúp và đánh giá", "tổng kết"];
  const subjects = ["tình hình kinh doanh", "doanh thu", "doanh số", "việc bán hàng", "đơn hàng", "đơn bị hủy", "khách hàng", "lượng khách", "khách VIP", "sản phẩm", "mặt hàng", "hàng hóa", "tồn kho", "kho hàng", "nhân viên", "đội ngũ nhân viên", "cửa hàng"];
  const times = ["", " hôm nay", " tuần này", " tuần trước", " tháng này", " tháng trước", " dạo này", " gần đây", " quý này", " năm nay"];
  const endings = ["", " giúp mình", " nhé", " với", " xem sao"];
  const list = [];
  for (const verb of verbs) for (const subject of subjects) for (const time of times) list.push(`${verb} ${subject}${time}${pick(endings)}`);
  for (const subject of subjects) for (const time of times) list.push(`${subject}${time} có ổn không`, `${subject}${time} có gì đáng lo không`, `vì sao ${subject}${time} kém đi`);
  return list.map((q) => [random(), q]).sort((a, b) => a[0] - b[0]).map(([, q]) => q);
}

async function main() {
  const say = console.log;
  console.log = () => {};
  console.error = () => {};
  process.env.LLM_PROVIDER = "none";
  require(path.join(root, "tests/question-coverage/fake-backend"));
  const ai = require(path.join(root, "services/ai.service"));
  const { commentProblem } = require(path.join(root, "services/semantic-reanchoring.service"));
  const { questions: held } = require(path.join(root, "tests/question-coverage/llm-questions"));
  const user = { role: "admin", access: { role: "admin", allowAI: true, allowCrossStore: true, allowedStoreIds: [] } };
  const topicOf = async (question) => (await ai.runPipeline({ question, user, storeId: 1, token: "t" })).queryProfile?.insight?.topic;

  const rejected = {};
  const row = (id, topic, question) => {
    const { facts, directions, target } = scenario(topic, question);
    const problem = commentProblem(target, { facts, directions });
    if (problem) { rejected[problem] = (rejected[problem] || 0) + 1; return null; }
    return {
      id, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: `SỐ LIỆU:\n- ${facts.join("\n- ")}\nCÂU HỎI: ${question}` }, { role: "assistant", content: target }],
      metadata: { format: "comment", topic, question, facts, directions, syntheticFixture: true },
    };
  };

  const open = [];
  const heldSet = new Set(held);
  for (const question of wordings()) {
    if (heldSet.has(question)) continue;
    const topic = await topicOf(question);
    if (topic) open.push({ question, topic });
  }
  const rows = [];
  for (let i = 0; rows.length < 3000 && i < 12000; i += 1) {
    const { question, topic } = open[i % open.length];
    const made = row(`COMMENT_V1_${String(i).padStart(5, "0")}`, topic, question);
    if (made) rows.push(made);
  }
  const test = [];
  for (const [i, question] of held.entries()) {
    const topic = await topicOf(question);
    let made = null;
    for (let tries = 0; topic && !made && tries < 5; tries += 1) made = row(`COMMENT_V1_TEST_${i}`, topic, question);
    if (made) test.push(made);
  }
  // Validation takes whole questions, so none of its wordings is seen in training.
  const validationQuestions = new Set(open.slice(0, Math.round(open.length * 0.08)).map((o) => o.question));
  const splits = { train: rows.filter((r) => !validationQuestions.has(r.metadata.question)), validation: rows.filter((r) => validationQuestions.has(r.metadata.question)), test };
  const out = path.join(root, "training/datasets/comment-v1");
  fs.mkdirSync(out, { recursive: true });
  for (const [name, list] of Object.entries(splits)) fs.writeFileSync(path.join(out, `${name}.jsonl`), list.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const distinct = new Set(rows.map((r) => r.messages[2].content)).size;
  say(JSON.stringify({ openWordings: open.length, train: splits.train.length, validation: splits.validation.length, test: test.length, distinctTargets: distinct, rejectedByVerifier: rejected }));
  process.exit(0);
}
main().catch((error) => { process.stderr.write(`${error.stack}\n`); process.exit(1); });
