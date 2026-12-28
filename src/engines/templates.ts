import type { Column, Sheet } from '@/types'
import { newColumn as col, newSheet } from '@/database/repo'

export interface Template {
  id: string
  name: string
  emoji: string
  category: 'Retail' | 'Business' | 'Education' | 'Personal' | 'Field work'
  description: string
  build: () => Sheet[]
}

/** Rates in force since 22 September 2025. Older workbooks keep the options they have. */
const GST_RATES = ['0', '5', '18', '40']

const withTotals = (s: Sheet) => ({ ...s, showTotals: true })

export const TEMPLATES: Template[] = [
  {
    id: 'damaged-stock',
    name: 'Damaged stock report',
    emoji: '📦',
    category: 'Retail',
    description: 'Scan, photograph and price damaged merchandise. Total loss is calculated for you.',
    build: () => {
      const qty = col('Quantity', 'number', { required: true, min: 0, total: true })
      const price = col('Unit price', 'currency', { required: true, min: 0, remember: true, total: false })
      const cols: Column[] = [
        col('Date', 'date', { defaultValue: '=TODAY()', required: true }),
        col('Barcode', 'barcode', { remember: true }),
        col('Product', 'text', { required: true, remember: true }),
        qty,
        price,
        col('Total loss', 'formula', { formula: '=[Quantity]*[Unit price]', total: true }),
        col('Damage reason', 'select', { options: ['Packaging damaged', 'Broken', 'Expired', 'Water damage', 'Customer return', 'Other'], required: true, remember: true }),
        col('Other reason', 'text', { showIf: { columnId: '', equals: 'Other' } }),
        col('Photo', 'photo'),
        col('Recorded by', 'text', { remember: true }),
      ]
      cols[7].showIf = { columnId: cols[6].id, equals: 'Other' }
      return [withTotals(newSheet('Damaged stock', cols))]
    },
  },
  {
    id: 'inventory',
    name: 'Inventory register',
    emoji: '🗃️',
    category: 'Retail',
    description: 'Products, stock on hand, reorder levels and stock value.',
    build: () => [
      withTotals(
        newSheet('Inventory', [
          col('SKU / Barcode', 'barcode', { unique: true }),
          col('Product', 'text', { required: true }),
          col('Category', 'select', { options: ['Toys', 'Grocery', 'Stationery', 'Clothing', 'Electronics', 'Other'], remember: true }),
          col('In stock', 'number', { min: 0, total: true }),
          col('Reorder level', 'number', { min: 0 }),
          col('Cost price', 'currency', { total: false }),
          col('Stock value', 'formula', { formula: '=[In stock]*[Cost price]', total: true }),
          col('Needs reorder', 'formula', { formula: '=IF([In stock]<=[Reorder level],"Reorder","OK")' }),
          col('Photo', 'photo'),
        ]),
      ),
    ],
  },
  {
    id: 'sales',
    name: 'Daily sales register',
    emoji: '🧾',
    category: 'Business',
    description: 'Every sale with quantity, discount, GST and payment mode.',
    build: () => [
      withTotals(
        newSheet('Sales', [
          col('Date', 'date', { defaultValue: '=TODAY()' }),
          col('Invoice no.', 'text', { unique: true }),
          col('Customer', 'text', { remember: true }),
          col('Item', 'text', { required: true, remember: true }),
          col('Qty', 'number', { required: true, min: 0 }),
          col('Rate', 'currency', { required: true, remember: true, total: false }),
          col('Discount %', 'number', { min: 0, max: 100, defaultValue: 0 }),
          col('GST %', 'select', { options: GST_RATES, defaultValue: '18' }),
          col('Taxable value', 'formula', { formula: '=ROUND([Qty]*[Rate]*(1-[Discount %]/100),2)' }),
          col('GST amount', 'formula', { formula: '=ROUND([Taxable value]*[GST %]/100,2)' }),
          col('Total', 'formula', { formula: '=[Taxable value]+[GST amount]' }),
          col('Payment', 'select', { options: ['Cash', 'UPI', 'Card', 'Credit'], remember: true }),
        ]),
      ),
    ],
  },
  {
    id: 'expenses',
    name: 'Expense tracker with receipts',
    emoji: '💳',
    category: 'Personal',
    description: 'Expenses by category, each with its receipt photo as proof.',
    build: () => [
      withTotals(
        newSheet('Expenses', [
          col('Date', 'date', { defaultValue: '=TODAY()', required: true }),
          col('Description', 'text', { required: true }),
          col('Category', 'select', { options: ['Food', 'Travel', 'Office', 'Utilities', 'Rent', 'Other'], remember: true }),
          col('Amount', 'currency', { required: true, min: 0 }),
          col('Paid via', 'select', { options: ['Cash', 'UPI', 'Card', 'Bank transfer'], remember: true }),
          col('Receipt', 'photo'),
        ]),
      ),
    ],
  },
  {
    id: 'attendance',
    name: 'Class attendance',
    emoji: '🎒',
    category: 'Education',
    description: 'Students, roll numbers and daily present/absent marks.',
    build: () => [
      newSheet('Attendance', [
        col('Roll no.', 'number', { unique: true, required: true }),
        col('Student', 'text', { required: true }),
        col('Date', 'date', { defaultValue: '=TODAY()' }),
        col('Present', 'checkbox', { defaultValue: true }),
        col('Remarks', 'text'),
      ]),
    ],
  },
  {
    id: 'marks',
    name: 'Student marks sheet',
    emoji: '📝',
    category: 'Education',
    description: 'Marks per subject with automatic totals, percentage and result.',
    build: () => [
      newSheet('Marks', [
        col('Roll no.', 'number', { unique: true }),
        col('Student', 'text', { required: true }),
        col('Maths', 'number', { min: 0, max: 100 }),
        col('Science', 'number', { min: 0, max: 100 }),
        col('English', 'number', { min: 0, max: 100 }),
        col('Total', 'formula', { formula: '=[Maths]+[Science]+[English]' }),
        col('Percentage', 'formula', { formula: '=ROUND([Total]/3,1)' }),
        col('Result', 'formula', { formula: '=IF(AND([Maths]>=35,[Science]>=35,[English]>=35),"Pass","Needs support")' }),
      ]),
    ],
  },
  {
    id: 'site-visit',
    name: 'Field visit report',
    emoji: '📍',
    category: 'Field work',
    description: 'Visits with location, contact, outcome, follow-up date and photo evidence.',
    build: () => [
      newSheet('Visits', [
        col('Date', 'date', { defaultValue: '=TODAY()' }),
        col('Site / customer', 'text', { required: true, remember: true }),
        col('Contact', 'phone'),
        col('Purpose', 'select', { options: ['Inspection', 'Sales', 'Delivery', 'Repair', 'Survey'] }),
        col('Outcome', 'longtext'),
        col('Follow-up on', 'date'),
        col('Evidence', 'photo'),
      ]),
    ],
  },
  {
    id: 'orders',
    name: 'Customer orders',
    emoji: '🛍️',
    category: 'Business',
    description: 'Orders, delivery status and balances due.',
    build: () => [
      withTotals(
        newSheet('Orders', [
          col('Order date', 'date', { defaultValue: '=TODAY()' }),
          col('Customer', 'text', { required: true, remember: true }),
          col('Phone', 'phone'),
          col('Item', 'text', { required: true }),
          col('Amount', 'currency', { required: true }),
          col('Advance paid', 'currency', { defaultValue: 0 }),
          col('Balance', 'formula', { formula: '=[Amount]-[Advance paid]' }),
          col('Deliver by', 'date'),
          col('Status', 'select', { options: ['New', 'In progress', 'Ready', 'Delivered', 'Cancelled'], defaultValue: 'New' }),
        ]),
      ),
    ],
  },
  {
    id: 'gst-bill',
    name: 'GST bill items',
    emoji: '🧮',
    category: 'Business',
    description: 'Items with HSN code, GST and totals. Tick the items and choose “Make a bill” for a PDF invoice with a UPI QR.',
    build: () => [
      withTotals(
        newSheet('Bill items', [
          col('Bill no.', 'text'),
          col('Date', 'date', { defaultValue: '=TODAY()', required: true }),
          col('Customer', 'text', { remember: true }),
          col('Customer phone', 'phone'),
          col('Customer GSTIN', 'text', { remember: true }),
          col('Item', 'text', { required: true, remember: true }),
          col('HSN / SAC', 'text', { remember: true }),
          col('Qty', 'number', { required: true, min: 0 }),
          col('Unit', 'select', { options: ['Nos', 'Kg', 'Litre', 'Metre', 'Box', 'Hour'], remember: true }),
          col('Rate', 'currency', { required: true, min: 0, remember: true, total: false }),
          col('Discount %', 'number', { min: 0, max: 100, defaultValue: 0 }),
          col('GST %', 'select', { options: GST_RATES, defaultValue: '18' }),
          col('Taxable value', 'formula', { formula: '=ROUND([Qty]*[Rate]*(1-[Discount %]/100),2)' }),
          col('GST amount', 'formula', { formula: '=ROUND([Taxable value]*[GST %]/100,2)' }),
          col('Total', 'formula', { formula: '=[Taxable value]+[GST amount]' }),
        ]),
      ),
    ],
  },
  {
    id: 'khata',
    name: 'Khata (credit book)',
    emoji: '📒',
    category: 'Retail',
    description: 'Goods given on credit, payments received, what is still owed and when it is due.',
    build: () => [
      withTotals(
        newSheet('Khata', [
          col('Date', 'date', { defaultValue: '=TODAY()', required: true }),
          col('Customer', 'text', { required: true, remember: true }),
          col('Phone', 'phone', { remember: true }),
          col('Details', 'text'),
          col('Credit given', 'currency', { min: 0, defaultValue: 0 }),
          col('Payment received', 'currency', { min: 0, defaultValue: 0 }),
          col('Balance', 'formula', { formula: '=[Credit given]-[Payment received]' }),
          col('Due date', 'date'),
          col('Settled', 'checkbox'),
        ]),
      ),
    ],
  },
  {
    id: 'salary',
    name: 'Staff salary register',
    emoji: '👥',
    category: 'Business',
    description: 'Monthly pay from days worked, overtime and advances.',
    build: () => [
      withTotals(
        newSheet('Salary', [
          col('Month', 'date', { defaultValue: '=TODAY()', hint: 'Any day in the month' }),
          col('Employee', 'text', { required: true, remember: true }),
          col('Monthly pay', 'currency', { required: true, min: 0, remember: true, total: false }),
          col('Days in month', 'number', { required: true, min: 28, max: 31, defaultValue: 30, total: false }),
          col('Days worked', 'number', { required: true, min: 0, max: 31, total: false }),
          col('Overtime', 'currency', { min: 0, defaultValue: 0 }),
          col('Advance taken', 'currency', { min: 0, defaultValue: 0 }),
          col('Net pay', 'formula', { formula: '=ROUND([Monthly pay]/[Days in month]*[Days worked]+[Overtime]-[Advance taken],2)' }),
          col('Paid via', 'select', { options: ['Cash', 'UPI', 'Bank transfer'], remember: true }),
          col('Paid', 'checkbox'),
        ]),
      ),
    ],
  },
  {
    id: 'budget',
    name: 'Monthly budget',
    emoji: '🏠',
    category: 'Personal',
    description: 'Planned against actual, with what is left in each category.',
    build: () => [
      withTotals(
        newSheet('Budget', [
          col('Month', 'date', { defaultValue: '=TODAY()', hint: 'Any day in the month' }),
          col('Category', 'select', { options: ['Rent', 'Groceries', 'Electricity', 'Phone and internet', 'Travel', 'School', 'Health', 'Savings', 'Other'], required: true }),
          col('Planned', 'currency', { required: true, min: 0 }),
          col('Actual', 'currency', { min: 0, defaultValue: 0 }),
          col('Left', 'formula', { formula: '=[Planned]-[Actual]' }),
          col('Status', 'formula', { formula: '=IF([Actual]>[Planned],"Over budget","OK")' }),
          col('Notes', 'text'),
        ]),
      ),
    ],
  },
]
