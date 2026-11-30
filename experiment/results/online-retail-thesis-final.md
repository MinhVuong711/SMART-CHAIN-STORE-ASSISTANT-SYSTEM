# Online Retail II — kết quả thực nghiệm cuối

## Bộ dữ liệu và RetailQA

Benchmark Online Retail II sử dụng cùng một bộ RetailQA gồm 36 câu hỏi cho ba cấu hình: `RULE_ONLY`, `STATIC_HYBRID` và `ADAPTIVE_RULE_LLM`. Ground-truth resolver đã xử lý đủ 36/36 câu ở cả ba cấu hình. Các chỉ số dưới đây giữ nguyên câu hỏi chưa đánh giá được dưới dạng `null`; `resolved/coverage` trong bảng là số câu có kết quả đúng hoặc sai xác định (`correct + incorrect`) trên tổng 36 câu.

## So sánh ba cấu hình

| Mode | Correct | Incorrect | Null | Coverage | Evaluable Accuracy | Overall Success Rate |
|---|---:|---:|---:|---:|---:|---:|
| RULE_ONLY | 27 | 4 | 5 | 86.11% (31/36) | 87.10% (27/31) | 75.00% (27/36) |
| STATIC_HYBRID | 17 | 3 | 16 | 55.56% (20/36) | 85.00% (17/20) | 47.22% (17/36) |
| ADAPTIVE_RULE_LLM | 20 | 1 | 15 | 58.33% (21/36) | 95.24% (20/21) | 55.56% (20/36) |

`Null` không bị loại khỏi báo cáo. Vì vậy, evaluable accuracy và overall success rate được báo cáo đồng thời để không che khuất độ bao phủ đánh giá.

## Common evaluable set

Trên các câu mà cả ba cấu hình đều cho kết quả có thể đánh giá, common set gồm 17 câu:

`Q001, Q002, Q003, Q006, Q009, Q012, Q013, Q015, Q022, Q025, Q026, Q027, Q028, Q033, Q034, Q035, Q036`.

Trên cùng mẫu số này, mỗi cấu hình đạt 16/17, tương đương 94.12%. Q025 là câu sai của `STATIC_HYBRID` và `ADAPTIVE_RULE_LLM`; Q033 là câu sai của `RULE_ONLY`.

## Latency

| Mode | Mean (ms) | P50 (ms) | P95 (ms) |
|---|---:|---:|---:|
| RULE_ONLY | 899.25 | 101 | 4043 |
| STATIC_HYBRID | 4848.50 | 3407 | 13427 |
| ADAPTIVE_RULE_LLM | 7491.17 | 3806 | 43916 |

Adaptive có latency cao nhất trong benchmark hiện tại. Không có cơ sở để kết luận Adaptive nhanh hơn.

## LLM usage

| Mode | LLM calls | Call rate | Input tokens | Output tokens |
|---|---:|---:|---:|---:|
| RULE_ONLY | 0 | 0.00% | 0 | 0 |
| STATIC_HYBRID | 28 | 77.78% | 123,360 | 3,691 |
| ADAPTIVE_RULE_LLM | 24 | 66.67% | 159,005 | 3,295 |

So với Static, Adaptive giảm số lần gọi LLM 14.29%, tăng input tokens 28.90% và giảm output tokens 10.73%. Do chưa có pricing/runtime cost được đo, không kết luận Adaptive làm giảm tổng chi phí.

## Groundedness

| Mode | PASS | REPAIR | FAIL | Confirmed factual FAIL |
|---|---:|---:|---:|---|
| RULE_ONLY | N/A | N/A | N/A | N/A (không có LLM re-anchoring) |
| STATIC_HYBRID | 7 | 2 | 19 | Q004, Q010, Q025 |
| ADAPTIVE_RULE_LLM | 6 | 2 | 16 | Q025 |

`FAIL` là trạng thái grounding tổng hợp, không đồng nghĩa mọi trường hợp đều là hallucination. Các factual mismatch đã xác nhận được tách riêng ở cột cuối. Phần còn lại gồm các trường hợp thiếu claim/evidence, metric không thể kiểm chứng hoặc nội dung định tính/không xác định được bằng evaluator hiện tại. Các ca REPAIR của Adaptive là Q026 và Q034.

## Kết luận

Trên benchmark hiện tại, Adaptive Rule-LLM chưa chứng minh ưu thế về factual accuracy hoặc latency. Trên common evaluable set, cả ba cấu hình đều đạt 16/17. Adaptive có evaluable accuracy cao hơn trên toàn bộ các câu đã đánh giá, nhưng coverage thấp hơn Rule-only và latency cao nhất. Kết quả cho thấy cơ chế điều phối tạo ra các trade-off giữa coverage, groundedness, số lần gọi LLM, token usage và latency.

### Ghi chú về tính nhất quán dữ liệu

- Các bảng dùng `evaluation-coverage-summary.json` và các summary canonical sau re-evaluation.
- Raw Adaptive JSONL còn các record legacy có `answerCorrect` 19 true / 0 false / 17 null; canonical re-evaluation là 20 / 1 / 15 (Q022 được xác nhận đúng, Q025 được xác nhận factual fail). Raw JSONL không bị mutate.
- Một số cách tính percentile trực tiếp từ raw rows cho giá trị khác do quy ước percentile/order statistic khác nhau; bảng cuối dùng quy ước latency đã freeze trong summary canonical (mean 899.25/4848.50/7491.17 ms; P50 101/3407/3806 ms; P95 4043/13427/43916 ms).
