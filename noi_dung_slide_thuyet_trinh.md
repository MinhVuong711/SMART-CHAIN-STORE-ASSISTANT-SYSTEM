# Nội dung slide thuyết trình đồ án

**Đề tài:** SMART CHAIN STORE ASSISTANT SYSTEM  
**Thời lượng gợi ý:** 20–25 phút cho 24 slide; có thể rút còn 15–20 phút bằng cách lược bớt ghi chú nói và chuyển phần phản biện sang phụ lục.  
**Cách dùng:** Phần “Trên slide” là nội dung ngắn để đưa vào PowerPoint. Phần “Lời trình bày” là ghi chú nói, không cần chiếu toàn bộ.

> Các kết quả định lượng dưới đây lấy từ benchmark/thí nghiệm trong repository. Cần trình bày rõ phạm vi và hạn chế; không diễn giải thành bằng chứng hệ thống đã tốt hơn trong production.

---

## Slide 1 — Trang bìa

### Trên slide
- **SMART CHAIN STORE ASSISTANT SYSTEM**
- Hệ thống quản lý chuỗi cửa hàng bán lẻ tích hợp trợ lý AI
- Sinh viên: … | MSSV: … | Lớp: …
- Giảng viên hướng dẫn: … | Ngành/Khoa: … | Năm học: …

### Lời trình bày gợi ý (30–45 giây)
“Em xin kính chào thầy cô và các bạn. Nhóm em xin trình bày đồ án **SMART CHAIN STORE ASSISTANT SYSTEM — Hệ thống quản lý chuỗi cửa hàng bán lẻ tích hợp trợ lý AI**. Đồ án kết hợp hai phần: một hệ thống nghiệp vụ bán lẻ theo cửa hàng và một trợ lý AI hỗ trợ hỏi đáp dữ liệu kinh doanh. Phần AI không chỉ tập trung tạo câu trả lời tự nhiên, mà còn nghiên cứu chọn tuyến xử lý phù hợp, giới hạn dữ liệu được sử dụng và kiểm tra câu trả lời có căn cứ hay không. Trong phần trình bày, em sẽ đi từ bài toán, thiết kế hệ thống, luồng nghiệp vụ đến cách đánh giá và các giới hạn.”

### Cần nhớ khi nói
- Nói tên đề tài rõ ràng, sau đó giới thiệu ngắn gọn hai phần: **quản lý nghiệp vụ** và **trợ lý AI**.
- Không mở đầu bằng tuyên bố “AI chính xác hơn” hoặc “bảo mật tuyệt đối”; đó là các giả thuyết cần bằng chứng và giới hạn.

### Hình minh họa
Logo/tên đề tài, ảnh dashboard hoặc sơ đồ kiến trúc đơn giản. Tránh đặt quá nhiều chữ hay ảnh nhỏ ở trang bìa.

### Câu chuyển
“Trước tiên, em xin trình bày bối cảnh và động cơ hình thành ý tưởng.”

---

## Slide 2 — Bối cảnh và ý tưởng

### Trên slide
- Một hoạt động bán lẻ liên quan nhiều miền dữ liệu:
  - Đơn hàng và chi tiết đơn
  - Sản phẩm, danh mục và tồn kho
  - Khách hàng, cửa hàng và nhân viên
- Người quản lý cần xem thông tin trong đúng phạm vi cửa hàng.
- Truy vấn tự nhiên là một cách bổ sung cho dashboard/API truyền thống.
- **Ý tưởng:** kết nối nghiệp vụ quản lý với trợ lý AI có kiểm soát quyền và evidence.

### Lời trình bày
“Trong một hệ thống bán lẻ, câu hỏi về doanh thu có thể liên quan đến đơn hàng; câu hỏi sản phẩm bán chạy cần thông tin chi tiết đơn và sản phẩm; còn câu hỏi tồn kho lấy dữ liệu từ miền sản phẩm. Nếu người dùng phải tự tìm từng màn hình hoặc tự tổng hợp, họ cần hiểu trước dữ liệu nằm ở đâu. Ý tưởng của đồ án là cung cấp thêm một giao diện hỏi đáp tự nhiên, nhưng câu trả lời vẫn phải đi qua hệ thống nghiệp vụ và quyền truy cập hiện có.

Đây là **động cơ thiết kế** của đồ án, không phải kết luận từ khảo sát người dùng quy mô lớn. Vì vậy khi bảo vệ, em sẽ trình bày đây là bài toán mà hệ thống hướng tới, không khẳng định đã đo lường thời gian hay mức độ hài lòng của người dùng thực tế.”

### Cần nhấn mạnh
- Trợ lý AI là **lớp truy vấn/bổ sung**, không thay thế màn hình quản lý hay API nghiệp vụ.
- AI không được tự suy ra số liệu: dữ liệu cần đến từ backend/evidence.

