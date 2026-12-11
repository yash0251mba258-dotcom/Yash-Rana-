import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type { HeaderIssue, ParsedDataset } from '../types/analysis';

const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB safety ceiling

export interface LoadedUpload {
  fileType: 'csv' | 'xlsx' | 'xls';
  fileName: string;
  fileSizeBytes: number;
  sheetNames: string[];
  workbook?: XLSX.WorkBook;
  csvText?: string;
  encoding: string;
}

export class DatasetParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DatasetParseError';
  }
}

function getFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx + 1).toLowerCase().trim() : '';
}

function decodeBufferWithEncoding(buffer: ArrayBuffer): { text: string; encoding: string } {
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) {
    throw new DatasetParseError('The uploaded file is empty (0 bytes).');
  }

  // Check BOM signatures
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    const text = new TextDecoder('utf-8').decode(bytes.subarray(3));
    return { text, encoding: 'UTF-8 (BOM)' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    const text = new TextDecoder('utf-16le').decode(bytes.subarray(2));
    return { text, encoding: 'UTF-16LE' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    const text = new TextDecoder('utf-16be').decode(bytes.subarray(2));
    return { text, encoding: 'UTF-16BE' };
  }

  // Attempt strict UTF-8 decode first
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text, encoding: 'UTF-8' };
  } catch {
    // Fallback to Windows-1252 (superset of ISO-8859-1 / Latin-1)
    try {
      const text = new TextDecoder('windows-1252').decode(bytes);
      return { text, encoding: 'Windows-1252 / Latin-1' };
    } catch {
      const text = new TextDecoder('iso-8859-1').decode(bytes);
      return { text, encoding: 'ISO-8859-1' };
    }
  }
}

function countDelimiterOccurrencesOutsideQuotes(line: string, delimiter: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch === delimiter) {
      count++;
    }
  }
  return count;
}

function detectCsvDelimiter(text: string): string {
  const candidates = [',', ';', '\t', '|'];
  const sampleLines: string[] = [];

  // Extract first 25 logical lines (respecting quotes)
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < text.length && sampleLines.length < 25; i++) {
    const ch = text[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (current.trim().length > 0) {
        sampleLines.push(current);
      }
      current = '';
      if (ch === '\r' && text[i + 1] === '\n') i++;
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0 && sampleLines.length < 25) {
    sampleLines.push(current);
  }

  if (sampleLines.length === 0) return ',';

  let bestDelimiter = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = sampleLines.map((line) => countDelimiterOccurrencesOutsideQuotes(line, delim));
    const nonZeroCounts = counts.filter((c) => c > 0);
    if (nonZeroCounts.length === 0) continue;

    const first = counts[0];
    if (first === 0) continue;

    const matchingLines = counts.filter((c) => c === first).length;
    const consistency = matchingLines / counts.length;
    // Prefer high consistency across lines and reasonable column counts
    const score = consistency * 100 + Math.min(first, 20);
    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delim;
    }
  }

  return bestDelimiter;
}

function normalizeHeadersAndRows(rawGrid: unknown[][]): {
  headers: string[];
  originalHeaders: string[];
  headerIssues: HeaderIssue[];
  rows: string[][];
} {
  // Trim trailing completely empty rows
  const nonEmptyRows = rawGrid.filter((row) =>
    Array.isArray(row) && row.some((cell) => cell !== null && cell !== undefined && String(cell).trim() !== '')
  );

  if (nonEmptyRows.length === 0) {
    throw new DatasetParseError('The dataset has no readable rows or headers.');
  }

  const rawHeaderRow = nonEmptyRows[0];
  const dataRowsRaw = nonEmptyRows.slice(1);

  if (dataRowsRaw.length === 0) {
    throw new DatasetParseError('The file contains column headers but 0 data rows.');
  }

  // Find max column width across header and data rows
  let maxCols = rawHeaderRow.length;
  for (let r = 0; r < Math.min(dataRowsRaw.length, 1000); r++) {
    if (dataRowsRaw[r].length > maxCols) {
      maxCols = dataRowsRaw[r].length;
    }
  }

  const originalHeaders: string[] = [];
  const headers: string[] = [];
  const headerIssues: HeaderIssue[] = [];
  const seenCounts = new Map<string, number>();

  for (let i = 0; i < maxCols; i++) {
    const rawVal = i < rawHeaderRow.length && rawHeaderRow[i] !== null && rawHeaderRow[i] !== undefined
      ? String(rawHeaderRow[i]).trim()
      : '';

    originalHeaders.push(rawVal);

    let baseName = rawVal;
    if (baseName === '') {
      baseName = `Unnamed_Col_${i + 1}`;
      headerIssues.push({
        type: 'blank',
        original: '(blank)',
        resolved: baseName,
        columnIndex: i,
      });
    }

    const existingCount = seenCounts.get(baseName) ?? 0;
    if (existingCount > 0) {
      let candidate = `${baseName}_${existingCount + 1}`;
      while (seenCounts.has(candidate)) {
        candidate = `${candidate}_dup`;
      }
      seenCounts.set(baseName, existingCount + 1);
      seenCounts.set(candidate, 1);
      headers.push(candidate);
      headerIssues.push({
        type: 'duplicate',
        original: baseName,
        resolved: candidate,
        columnIndex: i,
      });
    } else {
      seenCounts.set(baseName, 1);
      headers.push(baseName);
    }
  }

  const rows: string[][] = new Array(dataRowsRaw.length);
  for (let r = 0; r < dataRowsRaw.length; r++) {
    const src = dataRowsRaw[r];
    const row = new Array<string>(maxCols);
    for (let c = 0; c < maxCols; c++) {
      const val = c < src.length ? src[c] : '';
      if (val === null || val === undefined) {
        row[c] = '';
      } else {
        row[c] = typeof val === 'string' ? val : String(val);
      }
    }
    rows[r] = row;
  }

  return { headers, originalHeaders, headerIssues, rows };
}

