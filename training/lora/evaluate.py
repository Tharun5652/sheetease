"""Score a LoRA adapter on SheetEase chat-format JSONL: right action, by language. Run by hand only."""
import argparse
import collections
import json

import torch
from peft import PeftModel
from transformers import AutoModelForCausalLM, AutoTokenizer

p = argparse.ArgumentParser()
p.add_argument("--base", default="Qwen/Qwen2.5-0.5B-Instruct")
p.add_argument("--adapter", required=True)
p.add_argument("--eval", required=True)
a = p.parse_args()

tok = AutoTokenizer.from_pretrained(a.adapter)
model = PeftModel.from_pretrained(AutoModelForCausalLM.from_pretrained(a.base), a.adapter).eval()
score = collections.defaultdict(lambda: [0, 0])
for line in open(a.eval, encoding="utf-8"):
    row = json.loads(line)
    want = json.loads(row["messages"][2]["content"]).get("action")
    prompt = tok.apply_chat_template(row["messages"][:2], tokenize=False, add_generation_prompt=True)
    with torch.no_grad():
        out = model.generate(**tok(prompt, return_tensors="pt"), max_new_tokens=96, do_sample=False)
    text = tok.decode(out[0], skip_special_tokens=True).split("assistant")[-1].strip()
    try:
        got = json.loads(text[text.index("{"): text.rindex("}") + 1]).get("action")
    except ValueError:
        got = "unparseable"
    for key in (row.get("lang", "?"), "all"):
        score[key][0] += got == want
        score[key][1] += 1
for lang, (ok, n) in sorted(score.items()):
    print(f"{lang:10} {ok}/{n} = {100 * ok / max(n, 1):.1f}% right action")
