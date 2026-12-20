// Copies the OCR engine and language data from node_modules into public/vendor so SheetEase
// serves them itself: no CDN, works offline after first use, and photos never leave the device.
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const nm = (...p) => join(root, 'node_modules', ...p)
const out = (...p) => join(root, 'public', 'vendor', ...p)

mkdirSync(out('ocr', 'core'), { recursive: true })
mkdirSync(out('ocr', 'lang'), { recursive: true })
cpSync(nm('tesseract.js', 'dist', 'worker.min.js'), out('ocr', 'worker.min.js'))
// Only the LSTM builds are used (OEM 1). tesseract.js picks SIMD / relaxed-SIMD at runtime.
for (const f of readdirSync(nm('tesseract.js-core'))) if (/-lstm\.wasm\.js$/.test(f)) cpSync(nm('tesseract.js-core', f), out('ocr', 'core', f))
for (const lang of ['eng', 'hin', 'kan']) {
  const src = nm('@tesseract.js-data', lang, '4.0.0_best_int', `${lang}.traineddata.gz`)
  if (!existsSync(src)) throw new Error(`Missing ${src}. Run npm install.`)
  cpSync(src, out('ocr', 'lang', `${lang}.traineddata.gz`))
}
// browser-image-compression runs in a Web Worker that would otherwise import itself from jsDelivr.
mkdirSync(out('lib'), { recursive: true })
cpSync(nm('browser-image-compression', 'dist', 'browser-image-compression.js'), out('lib', 'browser-image-compression.js'))
console.log('vendor assets ready in public/vendor')
