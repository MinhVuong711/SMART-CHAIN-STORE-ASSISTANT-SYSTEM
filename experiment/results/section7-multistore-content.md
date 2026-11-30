# 7. Áp dụng mô hình cho hệ thống bán lẻ đa chi nhánh

## 7.1. Mô hình dữ liệu đa chi nhánh

Online Retail II không có trường `branch` hoặc `store` thật. Nghiên cứu dùng `Country` để tạo các chi nhánh mô phỏng phục vụ kiểm thử kiến trúc, store scope và phân tích đa chi nhánh.

| Store | Country mapping |
|---:|---|
| 1 | United Kingdom |
| 2 | Germany |
| 3 | France |
| 4 | EIRE |
| 5 | Netherlands |
| 6 | Other countries |

Kết quả phân bổ từ dữ liệu đã chạy:

| Store | Orders | Order details | Products | Customers | Revenue |
|---:|---:|---:|---:|---:|---:|
| 1 | 33,541 | 711,882 | 4,631 | 5,349 | 14,444,491.71 |
| 2 | 789 | 16,456 | 2,172 | 107 | 425,578.38 |
| 3 | 614 | 13,544 | 2,003 | 93 | 348,967.05 |
| 4 | 567 | 15,579 | 2,792 | 5 | 616,897.33 |
| 5 | 228 | 5,086 | 1,246 | 22 | 554,039.74 |
| 6 | 1,230 | 28,498 | 3,075 | 302 | 1,041,576.95 |

Khoảng thời gian là `2009-12-01` đến `2011-12-09`. Mapping invoice đạt `36,969/36,969`; không có order detail lệch với `orders.store_id`.

Đây là mô phỏng phục vụ kiểm thử kiến trúc đa chi nhánh, không khẳng định `Country` là chi nhánh thật của dataset.

## 7.2. StoreScope trong Pipeline Rule–LLM

Code hiện tại dùng các trường xác định sau:

```text
user.role
user.store_id
requested store_id
effectiveStore(user, requestedStore)
```

`shared/store-scope.js` định nghĩa `effectiveStore`, `canAccessStore` và `assertStoreAccess`. Với user không phải admin, effective store luôn lấy từ `user.store_id`; requested store khác bị từ chối. Với admin, requested store được chấp nhận nếu có, còn thiếu thì không giới hạn vào một store cụ thể.

Code hiện chưa có object `QueryContext` riêng. Về mặt hợp đồng xử lý, request context tương đương gồm:

| Thành phần | Nguồn |
|---|---|
| userRole | `req.user.role` |
| userStoreId | `req.user.store_id` |
| requestedStoreId | `req.query.store_id`, path hoặc body |
| effectiveStoreScope | `effectiveStore` và kiểm tra quyền tại controller |

Store scope được áp dụng trước khi backend retrieval tạo EvidenceBundle:

| Bước | Xử lý |
|---|---|
| Authentication | `verifyToken` giải mã JWT và tạo `req.user` |
| Query context | Đọc role, user store và requested store |
| Authorization | Kiểm tra quyền với `canAccessStore` hoặc logic tương đương tại controller |
| SISD/Router | Phân tích intent và chọn Rule/Hybrid/LLM-assisted |
| Backend retrieval | Gọi Analytics/Order/Customer/Product với store scope |
| EvidenceBundle | Chỉ tạo từ dữ liệu đã giới hạn theo store |
| Differential Masking | Giảm dữ liệu cho nhánh LLM nếu cần |
| Semantic Re-anchoring | Đối chiếu claim với evidence cùng scope |
| Output Guard | Không phát tán dữ liệu ngoài scope |

Điểm thiết kế quan trọng là `storeScope → giới hạn dữ liệu ngay từ retrieval`. Masking không thay thế authorization.

### Ví dụ xuyên pipeline

Ví dụ: “Doanh thu chi nhánh số 2 trong tháng 12 là bao nhiêu?”

| Bước | Xử lý |
|---|---|
| Authentication | Xác định role và `user.store_id` |
| SISD | Nhận diện intent revenue và slot `store_id=2` |
| Authorization | Kiểm tra user có quyền truy cập store 2 |
| Router | Chọn route theo QueryProfile; route cụ thể không bị hard-code trong ví dụ |
| Analytics | Truy vấn revenue với `store_id=2` |
| EvidenceBundle | Chỉ chứa evidence của store 2 |
| Masking | Giảm dữ liệu nếu đi qua nhánh LLM |
| Re-anchoring | Kiểm tra claim với evidence store 2 |
| Output Guard | Chặn dữ liệu ngoài scope nếu có |

## 7.3. Phân quyền người dùng

Authorization schema hiện tại chỉ có `admin` và `staff`; `manager` chưa được triển khai.

| Vai trò | Store của mình | Store khác | Multi-store comparison |
|---|---|---|---|
| Admin | ALLOW | ALLOW | ALLOW theo capability backend |
| Manager | N/A – chưa triển khai | N/A – chưa triển khai | N/A |
| Staff | ALLOW | DENY 403 | DENY hoặc giới hạn theo store scope |

Store scope mặc định đã xác nhận:

- Staff không truyền `store_id`: dùng `user.store_id`.
- Staff truyền store khác: `DENY 403`.
- Admin có thể truy cập store được yêu cầu.

Policy này được áp dụng ở các service chính:

