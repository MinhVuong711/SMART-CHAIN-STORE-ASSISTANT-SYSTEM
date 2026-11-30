# Multi-store simulated retail evidence

## 7.1 Quy tắc mô phỏng dữ liệu

Country được ánh xạ deterministic thành **simulated store derived from Country**: United Kingdom→1, Germany→2, France→3, EIRE→4, Netherlands→5, các giá trị khác→6. Đây không phải sáu chi nhánh vật lý.

## 7.2 StoreScope trong pipeline

Auth/QueryContext → StoreScope → retrieval → EvidenceBundle. Middleware xác thực JWT trước; controller áp dụng store scope trước khi truy vấn dữ liệu. Masking/SafeEvidence không thay thế authorization.

## 7.3 Kiểm thử phân quyền

Kết quả chi tiết nằm trong authorization-tests.json và authorization-tests.md. Staff cùng store được ALLOW; staff cross-store và tampered store_id bị DENY; request thiếu store_id dùng user.store_id; admin cross-store được ALLOW; request không xác thực bị từ chối.

## 7.4 Kiểm thử nghiệp vụ

DB/API local cho phép đối chiếu revenue, order count và customer count theo simulated store. Store 1 có 33541 orders, 5349 customers, revenue 14444491.71; Store 2 có 789 orders, 107 customers, revenue 425578.38; chênh lệch revenue 14018913.33.

## 7.5 Kết quả và giới hạn

Toàn bộ 36969 orders có store_id hợp lệ; order_detail/store mismatch = 0; customer/store mismatch = 6. Không có authorization violation hoặc leakage trong các case API đã test.

Các store là mô phỏng từ Country; UK chiếm phần lớn dataset; đây không phải deployment ở sáu cửa hàng thật. Manager role chưa được implement. API comparison hiện chỉ hỗ trợ period comparison trong một store; cross-store comparison endpoint chưa hoàn thiện. Router core RoutingState chưa key theo store.

Evidence Q025 giảm từ 5878 records/752502 bytes xuống 50 records/3674 bytes; phone/email được suppress trong SafeEvidence. Q026 là REPAIR và Q025 là factual FAIL theo artifact benchmark.
