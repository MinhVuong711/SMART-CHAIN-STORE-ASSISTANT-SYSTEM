# Pareto Adaptive Router — V1/V2 technical draft

Phần này là bản nháp kỹ thuật cho mô hình Router, được đối chiếu trực tiếp với `router.service.js`, `router-v2.service.js`, `router-selector.service.js` và các test/sensitivity hiện có. Đây là tài liệu mô tả code hiện tại; không thay đổi Router hay kết quả benchmark.

## 1. Router code audit

### ROUTER CODE AUDIT

#### V1 (`ai-service/services/router.service.js`)

- **Hard constraints:** lấy từ `profile.hardConstraints` (hoặc alias `profile.constraints`). Code hỗ trợ `route`/`allowedRoutes` và các ngưỡng Q/L/C/P/G. Với L/C/P, giá trị candidate vượt ngưỡng bị loại; với Q/G, giá trị thấp hơn ngưỡng bị loại. Nếu không còn candidate, code fallback về `HYBRID`.
- **Candidate routes:** `RULE`, `HYBRID`, `LLM_ASSISTED` từ `ROUTER_CONFIG.candidates`.
- **Deterministic overrides:** sau khi lọc constraint và Pareto:
  1. `requiresPlanning` → `LLM_ASSISTED` nếu route còn trong Pareto front;
  2. `lookup` → `RULE`;
  3. `evidenceAvailable` → `HYBRID`;
  4. nếu không có override, chọn utility lớn nhất.
  Đây là semantic policy/heuristic override, không phải hard constraint. Vì vậy utility/state có thể thay đổi mà route cuối vẫn không đổi.
- **Pareto:** loại route bị route khác dominate trên năm objective sau khi chuẩn hóa hướng tối ưu.
- **Utility:** weighted sum với trọng số cố định `Q=.30, L=.15, C=.15, P=.15, G=.25`.
- **RoutingState:** `createRoutingState` khởi tạo theo route; `updateRoutingState` cập nhật số observation, latency trung bình, provider-failure rate, grounding-success rate và token trung bình bằng arithmetic mean.
- **Final selection:** ưu tiên override planning/lookup/evidence; nếu không có, utility cao nhất trong Pareto front.

#### V2 (`ai-service/services/router-v2.service.js`)

- **Hard constraints:** dùng `eligibleRoutes()`, trước hết áp dụng cùng các ngưỡng/`allowedRoutes`, sau đó hỗ trợ policy rõ ràng như `forbiddenRoutes`, `llmForbidden`/`privacyNoLLM`, `deterministicOnly`, `requiresEvidence` và `requiredCapability`.
- **Eligible routes:** tập route còn lại sau hard constraints. Nếu rỗng, implementation fallback sang `HYBRID` cho bước chọn cuối.
- **Semantic prior:** `lookup` ưu tiên RULE; `evidenceAvailable` ưu tiên HYBRID; `requiresPlanning`/complexity HIGH ưu tiên LLM_ASSISTED; sensitivity S2/S3 điều chỉnh privacy score. Đây là delta trên objective, không khóa route.
- **Pareto:** tính trên các eligible routes sau semantic prior và operational adjustment.
- **Utility:** dùng cùng `ROUTER_CONFIG.weights` và cùng phép đổi hướng L/C/P như V1.
- **RoutingState:** áp dụng cùng operational adjustment từ state hiện tại trước khi tính Pareto/utility.
- **Final selection:** route utility cao nhất trong Pareto front; không còn deterministic semantic override cuối pipeline.

#### Selector (`ai-service/services/router-selector.service.js`)

- **Default version:** V1.
- **Config flag:** `ADAPTIVE_ROUTER_VERSION=v2` chọn `router-v2.service.js`; mọi giá trị khác (hoặc không đặt biến) dùng V1.

## 2. Canonical notation and route set

Chỉ dùng năm ký hiệu sau:

- `Q` — Quality
- `L` — Latency
- `C` — Cost
- `P` — Privacy risk
- `G` — Groundedness

Tập route:

```text
R = { RULE, HYBRID, LLM_ASSISTED }
```