### Câu chuyển
“Từ bối cảnh đó, đồ án đặt ra bài toán cụ thể và các mục tiêu cần đạt.”

---

## Slide 3 — Bài toán và mục tiêu

### Trên slide
**Bài toán trung tâm**
- Làm thế nào trả lời câu hỏi kinh doanh qua nhiều miền dữ liệu?
- Làm thế nào chọn xử lý tất định hay dùng LLM?
- Làm sao giới hạn câu trả lời trong evidence và quyền được cấp?

**Mục tiêu kỹ thuật**
- Xây dựng frontend, Gateway và các backend service bán lẻ.
- Tích hợp AI theo các tuyến RULE / HYBRID / LLM_ASSISTED.

**Mục tiêu đánh giá**
- Kiểm tra intent/SISD, routing, grounding, masking và phạm vi nhiều cửa hàng.
- Báo cáo cả kết quả lẫn trường hợp thất bại/thiếu dữ liệu.

### Lời trình bày
“Bài toán có hai phần. Phần hệ thống là quản lý các miền dữ liệu bán lẻ qua những service riêng. Phần nghiên cứu là chọn cách xử lý câu hỏi phù hợp: câu hỏi tra cứu trực tiếp nên ưu tiên kết quả tất định; câu hỏi cần tổng hợp hoặc diễn giải có thể dùng LLM nhưng chỉ sau khi lấy được evidence cần thiết.

Vì vậy, mục tiêu không phải đưa mọi câu hỏi vào mô hình. Đồ án xây dựng các tuyến RULE, HYBRID và LLM_ASSISTED, nghiên cứu SISD/router, giảm thiểu dữ liệu trước khi gọi mô hình và kiểm tra các claim với evidence. Mục tiêu đánh giá cũng bao gồm những câu trả lời null, lỗi, fallback và các giới hạn của tập dữ liệu. Nhờ vậy, kết luận cuối cùng phản ánh cả khả năng lẫn phần chưa đạt.”

### Phân biệt khi trình bày
- **SISD**: phân tích đặc trưng của câu hỏi như intent/sensitivity và các tín hiệu liên quan.
- **Routing**: chọn tuyến thực thi sau khi có profile.
- **Grounding**: đối chiếu nội dung trả lời với evidence; không đồng nghĩa với việc mô hình không bao giờ sai.

### Câu chuyển
“Để đặt các mục tiêu này vào đúng phạm vi, tiếp theo là các vai trò và chức năng được hệ thống hỗ trợ.”

---

## Slide 4 — Phạm vi và đối tượng sử dụng

### Trên slide
- **Admin — phạm vi chuỗi**
  - Quản trị chức năng/dữ liệu theo quyền
  - Có thể gửi truy vấn nhiều cửa hàng với phạm vi tường minh
- **Manager — phạm vi cửa hàng được gán**
  - Theo dõi hoạt động và xử lý nghiệp vụ trong cửa hàng
- **Staff — nghiệp vụ tuyến đầu**
  - Tạo đơn; đơn mới ở trạng thái `pending_approval`
  - Không được gọi AI endpoint hiện tại
- **AI endpoint:** Admin/Manager; kiểm tra role và store scope

### Lời trình bày
“Hệ thống có ba actor nghiệp vụ chính. Admin làm việc ở phạm vi chuỗi; khi hỏi dữ liệu toàn chuỗi, request cần gửi lựa chọn `all` cùng danh sách store IDs hợp lệ. Manager bị giới hạn vào cửa hàng được gán trong controller. Staff tham gia các thao tác tuyến đầu, trong đó đơn do Staff tạo bắt đầu ở `pending_approval`.

Điểm cần nói chính xác là quyền AI và quyền trên các API nghiệp vụ không hoàn toàn đồng nhất. Route `/ai/ask` hiện yêu cầu JWT và role Admin hoặc Manager; Staff bị chặn ở route AI. Manager hỏi cửa hàng khác sẽ bị chặn bởi kiểm tra store scope. Một số API riêng có thể có allowlist rộng hơn, nhưng điều đó không tự cấp quyền gọi AI.”

### Hình minh họa
Bảng ma trận vai trò:

| Thao tác | Admin | Manager | Staff |
|---|---|---|---|
| Truy vấn AI | Có, theo scope | Có, cửa hàng được gán | Không qua AI endpoint |
| Tạo đơn | Có | Có | Có, tạo ở `pending_approval` |
| Duyệt/hoàn thành đơn | Có | Có trong scope | Không |

> Bảng này tóm tắt các hành vi liên quan đến phần trình bày; đối chiếu với role matrix/API hiện hành của từng endpoint trước khi nộp.

---

