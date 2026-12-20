import { GlassAccordion, GlassAccordionContent, GlassAccordionItem, GlassAccordionTrigger } from '@/components/liquid-glass/glass-accordion'

export const FAQ = [
  { q: 'Is SheetEase really free?', a: 'Yes. Every feature in the app runs in your browser on your own device. There is no account, subscription, watermark or paid AI service.' },
  { q: 'Where is my data stored?', a: 'In your browser’s private storage (IndexedDB) on this device. Nothing is uploaded. Make regular backups: a .sheetease file holds everything and can be restored on any device.' },
  { q: 'Are the Excel files real?', a: 'Yes. Exports are genuine .xlsx workbooks made with ExcelJS: styled headers, number formats, working Excel formulas, a totals row, drop-down lists and photos placed inside their rows. They open in Microsoft Excel, LibreOffice and Google Sheets.' },
  { q: 'Can I open my existing Excel files?', a: 'Yes, .xlsx and .csv. Values, simple formulas and embedded pictures are imported, and the original file is kept untouched. Charts, pivot tables, macros, conditional formatting and formulas that point at other sheets are not imported; SheetEase lists anything it left out.' },
  { q: 'Does it work offline?', a: 'Yes, after the first visit. Install it (Add to Home Screen / Install app) for the best experience. Reading text from photos needs a one-time download of the text reader, and voice input in Chrome uses the browser’s online speech service.' },
  { q: 'How is the “AI” done without a paid API?', a: 'With rules that run on your device: sentences become records, questions about your data are answered from the numbers, and Excel Doctor finds problems. Text reading uses the open-source Tesseract engine. Nothing changes your records without a preview and your confirmation.' },
  { q: 'What happens if I make a mistake?', a: 'Undo (Ctrl/⌘+Z) works in the editor and after most actions. Deleted workbooks go to Recently Deleted. Version History keeps up to 60 versions of each workbook so you can go back in time.' },
]

export const SHORTCUTS = [
  ['⌘/Ctrl + K', 'Search files, records and actions'],
  ['⌘/Ctrl + Shift + N', 'New workbook from anywhere'],
  ['⌘/Ctrl + Z / Y', 'Undo / redo'],
  ['Enter or F2', 'Edit the selected cell'],
  ['Arrow keys, Tab', 'Move between cells'],
  ['Delete', 'Clear the cell'],
  ['⌘/Ctrl + C / V', 'Copy a cell; paste rows from Excel'],
  ['⌘/Ctrl + Enter', 'Save the record in a form'],
]

export const LIMITS = [
  'Live phone-to-computer pairing (Phone as Excel Remote) is not built yet; move data with backup files.',
  'On-device language models (WebLLM / Transformers.js) and on-device Whisper speech recognition are not included yet; the assistant uses deterministic rules and voice uses the browser’s speech recognition.',
  'Formulas: about 45 common functions (SUM, IF, SUMIF, ROUND, TEXTJOIN…). Cross-sheet references, VLOOKUP/XLOOKUP and array formulas are not calculated; imported cells that use them keep their last saved value.',
  'Old .xls files must be saved as .xlsx first. Password-protected workbooks can’t be opened.',
  'Hindi and Kannada translate navigation and common buttons; other text is still in English.',
  'PDF reports use built-in fonts, so the ₹ sign is written as “Rs.” and Hindi/Kannada text in PDFs may not render.',
  'Product photo matching works by barcode/code (an earlier record with the same code); there is no visual image recognition.',
  'Community template sharing needs a server and is not available; the built-in template library is.',
]

export function FaqAccordion() {
  return (
    <GlassAccordion variant="tiles" defaultValue={[FAQ[0].q]}>
      {FAQ.map((f) => (
        <GlassAccordionItem key={f.q} value={f.q}>
          <GlassAccordionTrigger>{f.q}</GlassAccordionTrigger>
          <GlassAccordionContent>{f.a}</GlassAccordionContent>
        </GlassAccordionItem>
      ))}
    </GlassAccordion>
  )
}
