// Language layer of the SheetEase Intelligence Engine.
// Detects English, Kannada, Hindi, Kannada or Hindi typed in English letters, and code-mixed
// sentences, then rewrites the words SheetEase needs into canonical English tokens so one set of
// rules and one search index serve every language. Nothing here is a model; it is a curated,
// version-controlled lexicon (see docs/AI.md), so it is easy to extend and easy to test.

export type Lang = 'en' | 'kn' | 'hi' | 'kn-latn' | 'hi-latn' | 'mixed'
export const LANG_LABEL: Record<Lang, string> = { en: 'English', kn: 'Kannada', hi: 'Hindi', 'kn-latn': 'Kannada (English letters)', 'hi-latn': 'Hinglish', mixed: 'Mixed' }

/** Words that only Kannada written in English letters uses (kept short and distinctive). */
const KN_LATN = new Set(['madu', 'maadu', 'maadi', 'madi', 'madthira', 'beku', 'beda', 'haki', 'haaki', 'haku', 'haako', 'ondh', 'ondu', 'ee', 'aa', 'yella', 'ella', 'nange', 'nanage', 'nan', 'nanna', 'ge', 'ige', 'alli', 'yake', 'yaake', 'bartide', 'barthide', 'barta', 'iro', 'iruva', 'kodi', 'kodu', 'thegi', 'tegi', 'tegedu', 'ninne', 'ivattu', 'indu', 'naale', 'hesaru', 'ottu', 'lekka', 'thorsu', 'torsu', 'tori', 'hege', 'enu', 'yenu', 'bro', 'guru', 'swalpa', 'kelage', 'mele', 'saalu', 'kalam', 'sheetige', 'filege', 'excelge', 'productsge', 'chikka', 'dodda', 'jasti', 'kammi', 'idu', 'adu', 'beligge', 'tingala', 'varsha', 'dina', 'hakbeku', 'madbeku', 'agbeku', 'agide', 'aagide', 'agtilla', 'aagtilla', 'banni', 'nodu', 'nodi', 'odu', 'open', 'sari'])
/** Words that only Hindi written in English letters uses. */
const HI_LATN = new Set(['karo', 'kar', 'kardo', 'kar do', 'kijiye', 'karna', 'karke', 'chahiye', 'chaiye', 'mujhe', 'muje', 'mera', 'meri', 'mere', 'sab', 'sabhi', 'saare', 'ka', 'ki', 'ke', 'mein', 'me', 'ko', 'isko', 'ise', 'iska', 'uska', 'kyun', 'kyon', 'kyu', 'raha', 'rahi', 'rahe', 'hai', 'hain', 'banao', 'bana', 'banado', 'hatao', 'hata', 'hatado', 'dikhao', 'dikha', 'kholo', 'khol', 'jodo', 'jod', 'lagao', 'laga', 'nikalo', 'nikal', 'aaj', 'kal', 'parso', 'mahina', 'mahine', 'saal', 'wala', 'wali', 'wale', 'bhai', 'yaar', 'aur', 'se', 'tak', 'kya', 'kaise', 'batao', 'bataiye', 'naam', 'ek', 'do', 'teen', 'chalu', 'band', 'theek', 'galat', 'pichla', 'pichle', 'agla', 'naya', 'nayi', 'purana', 'puraani'])

// Canonical English for each local word. Multi-word phrases are matched before single words.
const PHRASES: [RegExp, string][] = [
  [/\b(open|delete|add|create|make|apply|set|remove|show|sort|calculate|total|format|clean|translate|convert|insert|rename|freeze|merge|highlight|find|check|fix|explain|undo)\s+(madu|maadu|maadi|madi|karo|kar do|kardo|kar|kijiye)\b/gi, '$1'],
  [/\bkar do\b/gi, 'do'],
  [/\bbana do\b|\bbanado\b/gi, 'create'],
  [/\bhata do\b|\bhatado\b/gi, 'delete'],
  [/\bopen\s+maadi\b/gi, 'open'],
  [/\byake\s+(bartide|barthide|barta|barthaa)\b/gi, 'why showing'],
  [/\bkyun\s+(aa raha|aa rahi|aa rahe|aaya|aayi)\b/gi, 'why showing'],
  [/\baa raha hai\b|\baa rahi hai\b/gi, 'showing'],
  [/\bninne\s+(madid|madida|maadida|maadid)\b/gi, 'yesterday made'],
  [/\b(kal|kal ka|kal wala|kal wali)\s+(banaya|banayi|bana)\b/gi, 'yesterday made'],
  [/\blast time\b|\bkalada sala\b|\bpichli baar\b|\bhinde\b/gi, 'last time'],
  [/\b(ee|aa|is|iss|yeh|ye)\s+(photo|foto|image|picture)\s+(alli|mein|me)\s+(iro|ira|wala|wale)?\b/gi, 'photo data'],
]