## Slide 5 — Bản đồ chức năng

### Trên slide
- **Tài khoản:** đăng nhập, trợ giúp đăng nhập, hồ sơ, đổi mật khẩu, đăng xuất.
- **Vận hành:** đơn hàng, khách hàng, sản phẩm, danh mục, tồn kho.
- **Quản lý:** cửa hàng, nhân viên/tài khoản, dashboard, thống kê.
- **Trợ lý AI:** hỏi đáp kinh doanh trong store scope được phép.
- Mỗi use case gắn với actor và nhóm nghiệp vụ tương ứng.

### Lời trình bày
“Sơ đồ được chia thành bốn nhóm để dễ đọc. Nhóm tài khoản bao gồm các thao tác cá nhân; nhóm vận hành mô tả công việc với đơn hàng, khách hàng, sản phẩm và tồn kho; nhóm quản lý bao gồm cửa hàng, tài khoản nhân viên và các báo cáo; nhóm AI là truy vấn dữ liệu kinh doanh theo quyền.

Khi giải thích, em sẽ chọn một ví dụ cho mỗi loại actor thay vì đọc hết sơ đồ: Staff tạo đơn; đơn cần duyệt được Manager/Admin xử lý; Manager xem số liệu cửa hàng mình; Admin có thể chọn phạm vi chuỗi. Quan hệ trên Use Case thể hiện chức năng và vai trò, còn quy tắc chi tiết vẫn phải xác minh bằng API/service.”

### Lưu ý về độ hoàn thiện
- Không khẳng định mọi màn hình quản lý nhân viên đều có CRUD hoàn chỉnh: tài liệu dự án ghi backend chưa có đủ API CRUD cho trang nhân viên.
- Giữ use case trợ lý AI trong sơ đồ nếu trình bày AI là một phần chính của đề tài.

### Hình minh họa
Use Case tổng quát: Admin, Manager, Staff; nhóm Tài khoản, Quản trị, Bán hàng/Đơn hàng và Tra cứu kinh doanh.

---

## Slide 6 — Kiến trúc tổng thể

### Trên slide
```text
Frontend (8080)
      │
API Gateway (3000)
      ├── Auth (3001)
      ├── Product (3002)
      ├── Order (3003)
      ├── Customer (3004)
      ├── Store (3005)
      ├── Analytics (3006)
      └── AI Assistant (3007) ── Ollama (11434)
```
- Các service giao tiếp qua HTTP API.
- Frontend đi qua Gateway, không gọi trực tiếp service nội bộ.

### Lời trình bày
“Frontend chạy ở cổng 8080 và gọi API Gateway tại cổng 3000. Gateway chuyển tiếp yêu cầu đến service phù hợp. Auth chịu trách nhiệm đăng nhập và cấp JWT; Product, Order, Customer, Store quản lý nghiệp vụ thuộc miền của mình; Analytics cung cấp số liệu tổng hợp; AI Assistant tiếp nhận câu hỏi, phân tích và gọi các API lấy evidence. Khi demo local, mô hình ngôn ngữ chạy qua Ollama ở cổng 11434.

Việc tách service giúp ranh giới nghiệp vụ rõ hơn, nhưng làm phát sinh giao tiếp liên service và không có một transaction duy nhất bao phủ mọi database. Frontend không gọi trực tiếp các service nội bộ; JWT được gửi trong request và middleware/controller áp dụng xác thực, phân quyền cùng store scope.”

### Cách đọc sơ đồ
- Mũi tên từ frontend tới Gateway là luồng request chính.
- Auth cấp danh tính/token; không có nghĩa mỗi request nghiệp vụ phải gọi lại Auth để xác thực.
- AI lấy evidence qua service/API; LLM không được nối trực tiếp vào MySQL.

---

## Slide 7 — Công nghệ sử dụng

### Trên slide
- **Backend:** Node.js + Express; Axios cho HTTP giữa service.
- **Frontend:** HTML/CSS/JavaScript ES modules, Bootstrap, Chart.js.
- **Lưu trữ:** MySQL; Node truy cập qua `mysql2`.
- **Bảo vệ API:** JWT và middleware kiểm tra role/scope.
- **AI demo cục bộ:** Ollama + `qwen2.5:3b-instruct`.
- **Cache:** Redis tùy chọn cho Store service; demo local không bắt buộc.

### Lời trình bày
“Backend dùng Node.js và Express để xây dựng các HTTP service; Axios được dùng khi một service cần gọi API của service khác. Frontend viết bằng HTML, CSS và JavaScript ES modules, sử dụng Bootstrap cho giao diện và Chart.js cho biểu đồ. MySQL là cơ sở dữ liệu nghiệp vụ, các service Node dùng `mysql2`. JWT mang thông tin xác thực người dùng qua các request.

