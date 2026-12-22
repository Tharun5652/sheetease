// Bundles src/ai/cli.ts for Node with rolldown (already installed with Vite) and runs it.
import { build } from 'rolldown'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const root = resolve(fileURLToPath(import.meta.url), '../..')
const out = resolve(root, 'node_modules/.cache/sheetease-ai/cli.mjs')
await build({ input: resolve(root, 'src/ai/cli.ts'), platform: 'node', resolve: { alias: { '@': resolve(root, 'src') } }, output: { file: out, format: 'esm' }, logLevel: 'warn' })
const r = spawnSync(process.execPath, [out, ...process.argv.slice(2)], { stdio: 'inherit', cwd: root })
process.exit(r.status ?? 1)
