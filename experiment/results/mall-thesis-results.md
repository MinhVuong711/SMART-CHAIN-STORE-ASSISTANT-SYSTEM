# Mall Customer experiment

## Dataset
Rows: 200; columns: CustomerID, Gender, Age, Annual Income (k$), Spending Score (1-100); missing cells: 0; duplicate rows: 0; duplicate CustomerID: 0.

## Preprocessing
Features: Annual Income (k$), Spending Score (1-100); CustomerID excluded; StandardScaler; rows dropped: 0.

## K selection
K=2..9 evaluated with random_state=42 and n_init=10. Selected K=5 using highest silhouette, then lowest Davies-Bouldin, then smaller K. Silhouette=0.554657; Davies-Bouldin=0.572236; inertia=65.5684.

## Cluster sizes
C0=81; C1=39; C2=22; C3=35; C4=23

## MallQA
Fixed queries: 13; intents: mall_analysis, mall_comparison, mall_ranking, mall_segmentation, mall_statistics, mall_validation.

## Pipeline benchmark
Ground truth resolved: 13/13; coverage: 100.00%; correct: 13; incorrect: 0; numerical accuracy: 100.00%; route distribution: {'RULE': 13}; PASS=12; REPAIR=0; FAIL=0; NOT_APPLICABLE=1; mean latency=2.3443 ms; p50=2.1022 ms; p95=3.3527 ms.

## Limitation
Mall evidence is served by an isolated deterministic adapter reading Mall artifacts; Retail database/schema is unchanged. Validation exceptions remain explicit and are not converted into PASS. No LLM was called.