const WORDS: Record<string, string> = {
  // Kannada in English letters
  madu: 'do', maadu: 'do', maadi: 'do', madi: 'do', madthira: 'do', madbeku: 'do', hakbeku: 'apply', beku: 'want', beda: 'not', haki: 'apply', haaki: 'apply', haku: 'apply', haako: 'apply',
  ondh: 'a', ondu: 'a', ee: 'this', idu: 'this', aa: 'that', adu: 'that', yella: 'all', ella: 'all', nange: 'i', nanage: 'i', nan: 'my', nanna: 'my', ge: 'for', ige: 'for', alli: 'in',
  yake: 'why', yaake: 'why', bartide: 'showing', barthide: 'showing', iro: 'existing', iruva: 'existing', kodi: 'give', kodu: 'give', thegi: 'remove', tegi: 'remove', tegedu: 'remove',
  ninne: 'yesterday', ivattu: 'today', indu: 'today', naale: 'tomorrow', hesaru: 'name', ottu: 'total', lekka: 'calculate', thorsu: 'show', torsu: 'show', tori: 'show', nodu: 'show', nodi: 'show',
  hosa: 'new', prakara: 'by', haage: 'same', madidanna: 'changed', madid: 'made', madida: 'made', iddre: 'if', idre: 'if', kinta: 'than', andre: 'is', yaavudu: 'which',
  hege: 'how', enu: 'what', yenu: 'what', kelage: 'below', mele: 'above', kalam: 'column', tingala: 'monthly', dina: 'daily', varsha: 'yearly', jasti: 'more', kammi: 'less', chikka: 'small', dodda: 'large',
  sheetige: 'sheet', filege: 'file', excelge: 'excel', productsge: 'products', sari: 'fix', agtilla: 'not working', aagtilla: 'not working',
  // Hindi in English letters
  karo: 'do', kar: 'do', kardo: 'do', kijiye: 'do', karna: 'do', chahiye: 'want', chaiye: 'want', mujhe: 'i', muje: 'i', mera: 'my', meri: 'my', mere: 'my', sab: 'all', sabhi: 'all', saare: 'all',
  ka: 'of', ki: 'of', ke: 'of', mein: 'in', isko: 'this', ise: 'this', iska: 'this', kyun: 'why', kyon: 'why', kyu: 'why', banao: 'create', bana: 'create', hatao: 'delete', hata: 'delete',
  dikhao: 'show', dikha: 'show', kholo: 'open', khol: 'open', jodo: 'add', jod: 'add', lagao: 'apply', laga: 'apply', nikalo: 'calculate', nikal: 'calculate', aaj: 'today', kal: 'yesterday',
  aur: 'and', se: 'from', par: 'on', khaali: 'empty', khali: 'empty', saaf: 'clean', hisaab: 'by', jaisa: 'same', wapas: 'undo', badla: 'changed',
  mahina: 'month', mahine: 'monthly', saal: 'year', naam: 'name', batao: 'explain', bataiye: 'explain', kaise: 'how', kya: 'what', naya: 'new', nayi: 'new', purana: 'old', pichla: 'previous', pichle: 'previous', galat: 'wrong',
  // Kannada script
  'ಮಾಡು': 'do', 'ಮಾಡಿ': 'do', 'ಬೇಕು': 'want', 'ಒಟ್ಟು': 'total', 'ಅಳಿಸು': 'delete', 'ಅಳಿಸಿ': 'delete', 'ತೆರೆ': 'open', 'ತೆರೆಯಿರಿ': 'open', 'ಹಾಕು': 'apply', 'ಹಾಕಿ': 'apply', 'ಸೇರಿಸು': 'add', 'ಸೇರಿಸಿ': 'add',
  'ವರದಿ': 'report', 'ಮಾರಾಟ': 'sales', 'ಹಾಜರಾತಿ': 'attendance', 'ಅಂಕಣ': 'column', 'ಕಾಲಂ': 'column', 'ಸಾಲು': 'row', 'ಹಾಳೆ': 'sheet', 'ಲೆಕ್ಕ': 'calculate', 'ಏಕೆ': 'why', 'ಯಾಕೆ': 'why', 'ದೋಷ': 'error', 'ಸೂತ್ರ': 'formula',
  'ಅಂಚು': 'margin', 'ನಿನ್ನೆ': 'yesterday', 'ಇಂದು': 'today', 'ಎಲ್ಲಾ': 'all', 'ಉತ್ಪನ್ನಗಳು': 'products', 'ಫೋಟೋ': 'photo', 'ಚಾರ್ಟ್': 'chart', 'ತೋರಿಸು': 'show', 'ತೋರಿಸಿ': 'show', 'ನನಗೆ': 'i', 'ಈ': 'this',
  // Devanagari
  'करो': 'do', 'करें': 'do', 'कीजिए': 'do', 'चाहिए': 'want', 'कुल': 'total', 'टोटल': 'total', 'हटाओ': 'delete', 'हटाएं': 'delete', 'खोलो': 'open', 'खोलें': 'open', 'बनाओ': 'create', 'बनाएं': 'create',
  'जोड़ो': 'add', 'लगाओ': 'apply', 'रिपोर्ट': 'report', 'बिक्री': 'sales', 'सेल्स': 'sales', 'उपस्थिति': 'attendance', 'हाजिरी': 'attendance', 'कॉलम': 'column', 'पंक्ति': 'row', 'शीट': 'sheet', 'गणना': 'calculate',
  'क्यों': 'why', 'त्रुटि': 'error', 'फॉर्मूला': 'formula', 'मार्जिन': 'margin', 'कल': 'yesterday', 'आज': 'today', 'सब': 'all', 'सभी': 'all', 'उत्पाद': 'products', 'फोटो': 'photo', 'चार्ट': 'chart', 'दिखाओ': 'show',
  'मुझे': 'i', 'मासिक': 'monthly', 'एक्सेल': 'excel', 'में': 'in', 'इसको': 'this', 'इसे': 'this', 'का': 'of', 'की': 'of', 'के': 'of',
  // Common English spelling slips
  colum: 'column', coloumn: 'column', colomn: 'column', clumn: 'column', delet: 'delete', calcualte: 'calculate', calulate: 'calculate', calclate: 'calculate', totel: 'total', reprot: 'report', raport: 'report',
  sheat: 'sheet', exel: 'excel', excell: 'excel', formla: 'formula', fromula: 'formula', formulae: 'formula', atendance: 'attendance', attendence: 'attendance', attandance: 'attendance', invertory: 'inventory', inventary: 'inventory',
  margine: 'margin', marjin: 'margin', duplicat: 'duplicate', duplicates: 'duplicate', duplicte: 'duplicate', gst: 'gst', jst: 'gst', landscap: 'landscape', potrait: 'portrait', portait: 'portrait', assignmnt: 'assignment', assigment: 'assignment',
}

