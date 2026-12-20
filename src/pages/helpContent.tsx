import { GlassAccordion, GlassAccordionContent, GlassAccordionItem, GlassAccordionTrigger } from '@/components/liquid-glass/glass-accordion'

export const FAQ = [
  { q: 'Is SheetEase really free?', a: 'Yes. There is no subscription, watermark or paid AI service. You can work as a guest with up to two active projects, or create a free account (email, Google or GitHub) to unlock everything else at no cost.' },
  { q: 'Where is my data stored?', a: 'In your browser’s private storage (IndexedDB) on this device. Records, photos and assistant conversations are never uploaded unless you turn on sync for a specific workbook. Make regular backups: a .sheetease file holds everything and can be restored on any device.' },
  { q: 'Do I need an account?', a: 'No. An account is optional. It removes the guest two-project limit and lets you sync, share workbooks, publish community templates and vote on features. Projects you made as a guest stay on your device when you sign up.' },
  { q: 'What does sync send?', a: 'Only workbooks you choose to sync: their columns and cell values. Photos stay on your device. Usage statistics are collected only if you allow them, and never include file contents.' },
  { q: 'Are the Excel files real?', a: 'Yes. Exports are genuine .xlsx workbooks made with ExcelJS: styled headers, number formats, working Excel formulas, a totals row, drop-down lists and photos placed inside their rows. They open in Microsoft Excel, LibreOffice and Google Sheets.' },
  { q: 'Can I open my existing Excel files?', a: 'Yes, .xlsx and .csv. Values, formulas, column widths, number formats, drop-down lists, frozen panes and embedded pictures are imported, and the original file is kept untouched. Charts, pivot tables, macros and conditional formatting are not imported; SheetEase lists anything it left out.' },
  { q: 'Does it work offline?', a: 'Yes, after the first visit. Install it (Add to Home Screen / Install app) for the best experience. Sign-in, sync, community templates and the phone remote need a connection. On-device AI models download once and then work offline.' },
  { q: 'How is the “AI” done without a paid API?', a: 'Rules that run on your device turn sentences into records, answer questions from your numbers and power Excel Doctor. Optional open-source models (speech, translation, a small assistant, image matching) can be downloaded in Settings and run entirely in your browser. Nothing changes your records without a preview and your confirmation.' },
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
  'Guests can keep two active projects at once; a free account removes the limit.',
  'Sync sends cell values only. Photos stay on the device that took them, and two people editing the same cell keep the most recent change.',
  'Phone as Excel Remote connects directly between devices. Some strict office or mobile networks block direct connections; use backup files there.',
  'On-device AI models are large downloads (about 80 MB to 620 MB each) and need a recent browser; the small assistant model can give wrong answers, so check its replies.',
  'Formulas: 76 functions including VLOOKUP, XLOOKUP, INDEX and MATCH (exact match). Cross-sheet references and array formulas are not calculated; imported cells that use them keep their last saved value.',
  'Old .xls files must be saved as .xlsx first. Password-protected workbooks can’t be opened.',
  'Excel Translator uses a built-in glossary for common business terms; other text needs the optional on-device translation model.',
  'PDF reports use built-in fonts, so the ₹ sign is written as “Rs.” and Hindi/Kannada text in PDFs may not render.',
  'Visual photo matching compares shape, layout and colour. It finds near-identical product photos well but is not object recognition.',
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