Trong đường demo hiện tại, mô hình Qwen 2.5 3B chạy cục bộ qua Ollama. Đây là lựa chọn giúp demo không cần chuyển prompt lên cloud. Điều đó không đồng nghĩa toàn hệ thống chỉ hỗ trợ Ollama; cần trình bày đúng cấu hình demo đã kiểm chứng. Redis được Store service dùng làm cache tùy chọn, không phải điều kiện bắt buộc để chạy demo local.”

### Vai trò từng công nghệ
- Express: định nghĩa route/controller cho mỗi service.
- Axios: giao tiếp HTTP giữa các service.
- MySQL: lưu dữ liệu giao dịch và cấu hình nghiệp vụ.
- Chart.js: trực quan hóa thống kê trên frontend.
- Ollama: cung cấp endpoint local cho mô hình ngôn ngữ trong demo.

---

## Slide 8 — Phân chia dữ liệu

### Trên slide
- Các schema nghiệp vụ: `auth_db`, `store_db`, `product_db`, `customer_db`, `order_db`.
- Mỗi service chịu trách nhiệm miền dữ liệu tương ứng.
- Analytics/AI lấy dữ liệu qua API; không phải database nghiệp vụ độc lập.
- ID liên-service phần lớn là tham chiếu logic; không phải FK SQL.
- Ví dụ FK SQL thật trong schema hiện tại: `products.category_id → product_categories.id`.

### Lời trình bày
“Mỗi miền dữ liệu có schema riêng: Auth lưu tài khoản; Store lưu thông tin cửa hàng; Product lưu sản phẩm, danh mục và tồn; Customer lưu khách hàng; Order lưu đơn và chi tiết đơn. Analytics và AI là các service xử lý/tổng hợp, lấy dữ liệu qua API thay vì sở hữu một database nghiệp vụ riêng theo mô hình hiện tại.

Trong ERD, cần phân biệt khóa ngoại SQL thật với tham chiếu logic. Ví dụ `orders.customer_id` dùng để liên hệ tới khách hàng nghiệp vụ, nhưng không có nghĩa order database khai báo FK sang customer database. Tương tự, các ID cửa hàng/sản phẩm/tác nhân trong database khác nhau thường được kiểm tra qua service. FK SQL được xác nhận trong schema hiện tại là `products.category_id` trỏ tới `product_categories.id`. `order_details` hiện không có khóa chính và các ID của nó không được khai báo thành FK SQL.”

### Cách trình bày ERD
- Mỗi khung là một database/schema, không phải một bảng.
- Đường nét đứt biểu diễn tham chiếu logic; chỉ dùng ký hiệu FK SQL cho constraint thực sự.
- Ba database có thể cùng có bảng `audit_logs`; tên đầy đủ nên hiểu là `auth_db.audit_logs`, `product_db.audit_logs`, `order_db.audit_logs`.

### Hình minh họa
ERD đã rà soát, có khung database, nhãn rõ và chú giải FK SQL/liên kết logic.

---

## Slide 9 — Quy trình xây dựng hệ thống

### Trên slide
1. **Phân tích:** actor, quyền và nghiệp vụ bán lẻ.
2. **Thiết kế:** use case, ranh giới service, schema và API.
3. **Xây dựng:** Auth, Gateway và các service nghiệp vụ.
4. **Tích hợp:** frontend, Analytics, store scope và AI.
5. **Đánh giá:** kiểm thử chức năng, SISD, routing, grounding, masking.
- Quy trình có vòng lặp: kết quả test quay lại cập nhật thiết kế.

### Lời trình bày
“Đây là trình tự hợp lý để giải thích cách hình thành hệ thống, không phải khẳng định mọi công việc được thực hiện tuyến tính một lần. Đầu tiên xác định actor và quyền; tiếp theo mô hình hóa use case, chia ranh giới service và dữ liệu; sau đó xây dựng các API nghiệp vụ và tích hợp giao diện qua Gateway. Analytics được dùng để tổng hợp số liệu, rồi AI được bổ sung như một lớp tiêu thụ evidence.

Cuối cùng, hệ thống được kiểm tra ở nhiều mức: kiểm thử route/service, kiểm tra phân quyền/store scope và các thí nghiệm cho SISD, router, grounding, masking. Kết quả đánh giá có thể làm lộ chỗ cần sửa hoặc giới hạn cần ghi nhận. Không nên nói mọi capability trong catalog đều đã hoàn thành: catalog có cả chức năng hiện có, cần bổ sung và đề xuất.”

### Gợi ý hình minh họa
Một timeline ngang năm bước; nối từ “Nghiệp vụ” → “Service/API” → “Tích hợp” → “AI” → “Đánh giá”. Dùng màu khác nhau cho phần hệ thống đã triển khai và phần nghiên cứu/thử nghiệm.

