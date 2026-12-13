import unittest

from training.prompt_contract import SYSTEM_INSTRUCTION, build_messages, project_adapter_payload
from training.local_adapter_server import ClaimContractRejection, sanitize


class LocalComparisonPromptContractTests(unittest.TestCase):
    def test_product_units_commentary_is_projected_without_authority_or_history(self):
        window = {"period": "2025-03-01/2025-03-31", "comparisonPeriod": "2025-01-29/2025-02-28"}
        projected = project_adapter_payload(
            {"question": "synthetic product commentary", "intent": "commentary", "metrics": ["product_units_direction"],
             "role": "admin", "storeId": 1, "user": {"email": "hidden@example.invalid"},
             "conversationHistory": [{"content": "private history"}]},
            {"route": "HYBRID", "scores": {"private": 1}},
            {"status": "available", "metrics": {"product_units_direction": "increase"}, "records": [{"email": "row@example.invalid"}]},
            {"taskType": "commentary", "claimableMetrics": ["product_units_direction"],
             "requiredMetrics": ["product_units_direction"], "observationDirections": ["increase", "decrease", "stable"],
             "observationWindows": {"product_units_direction": window}},
        )
        self.assertEqual(projected["safeEvidence"]["metrics"], {"product_units_direction": "increase"})
        self.assertEqual(projected["claimContract"]["observationWindows"], {"product_units_direction": window})
        serialized = str(projected)
        for forbidden in ("hidden@example.invalid", "private history", "row@example.invalid", "storeId", "scores"):
            self.assertNotIn(forbidden, serialized)

    def test_business_answer_and_exact_period_metric_instructions_are_explicit(self):
        self.assertIn("draftResponse.answer must be a non-empty Vietnamese string", SYSTEM_INSTRUCTION)
        self.assertIn("exact metric keys present in both SafeEvidence.metrics and ClaimContract.claimableMetrics", SYSTEM_INSTRUCTION)
        self.assertIn("exact period-specific metric key for each period", SYSTEM_INSTRUCTION)
        self.assertIn("never substitute or invent a generic metric key", SYSTEM_INSTRUCTION)
        self.assertIn("calendar date labels are not metric values and do not need numeric claims", SYSTEM_INSTRUCTION)
        self.assertIn("do not state any other unclaimed numeric value", SYSTEM_INSTRUCTION)
        self.assertNotIn("2011-10", SYSTEM_INSTRUCTION)
        self.assertNotIn("2011-11", SYSTEM_INSTRUCTION)

    def test_runtime_template_includes_contract_and_safe_evidence_as_separate_fields(self):
        evidence = {"periods": ["2024-01", "2024-02"], "metrics": {
            "comparison": {"2024-01": {"total_revenue": 12}, "2024-02": {"total_revenue": 13}},
            "total_revenue_2024_01": 12, "total_revenue_2024_02": 13}}
        contract = {"claimableMetrics": ["comparison", "total_revenue_2024_01", "total_revenue_2024_02"]}
        messages = build_messages(
            {"question": "Compare", "intent": "comparison", "periods": ["2024-01", "2024-02"],
             "role": "admin", "storeId": 987, "user": {"email": "sentinel@example.invalid",
             "conversationHistory": [{"content": "private history sentinel"}], "access": {"secret": "not-for-model"}}},
            {"route": "HYBRID", "queryProfile": {"role": "admin", "user": {"email": "duplicate@example.invalid"}}, "scores": {"secret": 1}},
            {**evidence, "filters": {"store_id": 987}, "records": [{"email": "row@example.invalid"}], "source": "analytics"},
            contract, [{"role": "user", "content": "top-level history sentinel"}],
        )
        self.assertEqual(messages[0]["content"], SYSTEM_INSTRUCTION)
        self.assertEqual([message["role"] for message in messages], ["system", "user"])
        self.assertIn('"safeEvidence":{"periods":["2024-01","2024-02"],"metrics":{"comparison":{"2024-01":{"total_revenue":12},"2024-02":{"total_revenue":13}},"total_revenue_2024_01":12,"total_revenue_2024_02":13}}', messages[1]["content"])
        self.assertIn('"claimContract":{"claimableMetrics":["comparison","total_revenue_2024_01","total_revenue_2024_02"]}', messages[1]["content"])
        for forbidden in ("sentinel@example.invalid", "duplicate@example.invalid", "row@example.invalid",
                          "private history sentinel", "top-level history sentinel", "not-for-model", "storeId", "store_id", '"scores"', '"role"'):
            self.assertNotIn(forbidden, messages[1]["content"])
        self.assertNotIn("conversationHistory", messages[1]["content"])

    def test_standard_summary_keeps_only_contract_backed_scalar_metrics(self):
        messages = build_messages(
            {"question": "Summarize", "intent": "summary", "metrics": ["revenue", "orders", "customer_count"],
             "user": {"conversationHistory": [{"content": "history"}], "role": "manager"}},
            {"route": "HYBRID", "queryProfile": {"access": {"role": "manager"}}},
            {"metrics": {"revenue": 12.5, "total_orders": 3, "customer_count": 2, "phone": "555-0100"},
             "records": [{"email": "private@example.invalid"}], "filters": {"store_id": 7}},
            {"claimableMetrics": ["revenue", "total_orders", "customer_count"]},
        )
        payload_text = messages[1]["content"]
        self.assertIn('"metrics":{"revenue":12.5,"total_orders":3,"customer_count":2}', payload_text)
        for forbidden in ("history", "manager", "store_id", "private@example.invalid", "555-0100", '"records"'):
            self.assertNotIn(forbidden, payload_text)

    def test_trend_payload_has_only_ordered_series_and_claim_contract(self):
        evidence = {"metrics": {"revenue": [
            {"date": "2025-02-02", "revenue": 12.5},
            {"date": "2025-02-01", "revenue": 10},
            {"date": "2025-02-03", "revenue": 99, "email": "synthetic@example.invalid"}],
            "total_revenue": 121.5}, "records": [{"phone": "synthetic-phone"}]}
        contract = {"claimableMetrics": ["revenue"], "requiredMetrics": ["revenue"],
                    "trendDirections": ["increase", "decrease", "stable"]}
        messages = build_messages({"question": "Tóm tắt xu hướng", "intent": "trend", "metrics": ["revenue"],
                                   "user": {"role": "admin", "conversationHistory": [{"content": "secret history"}]}},
                                  {"route": "HYBRID"}, evidence, contract, [{"content": "top-level history"}])
        text = messages[1]["content"]
        self.assertIn('"claimableMetrics":["revenue"],"requiredMetrics":["revenue"]', text)
        self.assertIn('"revenue":[{"date":"2025-02-01","revenue":10},{"date":"2025-02-02","revenue":12.5},{"date":"2025-02-03","revenue":99}]', text)
        for forbidden in ("synthetic@example.invalid", "synthetic-phone", "secret history", "top-level history", '"total_revenue"'):
            self.assertNotIn(forbidden, text)
        self.assertIn("trend tasks", SYSTEM_INSTRUCTION)

    def test_adapter_sanitizer_accepts_only_evidence_backed_trend_claim(self):
        safe = {"metrics": {"revenue": [{"date": "2025-03-01", "revenue": 8},
                                          {"date": "2025-03-02", "revenue": 9}]}}
        contract = {"claimableMetrics": ["revenue"], "requiredMetrics": ["revenue"],
                    "trendDirections": ["increase", "decrease", "stable"]}
        correct = {"answer": "Doanh thu tăng từ 2025-03-01 đến 2025-03-02.",
                   "claims": [{"type": "trend", "metric": "revenue", "value": "increase"}]}
        self.assertEqual(sanitize(correct, safe, contract)["claims"][0]["value"], "increase")
        for invalid in (
            {"answer": "Doanh thu giảm từ 2025-03-01 đến 2025-03-02.", "claims": [{"type": "trend", "metric": "revenue", "value": "decrease"}]},
            {"answer": "Doanh thu tăng từ 2025-03-01 đến 2025-03-02.", "claims": []},
            {"answer": "Doanh thu tăng từ 2025-03-01 đến 2025-03-02.", "claims": [{"type": "numeric", "metric": "revenue", "value": 9}]},
        ):
            with self.assertRaises(ClaimContractRejection):
                sanitize(invalid, safe, contract)


if __name__ == "__main__":
    unittest.main(verbosity=2)
