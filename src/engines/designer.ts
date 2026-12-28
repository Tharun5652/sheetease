// The sheet designer: turns "create an Excel for the damage report, serial number product photo"
// into exactly those columns, with the right kinds, choices and calculations, and then changes the
// design when asked ("add price after product", "remove photo", "status choices are new, sent").
// It is a dictionary of everyday column names and purposes plus a few rules. It runs on the device.
import type { Column, FieldType } from '@/types'
import { newColumn } from '@/database/repo'
import { detectLanguage, normalise } from '@/ai/lexicon'
import { levenshtein } from './doctor'
import { isRowNumber } from './formula'
import { GLOSSARY } from './glossary'

export interface Design {
  name: string
  columns: Column[]
  /** Which purpose was recognised, e.g. "damage". */
  purpose?: string
  /** Columns people usually add for this purpose that were not asked for. */
  suggestions: string[]
  /** Words that look like a column but were not recognised. They can be added as they are. */
  unsure: string[]
  /** Empty records to start with, when a number was asked for. */
  rows: number
  /** How many columns the person named. */
  asked: number
  /** What was worked out without being asked, in plain words. */
  notes: string[]
}

// ---------------- the dictionary ----------------
// Label | kind | other ways to say it | choices. The first one that matches the longest phrase wins.
const FIELD_LINES = `
Serial number|serial|s no,s. no,s.no,sr no,sl no,si no,serial no,serial,serial numbers,sno,slno,srno,sl. no,sr. no,row number,index number,kram sankhya,krama sankhye
Product serial number|text|product serial number,device serial number,machine serial number,imei,imei number
Date|date|dates,dated,day,tareekh,tarikh,dinanka
Time|text|timing
Due date|date|deadline,last date,due by,due on
Order date|date|date of order
Delivery date|date|date of delivery,delivered on
Expiry date|date|expiry,expiration date,exp date,best before
Purchase date|date|date of purchase,bought on
Manufacturing date|date|mfg date,date of manufacture
Joining date|date|date of joining,doj
Date of birth|date|dob,birth date,birthday
Start date|date|from date,starting date
End date|date|to date,ending date,finish date
Check-in|date|check in,check in date,checkin
Check-out|date|check out,check out date,checkout
Warranty until|date|warranty,warranty date,warranty expiry,guarantee,warranty end date
Service date|date|last service,serviced on
Next service|date|next service date,service due
Reminder date|date|follow up date,follow-up date,next follow up,follow up
Product|text|products,product name,name of product,goods,merchandise,samaan,saman
Item|text|items,item name,name of item,article,vastu
Particulars|text|particular
Material|text|materials,material name,raw material
Brand|text|brand name,company brand
Model|text|model number,model no,model name
Size|text|sizes,dimension,dimensions
Colour|text|color,colours,colors,shade
Batch number|text|batch,batch no,lot number,lot
Barcode|barcode|bar code,sku,qr code,product code,item code,upc,ean,scan code
HSN code|text|hsn,hsn/sac,sac,hsn number
Category|select|categories,product category,group|General,Other
Quantity|number|qty,quantities,number of items,number of pieces,no of pieces,pieces,pcs,nos,units,count,sankhya,pramana
Unit|select|unit of measure,uom,measure|Piece,Kg,Litre,Box,Packet
Weight|number|weight in kg,weight kg,kg
Price|currency|unit price,rate,rates,mrp,price per unit,price each,cost per unit,keemat,kimat,daam,bele,selling rate
Cost|currency|
Cost price|currency|purchase price,buying price,cost rate,buying rate
Estimate|currency|estimated cost,estimated amount,quote amount
Selling price|currency|sale price,sales price,sell price
Discount %|number|discount,discount percent,discount percentage
GST %|gst|gst,gst rate,gst percent,tax,tax rate,gst percentage
Amount|currency|amt,amounts,value,money,rakam,raashi,motta
Total|total|total amount,grand total,total price,total cost,total value,net amount,sum
Total loss|total|loss,loss amount,loss value,damage value,damage amount,damage cost
Profit|profit|margin,profit amount
Advance|currency|advance paid,deposit,advance amount
Paid|currency|paid amount,amount paid,received amount,amount received
Balance|balance|balance amount,pending amount,amount due,due amount,baki,baaki,outstanding
Expense|text|expense name,spent on
Income|currency|earning,earnings
Budget|currency|budget amount,planned amount
Salary|currency|monthly salary,wages,wage,basic pay,basic salary,basic
Allowance|currency|allowances,bonus
Deduction|currency|deductions
Fees|currency|fee,fee amount
Rent|currency|rent amount,monthly rent
Interest %|number|interest,interest rate
EMI|currency|instalment,installment
Opening stock|number|opening,opening balance stock,opening quantity
Received|number|stock in,quantity received,received quantity,inward,purchased quantity
Sold|number|stock out,quantity sold,sold quantity,outward
In stock|stock|stock,closing stock,current stock,available stock,stock left,stock in hand,balance stock,remaining stock
Reorder level|number|minimum stock,low stock level,min stock,reorder point
Damage reason|select|reason of damage,reason for damage,damage type,type of damage,cause of damage,damage cause,damage|Packaging damaged,Broken,Expired,Water damage,Customer return,Other
Reason|select|reasons,cause,return reason|Damaged,Expired,Wrong item,Other
Condition|select|item condition,state of item|New,Good,Fair,Poor
Severity|select|damage level|Low,Medium,High
Action taken|select|action,resolution|Replaced,Repaired,Returned to supplier,Written off
Status|select|current status,stage,progress,order status,sthiti|New,In progress,Done
Priority|select|importance,urgency|High,Medium,Low
Payment mode|select|payment method,mode of payment,payment type,paid by,paid via,payment|Cash,UPI,Card,Bank transfer,Credit
Payment status|select|paid or not,paid or unpaid,paid unpaid,payment done|Paid,Part paid,Unpaid
Photo|photo|photos,image,images,picture,pictures,pic,pics,photo image,image photo,snapshot,snap,foto,chitra,tasveer,attachment photo
Receipt photo|photo|bill photo,photo of bill,receipt,receipt image,bill image,invoice photo
Before photo|photo|photo before,before image,before picture
After photo|photo|photo after,after image,after picture
ID proof photo|photo|id proof,aadhaar photo,id photo,identity proof
Name|text|names,full name,person name,person,naam,hesaru
Customer|text|customer name,client,client name,buyer,buyer name,party,party name,grahak
Supplier|text|supplier name,vendor,vendor name,seller,distributor,dealer
Employee|text|employee name,staff,staff name,worker,worker name
Student|text|student name,name of student,pupil
Patient|text|patient name
Guest|text|guest name,guests
Visitor|text|visitor name
Driver|text|driver name
Tenant|text|tenant name
Member|text|member name,members
Parent|text|parent name,father name,guardian name,mother name
Teacher|text|teacher name,faculty,lecturer
Doctor|text|doctor name
Company|text|company name,firm,business name,organisation,organization
Shop|text|shop name,store name,store,branch,branch name,outlet
Recorded by|text|entered by,noted by,reported by,checked by,filled by,recorder
Approved by|text|approver,verified by
Assigned to|text|assignee,owner,responsible person,person responsible
Phone|phone|phone number,phone no,mobile,mobile number,mobile no,contact number,contact no,contact,whatsapp,whatsapp number,telephone,doorabhasha
Email|email|e-mail,mail id,email id,email address,mail
Address|longtext|full address,home address,delivery address,vilasa,pata
City|text|town,place,village
State|text|
Pincode|text|pin code,pin,postal code,zip
Location|text|site,site name,where,storage location,warehouse,godown,rack,shelf
GSTIN|text|gst number,gst no,gstin number
Aadhaar last 4 digits|text|aadhaar,aadhar,aadhaar number,aadhar number
Order number|text|order no,order id
Invoice number|text|invoice no,invoice,bill number,bill no,bill,voucher number
Tracking number|text|tracking id,tracking,awb,courier number
Employee ID|text|emp id,staff id,employee code,employee number
Roll number|text|roll no,register number,registration number,usn,admission number
Vehicle number|text|vehicle no,vehicle,car number,registration no,number plate,truck number
Room number|text|room no,room,flat number,flat no,door number
Class|text|standard,section,grade level
Subject|text|subjects
Temperature|number|temp
Marks|number|mark,score,marks obtained,scored
Maximum marks|number|max marks,out of,total marks
Percentage|percent|percent,marks percentage
Grade|select|grades|A,B,C,D,E
Present|select|attendance,present or absent,present absent,attendance status|Present,Absent,Late,Leave
In time|text|time in,entry time,login time,arrival time
Out time|text|time out,exit time,logout time
Hours|number|hours worked,working hours,no of hours
Days|number|number of days,no of days,working days
Distance (km)|number|distance,km,kilometres,kilometers
Odometer|number|odometer reading,meter reading,km reading
Fuel (litres)|number|fuel,petrol,diesel
Age|number|age in years
Gender|select|sex|Female,Male,Other
Blood group|select|blood type|A+,A-,B+,B-,O+,O-,AB+,AB-
Medicine|text|medicines,medicine name,tablet
Dosage|text|dose
Symptoms|longtext|symptom,complaint details
Task|text|tasks,task name,work,activity,to do,todo,job
Project|text|project name
Complaint|longtext|complaint description,issue,problem,fault
Machine|text|machine name,equipment,equipment name
Asset|text|asset name,assets
Purpose|text|purpose of visit
Description|longtext|details,detail,info,information,vivara
Notes|longtext|note,remarks,remark,comments,comment,tippani,shara
Feedback|longtext|review,customer feedback
Rating|number|ratings,stars
Link|text|url,website,web link
Signature|text|sign
Done|checkbox|completed,finished,yes or no,yes no,tick,checkbox
`
interface Field { label: string; kind: string; options?: string[]; say: string[] }
const FIELDS: Field[] = FIELD_LINES.trim().split('\n').map((l) => {
  const [label, kind, say, options] = l.split('|')
  return { label, kind, options: options?.split(','), say: [label.toLowerCase(), ...say.split(',').filter(Boolean)] }
})
/** Names people use on purpose: the column keeps their word ("Rate", "Client") instead of ours ("Price", "Customer"). */
const KEEP = new Set('rate,mrp,unit price,client,buyer,party,vendor,seller,dealer,distributor,staff,worker,mobile number,whatsapp number,contact number,remarks,comments,total amount,grand total,total price,total cost,net amount,loss,problem,issue,fault,site,branch,store,bill number,voucher number,bill photo,wages,fee,deposit,book name,colour,equipment,model number,batch number,father name,mother name,guardian name,faculty,lecturer,village,town,rack,warehouse,godown,material,article,description'.split(','))
const keeps = (say: string) => KEEP.has(say) || / name$/.test(say)
const byLabel = new Map(FIELDS.map((f) => [f.label.toLowerCase(), f]))

