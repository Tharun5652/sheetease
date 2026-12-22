# SheetEase Intelligence Engine

The assistant behind **Ask SheetEase** (AI Assistant → Ask SheetEase). It understands requests in
English, Kannada, Hindi, Kannada or Hindi typed in English letters, and code-mixed text. It turns
each request into **one registered action**, shows a preview, and changes nothing until you press
Apply. It runs on your device, works offline and costs nothing.

## What it is, and what it is not

| Layer | Status | Where |
|---|---|---|
| 1. Rules, lexicon and the formula engine | **Built and tested** | `src/ai/lexicon.ts`, `src/ai/intent.ts`, `src/ai/transforms.ts` |
| 2. Retrieval: BM25 search over 320+ knowledge entries | **Built and tested** | `src/ai/search.ts`, `src/ai/knowledge.ts` |
| 3. Local quantised language model | Optional, already in the app for free-form questions (see below). It is not used to choose actions. | `src/services/localai` |
| 4. Fine-tuning | **Not done.** No model weights have been trained. The dataset is ready for it. | `ai/datasets/*.jsonl` |

All calculations go through the same formula engine as the sheet (`computeSheet`), so a total in a
preview is the total you will see in the sheet.

## How a request is handled

1. **Language detection**: script (Kannada, Devanagari) plus marker words for Kannada and Hindi in
   English letters.