| Route | Ý nghĩa trong pipeline |
|---|---|
| `RULE` | Trả lời deterministic từ rule/backend/aggregate API; không gọi LLM. |
| `HYBRID` | Lấy evidence thật từ backend/Analytics rồi dùng LLM cho diễn giải có grounding và re-anchoring. |
| `LLM_ASSISTED` | LLM hỗ trợ planning/diễn giải nhiều hơn, nhưng vẫn bị giới hạn bởi SafeEvidence, structured claims và re-anchoring. |

## 3. QueryProfile và đầu vào Router

Các field được `buildQueryProfile`/`normalizeProfile` sử dụng hoặc truyền tới Router:

| Field | Vai trò |
|---|---|
| `intent` | Ý định SISD/QueryProfile; dùng để suy ra default flags/objectives. |
| `sensitivity` | Mức nhạy cảm; S2/S3 làm tăng ưu tiên privacy của non-LLM routes. |
| `complexity` | Độ phức tạp; HIGH góp phần ưu tiên planning/LLM. |
| `relatedDomains` | Metadata domain được giữ trong profile/builder. |
| `confidence` | Confidence từ profile detector. |
| `lookup` | Cờ retrieval/deterministic lookup. |
| `evidenceAvailable` | Có evidence Analytics/backend để diễn giải hay không. |
| `requiresPlanning` | Cần lập kế hoạch/phân tích mở hay không. |
| `objectives` | Danh sách objective nghiệp vụ của query. |
| `hardConstraints` / `constraints` | Policy giới hạn route hoặc ngưỡng objective; chỉ các field constraint thực tế mới là hard constraint. |
| `scores` | Có thể seed Q/G trong profile; các score còn lại được normalize/default. |

`lookup`, `evidenceAvailable` và `requiresPlanning` trong V1 mặc định là semantic signals. Chúng chỉ trở thành hard constraint khi caller truyền constraint policy tương ứng, chẳng hạn `allowedRoutes`, `forbidLLM` hoặc `requiredCapability`.

Hard-constraint mapping thực tế:

| Constraint | Điều kiện code | Route bị loại |
|---|---|---|
| `route` / `allowedRoutes` | Route không nằm trong allow-list | Route ngoài allow-list |
| `forbiddenRoutes` / `forbidRoutes` | Route nằm trong deny-list | Route trong deny-list |
| `llmForbidden` / `forbidLLM` / `privacyNoLLM` | Policy cấm LLM | `LLM_ASSISTED` |
| `deterministicOnly` / `deterministicBackendRequired` | Chỉ chấp nhận backend deterministic | `LLM_ASSISTED` |
| `requiresEvidence` khi `evidenceAvailable=false` | Không có evidence bắt buộc | Chỉ giữ `RULE` |
| `requiredCapability` | `rule`, `llm` hoặc `evidence` | Route không có capability tương ứng |
| Q/L/C/P/G threshold | Route không đạt ngưỡng score | Route vi phạm threshold |

## 4. Objective vector, Pareto front và utility

Implementation dùng vector:

```text
F(r) = [Q(r), L(r), C(r), P(r), G(r)]
```

Các score nằm trong `[0,1]`. Code lưu L/C/P theo hướng **thấp hơn tốt hơn** (latency, cost, privacy risk), còn Q/G theo hướng cao hơn tốt hơn. Khi so dominance và utility, V1/V2 đổi hướng ba chiều này:

```text
L⁺ = 1 - L,   C⁺ = 1 - C,   P⁺ = 1 - P
```

Do đó utility theo đúng config hiện tại là:

```text
U(r) = .30 Q(r) + .15 (1 − L(r)) + .15 (1 − C(r))
     + .15 (1 − P(r)) + .25 G(r)
```

Tổng trọng số bằng 1. Route `r` bị route `r'` dominate khi `r'` không kém trên mọi chiều sau đổi hướng và tốt hơn ít nhất một chiều. Pareto front:

```text
P* = { r ∈ R | không tồn tại r' ∈ R dominate(r', r) }
```

