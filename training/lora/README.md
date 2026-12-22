# Offline LoRA fine-tune (not run by SheetEase)

SheetEase has no paid compute, and Cloudflare Workers can't train models, so **no model has
been trained**. These scripts are here so the owner can run a fine-tune on their own free or
local hardware later, and then measure it honestly against the frozen challenge set.

Nothing here runs automatically. Nothing is uploaded anywhere by these scripts.

## What it trains

A LoRA adapter for `Qwen/Qwen2.5-0.5B-Instruct` (Apache-2.0) that reads a request and replies
with a JSON plan, `{"action": "<id>", "params": {...}}` or `{"action": null}`. The app still
checks every plan against its action registry, so a wrong or hostile output can't do more than
the registered actions allow.

## Steps

1. In **Admin → AI Control Centre → Training**, download `train.chat.jsonl`,
   `validation.chat.jsonl` and `eval.chat.jsonl` (built-in examples plus approved curated ones).
2. On a machine with a GPU (a free notebook GPU works for 0.5B; CPU works but is slow):
   ```sh
   python -m venv .venv && . .venv/bin/activate
   pip install -r training/lora/requirements.txt
   python training/lora/train_lora.py --train train.chat.jsonl --validation validation.chat.jsonl --out adapter
   python training/lora/evaluate.py --adapter adapter --eval eval.chat.jsonl
   ```
3. `evaluate.py` prints accuracy by language. Compare it with the rules engine's score in
   Evaluation. Only a better score on the **frozen challenge set** means the model is better.

Do not commit adapters, checkpoints or private training data to this repository. Keep them on
the training machine or in your own private storage.
