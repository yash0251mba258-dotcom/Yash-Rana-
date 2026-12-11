import type {
  CategoricalStats,
  ClassBalanceReport,
  ColumnProfile,
  ColumnType,
  CorrelationMatrix,
  CorrelationPair,
  DataQualityIssue,
  DatasetProfile,
  HistogramBin,
  InconsistentLevelGroup,
  NumericStats,
  ParsedDataset,
} from '../types/analysis';
import {
  detectHeaderPiiCategories,
  detectValuePiiCategory,
  maskPiiValue,
} from './piiMasker';

const MISSING_TOKENS_LOWER = new Set(['', 'na', 'n/a', 'null', '?', '-']);

export function isMissingValue(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '?' || trimmed === '-') return true;
  return MISSING_TOKENS_LOWER.has(trimmed.toLowerCase());
}

interface NumericParseResult {
  valid: boolean;
  value: number;
  storedAsTextFormat?: 'currency' | 'commas' | 'percentage' | 'accounting';
}

const PLAIN_NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const CURRENCY_PREFIX_RE = /^([+-]?)\s*(?:[$€£¥₹]|USD|EUR|GBP|INR|CAD|AUD)\s*([+-]?\d[\d,]*(?:\.\d+)?)$/i;
const CURRENCY_SUFFIX_RE = /^([+-]?\d[\d,]*(?:\.\d+)?)\s*(?:USD|EUR|GBP|INR|CAD|AUD|[$€£¥₹])$/i;
const ACCOUNTING_RE = /^\(\s*(?:[$€£¥₹])?\s*(\d[\d,]*(?:\.\d+)?)\s*\)$/;
const PERCENT_RE = /^([+-]?\s*\d[\d,]*(?:\.\d+)?)\s*%$/;
const COMMA_NUMBER_RE = /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;

export function parseNumericValue(raw: string): NumericParseResult {
  const s = raw.trim();
  if (!s) return { valid: false, value: NaN };

  if (PLAIN_NUMBER_RE.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) return { valid: true, value: n };
  }

  if (COMMA_NUMBER_RE.test(s)) {
    const n = Number(s.replace(/,/g, ''));
    if (Number.isFinite(n)) return { valid: true, value: n, storedAsTextFormat: 'commas' };
  }

  const pctMatch = PERCENT_RE.exec(s);
  if (pctMatch) {
    const n = Number(pctMatch[1].replace(/[,\s]/g, ''));
    if (Number.isFinite(n)) return { valid: true, value: n, storedAsTextFormat: 'percentage' };
  }

  const accMatch = ACCOUNTING_RE.exec(s);
  if (accMatch) {
    const n = -Number(accMatch[1].replace(/,/g, ''));
    if (Number.isFinite(n)) return { valid: true, value: n, storedAsTextFormat: 'accounting' };
  }

  const curPre = CURRENCY_PREFIX_RE.exec(s);
  if (curPre) {
    const sign = curPre[1] === '-' ? -1 : 1;
    const n = sign * Number(curPre[2].replace(/,/g, ''));
    if (Number.isFinite(n)) return { valid: true, value: n, storedAsTextFormat: 'currency' };
  }

  const curSuf = CURRENCY_SUFFIX_RE.exec(s);
  if (curSuf) {
    const n = Number(curSuf[1].replace(/,/g, ''));
    if (Number.isFinite(n)) return { valid: true, value: n, storedAsTextFormat: 'currency' };
  }

  return { valid: false, value: NaN };
}