V1/V2 đều chọn utility lớn nhất trong `P*` khi không có policy override (V1) hoặc sau khi V2 hoàn tất Pareto (V2). Tie được xử lý theo thứ tự route hiện có vì sort ổn định theo insertion order.

## 5. RoutingState `S_t`

Gọi state tại thời điểm quyết định là `S_t`. Với mỗi route, state hiện có:

```text
S_t(route) = {
  observations,
  avgLatencyMs,
  providerFailureRate,
  groundingSuccessRate,
  avgInputTokens,
  avgOutputTokens
}
```

`updateRoutingState` dùng arithmetic mean trên các observation hợp lệ; không dùng EMA. Trong benchmark runner, quota 429, resolver/dependency failure và record không hợp lệ bị lọc trước khi state update theo policy hiện tại. Provider operational failure hợp lệ có thể tăng provider-failure rate; grounding chỉ cập nhật khi có output để verify.

Operational adjustment trong Router là:

```text
L := L + min(0.2, avgLatencyMs / 10000)
Q := Q − providerFailureRate × 0.2
G := G − (1 − groundingSuccessRate) × 0.2
```

Đây là **implementation semantics**: vì L đang được lưu ở raw lower-is-better scale, phép `L += ...` là một điều chỉnh code hiện tại, không nên diễn giải thành “latency cao tốt hơn”. Khi tính utility, L vẫn được đổi hướng thành `1−L`.

## 6. V1 pipeline (pseudocode)

```text
profile ← normalizeProfile(QueryProfile)
scores  ← base candidate scores
scores  ← semantic score deltas từ lookup/evidence/planning/sensitivity
scores  ← operational adjustment theo S_t
eligible ← route không vi phạm hardConstraints
front    ← non-dominated(eligible, scores)
if requiresPlanning and LLM_ASSISTED ∈ front: return LLM_ASSISTED
if lookup and RULE ∈ front: return RULE
if evidenceAvailable and HYBRID ∈ front: return HYBRID
return argmax(U(route)) trong front
```

Thứ tự trên giải thích vì sao RetailQA Adaptive benchmark có `adaptive divergence = 0`: state vẫn được quan sát/cập nhật và utility có thể thay đổi, nhưng các semantic override của V1 thường khóa route đúng theo profile.

## 7. V2 pipeline (pseudocode)

```text
profile ← normalizeProfile(QueryProfile)
eligible ← eligibleRoutes(profile, hardConstraints)
scores   ← base candidates
scores   ← semantic priors (lookup/evidence/planning/sensitivity)
scores   ← operational adjustment theo S_t
front    ← non-dominated(eligible, scores)
return argmax(U(route)) trong front
```

V2 vì vậy cho phép state/latency/failure/grounding làm thay đổi route khi utility và Pareto boundary thực sự đổi; không dùng `expectedRoute` để quyết định.

Độ phức tạp của phần chọn route nhỏ vì `|R| = 3`: lọc Pareto pairwise là `O(|R|²)` và utility là `O(|R|·5)`. Đây là overhead hằng số rất nhỏ so với gọi backend hoặc LLM; draft không suy diễn thêm latency Router riêng.

## 8. V1/V2 comparison

| Khía cạnh | V1 | V2 |
|---|---|---|
| Constraint layer | `route`/`allowedRoutes` + Q/L/C/P/G thresholds | V1 constraints + explicit privacy/deterministic/evidence/capability policies |
| Semantic flags | Score deltas **và** final deterministic override | Chỉ là score deltas/priors; không override cuối |
| Pareto + utility | Có, nhưng override có thể thắng utility | Có và là cơ chế chọn cuối |
| State | Arithmetic mean latency/failure/grounding/tokens | Cùng state/adjustment |
| Đặc tính | Dễ bảo toàn semantic policy, ít divergence trong benchmark | Adaptive hơn khi operational state làm đổi Pareto/utility |
| Selector | Mặc định | Chỉ bật bằng `ADAPTIVE_ROUTER_VERSION=v2` |

## 9. Ví dụ controlled sensitivity của V2

Đây là controlled sensitivity experiment, không phải factual RetailQA rerun. Frozen weights vẫn là `Q=.30, L=.15, C=.15, P=.15, G=.25`; grid gồm latency 100–10000 ms và failure rate 0–1.

