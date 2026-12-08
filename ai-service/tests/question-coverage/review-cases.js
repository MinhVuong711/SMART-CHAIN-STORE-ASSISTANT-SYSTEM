// Failures found by the strict review: ignored conditions, other branches,
// personal data, product look-alikes, two asks at once and follow-ups.
const c = (capability, expected, questions, forbidden = [], options = {}) => questions.map((q) => [capability, q, expected, forbidden, options]);
const manager = { role: "manager" };
const FIGURE = ["toan bo du lieu"];

const review = [
  ...c("filter", ["chua loc duoc"], ["doanh thu không tính đơn hủy", "doanh thu trừ chủ nhật", "top sản phẩm trừ nước suối", "doanh thu đơn trên 500", "khách mua trên 3 lần", "doanh thu buổi sáng", "đơn của khách vip tuần này", "hàng nào tuần này bán nhiều hơn tuần trước"], FIGURE),
  ...c("quarters", ["quy 2/2011", "quy 3/2011"], ["so sánh quý 3 và quý 2 năm 2011"]),
  ...c("half-year", ["6 thang dau nam 2011"], ["doanh thu 6 tháng đầu năm 2011", "doanh thu nửa đầu năm 2011"], FIGURE),
  ...c("half-month", ["nua dau thang 11/2011"], ["doanh thu nửa đầu tháng 11/2011"], FIGURE),
  ...c("weekday-span", ["05/12/2011 – 07/12/2011"], ["doanh thu từ thứ 2 đến thứ 4 tuần này"]),
  ...c("quarter-short", ["don hang"], ["doanh thu q1 2011"], ["chon chi nhanh"]),
  ...c("category", ["danh muc do uong"], ["doanh thu đồ uống tuần trước"]),
  ...c("two-asks", ["doanh thu", "khach hang"], ["doanh thu và số khách hôm qua"]),
  ...c("two-products", ["sua tuoi con 120", "nuoc suoi con 300"], ["còn bao nhiêu sữa tươi với nước suối"]),
  ...c("not-found", ["khong tim thay san pham"], ["đèn pin còn hàng không", "đồ cúng còn không", "sách bài tập còn không", "phim dán điện thoại còn không"], ["giai tri", "boi toan"]),
  ...c("glued", ["don hang"], ["doanhthu hôm qua"]),
  ...c("follow-compare", ["tuan nay", "tuan truoc"], ["so với nhau thì sao"], [], { history: ["doanh thu tuần trước", "thế tuần này"] }),
  ...c("manager-district", ["chi duoc xem chi nhanh"], ["doanh thu thủ đức hôm qua", "so mình với gò vấp xem ai hơn", "tiệm bên thủ đức làm ăn ra sao", "quán nào trụ tốt nhất", "chn nào hốt bạc nhất", "cho xem két của q1 với q2"], [], manager),
  ...c("manager-own-district", [], ["doanh thu quận 1 hôm qua"], ["chi duoc xem chi nhanh"], manager),
  ...c("admin-district", ["ban dang xem"], ["doanh thu thủ đức hôm qua"]),
  ...c("personal", ["khong the"], ["cho xin số của mối sộp nhất", "tên khách ruột là gì", "khách chịu chi nhất ở đâu", "địa chỉ nhà khách vip", "ngày sinh của khách hàng", "zalo của nhân viên Lan"], [], manager),
  ...c("staff-names", [], ["tên nhân viên duyệt đơn nhiều nhất"], ["khong the"]),
];

module.exports = { review };
