"""Offline regression checks for the structured semanticPlan contract."""
from evaluate_behavior import predicted_intent

assert predicted_intent({"behaviorLabel":"BUSINESS_QUERY","semanticPlan":{"intent":"revenue"}}) == "revenue"
assert predicted_intent({"behaviorLabel":"BUSINESS_QUERY","semanticPlan":{"intent":"customers"}}) == "customers"
assert predicted_intent({"behaviorLabel":"BUSINESS_QUERY"}) is None
print("evaluate behavior schema tests passed")
