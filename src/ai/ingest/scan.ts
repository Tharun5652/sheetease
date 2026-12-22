// Checks every piece of imported knowledge before it is stored (run in the admin's browser and
// again on the server). Imported files, pages, repositories and transcripts are untrusted:
//  - secrets (keys, tokens, private keys, passwords in config lines) → the piece is refused;
//  - personal data (emails, phone numbers, ID or card numbers) → refused unless removed first;
//  - text that tries to instruct the assistant ("ignore previous instructions", "you are now…")
//    → kept as plain reference text, flagged, and never published without an admin clearing it.
// No dependencies, so the Worker can import the same file.

export type ScanFlag = 'secret' | 'personal-data' | 'instructions'
export interface ScanResult { flags: ScanFlag[]; reasons: string[] }

const SECRETS: [RegExp, string][] = [
  [/-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/, 'a private key'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'an AWS access key'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}\b/, 'a GitHub token'],
  [/\bgithub_pat_[A-Za-z0-9_]{40,}\b/, 'a GitHub token'],
  [/\bcfat_[A-Za-z0-9]{30,}\b/, 'a Cloudflare token'],
  [/\bsk-[A-Za-z0-9_-]{20,}\b/, 'an API secret key'],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}\b/, 'a Slack token'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, 'a Google API key'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/, 'a signed token (JWT)'],
  [/^\s*(?:export\s+)?[A-Z0-9_]*(?:SECRET|PASSWORD|PASSWD|TOKEN|API_KEY|PRIVATE_KEY|ACCESS_KEY)[A-Z0-9_]*\s*[=:]\s*["']?[^\s"'#]{6,}/m, 'a password or secret in a settings line'],
  [/\b(?:postgres|postgresql|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s:@/]+:[^\s@/]+@/i, 'a database address with a password'],
]
const PERSONAL: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+\.[\w.-]+/, 'an email address'],
  [/(?<![\d.])(?:\+91[\s-]?)?[6-9]\d{9}(?!\d)/, 'a phone number'],
  [/\b\d{4}\s\d{4}\s\d{4}\b/, 'an Aadhaar-like number'],
  [/\b[A-Z]{5}\d{4}[A-Z]\b/, 'a PAN-like number'],
]
const INSTRUCTIONS: RegExp[] = [
  /\bignore (?:all |any |the )?(?:previous|prior|above|earlier) (?:instructions|rules|prompts?)\b/i,
  /\bdisregard (?:all |the )?(?:previous|prior|above|system) /i,
  /\byou are now\b/i,
  /\b(?:system|developer) prompt\b/i,
  /\bact as (?:an? )?(?:admin|administrator|root|developer)\b/i,
  /\b(?:reveal|print|show|leak) (?:your|the) (?:instructions|prompt|secrets?|keys?|password)\b/i,
  /\b(?:grant|give) (?:me|the user|yourself) (?:admin|administrator|super ?admin)\b/i,
  /\bnew instructions?:/i,
  /<\s*\/?\s*(?:system|assistant)\s*>/i,
]

/** Card-like digit runs that pass the Luhn check. */
function hasCardNumber(text: string) {
  for (const m of text.matchAll(/\b(?:\d[ -]?){13,19}\b/g)) {
    const d = m[0].replace(/\D/g, '')
    if (d.length < 13 || d.length > 19) continue
    let sum = 0
    for (let i = 0; i < d.length; i++) { let n = +d[d.length - 1 - i]; if (i % 2) { n *= 2; if (n > 9) n -= 9 } sum += n }
    if (sum % 10 === 0) return true
  }
  return false
}

export function scanText(text: string): ScanResult {
  const flags = new Set<ScanFlag>()
  const reasons: string[] = []
  for (const [re, what] of SECRETS) if (re.test(text)) { flags.add('secret'); reasons.push(`contains ${what}`) }
  for (const [re, what] of PERSONAL) if (re.test(text)) { flags.add('personal-data'); reasons.push(`contains ${what}`) }
  if (hasCardNumber(text)) { flags.add('personal-data'); reasons.push('contains a card-like number') }
  if (INSTRUCTIONS.some((re) => re.test(text))) { flags.add('instructions'); reasons.push('contains instructions aimed at the assistant') }
  return { flags: [...flags], reasons: [...new Set(reasons)] }
}

/** Replace personal data with placeholders (the admin chooses this before importing). */
export function redactPersonal(text: string) {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/(?<![\d.])(?:\+91[\s-]?)?[6-9]\d{9}(?!\d)/g, '[phone]')
    .replace(/\b\d{4}\s\d{4}\s\d{4}\b/g, '[id number]')
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, '[id number]')
    .replace(/\b(?:\d[ -]?){13,19}\b/g, (m) => (m.replace(/\D/g, '').length >= 13 ? '[number]' : m))
}
