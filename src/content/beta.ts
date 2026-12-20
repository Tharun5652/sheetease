// Release notes that ship with the app, so the Beta page works offline and before the team
// has posted anything. Notes the team posts in the Super Admin Control Centre are shown first.
export interface BetaEntry { kind: 'changelog' | 'known-issue' | 'roadmap'; title: string; body?: string; version?: string; status?: string }

export const BUILT_IN_NOTES: BetaEntry[] = [
  { kind: 'changelog', version: '3.0.0-beta.1', title: 'Public beta: Excel-style editor', body: 'Ribbon with File, Home, Insert, Page Layout, Formulas, Data, Review and View. Range selection, cell formatting, borders, merges, number formats, conditional formatting, format painter, insert and delete cells, rows and columns, freeze panes, fill handle, paste special, find and replace, sheet duplicate and reorder.' },
  { kind: 'changelog', version: '3.0.0-beta.1', title: '202 Excel functions', body: 'Formula engine grew from 76 to 202 functions, including FILTER, SORT, UNIQUE, SEQUENCE, XLOOKUP, PMT, NPV, IRR and XIRR. Other-sheet references, named ranges and spilling results. Each function is covered by automated tests.' },
  { kind: 'changelog', version: '3.0.0-beta.1', title: 'Page layout that reaches the file', body: 'Paper size, orientation, margins, centring, fit to page, print area, page breaks, print titles, headers and footers are written into the Excel file and the PDF. Print preview shows the real PDF.' },
  { kind: 'changelog', version: '3.0.0-beta.1', title: 'Beta programme', body: 'Bug reports with steps and severity, ratings, this changelog, known issues and the roadmap.' },
  { kind: 'changelog', version: '2.0.0', title: 'Accounts, sync and phone remote', body: 'Optional free account with Google, GitHub or email. Sync and sharing, phone remote, on-device OCR, photo matching and the Excel Translator.' },
  { kind: 'changelog', version: '1.0.0', title: 'First release', body: 'Local-first workbooks, forms, templates, Excel Doctor, backups and exports.' },
  { kind: 'known-issue', status: 'open', title: 'Charts travel to Excel as pictures', body: 'Excel files carry your charts as images on a “Charts” sheet. They do not update in Excel when the data changes.' },
  { kind: 'known-issue', status: 'open', title: 'Some Excel features are not imported', body: 'Pivot tables, macros, slicers, native charts and conditional formatting rules in files made elsewhere are not brought in. SheetEase tells you when a file has them and keeps your original file.' },
  { kind: 'known-issue', status: 'open', title: 'Merged cells in the title rows', body: 'When an imported sheet has titles above the column names, merges inside those title rows are undone. Merges in the data area are kept.' },
  { kind: 'known-issue', status: 'open', title: 'On-device AI needs a large download', body: 'The optional on-device AI model is 80–620 MB and needs a browser with WebGPU. Without it, SheetEase uses its rule-based helpers and says so.' },
  { kind: 'roadmap', status: 'building', title: 'Native Excel charts', body: 'Write charts into .xlsx as real Excel charts instead of pictures.' },
  { kind: 'roadmap', status: 'planned', title: 'Pivot tables that refresh', body: 'Pivot tables are a snapshot today; a refresh button is planned.' },
  { kind: 'roadmap', status: 'planned', title: 'Comments with replies', body: 'Notes today; threaded comments for shared workbooks are planned.' },
]
