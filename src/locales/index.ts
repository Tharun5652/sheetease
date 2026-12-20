import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

const en = {
  nav: { home: 'Home', workspace: 'My Workspace', files: 'Excel Files', filesShort: 'Files', forms: 'Forms', templates: 'Templates', inbox: 'Universal Inbox', assistant: 'AI Assistant', capture: 'Scan & Capture', automations: 'Automations', doctor: 'Excel Doctor', analytics: 'Analytics', devices: 'Connected Devices', history: 'Version History', backups: 'Backups', settings: 'Settings', help: 'Help', create: 'Create', more: 'More', ai: 'AI' },
  home: { greeting_morning: 'Good morning', greeting_afternoon: 'Good afternoon', greeting_evening: 'Good evening', question: 'What are you working on?', newReport: 'New report', scan: 'Scan & capture', import: 'Import Excel', templates: 'My templates', recent: 'Recent files', pinned: 'Pinned', pending: 'Needs your attention', suggestions: 'Suggestions', automationHistory: 'Automation history', stats: 'Your workspace' },
  common: { search: 'Search', cancel: 'Cancel', save: 'Save', export: 'Export', delete: 'Delete', rename: 'Rename', duplicate: 'Duplicate', add: 'Add', records: 'records', newRecord: 'New record', undo: 'Undo', redo: 'Redo', open: 'Open', done: 'Done', close: 'Close' },
}
const hi: typeof en = {
  nav: { home: 'होम', workspace: 'मेरा वर्कस्पेस', files: 'एक्सेल फ़ाइलें', filesShort: 'फ़ाइलें', forms: 'फ़ॉर्म', templates: 'टेम्पलेट', inbox: 'यूनिवर्सल इनबॉक्स', assistant: 'AI सहायक', capture: 'स्कैन और कैप्चर', automations: 'ऑटोमेशन', doctor: 'एक्सेल डॉक्टर', analytics: 'विश्लेषण', devices: 'जुड़े डिवाइस', history: 'संस्करण इतिहास', backups: 'बैकअप', settings: 'सेटिंग्स', help: 'सहायता', create: 'बनाएँ', more: 'और', ai: 'AI' },
  home: { greeting_morning: 'सुप्रभात', greeting_afternoon: 'नमस्कार', greeting_evening: 'शुभ संध्या', question: 'आज आप किस पर काम कर रहे हैं?', newReport: 'नई रिपोर्ट', scan: 'स्कैन और कैप्चर', import: 'एक्सेल आयात करें', templates: 'मेरे टेम्पलेट', recent: 'हाल की फ़ाइलें', pinned: 'पिन किए गए', pending: 'आपका ध्यान चाहिए', suggestions: 'सुझाव', automationHistory: 'ऑटोमेशन इतिहास', stats: 'आपका वर्कस्पेस' },
  common: { search: 'खोजें', cancel: 'रद्द करें', save: 'सहेजें', export: 'निर्यात', delete: 'हटाएँ', rename: 'नाम बदलें', duplicate: 'प्रतिलिपि', add: 'जोड़ें', records: 'रिकॉर्ड', newRecord: 'नया रिकॉर्ड', undo: 'पूर्ववत', redo: 'फिर से करें', open: 'खोलें', done: 'हो गया', close: 'बंद करें' },
}
const kn: typeof en = {
  nav: { home: 'ಮುಖಪುಟ', workspace: 'ನನ್ನ ಕಾರ್ಯಸ್ಥಳ', files: 'ಎಕ್ಸೆಲ್ ಫೈಲ್‌ಗಳು', filesShort: 'ಫೈಲ್‌ಗಳು', forms: 'ಫಾರ್ಮ್‌ಗಳು', templates: 'ಟೆಂಪ್ಲೇಟ್‌ಗಳು', inbox: 'ಯುನಿವರ್ಸಲ್ ಇನ್‌ಬಾಕ್ಸ್', assistant: 'AI ಸಹಾಯಕ', capture: 'ಸ್ಕ್ಯಾನ್ ಮತ್ತು ಸೆರೆಹಿಡಿ', automations: 'ಸ್ವಯಂಚಾಲನೆ', doctor: 'ಎಕ್ಸೆಲ್ ಡಾಕ್ಟರ್', analytics: 'ವಿಶ್ಲೇಷಣೆ', devices: 'ಸಂಪರ್ಕಿತ ಸಾಧನಗಳು', history: 'ಆವೃತ್ತಿ ಇತಿಹಾಸ', backups: 'ಬ್ಯಾಕಪ್', settings: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು', help: 'ಸಹಾಯ', create: 'ರಚಿಸಿ', more: 'ಇನ್ನಷ್ಟು', ai: 'AI' },
  home: { greeting_morning: 'ಶುಭೋದಯ', greeting_afternoon: 'ನಮಸ್ಕಾರ', greeting_evening: 'ಶುಭ ಸಂಜೆ', question: 'ಇಂದು ನೀವು ಏನು ಕೆಲಸ ಮಾಡುತ್ತಿದ್ದೀರಿ?', newReport: 'ಹೊಸ ವರದಿ', scan: 'ಸ್ಕ್ಯಾನ್ ಮತ್ತು ಸೆರೆಹಿಡಿ', import: 'ಎಕ್ಸೆಲ್ ಆಮದು', templates: 'ನನ್ನ ಟೆಂಪ್ಲೇಟ್‌ಗಳು', recent: 'ಇತ್ತೀಚಿನ ಫೈಲ್‌ಗಳು', pinned: 'ಪಿನ್ ಮಾಡಿದವು', pending: 'ನಿಮ್ಮ ಗಮನ ಬೇಕು', suggestions: 'ಸಲಹೆಗಳು', automationHistory: 'ಸ್ವಯಂಚಾಲನೆ ಇತಿಹಾಸ', stats: 'ನಿಮ್ಮ ಕಾರ್ಯಸ್ಥಳ' },
  common: { search: 'ಹುಡುಕಿ', cancel: 'ರದ್ದುಮಾಡಿ', save: 'ಉಳಿಸಿ', export: 'ರಫ್ತು', delete: 'ಅಳಿಸಿ', rename: 'ಮರುಹೆಸರಿಸಿ', duplicate: 'ನಕಲು', add: 'ಸೇರಿಸಿ', records: 'ದಾಖಲೆಗಳು', newRecord: 'ಹೊಸ ದಾಖಲೆ', undo: 'ರದ್ದುಗೊಳಿಸಿ', redo: 'ಮತ್ತೆ ಮಾಡಿ', open: 'ತೆರೆಯಿರಿ', done: 'ಮುಗಿದಿದೆ', close: 'ಮುಚ್ಚಿ' },
}

void i18n.use(initReactI18next).init({ resources: { en: { translation: en }, hi: { translation: hi }, kn: { translation: kn } }, lng: 'en', fallbackLng: 'en', interpolation: { escapeValue: false } })
export default i18n
