import type { AdvisorResponse, AnalyzeRequestPayload, DatasetProfile } from '../types/analysis';

export interface AnalyzeApiError {
  message: string;
  code: string;
  retryable: boolean;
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

        return {
          name: col.name,
          inferredType: col.inferredType,
          missingCount: col.missingCount,
          missingPct: Number(col.missingPct.toFixed(2)),
          uniqueCount: col.uniqueCount,
          sampleValues: col.maskedSampleValues,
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
      correlations: profile.correlations,
      classBalances: profile.classBalances,
      qualityIssues: profile.qualityIssues,
    },
    sampleRows: profile.maskedSampleRows.slice(0, 10),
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
    const errObj: AnalyzeApiError = {
      message: 'Network error communicating with the analysis server. Please retry.',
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
    const errObj: AnalyzeApiError = {
      message: `Server returned an unexpected response (HTTP ${res.status}). Please retry.`,
      code: 'BAD_GATEWAY',
      retryable: true,
    };
    throw errObj;
  }

  if (!res.ok) {
    const data = json as Partial<AnalyzeApiError> & { error?: string };
    const errObj: AnalyzeApiError = {
      message: data.error ?? data.message ?? `Analysis failed (HTTP ${res.status}).`,
      code: data.code ?? 'SERVER_ERROR',
      retryable: data.retryable ?? res.status >= 500,
    };
    throw errObj;
  }

  return json as AdvisorResponse;
}
