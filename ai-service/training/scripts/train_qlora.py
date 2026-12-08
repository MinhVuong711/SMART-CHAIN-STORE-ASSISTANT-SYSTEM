#!/usr/bin/env python3
"""Real QLoRA SFT trainer for the synthetic semantic-adapter dataset.

The default command trains.  ``--dry-run`` only validates local configuration and
never downloads model weights.  This script intentionally does not read any
production data or credentials.
"""
import argparse, json, os, platform, sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from prompt_contract import build_messages

def config(dry_run=False):
    return {
        "model": os.getenv("MODEL_NAME", "Qwen/Qwen2.5-3B-Instruct"),
        "train_file": os.getenv("TRAIN_FILE", str(ROOT / "datasets" / "unified-v3" / "train.jsonl")),
        "validation_file": os.getenv("VALIDATION_FILE", str(ROOT / "datasets" / "unified-v3" / "validation.jsonl")),
        "output_dir": os.getenv("OUTPUT_DIR", str(ROOT / "output")),
        "epochs": float(os.getenv("NUM_EPOCHS", "2")),
        "learning_rate": float(os.getenv("LEARNING_RATE", "2e-4")),
        "max_seq_length": int(os.getenv("MAX_SEQ_LENGTH", "2048")),
        "seed": int(os.getenv("SEED", "42")),
        "dry_run": dry_run,
    }

def count_jsonl(file):
    return sum(1 for line in Path(file).open(encoding="utf-8") if line.strip())

def dry_run_check(cfg, emit=True):
    for key in ("train_file", "validation_file"):
        file = Path(cfg[key])
        if not file.is_file(): raise SystemExit(f"Missing dataset file: {file}")
    if cfg["epochs"] <= 0 or cfg["max_seq_length"] <= 0: raise SystemExit("epochs and max sequence length must be positive")
    packages = {}
    for name in ("torch", "transformers", "datasets", "peft", "trl", "accelerate"):
        try:
            module = __import__(name); packages[name] = getattr(module, "__version__", "installed")
        except ImportError: packages[name] = "missing"
    try:
        import torch
        device = "cuda" if torch.cuda.is_available() else "cpu"
        cuda = torch.cuda.get_device_name(0) if torch.cuda.is_available() else None
    except ImportError: device, cuda = "unavailable", None
    report = {"status":"DRY_RUN", "config":cfg, "device":device, "gpu":cuda,
              "train_count":count_jsonl(cfg["train_file"]), "validation_count":count_jsonl(cfg["validation_file"]), "packages":packages}
    if emit: print(json.dumps(report, indent=2))
    return report