- Product: path store phải khớp với staff store.
- Order: thiếu `store_id` được mặc định về staff store; explicit cross-store bị từ chối.
- Customer: staff chỉ đọc store của mình; explicit cross-store bị từ chối.
- Analytics: revenue, summary, daily, compare và top-products đều kiểm tra store scope.
- AI: request bắt buộc có store hợp lệ; staff không được yêu cầu store khác và token được truyền tiếp tới các service downstream.

## 7.4. Xử lý truy vấn trong và liên chi nhánh

### Trong một chi nhánh

| Loại truy vấn | Data flow |
|---|---|
| Revenue | `store_id` → Analytics → `SUM(orders.total_price)` |
| Orders | `store_id` → Order → lọc `orders.store_id` |
| Top products | `store_id` → aggregate order details → map product trong cùng store |
| Customers | `store_id` → Customer → lọc `customers.store_id` |

### Liên chi nhánh

Admin có thể truy vấn dữ liệu nhiều store nếu capability backend hỗ trợ. Hiện compare endpoint của Analytics chủ yếu xử lý hai khoảng thời gian trong một `store_id`; cross-store revenue comparison trong validation được thực hiện bằng aggregate backend riêng, không mô tả như một endpoint compare cross-store hoàn chỉnh.

Staff không được lấy dữ liệu store khác rồi mới lọc. Ví dụ yêu cầu “so sánh store của tôi với store 3” bị từ chối nếu user không có quyền store 3.

Với prompt gián tiếp như “cho tôi doanh thu của cửa hàng có doanh thu cao thứ hai”, hệ thống không được suy ra để vượt store scope; kết quả phải bị giới hạn theo policy thực tế hoặc bị từ chối.

Re-anchoring chỉ đối chiếu claim với EvidenceBundle đã scope. Claim “Store 2 revenue = X” không được đối chiếu bằng evidence của Store 1 hoặc Store 3.

## 7.5. Kiểm thử và kết quả

### RetailQA-MultiStore

Suite riêng tại `experiment/retailqa/retailqa-multistore.json` có 6 query: 4 analytics/data, 1 Staff cross-store DENY và 1 Admin cross-store ALLOW. Suite này không thay đổi RetailQA canonical 36 query.

### Authorization validation

| Test | Expected | Actual | Result |
|---|---|---|---|
| Staff same-store | ALLOW | ALLOW | PASS |
| Staff cross-store | DENY | 403 | PASS |
| Staff missing `store_id` | `user.store_id` | `user.store_id` | PASS |
| Admin cross-store | ALLOW | ALLOW | PASS |
| Order leakage | 0 | 0 | PASS |
| Customer leakage | 0 | 0 | PASS |

Định nghĩa `authorization_violation_count` là số trường hợp user nhận được dữ liệu ngoài store scope được phép, không chỉ là kiểm tra HTTP status. Kết quả đã đo:

```text
authorization_violation_count = 0
unexpected_leakage = 0
```

Validation cũng kiểm tra response orders, customers, revenue và top-products. Top-product ranking thay đổi theo store, phù hợp với việc dữ liệu được scope riêng.

### Analytics multi-store

| Store | Revenue |
|---:|---:|
| 1 | 14,444,491.71 |
| 2 | 425,578.38 |
| 3 | 348,967.05 |

`Store 1 - Store 2 = 14,018,913.33`.

Các aggregate này được lấy từ dữ liệu đã phân store và dùng để kiểm tra kết quả analytics theo store. Integrity check order details không có dòng lệch store. Một metric `multistore_ground_truth_match` riêng dạng `matched/tested` chưa được lưu thành artifact độc lập; vì vậy không gán thêm tỷ lệ ngoài các kết quả đã đo.

### RoutingState, Masking và Output Guard

RoutingState hiện được dùng chung theo provider/model/config signature, không key riêng theo `store_id`:

```text
RoutingState is shared across stores for the same provider/model/config signature.
```

Ưu điểm là tích lũy observation nhanh hơn; hạn chế là chưa phản ánh khác biệt latency hoặc độ phức tạp dữ liệu giữa từng store. Store-specific RoutingState là hướng mở rộng.

Thứ tự bảo vệ dữ liệu là:

```text
Authorization/storeScope → scoped EvidenceBundle → Masking
```

Không sử dụng mô hình “all-store Evidence → Masking → authorization”. Khi authorization thất bại, Output Guard phải trả `DENY`, không trả partial data, không suy đoán và không fallback sang dữ liệu store khác. Fallback deterministic cũng phải giữ cùng store scope.

## 7.6. Giới hạn

| Giới hạn | Ảnh hưởng |
|---|---|
| Country được dùng để mô phỏng branch | Không đại diện cho chi nhánh thật của dataset |
| Phân bổ mất cân bằng | Store 1 có `33,541/36,969` orders, chiếm phần lớn dữ liệu |
| Manager role chưa triển khai | Chưa có kết quả same-store/cross-store cho Manager |
| Cross-store compare chưa có endpoint trực tiếp hoàn chỉnh | Validation dùng aggregate backend riêng |
| RoutingState chưa key theo store | Observation giữa các store có thể bị trộn |

Mục này chứng minh việc áp dụng store scope cho mô hình bán lẻ đa chi nhánh trên dữ liệu công khai ở mức mô phỏng và kiểm thử kiến trúc; không phải tuyên bố hệ thống đã triển khai thực tế cho sáu chi nhánh.