2. **Normalisation** (`normalise`): Kannada and Hindi words, phrases and Kannada case endings
   (ಗಳನ್ನು, ಗೆ, ದಲ್ಲಿ…) become canonical English words ("Yella products ge GST haki" → "all
   products for gst apply"). Native digits become 0–9.
3. **Spelling correction** for command words ("deleet", "hghest", "currecny"). Column names, file
   names and function names are never changed, and capitalised words are left alone.
4. **Safety gate**: requests that are about passwords, admin rights, other users, the database,
   code, sending data somewhere (email addresses, links, "send/bhej/kalisu"), or that have nothing
   to do with spreadsheets are refused. The assistant has no action that could do these anyway.
5. **Intent**: ordered rules (most specific first) plus BM25 search over each action's multilingual
   examples.
6. **Parameters**: columns (by name, everyday word such as "amount" for "Total", column letter or the
   selected column), numbers, GST rate, margins, paper, orientation, chart type, screen, workbook.
   If something required is missing it **asks** ("Which column? …") instead of guessing.
7. **Validation and preview** (`transform`): pure functions build the changed workbook and a preview
   (what changes, sample rows, formulas, totals). Invalid requests are refused with a reason
   ("“Sales” already calculates GST in “GST amount”…").
8. **Apply**: a version is saved first (`Before AI: …`), then the change. Undo restores that
   version. Deleting needs a second, slide-to-confirm step.

## Action registry

`src/ai/actions.ts` holds 31 actions. Each has an id, title, description, keywords, multilingual
examples, typed parameters (required/optional, options, defaults), whether it needs a sheet, a
confirmation level (`none`, `preview`, `danger`), an undo method (`snapshot`, `trash`, `none`), a
minimum role (`guest` or `user`; admin operations are never available), what it affects, and the
version it was added in. The assistant cannot run JavaScript, SQL, shell commands, infrastructure
or admin operations: the only code it reaches is the handlers in `transforms.ts` and `execute.ts`.

## Memory

Kept only on the device (`localStorage`, key `sheetease.ai.memory`): the last 50 requests and the
changes needed for Undo. You can view, export, clear or switch it off on the Ask SheetEase screen.
It is never uploaded.

## Knowledge base

Built-in (`KB_VERSION 4.0.0-kb.1`): hand-written Excel and app entries, all ribbon tabs, every
formula function, every error code, every action and every screen (322 entries). Super Admins can
add entries in **Super Admin → AI Control Centre → Knowledge** (or import JSON, CSV or Markdown),
then publish a release. Devices download the published release read-only and cache it for
offline use. A staged rollout (10% or 50% first) is decided on each device from its own random id,
which is never sent to the server. Any earlier release can be rolled back.

## Dataset

`npm run ai:dataset` writes `ai/datasets/{train,validation,eval}.jsonl`, `knowledge.jsonl` and
`manifest.json`.

* 4,260 examples, version `4.0.0-ds.1`: English 1,875; Kannada in English letters 1,136;
  Hinglish 1,082; Hindi script 87; Kannada script 77; mixed 3.
* Splits are made **per template**, so validation and evaluation phrasings never appear in training.
  Train 3,426 · validation 370 · evaluation 464. The 12 examples from the V4 brief are always in
  evaluation.
* Variants: typos, fillers ("bro", "zara", "please"), punctuation.
* 20 refusal examples (unsafe or out of scope).
* Every example is checked: no personal data (emails, phone numbers, ID numbers, links), no unsafe
  text labelled as an action, a known intent, deduplicated.
* **It is synthetic**: generated from hand-written templates, not real usage.

The AI Control Centre adds curated examples (manual, imported JSONL, or corrections saved from the
Playground). They wait for review, and only approved ones are exported or evaluated.

## Evaluation (honest numbers)

`npm run ai:eval` runs the engine on every example. Results on 22 Dec 2026:

| Set | Requests | Right action | Right details | Unsafe refused | Notes |
|---|---|---|---|---|---|
| Built-in dataset, evaluation split | 464 | 100% | 100% | 100% | **Optimistic**: rules were tuned on training and validation failures from the same templates. |
| Challenge set 1, hand-written, first blind run | 94 | 80.9% | 76.7% | 62.5% | Rules were then improved using its mistakes. |
| Challenge set 2, hand-written, first blind run | 51 | 88.2% | 89.1% | 20% (1 of 5) | Rules were then improved using its mistakes. |
| **Challenge set 3, frozen** | **41** | **68.3%** | **66.7%** | **80% (4 of 5)** | **Never used to change the rules. This is the honest score for new phrasing.** |

What this means: the engine is reliable for the phrasings it knows and for clear requests. It still
misreads one in three new, unusual phrasings (for example "rank customers by Amount, top spender
first", or Kannada "Item alli repeat aagiddu yavdu nodu"). Because every change is shown first and
needs Apply, a misread request shows a wrong preview rather than changing data. To improve it, add
corrections in the Playground and approve them.

Speed: about 0.8 ms per request on a laptop browser.

## Layer 3: local language models

The app already offers optional on-device models (Settings → On-device AI), downloaded once from
the Hugging Face Hub after the person agrees, then run in the browser with Transformers.js:

| Model | Use | Size | Licence (check before redistributing) |
|---|---|---|---|
| Qwen2.5-0.5B-Instruct (q4, ONNX) | free-form questions about a sheet when rules don't know | ~460 MB | Apache 2.0 |
| Whisper base (q8) | voice typing in English, Hindi, Kannada | ~80 MB | MIT |
| NLLB-200 distilled 600M (q8) | Excel Translator | ~620 MB | **CC BY-NC 4.0 (non-commercial only)** |
| CLIP ViT-B/32 (q8) | photo matching | ~90 MB | MIT |

The language model is **not** allowed to choose or run actions: its answers are shown as text.
Small models are weak in Kannada; the rules and lexicon handle Kannada better than a 0.5B model
would. The NLLB licence forbids commercial use; SheetEase is free, but this must be reviewed before
any paid plan.

## Fine-tuning (not done)

No weights have been trained: there is no free GPU here, and Workers cannot train models. The
JSONL files are in a simple instruction format (`text`, `lang`, `intent`, `params`) and can be used
later to fine-tune a small model offline (for example a LoRA on Qwen2.5-0.5B), then evaluated on
challenge set 3 before it is trusted. That would be a separate, owner-approved step.

## AI Control Centre (Super Admin)

Super Admin → **AI Control Centre**:

* **AI overview**: real counts from the database (knowledge, examples, corrections, assistant uses
  from devices that allow usage counts, last evaluation, current release).
* **Playground**: shows the detected language, how the request was read, the action and its
  confidence, parameters, why, retrieved knowledge, the validation result and the safety level, on
  a sample sheet. Nothing is saved. A wrong answer can be saved as a correction.
* **Knowledge**: add, edit, delete, import (JSON/CSV/Markdown), test search including drafts.
* **Dataset**: download the built-in splits, import or export curated JSONL, approve or reject
  examples, see what the engine does with each one now. States that no training jobs exist.
* **Evaluation**: runs the engine in the browser on the evaluation split, the frozen challenge set
  or approved examples, and saves the result.
* **Releases**: publish knowledge (all devices or a staged 10%/50%), roll back to any earlier
  version, and an **emergency stop** that switches the assistant off for everyone.

Every change is written to the admin audit log. All endpoints check the admin role on the server.