def main():
    ap = argparse.ArgumentParser(description="Train a Qwen QLoRA semantic adapter (default: real training)")
    ap.add_argument("--dry-run", action="store_true", help="validate files/config without loading weights or training")
    ap.add_argument("--resume-from-checkpoint", help="checkpoint directory produced by Trainer")
    ap.add_argument("--init-adapter", help="existing PEFT adapter to continue training from")
    ap.add_argument("--output-dir", help="override OUTPUT_DIR")
    args = ap.parse_args(); cfg = config(args.dry_run)
    if args.output_dir: cfg["output_dir"] = args.output_dir
    if args.dry_run:
        dry_run_check(cfg)
        return 0
    dry_run_check(cfg, emit=False)
    try:
        import torch
        from datasets import load_dataset
        from transformers import (AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig,
                                  DataCollatorForSeq2Seq, Trainer, TrainingArguments, set_seed)
        from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training
    except ImportError as exc: raise SystemExit(f"Install training/requirements.txt first: {exc}")
    if not torch.cuda.is_available(): raise SystemExit("A CUDA GPU is required for real QLoRA training; use --dry-run on CPU.")
    set_seed(cfg["seed"])
    out = Path(cfg["output_dir"]); out.mkdir(parents=True, exist_ok=True)
    dtype = torch.float16
    quant = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_use_double_quant=True, bnb_4bit_compute_dtype=dtype)
    tokenizer = AutoTokenizer.from_pretrained(cfg["model"], use_fast=True)
    tokenizer.pad_token = tokenizer.pad_token or tokenizer.eos_token
    model = AutoModelForCausalLM.from_pretrained(cfg["model"], quantization_config=quant, device_map="auto", torch_dtype=dtype)
    model = prepare_model_for_kbit_training(model)
    lora = LoraConfig(r=16, lora_alpha=32, lora_dropout=0.05, bias="none", task_type="CAUSAL_LM",
        target_modules=["q_proj","k_proj","v_proj","o_proj","gate_proj","up_proj","down_proj"])
    if args.init_adapter:
        from peft import PeftModel
        model = PeftModel.from_pretrained(model, args.init_adapter, is_trainable=True)
    else:
        model = get_peft_model(model, lora)
    model.print_trainable_parameters()
    data = load_dataset("json", data_files={"train":cfg["train_file"], "validation":cfg["validation_file"]})
    def encode(row):
        payload = json.loads(row["messages"][1]["content"])
        messages = build_messages(payload.get("queryProfile"), payload.get("routePlan"), payload.get("safeEvidence"), payload.get("claimContract"), payload.get("conversationHistory")) + [row["messages"][-1]]
        full = tokenizer.apply_chat_template(messages, tokenize=True, add_generation_prompt=False, truncation=True, max_length=cfg["max_seq_length"])
        prefix = tokenizer.apply_chat_template(messages[:-1], tokenize=True, add_generation_prompt=True, truncation=True, max_length=cfg["max_seq_length"])
        labels = [-100] * min(len(prefix), len(full)) + full[len(prefix):]
        return {"input_ids":full, "attention_mask":[1]*len(full), "labels":labels[:len(full)]}
    tokenized = data.map(encode, remove_columns=data["train"].column_names)
    try: eval_arg = "eval_strategy"
    except Exception: eval_arg = "evaluation_strategy"
    kwargs = dict(output_dir=str(out), num_train_epochs=cfg["epochs"], learning_rate=cfg["learning_rate"],
      per_device_train_batch_size=1, per_device_eval_batch_size=1, gradient_accumulation_steps=8,
      gradient_checkpointing=True, fp16=True, bf16=False, logging_steps=10, save_strategy="epoch",
      report_to="none", seed=cfg["seed"], remove_unused_columns=False, optim="paged_adamw_8bit",
      load_best_model_at_end=False)
    try: kwargs["eval_strategy"] = "epoch"; training = TrainingArguments(**kwargs)
    except TypeError: kwargs.pop("eval_strategy"); kwargs["evaluation_strategy"] = "epoch"; training = TrainingArguments(**kwargs)
    trainer = Trainer(model=model, args=training, train_dataset=tokenized["train"], eval_dataset=tokenized["validation"],
                      data_collator=DataCollatorForSeq2Seq(tokenizer, model=model, padding=True, label_pad_token_id=-100))
    print(json.dumps({"model":cfg["model"],"device":torch.cuda.get_device_name(0),"train_count":len(data["train"]),"validation_count":len(data["validation"]),"output_dir":str(out)}))
    trainer.train(resume_from_checkpoint=args.resume_from_checkpoint)
    trainer.save_model(str(out)); tokenizer.save_pretrained(str(out)); metrics = trainer.evaluate()
    (out/"training-metrics.json").write_text(json.dumps(metrics, indent=2, default=str), encoding="utf-8")
    cfg.update({"status":"TRAINING_COMPLETED","timestamp":datetime.now(timezone.utc).isoformat(),"resume_from_checkpoint":args.resume_from_checkpoint})
    (out/"training-config.json").write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    (out/"README.md").write_text(f"# Semantic adapter\n\nBase model: {cfg['model']}\nTrain samples: {len(data['train'])}\nValidation samples: {len(data['validation'])}\nQLoRA 4-bit NF4, LoRA r=16 alpha=32.\n", encoding="utf-8")
    print("TRAINING_COMPLETED"); return 0

if __name__ == "__main__": sys.exit(main())
