const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EMAIL_INLINE_REGEX = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const SSN_REGEX = /^\d{3}-\d{2}-\d{4}$/;
const SSN_INLINE_REGEX = /\b\d{3}-\d{2}-\d{4}\b/g;
const IPV4_REGEX = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const PHONE_REGEX = /^(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\d{3}[\s.-])\d{3}[\s.-]?\d{3,4}$/;
const STREET_ADDRESS_REGEX = /^\d{1,6}\s+[A-Za-z0-9.\s'-]{2,40}\s+(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Ln|Lane|Dr|Drive|Way|Ct|Court|Pl|Place|Cir|Circle|Pkwy|Parkway)\.?$/i;

const PII_HEADER_HINTS: Array<{ pattern: RegExp; category: string }> = [
  { pattern: /(^|[_\s-])e[-_]?mail([_\s-]|$)/i, category: 'Email' },
  { pattern: /(^|[_\s-])(phone|mobile|cell|tel|telephone|fax)([_\s-]|$)/i, category: 'Phone' },
  { pattern: /(^|[_\s-])(ssn|social[-_\s]?security|tax[-_\s]?id|tin|sin)([_\s-]|$)/i, category: 'Government ID' },
  { pattern: /(^|[_\s-])(passport|driver[-_\s]?license|national[-_\s]?id)([_\s-]|$)/i, category: 'Government ID' },
  { pattern: /(^|[_\s-])(credit[-_\s]?card|card[-_\s]?num|card[-_\s]?no|cc[-_\s]?num|iban|bank[-_\s]?account)([_\s-]|$)/i, category: 'Financial Account' },
  { pattern: /(^|[_\s-])(first[-_\s]?name|last[-_\s]?name|full[-_\s]?name|surname|given[-_\s]?name|customer[-_\s]?name|client[-_\s]?name|patient[-_\s]?name|employee[-_\s]?name|person[-_\s]?name|contact[-_\s]?name)([_\s-]|$)/i, category: 'Personal Name' },
  { pattern: /(^|[_\s-])(street|address|home[-_\s]?address|mailing[-_\s]?address|street[-_\s]?address)([_\s-]|$)/i, category: 'Street Address' },
  { pattern: /(^|[_\s-])(dob|birth[-_\s]?date|date[-_\s]?of[-_\s]?birth|birthday)([_\s-]|$)/i, category: 'Date of Birth' },
  { pattern: /(^|[_\s-])(ip[-_\s]?address|ipv4|ipv6|client[-_\s]?ip)([_\s-]|$)/i, category: 'IP Address' },
];

function passesLuhnCheck(digitsOnly: string): boolean {
  if (digitsOnly.length < 13 || digitsOnly.length > 19) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = digitsOnly.length - 1; i >= 0; i--) {
    let digit = digitsOnly.charCodeAt(i) - 48;
    if (digit < 0 || digit > 9) return false;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function isLikelyCreditCard(val: string): boolean {
  if (!/^[\d\s-]{13,24}$/.test(val)) return false;
  const digits = val.replace(/[\s-]/g, '');
  return passesLuhnCheck(digits);
}

export function detectHeaderPiiCategories(headerName: string): string[] {
  const categories = new Set<string>();
  for (const hint of PII_HEADER_HINTS) {
    if (hint.pattern.test(headerName)) {
      categories.add(hint.category);
    }
  }
  return Array.from(categories);
}

export function detectValuePiiCategory(rawValue: string): string | null {
  const val = rawValue.trim();
  if (!val) return null;
  if (EMAIL_REGEX.test(val)) return 'Email';
  if (SSN_REGEX.test(val)) return 'Government ID';
  if (IPV4_REGEX.test(val)) return 'IP Address';
  if (isLikelyCreditCard(val)) return 'Financial Account';
  if (PHONE_REGEX.test(val)) return 'Phone';
  if (STREET_ADDRESS_REGEX.test(val)) return 'Street Address';
  return null;
}

export function maskPiiValue(
  rawValue: string,
  columnPiiCategories: string[]
): string {
  const trimmed = rawValue.trim();
  if (!trimmed) return rawValue;

  const valueCategory = detectValuePiiCategory(trimmed);
  if (valueCategory) {
    return `[MASKED_${valueCategory.toUpperCase().replace(/\s+/g, '_')}]`;
  }

  if (columnPiiCategories.length > 0) {
    const primary = columnPiiCategories[0].toUpperCase().replace(/\s+/g, '_');
    return `[MASKED_${primary}]`;
  }

  // Inline redaction inside longer free-text strings
  let redacted = rawValue
    .replace(EMAIL_INLINE_REGEX, '[MASKED_EMAIL]')
    .replace(SSN_INLINE_REGEX, '[MASKED_SSN]');

  return redacted;
}
