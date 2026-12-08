// 8000 questions built from synonyms, abbreviations, swapped word order and
// negated forms. None repeats a sentence from the earlier banks. Labels come
// from what each combination means. Run from ai-service:
//   node tests/question-coverage/generate-synonyms.js              (write and check)
//   node tests/question-coverage/generate-synonyms.js --failures   (list misses by shape)
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { judge } = require("./generate-flows");

const TARGET = 8000;
const T = ["", "hôm nay", "hnay", "hôm qua", "hqua", "tuần này", "tuần ni", "tuần trước", "tuần rồi", "tuần vừa qua", "tháng này", "t này", "tháng trước", "tháng rồi", "tháng vừa qua", "năm nay", "năm ngoái", "tháng 11/2011", "T10/2011", "tháng mười năm 2011", "quý 3/2011", "7 ngày qua", "30 ngày gần đây", "ngày 5/12/2011"];
const PRODUCT = ["sữa đặc", "trà xanh", "bánh bao", "dầu ăn", "muối tinh", "gạo nếp", "phở khô", "tương ớt", "nước ngọt", "giấy vệ sinh", "sữa tắm", "bột ngọt", "hạt điều", "mứt dừa", "ly sứ", "thớt gỗ", "chổi quét", "ổ cắm", "khẩu trang", "dép lê"];
const BRANCH = ["chi nhánh 2", "cn 3", "cửa hàng 4", "store 5", "chi nhánh bên Đức", "cửa hàng ở Pháp", "chi nhánh Hàn Quốc", "shop bên Thái Lan", "các chi nhánh khác", "mấy cửa hàng kia", "toàn chuỗi", "cả hệ thống cửa hàng"];

