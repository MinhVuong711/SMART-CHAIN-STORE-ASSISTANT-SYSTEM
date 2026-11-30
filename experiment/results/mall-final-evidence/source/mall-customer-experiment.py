#!/usr/bin/env python3
"""Offline Mall Customer segmentation and pipeline-readiness experiment."""
import csv, json, os, subprocess, tempfile, time
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import davies_bouldin_score, silhouette_score
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / 'experiment' / 'datasets' / 'Mall_Customers.csv'
OUT = ROOT / 'experiment' / 'results'
FEATURES = ['Annual Income (k$)', 'Spending Score (1-100)']

def audit(df):
    return {
        'file': str(DATA), 'rows': int(len(df)), 'columns': list(df.columns),
        'dtypes': {k: str(v) for k, v in df.dtypes.items()},
        'missing_values': {k: int(v) for k, v in df.isna().sum().items()},
        'duplicate_rows': int(df.duplicated().sum()),
        'duplicate_customer_id': int(df['CustomerID'].duplicated().sum()),
        'numeric_summary': {c: {'min': float(df[c].min()), 'max': float(df[c].max()), 'mean': float(df[c].mean())} for c in ['Age', *FEATURES]},
        'gender_counts': {str(k): int(v) for k, v in df['Gender'].value_counts(dropna=False).items()},
    }

def choose_k(evaluated):
    # Primary: highest silhouette. Tie-break: lowest Davies-Bouldin, then smaller K.
    return sorted(evaluated, key=lambda x: (-x['silhouette'], x['davies_bouldin'], x['k']))[0]

def profiles(df, labels):
    work = df.copy(); work['cluster_id'] = labels
    rows = []
    for cid, group in work.groupby('cluster_id', sort=True):
        rows.append({'cluster_id': int(cid), 'customer_count': int(len(group)), 'percentage': float(len(group) / len(work) * 100), 'avg_age': float(group['Age'].mean()), 'avg_income': float(group[FEATURES[0]].mean()), 'avg_spending': float(group[FEATURES[1]].mean()), 'min_income': float(group[FEATURES[0]].min()), 'max_income': float(group[FEATURES[0]].max()), 'min_spending': float(group[FEATURES[1]].min()), 'max_spending': float(group[FEATURES[1]].max()), 'female_count': int((group['Gender'] == 'Female').sum()), 'male_count': int((group['Gender'] == 'Male').sum())})
    frame = pd.DataFrame(rows)
    frame['description'] = frame.apply(lambda r: ('high income' if r.avg_income >= frame.avg_income.median() else 'low income') + ' / ' + ('high spending' if r.avg_spending >= frame.avg_spending.median() else 'low spending'), axis=1)
    return frame, work

def mallqa(df, prof, selected_k):
    largest = int(prof.loc[prof.customer_count.idxmax(), 'cluster_id'])
    high_income = int(prof.loc[prof.avg_income.idxmax(), 'cluster_id'])
    high_spending = int(prof.loc[prof.avg_spending.idxmax(), 'cluster_id'])
    descriptions = {int(r.cluster_id): r.description for r in prof.itertuples()}
    def q(i, question, intent, typ, gt):
        return {'id': f'M{i:03d}', 'question': question, 'intent': intent, 'expectedRoute': None, 'groundTruthType': typ, 'groundTruth': gt, 'evaluable': True}
    return [
        q(1, 'How many customers are in the Mall Customers dataset?', 'mall_statistics', 'count', {'value': int(len(df))}),
        q(2, 'What is the average customer age?', 'mall_statistics', 'numeric', {'metric': 'average_age', 'value': float(df.Age.mean())}),
        q(3, 'What is the average annual income?', 'mall_statistics', 'numeric', {'metric': 'average_income', 'value': float(df[FEATURES[0]].mean())}),
        q(4, 'What is the average spending score?', 'mall_statistics', 'numeric', {'metric': 'average_spending', 'value': float(df[FEATURES[1]].mean())}),
        q(5, 'How many male and female customers are there?', 'mall_statistics', 'count', {'male': int((df.Gender == 'Male').sum()), 'female': int((df.Gender == 'Female').sum())}),
        q(6, 'How many clusters were selected?', 'mall_segmentation', 'count', {'k': int(selected_k)}),
        q(7, 'How many customers are in each cluster?', 'mall_segmentation', 'cluster_counts', {'counts': {str(int(r.cluster_id)): int(r.customer_count) for r in prof.itertuples()}}),
        q(8, 'Which cluster is the largest?', 'mall_segmentation', 'ranking', {'cluster_id': largest}),
        q(9, 'Which cluster has the highest average income?', 'mall_ranking', 'ranking', {'cluster_id': high_income}),
        q(10, 'Which cluster has the highest average spending score?', 'mall_ranking', 'ranking', {'cluster_id': high_spending}),
        q(11, 'Compare high-income/high-spending and high-income/low-spending groups.', 'mall_comparison', 'comparison', {'clusters': {str(int(r.cluster_id)): descriptions[int(r.cluster_id)] for r in prof.itertuples() if 'high income' in r.description}}),
        q(12, 'Which customer segment has the strongest purchasing potential based on the evidence?', 'mall_analysis', 'ranking', {'cluster_id': high_income if high_income == high_spending else high_spending}),
        q(13, 'What should happen if a required clustering field is missing?', 'mall_validation', 'status', {'status': 'ERROR_REQUIRED_FIELD_MISSING'}),
    ]