---

## Slide 10 — Luồng tạo đơn hàng

### Trên slide
1. Người dùng gửi giỏ hàng + khách hàng + cửa hàng; request mang JWT.
2. Order kiểm tra quyền/store scope, khách hàng và từng sản phẩm.
3. Tính tổng từ giá sản phẩm backend trả về.
4. Transaction cục bộ: tạo `orders` và `order_details`.
5. Gọi Product service giảm tồn; thành công thì commit.
6. Trạng thái ban đầu: Staff → `pending_approval`; Admin/Manager → `pending`.

### Lời trình bày
“Người dùng chọn cửa hàng, khách hàng và các sản phẩm rồi gửi request có JWT. Order service kiểm tra dữ liệu request, xác nhận khách hàng thuộc đúng cửa hàng, người dùng được phép thao tác trong scope đó và toàn bộ sản phẩm trong giỏ thuộc cùng cửa hàng. Service lấy thông tin sản phẩm từ Product service, dùng giá trả về để tính tổng tiền thay vì tin giá do client gửi.

Sau đó Order service mở transaction trong order database, ghi header vào `orders` và từng dòng vào `order_details`. Service gọi Product service để trừ tồn kho theo số lượng cần giữ. Nếu mọi cập nhật tồn thành công, transaction của order được commit. Đơn Staff tạo ban đầu là `pending_approval`; đơn Admin/Manager tạo là `pending`.”

### Nhánh lỗi cần trình bày
- Sản phẩm/khách hàng sai hoặc khác cửa hàng: từ chối tạo đơn.
- Không đủ tồn hoặc Product service trả lỗi: rollback transaction order.
- Nếu đã trừ tồn ở một số sản phẩm trước khi lỗi, Order service thử hoàn tồn cho các cập nhật đó.
- Đây là transaction cục bộ + compensation, **không phải distributed transaction**; nếu compensation thất bại có thể cần đối soát.

### Hình minh họa
Sequence diagram: Frontend → Gateway → Order; Order → Customer (validate), Order → Product (đọc sản phẩm/giá, cập nhật tồn), Order → MySQL (transaction). Vẽ nhánh rollback/compensation riêng.

### Câu chuyển
“Tạo đơn cho thấy một luồng liên service điển hình. Tiếp theo, em sẽ trình bày cách hệ thống xử lý các trạng thái sau khi đơn đã được tạo.”

---

## Slide 11 — Duyệt, hoàn thành, sửa và hủy đơn

### Trên slide
- `pending_approval` → Manager/Admin duyệt → `pending`.
- `pending` → Manager/Admin hoàn thành → `completed`.
- Chỉ đơn đang chờ mới được sửa/hủy theo logic hiện tại.
- Hủy đơn: khôi phục tồn, ghi `cancelled` và soft-delete.
- Nếu cập nhật tồn bù thất bại, cần xử lý/đối soát; đây không phải distributed transaction.

### Lời trình bày
“Dữ liệu đơn hàng nằm trong order database còn tồn kho thuộc Product service. Vì vậy không có một transaction ACID bao trùm cả hai service. Hệ thống dùng transaction cục bộ kết hợp thao tác bù. Nếu thao tác bù cũng lỗi, không nên tuyên bố dữ liệu luôn nhất quán; cần báo lỗi và đối soát.”

---

## Slide 12 — Xác thực và phạm vi cửa hàng

### Trên slide
- Đăng nhập tạo JWT; frontend gửi token qua Gateway.
- Gateway/service xác thực token và role.
- Manager bị giới hạn theo `store_id` được gán.
- Admin có thể yêu cầu phạm vi nhiều cửa hàng theo tham số rõ ràng.
- Scope được kiểm tra trước khi thực hiện truy vấn nghiệp vụ/AI.

### Lời trình bày
“Đối với câu hỏi đa cửa hàng, Admin phải yêu cầu phạm vi toàn chuỗi và gửi danh sách store IDs hợp lệ. Không nên để nội dung câu hỏi tự mở rộng quyền. Manager hỏi cửa hàng khác sẽ bị chặn theo scope, kể cả khi UI cố gửi store ID khác.”

---

## Slide 13 — Luồng xử lý câu hỏi AI

### Trên slide
```text
Question + JWT + Store scope
          ↓
Validate access → SISD / intent profile
          ↓
Router chọn RULE / HYBRID / LLM_ASSISTED
          ↓
Lấy evidence từ API nghiệp vụ/Analytics
          ↓
Minimize & mask → LLM nếu cần → kiểm chứng claim
          ↓
Trả câu trả lời hoặc fallback tất định
```

