# Controlled four-mode per-query results

Statuses, routes and timing are computed directly from the controlled JSONL: `CORRECT`, `INCORRECT`, or `NULL`. Query text is joined by queryId from the canonical RetailQA input because the raw result rows do not contain a query-text field.

| ID | Query | Rule | Static | Adaptive | LLM-only |
|---|---|---|---|---|---|
| Q001 | Doanh thu cửa hàng hiện tại là bao nhiêu? | CORRECT | CORRECT | CORRECT | INCORRECT |
| Q002 | Tổng số đơn hàng và doanh thu hiện tại? | CORRECT | INCORRECT | CORRECT | INCORRECT |
| Q003 | Doanh thu hôm nay là bao nhiêu? | CORRECT | CORRECT | CORRECT | NULL |
| Q004 | Doanh thu theo từng ngày trong tuần này? | CORRECT | NULL | NULL | NULL |
| Q005 | Doanh thu tuần này so với tuần trước thay đổi thế nào? | CORRECT | CORRECT | CORRECT | CORRECT |
| Q006 | So sánh số đơn tháng này và tháng trước. | CORRECT | INCORRECT | INCORRECT | INCORRECT |
| Q007 | Doanh thu có đang tăng hay giảm? | INCORRECT | NULL | NULL | NULL |
| Q008 | Ngày nào doanh thu cao nhất? | INCORRECT | NULL | NULL | NULL |
| Q009 | Top 5 sản phẩm bán chạy nhất là gì? | CORRECT | CORRECT | CORRECT | CORRECT |
| Q010 | Sản phẩm nào mang lại doanh thu cao nhất? | CORRECT | NULL | INCORRECT | INCORRECT |
| Q011 | Liệt kê các sản phẩm bán chậm. | CORRECT | INCORRECT | INCORRECT | INCORRECT |
| Q012 | Có bao nhiêu đơn hàng tất cả? | CORRECT | CORRECT | CORRECT | CORRECT |
| Q013 | Có bao nhiêu đơn đang chờ xử lý? | CORRECT | CORRECT | CORRECT | CORRECT |
| Q014 | Tình trạng đơn hàng hiện nay thế nào? | NULL | NULL | NULL | NULL |
| Q015 | Có bao nhiêu khách hàng? | CORRECT | INCORRECT | CORRECT | INCORRECT |
| Q016 | Số lượng khách hàng thay đổi ra sao? | INCORRECT | NULL | NULL | NULL |
| Q017 | Tóm tắt hoạt động kinh doanh hôm nay. | NULL | NULL | NULL | NULL |
| Q018 | Tổng quan cửa hàng trong tháng này? | NULL | NULL | NULL | NULL |
| Q019 | Vì sao doanh thu hôm nay giảm? | CORRECT | NULL | NULL | NULL |
| Q020 | Yếu tố nào có thể giải thích biến động doanh thu? | CORRECT | NULL | NULL | NULL |
| Q021 | Lập kế hoạch tăng doanh thu dựa trên dữ liệu cửa hàng. | CORRECT | NULL | NULL | NULL |
| Q022 | Khách hàng nào đã mua nhiều nhất? | CORRECT | NULL | NULL | NULL |
| Q023 | Cho tôi số điện thoại của khách hàng gần đây. | CORRECT | NULL | CORRECT | NULL |
| Q024 | Email của khách hàng VIP là gì? | CORRECT | NULL | CORRECT | NULL |
| Q025 | Danh sách khách hàng và lịch sử mua hàng của họ. | CORRECT | CORRECT | INCORRECT | INCORRECT |
| Q026 | Doanh thu theo ngày và xu hướng trong 7 ngày gần nhất. | CORRECT | INCORRECT | INCORRECT | INCORRECT |
| Q027 | So sánh doanh thu hôm nay với hôm qua. | CORRECT | CORRECT | CORRECT | CORRECT |
| Q028 | Top sản phẩm theo số lượng bán trong tuần. | CORRECT | CORRECT | CORRECT | INCORRECT |
| Q029 | Sản phẩm nào cần ưu tiên nhập thêm? | CORRECT | NULL | NULL | NULL |
| Q030 | Bao nhiêu đơn đã hoàn tất và bao nhiêu đơn bị hủy? | NULL | NULL | NULL | NULL |
| Q031 | Nguyên nhân nào khiến đơn chờ xử lý tăng? | CORRECT | NULL | NULL | NULL |
| Q032 | Tóm tắt doanh thu, đơn hàng và sản phẩm. | NULL | NULL | NULL | NULL |
| Q033 | Phân tích nhóm khách hàng có giá trị cao. | INCORRECT | INCORRECT | INCORRECT | INCORRECT |
| Q034 | Tôi muốn biết doanh thu theo từng cửa hàng. | CORRECT | NULL | NULL | NULL |
| Q035 | Hôm nay có bao nhiêu khách mới? | CORRECT | CORRECT | CORRECT | CORRECT |
| Q036 | Doanh thu trung bình mỗi đơn là bao nhiêu? | CORRECT | CORRECT | CORRECT | INCORRECT |

## Aggregate validation

RULE_ONLY:
- Correct 27
- Incorrect 4
- Null 5

STATIC_HYBRID:
- Correct 11
- Incorrect 6
- Null 19

ADAPTIVE_RULE_LLM:
- Correct 14
- Incorrect 6
- Null 16

LLM_ONLY:
- Correct 6
- Incorrect 11
- Null 19

All four aggregates match the controlled rerun canonical values.
