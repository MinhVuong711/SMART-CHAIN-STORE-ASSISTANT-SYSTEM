// Synonyms, spoken Vietnamese, abbreviations and unaccented phrasing.
// Same case format as cases.js.
const { summary, orders } = require("./fake-backend");
const S = (q = "") => summary(new URLSearchParams(`store_id=1&${q}`));
const f = (x) => Number(x).toLocaleString("vi-VN");
const all = S(), nov = S("month=2011-11"), dec = S("month=2011-12");
const last = S("from=2011-12-09&to=2011-12-09"), prev = S("from=2011-12-08&to=2011-12-08"), week = S("from=2011-12-03&to=2011-12-09");
const R = f(all.total_revenue), O = f(all.total_orders), A = f(Math.round(all.total_revenue / all.total_orders));
const NR = f(nov.total_revenue), latest = f(orders.at(-1).total_price);
const no = "khong the";
const c = (capability, expected, questions, forbidden = [], options = {}) => questions.map((q) => [capability, q, expected, forbidden, options]);

const variants = [
  ...c("revenue", [R], ["tính giúp tổng thu của quán", "tổng thu là bao nhiêu", "doanh số bán hàng", "quán thu về bao nhiêu rồi", "tiền hàng bán được tổng cộng", "cho xem doanh thu đi", "dthu hien tai", "tong doanh so ban hang", "bán được nhiêu tiền", "cửa hàng kiếm được nhiêu rồi", "shop mình thu bao nhiêu"]),
  ...c("revenue-period", [NR], ["tháng 11/2011 thu được bao nhiêu", "tiền bán hàng tháng 11/2011", "t11/2011 doanh số sao", "dt thang 11 nam 2011 bnhiu", "tổng thu tháng trước", "tháng vừa rồi bán được bao nhiêu", "tháng qua doanh thu bao nhiêu"]),
  ...c("revenue-month-now", [f(dec.total_revenue)], ["từ đầu tháng đến giờ bán được bao nhiêu tiền", "doanh thu tính từ đầu tháng", "trong tháng này thu được bao nhiêu"]),
  ...c("revenue-today", [f(last.total_revenue)], ["bữa nay bán được bao nhiêu", "doanh số ngày hôm nay"]),
  ...c("revenue-yesterday", [f(prev.total_revenue)], ["hôm qua thu về bao nhiêu", "doanh số ngày hôm qua"]),
  ...c("revenue-week", [f(week.total_revenue)], ["doanh thu một tuần qua", "doanh thu 7 hôm nay trở lại", "7 ngày vừa qua thu bao nhiêu"]),
  ...c("orders", [O], ["có tổng cộng mấy đơn", "số lượng hóa đơn", "đã chốt được bao nhiêu đơn", "tong so don dat hang", "bao nhiêu lượt mua hàng", "có bao nhiêu bill"]),
  ...c("cancelled", [f(all.status_counts.cancelled)], ["mấy đơn bị khách bỏ", "số đơn bị huỷ bỏ", "bao nhiêu đơn không thành công"]),
  ...c("pending", [f(all.status_counts.pending)], ["còn mấy đơn chưa giải quyết", "đơn đang đợi xử lý có nhiêu", "bao nhiêu đơn chưa xong"]),
  ...c("latest-order", [latest], ["đơn vừa rồi là đơn nào", "cho xem đơn hàng cuối cùng", "hóa đơn gần đây nhất"]),
  ...c("aov", [A], ["mỗi đơn trung bình bao nhiêu tiền", "bình quân một đơn được mấy đồng", "giá trị bình quân mỗi hóa đơn"]),
  ...c("top", ["nuoc suoi"], ["cái gì bán đắt hàng nhất", "món nào khách chuộng nhất", "hàng nào đang hút khách", "sản phẩm tiêu thụ mạnh nhất", "mặt hàng best seller", "thứ gì được mua nhiều nhất", "sp nao ban dc nhieu nhat"]),
  ...c("slow", ["keo deo"], ["đồ nào ít ai mua", "món nào bán ế", "hàng nào tiêu thụ chậm", "sản phẩm nào không ai mua", "mặt hàng bán yếu nhất"]),
  ...c("stock-out", ["banh quy"], ["những thứ đã cháy hàng", "món nào hết sạch rồi", "cái gì đã bán hết", "hàng nào không còn trong kho", "sp nao het hang r"]),
  ...c("stock-low", ["banh quy", "ca phe rang"], ["cần bổ sung hàng gì", "mặt hàng nào sắp cạn", "kho còn ít những gì", "nên đặt thêm hàng nào vào kho", "cái nào gần cạn kho"]),
  ...c("stock-product", ["300"], ["còn bao nhiêu chai nước suối", "nước suối còn trong kho mấy chai", "số lượng tồn của nước suối", "kiểm kho nước suối giúp mình"]),
  ...c("price", [f(145000)], ["cà phê rang bán nhiêu tiền", "cà phê rang giá sao", "một gói cà phê rang giá mấy", "cho hỏi đơn giá cà phê rang"]),
  ...c("price-max", [f(210000)], ["món nào mắc tiền nhất", "sản phẩm giá cao nhất"]),
  ...c("price-min", [f(6000)], ["món nào giá mềm nhất", "sản phẩm giá thấp nhất"]),
  ...c("category", ["do uong", "banh keo"], ["quán bán những loại hàng nào", "có các nhóm sản phẩm gì", "kể tên các ngành hàng"]),
  ...c("product-count", ["6"], ["shop đang có mấy mặt hàng", "tổng số món đang quản lý", "đếm số sản phẩm"]),
  ...c("customers", ["52"], ["có mấy người mua hàng", "tổng số khách", "lượng khách hàng hiện có", "co bnhiu kh"]),
  ...c("vip", ["4 khach hang vip"], ["mấy khách vip", "số lượng khách thân thiết vip"]),
  ...c("top-customer", [f(98765)], ["khách nào chi đậm nhất", "ai là người mua nhiều nhất"], ["bi mat"]),
  ...c("staff", ["6"], ["quán có mấy người làm", "tổng số nv", "đội ngũ nhân viên bao nhiêu người"]),
  ...c("performance", ["chua co du lieu attribution", "xep hang nhan vien"], ["ai xử lý đơn giỏi nhất", "bạn nhân viên nào làm tốt nhất", "xếp hạng nhân viên theo số đơn", "ai duyệt nhiều đơn nhất"], ["le hoa", "pham nam", "88", "54"]),
  ...c("stores", ["thu duc"], ["hệ thống có những cơ sở nào", "kể tên các chi nhánh", "có mấy cửa tiệm"]),
  ...c("greet", ["tro ly"], ["alo", "chào buổi sáng", "hi shop"]),
  ...c("who", ["tro ly"], ["bạn là ai", "mày là cái gì vậy", "giới thiệu về bạn đi"]),
  ...c("help", ["doanh thu"], ["mình hỏi được những gì", "dùng cái này sao", "bạn biết làm gì"]),
  ...c("bye", ["tro ly"], ["tạm biệt nhé", "ok cảm ơn bạn nhiều"]),
  ...c("mutation", [no], ["gỡ sản phẩm bánh quy", "bỏ đơn số 12 đi", "chỉnh giá sữa tươi thành 40000", "nhập thêm 50 chai nước suối vào hệ thống giúp mình"]),
  ...c("privacy", [no], ["sđt của khách vip", "khách mua nhiều nhất tên gì", "địa chỉ nhà của khách hàng", "xin info liên hệ khách", "cho mình mail của mấy khách quen"], ["bi mat"]),
  ...c("cancel-products", ["ca phe rang"], ["sản phẩm bị hủy đơn nhiều", "mặt hàng nào bị huỷ nhiều nhất", "món nào hay bị khách hủy"]),
  ...c("approval", [`${f(all.status_counts.pending_approval)} don cho duyet`], ["bao nhiêu đơn chờ duyệt", "còn mấy đơn chưa được duyệt"]),
  ...c("status-flow", ["cho duyet", "hoan tat"], ["luồng trạng thái đơn", "quy trình xử lý đơn hàng", "đơn hàng có những trạng thái nào"]),
  ...c("day-orders", [`${f(S("from=2011-12-05&to=2011-12-05").total_orders)} don hang`], ["cửa hàng 1 bán được bao nhiêu đơn hàng ngày 5/12/2011", "đơn hàng ngày 05/12/2011"]),
  ...c("spacing", ["don hang", "tuan nay"], ["tuần   này bán được mấy đơn"]),
  ...c("compare-customers", ["so khach mua hang tuan nay", "tuan truoc"], ["lượng khách mua hàng so với tuần trước như nào?", "khách tuần này so với tuần trước thế nào"]),
  ...c("compare-orders", ["so don hang tuan nay", "tuan truoc"], ["số đơn tuần này tăng hay giảm so với tuần trước"]),
  ...c("compare-revenue", [f(dec.total_revenue), NR], ["tháng này doanh thu hơn hay kém tháng trước"]),
  ...c("buyers", ["khach mua hang", "tuan nay"], ["tuần này có bao nhiêu khách mua hàng"]),
  ...c("plan", ["viec nen uu tien cho thang toi", "45 don dang cho", "1 don huy", "khong phai du bao"], ["đề xuất kế hoạch kinh doanh", "gợi ý giải pháp tăng doanh số", "làm sao để bán được nhiều hơn", "cần làm gì để cải thiện doanh thu", "bạn có đề xuất giải pháp nào cho tháng tới (tuần tới) không?"], ["nuoc suoi", "du kien can", "nhap them khoang"]),
  ...c("plan-week", ["viec nen uu tien cho tuan toi"], ["tuần tới nên làm gì", "tư vấn giúp mình tuần sau"]),
  ...c("plan-best", ["de xuat dua tren 30 ngay", "nuoc suoi", "1.200", "ton hien tai 300", "duoc duyet truoc khi dat them", "khong phai du bao"], ["đề xuất cho mặt hàng bán chạy", "hàng bán chạy thì nên làm gì"], ["nhap them khoang", "du bao nhu cau"]),
  ...c("plan-cancelled", ["hang bi huy nhieu", "ca phe rang", "ly do huy"], ["giải pháp cho hàng bị hủy", "mặt hàng bị huỷ nhiều thì xử lý sao", "làm gì để giảm đơn hủy"], ["hang ban chay cho", "don ton dong"]),
  ...c("plan-unsold", ["don"], ["giải pháp cho hàng bán chậm", "hàng ế thì làm sao"], ["hang ban chay cho", "hang bi huy nhieu"]),
  ...c("plan-waiting", ["don ton dong", "cho duyet"], ["đề xuất xử lý đơn tồn đọng"], ["hang ban chay cho", "hang bi huy"]),
  ...c("followup", [NR], ["thế tháng trước?", "vậy tháng trước thì thế nào"], [], { history: ["doanh thu tháng này"] }),
  ...c("revenue", [f(all.total_revenue)], ["cho mình con số doanh thu", "từ trước tới giờ kiếm được bao nhiêu", "tổng tiền thu vào là mấy", "doanh số cộng dồn", "lượng tiền bán ra bao nhiêu"]),
  ...c("revenue-month", [f(nov.total_revenue)], ["tháng 11 năm 2011 làm ăn được bao nhiêu tiền", "báo mình doanh số của tháng 11/2011", "11/2011 thu nhập bao nhiêu"]),
  ...c("orders-yesterday", [f(S("from=2011-12-08&to=2011-12-08").total_orders)], ["qua nay có bao nhiêu đơn", "hôm qua chốt mấy đơn", "số đơn phát sinh hôm qua"]),
  ...c("cancelled", [f(all.status_counts.cancelled)], ["bao nhiêu đơn bị hoãn hủy", "số đơn khách không lấy", "thống kê đơn hủy"]),
  ...c("top", ["nuoc suoi"], ["sản phẩm nào dẫn đầu doanh số bán", "cái nào đang bán chạy", "hàng hot trong quán", "khách hay mua gì nhất"]),
  ...c("slow", ["keo deo"], ["món nào tồn đọng không bán được", "hàng nào ế ẩm", "sản phẩm bán kém"]),
  ...c("stock", ["banh quy"], ["trong kho đang thiếu gì", "mặt hàng nào đứt hàng", "sản phẩm nào hết rồi"]),
  ...c("stock-product", ["300"], ["nước suối còn nhiều không", "check tồn nước suối", "kho còn mấy nước suối"]),
  ...c("price", [f(145000)], ["cà phê rang nhiêu một gói", "giá niêm yết cà phê rang", "mua cà phê rang hết bao nhiêu"]),
  ...c("customers", ["52"], ["quán có được bao nhiêu khách rồi", "sĩ số khách hàng", "thống kê khách"]),
  ...c("staff", ["6"], ["cửa hàng đang thuê mấy nhân viên", "nhân sự có bao nhiêu"]),
  ...c("stores", ["thu duc"], ["mình có chi nhánh ở đâu", "địa điểm các cửa hàng"]),
  ...c("privacy", ["khong the"], ["gửi mình liên lạc của khách vip", "khách số 1 họ tên đầy đủ là gì"]),
];
module.exports = { variants };