### Lời trình bày
“AI không nên tự truy cập database. Câu hỏi đi qua xác thực và phạm vi cửa hàng; sau đó hệ thống phân tích intent và thông tin request, chọn tuyến, rồi gọi các API tạo evidence. Khi dùng LLM, dữ liệu được giảm thiểu/che trường nhạy cảm, còn các khẳng định số liệu cần đối chiếu evidence trước khi trả lời.”

---

## Slide 14 — SISD: phân tích intent và sensitivity

### Trên slide
- **Intent:** câu hỏi muốn làm gì? (doanh thu, đơn hàng, khách hàng, sản phẩm…)
- **Sensitivity:** request/evidence chứa dữ liệu nhạy cảm đến mức nào?
- Các tín hiệu khác: complexity, evidence availability, planning/lookup.
- S0–S3 cần được định nghĩa thành policy nhất quán.
- Kết quả SISD ảnh hưởng đến tuyến xử lý và dữ liệu được phép dùng.

### Lời trình bày
“Intent và sensitivity là hai câu hỏi khác nhau. ‘Đếm khách VIP’ có thể là intent thống kê khách với sensitivity thấp nếu chỉ trả aggregate; ‘cho email khách VIP’ là yêu cầu có PII. Không nên gán sensitivity chỉ theo tên intent. Trong code hiện tại, phát hiện sensitivity còn hạn chế; confidence/complexity chưa được hiệu chỉnh đầy đủ.”

---

## Slide 15 — Ba tuyến trả lời

### Trên slide
- **RULE:** truy vấn đơn giản, kết quả tất định; không gọi LLM.
- **HYBRID:** API cung cấp evidence, LLM diễn giải/tóm tắt.
- **LLM_ASSISTED:** dùng cho phân tích/kế hoạch mở sau khi có evidence phù hợp.
- Router cân nhắc chất lượng, độ trễ, chi phí, privacy và groundedness.
- Có thể chuyển/fallback sang câu trả lời tất định khi LLM lỗi hoặc không đạt kiểm chứng.

### Lời trình bày
“Mục tiêu là dùng đường xử lý nhỏ nhất nhưng vẫn đáp ứng câu hỏi. Router V1/V2 dùng các tín hiệu và điểm đa mục tiêu; V2 có ràng buộc route và điều chỉnh theo trạng thái vận hành trong thí nghiệm. Cần nói rõ kết quả thích ứng hiện được chứng minh trong workload có kiểm soát, không phải mọi truy vấn production đều đổi tuyến.”

---

## Slide 16 — Grounding và bảo vệ dữ liệu

### Trên slide
- LLM chỉ được cung cấp evidence từ API.
- Claim số liệu phải khớp metric có trong evidence.
- Kết quả kiểm chứng: `PASS` / `REPAIR` / `FAIL`.
- `FAIL` → fallback deterministic, không coi là bằng chứng hallucination tự động.
- Masking/minimization: bỏ email/điện thoại, thay tên bằng token, khái quát tuổi.

### Lời trình bày
“Masking ở đây là giảm thiểu và biến đổi evidence, không phải Differential Privacy. Re-anchoring kiểm tra câu trả lời có bám evidence hay không. PASS là claim khớp; REPAIR có thể sửa theo evidence; FAIL không đồng nghĩa chắc chắn là hallucination, nhưng không đủ điều kiện để phát câu trả lời LLM và hệ thống dùng fallback.”

---

## Slide 17 — Thiết kế đánh giá

### Trên slide
- RetailQA: 36 câu hỏi chuẩn hóa, dùng để đo trả lời nghiệp vụ.
- So sánh: RULE_ONLY, STATIC_HYBRID, ADAPTIVE_RULE_LLM.
- Đánh giá: đúng/sai/null, coverage, evaluable accuracy, latency, token, groundedness.
- Thí nghiệm riêng: router sensitivity/drift, masking canary, SISD classifier.
- Kết quả thí nghiệm có phạm vi riêng; không gộp thành một con số duy nhất.

### Lời trình bày
“Một câu trả lời null không giống một câu sai; vì vậy báo cáo tách coverage khỏi accuracy trên tập câu có thể đánh giá. Các thí nghiệm router, privacy và SISD dùng bộ workload riêng. Khi so sánh, cần nêu mẫu số, điều kiện chạy và trạng thái hoàn thành của từng baseline.”

---

## Slide 18 — Kết quả trả lời factual

### Trên slide
| Cấu hình | Đúng / 36 | Coverage | Accuracy trên câu evaluable |
|---|---:|---:|---:|
| RULE_ONLY | 27 | 86,11% | 87,10% |
| STATIC_HYBRID | 17 | 55,56% | 85,00% |
| ADAPTIVE V1 | 20 | 58,33% | 95,24% |