/** Phrase (as words) → field. Hindi and Kannada headings come from the translator's glossary. */
let phraseMap: Map<string, Field> | null = null
let longest = 1
let vocab = new Set<string>()
const words = (s: string) => s.toLowerCase().replace(/[’']/g, '').split(/[^\p{L}\p{M}\p{N}%+-]+/u).filter(Boolean)
function phrases() {
  if (phraseMap) return phraseMap
  const m = new Map<string, Field>()
  const add = (say: string, f: Field) => { const k = words(say).join(' '); if (k && !m.has(k)) m.set(k, f) }
  for (const f of FIELDS) add(f.label, f)
  for (const f of FIELDS) for (const s of f.say) add(s, f)
  // "customers name", "members name": people often add the s.
  for (const f of FIELDS) for (const s of f.say) if (/^\w+ name$/.test(s)) add(s.replace(' name', 's name'), f)
  for (const [en, hi, kn] of GLOSSARY) { const f = m.get(words(en).join(' ')); if (f) { add(hi, f); add(kn, f) } }
  longest = Math.max(...[...m.keys()].map((k) => k.split(' ').length))
  vocab = new Set([...m.keys()].flatMap((k) => k.split(' ')))
  phraseMap = m
  return m
}

// ---------------- purposes ----------------
interface Purpose { id: string; name: string; re: RegExp; fields: string[]; key: string; template?: string }
const P = (id: string, name: string, re: RegExp, fields: string, template?: string): Purpose => { const f = fields.split(','); return { id, name, re, fields: f, key: f.find((x) => ['text', 'longtext'].includes(byLabel.get(x.toLowerCase())?.kind ?? '')) ?? 'Name', template } }
const PURPOSES: Purpose[] = [
  P('damage', 'Damage report', /\b(damaged?|damages|broken|breakage)(\s+(stock|goods|items?|products?))?(\s+(report|register|list|sheet|record|entry|log))?\b/i, 'Serial number,Date,Product,Quantity,Price,Total loss,Damage reason,Photo,Recorded by', 'damaged-stock'),
  P('quotation', 'Quotation', /\b(quotations?|estimate|quote)\b/i, 'Serial number,Item,Quantity,Unit,Price,GST %,Total'),
  P('invoice', 'GST bill items', /\b(gst\s+)?(invoices?|billing|bill book|bill list|gst bills?|bill sheet)\b/i, 'Date,Invoice number,Customer,Item,HSN code,Quantity,Price,GST %,Total,Payment status', 'gst-bill'),
  P('purchase', 'Purchase register', /\bpurchases?(\s+(report|register|list|sheet|record|order|orders))?\b/i, 'Serial number,Date,Supplier,Item,Quantity,Price,Total,Invoice number,Payment status'),
  P('attendance', 'Attendance', /\battendance(\s+(report|register|list|sheet|record))?\b/i, 'Date,Name,Present,In time,Out time,Notes', 'attendance'),
  P('salary', 'Salary sheet', /\b(salary|payroll|wages)(\s+(report|register|list|sheet|record|slip))?\b/i, 'Employee,Days,Salary,Allowance,Deduction,Payment status'),
  P('marks', 'Marks sheet', /\b(marks?|result|exam|grade)\s*(report|register|list|sheet|card|record|book)\b|\bmarksheet\b/i, 'Roll number,Student,Subject,Marks,Maximum marks,Percentage,Grade', 'marks'),
  P('fees', 'Fees register', /\bfees?(\s+(collection|report|register|list|sheet|record))\b/i, 'Roll number,Student,Class,Phone,Fees,Paid,Balance,Date'),
  P('students', 'Student list', /\bstudents?(\s+(details?|report|register|list|sheet|record|data))\b/i, 'Serial number,Student,Roll number,Class,Parent,Phone,Photo'),
  P('employees', 'Employee list', /\b(employees?|staff)(\s+(details?|report|register|list|sheet|record|data))\b/i, 'Serial number,Employee,Employee ID,Phone,Joining date,Salary,Photo'),
  P('stock', 'Stock register', /\b(inventory|stock|warehouse|godown)(\s+(report|register|list|sheet|record|management|tracker))?\b/i, 'Serial number,Product,Barcode,Opening stock,Received,Sold,In stock,Reorder level,Price', 'inventory'),
  P('sales', 'Sales report', /\b(daily |monthly |weekly )?(sales?|selling)(\s+(report|register|list|sheet|record|tracker|entry))?\b/i, 'Date,Customer,Product,Quantity,Price,Total,Payment mode', 'sales'),
  P('expenses', 'Expenses', /\b(daily |monthly |weekly )?(expenses?|spending|expenditure)(\s+(report|register|list|sheet|record|tracker))?\b/i, 'Date,Expense,Category,Amount,Payment mode,Receipt photo', 'expenses'),
  P('orders', 'Orders', /\b(orders?|bookings?)(\s+(report|register|list|sheet|record|tracker|book))?\b/i, 'Order number,Order date,Customer,Phone,Item,Quantity,Price,Total,Delivery date,Status', 'orders'),
  P('delivery', 'Delivery register', /\b(delivery|deliveries|courier|dispatch|transport)(\s+(report|register|list|sheet|record|tracker))?\b/i, 'Date,Customer,Address,Phone,Item,Driver,Vehicle number,Status,Photo'),
  P('returns', 'Returns register', /\b(returns?|returned (goods|items|products))(\s+(report|register|list|sheet|record))?\b/i, 'Serial number,Date,Customer,Product,Quantity,Reason,Amount,Action taken,Photo'),
  P('complaints', 'Complaints register', /\bcomplaints?(\s+(report|register|list|sheet|record|log|tracker))?\b|\b(issues?|maintenance|repairs?)\s+(report|register|list|sheet|record|log|tracker|request)\b/i, 'Serial number,Date,Name,Phone,Complaint,Priority,Assigned to,Status,Photo'),
  P('vehicle', 'Vehicle log', /\b(vehicle|car|bike|truck|fuel|trip)\s+(service|log|report|register|record|sheet|expenses?)(\s+(report|log|sheet|register))?\b/i, 'Date,Vehicle number,Driver,Odometer,Fuel (litres),Amount,Notes,Receipt photo'),
  P('visitors', 'Visitor register', /\bvisitors?(\s+(report|register|list|sheet|record|log|book))?\b/i, 'Date,Visitor,Phone,Purpose,In time,Out time,Photo'),
  P('assets', 'Asset register', /\b(assets?|equipment|machinery)(\s+(report|register|list|sheet|record|tracker))?\b/i, 'Serial number,Asset,Product serial number,Purchase date,Cost price,Warranty until,Location,Condition,Photo'),
  P('rent', 'Rent register', /\b(rent|tenants?)(\s+(collection|report|register|list|sheet|record|tracker))\b/i, 'Tenant,Room number,Phone,Rent,Paid,Balance,Due date'),
  P('credit', 'Credit book', /\b(khata|udhaar|udhar|credit)(\s+(book|register|list|sheet|record))?\b/i, 'Date,Customer,Phone,Amount,Paid,Balance,Notes', 'khata'),
  P('tasks', 'Task list', /\b(tasks?|to ?do|project|work)\s*(report|register|list|sheet|record|tracker|plan)\b/i, 'Task,Assigned to,Priority,Due date,Status,Notes'),
  P('patients', 'Patient register', /\b(patients?|clinic|hospital)(\s+(details?|report|register|list|sheet|record))?\b/i, 'Date,Patient,Age,Gender,Phone,Symptoms,Medicine,Fees'),
  P('guests', 'Guest list', /\b(guests?|invitation|wedding|event)(\s+(details?|register|list|sheet|record))\b/i, 'Guest,Phone,Number of people,Status,Notes'),
  P('customers', 'Customer list', /\b(customers?|clients?|leads?|contacts?)(\s+(details?|report|register|list|sheet|record|data|book))\b/i, 'Name,Phone,Email,Address,Notes'),
  P('suppliers', 'Supplier list', /\b(suppliers?|vendors?)(\s+(details?|report|register|list|sheet|record|data))\b/i, 'Supplier,Phone,Email,GSTIN,Address,Notes'),
  P('products', 'Product list', /\b(products?|items?|price)\s+(report|register|list|sheet|record|catalogue|catalog)\b/i, 'Serial number,Product,Category,Barcode,Price,GST %,Photo'),
  P('visit', 'Site visit report', /\b(site|field)\s+(visit|inspection|survey)(\s+(report|register|sheet))?\b|\binspection(\s+(report|sheet))?\b/i, 'Date,Location,Name,Condition,Notes,Before photo,After photo', 'site-visit'),
]

const STOP = new Set('a an the for of with and or in on at my me i we us you our need needs want wants wanted create make makes build built give prepare generate please pls plz can could would will excel sheet sheets spreadsheet workbook file table tables column columns field fields heading headings like such as to that this it its should have has having also then all each every per new one some include including includes contain contains containing add put keep only just which where there is are be so using use called named report register list record records tracker log simple proper good nice exact full same etc bro hey hi hello sir help about from into by if when what how do does not no number name type kind entry entries data details row rows empty blank hai aur ke ka ki ko mein ye yeh madu beku mattu hagu chahiye banao do want apply monthly daily weekly yearly showing user users ek jisme jismein ho nange nanage mujhe muje ondh ondu mere mera meri nanna one need'.split(' '))
const PERSON = new Set('customer client supplier vendor student employee staff parent father mother guardian driver owner tenant patient guest visitor member teacher doctor manager buyer seller dealer contact emergency'.split(' '))
const ATTR: Record<string, FieldType> = { phone: 'phone', mobile: 'phone', whatsapp: 'phone', email: 'email', address: 'longtext', id: 'text', code: 'text', photo: 'photo', image: 'photo', signature: 'text', age: 'number', city: 'text', gstin: 'text' }

// ---------------- building columns ----------------
const cap = (s: string) => s.trim().replace(/\s+/g, ' ').replace(/^./, (c) => c.toUpperCase()).replace(/\b(id|gst|gstin|upi|emi|pan|ifsc|hsn|sku|qr|imei|mrp|usn|url|pdf|cgst|sgst|igst)\b/gi, (x) => x.toUpperCase())
const GUESS: [RegExp, FieldType][] = [
  [/\b(photo|picture|image|pic|selfie|screenshot)s?\b/i, 'photo'], [/\b(date|deadline|dob)\b/i, 'date'], [/\b(phone|mobile|whatsapp)\b/i, 'phone'], [/\be-?mail\b/i, 'email'],
  [/\b(price|cost|amount|charges?|fees?|salary|rent|budget|payment|expenses?|income|commission|tax|bill amount)\b/i, 'currency'],
  [/\b(qty|quantity|count|number of|no of|total|marks|score|age|hours|days|weight|height|length|width|km|litres?|percentage|percent|temperature|level)\b/i, 'number'],
  [/\b(barcode|qr|sku)\b/i, 'barcode'], [/\b(notes?|remarks?|comments?|description|details|address|feedback|message)\b/i, 'longtext'], [/\b(done|approved|received\?|yes\/no|completed)\b/i, 'checkbox'],
]
export const guessType = (name: string): FieldType => GUESS.find(([re]) => re.test(name))?.[1] ?? 'text'

function build(f: Field, label = f.label): Column {
  switch (f.kind) {
    case 'serial': return newColumn(label, 'formula', { formula: '=ROW()-1', total: false, width: 90 })
    case 'gst': return newColumn(label, 'select', { options: ['0', '5', '18', '40'] })
    case 'total': case 'profit': case 'balance': return newColumn(label, 'currency', { total: true })
    case 'stock': case 'percent': return newColumn(label, 'number')
    case 'date': return newColumn(label, 'date', /^date$/i.test(f.label) ? { defaultValue: '=TODAY()' } : {})
    case 'select': return newColumn(label, 'select', { options: [...(f.options ?? [])], remember: true })
    case 'number': return newColumn(label, 'number', /^(Quantity|Days|Hours|Received|Sold)$/.test(f.label) ? { min: 0, total: true } : {})
    case 'currency': return newColumn(label, 'currency', /price|rate/i.test(f.label) ? { min: 0, total: false } : { total: true })
    default: return newColumn(label, f.kind as FieldType, /^(Product|Item|Customer|Supplier|Employee|Recorded by|Shop)$/.test(f.label) ? { remember: true } : {})
  }
}
/** A column by its everyday name: from the dictionary, or as written when it is not there. */
export function columnFor(name: string): Column {
  const f = phrases().get(words(name).join(' ')) ?? byLabel.get(name.trim().toLowerCase())
  if (f) return build(f, keeps(name.trim().toLowerCase()) ? cap(name) : f.label)
  const type = guessType(name)
  return newColumn(cap(name), type, type === 'number' || type === 'currency' ? { total: type === 'currency' } : {})
}

const find = (cols: Column[], re: RegExp, types: FieldType[] = ['number', 'currency', 'select', 'formula']) => cols.find((c) => re.test(c.name) && types.includes(c.type) && !isRowNumber(c))
/** Turn totals, balances, stock and percentages into calculations when their parts are there. Returns what it did. */
function connect(cols: Column[], notes: string[]): Column[] {
  const out = cols.map((c) => ({ ...c }))
  const qty = find(out, /^(quantity|qty|pieces|units)$/i, ['number'])
  const price = find(out, /^(price|unit price|rate|selling price|mrp|cost price|cost)$/i, ['currency'])
  const cost = find(out, /^cost( price)?$/i, ['currency'])
  const sell = find(out, /^selling price$/i, ['currency'])
  const disc = find(out, /^discount %$/i, ['number'])
  const gst = find(out, /^gst %$/i, ['select', 'number'])
  const calc = (c: Column, formula: string, why: string) => { c.type = 'formula'; c.formula = formula; delete c.options; delete c.min; c.total = !/%|percent/i.test(c.name); notes.push(`${c.name} is worked out for you: ${why}.`) }
  const plain = (re: RegExp) => out.find((c) => re.test(c.name) && c.type !== 'formula')
  if (qty && price) {
    const base = `[${qty.name}]*[${price.name}]${disc ? `*(1-[${disc.name}]/100)` : ''}`
    const t = plain(/^(total loss|loss|total|total amount|grand total|net amount|amount|total price|total cost|total value)$/i)
    const why = `${qty.name} × ${price.name}${disc ? ' less discount' : ''}${gst ? ' plus GST' : ''}`
    const f = gst ? `=${base}*(1+[${gst.name}]/100)` : `=${base}`
    if (t) calc(t, f, why)
    else if (!out.some((c) => c.type === 'formula' && /total|amount/i.test(c.name))) { const c = newColumn('Total', 'formula', { formula: f, total: true }); const at = Math.max(out.indexOf(qty), out.indexOf(price), disc ? out.indexOf(disc) : 0, gst ? out.indexOf(gst) : 0); out.splice(at + 1, 0, c); notes.push(`Added Total: ${why}.`) }
  }
  const profit = plain(/^profit$/i)
  if (profit && cost && sell) calc(profit, `=([${sell.name}]-[${cost.name}])${qty ? `*[${qty.name}]` : ''}`, `${sell.name} − ${cost.name}${qty ? ` × ${qty.name}` : ''}`)
  const bal = plain(/^balance$/i), paid = find(out, /^(paid|advance|deposit)$/i, ['currency'])
  const whole = find(out, /^(total|total amount|grand total|net amount|amount|fees?|rent|estimate|price|cost)$/i)
  if (bal && paid && whole && whole !== bal) calc(bal, `=[${whole.name}]-[${paid.name}]`, `${whole.name} − ${paid.name}`)
  const stock = plain(/^in stock$/i), open = find(out, /^opening stock$/i), got = find(out, /^received$/i), sold = find(out, /^sold$/i)
  if (stock && open && (got || sold)) calc(stock, `=[${open.name}]${got ? `+[${got.name}]` : ''}${sold ? `-[${sold.name}]` : ''}`, `${open.name}${got ? ` + ${got.name}` : ''}${sold ? ` − ${sold.name}` : ''}`)
  const pct = plain(/^percentage$/i), marks = find(out, /^marks$/i), max = find(out, /^maximum marks$/i)
  if (pct && marks && max) calc(pct, `=IF([${max.name}]>0,ROUND([${marks.name}]/[${max.name}]*100,1),"")`, `${marks.name} ÷ ${max.name}`)
  const sal = find(out, /^salary$/i, ['currency']), al = find(out, /^allowance$/i), ded = find(out, /^deduction$/i)
  if (sal && (al || ded) && !out.some((c) => /^net pay$/i.test(c.name))) { out.splice(Math.max(al ? out.indexOf(al) : 0, ded ? out.indexOf(ded) : 0) + 1, 0, newColumn('Net pay', 'formula', { formula: `=[${sal.name}]${al ? `+[${al.name}]` : ''}${ded ? `-[${ded.name}]` : ''}`, total: true })); notes.push('Added Net pay: salary plus allowance, less deduction.') }
  return out
}
const unique = (cols: Column[]) => cols.filter((c, i) => cols.findIndex((x) => x.name.toLowerCase() === c.name.toLowerCase()) === i)

// ---------------- reading the sentence ----------------
interface Hit { column: Column; at: number }
function fix(w: string): string {
  if (w.length < 5 || vocab.has(w) || STOP.has(w) || !/^[a-z]+$/.test(w)) return w
  const max = w.length >= 8 ? 2 : 1
  let best = w, bd = max + 1
  for (const v of vocab) if (v[0] === w[0] && Math.abs(v.length - w.length) <= max && v.length >= 4) { const d = levenshtein(v, w); if (d < bd) { bd = d; best = v } }
  return best
}
/** "photo of the damaged item" is a photo, "name of the farmer" is a farmer name. */
const turnOf = (t: string) => t.replace(/\b(photo|image|picture)s?\s+of\s+(?:the\s+|a\s+|my\s+)?(?:(before|after)\b)?(?:[a-z]+\s+){0,1}[a-z]+/gi, (_, w: string, side?: string) => (side ? `${side} ${w}` : w)).replace(/\b(name|date|number|time)\s+of\s+(?:the\s+|a\s+)?([a-z]+)\b/gi, '$2 $1')
const FILL = new Set(['the', 'a', 'an', 'their', 'its', 'my', 'of', 'also', 'column', 'columns', 'field', 'each', 'every', 'full'])
/**
 * One entry of a list, kept as the person wrote it when it is more than the dictionary knows:
 * "issued to", "issue date", "fabric colour code". Null when the dictionary covers it, or it is a run of several columns.
 */
function asWritten(part: string, hits: Hit[], left: string[]): Column | null {
  const all = words(part).filter((w) => !FILL.has(w))
  if (!all.length || all.length > 5) return null
  if (phrases().has(all.map(fix).join(' '))) return null
  const generic = /^(date|number|no|type|id|code|time|amount|name|status|details?|charges?|to|by|from|in|out)$/.test(all.at(-1)!)
  if (!left.length && !(all.length === 2 && generic) && !(hits.length === 1 && all.length > 1 && all.length <= 3 && all.some((w) => ['to', 'by', 'from', 'in', 'out', 'for'].includes(w)))) return null
  if (hits.length > 1 && all.length > 3) return null
  const name = cap(part.replace(/^(the|a|an|their|its|my|also)\s+/i, '').replace(/\s+(columns?|field)$/i, ''))
  const guess = guessType(name), last = hits.at(-1)?.column
  // The kind follows the last word ("return reason" is a reason); a plain word leaves it as text.
  if (guess !== 'text') return newColumn(name, guess, guess === 'currency' ? { total: true } : {})
  if (last && last.type !== 'formula' && !generic && hits.at(-1)!.at === words(part).length - 1) return newColumn(name, last.type, last.options ? { options: last.options } : {})
  return newColumn(name)
}

/** Finds every column named in a piece of text, longest phrase first, and the words it could not place. */
function scan(text: string): { hits: Hit[]; left: string[] } {
  const map = phrases()
  const raw = words(text)
  const w = raw.map(fix)
  const hits: Hit[] = [], left: string[] = []
  for (let i = 0; i < w.length;) {
    // "customer phone", "parent email": a person and one of their details are one column.
    if (PERSON.has(w[i]) && w[i + 1] && ATTR[w[i + 1]]) {
      const type = ATTR[w[i + 1]]
      hits.push({ column: newColumn(cap(`${w[i]} ${w[i + 1] === 'mobile' ? 'phone' : w[i + 1]}`), type), at: i })
      i += 2; if (w[i] === 'number' || w[i] === 'no') i++
      continue
    }
    let n = Math.min(longest, w.length - i), f: Field | undefined
    for (; n > 0; n--) { f = map.get(w.slice(i, i + n).join(' ')); if (f) break }
    if (f) {
      // Headings typed in Hindi or Kannada script stay in that script.
      const typed = raw.slice(i, i + n).join(' ')
      const col = build(f, /[^\x00-\x7F]/.test(typed) ? typed : keeps(w.slice(i, i + n).join(' ')) ? cap(w.slice(i, i + n).join(' ')) : f.label)
      hits.push({ column: col, at: i }); i += n; continue
    }
    if (!STOP.has(w[i]) && !/^\d+$/.test(w[i]) && w[i].length > 1) left.push(raw[i])
    i++
  }
  return { hits, left }
}

const LIST = /\b(?:with|having|columns?(?:\s+(?:are|like|as))?|fields?(?:\s+(?:are|like|as))?|headings?|including|includes?|contain(?:s|ing)?|should have|must have|like)\b\s*:?|:|(?<=\b(?:report|register|sheet|list|tracker|book|excel))\s*,/i
const TITLED = /\b(?:called|named|titled|name it|title it|call it)\s+(?:as\s+)?["“']?([^"”'\n,.;]{2,50}?)["”']?(?=\s+(?:with|having|and|for|columns?)\b|[,.;\n]|$)/i

/** Local words in English, for finding the purpose: the assistant's lexicon, then the translator's glossary. */
let local: Map<string, string> | null = null
function inEnglish(t: string) {
  local ??= new Map(GLOSSARY.flatMap(([en, hi, kn]) => [[hi, en], [kn, en]] as [string, string][]))
  return normalise(t.split(/\s+/).map((w) => local!.get(w.replace(/[,.:]+$/, '')) ?? w).join(' ')).toLowerCase()
}

/** Reads a request for a new sheet. */
export function designSheet(input: string): Design {
  phrases()
  let text = turnOf(input.replace(/\s+/g, ' ').trim().slice(0, 1500)).replace(/\b(list|details|register|records?|report)\s+of\s+(?:the\s+|my\s+|all\s+)?([a-z]+)\b/gi, '$2 $1')
  let title: string | undefined
  const tm = TITLED.exec(text)
  if (tm) { title = cap(tm[1]); text = text.replace(tm[0], ' ') }
  const rm = /\b(\d{1,3})\s+(?:empty |blank )?(?:rows?|records?|entries|lines)\b/i.exec(text)
  const rows = rm ? Math.min(500, Number(rm[1])) : 0
  if (rm) text = text.replace(rm[0], ' ')

  // The list of columns: after "with", "columns:" and so on, or whatever follows the purpose.
  const cut = LIST.exec(text)
  let head = '', list = text
  if (cut && cut.index > 0) { head = text.slice(0, cut.index); list = text.slice(cut.index + cut[0].length) } else if (cut) list = text.slice(cut[0].length)

  // What the sheet is about is said before the list. Without a "with", it is the first thing said or it
  // names a document ("sales report"), so "delivery" in a list of columns is not taken for a delivery register.
  // Purposes are written in English; local words are rewritten first ("ಹಾಜರಾತಿ ಹಾಳೆ" is "attendance sheet").
  const about = head || (cut ? '' : text)
  const english = detectLanguage(about) === 'en' ? about : inEnglish(about)
  const leads = (m: RegExpExecArray) => !!head || /\b(report|register|list|sheet|book|tracker|record|log|marksheet)\b/i.test(m[0]) || /\b(for|of)\s+(the\s+|my\s+|our\s+)?$/i.test(english.slice(0, m.index)) || scan(english.slice(0, m.index)).hits.length < 2
  const purposeAt = PURPOSES.map((p) => ({ p, m: p.re.exec(english) })).filter((x) => x.m && leads(x.m)).sort((a, b) => a.m!.index - b.m!.index || b.m![0].length - a.m![0].length)[0]
  const purpose = purposeAt?.p
  // What the sheet is about is not a column of its own ("damage report", "customer list").
  const dropPurpose = (s: string) => (purpose ? s.replace(purpose.re, ' , ') : s)
  const headScan = scan(dropPurpose(head).replace(/^.*?\b(?:for|of)\b/i, ' '))
  if (!head) list = dropPurpose(list)

  const cols: Column[] = [], unsure: string[] = []
  const parts = list.split(/[,;\n•|/]+|\band\b|\baur\b|\bmattu\b|\bhagu\b|&|\+|\s-\s|\.\s/i).map((x) => x.trim()).filter(Boolean)
  const many = parts.length > 2
  for (const part of parts) {
    const { hits, left } = scan(part)
    // In a real list each entry is one column; in a run of words only the known ones are.
    const own = cut || many ? asWritten(part, hits, left) : null
    if (own && (hits.length || cut || !purpose || cols.length)) cols.push(own)
    else { cols.push(...hits.map((h) => h.column)); unsure.push(...left) }
  }
  let named = unique(cols)
  const notes: string[] = []
  const asked = named.length
  const usual = purpose ? purpose.fields.map(columnFor) : []
  const generic = headScan.hits.map((h) => h.column).filter((c) => !named.some((x) => x.name === c.name))
  if (purpose && asked < 2) {
    // A purpose alone, or with one extra ("expenses with photo"): start from what that sheet usually has.
    named = unique([...usual, ...named])
  } else if (!asked && generic.length) named = unique(generic)
  else if (asked && !named.some((c) => c.type === 'text' && !/^(size|colour|color|unit|notes|recorded by|approved by|city|class)$/i.test(c.name)) && !(purpose === undefined && named.some((c) => ['longtext', 'barcode', 'phone', 'email', 'checkbox'].includes(c.type)))) {
    // Only numbers and dates were named: each record still needs something to be called.
    const key = purpose ? columnFor(purpose.key) : generic.find((c) => c.type === 'text') ?? columnFor('Item')
    named = unique([key, ...named]); notes.push(`Added ${key.name}, so each record has a name.`)
  }
  const first = named.find((c) => ['text', 'longtext'].includes(c.type) && !/notes|remarks|description|recorded|approved/i.test(c.name))
  if (first) first.required = true
  const columns = named.length ? connect(named, notes) : []
  if (columns.some(isRowNumber)) notes.push('Serial number counts 1, 2, 3 by itself.')
  const suggestions = usual.filter((c) => !columns.some((x) => x.name.toLowerCase() === c.name.toLowerCase())).map((c) => c.name).slice(0, 8)
  if (!title) {
    const from = words(head || text).filter((w) => !STOP.has(w))
    const when = /\b(daily|weekly|monthly|yearly)\b/i.exec(text)?.[1]
    title = purpose ? cap(`${when && !purpose.name.toLowerCase().includes(when.toLowerCase()) ? `${when} ` : ''}${when ? purpose.name.toLowerCase() : purpose.name}`) : head && from.length ? cap(from.slice(0, 5).join(' ')) : columns[0] ? `${columns.find((c) => c.type === 'text')?.name ?? columns[0].name} list` : 'New sheet'
  }
  return { name: title, columns, purpose: purpose?.id, suggestions, unsure: [...new Set(unsure)].slice(0, 6), rows, asked, notes }
}
/** The ready-made template for a purpose, when the person named no columns of their own. */
export const templateFor = (d: Design) => (d.asked === 0 ? PURPOSES.find((p) => p.id === d.purpose)?.template : undefined)

// ---------------- changing the design ----------------
export interface Altered { design: Design; did: string[]; problem?: string }
const TYPE_WORDS: [RegExp, FieldType][] = [
  [/\b(photo|image|picture)\b/i, 'photo'], [/\b(date|calendar)\b/i, 'date'], [/\b(currency|money|rupees?|price|amount)\b/i, 'currency'], [/\b(numbers?|numeric)\b/i, 'number'],
  [/\b(choices?|drop ?down|options?|select|list)\b/i, 'select'], [/\b(tick|check ?box|yes ?(?:or|\/)? ?no)\b/i, 'checkbox'], [/\b(phone|mobile)\b/i, 'phone'], [/\be-?mail\b/i, 'email'],
  [/\b(long text|notes?|paragraph)\b/i, 'longtext'], [/\b(barcode|qr)\b/i, 'barcode'], [/\b(text|words?|letters)\b/i, 'text'],
]
const TYPE_VOCAB = new Set('photo image picture photos date dates calendar currency money rupee rupees price amount number numbers numeric choice choices drop down dropdown option options select list tick check box checkbox yes or no phone mobile email e-mail mail long text note notes paragraph barcode qr word words letters a an column field type'.split(' '))
function pick(cols: Column[], name: string): Column | undefined {
  const n = words(name).filter((w) => !['the', 'a', 'an', 'column', 'columns', 'field', 'my', 'this', 'that', 'it'].includes(w)).map(fix).join(' ')
  if (!n) return undefined
  const same = cols.find((c) => words(c.name).join(' ') === n)
  if (same) return same
  const f = phrases().get(n)
  const canon = f && cols.find((c) => c.name.toLowerCase() === f.label.toLowerCase())
  if (canon) return canon
  return cols.find((c) => ` ${words(c.name).join(' ')} `.includes(` ${n} `)) ?? cols.find((c) => ` ${n} `.includes(` ${words(c.name).join(' ')} `)) ?? cols.find((c) => n.length >= 4 && levenshtein(c.name.toLowerCase(), n) <= 2)
}
const pickMany = (cols: Column[], text: string) => text.split(/,|\band\b|&|\+/i).map((x) => x.trim()).filter(Boolean).map((x) => ({ x, c: pick(cols, x) }))
const STEP = /\s*(?:;|\n|\.\s+|,?\s+(?:and\s+)?then\s+|,?\s*(?:\band\b\s+)?(?=\b(?:add|include|insert|remove|delete|drop|rename|move|call it|name it)\b))/i

/** Changes a design by one or more plain requests. Nothing is lost when a request is not understood. */
export function alterDesign(design: Design, input: string): Altered {
  phrases()
  let d: Design = { ...design, columns: design.columns.map((c) => ({ ...c })) }
  const did: string[] = []
  let problem: string | undefined
  const english = detectLanguage(input) === 'en' ? input : normalise(input).replace(/^(.+?)\s+(add|apply|remove|delete)(\s+do)?$/i, (_, a: string, v: string) => `${v === 'apply' ? 'add' : v} ${a}`)
  for (const step of english.trim().split(STEP).map((s) => s?.trim().replace(/^(please|also|can you|could you|now|and|i want to|i want|i need)\s+/i, '').replace(/[.!?]+$/, '')).filter(Boolean)) {
    const before = did.length
    let m: RegExpExecArray | null
    const cols = d.columns
    const missing = (x: string) => { problem = `There is no column called “${x.trim()}” here. The columns are ${cols.map((c) => c.name).join(', ')}.` }
    if ((m = /^(?:call it|name it|title(?: it| is)?|(?:change|set|make) the (?:title|name|sheet name|heading) (?:to|as)?|(?:sheet|workbook|file) name(?: is| should be)?|rename (?:the )?(?:sheet|workbook|file) (?:to|as))\s+["“']?(.+?)["”']?$/i.exec(step))) {
      d = { ...d, name: cap(m[1]) }; did.push(`Named it “${d.name}”`)
    } else if ((m = /^(?:remove|delete|drop|take out|no need (?:of|for)|don'?t (?:need|want)|do not (?:need|want)|without|not)\s+(?:the\s+)?(.+?)(?:\s+columns?)?$/i.exec(step)) || (m = /^(.+?)\s+(?:columns?\s+)?(?:(?:is|are)\s+)?(?:not\s+(?:needed|required|wanted|necessary|want)|remove|delete)$/i.exec(step))) {
      const gone = pickMany(cols, m[1])
      const ids = new Set(gone.flatMap((g) => (g.c ? [g.c.id] : [])))
      const bad = gone.find((g) => !g.c)
      if (bad) missing(bad.x)
      if (ids.size >= cols.length) problem = 'A sheet needs at least one column.'
      else if (ids.size) {
        const names = cols.filter((c) => ids.has(c.id)).map((c) => c.name)
        let rest = cols.filter((c) => !ids.has(c.id))
        // A calculation that lost one of its parts goes back to a value you type.
        rest = rest.map((c) => (c.type === 'formula' && names.some((n) => c.formula?.includes(`[${n}]`)) ? { ...c, type: 'currency' as const, formula: undefined } : c))
        d = { ...d, columns: rest, suggestions: [...new Set([...names, ...d.suggestions])].slice(0, 8) }
        did.push(`Removed ${names.join(', ')}`)
      }
    } else if ((m = /^(?:rename|change|replace)\s+(?:the\s+)?(.+?)\s+(?:column\s+)?(?:to|as|into|with)\s+["“']?(.+?)["”']?$/i.exec(step)) || (m = /^(?:call|make)\s+(?:the\s+)?(.+?)\s+(?:column\s+)?(?:as|into|a|an|required|compulsory|mandatory|unique|optional)(?:\s+(.+))?$/i.exec(step)) || ((m = /^(?:the\s+)?(.+?)\s+should\s+be\s+(?:called\s+|named\s+)?(.+)$/i.exec(step)) && !/choices|options/i.test(m[1]))) {
      const c = pick(cols, m[1])
      const flag = /\b(required|compulsory|mandatory|unique|optional)\b/i.exec(step)?.[1].toLowerCase()
      const to = m[2]?.trim() ?? ''
      const kind = !/^rename|^call/i.test(step) ? TYPE_WORDS.find(([re]) => re.test(to) && (/\b(with|of)\b/i.test(to) || words(to).every((w) => TYPE_VOCAB.has(w))))?.[1] : undefined
      if (!c) missing(m[1])
      else if (flag && !to.replace(/^(required|compulsory|mandatory|unique|optional).*$/i, '')) {
        d = { ...d, columns: cols.map((x) => (x.id === c.id ? { ...x, ...(flag === 'unique' ? { unique: true } : { required: flag !== 'optional' }) } : x)) }
        did.push(flag === 'unique' ? `${c.name} can’t repeat` : flag === 'optional' ? `${c.name} can be left empty` : `${c.name} must be filled in`)
      } else if (kind && kind !== c.type) {
        d = { ...d, columns: cols.map((x) => (x.id === c.id ? { ...x, type: kind, formula: undefined, options: kind === 'select' ? x.options ?? optionsIn(to) ?? ['Option 1', 'Option 2'] : undefined } : x)) }
        did.push(`${c.name} now holds ${KIND[kind]}`)
      } else if (to) {
        // "change serial number to IMEI": the new name may hold something else, so its kind comes along.
        const known = columnFor(to)
        const swap = isRowNumber(c) || (known.type !== 'text' && known.type !== 'formula' && c.type === 'text')
        const old = d
        d = rename(d, c, known.type === 'formula' ? known.name : cap(to), did)
        if (d === old) problem = `There is already a column called “${cap(to)}”.`
        else if (swap) d = { ...d, columns: d.columns.map((x) => (x.id === c.id ? { ...known, id: x.id, name: x.name } : x)) }
      }
    } else if ((m = /^(?:(?:the\s+)?(?:choices|options)\s+(?:for|of|in)\s+(.+?)\s*(?::|are|is|=|should be|to be)\s*(.+)|(?:set |change |make |add )?(?:the\s+)?(.+?)\s+(?:choices|options|drop ?down)\s*(?::|are|is|=|should be|to|as|with|of)\s*(.+))$/i.exec(step))) {
      const c = pick(cols, m[1] ?? m[3]), list = optionsIn(m[2] ?? m[4])
      if (!c && list) { const n = columnFor(m[1] ?? m[3]); d = { ...d, columns: [...cols, { ...n, type: 'select', formula: undefined, options: list }] }; did.push(`Added ${n.name} with ${list.join(', ')}`) }
      else if (c && list) { d = { ...d, columns: cols.map((x) => (x.id === c.id ? { ...x, type: 'select', formula: undefined, options: list } : x)) }; did.push(`${c.name} choices: ${list.join(', ')}`) }
    } else if ((m = /^(?:(?:move|put|bring|shift|keep|make)\s+)?(?:the\s+)?(.+?)\s+(?:column\s+)?(?:to\s+(?:the\s+)?|at\s+(?:the\s+)?|in\s+(?:the\s+)?)?(first|beginning|start|top|last|end|before|after|next to)\s*(.*)$/i.exec(step)) && pick(cols, m[1])) {
      const c = pick(cols, m[1])!
      const rest = cols.filter((x) => x.id !== c.id)
      const near = m[3] ? pick(rest, m[3]) : undefined
      if (/before|after|next/i.test(m[2]) && !near) missing(m[3] || '?')
      else {
        const at = /first|beginning|start|top/i.test(m[2]) ? 0 : /last|end/i.test(m[2]) ? rest.length : rest.indexOf(near!) + (/before/i.test(m[2]) ? 0 : 1)
        rest.splice(at, 0, c); d = { ...d, columns: rest }; did.push(`Moved ${c.name}`)
      }
    } else if ((m = /^(\d{1,3})\s+(?:empty |blank )?(?:rows|records|lines)$|^(?:add|give|with)\s+(\d{1,3})\s+(?:empty |blank )?(?:rows|records|lines)$/i.exec(step))) {
      d = { ...d, rows: Math.min(500, Number(m[1] ?? m[2])) }; did.push(`${d.rows} empty records to start with`)
    } else {
      m = /^(?:add|include|insert|put|give|need|want|also)?\s*(?:a |an |the |one |new |another )*(?:columns?\s+(?:for|called|named)\s+)?(.+?)(?:\s+columns?)?(?:\s+(?:(before|after|next to)\s+(?:the\s+)?(.+?)(?:\s+column)?|(?:at|in|to)\s+(?:the\s+)?(first|beginning|start|end|last)))?$/i.exec(step)
      const asks = /^(?:add|include|insert|put|give|need|want|also)\b|\b(add|jodo|haki)\b/i.test(step)
      const text = m?.[1] ?? step
      const items = text.split(/,|\band\b|&|\+/i).map((x) => x.trim()).filter(Boolean)
      const fresh: Column[] = []
      for (const item of items) {
        const { hits, left } = scan(turnOf(item))
        const own = asks ? asWritten(turnOf(item), hits, left) : null
        if (own) fresh.push(own)
        else if (hits.length) fresh.push(...hits.map((h) => h.column))
        else if (asks && words(item).length <= 5) fresh.push(newColumn(cap(item.replace(/^(a|an|the)\s+/i, '')), guessType(item)))
      }
      const add = unique(fresh).filter((c) => !cols.some((x) => x.name.toLowerCase() === c.name.toLowerCase()))
      if (fresh.length && !add.length) problem = `${fresh.map((c) => c.name).join(', ')} is already there.`
      else if (add.length) {
        const near = m?.[3] ? pick(cols, m[3]) : undefined
        if (m?.[3] && !near) missing(m[3])
        const at = near ? cols.indexOf(near) + (/before/i.test(m![2]) ? 0 : 1) : /first|beginning|start/i.test(m?.[4] ?? '') ? 0 : cols.length
        const next = [...cols]; next.splice(at, 0, ...add)
        const notes: string[] = []
        d = { ...d, columns: connect(next, notes), suggestions: d.suggestions.filter((s) => !add.some((c) => c.name === s)), unsure: d.unsure.filter((u) => !add.some((c) => c.name.toLowerCase() === u.toLowerCase())) }
        did.push(`Added ${add.map((c) => c.name).join(', ')}`, ...notes)
      }
    }
    if (did.length === before && !problem) problem = `I didn’t understand “${step}”. Try “add price after product”, “remove photo”, “rename product to toy name” or “status choices are new, sent, done”.`
  }
  return { design: d, did, problem }
}
export const KIND: Record<FieldType, string> = { text: 'text', longtext: 'long text', number: 'numbers', currency: 'money', date: 'dates', select: 'a choice from a list', checkbox: 'yes or no', photo: 'photos', barcode: 'barcodes', formula: 'a calculation', phone: 'phone numbers', email: 'email addresses' }
function optionsIn(s: string): string[] | undefined {
  const list = s.replace(/^.*?\b(?:with|of|like|:)\s+/i, '').split(/,|\/|\bor\b|\band\b|\|/i).map((x) => cap(x.replace(/["“”']/g, ''))).filter((x) => x && x.length <= 40)
  return list.length >= 2 ? [...new Set(list)] : undefined
}
function rename(d: Design, c: Column, name: string, did: string[]): Design {
  if (d.columns.some((x) => x.id !== c.id && x.name.toLowerCase() === name.toLowerCase())) return d
  did.push(`Renamed ${c.name} to ${name}`)
  return renameColumn(d, c.id, name)
}
/** Renames a column and every calculation that uses it. */
export function renameColumn(d: Design, id: string, name: string): Design {
  const old = d.columns.find((c) => c.id === id)?.name
  return { ...d, columns: d.columns.map((c) => (c.id === id ? { ...c, name } : c.formula && old ? { ...c, formula: c.formula.split(`[${old}]`).join(`[${name}]`) } : c)) }
}

/** Example values for the preview, so people see what each column is for. Never saved. */
export function sampleValue(c: Column, row: number): string {
  if (isRowNumber(c)) return String(row + 1)
  const pickOf = (l: string[]) => l[row % l.length]
  switch (c.type) {
    case 'photo': return '📷'
    case 'date': return pickOf(['28 Dec 2026', '29 Dec 2026'])
    case 'number': return pickOf(['2', '5'])
    case 'currency': return pickOf(['₹250', '₹499'])
    case 'phone': return '98••• •••10'
    case 'email': return 'name@example.com'
    case 'barcode': return '8901234567890'
    case 'checkbox': return pickOf(['Yes', 'No'])
    case 'select': return c.options?.[row % (c.options.length || 1)] ?? '—'
    case 'formula': return 'calculated'
    default: return /product|item|material/i.test(c.name) ? pickOf(['Teddy bear', 'Notebook']) : /name|customer|by|employee|student|guest|person|member/i.test(c.name) ? pickOf(['Asha', 'Ravi']) : '…'
  }
}
