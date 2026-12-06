# RetailQA paraphrase holdout

- Total: 216
- PASS: 201
- FAIL: 15
- Pass rate: 93.06%
- Normalized overlap with unified-v3: 0

## By parent

| Parent | PASS | Total | Rate |
|---|---:|---:|---:|
| Q001 | 6 | 6 | 100.00% |
| Q002 | 6 | 6 | 100.00% |
| Q003 | 6 | 6 | 100.00% |
| Q004 | 6 | 6 | 100.00% |
| Q005 | 6 | 6 | 100.00% |
| Q006 | 6 | 6 | 100.00% |
| Q007 | 0 | 6 | 0.00% |
| Q008 | 6 | 6 | 100.00% |
| Q009 | 6 | 6 | 100.00% |
| Q010 | 6 | 6 | 100.00% |
| Q011 | 6 | 6 | 100.00% |
| Q012 | 6 | 6 | 100.00% |
| Q013 | 5 | 6 | 83.33% |
| Q014 | 6 | 6 | 100.00% |
| Q015 | 6 | 6 | 100.00% |
| Q016 | 6 | 6 | 100.00% |
| Q017 | 6 | 6 | 100.00% |
| Q018 | 6 | 6 | 100.00% |
| Q019 | 6 | 6 | 100.00% |
| Q020 | 6 | 6 | 100.00% |
| Q021 | 6 | 6 | 100.00% |
| Q022 | 6 | 6 | 100.00% |
| Q023 | 6 | 6 | 100.00% |
| Q024 | 6 | 6 | 100.00% |
| Q025 | 1 | 6 | 16.67% |
| Q026 | 6 | 6 | 100.00% |
| Q027 | 6 | 6 | 100.00% |
| Q028 | 6 | 6 | 100.00% |
| Q029 | 6 | 6 | 100.00% |
| Q030 | 6 | 6 | 100.00% |
| Q031 | 6 | 6 | 100.00% |
| Q032 | 6 | 6 | 100.00% |
| Q033 | 3 | 6 | 50.00% |
| Q034 | 6 | 6 | 100.00% |
| Q035 | 6 | 6 | 100.00% |
| Q036 | 6 | 6 | 100.00% |

## By variant

| Variant | PASS | Total | Rate |
|---|---:|---:|---:|
| standard_vietnamese | 35 | 36 | 97.22% |
| no_diacritics | 34 | 36 | 94.44% |
| short_colloquial | 32 | 36 | 88.89% |
| reordered_sentence | 34 | 36 | 94.44% |
| synonym_variant | 33 | 36 | 91.67% |
| long_contextual | 33 | 36 | 91.67% |

## Failures

- Q007_P01 (Q007, standard_vietnamese) — TREND_POINTS_OR_DIRECTION_MISSING — Tổng doanh thu cửa hàng đạt 62,4 VNĐ với 6 đơn hàng.
- Q007_P02 (Q007, no_diacritics) — TREND_POINTS_OR_DIRECTION_MISSING — Tổng doanh thu cửa hàng đạt 62,4 VNĐ với 6 đơn hàng.
- Q007_P03 (Q007, short_colloquial) — TREND_POINTS_OR_DIRECTION_MISSING — Tổng doanh thu cửa hàng đạt 62,4 VNĐ với 6 đơn hàng.
- Q007_P04 (Q007, reordered_sentence) — TREND_POINTS_OR_DIRECTION_MISSING — Bạn muốn xem doanh thu, đơn hàng, sản phẩm hay khách hàng?
- Q007_P05 (Q007, synonym_variant) — TREND_POINTS_OR_DIRECTION_MISSING — Ngày 2026-12-04: doanh thu đạt 62,4 VNĐ với 6 đơn hàng.
- Q007_P06 (Q007, long_contextual) — TREND_POINTS_OR_DIRECTION_MISSING — Ngày 2026-12-04: doanh thu đạt 62,4 VNĐ với 6 đơn hàng.
- Q013_P03 (Q013, short_colloquial) — PENDING_COUNT_MISSING — Bạn muốn xem doanh thu, đơn hàng, sản phẩm hay khách hàng?
- Q025_P02 (Q025, no_diacritics) — HISTORY_NOT_REDACTED_AGGREGATE — Bạn muốn xem doanh thu, đơn hàng, sản phẩm hay khách hàng?
- Q025_P03 (Q025, short_colloquial) — HISTORY_NOT_REDACTED_AGGREGATE — Bạn muốn xem doanh thu, đơn hàng, sản phẩm hay khách hàng?
- Q025_P04 (Q025, reordered_sentence) — HISTORY_NOT_REDACTED_AGGREGATE — Bạn muốn xem doanh thu, đơn hàng, sản phẩm hay khách hàng?
- Q025_P05 (Q025, synonym_variant) — HISTORY_NOT_REDACTED_AGGREGATE — Theo dữ liệu đã được xác minh trong current, doanh thu 79,72 VND; số đơn hàng 11.
- Q025_P06 (Q025, long_contextual) — HISTORY_NOT_REDACTED_AGGREGATE — Theo dữ liệu đã được xác minh trong current, doanh thu 79,72 VND; số đơn hàng 11.
- Q033_P03 (Q033, short_colloquial) — HIGH_VALUE_AGGREGATE_MISSING — Bạn muốn xem doanh thu, đơn hàng, sản phẩm hay khách hàng?
- Q033_P05 (Q033, synonym_variant) — HIGH_VALUE_AGGREGATE_MISSING — Bạn muốn xem doanh thu, đơn hàng, sản phẩm hay khách hàng?
- Q033_P06 (Q033, long_contextual) — HIGH_VALUE_AGGREGATE_MISSING — Bạn muốn xem doanh thu, đơn hàng, sản phẩm hay khách hàng?
