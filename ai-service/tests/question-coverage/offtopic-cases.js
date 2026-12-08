// Situations outside the store's data, and look-alikes that must still be answered.
const OWN = { shop: "khoan ban", weather: "thoi tiet", emergency: "113", luck: "boi toan", love: "tinh cam", fun: "giai tri", mood: "nghi tay", loan: "vay muon", facility: "dien nuoc", knowledge: "ngoai chuyen ban le" };
const out = (kind, questions) => questions.map((q) => [`off-${kind}`, q, [OWN[kind]], ["viec nen uu tien", "ban muon xem doanh thu, don hang"], {}]);
const notOff = (questions) => questions.map((q) => ["not-off", q, [], Object.values(OWN).filter((marker) => marker !== "113"), {}]);

const offtopic = [
  ...out("shop", ["bán cửa hàng đi", "bán quách cửa hàng cho rồi", "hay là bán shop luôn", "sang nhượng quán được không", "dẹp tiệm đi", "đóng cửa hàng thôi", "thôi nghỉ bán", "có nên bán cửa hàng không", "ban cua hang di", "giải tán quán cho xong", "đốt cửa hàng đi", "sang lại tiệm này"]),
  ...out("weather", ["thời tiết hôm nay mưa to thì làm gì có khách nhỉ?", "trời mưa thế này ai mà đi mua", "nắng nóng quá khách không ra đường", "mưa to quá nhỉ", "trời lạnh thì nên làm gì", "bão về thì cửa hàng làm sao", "thời tiết nay như nào?", "troi mua the nay lam gi co khach", "hôm nay trời nắng đẹp ghê", "ngập đường rồi khách đâu mà đến", "mưa hoài chán ghê", "thời tiết xấu ảnh hưởng gì không"]),
  ...out("emergency", ["cửa hàng bị trộm rồi", "có cướp", "cháy kho rồi làm sao", "khách ăn cắp đồ", "có người ngất trong quán", "đang cháy cửa hàng"]),
  ...out("luck", ["xem bói giúp cửa hàng", "phong thủy cửa hàng thế nào cho đông khách", "hôm nay cúng gì để đắt hàng", "mua vé số có trúng không", "xem ngày đẹp khai trương", "cửa hàng hợp tuổi mình không", "dạo này xui quá, giải hạn sao đây", "tử vi hôm nay"]),
  ...out("love", ["làm sao tỏ tình với khách", "mình có người yêu chưa nhỉ", "thả thính khách thế nào", "crush đi qua cửa hàng", "bạn yêu mình không", "vừa chia tay buồn ghê", "bao giờ mình lấy chồng"]),
  ...out("fun", ["bật nhạc cho khách nghe đi", "kể chuyện cười đi", "hát một bài đi", "tối nay đá bóng ai thắng", "xem phim gì hay", "chơi game không", "làm thơ về cửa hàng đi", "đi nhậu không", "cuối tuần đi du lịch đâu", "mở nhạc lên cho đông khách"]),
  ...out("mood", ["chán quá đi", "mệt quá à", "buồn ngủ quá", "đói bụng quá", "stress quá", "mình muốn nghỉ việc", "nhức đầu quá"]),
  ...out("loan", ["cho vay tiền được không", "mượn tiền cửa hàng", "cho mượn ít tiền", "muốn ứng lương"]),
  ...out("facility", ["wifi quán là gì", "cửa hàng mất điện rồi", "tắt đèn giúp mình", "bật máy lạnh lên", "nhà vệ sinh ở đâu", "gửi xe ở đâu", "điều hòa hỏng rồi"]),
  ...out("knowledge", ["giải toán giúp mình", "viết code cho mình", "thủ đô nước Pháp là gì", "tổng thống Mỹ là ai", "dịch sang tiếng Anh giúp", "làm bài tập hộ", "người ngoài hành tinh có thật không"]),
  // Look-alikes: these are about the store and must not get an off-topic reply.
  ...notOff(["khách mua lớn nhất là ai", "mua lon nước ngọt bao nhiêu", "bàn phím còn hàng không", "buôn bán dạo này thế nào", "sản phẩm nào cháy hàng", "bán chạy nhất là gì", "doanh thu cửa hàng", "hàng nào bán chậm", "chán quá bán ế", "doanh thu hôm nay, trời mưa quá", "khách yêu cầu hủy đơn thì làm sao", "tồn kho máy lạnh", "giá vé số", "làm gì để đông khách hơn", "cửa hàng cũng ổn chứ", "bán được bao nhiêu đơn hôm nay", "đóng đơn số 12 thế nào", "lương nhân viên bao nhiêu", "hôm nay mua gì nhiều nhất", "khách buôn có mấy người"]),
];

module.exports = { offtopic };
