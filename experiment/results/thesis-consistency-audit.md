# H3 consistency audit

Phạm vi: audit offline các draft và canonical artifacts hiện có. Không chạy LLM/benchmark, không sửa raw JSONL, evaluator, ground truth, Router hoặc Word.

## 1. Synthetic PII / Q025

**Q025 PII AUDIT**

| Mục | Kết quả audit |
|---|---|
| Original Online Retail II fields | `Invoice/InvoiceNo`, `StockCode`, `Description`, `Quantity`, `InvoiceDate`, `Price/UnitPrice`, `Customer ID/CustomerID`, `Country`; không có `name`, `phone`, `email`. |
| Synthetic fields used | Không tìm thấy pipeline Faker/synthetic generator/seed tạo PII trong repository. Q025 canonical evidence chứa `name/phone/email = null`; customer rows được định danh bằng `CustomerID`. |
| Generator | Không tìm thấy. `experiment/import-online-retail.js` chỉ nạp products/orders/order details và không chèn name/phone/email. |
| Seed | Không có seed PII trong code/repository. |
| Generated count | Không xác định/không có bằng chứng về PII được generate. Q025 evidence có 5,878 customer records trước minimization và 50 records sau minimization; đây là record count, không phải số PII tổng hợp. |
| Stored where | Schema customer-service có các cột `name`, `phone`, `email`, nhưng import benchmark trong repository không ghi giá trị PII vào đó. |
| Used by Q025 | Q025 dùng `customer_count`, `customer_records_truncated` và customer-history metadata. `CUSTOMER_###` trong masking/tests là token deterministic của `masking.service.js`, không phải tên khách hàng thật. |

**Kết luận:** chưa có căn cứ để viết rằng Q025 sử dụng PII tổng hợp. Đoạn “Online Retail II không chứa trực tiếp tên...” chỉ nên giữ với phần sau được chỉnh thành: *customer benchmark records được tạo từ CustomerID và PII fields được giữ null; token `CUSTOMER_###` là masking token phục vụ audit.* Không thêm Faker/seed vào luận văn.

## 2. expectedRoute

**EXPECTED ROUTE AUDIT**

| Mục | Kết quả |
|---|---|
| Source file | `experiment/retailqa/retailqa.json`, field `expectedRoute` trên từng query. |
| Label creation method | Label được ghi inline trong dataset ở commit `347688f`; không tìm thấy script sinh label. |
| Manual or generated | Manual/curated dataset field; không có artifact annotator độc lập. |
| Independent from Router | Không chứng minh được tính độc lập; label không gọi Router code khi load dataset. |
| Uses Router code | Không trực tiếp. Tuy nhiên static policy/semantic intent có cùng ý tưởng, nên có rủi ro circularity ở cấp policy. |
| Potential circularity | Có: route label được thiết kế theo policy semantic tương tự Router, dù không phải output runtime của Router. |

Bốn mismatch static đã được ghi nhận (`Q002`, `Q015`, `Q023`, `Q024`); đây là bằng chứng label và policy runtime không đồng nhất tuyệt đối, không phải lý do sửa label.

Không gọi `route match = 100%` là accuracy routing. Câu dùng đúng:

> ExpectedRoute được sử dụng như kiểm tra consistency với policy thiết kế, không phải ground truth độc lập cho chất lượng routing.

Independent route annotation: **NOT COMPLETED**. Hướng cải thiện: hai annotator không xem Router output, gán RULE/HYBRID/LLM_ASSISTED độc lập, giải quyết bất đồng và báo agreement.

## 3. Intent consistency

`ai-service/services/intent.service.js` là keyword detector. RetailQA chứa 9 intent; detector không có nhánh explicit cho `cause_analysis` hoặc `planning`, và có nhánh runtime `revenue_daily` không phải nhãn RetailQA.

