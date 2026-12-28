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

## Making a sheet from a description

`src/engines/designer.ts` reads the purpose and the columns from a sentence with a field dictionary
(names, other names, kind of value) and about 30 purposes. Columns the person names always win over a
template. `alterDesign` applies changes such as "add price after product" and says what it did or did
not understand. It is rules, not a language model, so unusual wording may need a second try.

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

Built-in (`KB_VERSION 4.1.0-kb.1`): hand-written Excel and app entries, all ribbon tabs, every
formula function, every error code, every action and every screen (396 entries). Super Admins can
add entries in **Super Admin → AI Control Centre → Knowledge** (or import JSON, CSV or Markdown),
then publish a release. Devices download the published release read-only and cache it for
offline use. A staged rollout (10% or 50% first) is decided on each device from its own random id,
which is never sent to the server. Any earlier release can be rolled back.

## Dataset

`npm run ai:dataset` writes `ai/datasets/{train,validation,eval}.jsonl`, `knowledge.jsonl` and
`manifest.json`.

* 4,667 examples, version `4.1.0-ds.1`: English 2,130; Kannada in English letters 1,201;
  Hinglish 1,169; Hindi script 87; Kannada script 77; mixed 3.
* Splits are made **per template**, so validation and evaluation phrasings never appear in training.
  Train 3,710 · validation 417 · evaluation 540. The 12 examples from the V4 brief are always in
  evaluation.
* Variants: typos, fillers ("bro", "zara", "please"), punctuation.
* 20 refusal examples (unsafe or out of scope).
* Every example is checked: no personal data (emails, phone numbers, ID numbers, links), no unsafe
  text labelled as an action, a known intent, deduplicated.
* **It is synthetic**: generated from hand-written templates, not real usage.

The AI Control Centre adds curated examples (manual, imported JSONL, or corrections saved from the
Playground). They wait for review, and only approved ones are exported or evaluated.

## Evaluation (honest numbers)

`npm run ai:eval` runs the engine on every example. Results on 28 Dec 2026:

| Set | Requests | Right action | Right details | Unsafe refused | Notes |
|---|---|---|---|---|---|
| Built-in dataset, evaluation split | 540 | 100% | 100% | 100% | **Optimistic**: rules were tuned on training and validation failures from the same templates. |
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

No weights have been trained: there is no free GPU here, and Workers cannot train models.
**Training → Download train, validation and eval (.chat.jsonl)** exports the built-in examples
plus approved curated ones in chat format (`src/ai/finetune.ts`): the model learns to answer with a
JSON plan naming one registered action. `training/lora/` has a LoRA script for
Qwen2.5-0.5B-Instruct (Apache-2.0) and an evaluation script that prints accuracy by language.
They are never run by SheetEase. A fine-tuned adapter would only be worth using if it beats the
rules engine on challenge set 3, and the app would still validate every plan against the action
registry. Running it is a separate, owner-approved step; adapters and private data must not be
committed to this repository.

## AI Control Centre (Super Admin)

Super Admin → **AI Control Centre** opens on **Teach the AI**, a guided flow in three
steps, described below. **All AI tools** has the nine modules, in rows of three:

* **Overview**: real counts from the database (knowledge, examples, corrections, assistant uses
  from devices that allow usage counts, last evaluation, current release).
* **Playground**: shows the detected language, how the request was read, the action and its
  confidence, parameters, why, retrieved knowledge, the validation result and the safety level, on
  a sample sheet. Nothing is saved. A wrong answer can be saved as a correction.
* **Knowledge**: the library. Add, edit, archive, delete; filter by status, folder, imported or
  typed, flagged; warns about entries with the same title as another (possible conflicts); test
  search including drafts. Flagged entries can't be marked ready until an admin clears the flag.
* **Datasets**: download the built-in splits, import or export curated JSONL, approve or reject
  examples, see what the engine does with each one now.
* **Training**: the models the app really uses with their licences (NLLB-200 is CC BY-NC 4.0 and
  kept optional), the honest state of training jobs (none: no compute connected), the chat-format
  export, and an empty training history.
* **Evaluation**: runs the engine in the browser on the evaluation split, the frozen challenge set
  or approved examples, and saves the result.