const SUFFIX_BASES = 'products|product|items|item|sheet|sheets|file|files|excel|assignment|assignments|report|reports|column|columns|row|rows|table|workbook|project|projects|data|sales|invoice|invoices|students|student|margin|margins|cell|cells|photo|customers|customer|employees|stock|chart|month|week'
const KN_SCRIPT = /[\u0C80-\u0CFF]/
const DEVANAGARI = /[\u0900-\u097F]/

export function detectLanguage(text: string): Lang {
  const kn = KN_SCRIPT.test(text), hi = DEVANAGARI.test(text)
  const words = text.toLowerCase().split(/[^a-z\p{sc=Knda}\p{sc=Deva}]+/u).filter(Boolean)
  const latin = words.filter((w) => /^[a-z]+$/.test(w))
  const knL = latin.filter((w) => KN_LATN.has(w) && !['open', 'aa'].includes(w)).length
  const hiL = latin.filter((w) => HI_LATN.has(w) && !['do', 'me', 'se', 'ek'].includes(w)).length
  if (kn && hi) return 'mixed'
  if (kn) return latin.length > words.length / 2 ? 'mixed' : 'kn'
  if (hi) return latin.length > words.length / 2 ? 'mixed' : 'hi'
  if (knL && hiL) return knL >= hiL * 2 ? 'kn-latn' : hiL >= knL * 2 ? 'hi-latn' : 'mixed'
  if (knL) return 'kn-latn'
  if (hiL >= 2 || (hiL === 1 && latin.length <= 3)) return 'hi-latn'
  return 'en'
}