| Intent RetailQA | Có trong SISD? | Mapping hiện tại | Cần sửa tài liệu? |
|---|---|---|---|
| `revenue` | Có, cùng tên | `revenue`; câu có “hôm nay/theo ngày” có thể thành `revenue_daily` | Có, ghi rõ subtype runtime |
| `summary` | Có | `summary`, nhưng Q002 có thể detect thành `revenue` do keyword “doanh thu” | Có, nêu keyword precedence |
| `trend` | Một phần | `trend` nếu có “tăng/giảm/xu hướng”; một số câu trend thành `revenue_daily` | Có |
| `comparison` | Có | `comparison` | Không |
| `top_products` | Có | `top_products` | Không |
| `orders` | Có | `orders` | Không |
| `customers` | Có | `customers`; Q016 có thể thành `comparison` vì “thay đổi” | Có |
| `cause_analysis` | Không có nhánh explicit | Q019→`revenue_daily`, Q020→`revenue`, Q031→`general` | Có |
| `planning` | Không có nhánh explicit | Q021→`revenue`; runner vẫn dùng `row.intent`/complexity để dựng routing profile | Có |

Các mismatch detector đã tái lập: `Q002,Q003,Q004,Q008,Q016,Q019,Q020,Q021,Q031`. Không đổi intent code trong task này; tài liệu phải phân biệt **RetailQA intent** và **runtime predictedIntent**.

## 4. Token interpretation

Canonical totals:

- STATIC_HYBRID: 28 calls, input `123,360`, output `3,691`.
- ADAPTIVE_RULE_LLM: 24 calls, input `159,005`, output `3,295`.

Derived:

```text
LLM call reduction = (28−24)/28 = 14.29%
Input token increase = (159005−123360)/123360 = 28.90%
```

Vì vậy không viết “Adaptive giảm cost”. Câu đúng:

> Adaptive giảm số lần kích hoạt LLM từ 28 xuống 24 (khoảng 14,29%), nhưng tổng input token tăng từ 123.360 lên 159.005 (khoảng 28,90%). Vì vậy kết quả hiện tại chỉ cho thấy giảm tần suất gọi LLM, chưa chứng minh giảm tổng chi phí tính toán.

### Token theo route

| Mode | Route | Calls | Input tokens | Avg/call |
|---|---|---:|---:|---:|
| STATIC_HYBRID | HYBRID | 18 | 60,814 | 3,378.56 |
| STATIC_HYBRID | LLM_ASSISTED | 10 | 62,546 | 6,254.60 |
| ADAPTIVE_RULE_LLM | HYBRID | 16 | 99,922 | 6,245.12 |
| ADAPTIVE_RULE_LLM | LLM_ASSISTED | 8 | 59,083 | 7,385.38 |

### Token theo intent

| Intent | Static calls/input/avg | Adaptive calls/input/avg |
|---|---:|---:|
| `summary` | 3 / 56,547 / 18,849 | 3 / 56,547 / 18,849 |
| `revenue` | 3 / 37,780 / 12,593.33 | 2 / 37,658 / 18,829 |
| `revenue_daily` | 3 / 19,699 / 6,566.33 | 3 / 59,099 / 19,699.67 |
| `customers` | 7 / 5,895 / 842.14 | 4 / 2,323 / 580.75 |
| Other intents | 12 / 3,439 / 286.58 | 12 / 3,378 / 281.50 |

Top five input-token queries:

| Mode | Query | Intent | Input tokens |
|---|---|---|---:|
| STATIC_HYBRID | Q021 | revenue | 18,857 |
| STATIC_HYBRID | Q032 | summary | 18,851 |
| STATIC_HYBRID | Q017 | summary | 18,849 |
| STATIC_HYBRID | Q018 | summary | 18,847 |
| STATIC_HYBRID | Q020 | revenue | 18,801 |
| ADAPTIVE_RULE_LLM | Q004 | revenue_daily | 39,819 |
| ADAPTIVE_RULE_LLM | Q021 | revenue | 18,857 |
| ADAPTIVE_RULE_LLM | Q032 | summary | 18,851 |
| ADAPTIVE_RULE_LLM | Q017 | summary | 18,849 |
| ADAPTIVE_RULE_LLM | Q018 | summary | 18,847 |

**TOKEN ROOT CAUSE**

- Supported explanation: Adaptive has fewer calls but one very large `Q004` input (`39,819` vs Static `453` for Q004), while summary/evidence-heavy queries remain around 18.8k. This is sufficient to explain the observed total increase at the log level.
- Evidence: canonical JSONL token metadata and per-query route/intent fields; Q022/Q025 minimization metadata confirms bounded SafeEvidence for those customer cases.
- Unsupported assumptions: current Q004 record does not preserve complete evidence-size metadata, so logs do not prove whether the excess came from SafeEvidence, prompt/context assembly, provider tokenization, or a one-off runtime artifact. Do not claim “Adaptive sends longer evidence” as a proven causal mechanism.

