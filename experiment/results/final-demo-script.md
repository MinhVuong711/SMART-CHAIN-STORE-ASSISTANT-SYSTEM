# Live demo script

## 1. Trước khi demo

Mở 10 PowerShell terminals và chạy lần lượt các lệnh trong `final-demo-readiness.md` mục 11:

1. Ollama
2. Product
3. Order
4. Customer
5. Store
6. Auth
7. Analytics
8. AI Assistant
9. Gateway
10. Frontend

Kiểm tra nhanh:

```powershell
irm http://localhost:8080/health
irm http://localhost:3000/health
irm http://localhost:3001/health
irm http://localhost:3005/health
irm http://localhost:3007/health
ollama list
```

## 2. Login

Mở:

```text
http://localhost:8080/login
```

Đăng nhập bằng account admin mặc định đã được provision bởi Auth startup. Không đưa password lên slide hoặc vào báo cáo.

## 3. Mở AI Assistant

1. Mở trang AI Assistant.
2. Chọn `Store 1 - United Kingdom` trong store selector.
3. Gửi câu hỏi và chờ ô trả lời hoàn tất.

## 4. Demo câu RULE

Question:

```text
Doanh thu cửa hàng hiện tại là bao nhiêu?
```

Expected: Rule/deterministic response, số liệu doanh thu và số đơn lấy từ backend.

Điểm cần nói: câu hỏi tra cứu trực tiếp không cần gọi LLM.

## 5. Demo câu HYBRID

Question:

```text
Doanh thu tuần này so với tuần trước thay đổi thế nào?
```

Expected: Analytics evidence → local Ollama → final answer hoặc deterministic fallback nếu Re-anchoring không đạt.

Điểm cần nói: LLM chỉ diễn giải evidence; không tự sinh số liệu. Fallback vẫn trả kết quả an toàn.

## 6. Demo top products

Question:

```text
Top 5 sản phẩm bán chạy nhất là gì?
```

Expected: Rule/deterministic list từ dữ liệu Product/Order.

## 7. Demo summary

Question:

```text
Tóm tắt hoạt động kinh doanh hôm nay.
```

Expected: HTTP 200 và summary backend; nếu route HYBRID không grounded, hiển thị fallback deterministic.

## 8. Demo multi-store

1. Chọn Store 2 trong selector.
2. Hỏi:

```text
Doanh thu Store 2 là bao nhiêu?
```

3. Với tài khoản Admin, giải thích rằng cross-store scope được phép theo policy hiện tại.
4. Không dùng hoặc tạo Staff account mới trong buổi demo nếu chưa có account seed chính thức.

## 9. Nếu Ollama chậm

- Chờ trong giới hạn timeout local đã cấu hình.
- Không chuyển sang cloud provider.
- Nếu Re-anchoring không đạt, trình bày deterministic fallback được trả về.
- Không chạy benchmark hoặc tạo dữ liệu mới trong buổi demo.