/** Rewrites a request into canonical English tokens. Numbers, quoted names and cell references are kept as written. */
export function normalise(text: string): string {
  let s = ' ' + text.replace(/[\u200B-\u200D]/g, '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'") + ' '
  s = s.replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d))).replace(/[೦-೯]/g, (d) => String('೦೧೨೩೪೫೬೭೮೯'.indexOf(d)))
  // Kannada-in-English suffixes: "productsge", "sheetalli", "assignmentge".
  // Only for known nouns, so English words like "range", "page" or "merge" are never split.
  s = s.replace(new RegExp(`\\b(${SUFFIX_BASES})(ge|ige|alli|nalli|dalli|ninda)\\b`, 'gi'), (_m, w: string, suf: string) => `${w} ${/alli$/.test(suf) ? 'in' : suf === 'ninda' ? 'from' : 'for'}`)
  for (const [re, to] of PHRASES) s = s.replace(re, to)
  s = s.replace(/("[^"]*"|'[^']*'|[A-Za-z]{1,3}\d{1,7}(?::[A-Za-z]{1,3}\d{1,7})?|[^\s"']+)/g, (tok) => {
    if (/^["']/.test(tok)) return tok
    const bare = tok.replace(/[.,!?;:]+$/, '')
    const tail = tok.slice(bare.length)
    const w = WORDS[bare.toLowerCase()] ?? WORDS[bare]
    return w !== undefined ? w + tail : tok
  })
  return s.replace(/\s+/g, ' ').trim()
}

/** Short phrases the assistant says back, in the user's language. */
const SAY: Record<string, Record<'en' | 'kn-latn' | 'hi-latn' | 'kn' | 'hi', string>> = {
  understood: { en: 'Here is what I understood', 'kn-latn': 'Nanage arthavaagiddu idu', 'hi-latn': 'Maine yeh samjha', kn: 'ನನಗೆ ಅರ್ಥವಾಗಿದ್ದು ಇದು', hi: 'मैंने यह समझा' },
  apply: { en: 'Apply', 'kn-latn': 'Apply madi', 'hi-latn': 'Apply karein', kn: 'ಅನ್ವಯಿಸಿ', hi: 'लागू करें' },
  cancel: { en: 'Cancel', 'kn-latn': 'Beda', 'hi-latn': 'Rehne do', kn: 'ರದ್ದು', hi: 'रद्द करें' },
  done: { en: 'Done. You can undo this.', 'kn-latn': 'Aaytu. Undo madbahudu.', 'hi-latn': 'Ho gaya. Undo kar sakte hain.', kn: 'ಆಯಿತು. ರದ್ದುಗೊಳಿಸಬಹುದು.', hi: 'हो गया। आप इसे पूर्ववत कर सकते हैं।' },
  clarify: { en: 'I need one detail first', 'kn-latn': 'Ondh vishaya heli', 'hi-latn': 'Ek baat bataiye', kn: 'ಒಂದು ವಿಷಯ ತಿಳಿಸಿ', hi: 'एक बात बताइए' },
  unknown: { en: 'I could not match that to something SheetEase can do yet.', 'kn-latn': 'Idu SheetEase alli innu illa anisutte.', 'hi-latn': 'Yeh abhi SheetEase mein nahi hai.', kn: 'ಇದು ಇನ್ನೂ SheetEase ನಲ್ಲಿ ಇಲ್ಲ.', hi: 'यह अभी SheetEase में उपलब्ध नहीं है।' },
  confirmDanger: { en: 'This removes data. Please confirm.', 'kn-latn': 'Idu data delete madutte. Confirm madi.', 'hi-latn': 'Yeh data hata dega. Confirm karein.', kn: 'ಇದು ಡೇಟಾ ಅಳಿಸುತ್ತದೆ. ದೃಢೀಕರಿಸಿ.', hi: 'इससे डेटा हटेगा। कृपया पुष्टि करें।' },
}
export function say(key: keyof typeof SAY, lang: Lang): string {
  const l = lang === 'mixed' ? 'en' : lang
  return SAY[key][l]
}