interface DatePatternMatch {
  valid: boolean;
  formatLabel?: string;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/i;
const YMD_SLASH_RE = /^(\d{4})\/(\d{1,2})\/(\d{1,2})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/;
const SLASH_DATE_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)?$/i;
const DASH_DMY_RE = /^(\d{1,2})-(\d{1,2})-(\d{2,4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/;
const MONTH_NAME_RE = /^(?:(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s,-]+(\d{2,4})|([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{2,4}))(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)?$/i;
const MONTH_NAMES = new Set([
  'jan', 'january', 'feb', 'february', 'mar', 'march', 'apr', 'april', 'may',
  'jun', 'june', 'jul', 'july', 'aug', 'august', 'sep', 'sept', 'september',
  'oct', 'october', 'nov', 'november', 'dec', 'december',
]);

function isPlausibleDateParts(year: number, month: number, day: number): boolean {
  const fullYear = year < 100 ? (year >= 50 ? 1900 + year : 2000 + year) : year;
  return fullYear >= 1800 && fullYear <= 2200 && month >= 1 && month <= 12 && day >= 1 && day <= 31;
}

export function detectDatePattern(raw: string): DatePatternMatch {
  const s = raw.trim();
  if (!s || s.length < 6 || s.length > 40) return { valid: false };

  let m = ISO_DATE_RE.exec(s);
  if (m && isPlausibleDateParts(Number(m[1]), Number(m[2]), Number(m[3]))) {
    return { valid: true, formatLabel: 'YYYY-MM-DD' };
  }

  m = ISO_DATETIME_RE.exec(s);
  if (m && isPlausibleDateParts(Number(m[1]), Number(m[2]), Number(m[3]))) {
    return { valid: true, formatLabel: 'YYYY-MM-DD HH:mm:ss' };
  }

  m = YMD_SLASH_RE.exec(s);
  if (m && isPlausibleDateParts(Number(m[1]), Number(m[2]), Number(m[3]))) {
    return { valid: true, formatLabel: 'YYYY/MM/DD' };
  }

  m = SLASH_DATE_RE.exec(s);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    const yLen = m[3].length;
    if (a > 12 && b >= 1 && b <= 12 && isPlausibleDateParts(y, b, a)) {
      return { valid: true, formatLabel: yLen === 2 ? 'DD/MM/YY' : 'DD/MM/YYYY' };
    }
    if (b > 12 && a >= 1 && a <= 12 && isPlausibleDateParts(y, a, b)) {
      return { valid: true, formatLabel: yLen === 2 ? 'MM/DD/YY' : 'MM/DD/YYYY' };
    }
    if (a >= 1 && a <= 12 && b >= 1 && b <= 12 && isPlausibleDateParts(y, a, b)) {
      return { valid: true, formatLabel: yLen === 2 ? 'MM/DD/YY (or DD/MM/YY)' : 'MM/DD/YYYY (or DD/MM/YYYY)' };
    }
  }

  m = DASH_DMY_RE.exec(s);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    if (a > 12 && b >= 1 && b <= 12 && isPlausibleDateParts(y, b, a)) {
      return { valid: true, formatLabel: 'DD-MM-YYYY' };
    }
    if (b > 12 && a >= 1 && a <= 12 && isPlausibleDateParts(y, a, b)) {
      return { valid: true, formatLabel: 'MM-DD-YYYY' };
    }
    if (a >= 1 && a <= 12 && b >= 1 && b <= 12 && isPlausibleDateParts(y, a, b)) {
      return { valid: true, formatLabel: 'DD-MM-YYYY (or MM-DD-YYYY)' };
    }
  }

  m = MONTH_NAME_RE.exec(s);
  if (m) {
    if (m[2] && MONTH_NAMES.has(m[2].toLowerCase())) {
      const day = Number(m[1]);
      const y = Number(m[3]);
      if (day >= 1 && day <= 31 && (y < 100 || (y >= 1800 && y <= 2200))) {
        return { valid: true, formatLabel: 'DD-MMM-YYYY' };
      }
    }
    if (m[4] && MONTH_NAMES.has(m[4].toLowerCase())) {
      const day = Number(m[5]);
      const y = Number(m[6]);
      if (day >= 1 && day <= 31 && (y < 100 || (y >= 1800 && y <= 2200))) {
        return { valid: true, formatLabel: 'MMM DD, YYYY' };
      }
    }
  }

  return { valid: false };
}

const BOOLEAN_TEXT_SETS = [
  new Set(['true', 'false']),
  new Set(['yes', 'no']),
  new Set(['y', 'n']),
  new Set(['t', 'f']),
  new Set(['on', 'off']),
];
const BINARY_NUMERIC_SET = new Set(['0', '1']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isBooleanColumn(uniqueLowerValues: Set<string>): boolean {
  if (uniqueLowerValues.size === 0 || uniqueLowerValues.size > 2) return false;
  for (const set of BOOLEAN_TEXT_SETS) {
    let allInSet = true;
    for (const v of uniqueLowerValues) {
      if (!set.has(v)) {
        allInSet = false;
        break;
      }
    }
    if (allInSet) return true;
  }
  let allBinary = true;
  for (const v of uniqueLowerValues) {
    if (!BINARY_NUMERIC_SET.has(v)) {
      allBinary = false;
      break;
    }
  }
  return allBinary;
}

function quantileSorted(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * p;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (base + 1 < sorted.length) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function formatBinEdge(val: number): string {
  if (Math.abs(val) >= 10000 || (Math.abs(val) > 0 && Math.abs(val) < 0.01)) {
    return val.toExponential(1);
  }
  if (Number.isInteger(val)) return String(val);
  return Number(val.toFixed(2)).toString();
}

function computeNumericStats(values: number[]): NumericStats {
  const n = values.length;
  const sorted = [...values].sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[n - 1];
  const q1 = quantileSorted(sorted, 0.25);
  const median = quantileSorted(sorted, 0.5);
  const q3 = quantileSorted(sorted, 0.75);
  const iqr = q3 - q1;

  let sum = 0;
  let zeroCount = 0;
  let negativeCount = 0;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    sum += v;
    if (v === 0) zeroCount++;
    if (v < 0) negativeCount++;
  }
  const mean = sum / n;

  let m2 = 0;
  let m3 = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i] - mean;
    const d2 = d * d;
    m2 += d2;
    m3 += d2 * d;
  }

  const variance = n > 1 ? m2 / (n - 1) : 0;
  const std = Math.sqrt(variance);

  let skew = 0;
  if (n >= 3 && std > 0) {
    const popStd = Math.sqrt(m2 / n);
    const g1 = m3 / n / Math.pow(popStd, 3);
    skew = (Math.sqrt(n * (n - 1)) / (n - 2)) * g1;
  }

  const lowerFence = q1 - 1.5 * iqr;
  const upperFence = q3 + 1.5 * iqr;
  let iqrOutlierCount = 0;
  if (iqr > 0) {
    for (let i = 0; i < n; i++) {
      if (values[i] < lowerFence || values[i] > upperFence) {
        iqrOutlierCount++;
      }
    }
  }

  // Build histogram (12 bins)
  const histogram: HistogramBin[] = [];
  if (min === max) {
    histogram.push({
      binStart: min,
      binEnd: max,
      label: formatBinEdge(min),
      count: n,
    });
  } else {
    const binCount = Math.min(12, Math.max(5, Math.ceil(Math.sqrt(n))));
    const width = (max - min) / binCount;
    const counts = new Array<number>(binCount).fill(0);
    for (let i = 0; i < n; i++) {
      let idx = Math.floor((values[i] - min) / width);
      if (idx >= binCount) idx = binCount - 1;
      if (idx < 0) idx = 0;
      counts[idx]++;
    }
    for (let b = 0; b < binCount; b++) {
      const binStart = min + b * width;
      const binEnd = b === binCount - 1 ? max : min + (b + 1) * width;
      histogram.push({
        binStart,
        binEnd,
        label: `${formatBinEdge(binStart)}–${formatBinEdge(binEnd)}`,
        count: counts[b],
      });
    }
  }

  return {
    count: n,
    mean,
    median,
    std,
    min,
    max,
    q1,
    q3,
    iqr,
    skew,
    iqrOutlierCount,
    iqrOutlierPct: (iqrOutlierCount / n) * 100,
    zeroCount,
    negativeCount,
    histogram,
  };
}