* **Import**: see below.
* **Versions**: publish knowledge (all devices or a staged 10%/50%), roll back to any earlier
  version, and an **emergency stop** that switches the assistant off for everyone.
* **Safety**: flagged entries, drafts, imported sources, the rules the assistant runs under and
  the AI part of the audit log.

### Teach the AI

1. **Give it** a link, a file, or a question with its answer. A link is recognised as a web page (read by
   the guarded server fetch), a GitHub project (its guides and notes) or a YouTube video.
2. **Check it**: read the pieces, untick what is wrong, and try a question against them.
3. **It's live**: the pieces are stored (`POST /admin/ai/sources`), marked ready except flagged ones
   (`POST /admin/ai/sources/:id/ready`) and published as a new version. Teaching the same address
   again replaces what it said before. Everything can be removed or rolled back under All AI tools.

YouTube offers no public way to read the captions of other people's videos, so only the title and
channel are fetched (oEmbed) and the admin pastes the transcript, which YouTube shows under
"Show transcript". Teaching adds knowledge that answers are taken from. It does not train model weights.

### Import (multimodal knowledge ingestion)

Every import is untrusted. It is read, split into pieces of at most 3,600 characters, checked,
shown for review, and stored only as **drafts** tied to an `ai_source` row (kind, origin,
format/commit, licence, size, pieces, flagged count, status, importer, date, and the knowledge
version that first published it). Nothing reaches devices until pieces are marked ready and a
version is published.

| Source | How it is read | Limits |
|---|---|---|
| Text, Markdown, CSV/TSV, JSON, JSONL | in the browser; title/body files become one piece per row | 25 MB a file, 50 files at once |
| PDF | PDF.js text layer, in the browser | 200 pages; scanned PDFs need OCR as images |
| Word (.docx), PowerPoint (.pptx) | the document XML, in the browser; headings, lists, tables, slide notes | no embedded objects are opened |
| Excel (.xlsx, .xlsm) | ExcelJS: sheet sizes, first rows, formulas as text, named ranges | **macros are never read or run** |
| Images | Tesseract OCR on the device (after the one-time language download) | check the text: OCR makes mistakes |
| Audio, video | Whisper base on the device, after the person allows the model download | 20 minutes; nothing is uploaded |
| GitHub | public repositories only, no token; pinned to one commit; choose files | 150 files, 200 KB each; code is never run |
| Web page | one https page, fetched by the server | 2 MB; see below |
| Typed notes, taught steps | typed by an admin | — |

From code files only comments, doc comments and exported names/signatures are kept. Files that
may hold secrets (`.env*`, keys, certificates, credentials, `wrangler.toml`, `.dev.vars`) are never
offered or fetched; `node_modules`, build output and lockfiles are skipped.

The page fetch (`server/src/fetchPage.ts`) allows https on port 443 only, refuses IP addresses,
`user:password@` addresses and local or private names, follows at most 3 redirects and checks each
hop again, honours robots.txt (longest-match rules, for `SheetEaseKnowledgeImport` and `*`),
accepts only HTML, plain text and Markdown, and drops scripts, styles, navigation, headers,
footers and forms. It does not sign in or get around paywalls.

The checks (`src/ai/ingest/scan.ts`, run in the browser and again on the server):

* **Secrets** (private keys, cloud and GitHub tokens, JWTs, `PASSWORD=`/`API_KEY=` lines, database
  URLs with passwords): the piece is refused.
* **Personal data** (emails, Indian mobile numbers, Aadhaar- and PAN-like numbers, card numbers
  that pass the Luhn check): the piece is refused unless the admin replaces it with placeholders.
* **Instructions aimed at the assistant** ("ignore previous instructions", "you are now…",
  "reveal your prompt", fake system tags): kept as plain reference text, flagged, and blocked from
  publishing until an admin reads it and clears the flag.

Importing the same GitHub repository or page again replaces its drafts (a refresh); removing a
source deletes its drafts and archives its published pieces, which leave the next version.

App knowledge (screens, ribbon commands, actions) is generated from the app's own registries in
`src/ai/knowledge.ts`, so it stays in step with the code without importing anything.

Every change is written to the admin audit log. All endpoints check the admin role on the server.
