// Command line for the dataset and evaluation: `npm run ai:dataset` and `npm run ai:eval`.
import { mkdirSync, writeFileSync } from 'node:fs'
import { buildDataset, toJsonl, validateExample, DATASET_VERSION } from './dataset'
import { evaluate } from './evaluate'
import { challengeSet, challengeSet2, challengeSet3 } from './challenge'
import { ACTIONS } from './actions'
import { KB_VERSION, allKnowledge } from './knowledge'

const [cmd, outDir = 'ai'] = process.argv.slice(2)
const data = buildDataset()
const known = new Set(ACTIONS.map((a) => a.id))
const bad = data.map((e) => ({ id: e.id, problems: validateExample(e, known) })).filter((x) => x.problems.length)
if (bad.length) { console.error('Invalid examples:', bad.slice(0, 5)); process.exit(1) }
const splits = { train: data.filter((e) => e.split === 'train'), validation: data.filter((e) => e.split === 'validation'), eval: data.filter((e) => e.split === 'eval') }
if (cmd === 'dataset') {
  mkdirSync(`${outDir}/datasets`, { recursive: true })
  for (const [k, v] of Object.entries(splits)) writeFileSync(`${outDir}/datasets/${k}.jsonl`, toJsonl(v))
  writeFileSync(`${outDir}/datasets/knowledge.jsonl`, toJsonl(allKnowledge() as never))
  const count = (k: keyof typeof data[0]) => Object.fromEntries([...new Set(data.map((e) => String(e[k])))].map((v) => [v, data.filter((e) => String(e[k]) === v).length]))
  const manifest = { version: DATASET_VERSION, knowledgeVersion: KB_VERSION, total: data.length, splits: Object.fromEntries(Object.entries(splits).map(([k, v]) => [k, v.length])), byLanguage: count('lang'), bySource: count('source'), intents: Object.keys(count('intent')).length, knowledgeEntries: allKnowledge().length, synthetic: true, note: 'Generated from hand-written templates; splits are per template so eval phrasings are unseen. Not real user data.' }
  writeFileSync(`${outDir}/datasets/manifest.json`, JSON.stringify(manifest, null, 2) + '\n')
  console.log(JSON.stringify(manifest, null, 2))
} else if (cmd === 'eval') {
  const report = evaluate(data)
  mkdirSync(`${outDir}/reports`, { recursive: true })
  writeFileSync(`${outDir}/reports/eval-${DATASET_VERSION}.json`, JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ overall: report.overall, bySplit: report.bySplit, byLang: report.byLang, bySource: report.bySource, msPerRequest: report.msPerRequest, failures: report.failures.length }, null, 2))
  if (process.env.SHOW_FAILURES) for (const f of report.failures.slice(0, Number(process.env.SHOW_FAILURES) || 40)) console.log(`${f.expected} → ${f.got} | ${f.text} | ${f.paramErrors.join('; ')}`)
} else if (cmd === 'challenge' || cmd === 'challenge2' || cmd === 'challenge3') {
  const report = evaluate(cmd === 'challenge' ? challengeSet() : cmd === 'challenge2' ? challengeSet2() : challengeSet3())
  mkdirSync(`${outDir}/reports`, { recursive: true })
  writeFileSync(`${outDir}/reports/${cmd}.json`, JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ overall: report.overall, byLang: report.byLang }, null, 2))
  for (const f of report.failures) console.log(`${f.expected} → ${f.got} | ${f.text} | ${f.paramErrors.join('; ')}`)
} else { console.log('usage: ai dataset|eval|challenge [outDir]'); process.exit(2) }