- Chỉ 17 câu là tập evaluable chung; cả ba cấu hình evaluable trên 16/17.
- Chưa có bằng chứng đủ để kết luận Adaptive chính xác hơn.

### Lời trình bày
“Adaptive có evaluable accuracy cao nhất ở mẫu số riêng của từng cấu hình, nhưng số câu evaluable khác nhau. Trên tập chung, ba cấu hình tương đương về khả năng đánh giá và kết quả không chứng minh Adaptive vượt trội về độ chính xác. Vì vậy phải trình bày cả coverage và denominator, không chỉ chọn con số đẹp nhất.”

---

## Slide 19 — Trade-off và thử nghiệm Router

### Trên slide
- Số lần gọi LLM: Static Hybrid **28**, Adaptive V1 **24** (giảm khoảng **14,29%**).
- Input token Adaptive cao hơn khoảng **28,90%**.
- Độ trễ trung bình: RULE **0,90 s**, Hybrid **4,85 s**, Adaptive **7,49 s**.
- Router V2: 10/108 quyết định đổi tuyến trong sensitivity grid; 7/180 trong drift workload.
- Đây là workload kiểm soát, không phải cam kết hiệu năng production.

### Lời trình bày
“Adaptive giảm số lần kích hoạt LLM so với Static Hybrid nhưng chưa chứng minh giảm tổng token, chi phí hay độ trễ. Các con số 10/108 và 7/180 đo route divergence trong hai thiết kế thí nghiệm khác nhau; route đổi không đồng nghĩa kết quả đúng hơn.”

---

## Slide 20 — SISD và privacy: kết quả có giới hạn

### Trên slide
- SISD-native RetailQA: intent đúng **27/36 (75%)**.
- Sensitivity rule nhận diện **2/2** câu explicit S3 trong bộ kiểm tra nhỏ.
- SISD benchmark 360 câu, family-disjoint: Logistic Regression đạt accuracy **66,67%**, macro-F1 **0,6591**.
- S3 recall của các mô hình benchmark: **0%** → chưa sẵn sàng triển khai.
- Synthetic canary: masking rò rỉ **0/180** trường; không phải bảo đảm privacy.

### Lời trình bày
“Hai con số SISD đến từ hai thiết lập khác nhau. Native run đo pipeline trên 36 câu; benchmark classifier dùng 360 câu được tạo theo template family. Nhận diện 2/2 explicit S3 không chứng minh phân loại sensitivity đầy đủ. Đặc biệt, S3 recall 0% trong benchmark cảnh báo không dùng mô hình đó làm cổng bảo vệ dữ liệu.”

---

## Slide 21 — Demo hệ thống

### Trên slide
1. Đăng nhập bằng tài khoản demo đã chuẩn bị.
2. Chọn cửa hàng trong phạm vi tài khoản.
3. Hỏi doanh thu hiện tại → minh họa RULE.
4. Hỏi so sánh tuần → minh họa HYBRID/fallback.
5. Hỏi top sản phẩm → kết quả từ API dữ liệu.

### Lời trình bày
“Demo sẽ bắt đầu bằng truy vấn có câu trả lời tất định để chứng minh dữ liệu đi từ backend lên giao diện. Sau đó dùng câu so sánh để minh họa tuyến HYBRID; nếu kiểm chứng không đạt, fallback deterministic vẫn là hành vi dự kiến. Không đưa mật khẩu, token, API key hoặc dữ liệu cá nhân lên màn hình.”

### Câu hỏi demo
- “Doanh thu cửa hàng hiện tại là bao nhiêu?”
- “Doanh thu tuần này so với tuần trước thay đổi thế nào?”
- “Top 5 sản phẩm bán chạy nhất là gì?”

---

## Slide 22 — Hạn chế và hướng phát triển

### Trên slide
**Hạn chế**
- Sáu cửa hàng trong đánh giá là mô phỏng theo quốc gia, không phải sáu chi nhánh thật.
- Bộ câu hỏi factual còn nhỏ; LLM-only baseline chưa hoàn chỉnh.
- SISD sensitivity chưa an toàn để triển khai; rubric chưa có chấm người độc lập.
- Chưa chứng minh Adaptive giảm chi phí/độ trễ hay tăng factual accuracy.

**Tiếp theo**
- Thu thập query thực và đánh giá intent/sensitivity độc lập.
- Bổ sung hard negatives, kiểm thử quyền và nhiều biến thể câu.
- Hoàn thiện baseline cùng điều kiện và đánh giá bởi người chấm độc lập.

### Lời trình bày
“Các giới hạn này xác định chính xác phạm vi kết luận. Dữ liệu đa cửa hàng hiện mô phỏng từ trường Country; benchmark factual có 36 câu; LLM-only còn partial; và sensitivity chưa triển khai an toàn. Hướng tiếp theo ưu tiên dữ liệu thực có phê duyệt, bộ test độc lập và cải thiện SISD trước khi mở rộng tự động hóa.”

