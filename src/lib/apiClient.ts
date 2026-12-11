import type { AdvisorResponse, AnalyzeRequestPayload, DatasetProfile } from '../types/analysis';

export interface AnalyzeApiError {
  message: string;
  code: string;
  status?: number;
  retryable: boolean;
}

function summarizeNonJsonBody(rawText: string): string {
  const withoutScripts = rawText
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!withoutScripts) return 'Empty response body';
  return withoutScripts.length > 260 ? `${withoutScripts.slice(0, 260)}…` : withoutScripts;
}

function formatHttpStatus(res: Response): string {
  return res.statusText ? `HTTP ${res.status} ${res.statusText}` : `HTTP ${res.status}`;
}

export function buildAnalyzePayload(
  profile: DatasetProfile,
  businessQuestion?: string,
  targetColumn?: string
): AnalyzeRequestPayload {
  return {
    profile: {
      fileName: profile.fileName,
      fileType: profile.fileType,
      rowCount: profile.rowCount,
      columnCount: profile.columnCount,
      memorySizeBytes: profile.memorySizeBytes,
      duplicateRowCount: profile.duplicateRowCount,
      duplicateRowPct: Number(profile.duplicateRowPct.toFixed(2)),
      totalMissingPct: Number(profile.totalMissingPct.toFixed(2)),
      columns: profile.columns.map((col) => {
        const numericSummary = col.numericStats
          ? {
              count: col.numericStats.count,
              mean: Number(col.numericStats.mean.toFixed(4)),
              median: Number(col.numericStats.median.toFixed(4)),
              std: Number(col.numericStats.std.toFixed(4)),
              min: Number(col.numericStats.min.toFixed(4)),
              max: Number(col.numericStats.max.toFixed(4)),
              q1: Number(col.numericStats.q1.toFixed(4)),
              q3: Number(col.numericStats.q3.toFixed(4)),
              iqr: Number(col.numericStats.iqr.toFixed(4)),
              skew: Number(col.numericStats.skew.toFixed(4)),
              iqrOutlierCount: col.numericStats.iqrOutlierCount,
              iqrOutlierPct: Number(col.numericStats.iqrOutlierPct.toFixed(2)),
              zeroCount: col.numericStats.zeroCount,
              negativeCount: col.numericStats.negativeCount,
            }
          : undefined;

        const catSummary = col.categoricalStats
          ? {
              topValues: col.categoricalStats.topValues.slice(0, 6).map((tv) => ({
                value: col.piiDetected ? '[MASKED_PII]' : tv.value,
                count: tv.count,
                pct: Number(tv.pct.toFixed(2)),
              })),
              rareLevelsCount: col.categoricalStats.rareLevelsCount,
              inconsistentGroupCount: col.categoricalStats.inconsistentGroups.length,
            }
          : undefined;

        const truncateCell = (s: string) => (s.length > 140 ? `${s.slice(0, 140)}…` : s);

        return {
          name: col.name,
          inferredType: col.inferredType,
          missingCount: col.missingCount,
          missingPct: Number(col.missingPct.toFixed(2)),
          uniqueCount: col.uniqueCount,
          sampleValues: col.maskedSampleValues.slice(0, 4).map(truncateCell),
          isConstant: col.isConstant,
          isHighCardinality: col.isHighCardinality,
          numbersStoredAsTextCount: col.numbersStoredAsTextCount,
          numbersStoredAsTextFormats: col.numbersStoredAsTextFormats,
          mixedDateFormats: col.mixedDateFormats,
          detectedDateFormats: col.detectedDateFormats,
          numericStats: numericSummary,
          categoricalStats: catSummary,
          piiDetected: col.piiDetected,
          piiCategories: col.piiCategories,
        };
      }),
      correlations: {
        columns: profile.correlations.columns.slice(0, 15),
        matrix: profile.correlations.matrix.slice(0, 15).map((row) => row.slice(0, 15)),
        strongPairs: profile.correlations.strongPairs,
      },
      classBalances: profile.classBalances,
      qualityIssues: profile.qualityIssues,
    },
    sampleRows: profile.maskedSampleRows.slice(0, 10).map((row) => {
      const compactRow: Record<string, string> = {};
      for (const [k, v] of Object.entries(row)) {
        compactRow[k] = v.length > 140 ? `${v.slice(0, 140)}…` : v;
      }
      return compactRow;
    }),
    businessQuestion: businessQuestion?.trim() || undefined,
    targetColumn: targetColumn?.trim() || undefined,
  };
}

export async function requestAdvisorAnalysis(
  profile: DatasetProfile,
  businessQuestion?: string,
  targetColumn?: string,
  signal?: AbortSignal
): Promise<AdvisorResponse> {
  const payload = buildAnalyzePayload(profile, businessQuestion, targetColumn);

  let res: Response;
  try {
    res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const detail = err instanceof Error ? err.message : String(err);
    const errObj: AnalyzeApiError = {
      message: `Network error calling POST /api/analyze: ${detail}`,
      code: 'NETWORK_ERROR',
      retryable: true,
    };
    throw errObj;
  }

  const text = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    const snippet = summarizeNonJsonBody(text);
    const errObj: AnalyzeApiError = {
      message: `${formatHttpStatus(res)} from POST /api/analyze: ${snippet}`,
      code: res.status === 404 ? 'ENDPOINT_NOT_FOUND' : 'NON_JSON_RESPONSE',
      status: res.status,
      retryable: res.status >= 500 || res.status === 404,
    };
    throw errObj;
  }

  if (!res.ok) {
    const data = json as Partial<AnalyzeApiError> & { error?: string; status?: number };
    const serverMsg = data.error ?? data.message ?? 'Unexpected server error.';
    const statusLabel = formatHttpStatus(res);
    const formattedMessage = serverMsg.startsWith(`HTTP ${res.status}`)
      ? serverMsg
      : `${statusLabel} — ${serverMsg}`;
    const errObj: AnalyzeApiError = {
      message: formattedMessage,
      code: data.code ?? 'SERVER_ERROR',
      status: data.status ?? res.status,
      retryable: data.retryable ?? res.status >= 500,
    };
    throw errObj;
  }

  return json as AdvisorResponse;
}