export async function loadUploadedFile(file: File): Promise<LoadedUpload> {
  const ext = getFileExtension(file.name);
  if (ext !== 'csv' && ext !== 'xlsx' && ext !== 'xls') {
    throw new DatasetParseError(
      `Unsupported file format ".${ext || 'unknown'}". Please upload a .csv, .xlsx, or .xls file.`
    );
  }

  if (file.size === 0) {
    throw new DatasetParseError(`"${file.name}" is empty (0 bytes). Please upload a valid dataset.`);
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    throw new DatasetParseError(
      `"${file.name}" is ${mb} MB, which exceeds the 100 MB in-browser limit. Please upload a smaller file or split the dataset.`
    );
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    throw new DatasetParseError(`Unable to read "${file.name}". The file may be locked or corrupted.`);
  }

  if (ext === 'csv') {
    const { text, encoding } = decodeBufferWithEncoding(buffer);
    if (text.trim().length === 0) {
      throw new DatasetParseError(`"${file.name}" contains only whitespace and no data.`);
    }
    return {
      fileType: 'csv',
      fileName: file.name,
      fileSizeBytes: file.size,
      sheetNames: [],
      csvText: text,
      encoding,
    };
  }

  // Excel (.xlsx or .xls)
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, {
      type: 'array',
      raw: false,
      cellDates: false,
      cellNF: true,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Unknown error';
    throw new DatasetParseError(`Failed to parse Excel workbook "${file.name}": ${detail}`);
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new DatasetParseError(`Excel workbook "${file.name}" contains no sheets.`);
  }

  return {
    fileType: ext,
    fileName: file.name,
    fileSizeBytes: file.size,
    sheetNames: workbook.SheetNames,
    workbook,
    encoding: 'Excel Binary / XML',
  };
}

export async function parseLoadedUpload(
  loaded: LoadedUpload,
  sheetName?: string
): Promise<ParsedDataset> {
  if (loaded.fileType === 'csv') {
    const text = loaded.csvText ?? '';
    const delimiter = detectCsvDelimiter(text);

    // Yield to event loop so loading indicator paints cleanly
    await new Promise((r) => setTimeout(r, 0));

    const parsed = Papa.parse<string[]>(text, {
      delimiter,
      header: false,
      skipEmptyLines: 'greedy',
      quoteChar: '"',
      escapeChar: '"',
    });

    if (parsed.errors.length > 0 && parsed.data.length === 0) {
      throw new DatasetParseError(
        `CSV parsing failed: ${parsed.errors[0]?.message ?? 'Malformed CSV syntax'}`
      );
    }

    const { headers, originalHeaders, headerIssues, rows } = normalizeHeadersAndRows(parsed.data);
    return {
      fileName: loaded.fileName,
      fileSizeBytes: loaded.fileSizeBytes,
      fileType: 'csv',
      sheetNames: [],
      encoding: loaded.encoding,
      delimiter: delimiter === '\t' ? 'Tab (\\t)' : delimiter,
      headers,
      originalHeaders,
      headerIssues,
      rows,
    };
  }

  if (!loaded.workbook) {
    throw new DatasetParseError('Workbook data is missing.');
  }

  const targetSheet =
    sheetName && loaded.sheetNames.includes(sheetName) ? sheetName : loaded.sheetNames[0];
  const sheet = loaded.workbook.Sheets[targetSheet];

  if (!sheet) {
    throw new DatasetParseError(`Sheet "${targetSheet}" could not be found in the workbook.`);
  }

  await new Promise((r) => setTimeout(r, 0));

  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
    blankrows: false,
  });

  if (!grid || grid.length === 0) {
    throw new DatasetParseError(`Sheet "${targetSheet}" is empty. Please choose another sheet.`);
  }

  const { headers, originalHeaders, headerIssues, rows } = normalizeHeadersAndRows(grid);

  return {
    fileName: loaded.fileName,
    fileSizeBytes: loaded.fileSizeBytes,
    fileType: loaded.fileType,
    sheetNames: loaded.sheetNames,
    selectedSheet: targetSheet,
    encoding: loaded.encoding,
    headers,
    originalHeaders,
    headerIssues,
    rows,
  };
}
