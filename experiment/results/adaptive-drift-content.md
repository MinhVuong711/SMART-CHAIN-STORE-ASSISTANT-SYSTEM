# H8 — Controlled adaptive routing drift workload

## Mục tiêu

H8 kiểm tra Router V2 trong một workload tuần tự có drift operational state, khác với sensitivity grid độc lập. Cùng sequence, cùng fault schedule và cùng profile được dùng cho Static Hybrid và Adaptive Router V2; chỉ Adaptive Router V2 cập nhật RoutingState và dùng state đó cho quyết định kế tiếp.

Đây là controlled workload drift experiment, không phải production load test và không gọi LLM/provider.

## Thiết lập reproducible

| Item | Configuration |
|---|---|
| Seed | 42 |
| Sequence | 180 sampled RetailQA query IDs with replacement |
| Phases | 60 NORMAL / 60 DEGRADED / 60 RECOVERY |
| Query source | `experiment/retailqa/retailqa.json` (content unchanged) |
| Fault route | `LLM_ASSISTED` operational observation |
| NORMAL | 100 ms, providerFailure=false, groundingSuccess=true |
| DEGRADED | 2,500 ms, providerFailure=true, groundingSuccess=false |
| RECOVERY | 100 ms, providerFailure=false, groundingSuccess=true |
| Token fields | Omitted; current V2 scores do not use token estimates |

Each phase contains all 36 query IDs at least once, plus a seeded prefix to reach 60. Query frequency is therefore deterministic, not a claim about production traffic.

### Profile eligibility and workload distribution

All 36 canonical profiles had the same eligible route set in the frozen profile construction:

```text
RULE | HYBRID | LLM_ASSISTED: 36 profiles
```

Intent frequency over 180 steps:

| Intent | Count |
|---|---:|
| customers | 38 |
| top_products | 28 |
| trend | 22 |
| orders | 22 |
| comparison | 20 |
| summary | 18 |
| cause_analysis | 16 |
| revenue | 12 |
| planning | 4 |

Q001, Q005 and Q019 all occur in the sequence and are tracked separately.

## Frozen Router V2 and state timing

The experiment imports the existing V2 implementation; it does not duplicate or tune Router logic.

```text
wQ=0.30, wL=0.15, wC=0.15, wP=0.15, wG=0.25
L += min(0.2, avgLatencyMs / 10000)
Q -= providerFailureRate * 0.2
G -= (1 - groundingSuccessRate) * 0.2
```

The lifecycle is:

```text
decision_t uses S_t
observation_t updates S_(t+1)
next query sees S_(t+1)
```

This avoids look-ahead bias. The state uses the existing arithmetic mean; it is not changed to EMA.

## Results

### Phase route distributions

| Mode | Phase | RULE | HYBRID | LLM_ASSISTED |
|---|---|---:|---:|---:|
| STATIC_HYBRID | NORMAL | 13 | 31 | 16 |
| ADAPTIVE_ROUTER_V2 | NORMAL | 0 | 0 | 60 |
| STATIC_HYBRID | DEGRADED | 13 | 29 | 18 |
| ADAPTIVE_ROUTER_V2 | DEGRADED | 2 | 0 | 58 |
| STATIC_HYBRID | RECOVERY | 14 | 28 | 18 |
| ADAPTIVE_ROUTER_V2 | RECOVERY | 4 | 1 | 55 |

Static policy for a given profile is unchanged by operational state. Query-to-query static counts vary only because the workload contains different profiles.

### State-driven versus policy divergence

- Adaptive state-driven divergence rows: **7/180**.
- Profiles with a state-driven route change: `Q009`, `Q012`, `Q013`, `Q015`, `Q028`, `Q030`, `Q035`.
- First observed state-driven switch: sequence **115**, phase B step **55**, `Q012`, `LLM_ASSISTED → RULE`.
- Adaptive-vs-static divergence rows: **122/180 (67.78%)**.

The large adaptive-vs-static number includes baseline policy differences: at empty state, V2 selected `LLM_ASSISTED` for all 36 profiles while the frozen Static Hybrid map contains RULE/HYBRID/LLM routes. Therefore policy divergence is not equivalent to state effect.

### Detection and recovery

Detection delay is counted in degraded observations before the first state-driven switch for a profile. Recovery delay is counted in recovery observations before that profile returns to its empty-state baseline after a switch.

| Profile | Empty-state baseline | First switch | Detection delay | Recovery delay |
|---|---|---|---:|---:|
| Q001 | LLM_ASSISTED | none in workload | — | — |
| Q005 | LLM_ASSISTED | none in workload | — | — |
| Q019 | LLM_ASSISTED | none in workload | — | — |
| Q009 | LLM_ASSISTED | B step 56 → RULE | 55 | 19 |
| Q012 | LLM_ASSISTED | B step 55 → RULE | 54 | 18 |
| Q028 | LLM_ASSISTED | C step 9 → RULE | — | 54 |
| Q030 | LLM_ASSISTED | C step 1 → RULE | — | 44 |
| Q035 | LLM_ASSISTED | C step 4 → HYBRID | — | not observed |
| Q013 | LLM_ASSISTED | C step 6 → RULE | — | not observed |
| Q015 | LLM_ASSISTED | C step 12 → RULE | — | not observed |

For Q001/Q005/Q019, “none” is a valid result: their sampled profile occurrences did not cross a state-driven decision boundary under this sequential schedule. The earlier 108-cell sensitivity grid measured independent boundary conditions; it does not imply that every sequential workload must produce the same switch.

### RoutingState history

At the end of 180 steps, only the injected LLM route had observations:

| Route | Observations | Avg latency | Provider failure | Grounding success |
|---|---:|---:|---:|---:|
| RULE | 0 | — | 0 | — |
| HYBRID | 0 | — | 0 | — |
| LLM_ASSISTED | 180 | 900 ms | 0.3333 | 0.6667 |

The state evolves from 100 ms/0% failure in phase A, through degradation, and toward recovery. Arithmetic-mean inertia is intentional: old observations remain in `S_t`, so a route need not switch immediately or recover at the first good observation.

## Comparison with the sensitivity experiment

| Experiment | Question answered |
|---|---|
| V2 sensitivity grid | At which independent latency/failure combinations does the decision boundary move? |
| H8 drift workload | How many sequential observations are needed to reach a boundary and recover under a fixed normal → degraded → recovery schedule? |

The prior sensitivity experiment has 108 independent decisions. H8 has 180 sequential decisions; their counts and interpretations must not be merged.

## Artifacts

- Script: `experiment/scripts/adaptive-router-v2-drift.js`
- Test: `experiment/adaptive-router-v2-drift.test.js`
- JSON: `experiment/results/adaptive-router-v2-drift.json`
- CSV: `experiment/results/adaptive-router-v2-drift.csv`
- Phase profile CSV: `experiment/results/adaptive-router-v2-drift-profile.csv`

Only the script/test/draft are source artifacts. Generated JSON/CSV are local experiment outputs and are not committed.

## Limitations

- Synthetic telemetry is not production traffic and does not prove real failures were avoided.
- No provider, LLM, backend resolver or factual answer was executed.
- Route changes depend on seeded profile frequency and arithmetic-mean history.
- Q001/Q005/Q019 did not switch in this workload; this must be reported as `NO_STATE_DRIVEN_SWITCH`, not corrected by tuning weights.
- No latency benchmark conclusion should use injected latency as end-to-end wall-clock latency.