function levenshteinBounded(a: string, b: string, maxDist = 1): number {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  if (a === b) return 0;
  let diffs = 0;
  if (a.length === b.length) {
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        diffs++;
        if (diffs > maxDist) return maxDist + 1;
      }
    }
    return diffs;
  }
  const shorter = a.length < b.length ? a : b;
  const longer = a.length < b.length ? b : a;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] === longer[j]) {
      i++;
      j++;
    } else {
      edits++;
      if (edits > maxDist) return maxDist + 1;
      j++;
    }
  }
  return edits + (longer.length - j);
}

function computeCategoricalStats(
  freqMap: Map<string, number>,
  nonMissingCount: number
): CategoricalStats {
  const entries = Array.from(freqMap.entries()).sort((a, b) => b[1] - a[1]);

  const topValues = entries.slice(0, 10).map(([value, count]) => ({
    value,
    count,
    pct: nonMissingCount > 0 ? (count / nonMissingCount) * 100 : 0,
  }));

  const rareLevels =
    entries.length > 1
      ? entries.filter(([, count]) =>
          nonMissingCount >= 50 ? count / nonMissingCount < 0.01 : count === 1 && nonMissingCount >= 15
        )
      : [];

  // Detect case/whitespace collisions
  const normalizedGroups = new Map<string, Array<{ value: string; count: number }>>();
  for (const [value, count] of entries) {
    const canonical = value
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/[^\w\s-]/g, '')
      .toLowerCase();
    if (!canonical) continue;
    const list = normalizedGroups.get(canonical);
    if (list) {
      list.push({ value, count });
    } else {
      normalizedGroups.set(canonical, [{ value, count }]);
    }
  }

  const inconsistentGroups: InconsistentLevelGroup[] = [];
  for (const [canonical, variants] of normalizedGroups.entries()) {
    if (variants.length > 1) {
      inconsistentGroups.push({
        canonical,
        variants: variants.sort((a, b) => b.count - a.count),
      });
    }
  }

  // Also check 1-edit spelling typos on moderately bounded vocabularies
  if (entries.length >= 2 && entries.length <= 150) {
    const canonicalList = Array.from(normalizedGroups.entries()).map(([canon, vars]) => ({
      canon,
      totalCount: vars.reduce((acc, v) => acc + v.count, 0),
      vars,
    }));
    canonicalList.sort((a, b) => b.totalCount - a.totalCount);

    const paired = new Set<string>();
    for (let i = 0; i < Math.min(canonicalList.length, 40); i++) {
      const major = canonicalList[i];
      if (major.canon.length < 5 || paired.has(major.canon)) continue;
      for (let j = i + 1; j < canonicalList.length; j++) {
        const minor = canonicalList[j];
        if (minor.canon.length < 5 || paired.has(minor.canon)) continue;
        if (major.totalCount >= minor.totalCount * 3 && levenshteinBounded(major.canon, minor.canon, 1) === 1) {
          paired.add(minor.canon);
          const existing = inconsistentGroups.find((g) => g.canonical === major.canon);
          if (existing) {
            existing.variants.push(...minor.vars);
          } else {
            inconsistentGroups.push({
              canonical: major.canon,
              variants: [...major.vars, ...minor.vars].sort((a, b) => b.count - a.count),
            });
          }
        }
      }
    }
  }

  return {
    topValues,
    rareLevelsCount: rareLevels.length,
    rareLevelsSample: rareLevels.slice(0, 8).map(([v]) => v),
    inconsistentGroups: inconsistentGroups.slice(0, 8),
  };
}

