// Built-in English ↔ Hindi ↔ Kannada glossary for spreadsheet words: column headings, statuses,
// units, months and common shop, school and office terms. Used by the Excel Translator (instant,
// offline) and for localising template headings. Entries are [English, Hindi, Kannada].
export type Lang = 'en' | 'hi' | 'kn'

export const GLOSSARY: [string, string, string][] = [
  // Headings
  ['Date', 'तारीख़', 'ದಿನಾಂಕ'], ['Time', 'समय', 'ಸಮಯ'], ['Day', 'दिन', 'ದಿನ'], ['Month', 'महीना', 'ತಿಂಗಳು'], ['Year', 'वर्ष', 'ವರ್ಷ'], ['Week', 'सप्ताह', 'ವಾರ'],
  ['Name', 'नाम', 'ಹೆಸರು'], ['Full name', 'पूरा नाम', 'ಪೂರ್ಣ ಹೆಸರು'], ['Item', 'वस्तु', 'ವಸ್ತು'], ['Items', 'वस्तुएँ', 'ವಸ್ತುಗಳು'], ['Product', 'उत्पाद', 'ಉತ್ಪನ್ನ'], ['Products', 'उत्पाद', 'ಉತ್ಪನ್ನಗಳು'],
  ['Quantity', 'मात्रा', 'ಪ್ರಮಾಣ'], ['Qty', 'मात्रा', 'ಪ್ರಮಾಣ'], ['Price', 'कीमत', 'ಬೆಲೆ'], ['Unit price', 'इकाई मूल्य', 'ಘಟಕ ಬೆಲೆ'], ['Rate', 'दर', 'ದರ'], ['Amount', 'राशि', 'ಮೊತ್ತ'],
  ['Total', 'कुल', 'ಒಟ್ಟು'], ['Grand total', 'कुल योग', 'ಒಟ್ಟು ಮೊತ್ತ'], ['Subtotal', 'उप-योग', 'ಉಪ ಮೊತ್ತ'], ['Discount', 'छूट', 'ರಿಯಾಯಿತಿ'], ['Tax', 'कर', 'ತೆರಿಗೆ'], ['GST', 'जीएसटी', 'ಜಿಎಸ್‌ಟಿ'],
  ['Balance', 'शेष', 'ಬಾಕಿ'], ['Due', 'देय', 'ಬಾಕಿ ಇರುವ'], ['Due date', 'देय तिथि', 'ಪಾವತಿ ದಿನಾಂಕ'], ['Paid', 'भुगतान हुआ', 'ಪಾವತಿಸಲಾಗಿದೆ'], ['Unpaid', 'भुगतान बाकी', 'ಪಾವತಿಸಿಲ್ಲ'], ['Payment', 'भुगतान', 'ಪಾವತಿ'],
  ['Payment mode', 'भुगतान का तरीका', 'ಪಾವತಿ ವಿಧಾನ'], ['Cash', 'नकद', 'ನಗದು'], ['UPI', 'यूपीआई', 'ಯುಪಿಐ'], ['Card', 'कार्ड', 'ಕಾರ್ಡ್'], ['Credit', 'उधार', 'ಸಾಲ'], ['Bank transfer', 'बैंक ट्रांसफ़र', 'ಬ್ಯಾಂಕ್ ವರ್ಗಾವಣೆ'],
  ['Customer', 'ग्राहक', 'ಗ್ರಾಹಕ'], ['Customer name', 'ग्राहक का नाम', 'ಗ್ರಾಹಕರ ಹೆಸರು'], ['Supplier', 'आपूर्तिकर्ता', 'ಪೂರೈಕೆದಾರ'], ['Vendor', 'विक्रेता', 'ಮಾರಾಟಗಾರ'], ['Party', 'पार्टी', 'ಪಕ್ಷ'],
  ['Phone', 'फ़ोन', 'ಫೋನ್'], ['Mobile', 'मोबाइल', 'ಮೊಬೈಲ್'], ['Phone number', 'फ़ोन नंबर', 'ಫೋನ್ ಸಂಖ್ಯೆ'], ['Email', 'ईमेल', 'ಇಮೇಲ್'], ['Address', 'पता', 'ವಿಳಾಸ'], ['City', 'शहर', 'ನಗರ'],
  ['State', 'राज्य', 'ರಾಜ್ಯ'], ['Village', 'गाँव', 'ಗ್ರಾಮ'], ['District', 'ज़िला', 'ಜಿಲ್ಲೆ'], ['Pincode', 'पिनकोड', 'ಪಿನ್‌ಕೋಡ್'],
  ['Status', 'स्थिति', 'ಸ್ಥಿತಿ'], ['Notes', 'टिप्पणी', 'ಟಿಪ್ಪಣಿಗಳು'], ['Note', 'टिप्पणी', 'ಟಿಪ್ಪಣಿ'], ['Remarks', 'टिप्पणियाँ', 'ಷರಾ'], ['Description', 'विवरण', 'ವಿವರಣೆ'], ['Details', 'विवरण', 'ವಿವರಗಳು'],
  ['Category', 'श्रेणी', 'ವರ್ಗ'], ['Type', 'प्रकार', 'ಪ್ರಕಾರ'], ['Reason', 'कारण', 'ಕಾರಣ'], ['Photo', 'फ़ोटो', 'ಫೋಟೋ'], ['Barcode', 'बारकोड', 'ಬಾರ್‌ಕೋಡ್'], ['Code', 'कोड', 'ಕೋಡ್'],
  ['Invoice', 'चालान', 'ಇನ್‌ವಾಯ್ಸ್'], ['Invoice number', 'चालान संख्या', 'ಇನ್‌ವಾಯ್ಸ್ ಸಂಖ್ಯೆ'], ['Bill', 'बिल', 'ಬಿಲ್'], ['Bill number', 'बिल नंबर', 'ಬಿಲ್ ಸಂಖ್ಯೆ'], ['Receipt', 'रसीद', 'ರಸೀದಿ'], ['Order', 'ऑर्डर', 'ಆರ್ಡರ್'],
  ['Stock', 'स्टॉक', 'ದಾಸ್ತಾನು'], ['Opening stock', 'आरंभिक स्टॉक', 'ಆರಂಭಿಕ ದಾಸ್ತಾನು'], ['Closing stock', 'अंतिम स्टॉक', 'ಅಂತಿಮ ದಾಸ್ತಾನು'], ['In stock', 'स्टॉक में', 'ದಾಸ್ತಾನಿನಲ್ಲಿದೆ'], ['Out of stock', 'स्टॉक खत्म', 'ದಾಸ್ತಾನು ಮುಗಿದಿದೆ'],
  ['Sales', 'बिक्री', 'ಮಾರಾಟ'], ['Sale', 'बिक्री', 'ಮಾರಾಟ'], ['Purchase', 'खरीद', 'ಖರೀದಿ'], ['Expense', 'खर्च', 'ಖರ್ಚು'], ['Expenses', 'खर्च', 'ಖರ್ಚುಗಳು'], ['Income', 'आय', 'ಆದಾಯ'], ['Profit', 'लाभ', 'ಲಾಭ'], ['Loss', 'हानि', 'ನಷ್ಟ'],
  ['Total loss', 'कुल हानि', 'ಒಟ್ಟು ನಷ್ಟ'], ['Damage', 'क्षति', 'ಹಾನಿ'], ['Damaged', 'क्षतिग्रस्त', 'ಹಾನಿಗೊಳಗಾದ'], ['Damage reason', 'क्षति का कारण', 'ಹಾನಿಯ ಕಾರಣ'], ['Broken', 'टूटा हुआ', 'ಮುರಿದಿದೆ'], ['Expired', 'समाप्त', 'ಅವಧಿ ಮುಗಿದಿದೆ'],
  ['Packaging damaged', 'पैकेजिंग क्षतिग्रस्त', 'ಪ್ಯಾಕೇಜಿಂಗ್ ಹಾನಿಯಾಗಿದೆ'], ['Water damage', 'पानी से क्षति', 'ನೀರಿನಿಂದ ಹಾನಿ'], ['Customer return', 'ग्राहक वापसी', 'ಗ್ರಾಹಕ ಹಿಂತಿರುಗಿಸಿದ್ದು'],
  ['Recorded by', 'दर्ज करने वाला', 'ದಾಖಲಿಸಿದವರು'], ['Approved by', 'स्वीकृतकर्ता', 'ಅನುಮೋದಿಸಿದವರು'], ['Signature', 'हस्ताक्षर', 'ಸಹಿ'],
  // School
  ['Student', 'छात्र', 'ವಿದ್ಯಾರ್ಥಿ'], ['Student name', 'छात्र का नाम', 'ವಿದ್ಯಾರ್ಥಿಯ ಹೆಸರು'], ['Roll number', 'रोल नंबर', 'ಹಾಜರಿ ಸಂಖ್ಯೆ'], ['Class', 'कक्षा', 'ತರಗತಿ'], ['Section', 'वर्ग', 'ವಿಭಾಗ'], ['Subject', 'विषय', 'ವಿಷಯ'],
  ['Marks', 'अंक', 'ಅಂಕಗಳು'], ['Grade', 'ग्रेड', 'ಶ್ರೇಣಿ'], ['Attendance', 'उपस्थिति', 'ಹಾಜರಾತಿ'], ['Present', 'उपस्थित', 'ಹಾಜರು'], ['Absent', 'अनुपस्थित', 'ಗೈರು'], ['Late', 'देर से', 'ತಡವಾಗಿ'],
  ['Teacher', 'शिक्षक', 'ಶಿಕ್ಷಕ'], ['Parent', 'अभिभावक', 'ಪೋಷಕರು'], ['Fees', 'शुल्क', 'ಶುಲ್ಕ'], ['Maths', 'गणित', 'ಗಣಿತ'], ['Science', 'विज्ञान', 'ವಿಜ್ಞಾನ'], ['English', 'अंग्रेज़ी', 'ಇಂಗ್ಲಿಷ್'], ['Pass', 'उत्तीर्ण', 'ಉತ್ತೀರ್ಣ'], ['Fail', 'अनुत्तीर्ण', 'ಅನುತ್ತೀರ್ಣ'],
  // Office
  ['Employee', 'कर्मचारी', 'ಉದ್ಯೋಗಿ'], ['Staff', 'कर्मचारी', 'ಸಿಬ್ಬಂದಿ'], ['Department', 'विभाग', 'ಇಲಾಖೆ'], ['Salary', 'वेतन', 'ಸಂಬಳ'], ['Hours', 'घंटे', 'ಗಂಟೆಗಳು'], ['Task', 'कार्य', 'ಕಾರ್ಯ'], ['Project', 'परियोजना', 'ಯೋಜನೆ'],
  ['Priority', 'प्राथमिकता', 'ಆದ್ಯತೆ'], ['High', 'उच्च', 'ಹೆಚ್ಚು'], ['Medium', 'मध्यम', 'ಮಧ್ಯಮ'], ['Low', 'निम्न', 'ಕಡಿಮೆ'], ['Owner', 'मालिक', 'ಮಾಲೀಕ'], ['Assigned to', 'सौंपा गया', 'ನಿಯೋಜಿಸಲಾಗಿದೆ'],
  ['Visit', 'दौरा', 'ಭೇಟಿ'], ['Location', 'स्थान', 'ಸ್ಥಳ'], ['Inspection', 'निरीक्षण', 'ತಪಾಸಣೆ'], ['Complaint', 'शिकायत', 'ದೂರು'], ['Feedback', 'प्रतिक्रिया', 'ಪ್ರತಿಕ್ರಿಯೆ'],
  // Statuses and answers
  ['Yes', 'हाँ', 'ಹೌದು'], ['No', 'नहीं', 'ಇಲ್ಲ'], ['Done', 'पूरा', 'ಮುಗಿದಿದೆ'], ['Pending', 'लंबित', 'ಬಾಕಿ'], ['In progress', 'प्रगति में', 'ಪ್ರಗತಿಯಲ್ಲಿದೆ'], ['Completed', 'पूर्ण', 'ಪೂರ್ಣಗೊಂಡಿದೆ'],
  ['Open', 'खुला', 'ತೆರೆದಿದೆ'], ['Closed', 'बंद', 'ಮುಚ್ಚಲಾಗಿದೆ'], ['Cancelled', 'रद्द', 'ರದ್ದಾಗಿದೆ'], ['Approved', 'स्वीकृत', 'ಅನುಮೋದಿಸಲಾಗಿದೆ'], ['Rejected', 'अस्वीकृत', 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ'],
  ['New', 'नया', 'ಹೊಸ'], ['Old', 'पुराना', 'ಹಳೆಯ'], ['Good', 'अच्छा', 'ಉತ್ತಮ'], ['Bad', 'खराब', 'ಕೆಟ್ಟ'], ['OK', 'ठीक', 'ಸರಿ'], ['Other', 'अन्य', 'ಇತರೆ'], ['Other reason', 'अन्य कारण', 'ಇತರ ಕಾರಣ'],
  ['Delivered', 'पहुँचा दिया', 'ತಲುಪಿಸಲಾಗಿದೆ'], ['Returned', 'वापस', 'ಹಿಂತಿರುಗಿದೆ'], ['Received', 'प्राप्त', 'ಸ್ವೀಕರಿಸಲಾಗಿದೆ'],
  // Units
  ['kg', 'किलो', 'ಕೆಜಿ'], ['gram', 'ग्राम', 'ಗ್ರಾಂ'], ['litre', 'लीटर', 'ಲೀಟರ್'], ['piece', 'नग', 'ತುಂಡು'], ['pieces', 'नग', 'ತುಂಡುಗಳು'], ['box', 'डिब्बा', 'ಪೆಟ್ಟಿಗೆ'], ['packet', 'पैकेट', 'ಪೊಟ್ಟಣ'], ['dozen', 'दर्जन', 'ಡಜನ್'],
  // Shop items
  ['Rice', 'चावल', 'ಅಕ್ಕಿ'], ['Wheat', 'गेहूँ', 'ಗೋಧಿ'], ['Sugar', 'चीनी', 'ಸಕ್ಕರೆ'], ['Salt', 'नमक', 'ಉಪ್ಪು'], ['Oil', 'तेल', 'ಎಣ್ಣೆ'], ['Milk', 'दूध', 'ಹಾಲು'], ['Tea', 'चाय', 'ಚಹಾ'],
  ['Dal', 'दाल', 'ಬೇಳೆ'], ['Flour', 'आटा', 'ಹಿಟ್ಟು'], ['Soap', 'साबुन', 'ಸಾಬೂನು'], ['Vegetables', 'सब्ज़ियाँ', 'ತರಕಾರಿಗಳು'], ['Fruits', 'फल', 'ಹಣ್ಣುಗಳು'], ['Notebook', 'कॉपी', 'ನೋಟ್‌ಬುಕ್'], ['Notebooks', 'कॉपियाँ', 'ನೋಟ್‌ಬುಕ್‌ಗಳು'],
  // Months and days
  ['January', 'जनवरी', 'ಜನವರಿ'], ['February', 'फ़रवरी', 'ಫೆಬ್ರವರಿ'], ['March', 'मार्च', 'ಮಾರ್ಚ್'], ['April', 'अप्रैल', 'ಏಪ್ರಿಲ್'], ['May', 'मई', 'ಮೇ'], ['June', 'जून', 'ಜೂನ್'],
  ['July', 'जुलाई', 'ಜುಲೈ'], ['August', 'अगस्त', 'ಆಗಸ್ಟ್'], ['September', 'सितंबर', 'ಸೆಪ್ಟೆಂಬರ್'], ['October', 'अक्टूबर', 'ಅಕ್ಟೋಬರ್'], ['November', 'नवंबर', 'ನವೆಂಬರ್'], ['December', 'दिसंबर', 'ಡಿಸೆಂಬರ್'],
  ['Monday', 'सोमवार', 'ಸೋಮವಾರ'], ['Tuesday', 'मंगलवार', 'ಮಂಗಳವಾರ'], ['Wednesday', 'बुधवार', 'ಬುಧವಾರ'], ['Thursday', 'गुरुवार', 'ಗುರುವಾರ'], ['Friday', 'शुक्रवार', 'ಶುಕ್ರವಾರ'], ['Saturday', 'शनिवार', 'ಶನಿವಾರ'], ['Sunday', 'रविवार', 'ಭಾನುವಾರ'],
  ['Today', 'आज', 'ಇಂದು'], ['Yesterday', 'कल', 'ನಿನ್ನೆ'],
  // Words that join others in headings
  ['and', 'और', 'ಮತ್ತು'], ['of', 'का', 'ನ'], ['per', 'प्रति', 'ಪ್ರತಿ'], ['number', 'संख्या', 'ಸಂಖ್ಯೆ'], ['no.', 'सं.', 'ಸಂ.'], ['report', 'रिपोर्ट', 'ವರದಿ'], ['list', 'सूची', 'ಪಟ್ಟಿ'], ['register', 'रजिस्टर', 'ರಿಜಿಸ್ಟರ್'],
  ['sheet', 'शीट', 'ಹಾಳೆ'], ['record', 'रिकॉर्ड', 'ದಾಖಲೆ'], ['records', 'रिकॉर्ड', 'ದಾಖಲೆಗಳು'], ['daily', 'दैनिक', 'ದೈನಂದಿನ'], ['monthly', 'मासिक', 'ಮಾಸಿಕ'], ['weekly', 'साप्ताहिक', 'ಸಾಪ್ತಾಹಿಕ'],
]

const INDEX: Record<Lang, Map<string, number>> = { en: new Map(), hi: new Map(), kn: new Map() }
GLOSSARY.forEach((row, i) => (['en', 'hi', 'kn'] as Lang[]).forEach((l, j) => { const k = row[j].toLowerCase(); if (!INDEX[l].has(k)) INDEX[l].set(k, i) }))

/** Which of our three languages is this text written in? Digits and symbols say nothing. */
export function detectLang(text: string): Lang | null {
  if (/[\u0900-\u097F]/.test(text)) return 'hi'
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn'
  if (/[A-Za-z]/.test(text)) return 'en'
  return null
}

const keepCase = (src: string, out: string) => (src === src.toUpperCase() && src.length > 1 && /[A-Z]/.test(src) ? out.toUpperCase() : src[0] === src[0]?.toLowerCase() && /[a-z]/.test(src[0]) ? out[0].toLowerCase() + out.slice(1) : out)

/**
 * Translate with the glossary: whole phrase first, then word by word if every word is known.
 * Returns null when the text can't be translated reliably (the caller can try the AI model).
 */
export function glossaryTranslate(text: string, to: Lang, from?: Lang | null): string | null {
  const src = from ?? detectLang(text)
  if (!src) return text
  if (src === to) return text
  const t = text.trim()
  const whole = INDEX[src].get(t.toLowerCase())
  if (whole !== undefined) return to === 'en' ? keepCase(t, GLOSSARY[whole][0]) : GLOSSARY[whole][to === 'hi' ? 1 : 2]
  const parts = t.split(/(\s+|[,/()\-–:]+)/)
  const out: string[] = []
  for (const p of parts) {
    if (!p || /^(\s+|[,/()\-–:]+)$/.test(p) || /^[\d.,₹%]+$/.test(p)) { out.push(p); continue }
    const i = INDEX[src].get(p.toLowerCase())
    if (i === undefined) return null
    out.push(to === 'en' ? GLOSSARY[i][0].toLowerCase() : GLOSSARY[i][to === 'hi' ? 1 : 2])
  }
  const s = out.join('')
  return to === 'en' ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

export const LANG_NAMES: Record<Lang, string> = { en: 'English', hi: 'हिंदी (Hindi)', kn: 'ಕನ್ನಡ (Kannada)' }