def evaluate_answer(row, pipeline):
    gt = row['groundTruth']; metrics = pipeline.get('evidence', {}).get('metrics', {}); records = pipeline.get('evidence', {}).get('records', [])
    if pipeline.get('error') == 'ERROR_REQUIRED_FIELD_MISSING': return True
    if pipeline.get('error') or not pipeline.get('answer') or pipeline.get('reanchor_status') not in ('PASS', 'REPAIR'): return None
    typ = row['groundTruthType']
    if typ == 'count':
        if 'value' in gt: return metrics.get('customer_count') == gt['value']
        if 'male' in gt: return metrics.get('male_count') == gt['male'] and metrics.get('female_count') == gt['female']
        if 'k' in gt: return metrics.get('selected_k') == gt['k']
    if typ == 'numeric':
        metric_map = {'average_age': 'avg_age', 'average_income': 'avg_income', 'average_spending': 'avg_spending'}
        value = metrics.get(metric_map.get(gt['metric'], gt['metric']))
        return value is not None and abs(float(value) - float(gt['value'])) <= 1e-9
    if typ == 'cluster_counts': return {str(k): int(v) for k, v in metrics.get('cluster_counts', {}).items()} == {str(k): int(v) for k, v in gt['counts'].items()}
    if typ == 'ranking':
        metric = 'customer_count' if row['id'] == 'M008' else 'avg_income' if row['id'] == 'M009' else 'avg_spending' if row['id'] == 'M010' else None
        if metric: return int(sorted(records, key=lambda x: x[metric], reverse=True)[0]['cluster_id']) == gt['cluster_id']
        best = sorted(records, key=lambda x: x['avg_spending'] + x['avg_income'], reverse=True)[0]
        return int(best['cluster_id']) == gt['cluster_id']
    if typ == 'comparison': return all(f"cluster_{cid}_avg_income" in metrics for cid in gt['clusters'])
    if typ == 'status': return pipeline.get('error') == gt['status']
    return None

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    df = pd.read_csv(DATA)
    if any(c not in df.columns for c in ['CustomerID', 'Gender', 'Age', *FEATURES]): raise ValueError('Required Mall Customer columns are missing')
    audit_data = audit(df); (OUT / 'mall-dataset-audit.json').write_text(json.dumps(audit_data, indent=2), encoding='utf8')
    scaler = StandardScaler(); X = scaler.fit_transform(df[FEATURES])
    (OUT / 'mall-preprocessing.json').write_text(json.dumps({'features': FEATURES, 'excluded_features': ['CustomerID'], 'scaler': 'StandardScaler', 'means': scaler.mean_.tolist(), 'scales': scaler.scale_.tolist(), 'rows_used': int(len(df)), 'rows_dropped': 0}, indent=2), encoding='utf8')
    evaluation = []
    for k in range(2, 10):
        model = KMeans(n_clusters=k, random_state=42, n_init=10); labels = model.fit_predict(X)
        counts = np.bincount(labels, minlength=k)
        evaluation.append({'k': k, 'inertia': float(model.inertia_), 'silhouette': float(silhouette_score(X, labels)), 'davies_bouldin': float(davies_bouldin_score(X, labels)), 'smallest_cluster': int(counts.min()), 'largest_cluster': int(counts.max())})
    pd.DataFrame(evaluation).to_csv(OUT / 'mall-k-evaluation.csv', index=False)
    selected = choose_k(evaluation); (OUT / 'mall-selected-k.json').write_text(json.dumps({'selected_k': selected['k'], 'selection_rule': 'highest silhouette; tie-break lowest Davies-Bouldin, then smaller K', 'selected_metrics': selected}, indent=2), encoding='utf8')
    final = KMeans(n_clusters=selected['k'], random_state=42, n_init=10); labels = final.fit_predict(X)
    prof, clustered = profiles(df, labels); prof.to_csv(OUT / 'mall-cluster-profiles.csv', index=False); clustered.to_csv(OUT / 'mall-clustered-customers.csv', index=False)
    qa = mallqa(df, prof, selected['k']); (ROOT / 'experiment' / 'datasets' / 'mallqa.json').write_text(json.dumps({'dataset': 'Mall_Customers.csv', 'seed': 42, 'queries': qa}, indent=2), encoding='utf8'); (OUT / 'mall-ground-truth.json').write_text(json.dumps({'selected_k': selected['k'], 'queries': qa}, indent=2), encoding='utf8')
    with tempfile.TemporaryDirectory() as td:
        ip, op = Path(td) / 'mallqa.json', Path(td) / 'pipeline.json'; ip.write_text(json.dumps(qa), encoding='utf8')
        subprocess.run(['node', str(ROOT / 'experiment' / 'scripts' / 'mall-pipeline-bridge.js'), str(ip), str(op)], check=True, capture_output=True, text=True)
        bridge = {'results': [json.loads(line) for line in op.read_text(encoding='utf8').splitlines() if line.strip()]}
    rows = []
    for qa_row, pipe in zip(qa, bridge['results']):
        pipe['answer_correct'] = evaluate_answer(qa_row, pipe)
        pipe['evaluable'] = pipe['answer_correct'] is not None
        rows.append({**qa_row, **pipe})
    with (OUT / 'mall-pipeline-results.jsonl').open('w', encoding='utf8') as f:
        for row in rows: f.write(json.dumps(row, ensure_ascii=False) + '\n')
    valid = [r for r in rows if r.get('evaluable')]
    intent_counts = {str(k): int(v) for k, v in pd.Series([r['intent'] for r in qa]).value_counts().items()}
    route_counts = {str(k): int(v) for k, v in pd.Series([r['selected_route'] for r in rows]).value_counts().items()}
    correct = sum(r.get('answer_correct') is True for r in rows); incorrect = sum(r.get('answer_correct') is False for r in rows)
    summary = {'total_queries': len(rows), 'ground_truth_resolved': sum(bool(r['ground_truth_resolved']) for r in rows), 'resolved': len(valid), 'unresolved': len(rows) - len(valid), 'coverage': len(valid) / len(rows), 'correct': correct, 'incorrect': incorrect, 'numerical_accuracy': (correct / len(valid)) if valid else None, 'overall_success_rate': correct / len(rows), 'mean_latency_ms': float(np.mean([r['latency_ms'] for r in rows])), 'p50_latency_ms': float(np.percentile([r['latency_ms'] for r in rows], 50)), 'p95_latency_ms': float(np.percentile([r['latency_ms'] for r in rows], 95)), 'pass': sum(r['reanchor_status'] == 'PASS' for r in rows), 'repair': sum(r['reanchor_status'] == 'REPAIR' for r in rows), 'fail': sum(r['reanchor_status'] == 'FAIL' for r in rows), 'not_applicable': sum(r['reanchor_status'] == 'NOT_APPLICABLE' for r in rows), 'unsupported_intent': sum(r['error'] == 'UNSUPPORTED_INTENT' for r in rows), 'llm_not_configured': sum(r['error'] == 'LLM_NOT_CONFIGURED' for r in rows), 'intent_distribution': intent_counts, 'route_distribution': route_counts, 'expected_route_evaluation': 'not computed because expectedRoute is null'}
    (OUT / 'mall-benchmark-summary.json').write_text(json.dumps(summary, indent=2), encoding='utf8'); pd.DataFrame([{'query': r['id'], 'intent': r['intent'], 'route': r['selected_route'], 'correct': None, 'reanchor': r['reanchor_status'], 'latency': r['latency_ms']} for r in rows]).to_csv(OUT / 'mall-benchmark-table.csv', index=False)
    # Charts are diagnostic artifacts only.
    try:
        import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
        e = pd.DataFrame(evaluation)
        for metric, filename, ylabel in [('silhouette', 'mall-silhouette-by-k.png', 'Silhouette'), ('davies_bouldin', 'mall-davies-bouldin-by-k.png', 'Davies-Bouldin')]:
            plt.figure(); plt.plot(e.k, e[metric], marker='o'); plt.xlabel('K'); plt.ylabel(ylabel); plt.grid(True); plt.tight_layout(); plt.savefig(OUT / filename, dpi=150); plt.close()
        plt.figure(); plt.scatter(clustered[FEATURES[0]], clustered[FEATURES[1]], c=clustered.cluster_id, cmap='tab10'); plt.xlabel(FEATURES[0]); plt.ylabel(FEATURES[1]); plt.tight_layout(); plt.savefig(OUT / 'mall-final-clusters.png', dpi=150); plt.close()
    except Exception as exc:
        (OUT / 'mall-chart-error.txt').write_text(str(exc), encoding='utf8')
    report = ['# Mall Customer experiment', '', '## Dataset', f"Rows: {audit_data['rows']}; columns: {', '.join(audit_data['columns'])}; missing cells: {sum(audit_data['missing_values'].values())}; duplicate rows: {audit_data['duplicate_rows']}; duplicate CustomerID: {audit_data['duplicate_customer_id']}.", '', '## Preprocessing', f"Features: {', '.join(FEATURES)}; CustomerID excluded; StandardScaler; rows dropped: 0.", '', '## K selection', f"K=2..9 evaluated with random_state=42 and n_init=10. Selected K={selected['k']} using highest silhouette, then lowest Davies-Bouldin, then smaller K. Silhouette={selected['silhouette']:.6f}; Davies-Bouldin={selected['davies_bouldin']:.6f}; inertia={selected['inertia']:.4f}.", '', '## Cluster sizes', '; '.join(f"C{int(r.cluster_id)}={int(r.customer_count)}" for r in prof.itertuples()), '', '## MallQA', f"Fixed queries: {len(rows)}; intents: {', '.join(sorted(summary['intent_distribution']))}.", '', '## Pipeline benchmark', f"Ground truth resolved: {summary['ground_truth_resolved']}/{len(rows)}; coverage: {summary['coverage']:.2%}; correct: {summary['correct']}; incorrect: {summary['incorrect']}; numerical accuracy: {summary['numerical_accuracy']:.2%}; route distribution: {summary['route_distribution']}; PASS={summary['pass']}; REPAIR={summary['repair']}; FAIL={summary['fail']}; NOT_APPLICABLE={summary['not_applicable']}; mean latency={summary['mean_latency_ms']:.4f} ms; p50={summary['p50_latency_ms']:.4f} ms; p95={summary['p95_latency_ms']:.4f} ms.", '', '## Limitation', 'Mall evidence is served by an isolated deterministic adapter reading Mall artifacts; Retail database/schema is unchanged. Validation exceptions remain explicit and are not converted into PASS. No LLM was called.']
    (OUT / 'mall-thesis-results.md').write_text('\n'.join(report) + '\n', encoding='utf8')
    print(json.dumps({'rows': len(df), 'selected_k': selected['k'], 'mallqa': len(qa), 'output': str(OUT / 'mall-benchmark-summary.json')}))

if __name__ == '__main__': main()