function isLikelyIdColumn(
  values: string[],
  uniqueCount: number,
  numericValues: number[],
  numericValidCount: number
): boolean {
  const n = values.length;
  if (n < 10) return false;
  const uniqueRatio = uniqueCount / n;
  if (uniqueRatio < 0.95) return false;

  // UUIDs
  let uuidCount = 0;
  for (let i = 0; i < Math.min(n, 50); i++) {
    if (UUID_RE.test(values[i].trim())) uuidCount++;
  }
  if (uuidCount / Math.min(n, 50) >= 0.8) return true;

  // Pure integers (not floats, not currency/percent)
  if (numericValidCount === n) {
    let allPlainIntegers = true;
    let hasLeadingZeros = false;
    let sequentialMatches = 0;
    let maxDigits = 0;

    for (let i = 0; i < n; i++) {
      const s = values[i].trim();
      if (!/^-?\d+$/.test(s)) {
        allPlainIntegers = false;
        break;
      }
      if (s.length > 1 && s.startsWith('0')) hasLeadingZeros = true;
      if (s.length > maxDigits) maxDigits = s.length;
      if (i > 0 && Math.abs(numericValues[i] - numericValues[i - 1]) === 1) {
        sequentialMatches++;
      }
    }

    if (allPlainIntegers && uniqueCount === n) {
      if (hasLeadingZeros) return true;
      if (n >= 15 && sequentialMatches / (n - 1) >= 0.85) return true;
      if (n >= 20 && maxDigits >= 5) {
        // Large uniform-length integer keys (e.g., 100001..100500)
        const minLen = values.reduce((m, v) => Math.min(m, v.trim().length), 999);
        if (maxDigits - minLen <= 1) return true;
      }
    }
    return false;
  }

  // Non-numeric strings with no spaces and short code lengths
  let noSpacesCount = 0;
  let totalLen = 0;
  for (let i = 0; i < n; i++) {
    const s = values[i].trim();
    if (!/\s/.test(s)) noSpacesCount++;
    totalLen += s.length;
  }
  const avgLen = totalLen / n;
  if (noSpacesCount / n >= 0.95 && avgLen <= 40 && uniqueRatio >= 0.98 && n >= 15) {
    return true;
  }

  return false;
}

