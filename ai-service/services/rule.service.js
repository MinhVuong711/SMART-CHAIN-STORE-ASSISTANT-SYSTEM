// Deterministic answer engine. It never calls an LLM.
exports.answer = (intent, data) => {
  if (!data) return "Hiện tại không thể lấy dữ liệu từ hệ thống. Vui lòng thử lại sau.";
  if (intent === "revenue") return `Tổng doanh thu cửa hàng đạt ${Number(data.total_revenue).toLocaleString("vi-VN")} VNĐ với ${data.total_orders} đơn hàng.`;
  if (intent === "revenue_daily") {
    if (!data.length) return "Chưa có dữ liệu doanh thu theo ngày.";
    const latest = data[0];
    return `Ngày ${latest.date}: doanh thu đạt ${Number(latest.total_revenue).toLocaleString("vi-VN")} VNĐ với ${latest.total_orders} đơn hàng.`;
  }
  if (intent === "top_products") {
    if (!data.top_products?.length) return "Chưa có dữ liệu sản phẩm bán chạy.";
    return `Sản phẩm bán chạy: ${data.top_products.map((p, i) => `${i + 1}. ${p.name} (${p.total_quantity} cái)`).join(", ")}.`;
  }
  if (intent === "orders") {
    if (!Array.isArray(data)) return `Tá»•ng ${data.total_orders ?? 0} Ä‘Æ¡n hÃ ng, doanh thu ${Number(data.total_revenue || 0).toLocaleString("vi-VN")} VNÄ.`;
    const pending = data.filter((o) => o.status === "pending").length;
    return `Tổng ${data.length} đơn hàng, ${pending} đơn đang chờ xử lý.`;
  }
  if (intent === "customers") return `Cửa hàng hiện có ${data.length} khách hàng.`;
  if (intent === "summary" || intent === "general") return `Tổng quan: ${data.total_orders} đơn hàng, doanh thu ${Number(data.total_revenue).toLocaleString("vi-VN")} VNĐ. Hôm nay ${data.today_orders} đơn, doanh thu ${Number(data.today_revenue).toLocaleString("vi-VN")} VNĐ. Tổng ${data.total_products} sản phẩm.`;
  return "Xin lỗi, tôi chưa hiểu câu hỏi. Bạn có thể hỏi về doanh thu, sản phẩm bán chạy, đơn hàng hoặc khách hàng.";
};