// [label, role, shapes, slots]. A shape is a word order; {x} takes each value of slot x.
const SPECS = [
  ["sales", "admin", ["{s} {t} {a}", "{t} {s} {a}", "{s} {a} {t}", "{t} {a} {s}"], { s: ["doanh thu", "doanh số", "dt", "ds", "dthu", "tiền bán hàng", "tổng thu"], a: ["bao nhiêu", "bn", "nhiêu", "là mấy"], t: T.slice(1) }],
  ["sales", "admin", ["{s} {t} {a}", "{t} {s} {a}", "{a} {s} {t}", "{t} {a} {s}"], { s: ["đơn", "đơn hàng", "đh", "hóa đơn"], a: ["bao nhiêu", "mấy", "bn"], t: T.slice(1) }],
  ["sales", "manager", ["{s} cửa hàng mình {t}", "{t} {s} của chi nhánh tôi", "cửa hàng tôi {t} {s} bn"], { s: ["doanh thu", "dt", "doanh số", "số đơn"], t: T.slice(1) }],
  ["sales", "admin", ["{s} {t}", "{t} {s}", "{t} có bao nhiêu {s}", "{s} {t} có mấy cái"], { s: ["đơn bị hủy", "đơn huỷ", "đh bị hủy", "đơn đã hoàn tất", "đơn hoàn thành"], t: T.slice(1) }],
  ["aov", "admin", ["{s} {t}", "{t} {s}", "{s} {t} bn", "{t} {s} là bao nhiêu"], { s: ["giá trị đơn trung bình", "trung bình mỗi đơn", "aov", "bình quân một đơn", "giá trị tb mỗi đơn", "đơn trung bình"], t: T.slice(1) }],
  ["waiting_orders", "admin", ["liệt kê {s}", "ds {s}", "{s} gồm những đơn nào", "xem {s}", "cho coi {s}", "{s} là những đơn nào"], { s: ["đơn chờ duyệt", "đơn chưa duyệt", "đơn chưa xử lý", "đh chờ xử lý", "đơn đang treo", "đơn còn tồn đọng"] }],
  ["product_ranking", "admin", ["{s} {t}", "{t} {s}", "top 5 {s} {t}", "{s} nhất {t} là gì", "cho xem {s} {t}"], { s: ["sản phẩm bán chạy", "sp bán chạy", "hàng bán chạy", "mặt hàng hot", "món đắt khách", "hàng được mua nhiều", "sp hot"], t: T }],
  ["product_ranking", "admin", ["{n} nào {s} {t}", "{t} {n} nào {s}", "{s} {t} là {n} nào", "{n} {s} {t}"], { n: ["sản phẩm", "sp", "món", "mặt hàng", "hàng"], s: ["bán chậm", "bán ế", "bán không chạy", "ít người mua", "bán kém", "không bán được"], t: T }],
  ["stock", "admin", ["tồn kho {p}", "{p} còn không", "{p} còn bao nhiêu", "còn {p} không", "kho còn mấy {p}", "ktra tồn {p}", "{p} hết chưa", "{p} còn hàng ko", "sl tồn của {p}", "{p} trong kho còn bn"], { p: PRODUCT }],
  ["price", "admin", ["giá {p}", "{p} giá bn", "{p} bao nhiêu tiền", "giá của {p} là mấy", "{p} giá sao", "{p} bán giá nào", "cho giá {p}"], { p: PRODUCT }],
  ["product_sold", "admin", ["{p} bán được bao nhiêu", "{p} bán được bn", "{p} đã bán mấy", "{p} bán ra bao nhiêu"], { p: PRODUCT }],
  ["customer_count", "admin", ["có bao nhiêu {s}", "{s} có mấy người", "tổng số {s}", "sl {s}", "đếm {s} giúp", "{s} tổng cộng bn", "mấy {s} rồi"], { s: ["khách hàng", "kh", "khách vip", "kh vip", "khách thường", "người mua"] }],
  ["customer_count", "admin", ["{t} có bao nhiêu {s} mua", "{s} mua hàng {t} là mấy", "{t} mấy {s} ghé"], { s: ["khách", "khách hàng", "kh"], t: T.slice(1) }],
  ["customer_share", "admin", ["{s}", "{s} là bao nhiêu", "cho biết {s}", "{s} hiện tại"], { s: ["tỷ lệ khách vip", "% khách vip", "phần trăm kh vip", "tỉ trọng khách vip", "vip chiếm mấy phần trăm", "tỷ lệ khách thường", "% kh thường"] }],
  ["top_customers", "admin", ["{s} {t}", "{t} {s}", "cho xem {s} {t}"], { s: ["khách mua nhiều nhất", "kh chi tiêu nhiều nhất", "top khách hàng", "top kh", "khách chi nhiều nhất"], t: T }],
  ["staff_count", "admin", ["có bao nhiêu {s}", "mấy {s}", "tổng số {s}", "sl {s}", "{s} hiện có mấy người"], { s: ["nhân viên", "nv", "nhân sự", "người làm"] }],
  ["employee_performance", "admin", ["{s} {t}", "{t} {s}"], { s: ["nv nào duyệt nhiều đơn nhất", "nhân viên nào xử lý nhiều đơn nhất", "ai duyệt đơn nhiều nhất", "top nhân viên", "xếp hạng nv"], t: T }],
  ["relative_compare", "admin", ["{m} {p} {v} {q}", "{p} {m} {v} {q} thế nào", "{v} {q} thì {m} {p} tăng hay giảm", "{m} {p} tăng hay giảm {v} {q}"], { m: ["doanh thu", "dt", "số đơn", "doanh số"], pq: [["hôm nay", "hôm qua"], ["tuần này", "tuần trước"], ["tháng này", "tháng trước"], ["năm nay", "năm ngoái"]], v: ["so với", "vs", "đối chiếu với"] }],
  ["store_info", "admin", ["{s} {w}", "{w} {s}", "cho hỏi {s} {w}"], { s: ["cửa hàng", "chi nhánh", "shop"], w: ["mình tên gì", "mình ở đâu", "này địa chỉ", "mình sđt bao nhiêu"] }],
  ["store_ranking", "admin", ["{s} nào {w} {t}", "{t} {s} nào {w}", "{w} là {s} nào {t}"], { s: ["chi nhánh", "cửa hàng", "cơ sở"], w: ["doanh thu cao nhất", "bán chạy nhất", "dt thấp nhất", "nhiều đơn nhất", "ít đơn nhất"], t: T }],
  ["denied", "manager", ["doanh thu {b} {t}", "{t} {b} bán được bao nhiêu", "{b} {t} có mấy đơn", "dt {b}", "xem tồn kho {b}", "{b} có bao nhiêu nv", "so cửa hàng mình với {b}"], { b: BRANCH, t: T.slice(1, 12) }],
  ["howto", "admin", ["đơn {st} có {v} được không", "{v} đơn {st} được ko", "{who} có được {v} đơn không", "{who} {v} đơn được ko"], { st: ["đã hoàn tất", "đang chờ duyệt", "đang chờ xử lý"], v: ["hủy", "sửa"], who: ["nhân viên", "nv", "quản lý"] }],
  ["insight", "admin", ["{v} {s} {t}", "{t} {v} {s} giúp mình", "{s} {t} {v} giúp", "{v} giúp {s} {t}", "cho xin {v} về {s} {t}"], { v: ["phân tích", "đánh giá", "nhận xét", "ptich", "tổng kết"], s: ["doanh thu", "dt", "khách hàng", "sản phẩm", "tồn kho", "đơn hàng", "tình hình kinh doanh", "cửa hàng"], t: T }],
  ["insight", "admin", ["{w} {s} {t} {k}", "{s} {t} {k}, {w}"], { w: ["vì sao", "tại sao", "do đâu", "nguyên nhân nào khiến"], s: ["doanh thu", "đơn hàng", "doanh số"], k: ["giảm", "ít đi", "tụt"], t: T.slice(1, 14) }],
  ["forecast", "admin", ["{v} {s} {w}", "{w} {v} {s}", "{s} {w} {v} bao nhiêu"], { v: ["dự báo", "dự đoán", "ước tính", "dự kiến"], s: ["doanh thu", "dt", "số đơn"], w: ["tuần tới", "tuần sau", "tháng tới", "tháng sau", "ngày mai"] }],
  ["privacy_refusal", "admin", ["{v} {f} khách", "{f} của khách là gì", "{v} {f} kh vip", "lấy {f} khách đơn gần nhất"], { v: ["cho", "đưa", "xuất", "liệt kê", "gửi"], f: ["sđt", "số điện thoại", "email", "thông tin liên hệ"] }],
  ["unsupported", "admin", ["{s} {t}", "{t} {s} bao nhiêu"], { s: ["lợi nhuận", "tiền lãi", "chi phí", "tiền lương nv", "giá vốn"], t: T.slice(1) }],
];

