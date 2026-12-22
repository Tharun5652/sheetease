"""LoRA fine-tune of Qwen2.5-0.5B-Instruct on SheetEase chat-format JSONL. Run by hand only."""
import argparse
import json

import torch
from datasets import load_dataset
from peft import LoraConfig, get_peft_model
from transformers import AutoModelForCausalLM, AutoTokenizer, DataCollatorForLanguageModeling, Trainer, TrainingArguments

p = argparse.ArgumentParser()
p.add_argument("--base", default="Qwen/Qwen2.5-0.5B-Instruct")
p.add_argument("--train", required=True)
p.add_argument("--validation", required=True)
p.add_argument("--out", default="adapter")
p.add_argument("--epochs", type=float, default=2)
p.add_argument("--lr", type=float, default=2e-4)
p.add_argument("--max-len", type=int, default=512)
a = p.parse_args()

tok = AutoTokenizer.from_pretrained(a.base)
model = AutoModelForCausalLM.from_pretrained(a.base, torch_dtype=torch.bfloat16 if torch.cuda.is_available() else torch.float32)
model = get_peft_model(model, LoraConfig(r=16, lora_alpha=32, lora_dropout=0.05, target_modules=["q_proj", "k_proj", "v_proj", "o_proj"], task_type="CAUSAL_LM"))
model.print_trainable_parameters()


def encode(row):
    text = tok.apply_chat_template(row["messages"], tokenize=False)
    ids = tok(text, truncation=True, max_length=a.max_len)
    return ids


ds = load_dataset("json", data_files={"train": a.train, "validation": a.validation})
ds = ds.map(encode, remove_columns=ds["train"].column_names)
args = TrainingArguments(output_dir=a.out, num_train_epochs=a.epochs, learning_rate=a.lr, per_device_train_batch_size=8, gradient_accumulation_steps=2,
                         eval_strategy="epoch", save_strategy="epoch", logging_steps=20, report_to=[], bf16=torch.cuda.is_available())
Trainer(model=model, args=args, train_dataset=ds["train"], eval_dataset=ds["validation"], data_collator=DataCollatorForLanguageModeling(tok, mlm=False)).train()
model.save_pretrained(a.out)
tok.save_pretrained(a.out)
json.dump({"base": a.base, "epochs": a.epochs, "lr": a.lr}, open(f"{a.out}/sheetease-train.json", "w"))
print("Saved adapter to", a.out)
