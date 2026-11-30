# Complexity claim status

## Status

The complexity statements in the project are **theoretical complexity annotations**, not measured benchmark outcomes. They must not be included as empirical performance results.

## Supported implementation-level statements

- Re-anchoring performs metric/evidence lookup and ranking work over the supplied evidence. Without a general evidence index, a safe description is naive `O(C·E)` lookup plus the sorting cost for ranking evidence, where `C` is the number of claims and `E` is the relevant evidence size.
- Evidence minimization and masking are measured in the benchmark through bytes/record counts (for example Q022 and Q025); those reductions are observed data-minimization measurements, not asymptotic complexity measurements.
- Other `O(n·k)`/`O(N·F)` statements found in draft material are theoretical descriptions and have no corresponding scaling benchmark in the current result set.

No fabricated timing or scaling curve is attached to these formulas. Any thesis paragraph presenting them as measured results must be labelled as theoretical or removed from the quantitative results section.
