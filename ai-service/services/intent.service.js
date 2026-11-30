// Detect intent từ câu hỏi dựa trên keyword matching
// Theo báo cáo: "Intent được xác định dựa trên từ khóa (keyword matching)"

exports.detect = (question) => {
  const q = question.toLowerCase();

  if (q.includes("so sánh") || q.includes("so với") || q.includes("thay đổi") || q.includes("từng cửa hàng") || q.includes("compare")) return "comparison";
  if (q.includes("tăng hay giảm") || q.includes("xu hướng") || q.includes("trend")) return "trend";
  if (q.includes("tóm tắt") || q.includes("tổng quan") || q.includes("báo cáo") || q.includes("thống kê") || q.includes("overview") || q.includes("summary")) return "summary";
  if (q.includes("đang chờ") || q.includes("hoàn tất") || q.includes("bị hủy") || q.includes("pending") || q.includes("cancel")) return "orders";
  if (q.includes("sản phẩm") || q.includes("product") || q.includes("bán chạy") || q.includes("tồn kho") || q.includes("stock") || q.includes("inventory")) return "top_products";

  // REVENUE intent
  if (
    q.includes("doanh thu") ||
    q.includes("revenue") ||
    q.includes("tiền") ||
    q.includes("thu nhập") ||
    q.includes("bán được") ||
    q.includes("tổng tiền")
  ) {
    // Check xem hỏi theo ngày hay tổng
    if (
      q.includes("hôm nay") ||
      q.includes("ngày") ||
      q.includes("today") ||
      q.includes("theo ngày")
    ) {
      return "revenue_daily";
    }
    return "revenue";
  }

  // TOP PRODUCTS intent
  if (
    q.includes("sản phẩm") ||
    q.includes("product") ||
    q.includes("bán chạy") ||
    q.includes("hot") ||
    q.includes("tồn kho") ||
    q.includes("stock") ||
    q.includes("inventory")
  ) {
    return "top_products";
  }

  // ORDERS intent
  if (
    q.includes("đơn hàng") ||
    q.includes("order") ||
    q.includes("giao dịch") ||
    q.includes("transaction")
  ) {
    return "orders";
  }

  // CUSTOMERS intent
  if (
    q.includes("khách hàng") ||
    q.includes("customer") ||
    q.includes("khách") ||
    q.includes("vip")
  ) {
    return "customers";
  }

  // SUMMARY intent
  if (
    q.includes("tổng quan") ||
    q.includes("summary") ||
    q.includes("báo cáo") ||
    q.includes("thống kê") ||
    q.includes("tổng hợp") ||
    q.includes("overview")
  ) {
    return "summary";
  }

  // Không rõ intent
  return "general";
};
