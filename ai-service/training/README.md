# Offline semantic adapter training

This directory contains synthetic, anonymized JSONL only. It must not be populated from production databases, `.env`, tokens, customer exports, or benchmark result files.

## Kaggle

1. Upload only `ai-service/training/` and enable a GPU.
2. Install: `pip install -r requirements.txt`.
3. Generate: `python scripts/generate_dataset.py`.
4. Validate: `python scripts/validate_dataset.py`.
5. Check configuration without downloading a model: `python scripts/train_qlora.py --dry-run`.
6. Set `MODEL_NAME`, `TRAIN_FILE`, `VALIDATION_FILE`, `OUTPUT_DIR`, `NUM_EPOCHS`, `LEARNING_RATE`, `MAX_SEQ_LENGTH`, and `SEED` as needed. With a Tesla T4 and model access, run `python scripts/train_qlora.py` (without flags) for real 4-bit QLoRA training. Use `--resume-from-checkpoint <path>` to resume a Trainer checkpoint. The script writes the adapter, tokenizer, metrics, config, and README to `OUTPUT_DIR`.
7. Evaluate a trained adapter with `OUTPUT_DIR=<adapter-dir> python scripts/evaluate_behavior.py`; evaluation loads the base model and adapter and performs real greedy inference on `test.jsonl`. It writes `evaluation-report.json`, `confusion-matrix.csv`, and `prediction-samples.jsonl`.

## Unified v2 adapter

`python scripts/generate_unified_dataset.py --output-dir datasets/unified-v2` creates a separate synthetic dataset that preserves the existing semantic-planning samples and adds grounded-generation fixtures containing QueryProfile, RoutePlan, SafeEvidence, and ClaimContract. The original `datasets/train.jsonl`, `validation.jsonl`, and `test.jsonl` are unchanged.

Validate it with `python scripts/validate_dataset.py --dataset-dir datasets/unified-v2`, then prepare a real Kaggle run from planner-v1 without merging LoRA weights:

```bash
MODEL_NAME=Qwen/Qwen2.5-3B-Instruct \
TRAIN_FILE=$PWD/datasets/unified-v2/train.jsonl \
VALIDATION_FILE=$PWD/datasets/unified-v2/validation.jsonl \
OUTPUT_DIR=$PWD/output/qwen25-retail-unified-v2 \
NUM_EPOCHS=2 LEARNING_RATE=5e-5 \
python scripts/train_qlora.py --init-adapter /kaggle/input/qwen25-retail-adapter
```

Use `--dry-run` first and `--resume-from-checkpoint <path>` for a real checkpoint resume. The default trainer evaluates and saves at each epoch. The unified output includes `draftResponse`; deterministic Authorization, Evidence, Masking, ClaimContract and Semantic Re-anchoring remain mandatory guards. No adapter artifact or base model belongs in Git or the Kaggle bundle.

For local inference, set `BASE_MODEL_PATH` to a local Qwen base directory and `ADAPTER_PATH` to the unified adapter. `LOCAL_QWEN_ADAPTER` is only enabled for HYBRID/LLM_ASSISTED; RULE remains deterministic.

The adapter is optional and feature-flagged. It may suggest a behavior label and semantic slots only. JWT authorization, store scope, Pareto routing, evidence retrieval, masking, deterministic answers, and semantic re-anchoring remain runtime code. Production facts are never learned from model weights.
