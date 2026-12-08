// 100 open questions that need the local model: analysis, judgement, "why".
// Run from ai-service to check they all take the model's path:
//   node tests/question-coverage/llm-questions.js
const questions = [
  // Whole business
  "phân tích tình hình kinh doanh của cửa hàng", "đánh giá hiệu quả bán hàng tháng 11/2011", "nhận xét giúp mình việc buôn bán dạo này", "tổng kết tình hình cửa hàng tuần này",
  "theo bạn cửa hàng đang làm ăn ra sao", "bạn thấy quán mình dạo này có ổn không", "cho mình ý kiến về doanh thu tháng này", "việc kinh doanh có gì đáng lo không",
  "tình hình buôn bán có khả quan không", "đánh giá sức khỏe cửa hàng giúp mình", "điểm mạnh điểm yếu của cửa hàng là gì", "có gì bất thường trong việc bán hàng gần đây không",
  "nhận định về doanh số tháng 10/2011", "phân tích doanh thu quý 3/2011", "giải thích tình hình doanh thu giúp mình", "cửa hàng có rủi ro gì cần để ý",
  "tóm lại làm ăn tháng này có đáng mừng không", "bức tranh kinh doanh tổng thể thế nào", "đánh giá năm 2011 của cửa hàng", "mình nên nghĩ sao về doanh thu tuần này",
  // Why
  "vì sao doanh thu giảm", "tại sao đơn hàng ít đi", "nguyên nhân nào khiến doanh số đi xuống", "sao doanh thu tháng này thấp vậy, giải thích giúp",
  "tại sao doanh thu tháng 11/2011 cao vậy", "vì sao cửa hàng vắng khách", "nguyên nhân đơn bị hủy nhiều là gì", "tại sao khách mua ít hơn trước",
  "vì sao giá trị đơn thấp đi", "do đâu mà doanh thu tụt", "lý do gì làm số đơn giảm", "giải thích vì sao tuần này bán chậm",
  // Orders
  "phân tích tình hình đơn hàng", "đánh giá việc xử lý đơn dạo này", "đơn hàng gần đây có gì đáng chú ý", "nhận xét về lượng đơn tháng này",
  "tình hình đơn hủy có đáng lo không", "đơn hàng tháng 11/2011 có khả quan không", "bạn thấy số đơn tuần này có ổn không", "tổng kết đơn hàng tháng này",
  // Customers
  "giải thích tình hình khách hàng giúp mình", "phân tích khách hàng của cửa hàng", "đánh giá lượng khách tháng này", "khách của mình có gì đáng lo không",
  "nhận xét về tệp khách hiện tại", "bạn thấy khách vip của mình có ổn không", "tình hình khách mua dạo này ra sao, nhận xét nhé", "khách hàng tháng 11/2011 có gì nổi bật, đánh giá giúp",
  "theo bạn lượng khách đang tốt hay xấu", "rủi ro lớn nhất về khách hàng là gì", "tổng kết tình hình khách hàng", "ý kiến của bạn về lượng khách tuần này",
  // Products
  "phân tích sản phẩm của cửa hàng", "đánh giá danh mục sản phẩm đang bán", "nhận xét về hàng hóa dạo này", "mặt hàng của mình có vấn đề gì không",
  "bạn thấy sản phẩm bán ra có ổn không", "tình hình mặt hàng tháng này thế nào, phân tích giúp", "có gì đáng chú ý ở các sản phẩm tháng 11/2011", "đánh giá cơ cấu mặt hàng",
  "theo bạn hàng hóa đang có điểm yếu gì", "tổng kết tình hình sản phẩm",
  // Stock
  "phân tích tồn kho giúp mình", "kho hàng của mình có gì đáng lo không", "đánh giá tình trạng kho", "nhận xét về hàng tồn kho",
  "tình hình kho ra sao, cho ý kiến", "kho có rủi ro gì không", "bạn thấy việc quản lý kho có ổn không", "tổng kết tình hình tồn kho",
  // Staff
  "đánh giá đội ngũ nhân viên", "phân tích việc xử lý đơn của nhân viên", "nhận xét về nhân viên của cửa hàng", "bạn thấy nhân viên làm việc có ổn không",
  "tình hình nhân sự có gì đáng lo", "tổng kết hiệu suất nhân viên tháng này",
  // Short, abbreviated or loose wording
  "ptich dt thang nay", "đánh giá dt tuần này", "pt tình hình kd", "nx sp cửa hàng", "dg kh cua minh", "kho on khong", "dt on khong", "shop mình ổn không",
  "làm ăn ổn chứ", "buôn bán thế này có ổn không", "tình hình kinh doanh thế nào rồi", "tình hình cửa hàng hôm nay", "phân tích giúp mình với, cửa hàng đang ra sao",
  "đánh giá nhanh việc bán hàng", "cho xin nhận định ngắn về doanh thu",
  // More angles
  "đánh giá việc bán hàng cuối tuần", "nhận xét xu hướng khách quay lại", "có điểm gì mình đang làm chưa tốt trong bán hàng", "bạn nghĩ sao về tình hình cửa hàng tháng 11/2011",
  "giải thích giúp con số doanh thu tháng này", "cửa hàng mình đang gặp rủi ro gì", "tóm tắt tình hình kinh doanh để báo cáo",
  // Manager's own store
  "phân tích cửa hàng của tôi", "chi nhánh mình có gì đáng lo không",
];

async function main() {
  const path = require("path");
  const say = console.log;
  console.log = () => {};
  console.error = () => {};
  require("./fake-backend");
  const ai = require(path.join(__dirname, "../../services/ai.service"));
  const user = { role: "admin", access: { role: "admin", allowAI: true, allowCrossStore: true, allowedStoreIds: [] } };
  const missed = [];
  for (const question of questions) {
    const result = await ai.runPipeline({ question, user, storeId: 1, token: "t" });
    if (!result.queryProfile?.insight) missed.push(`${question} -> ${result.routePlan?.route} ${result.queryProfile?.capability?.id || result.queryProfile?.behaviorLabel || ""}`);
  }
  say(`${questions.length - missed.length}/${questions.length} take the local model path`);
  missed.forEach((line) => say(`  ${line}`));
  process.exit(0);
}

module.exports = { questions };
if (require.main === module) main();
