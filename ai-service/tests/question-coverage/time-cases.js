// 100 time wordings. The fake data ends on Friday 09/12/2011.
// A question naming a period must never be answered with all the data.
const c = (capability, expected, questions) => questions.map((q) => [capability, q, expected, ["toan bo du lieu"], {}]);

const times = [
  ...c("day-ago-2", ["07/12/2011"], ["doanh thu đơn hàng 2 ngày trước?", "doanh thu 2 ngày trước", "doanh thu hai ngày trước", "doanh thu 2 hôm trước", "doanh thu hôm kia", "doanh thu bữa kia", "doanh thu 2 ngay truoc", "dt hom kia", "hôm kia bán được bao nhiêu tiền", "2 ngày trước doanh thu thế nào"]),
  ...c("day-ago-3", ["06/12/2011"], ["số đơn 3 ngày trước", "3 hôm trước có bao nhiêu đơn", "ba ngày trước có mấy đơn hàng", "doanh thu cách đây 3 ngày", "doanh thu 3 ngày về trước", "so don 3 ngay truoc"]),
  ...c("day-ago-5", ["04/12/2011"], ["doanh thu cách đây 5 ngày", "doanh thu 5 ngày trước", "5 ngày cách đây thu được bao nhiêu", "doanh thu năm ngày trước"]),
  ...c("yesterday", ["08/12/2011"], ["doanh thu 1 ngày trước", "doanh thu tối qua", "doanh thu chiều hôm qua", "doanh thu hqua", "doanh thu một hôm trước"]),
  ...c("today", ["09/12/2011"], ["doanh thu sáng nay", "doanh thu chiều nay", "doanh thu tối nay"]),
  ...c("last-days", ["07/12/2011 – 09/12/2011"], ["doanh thu 3 ngày qua", "doanh thu 3 ngày gần đây", "doanh thu 3 ngày nay", "doanh thu trong 3 ngày trước", "doanh thu ba hôm nay"]),
  ...c("since-days", ["06/12/2011 – 09/12/2011"], ["doanh thu từ 3 ngày trước đến giờ", "đơn hàng từ 3 hôm trước tới nay"]),
  ...c("weekday-last", ["28/11/2011"], ["doanh thu thứ 2 tuần trước", "doanh thu thứ hai tuần trước", "doanh thu thu 2 tuan truoc", "thứ 2 tuần rồi bán được bao nhiêu"]),
  ...c("weekday-this", ["05/12/2011"], ["doanh thu thứ 2 tuần này", "doanh thu thứ hai tuần này"]),
  ...c("sunday", ["04/12/2011"], ["doanh thu chủ nhật vừa rồi", "doanh thu chủ nhật tuần trước", "chủ nhật vừa qua bán được bao nhiêu tiền"]),
  ...c("weekday-latest", ["07/12/2011"], ["doanh thu thứ 4 vừa rồi", "doanh thu thứ tư vừa qua"]),
  ...c("last-week", ["28/11/2011 – 04/12/2011"], ["doanh thu 1 tuần trước", "doanh thu một tuần trước"]),
  ...c("weeks-ago-2", ["21/11/2011 – 27/11/2011"], ["doanh thu 2 tuần trước", "doanh thu hai tuần trước", "số đơn 2 tuần trước", "doanh thu cách đây 2 tuần"]),
  ...c("week-so-far", ["05/12/2011 – 09/12/2011"], ["doanh thu tuần nay", "doanh thu đầu tuần đến giờ"]),
  ...c("last-week-days", ["03/12/2011 – 09/12/2011"], ["doanh thu 1 tuần qua", "doanh thu một tuần gần đây", "doanh thu 7 ngày qua"]),
  ...c("half-month", ["25/11/2011 – 09/12/2011"], ["doanh thu nửa tháng nay", "doanh thu nửa tháng qua", "doanh thu 15 ngày gần đây"]),
  ...c("last-months", ["11/09/2011 – 09/12/2011"], ["doanh thu 3 tháng qua", "doanh thu 3 tháng gần đây", "doanh thu ba tháng vừa qua", "doanh thu 3 tháng nay"]),
  ...c("last-weeks", ["26/11/2011 – 09/12/2011"], ["doanh thu 2 tuần qua", "doanh thu hai tuần vừa qua", "doanh thu 2 tuần nay"]),
  ...c("last-month", ["01/11/2011 – 30/11/2011"], ["doanh thu 1 tháng trước", "doanh thu một tháng trước"]),
  ...c("months-ago-2", ["01/10/2011 – 31/10/2011"], ["doanh thu 2 tháng trước", "doanh thu hai tháng trước", "số đơn cách đây 2 tháng"]),
  ...c("months-ago-3", ["01/09/2011 – 30/09/2011"], ["doanh thu 3 tháng trước", "doanh thu ba tháng trước"]),
  ...c("day-of-month", ["03/11/2011"], ["doanh thu ngày 3 tháng trước", "doanh thu mùng 3 tháng trước"]),
  ...c("day-this-month", ["05/12/2011"], ["doanh thu ngày 5 tháng này", "doanh thu mùng 5 tháng này"]),
  ...c("full-date-words", ["05/11/2011"], ["doanh thu ngày 5 tháng 11 năm 2011", "doanh thu mùng 5 tháng 11 năm 2011"]),
  ...c("month-of-year", ["thang 11/2011"], ["doanh thu tháng 11 năm nay"]),
  ...c("quarter-now", ["01/10/2011 – 09/12/2011"], ["doanh thu quý này", "doanh thu đầu quý đến giờ"]),
  ...c("quarter-last", ["01/07/2011 – 30/09/2011"], ["doanh thu quý trước", "doanh thu quý vừa rồi"]),
  ...c("year-so-far", ["01/01/2011 – 09/12/2011"], ["doanh thu đầu năm đến giờ"]),
  ...c("years-ago", ["01/01/2009 – 31/12/2009"], ["doanh thu năm kia", "doanh thu 2 năm trước"]),
  ...c("products-on-day", ["07/12/2011", "nuoc suoi"], ["bán được gì 2 ngày trước", "sản phẩm bán chạy hôm kia", "top 3 sản phẩm 2 ngày trước"]),
  ...c("ask-which-day", ["ngay nao"], ["doanh thu hôm trước", "doanh thu bữa trước", "doanh thu hôm nọ"]),
  ...c("ask-which-month", ["thang va nam nao"], ["doanh thu ngày mùng 5", "doanh thu ngày 20"]),
  ...c("ask-period", ["khoang thoi gian nao"], ["doanh thu cuối tháng", "doanh thu giữa tháng", "doanh thu dịp tết", "doanh thu tháng chạp"]),
];

module.exports = { times };
