#!/usr/bin/env python3
"""Zip only what section 2.6 needs (code, synthetic/public datasets, past result tables). No store data, no secrets."""
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent / "output" / "experiment-26-bundle.zip"
FILES = [
    *sorted((ROOT / "ai-service" / "services").glob("*.js")),
    ROOT / "ai-service" / "training" / "intent-model.json",
    ROOT / "experiment" / "section-2.6" / "offline.js",
    ROOT / "experiment" / "section-2.6" / "run_26.py",
    ROOT / "experiment" / "scripts" / "sisd-classifier-benchmark.py",
    ROOT / "experiment" / "scripts" / "privacy-canary-analysis.js",
    ROOT / "experiment" / "sisd" / "sisd-labeled-dataset.json",
    ROOT / "experiment" / "retailqa" / "retailqa.json",
    ROOT / "experiment" / "privacy" / "canary-customers.json",
    ROOT / "experiment" / "datasets" / "Mall_Customers.csv",
    ROOT / "experiment" / "results" / "final-rerun-four-mode-per-query.csv",
    ROOT / "experiment" / "results" / "final-rerun-four-mode-summary.csv",
]
OUT.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
    for f in FILES:
        z.write(f, f.relative_to(ROOT).as_posix())
print(OUT, len(FILES), "files", OUT.stat().st_size, "bytes")
