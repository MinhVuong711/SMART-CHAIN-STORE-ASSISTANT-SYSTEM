# Unified-v3 local adapter dataset

Synthetic runtime-shaped dataset for Qwen/Qwen2.5-3B-Instruct. It contains no production records or PII and is intentionally separate from unified-v2.

```powershell
python training/scripts/validate_dataset.py --dataset-dir training/datasets/unified-v3
$env:TRAIN_FILE="training/datasets/unified-v3/train.jsonl"
$env:VALIDATION_FILE="training/datasets/unified-v3/validation.jsonl"
$env:OUTPUT_DIR="training/output/qwen25-retail-unified-v3"
$env:NUM_EPOCHS="2"
$env:LEARNING_RATE="5e-5"
python training/scripts/train_qlora.py --init-adapter training/artifacts/qwen25-retail-adapter
```

The command is for Kaggle/GPU execution only and was not run in this task.