## 5. Latency p95 and outliers

Canonical Adaptive latency summary: average `7,491 ms`, median/p50 `3,806 ms`, p90 `14,873 ms`, p95 `43,916 ms`, max `49,816 ms`.

| Query | Route | Latency | LLM used | Status | Error |
|---|---|---:|---|---|---|
| Q025 | LLM_ASSISTED | 49,816 ms | yes | benchmark-valid, REANCHOR FAIL | none |
| Q016 | HYBRID | 43,916 ms | yes | benchmark-valid, PASS | none |
| Q020 | LLM_ASSISTED | 21,587 ms | yes | benchmark-valid, FAIL | none |
| Q007 | HYBRID | 14,873 ms | yes | benchmark-valid, FAIL | none |
| Q017 | HYBRID | 14,710 ms | yes | benchmark-valid, FAIL | none |

Distribution: `36` valid queries, `8` over 10 seconds, `2` over 30 seconds. Outliers are retained; no provider/network error is attached to these five records. The logs support only: *p95 cao do một số truy vấn LLM có latency lớn; log hiện tại chưa đủ để quy nguyên nhân riêng cho warm-up, model inference hay hệ thống.*

## 6. Differential Masking terminology

**MASKING TERMINOLOGY AUDIT**

- `Differential Masking`: used in section 6/7 and masking service comments; this is the correct term for deterministic masking/generalization/data minimization.
- `Differential Privacy`: appears as a distinction/limitation, not as the implemented mechanism.
- `privacy budget`, `epsilon`, `delta`: no occurrence in audited drafts/code contract.
- Incorrect claim found: none in the current drafts; retain explicit “not Differential Privacy” disclaimer.

Canonical definition:

> Differential Masking là cơ chế làm mờ dữ liệu với mức biến đổi khác nhau theo sensitivity, intent, trường dữ liệu và policy. Cơ chế này không sử dụng privacy budget ε và không được coi là Differential Privacy.

## 7. Router naming and benchmark naming

Use this mapping consistently:

- `Adaptive Rule–LLM (Router V1)`: the RetailQA benchmark mode `ADAPTIVE_RULE_LLM` and its frozen 36-query result.
- `Adaptive Router V2`: the controlled stress/sensitivity implementation; no factual 36-query benchmark result.
- `Pareto Router`: generic family name only; qualify it as V1 or V2 whenever a metric/table is shown.

Places requiring wording check: section 6 mode table, comparison tables, Router sensitivity subsection, and any sentence that says “Adaptive” without a version.

## 8. Heading style audit

No `.docx`/Word source is present in the workspace, so actual Heading 1/2/3 styles cannot be verified. Current Markdown drafts use `#`, `##`, `###`; this is not evidence of Word styles.

Recommended mapping:

- Main sections (`6.`, `7.`): Heading 1.
- `6.1`–`6.8`, `7.1`–`7.6`: Heading 2.
- `6.6.1` and deeper: Heading 3.
- Do not use bold-only pseudo-headings.

## 9. Mall Customer status

Current draft is conservative and correct: Mall Customer Segmentation is auxiliary and has no completed quantitative benchmark. No accuracy claim was found. Keep status `chưa hoàn tất`; do not fill a number.

## 10. Multi-store wording

Current section 7 consistently states that `Country` is used to construct **six simulated stores**, not six real branches. Keep the limitation and avoid “triển khai 6 cửa hàng thật”, “6 chi nhánh thật” or “dữ liệu chi nhánh thực”.

## Open issues

1. Independent route annotation is not completed.
2. Customer PII population is not reproducible from tracked import code; do not describe it as Faker/synthetic without a source artifact.
3. Q004 token-size cause is not identifiable from existing metadata.
4. Word heading styles require the original `.docx` source.
5. Canonical benchmark logs contain Gemini provider metadata while section 6 describes the Local LLM Adapter; wording should distinguish architecture capability from benchmark runtime history.