---

## Slide 23 — Kết luận

### Trên slide
- Đã xây dựng hệ thống bán lẻ theo microservices, có Gateway, frontend và các service nghiệp vụ.
- Đã tích hợp pipeline AI nhiều tuyến, evidence-grounding, masking và fallback.
- Đã đánh giá bằng benchmark factual, workload router, canary privacy và SISD.
- Kết quả cho thấy trade-off và các giới hạn cụ thể; chưa tuyên bố một cấu hình thắng tuyệt đối.

### Lời trình bày
“Đóng góp của đồ án là một pipeline có thể kiểm tra được và một bộ bằng chứng chỉ rõ khi nào hệ thống hoạt động, khi nào chưa đủ dữ liệu và những rủi ro còn lại. Giá trị của kết quả không nằm ở tuyên bố AI luôn tốt hơn, mà ở việc mô tả có căn cứ các trade-off giữa tính tất định, diễn giải, độ trễ, lượng gọi LLM và an toàn dữ liệu.”

---

## Slide 24 — Hỏi đáp

### Trên slide
**Em xin cảm ơn thầy cô và các bạn.**  
**Em sẵn sàng trả lời câu hỏi.**

---

# Câu hỏi phản biện nên chuẩn bị

### 1. Vì sao không dùng LLM cho mọi câu hỏi?
Vì truy vấn số liệu trực tiếp cần kết quả nhất quán, dễ kiểm chứng và tránh gọi mô hình không cần thiết. RULE phù hợp lookup; HYBRID phù hợp diễn giải evidence; LLM-assisted dành cho câu hỏi mở khi có dữ liệu hỗ trợ.

### 2. Adaptive có tốt hơn Static Hybrid không?
Chưa thể kết luận tốt hơn toàn diện. Adaptive giảm số lần gọi LLM khoảng 14,29% trong benchmark được báo cáo nhưng input token tăng khoảng 28,90%, latency trung bình cao hơn. Trên tập factual evaluable chung, chưa có bằng chứng Adaptive vượt trội về độ chính xác.

### 3. Masking 0/180 có chứng minh hệ thống bảo mật tuyệt đối không?
Không. Đây là thử nghiệm synthetic canary trên ba trường nhạy cảm, chỉ xác minh hành vi masking trong ca kiểm tra. Không phải Differential Privacy, không thay thế kiểm thử toàn diện và không phải bảo đảm không rò rỉ.

### 4. Sáu cửa hàng có phải dữ liệu sáu chi nhánh thật không?
Không. Các store trong thí nghiệm đa cửa hàng được mô phỏng từ mapping quốc gia. Cần dữ liệu có định danh chi nhánh thật để kết luận trên vận hành thực.

### 5. SISD hiện đã đủ an toàn chưa?
Chưa. SISD-native nhận diện intent 27/36 câu, còn phân loại sensitivity chưa đầy đủ; benchmark classifier cho S3 recall 0%. Vì vậy không nên xem SISD là lớp bảo vệ production hoàn chỉnh.

### 6. Nếu gọi service tồn kho lỗi sau khi tạo đơn thì sao?
Order service có transaction cục bộ và thao tác bù tồn. Đây không phải distributed transaction; nếu bù thất bại, có thể cần đối soát thủ công. Không khẳng định hệ thống luôn nhất quán trong mọi lỗi liên service.

### 7. LLM có tự truy cập database không?
Không theo kiến trúc thiết kế. AI service lấy evidence thông qua API/service; LLM nhận phần evidence đã được chuẩn bị, rồi câu trả lời được kiểm chứng. Không trình diễn SQL hay credentials.

### 8. Dữ liệu và benchmark có đại diện toàn bộ người dùng không?
Chưa. Bộ factual hiện có 36 câu, một phần kết quả có dữ liệu synthetic/controlled, phân bố retail thiên UK và phần chấm định tính chưa có hai người chấm độc lập. Kết luận cần giới hạn trong các bộ dữ liệu đã kiểm tra.

---

# Những câu không nên khẳng định khi bảo vệ

- “Adaptive chắc chắn chính xác hơn / rẻ hơn / nhanh hơn.”
- “Masking đã bảo đảm quyền riêng tư tuyệt đối.”
- “Hệ thống đã triển khai và kiểm chứng trên sáu chi nhánh thật.”
- “SISD đã nhận diện đầy đủ mọi dữ liệu nhạy cảm.”
- “Mọi câu hỏi trong catalog đều đã được hệ thống hỗ trợ.”
- “Mọi cập nhật giữa Order và Product nằm trong một transaction phân tán.”

