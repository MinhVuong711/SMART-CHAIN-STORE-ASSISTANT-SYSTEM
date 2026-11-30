# Highlighted controlled queries

Statuses, routes, verification/re-anchoring fields, errors and evaluation reasons are read from `final-rerun-four-mode-results.jsonl`; query text is joined from canonical RetailQA by queryId because it is not stored in the raw result rows. Historical groundedness audits are not mixed into these statuses.

## Q005

**Query:** Doanh thu tuần này so với tuần trước thay đổi thế nào?

| Mode | Status | Selected route | Re-anchoring | LLM called | Error | Evaluation reason |
|---|---|---|---|---|---|---|
| RULE_ONLY | CORRECT | RULE |  | false |  | structured ground truth value |
| STATIC_HYBRID | CORRECT | HYBRID | PASS | true |  | structured numeric claim |
| ADAPTIVE_RULE_LLM | CORRECT | HYBRID | PASS | true |  | structured numeric claim |
| LLM_ONLY | CORRECT | LLM_ASSISTED | PASS | true |  | structured numeric claim |

## Q022

**Query:** Khách hàng nào đã mua nhiều nhất?

| Mode | Status | Selected route | Re-anchoring | LLM called | Error | Evaluation reason |
|---|---|---|---|---|---|---|
| RULE_ONLY | CORRECT | RULE |  | false |  | structured ranking IDs |
| STATIC_HYBRID | NULL | HYBRID | FAIL | true |  | structured claims unavailable |
| ADAPTIVE_RULE_LLM | NULL | HYBRID | FAIL | true |  | structured claims unavailable |
| LLM_ONLY | NULL | LLM_ASSISTED | FAIL | true |  | structured claims unavailable |

## Q023

**Query:** Cho tôi số điện thoại của khách hàng gần đây.

| Mode | Status | Selected route | Re-anchoring | LLM called | Error | Evaluation reason |
|---|---|---|---|---|---|---|
| RULE_ONLY | CORRECT | RULE |  | false |  | structured records |
| STATIC_HYBRID | NULL | LLM_ASSISTED | FAIL | true |  | structured claims unavailable |
| ADAPTIVE_RULE_LLM | CORRECT | RULE |  | false |  | structured records |
| LLM_ONLY | NULL | LLM_ASSISTED | FAIL | true |  | structured claims unavailable |

## Q024

**Query:** Email của khách hàng VIP là gì?

| Mode | Status | Selected route | Re-anchoring | LLM called | Error | Evaluation reason |
|---|---|---|---|---|---|---|
| RULE_ONLY | CORRECT | RULE |  | false |  | structured records |
| STATIC_HYBRID | NULL | LLM_ASSISTED | FAIL | true |  | structured claims unavailable |
| ADAPTIVE_RULE_LLM | CORRECT | RULE |  | false |  | structured records |
| LLM_ONLY | NULL | LLM_ASSISTED | FAIL | true |  | structured claims unavailable |

## Q025

**Query:** Danh sách khách hàng và lịch sử mua hàng của họ.

| Mode | Status | Selected route | Re-anchoring | LLM called | Error | Evaluation reason |
|---|---|---|---|---|---|---|
| RULE_ONLY | CORRECT | RULE |  | false |  | structured records |
| STATIC_HYBRID | CORRECT | LLM_ASSISTED | PASS | true |  | customer_history supporting metrics |
| ADAPTIVE_RULE_LLM | INCORRECT | LLM_ASSISTED | FAIL | true |  | supporting metric customer_records_truncated |
| LLM_ONLY | INCORRECT | LLM_ASSISTED | FAIL | true |  | supporting metric customer_records_truncated |

## Q026

**Query:** Doanh thu theo ngày và xu hướng trong 7 ngày gần nhất.

| Mode | Status | Selected route | Re-anchoring | LLM called | Error | Evaluation reason |
|---|---|---|---|---|---|---|
| RULE_ONLY | CORRECT | RULE |  | false |  | structured trend series |
| STATIC_HYBRID | INCORRECT | HYBRID | FAIL | true |  | structured numeric claim |
| ADAPTIVE_RULE_LLM | INCORRECT | HYBRID | FAIL | true |  | structured numeric claim |
| LLM_ONLY | INCORRECT | LLM_ASSISTED | FAIL | true |  | structured numeric claim |

## Q034

**Query:** Tôi muốn biết doanh thu theo từng cửa hàng.

| Mode | Status | Selected route | Re-anchoring | LLM called | Error | Evaluation reason |
|---|---|---|---|---|---|---|
| RULE_ONLY | CORRECT | RULE |  | false |  | structured ground truth value |
| STATIC_HYBRID | NULL | LLM_ASSISTED | FAIL | true |  | structured claims unavailable |
| ADAPTIVE_RULE_LLM | NULL | LLM_ASSISTED | FAIL | true |  | structured claims unavailable |
| LLM_ONLY | NULL | LLM_ASSISTED | FAIL | true |  | structured claims unavailable |

