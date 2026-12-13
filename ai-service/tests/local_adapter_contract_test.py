import ast
import json
import re
import unittest
from decimal import Decimal, InvalidOperation
from pathlib import Path


SERVER = Path(__file__).resolve().parents[1] / "training" / "local_adapter_server.py"


def load_contract_functions():
    tree = ast.parse(SERVER.read_text(encoding="utf-8-sig"))
    wanted = {"ClaimContractRejection", "contract_value_matches", "sanitize"}
    nodes = [node for node in tree.body if getattr(node, "name", None) in wanted]
    namespace = {"re": re, "Decimal": Decimal, "InvalidOperation": InvalidOperation}
    exec(compile(ast.fix_missing_locations(ast.Module(body=nodes, type_ignores=[])), str(SERVER), "exec"), namespace)
    return namespace


class AdapterContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        functions = load_contract_functions()
        cls.sanitize = staticmethod(functions["sanitize"])
        cls.rejection = functions["ClaimContractRejection"]

    def setUp(self):
        self.safe = {"metrics": {"total_revenue_2011_10": 100.0, "total_revenue_2011_11": 120.0}}
        self.contract = {"claimableMetrics": ["total_revenue_2011_10", "total_revenue_2011_11"]}

    def test_exact_period_claims_accept_numeric_equivalence(self):
        draft = {"answer": "Comparison", "claims": [
            {"type": "numeric", "metric": "total_revenue_2011_10", "value": 100},
            {"type": "numeric", "metric": "total_revenue_2011_11", "value": 120.0},
        ]}
        result = self.sanitize(draft, self.safe, self.contract)
        self.assertEqual([c["metric"] for c in result["claims"]], self.contract["claimableMetrics"])

    def test_unallowed_metric_is_rejected(self):
        draft = {"answer": "Comparison", "claims": [{"type": "numeric", "metric": "total_revenue", "value": 220}]}
        with self.assertRaises(self.rejection) as raised:
            self.sanitize(draft, self.safe, self.contract)
        self.assertEqual(raised.exception.category, "metric_not_allowed")

    def test_empty_contract_or_contract_metric_without_evidence_is_rejected(self):
        claim = {"type": "numeric", "metric": "total_revenue_2011_10", "value": 100}
        with self.assertRaises(self.rejection) as empty_contract:
            self.sanitize({"answer": "Comparison", "claims": [claim]}, self.safe, {"claimableMetrics": []})
        self.assertEqual(empty_contract.exception.category, "metric_not_allowed")
        with self.assertRaises(self.rejection) as evidence_missing:
            self.sanitize({"answer": "Comparison", "claims": [claim]}, {"metrics": {}}, self.contract)
        self.assertEqual(evidence_missing.exception.category, "metric_not_allowed")

    def test_invalid_claim_schema_is_classified_without_claim_content(self):
        with self.assertRaises(self.rejection) as raised:
            self.sanitize({"answer": "Comparison", "claims": ["not a claim"]}, self.safe, self.contract)
        self.assertEqual(raised.exception.category, "invalid_schema")

    def test_wrong_value_and_wrong_period_value_are_rejected(self):
        for metric, value in [("total_revenue_2011_10", 101), ("total_revenue_2011_10", 120)]:
            with self.subTest(metric=metric, value=value):
                draft = {"answer": "Comparison", "claims": [{"type": "numeric", "metric": metric, "value": value}]}
                with self.assertRaises(self.rejection) as raised:
                    self.sanitize(draft, self.safe, self.contract)
                self.assertEqual(raised.exception.category, "value_mismatch")

    def test_explicit_period_mismatch_is_rejected(self):
        draft = {"answer": "Comparison", "claims": [
            {"type": "numeric", "metric": "total_revenue_2011_10", "value": 100, "period": "2011-11"},
            {"type": "numeric", "metric": "total_revenue_2011_11", "value": 120, "period": "2011-11"},
        ]}
        with self.assertRaises(self.rejection) as raised:
            self.sanitize(draft, self.safe, self.contract)
        self.assertEqual(raised.exception.category, "period_mismatch")

    def test_missing_claim_is_left_for_module6_coverage_guard(self):
        result = self.sanitize({"answer": "Comparison", "claims": []}, self.safe, self.contract)
        self.assertEqual(result["claims"], [])

    def test_missing_or_blank_answer_is_classified_as_empty_draft(self):
        claims = [
            {"type": "numeric", "metric": "total_revenue_2011_10", "value": 100},
            {"type": "numeric", "metric": "total_revenue_2011_11", "value": 120},
        ]
        for draft in (
            {"claims": claims},
            {"answer": "  ", "claims": claims},
            {"draftResponse": {"claims": claims}},
        ):
            with self.subTest(has_answer=bool(draft.get("answer"))):
                with self.assertRaises(RuntimeError) as raised:
                    self.sanitize(draft, self.safe, self.contract)
                self.assertEqual(str(raised.exception), "UNSUPPORTED_OR_EMPTY_DRAFT_RESPONSE")

    def test_commentary_observation_claim_requires_exact_direction_and_windows(self):
        safe = {"metrics": {"revenue_direction": "increase"}}
        window = {"period": "2025-02-01/2025-02-28", "comparisonPeriod": "2025-01-01/2025-01-31"}
        contract = {"taskType": "commentary", "claimableMetrics": ["revenue_direction"],
                    "requiredMetrics": ["revenue_direction"], "observationDirections": ["increase", "decrease", "stable"],
                    "observationWindows": {"revenue_direction": window}}
        valid = {"answer": "Nhận xét: doanh thu tăng.", "claims": [
            {"type": "observation", "metric": "revenue_direction", "value": "increase", **window}]}
        result = self.sanitize(valid, safe, contract)
        self.assertEqual(result["claims"][0]["value"], "increase")
        self.assertEqual(result["claims"][0]["period"], window["period"])

        invalid_claims = [
            ({**valid, "claims": [{**valid["claims"][0], "value": "decrease"}]}, "value_mismatch"),
            ({**valid, "claims": [{**valid["claims"][0], "period": "2025-03-01/2025-03-31"}]}, "period_mismatch"),
            ({**valid, "claims": [{**valid["claims"][0], "comparisonPeriod": "2024-12-01/2024-12-31"}]}, "period_mismatch"),
            ({**valid, "claims": [{**valid["claims"][0], "metric": "total_revenue"}]}, "metric_not_allowed"),
            ({**valid, "claims": []}, "missing_claim"),
        ]
        for draft, category in invalid_claims:
            with self.subTest(category=category):
                with self.assertRaises(self.rejection) as raised:
                    self.sanitize(draft, safe, contract)
                self.assertEqual(raised.exception.category, category)

        with self.assertRaises(self.rejection) as disabled:
            self.sanitize(valid, safe, {**contract, "taskType": "trend"})
        self.assertEqual(disabled.exception.category, "invalid_schema")

    def test_commentary_empty_answer_is_still_rejected(self):
        window = {"period": "2025-02-01/2025-02-28", "comparisonPeriod": "2025-01-01/2025-01-31"}
        draft = {"answer": " ", "claims": [{"type": "observation", "metric": "revenue_direction",
                 "value": "increase", **window}]}
        contract = {"taskType": "commentary", "claimableMetrics": ["revenue_direction"], "requiredMetrics": ["revenue_direction"],
                    "observationDirections": ["increase", "decrease", "stable"], "observationWindows": {"revenue_direction": window}}
        with self.assertRaises(RuntimeError) as raised:
            self.sanitize(draft, {"metrics": {"revenue_direction": "increase"}}, contract)
        self.assertEqual(str(raised.exception), "UNSUPPORTED_OR_EMPTY_DRAFT_RESPONSE")


if __name__ == "__main__":
    unittest.main(verbosity=2)
