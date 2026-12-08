#!/usr/bin/env python3
"""QLoRA training for the one-sentence remark, on a machine with an NVIDIA GPU.

The unified-v3 rows are mixed in so the model keeps its JSON behaviour.
Only synthetic data is read. ``--dry-run`` checks files without any download.
Run from ai-service:  python training/scripts/train_comment.py --dry-run
"""
import argparse, json, os, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from prompt_contract import build_messages

MODEL = os.getenv("MODEL_NAME", "Qwen/Qwen2.5-3B-Instruct")
DATASETS = ("comment-v1", "unified-v3")


def rows(split):
    out = []
    for name in DATASETS:
        file = ROOT / "datasets" / name / f"{split}.jsonl"
        if not file.is_file():
            raise SystemExit(f"Missing dataset file: {file}")
        for line in file.open(encoding="utf-8"):
            if not line.strip():
                continue
            row = json.loads(line)
            messages = row["messages"]
            if name == "unified-v3":
                payload = json.loads(messages[1]["content"])
                messages = build_messages(payload.get("queryProfile"), payload.get("routePlan"), payload.get("safeEvidence"),
                                          payload.get("claimContract"), payload.get("conversationHistory")) + [messages[-1]]
            out.append({"messages": messages})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--init-adapter", help="continue from the unified-v3 adapter (recommended if you have it)")
    ap.add_argument("--output-dir", default=str(ROOT / "output" / "qwen25-retail-comment"))
    ap.add_argument("--epochs", type=float, default=2)
    ap.add_argument("--learning-rate", type=float, default=1e-4)
    args = ap.parse_args()
    train, validation = rows("train"), rows("validation")
    print(json.dumps({"model": MODEL, "train": len(train), "validation": len(validation), "output": args.output_dir}))
    if args.dry_run:
        return 0

    import torch
    from datasets import Dataset
    from peft import LoraConfig, PeftModel, get_peft_model, prepare_model_for_kbit_training
    from transformers import (AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig,
                              DataCollatorForSeq2Seq, Trainer, TrainingArguments, set_seed)
    if not torch.cuda.is_available():
        raise SystemExit("An NVIDIA GPU is required.")
    set_seed(42)
    tokenizer = AutoTokenizer.from_pretrained(MODEL)
    tokenizer.pad_token = tokenizer.pad_token or tokenizer.eos_token

    def ids(messages, generation=False):
        text = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=generation)
        return tokenizer(text, add_special_tokens=False, truncation=True, max_length=2048)["input_ids"]

    def encode(row):
        full, prefix = ids(row["messages"]), ids(row["messages"][:-1], generation=True)
        labels = [-100] * min(len(prefix), len(full)) + full[len(prefix):]
        return {"input_ids": full, "attention_mask": [1] * len(full), "labels": labels}

    def dataset(items):
        return Dataset.from_list([encode(item) for item in items])

    quant = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_use_double_quant=True,
                               bnb_4bit_compute_dtype=torch.float16)
    model = AutoModelForCausalLM.from_pretrained(MODEL, quantization_config=quant, device_map="auto")
    model = prepare_model_for_kbit_training(model)
    if args.init_adapter:
        model = PeftModel.from_pretrained(model, args.init_adapter, is_trainable=True)
    else:
        model = get_peft_model(model, LoraConfig(r=16, lora_alpha=32, lora_dropout=0.05, bias="none", task_type="CAUSAL_LM",
                               target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]))
    trainer = Trainer(
        model=model,
        args=TrainingArguments(output_dir=args.output_dir, num_train_epochs=args.epochs, learning_rate=args.learning_rate,
                               per_device_train_batch_size=1, per_device_eval_batch_size=1, gradient_accumulation_steps=8,
                               gradient_checkpointing=True, fp16=True, logging_steps=10, save_strategy="epoch",
                               report_to="none", seed=42),
        train_dataset=dataset(train), eval_dataset=dataset(validation),
        data_collator=DataCollatorForSeq2Seq(tokenizer, padding=True, label_pad_token_id=-100))
    trainer.train()
    trainer.save_model(args.output_dir)
    tokenizer.save_pretrained(args.output_dir)
    print(json.dumps(trainer.evaluate()))

    # Merge into a plain model so it can be converted to GGUF for Ollama.
    del trainer, model
    torch.cuda.empty_cache()
    base = AutoModelForCausalLM.from_pretrained(MODEL, torch_dtype=torch.float16, device_map="cpu")
    merged = Path(args.output_dir) / "merged"
    PeftModel.from_pretrained(base, args.output_dir).merge_and_unload().save_pretrained(merged)
    tokenizer.save_pretrained(merged)
    print(f"TRAINING_COMPLETED -> {merged}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
