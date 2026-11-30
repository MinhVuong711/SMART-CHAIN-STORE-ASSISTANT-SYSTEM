# Pareto Router V1/V2 — final audit

## Router V1 vs V2

| Thành phần | V1 | V2 |
|---|---|---|
| Hard constraints | profile.hardConstraints/constraints, route/allow-list và Q/L/C/P/G threshold | V1 constraints + explicit forbidden/privacy/deterministic/evidence/capability policies |
| Semantic handling | Score deltas và final semantic override (planning -> LLM, lookup -> RULE, evidence -> HYBRID) | Semantic priors chỉ điều chỉnh objective; không override cuối |
| Pareto/utility | Pareto rồi utility, trừ khi semantic override thắng | Pareto trên eligible routes rồi utility |
| Weights | Q=.30, L=.15, C=.15, P=.15, G=.25 | Q=.30, L=.15, C=.15, P=.15, G=.25 |
| State | Arithmetic mean latency/failure/grounding/token | Cùng RoutingState và operational adjustment |

RetailQA Adaptive dùng 36/36 query, selected route RULE/HYBRID/LLM_ASSISTED = 12/16/8, route match 36/36 và adaptive divergence = 0. Audit profile đầu vào cho thấy cả 36 RetailQA profile đều có hardConstraints = {} (không có constraint policy bổ sung); lookup/evidence/planning là semantic signals trong run này. Điều này không có nghĩa V1 không adaptive: scoring/state vẫn được cập nhật, nhưng semantic policy cuối chi phối mạnh trên profile RetailQA hiện tại.

## Sensitivity experiment

| Query | Baseline | Switch condition | New route | Margin |
|---|---|---|---|---:|
| Q001 | LLM_ASSISTED | 1000 ms, failure=1.0 | RULE | 0.0070 |
| Q005 | LLM_ASSISTED | 2000 ms, failure=1.0 | HYBRID | 0.0010 |
| Q019 | LLM_ASSISTED | Không switch trong grid; tại 10000 ms/failure=1.0: LLM=.6745, HYBRID=.661 | — | 0.0135 |

### Sensitivity summary

| Total decisions | State divergences | Divergence rate |
|---:|---:|---:|
| 108 | 10 | 9.26% |

Mười divergence là số quyết định trong sensitivity grid mà state vận hành làm route khác baseline; đây không phải số query sai.

## Drift experiment

| Total | Normal | Degraded | Recovery | State-driven divergence | Rate |
|---:|---:|---:|---:|---:|---:|
| 180 | 60 | 60 | 60 | 7 | 3.89% |

Seed = 42. NORMAL dùng 100 ms, providerFailure=false, groundingSuccess=true; DEGRADED dùng 2500 ms, providerFailure=true, groundingSuccess=false; RECOVERY trở về 100 ms và success. Bảy query IDs bị state-driven divergence là Q009, Q012, Q013, Q015, Q028, Q030, Q035.

First switch: sequence 115, DEGRADED step 55, Q012, LLM_ASSISTED -> RULE. Detection observations: Q009=55, Q012=54. Recovery observations: Q009=19, Q012=18, Q028=54, Q030=44; Q035/Q013/Q015 chưa đủ occurrences để xác nhận recovery.

Ghi chú audit: trường summary `detectionDelayByProfile` trong drift JSON chỉ theo dõi Q001/Q005/Q019 nên để null; các số Q009/Q012 và recovery được xác minh từ từng row tuần tự và artifact drift content, không phải suy đoán.

## Sensitivity và drift đo hai hiện tượng khác nhau

Sensitivity là grid độc lập có kiểm soát: 6 latency levels × 6 failure levels × 3 profiles = 108 decisions. Drift là workload tuần tự 180 query, trong đó quyết định dùng S_t rồi observation cập nhật S_(t+1). Vì vậy 10/108 và 7/180 không mâu thuẫn và không được gộp thành một tỷ lệ.

## RoutingState và giới hạn diễn giải

Router lưu observations, arithmetic mean latency, provider failure rate, grounding success rate và token means theo route. Implementation hiện tại không dùng EMA và không key theo store trong Router core. Arithmetic-mean inertia làm detection/recovery có thể trễ; đây là limitation/động cơ cho nghiên cứu EMA hoặc windowed state trong tương lai, không phải thay đổi đã thực hiện.

Divergence khác error: route thay đổi chỉ cho thấy state/utility vượt decision boundary. Các thí nghiệm này chứng minh khả năng phản ứng với operational state, không chứng minh factual accuracy tăng.

## Kết luận

Router V2 chứng minh khả năng thay đổi quyết định theo operational state trong các thí nghiệm có kiểm soát. Trong sensitivity grid, có 10/108 state-driven divergences (9.26%); trong sequential drift workload, có 7/180 (3.89%), với detection/recovery delay như trên. Hai kết quả phản ánh hai thiết kế thí nghiệm khác nhau. Tuy nhiên, route divergence không đồng nghĩa với error và các thí nghiệm này chưa chứng minh Router V2 cải thiện factual accuracy.