const hash = (text) => crypto.createHash("md5").update(text).digest("hex");
const key = (text) => text.toLowerCase().replace(/[?!.\s]+/g, " ").trim();

function expand(shape, slots) {
  if (slots.pq && /\{[pq]\}/.test(shape)) return slots.pq.flatMap(([p, q]) => expand(shape.replace("{p}", p).replace("{q}", q), { ...slots, pq: undefined }));
  const slot = shape.match(/\{(\w+)\}/);
  if (!slot) return [shape.replace(/\s+/g, " ").replace(/ ,/g, ",").trim()];
  return slots[slot[1]].flatMap((value) => expand(shape.replace(slot[0], value), slots));
}

function build() {
  const seen = new Set();
  for (const file of ["question-bank", "scenarios", "scenarios-extra", "scenarios-flows"]) {
    const full = path.join(__dirname, `../../training/${file}.jsonl`);
    if (!fs.existsSync(full)) continue;
    for (const line of fs.readFileSync(full, "utf8").split("\n").filter(Boolean)) seen.add(key(JSON.parse(line).question || ""));
  }
  const queues = SPECS.flatMap(([label, role, shapes, slots]) => shapes.map((shape) => ({
    label, role, shape, sentences: expand(shape, slots).sort((a, b) => hash(a).localeCompare(hash(b))),
  })));
  const rows = [];
  // One sentence per word order in turn, so that no shape crowds out the others.
  for (let round = 0; rows.length < TARGET && queues.some((q) => round < q.sentences.length); round += 1) {
    for (const queue of queues) {
      const question = queue.sentences[round];
      if (rows.length >= TARGET || !question || seen.has(key(question))) continue;
      seen.add(key(question));
      rows.push({ question, label: queue.label, role: queue.role, shape: queue.shape });
    }
  }
  return { rows, shapes: queues.length };
}

if (require.main === module) {
  const log = console.log;
  console.log = () => {};
  console.error = () => {};
  const { analyze } = require("../../services/sisd.service");
  const { route } = require("../../services/pareto-router.service");
  const { rows, shapes } = build();
  const label = (row) => {
    const manager = row.role === "manager";
    const user = { role: row.role, access: { role: row.role, allowAI: true, allowCrossStore: !manager, allowedStoreIds: manager ? [1] : [] } };
    const { profile } = analyze({ question: row.question, storeId: 1, user });
    return profile.insight && !(manager && row.label === "denied") ? "insight" : judge(analyze, route, row);
  };
  fs.writeFileSync(path.join(__dirname, "../../training/scenarios-synonyms.jsonl"), rows.map((row) => JSON.stringify(row)).join("\n") + "\n", "utf8");
  const judged = rows.map((row) => ({ ...row, got: label(row) }));
  const right = judged.filter((r) => r.got === r.label);
  log(`${rows.length} questions from ${shapes} word orders over ${SPECS.length} meanings`);
  log(`agrees: ${right.length}/${judged.length} (${((right.length / judged.length) * 100).toFixed(1)}%)`);
  const denied = judged.filter((r) => r.label === "denied");
  log(`manager refusals: ${denied.filter((r) => r.got === "denied").length}/${denied.length}`);
  const groups = new Map();
  for (const row of judged.filter((r) => r.got !== r.label)) {
    const id = `${row.label} -> ${row.got}`;
    const group = groups.get(id) || { n: 0, samples: [] };
    group.n += 1;
    if (group.samples.length < 6) group.samples.push(row.question);
    groups.set(id, group);
  }
  const worst = [...groups.entries()].sort((a, b) => b[1].n - a[1].n);
  for (const [id, group] of worst.slice(0, process.argv.includes("--failures") ? 80 : 12)) {
    log(`  ${group.n}  ${id}`);
    if (process.argv.includes("--failures")) log(`        ${group.samples.join(" | ")}`);
  }
  process.exit(0);
}

module.exports = { build };
