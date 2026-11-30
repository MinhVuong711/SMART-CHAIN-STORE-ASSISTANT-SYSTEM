# H3 correction-ready text

## Synthetic PII note

Online Retail II không chứa trực tiếp tên, số điện thoại hoặc email. Trong benchmark hiện tại, customer records được định danh từ `CustomerID`; các trường `name`, `phone`, `email` không có nguồn dữ liệu gốc trong dataset và được giữ null khi nạp dữ liệu. Chuỗi `CUSTOMER_###` xuất hiện trong masking là token deterministic phục vụ kiểm thử/re-anchoring, không phải tên hoặc PII của khách hàng thật.

## expectedRoute note

`expectedRoute` là nhãn policy được khai báo trong `experiment/retailqa/retailqa.json`. Nhãn này được dùng để kiểm tra consistency với policy thiết kế, không phải ground truth độc lập cho chất lượng routing. Independent route annotation chưa hoàn tất; vì vậy không diễn giải route match như accuracy routing.

## Summary/Planning mapping

RetailQA có các intent `summary` và `planning`. SISD keyword detector hỗ trợ `summary`, nhưng không có nhánh explicit riêng cho `planning`; một số câu planning/cause-analysis được detector map sang runtime intent khác (`revenue`, `revenue_daily` hoặc `general`). Báo cáo phân biệt rõ `intent` của RetailQA với `predictedIntent` runtime và không dùng hai nhãn này thay thế cho nhau.

## Token interpretation

Adaptive giảm số lần kích hoạt LLM từ 28 xuống 24 (khoảng 14,29%), nhưng tổng input token tăng từ 123.360 lên 159.005 (khoảng 28,90%). Vì vậy kết quả hiện tại chỉ cho thấy giảm tần suất gọi LLM, chưa chứng minh giảm tổng chi phí tính toán.

## p95 interpretation

Adaptive có p95 latency 43.916 ms và max 49.816 ms; một số truy vấn LLM là outlier. Log hiện tại chưa đủ để quy nguyên nhân riêng cho warm-up, model inference hay hệ thống, nên các outlier được giữ nguyên trong báo cáo.

## Differential Masking definition

Differential Masking là cơ chế làm mờ dữ liệu với mức biến đổi khác nhau theo sensitivity, intent, trường dữ liệu và policy. Cơ chế này không sử dụng privacy budget ε và không được coi là Differential Privacy.

## Router V1/V2 naming note

Trong benchmark RetailQA, `Adaptive Rule–LLM` phải ghi rõ là **Router V1**. `Adaptive Router V2` chỉ là phiên bản controlled stress/sensitivity; hiện chưa có factual benchmark 36 câu của V2. Không trộn metrics V1 với controlled metrics V2.

## Mall Customer limitation

Mall Customer Segmentation là dataset bổ trợ. Trong phạm vi hiện tại chưa có quantitative benchmark hoàn chỉnh cho dataset này; không báo accuracy hoặc kết luận định lượng cho Mall Customer.

## Multi-store limitation

Sáu store được mô phỏng bằng mapping `Country → store_id` để kiểm thử store scope và kiến trúc đa chi nhánh. Đây không phải sáu chi nhánh thật có trong Online Retail II và không được diễn giải là triển khai thực tế.

## Local/cloud wording note

Kiến trúc có Local LLM Adapter, nhưng canonical benchmark logs hiện ghi provider Gemini cho các LLM calls của Static/Adaptive. Không rewrite lịch sử benchmark; mô tả tách biệt capability kiến trúc (local adapter) và provider/runtime thực tế của từng artifact.

