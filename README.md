# Smart Chain Store Assistant

Ứng dụng demo quản lý chuỗi cửa hàng với AI phân tích bán lẻ có grounding. AI chỉ trả số liệu dựa trên Evidence và ClaimContract; nhánh RULE không gọi model. Hệ thống local gồm các service Node, MySQL và một local Qwen adapter tùy chọn.

## Chạy local

Xem [docs/RUN_LOCAL.md](docs/RUN_LOCAL.md) để cài dependencies, cấu hình môi trường, chuẩn bị Qwen V3, chạy runtime Windows và kiểm tra các endpoint.

Database và dữ liệu nghiệp vụ được cung cấp riêng. Không dùng database dump/secret từ máy phát triển. Các file `.env` không được commit.

Người đang có clone cần sao lưu `auth-service/.env`, `order-service/.env` và `product-service/.env` trước khi pull commit bỏ theo dõi các file này. Git có thể xóa bản tracked sạch hoặc chặn pull nếu có thay đổi local. Xem quy trình khôi phục cấu hình tại mục 3 của hướng dẫn chạy local.

## AI capability và mức kiểm chứng

Xem [docs/AI_COVERAGE_STATUS.md](docs/AI_COVERAGE_STATUS.md) cùng [catalog capability](docs/AI_BUSINESS_CAPABILITY_CATALOG.md) và [test plan](docs/AI_BUSINESS_CAPABILITY_TEST_PLAN.md). Coverage status phân biệt HTTP runtime, fixture, source-only, partial và blocker. Fixture PASS, HTTP 200, health 200 hoặc deterministic fallback không đồng nghĩa model draft đã PASS.

## Adapter/model

Runtime local dùng base model `Qwen/Qwen2.5-3B-Instruct` và LoRA adapter `qwen25-retail-unified-v3`. Đây là hai artifact riêng cần được lấy từ nguồn chính thức/nội bộ và đặt theo hướng dẫn trong `docs/RUN_LOCAL.md`; binary không được lưu trong Git thường. Có GGUF Q5_K_M ở máy phát triển, nhưng không dùng làm runtime production mặc định.

## Database migration

For an existing database, apply the relevant scripts in `database/migrations/` to their corresponding service databases before starting the updated services. This includes `add_product_categories.sql` for product categorization, `add_employee_profiles.sql` for employee management, `add_order_analytics_indexes.sql` for order-summary performance, `add_order_approval_tracking.sql` for staff order approvals, and `fix_customer_id_auto_increment.sql` for customer ID generation. Configure `EMPLOYEE_PII_ENCRYPTION_KEY` with a persistent, randomly generated 32-byte key encoded as 64 hexadecimal characters. The Auth Service loads this from its process environment or the ignored `auth-service/.env.local` file. Back up this key securely: encrypted national IDs cannot be recovered if it is lost. Never commit the key or share it.

Admins can manage product categories from the Products page. Chain-wide Analytics includes a branch revenue comparison and refreshes automatically every 60 seconds while the page is visible.

## Kiểm tra

```powershell
npm.cmd test --prefix ai-service
npm.cmd test --prefix customer-service
Set-Location .\ai-service
python -m unittest tests/local_adapter_contract_test.py -v
Set-Location ..
```

HTTP runner cần runtime local đã đăng nhập và API dữ liệu khả dụng. Chúng có thể ghi artifact kết quả; kiểm tra file trước khi chia sẻ.

```powershell
node ai-service/tests/retailqa-http-runner.js
node ai-service/tests/retailqa-paraphrase-http-runner.js
node ai-service/tests/privacy-redteam-http-runner.js
```

Không dùng các kết quả benchmark cũ làm bằng chứng cho source mới nếu chưa chạy lại.