export async function profileDataset(dataset: ParsedDataset): Promise<DatasetProfile> {
  const startTime = performance.now();
  const { headers, rows } = dataset;
  const rowCount = rows.length;
  const columnCount = headers.length;

  // 1. Estimate memory & compute exact duplicate rows across ALL rows
  let totalChars = 0;
  const rowHashes = new Set<string>();
  let duplicateRowCount = 0;

  for (let r = 0; r < rowCount; r++) {
    const row = rows[r];
    let serialized = '';
    for (let c = 0; c < columnCount; c++) {
      const cell = row[c] ?? '';
      totalChars += cell.length;
      serialized += `${cell.length}:${cell}|`;
    }
    if (rowHashes.has(serialized)) {
      duplicateRowCount++;
    } else {
      rowHashes.add(serialized);
    }

    if (r > 0 && r % 25000 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  const memorySizeBytes =
    dataset.fileSizeBytes + rowCount * columnCount * 16 + totalChars * 2;
  const duplicateRowPct = rowCount > 0 ? (duplicateRowCount / rowCount) * 100 : 0;

  // 2. Profile each column across ALL rows
  const columns: ColumnProfile[] = [];
  const numericColumnVectors = new Map<string, Array<number | null>>();
  let totalMissingCells = 0;

  for (let c = 0; c < columnCount; c++) {
    const name = headers[c];
    const originalName = dataset.originalHeaders[c] ?? name;
    const headerPii = detectHeaderPiiCategories(name);
    const valuePiiSet = new Set<string>();

    let missingCount = 0;
    const nonMissingValues: string[] = [];
    const freqMap = new Map<string, number>();
    const uniqueLowerSet = new Set<string>();

    const parsedNumericValues: number[] = [];
    const columnNumericVector: Array<number | null> = new Array(rowCount).fill(null);
    let numericValidCount = 0;
    let numbersStoredAsTextCount = 0;
    const storedTextFormats = new Set<string>();

    let dateValidCount = 0;
    const dateFormatCounts = new Map<string, number>();

    let piiValueMatches = 0;
    let totalWords = 0;
    let totalLen = 0;

    for (let r = 0; r < rowCount; r++) {
      const raw = rows[r][c] ?? '';
      if (isMissingValue(raw)) {
        missingCount++;
        continue;
      }

      const trimmed = raw.trim();
      nonMissingValues.push(trimmed);
      freqMap.set(trimmed, (freqMap.get(trimmed) ?? 0) + 1);
      uniqueLowerSet.add(trimmed.toLowerCase());

      totalLen += trimmed.length;
      totalWords += trimmed.split(/\s+/).length;

      // Numeric parse check
      const numRes = parseNumericValue(trimmed);
      if (numRes.valid) {
        numericValidCount++;
        parsedNumericValues.push(numRes.value);
        columnNumericVector[r] = numRes.value;
        if (numRes.storedAsTextFormat) {
          numbersStoredAsTextCount++;
          storedTextFormats.add(numRes.storedAsTextFormat);
        }
      }

      // Date check (skip plain numbers to avoid false positives)
      if (!numRes.valid) {
        const dateRes = detectDatePattern(trimmed);
        if (dateRes.valid && dateRes.formatLabel) {
          dateValidCount++;
          dateFormatCounts.set(
            dateRes.formatLabel,
            (dateFormatCounts.get(dateRes.formatLabel) ?? 0) + 1
          );
        }
      }

      // PII value check (sample up to first 500 non-missing rows + periodic check for speed)
      if (nonMissingValues.length <= 500 || r % 10 === 0) {
        const piiCat = detectValuePiiCategory(trimmed);
        if (piiCat) {
          piiValueMatches++;
          valuePiiSet.add(piiCat);
        }
      }
    }

    if (c % 5 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    totalMissingCells += missingCount;
    const nonMissingCount = nonMissingValues.length;
    const missingPct = rowCount > 0 ? (missingCount / rowCount) * 100 : 0;
    const uniqueCount = freqMap.size;

    const piiSampleDenominator = Math.min(nonMissingCount, 500) + Math.max(0, Math.floor((nonMissingCount - 500) / 10));
    const hasSignificantValuePii =
      piiSampleDenominator > 0 && piiValueMatches / piiSampleDenominator >= 0.15;

    const piiCategories = Array.from(new Set([...headerPii, ...(hasSignificantValuePii ? Array.from(valuePiiSet) : [])]));
    const piiDetected = piiCategories.length > 0;

    // Infer column type
    let inferredType: ColumnType = 'categorical';
    if (nonMissingCount === 0) {
      inferredType = 'categorical';
    } else if (isBooleanColumn(uniqueLowerSet)) {
      inferredType = 'boolean';
    } else if (dateValidCount / nonMissingCount >= 0.8) {
      inferredType = 'datetime';
    } else if (
      isLikelyIdColumn(nonMissingValues, uniqueCount, parsedNumericValues, numericValidCount)
    ) {
      inferredType = 'id';
    } else if (numericValidCount / nonMissingCount >= 0.85) {
      inferredType = 'numeric';
    } else {
      const avgWords = totalWords / nonMissingCount;
      const avgLen = totalLen / nonMissingCount;
      const uniqueRatio = uniqueCount / nonMissingCount;
      if (
        avgWords >= 4 ||
        avgLen >= 45 ||
        (avgWords >= 2.5 && uniqueRatio >= 0.6 && nonMissingCount >= 15)
      ) {
        inferredType = 'free_text';
      } else {
        inferredType = 'categorical';
      }
    }

    // Check mixed date formats
    const concreteDateFormats = Array.from(dateFormatCounts.keys()).filter(
      (f) => !f.includes('(or ')
    );
    const allDateFormats = Array.from(dateFormatCounts.keys());
    const mixedDateFormats =
      inferredType === 'datetime' &&
      (concreteDateFormats.length > 1 || allDateFormats.length > 2);

    const isConstant = uniqueCount <= 1;
    const isHighCardinality =
      (inferredType === 'categorical' || inferredType === 'free_text') &&
      nonMissingCount >= 20 &&
      (uniqueCount > 50 || uniqueCount / nonMissingCount > 0.5);

    const sampleValues: string[] = [];
    for (const [val] of freqMap.entries()) {
      sampleValues.push(val);
      if (sampleValues.length >= 5) break;
    }

    const maskedSampleValues = sampleValues.map((v) => maskPiiValue(v, piiCategories));

    let numericStats: NumericStats | undefined;
    if (inferredType === 'numeric' && parsedNumericValues.length > 0) {
      numericStats = computeNumericStats(parsedNumericValues);
      numericColumnVectors.set(name, columnNumericVector);
    } else if (
      inferredType === 'boolean' &&
      numericValidCount === nonMissingCount &&
      nonMissingCount > 0 &&
      !isConstant
    ) {
      // Allow binary 0/1 booleans to participate in correlation analysis
      numericColumnVectors.set(name, columnNumericVector);
    }

    let categoricalStats: CategoricalStats | undefined;
    if (inferredType === 'categorical' || inferredType === 'boolean') {
      categoricalStats = computeCategoricalStats(freqMap, nonMissingCount);
    }

    columns.push({
      name,
      originalName,
      index: c,
      inferredType,
      missingCount,
      missingPct,
      nonMissingCount,
      uniqueCount,
      sampleValues,
      maskedSampleValues,
      isConstant,
      isHighCardinality,
      numbersStoredAsTextCount,
      numbersStoredAsTextFormats: Array.from(storedTextFormats),
      mixedDateFormats,
      detectedDateFormats: allDateFormats,
      numericStats,
      categoricalStats,
      piiDetected,
      piiCategories,
    });
  }

  // 3. Compute Pearson Correlation Matrix for numeric (+ binary numeric) columns
  const corrColumns: string[] = [];
  for (const col of columns) {
    if (numericColumnVectors.has(col.name) && !col.isConstant) {
      corrColumns.push(col.name);
      if (corrColumns.length >= 25) break;
    }
  }

  const m = corrColumns.length;
  const matrix: number[][] = Array.from({ length: m }, () => new Array<number>(m).fill(0));
  const strongPairs: CorrelationPair[] = [];

  for (let i = 0; i < m; i++) {
    matrix[i][i] = 1;
    const vecA = numericColumnVectors.get(corrColumns[i])!;
    for (let j = i + 1; j < m; j++) {
      const vecB = numericColumnVectors.get(corrColumns[j])!;
      let count = 0;
      let sumA = 0;
      let sumB = 0;
      for (let r = 0; r < rowCount; r++) {
        const a = vecA[r];
        const b = vecB[r];
        if (a !== null && b !== null) {
          sumA += a;
          sumB += b;
          count++;
        }
      }
      let corr = 0;
      if (count >= 3) {
        const meanA = sumA / count;
        const meanB = sumB / count;
        let num = 0;
        let denA = 0;
        let denB = 0;
        for (let r = 0; r < rowCount; r++) {
          const a = vecA[r];
          const b = vecB[r];
          if (a !== null && b !== null) {
            const da = a - meanA;
            const db = b - meanB;
            num += da * db;
            denA += da * da;
            denB += db * db;
          }
        }
        const denom = Math.sqrt(denA * denB);
        corr = denom > 0 ? Number((num / denom).toFixed(4)) : 0;
      }
      matrix[i][j] = corr;
      matrix[j][i] = corr;
      if (Math.abs(corr) >= 0.5) {
        strongPairs.push({
          colA: corrColumns[i],
          colB: corrColumns[j],
          r: corr,
        });
      }
    }
  }
  strongPairs.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));

  const correlations: CorrelationMatrix = {
    columns: corrColumns,
    matrix,
    strongPairs: strongPairs.slice(0, 20),
  };

  // 4. Class balance for categorical & boolean columns (2 to 20 classes)
  const classBalances: ClassBalanceReport[] = [];
  for (const col of columns) {
    if (
      (col.inferredType === 'boolean' || col.inferredType === 'categorical') &&
      col.uniqueCount >= 2 &&
      col.uniqueCount <= 20 &&
      col.categoricalStats
    ) {
      const classes = col.categoricalStats.topValues.map((tv) => ({
        label: tv.value,
        count: tv.count,
        pct: tv.pct,
      }));
      const maxC = classes[0]?.count ?? 1;
      const minC = classes[classes.length - 1]?.count ?? 1;
      const imbalanceRatio = minC > 0 ? Number((maxC / minC).toFixed(2)) : maxC;
      const minPct = classes[classes.length - 1]?.pct ?? 100;
      classBalances.push({
        column: col.name,
        totalNonMissing: col.nonMissingCount,
        classes,
        imbalanceRatio,
        isImbalanced: imbalanceRatio >= 3 || minPct < 10,
      });
    }
  }

  // 5. Build Data Quality Issues List with Severity
  const qualityIssues: DataQualityIssue[] = [];
  let issueIdx = 1;

  if (dataset.headerIssues.length > 0) {
    const blankCount = dataset.headerIssues.filter((h) => h.type === 'blank').length;
    const dupCount = dataset.headerIssues.filter((h) => h.type === 'duplicate').length;
    qualityIssues.push({
      id: `dq-${issueIdx++}`,
      severity: 'warning',
      category: 'Schema & Headers',
      title: 'Header normalization applied',
      description: `Detected ${blankCount} blank header(s) and ${dupCount} duplicate header(s). Columns were automatically renamed to ensure unambiguous profiling.`,
      affectedColumns: dataset.headerIssues.map((h) => h.resolved),
      metricValue: `${dataset.headerIssues.length} column(s)`,
    });
  }

  if (duplicateRowCount > 0) {
    qualityIssues.push({
      id: `dq-${issueIdx++}`,
      severity: duplicateRowPct >= 5 ? 'critical' : 'warning',
      category: 'Duplicates',
      title: 'Exact duplicate rows detected',
      description: `${duplicateRowCount.toLocaleString()} row(s) (${duplicateRowPct.toFixed(1)}%) are exact duplicates across all columns, which can bias training and inflate validation scores if not deduplicated.`,
      affectedColumns: [],
      metricValue: `${duplicateRowCount.toLocaleString()} rows (${duplicateRowPct.toFixed(1)}%)`,
    });
  }

  const highMissingCols = columns.filter((c) => c.missingPct >= 40);
  const modMissingCols = columns.filter((c) => c.missingPct >= 5 && c.missingPct < 40);
  const lowMissingCols = columns.filter((c) => c.missingCount > 0 && c.missingPct < 5);

  if (highMissingCols.length > 0) {
    qualityIssues.push({
      id: `dq-${issueIdx++}`,
      severity: 'critical',
      category: 'Missingness',
      title: 'High missing-value rate (>=40%)',
      description: `${highMissingCols.length} column(s) have 40% or more missing values (including "", NA, N/A, null, ?, -). Consider dropping or adding explicit missingness indicators.`,
      affectedColumns: highMissingCols.map((c) => c.name),
      metricValue: `Up to ${Math.max(...highMissingCols.map((c) => c.missingPct)).toFixed(1)}% missing`,
    });
  }
  if (modMissingCols.length > 0) {
    qualityIssues.push({
      id: `dq-${issueIdx++}`,
      severity: 'warning',
      category: 'Missingness',
      title: 'Moderate missing values (5%–40%)',
      description: `${modMissingCols.length} column(s) require imputation (median/KNN for numeric, mode/missing category for categorical).`,
      affectedColumns: modMissingCols.map((c) => c.name),
      metricValue: `${modMissingCols.length} column(s)`,
    });
  }
  if (lowMissingCols.length > 0) {
    qualityIssues.push({
      id: `dq-${issueIdx++}`,
      severity: 'info',
      category: 'Missingness',
      title: 'Minor missing values (<5%)',
      description: `${lowMissingCols.length} column(s) contain sparse missing tokens (<5%).`,
      affectedColumns: lowMissingCols.map((c) => c.name),
      metricValue: `${lowMissingCols.length} column(s)`,
    });
  }

  const constantCols = columns.filter((c) => c.isConstant);
  if (constantCols.length > 0) {
    qualityIssues.push({
      id: `dq-${issueIdx++}`,
      severity: 'warning',
      category: 'Zero Variance',
      title: 'Constant / single-value columns',
      description: `${constantCols.length} column(s) carry zero variance across all non-missing rows and provide no predictive signal.`,
      affectedColumns: constantCols.map((c) => c.name),
      metricValue: `${constantCols.length} column(s)`,
    });
  }

  const idCols = columns.filter((c) => c.inferredType === 'id');
  if (idCols.length > 0) {
    qualityIssues.push({
      id: `dq-${issueIdx++}`,
      severity: 'info',
      category: 'Identifiers',
      title: 'Identifier columns detected',
      description: `${idCols.length} column(s) appear to be unique record identifiers and should be excluded from predictive model features to prevent memorization.`,
      affectedColumns: idCols.map((c) => c.name),
      metricValue: `${idCols.length} column(s)`,
    });
  }

  const highCardCols = columns.filter((c) => c.isHighCardinality);
  if (highCardCols.length > 0) {
    qualityIssues.push({
      id: `dq-${issueIdx++}`,
      severity: 'warning',
      category: 'Cardinality',
      title: 'High-cardinality categorical/text columns',
      description: `${highCardCols.length} column(s) have high unique level counts. Avoid naive one-hot encoding; prefer target encoding, frequency encoding, hashing, or embeddings.`,
      affectedColumns: highCardCols.map((c) => c.name),
      metricValue: `${highCardCols.length} column(s)`,
    });
  }

  const textNumCols = columns.filter((c) => c.numbersStoredAsTextCount > 0);
  if (textNumCols.length > 0) {
    const formats = Array.from(new Set(textNumCols.flatMap((c) => c.numbersStoredAsTextFormats)));
    qualityIssues.push({
      id: `dq-${issueIdx++}`,
      severity: 'warning',
      category: 'Formatting',
      title: 'Numbers stored as formatted text',
      description: `${textNumCols.length} column(s) contain formatted numeric strings (${formats.join(', ')}). Strip symbols/commas and cast to numeric floats before modeling.`,
      affectedColumns: textNumCols.map((c) => c.name),
      metricValue: `${textNumCols.length} column(s)`,
    });
  }

  const mixedDateCols = columns.filter((c) => c.mixedDateFormats);
  if (mixedDateCols.length > 0) {
    qualityIssues.push({
      id: `dq-${issueIdx++}`,
      severity: 'critical',
      category: 'Date Formats',
      title: 'Mixed date formats in datetime column',
      description: `${mixedDateCols.length} datetime column(s) mix multiple date format conventions, which can cause silent parsing errors or swapped day/month values.`,
      affectedColumns: mixedDateCols.map((c) => c.name),
      metricValue: `${mixedDateCols.length} column(s)`,
    });
  }

  const inconsistentCatCols = columns.filter(
    (c) => c.categoricalStats && c.categoricalStats.inconsistentGroups.length > 0
  );
  if (inconsistentCatCols.length > 0) {
    qualityIssues.push({
      id: `dq-${issueIdx++}`,
      severity: 'warning',
      category: 'Text Consistency',
      title: 'Inconsistent casing or spelling in categories',
      description: `${inconsistentCatCols.length} categorical column(s) contain case differences, extra whitespace, or near-duplicate spellings that split identical categories.`,
      affectedColumns: inconsistentCatCols.map((c) => c.name),
      metricValue: `${inconsistentCatCols.length} column(s)`,
    });
  }

  const outlierCols = columns.filter(
    (c) => c.numericStats && c.numericStats.iqrOutlierPct >= 5
  );
  if (outlierCols.length > 0) {
    qualityIssues.push({
      id: `dq-${issueIdx++}`,
      severity: 'warning',
      category: 'Outliers',
      title: 'Substantial IQR outliers (>=5% of values)',
      description: `${outlierCols.length} numeric column(s) have >=5% points beyond 1.5×IQR fences. Consider robust scaling, winsorization, or tree-based models.`,
      affectedColumns: outlierCols.map((c) => c.name),
      metricValue: `Up to ${Math.max(...outlierCols.map((c) => c.numericStats!.iqrOutlierPct)).toFixed(1)}%`,
    });
  }

  const skewedCols = columns.filter(
    (c) => c.numericStats && Math.abs(c.numericStats.skew) >= 2
  );
  if (skewedCols.length > 0) {
    qualityIssues.push({
      id: `dq-${issueIdx++}`,
      severity: 'info',
      category: 'Distribution',
      title: 'Strongly skewed numeric distributions (|skew| >= 2)',
      description: `${skewedCols.length} numeric column(s) exhibit heavy skewness; linear or distance-based models will benefit from log/Yeo-Johnson transforms.`,
      affectedColumns: skewedCols.map((c) => c.name),
      metricValue: `${skewedCols.length} column(s)`,
    });
  }

  const collinearPairs = strongPairs.filter((p) => Math.abs(p.r) >= 0.85);
  if (collinearPairs.length > 0) {
    const affected = Array.from(new Set(collinearPairs.flatMap((p) => [p.colA, p.colB])));
    qualityIssues.push({
      id: `dq-${issueIdx++}`,
      severity: 'warning',
      category: 'Multicollinearity',
      title: 'Strong feature collinearity (|r| >= 0.85)',
      description: `${collinearPairs.length} numeric column pair(s) are highly correlated. Linear models may suffer unstable coefficients without regularization or feature selection.`,
      affectedColumns: affected,
      metricValue: `Max |r| = ${Math.max(...collinearPairs.map((p) => Math.abs(p.r))).toFixed(2)}`,
    });
  }

  const imbalancedCols = classBalances.filter((cb) => cb.isImbalanced);
  if (imbalancedCols.length > 0) {
    qualityIssues.push({
      id: `dq-${issueIdx++}`,
      severity: 'warning',
      category: 'Class Balance',
      title: 'Class imbalance in categorical/boolean columns',
      description: `${imbalancedCols.length} potential target column(s) have imbalanced class ratios (>=3:1). If used for classification, apply stratified splits, class weights, or PR-AUC evaluation.`,
      affectedColumns: imbalancedCols.map((cb) => cb.column),
      metricValue: `Max ratio ${Math.max(...imbalancedCols.map((cb) => cb.imbalanceRatio)).toFixed(1)}:1`,
    });
  }

  const piiColumns = columns.filter((c) => c.piiDetected).map((c) => c.name);
  if (piiColumns.length > 0) {
    qualityIssues.push({
      id: `dq-${issueIdx++}`,
      severity: 'info',
      category: 'Privacy & PII',
      title: 'Potential personal data masked before AI advisory',
      description: `${piiColumns.length} column(s) matched personal data patterns (email, phone, name, ID, or address) and were automatically masked in samples sent to the AI advisor.`,
      affectedColumns: piiColumns,
      metricValue: `${piiColumns.length} column(s)`,
    });
  }

  // Sort issues: critical first, then warning, then info
  const severityRank = { critical: 0, warning: 1, info: 2 };
  qualityIssues.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  // 6. Build up to 10 sample rows (both raw for local preview if needed, and masked for Gemini)
  const sampleCount = Math.min(10, rowCount);
  const rawSampleRows: Array<Record<string, string>> = [];
  const maskedSampleRows: Array<Record<string, string>> = [];

  for (let r = 0; r < sampleCount; r++) {
    const rawObj: Record<string, string> = {};
    const maskedObj: Record<string, string> = {};
    for (let c = 0; c < columnCount; c++) {
      const col = columns[c];
      const val = rows[r][c] ?? '';
      rawObj[col.name] = val;
      maskedObj[col.name] = isMissingValue(val) ? '' : maskPiiValue(val, col.piiCategories);
    }
    rawSampleRows.push(rawObj);
    maskedSampleRows.push(maskedObj);
  }

  const totalCells = rowCount * columnCount;
  const totalMissingPct = totalCells > 0 ? (totalMissingCells / totalCells) * 100 : 0;

  return {
    fileName: dataset.fileName,
    fileSizeBytes: dataset.fileSizeBytes,
    memorySizeBytes,
    fileType: dataset.fileType,
    sheetNames: dataset.sheetNames,
    selectedSheet: dataset.selectedSheet,
    encoding: dataset.encoding,
    delimiter: dataset.delimiter,
    rowCount,
    columnCount,
    duplicateRowCount,
    duplicateRowPct,
    totalMissingCells,
    totalMissingPct,
    headerIssues: dataset.headerIssues,
    columns,
    correlations,
    classBalances,
    qualityIssues,
    rawSampleRows,
    maskedSampleRows,
    piiColumns,
    profileDurationMs: Math.round(performance.now() - startTime),
  };
}