| Profile | Baseline V2 | First tested switch | Diễn giải |
|---|---|---|---|
| Q001 | `LLM_ASSISTED` | latency 1000 ms, failure 1.0 → `RULE` | Utility LLM giảm đến gần RULE; cả ba route còn trên Pareto front tại điểm switch. |
| Q005 (comparison, evidence-backed) | `LLM_ASSISTED` | latency 2000 ms, failure 1.0 → `HYBRID` | HYBRID utility `0.661` vượt LLM `0.660`; RULE bị dominate ở điểm này. |
| Q019 | `LLM_ASSISTED` | Không switch trong grid đã thử | State/utility thay đổi nhưng chưa vượt decision boundary trong phạm vi thí nghiệm. |

Sensitivity output ghi nhận 108 controlled decisions, 10 adaptive state divergences và 62 policy divergences so với static baseline. Q001/Q005 có switch; Q019 không có switch trong grid. Đây chứng minh **khả năng** adaptation của V2 dưới state kiểm soát, không phải tuyên bố rằng RetailQA benchmark đã route động.

Chi tiết các ngưỡng đã quan sát:

- Q001: baseline margin `0.068`; tại `latency=1000 ms, failureRate=1.0`, route đổi `LLM_ASSISTED → RULE`, margin `0.007`; recovery sequence quay lại `LLM_ASSISTED` ở step 2.
- Q005: tại `latency=2000 ms, failureRate=1.0`, route đổi `LLM_ASSISTED → HYBRID`, margin `0.001` (`HYBRID=.661`, `LLM_ASSISTED=.660`).
- Q019: tại biên thử `10000 ms / failureRate=1.0`, `LLM_ASSISTED=.6745`, `HYBRID=.661`, margin `0.0135`; không có route switch trong grid.

## 9.1. Ví dụ V1: Q005

Q005 là câu comparison với `evidenceAvailable=true` và expected route HYBRID. V1 tạo score theo semantic profile, cập nhật theo `S_t`, lọc Pareto rồi áp dụng policy `evidenceAvailable → HYBRID` nếu HYBRID còn trên front. Vì vậy final route là HYBRID; số utility cụ thể không được dùng ở đây vì fixture minh họa không lưu một utility snapshot riêng cho V1.

## 9.2. Bảng semantic prior V2

Các delta dưới đây là giá trị thực tế trong `SEMANTIC_PRIOR`; route không được liệt kê có delta bằng 0.

| Flag | Route | Delta objective |
|---|---|---|
| `lookup` | RULE | `Q +.12, G +.08, L −.15, C −.15, P −.20` |
| `lookup` | HYBRID | `Q −.06` |
| `lookup` | LLM_ASSISTED | `Q −.12, G −.12` |
| `evidenceAvailable` | HYBRID | `Q +.08, G +.06` |
| `requiresPlanning` hoặc complexity HIGH | LLM_ASSISTED | `Q +.08, G +.01` |
| `requiresPlanning` hoặc complexity HIGH | RULE | `Q −.10` |
| sensitivity S2/S3 | LLM_ASSISTED | `P +.20` |
| sensitivity S2/S3 | HYBRID | `P +.08` |

## 10. Mapping sang đánh giá benchmark

- Adaptive benchmark đã đóng băng dùng Router V1 hiện hành; route thực tế là `RULE/HYBRID/LLM_ASSISTED = 12/16/8` trong 36 query, route match `36/36`, divergence `0`.
- V2 sensitivity/stress là controlled offline evidence; không có 36-query factual benchmark V2 tương đương trong draft này.
- `expectedRoute` chỉ là label tham chiếu/evaluation, không được dùng làm route input.
- Các lỗi provider, quota và dependency không được diễn giải thành factual failure của Router.

## 11. Legacy-symbol audit

Trong các Router implementation/test/script được audit không thấy legacy symbols `fQ`, `fT`, `fC`, `fR`, `fG`, `ρ`, `α`. Tài liệu này dùng thống nhất `Q`, `L`, `C`, `P`, `G` và `S_t`.

