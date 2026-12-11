import React, { useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import type { AdvisorResponse, ColumnProfile, ColumnType, DatasetProfile } from '../types/analysis';
import type { AnalyzeApiError } from '../lib/apiClient';
import { formatBytes, formatNumber, formatTypeLabel } from '../lib/formatters';
import { DistributionExplorer } from './Charts';

interface OverviewTabProps {
  profile: DatasetProfile;
  advisor: AdvisorResponse | null;
  aiLoading: boolean;
  aiError: AnalyzeApiError | null;
  onRetryAi: () => void;
}

const TYPE_FILTERS: Array<{ value: 'all' | ColumnType; label: string }> = [
  { value: 'all', label: 'All Columns' },
  { value: 'numeric', label: 'Numeric' },
  { value: 'categorical', label: 'Categorical' },
  { value: 'boolean', label: 'Boolean' },
  { value: 'datetime', label: 'Datetime' },
  { value: 'free_text', label: 'Free Text' },
  { value: 'id', label: 'Identifier' },
];

export const OverviewTab: React.FC<OverviewTabProps> = ({
  profile,
  advisor,
  aiLoading,
  aiError,
  onRetryAi,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ColumnType>('all');
  const [expandedCol, setExpandedCol] = useState<string | null>(null);
  const [showMaskedSamples, setShowMaskedSamples] = useState(true);

  const filteredColumns = useMemo(() => {
    return profile.columns.filter((col) => {
      if (typeFilter !== 'all' && col.inferredType !== typeFilter) return false;
      if (search.trim() !== '') {
        const q = search.toLowerCase();
        return col.name.toLowerCase().includes(q) || col.inferredType.toLowerCase().includes(q);
      }
      return true;
    });
  }, [profile.columns, search, typeFilter]);

  const typeCounts = useMemo(() => {
    const counts: Record<ColumnType, number> = {
      numeric: 0,
      categorical: 0,
      boolean: 0,
      datetime: 0,
      free_text: 0,
      id: 0,
    };
    for (const c of profile.columns) counts[c.inferredType]++;
    return counts;
  }, [profile.columns]);

  const sampleRowsToShow = showMaskedSamples ? profile.maskedSampleRows : profile.rawSampleRows;

  return (
    <div className="space-y-8">
      {/* KPI Summary Strip */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-4">
            <div className="text-xs text-slate-500">Rows</div>
            <div className="text-xl font-display font-semibold text-slate-900 font-mono tabular-nums mt-1">
              {profile.rowCount.toLocaleString()}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Columns</div>
            <div className="text-xl font-display font-semibold text-slate-900 font-mono tabular-nums mt-1">
              {profile.columnCount.toLocaleString()}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Memory Footprint</div>
            <div className="text-xl font-display font-semibold text-slate-900 font-mono tabular-nums mt-1">
              {formatBytes(profile.memorySizeBytes)}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Duplicate Rows</div>
            <div className="text-xl font-display font-semibold text-slate-900 font-mono tabular-nums mt-1">
              {profile.duplicateRowCount.toLocaleString()}
              <span className="text-xs font-normal text-slate-500 ml-1.5">
                ({profile.duplicateRowPct.toFixed(1)}%)
              </span>
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Missing Cells</div>
            <div className="text-xl font-display font-semibold text-slate-900 font-mono tabular-nums mt-1">
              {profile.totalMissingPct.toFixed(1)}%
              <span className="text-xs font-normal text-slate-500 ml-1.5">
                ({profile.totalMissingCells.toLocaleString()})
              </span>
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Quality Flags</div>
            <div className="text-xl font-display font-semibold text-slate-900 font-mono tabular-nums mt-1">
              {profile.qualityIssues.length}
              <span className="text-xs font-normal text-slate-500 ml-1.5">
                ({profile.qualityIssues.filter((i) => i.severity === 'critical').length} critical)
              </span>
            </div>
          </div>
        </div>
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>
            Type breakdown: Numeric ({typeCounts.numeric}) · Categorical ({typeCounts.categorical}) · Boolean ({typeCounts.boolean}) · Datetime ({typeCounts.datetime}) · Free Text ({typeCounts.free_text}) · Identifier ({typeCounts.id})
          </span>
          <span className="text-slate-400">·</span>
          <span className="font-mono tabular-nums">
            Encoding: {profile.encoding}
            {profile.delimiter ? ` · Delimiter: "${profile.delimiter}"` : ''}
          </span>
        </div>
      </section>

      {/* AI Dataset Summary & Domain */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-base font-display font-semibold text-slate-900">
            Dataset Summary &amp; Likely Domain
          </h3>
          {!aiLoading && !advisor && (
            <button
              type="button"
              onClick={onRetryAi}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {aiError ? 'Retry Analysis' : 'Generate AI Summary'}
            </button>
          )}
        </div>

        {aiLoading && (
          <div className="space-y-3">
            <div className="text-xs text-slate-500">
              Inferring likely domain, readiness, and structural observations...
            </div>
            <div className="space-y-2.5 animate-pulse">
              <div className="h-4 bg-slate-200 rounded w-3/4" />
              <div className="h-4 bg-slate-200 rounded w-full" />
              <div className="h-4 bg-slate-200 rounded w-5/6" />
            </div>
          </div>
        )}

        {!aiLoading && aiError && (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-red-50 border border-red-200 rounded-md">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-medium text-red-900">
                    AI Advisory Unavailable{aiError.status ? ` (HTTP ${aiError.status})` : ''}
                  </div>
                  <div className="text-xs text-red-700 mt-0.5 break-words">{aiError.message}</div>
                  {aiError.code && (
                    <div className="text-[11px] font-mono text-red-600 mt-1">Code: {aiError.code}</div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onRetryAi}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Analysis
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Deterministic summary: <span className="font-mono text-slate-800">{profile.fileName}</span> has{' '}
              {profile.rowCount.toLocaleString()} rows and {profile.columnCount} columns ({typeCounts.numeric} numeric,{' '}
              {typeCounts.categorical} categorical, {typeCounts.boolean} boolean, {typeCounts.datetime} datetime,{' '}
              {typeCounts.free_text} free text, {typeCounts.id} identifier), with{' '}
              {profile.totalMissingPct.toFixed(1)}% missing cells and {profile.duplicateRowCount.toLocaleString()} duplicate rows.
            </p>
          </div>
        )}

        {!aiLoading && !aiError && !advisor && (
          <p className="text-sm text-slate-600 leading-relaxed">
            Deterministic profile loaded for <span className="font-mono text-slate-800">{profile.fileName}</span> ({profile.rowCount.toLocaleString()} rows × {profile.columnCount} columns). Click <strong className="font-medium text-slate-900">Generate AI Summary</strong> to infer the domain and generate modeling recommendations.
          </p>
        )}

        {!aiLoading && !aiError && advisor && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-slate-50 border border-slate-200 rounded-md text-xs">
              <div>
                <div className="text-slate-500 font-medium">Likely Domain</div>
                <div className="text-sm font-semibold text-slate-900 mt-0.5">
                  {advisor.datasetSummary?.likelyDomain || 'General Tabular Dataset'}
                </div>
              </div>
              <div>
                <div className="text-slate-500 font-medium">Data Readiness</div>
                <div className="text-sm text-slate-800 mt-0.5 leading-snug">
                  {advisor.datasetSummary?.dataReadiness || 'See Data Quality tab for details.'}
                </div>
              </div>
            </div>

            <p className="text-sm text-slate-700 leading-relaxed max-w-4xl">
              {advisor.datasetSummary?.overview}
            </p>

            {(advisor.datasetSummary?.keyObservations?.length ?? 0) > 0 && (
              <div className="pt-3 border-t border-slate-100">
                <div className="text-xs font-medium text-slate-500 mb-2">Key Structural Observations</div>
                <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 text-sm text-slate-700">
                  {(advisor.datasetSummary?.keyObservations ?? []).map((obs, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-blue-600 font-mono text-xs mt-1">•</span>
                      <span>{obs}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Column Profile Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-display font-semibold text-slate-900">
              Column Profiles
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Deterministic schema and distribution metrics computed across all {profile.rowCount.toLocaleString()} rows. Click a row to expand full statistics.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter columns..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 w-48"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto max-w-full">
              {TYPE_FILTERS.map((f) => {
                const count = f.value === 'all' ? profile.columns.length : typeCounts[f.value];
                if (f.value !== 'all' && count === 0) return null;
                const active = typeFilter === f.value;
                return (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setTypeFilter(f.value)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label} ({count})
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 pl-4 pr-3">Column</th>
                <th className="py-2.5 px-3">Inferred Type</th>
                <th className="py-2.5 px-3 text-right">Missing</th>
                <th className="py-2.5 px-3 text-right">Unique</th>
                <th className="py-2.5 px-3">Summary / Flags</th>
                <th className="py-2.5 pl-3 pr-4">Sample Values</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {filteredColumns.map((col) => {
                const isExpanded = expandedCol === col.name;
                return (
                  <ColumnTableRow
                    key={col.name}
                    col={col}
                    isExpanded={isExpanded}
                    onToggle={() => setExpandedCol(isExpanded ? null : col.name)}
                  />
                );
              })}
              {filteredColumns.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No columns match the current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Distribution Explorer */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <DistributionExplorer columns={profile.columns} />
      </section>

      {/* Sample Rows Preview */}
      {sampleRowsToShow.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900">
                Sample Rows Preview (First {sampleRowsToShow.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                {profile.piiColumns.length > 0
                  ? `${profile.piiColumns.length} column(s) with personal data patterns are masked before any data leaves your browser.`
                  : 'No personal data columns flagged; up to 10 sample rows are shared with the AI advisor.'}
              </p>
            </div>
            {profile.piiColumns.length > 0 && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md self-start">
                <button
                  type="button"
                  onClick={() => setShowMaskedSamples(true)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showMaskedSamples ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Masked (Sent to AI)
                </button>
                <button
                  type="button"
                  onClick={() => setShowMaskedSamples(false)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    !showMaskedSamples ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Local Raw Values
                </button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-mono text-slate-600">
                  <th className="py-2 pl-4 pr-3">#</th>
                  {profile.columns.map((c) => (
                    <th key={c.name} className="py-2 px-3 whitespace-nowrap">
                      {c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono">
                {sampleRowsToShow.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50">
                    <td className="py-2 pl-4 pr-3 text-slate-400 tabular-nums">{rIdx + 1}</td>
                    {profile.columns.map((c) => (
                      <td
                        key={c.name}
                        className="py-2 px-3 max-w-[200px] truncate text-slate-700"
                        title={row[c.name] ?? ''}
                      >
                        {row[c.name] === '' ? (
                          <span className="text-slate-400 italic">missing</span>
                        ) : (
                          row[c.name]
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};

interface ColumnTableRowProps {
  col: ColumnProfile;
  isExpanded: boolean;
  onToggle: () => void;
}

const ColumnTableRow: React.FC<ColumnTableRowProps> = ({ col, isExpanded, onToggle }) => {
  const flags: string[] = [];
  if (col.isConstant) flags.push('Constant');
  if (col.isHighCardinality) flags.push('High cardinality');
  if (col.numbersStoredAsTextCount > 0) {
    flags.push(`Text numbers (${col.numbersStoredAsTextFormats.join(', ')})`);
  }
  if (col.mixedDateFormats) flags.push('Mixed date formats');
  if (col.categoricalStats && col.categoricalStats.inconsistentGroups.length > 0) {
    flags.push(`${col.categoricalStats.inconsistentGroups.length} inconsistent spelling/case`);
  }
  if (col.piiDetected) flags.push(`PII masked (${col.piiCategories.join(', ')})`);

  const quickSummary = col.numericStats
    ? `Mean ${formatNumber(col.numericStats.mean)} · Median ${formatNumber(col.numericStats.median)} · Std ${formatNumber(col.numericStats.std)}`
    : col.categoricalStats && col.categoricalStats.topValues.length > 0
      ? `Top: ${col.piiDetected ? '[MASKED_PII]' : col.categoricalStats.topValues[0].value} (${col.categoricalStats.topValues[0].pct.toFixed(1)}%)`
      : '—';

  return (
    <>
      <tr
        onClick={onToggle}
        className="hover:bg-slate-50 transition-colors cursor-pointer"
      >
        <td className="py-2.5 pl-4 pr-3 font-mono font-medium text-slate-900 whitespace-nowrap">
          <div className="flex items-center gap-1.5">
            {isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
            <span>{col.name}</span>
          </div>
        </td>
        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
          {formatTypeLabel(col.inferredType)}
        </td>
        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
          <span className={col.missingPct >= 40 ? 'text-red-700 font-semibold' : col.missingPct >= 5 ? 'text-amber-700' : 'text-slate-700'}>
            {col.missingCount.toLocaleString()} ({col.missingPct.toFixed(1)}%)
          </span>
        </td>
        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
          {col.uniqueCount.toLocaleString()}
        </td>
        <td className="py-2.5 px-3 text-slate-600 max-w-[280px]">
          <div className="truncate">{quickSummary}</div>
          {flags.length > 0 && (
            <div className="text-[11px] text-amber-700 truncate mt-0.5">
              {flags.join(' · ')}
            </div>
          )}
        </td>
        <td className="py-2.5 pl-3 pr-4 font-mono text-slate-500 max-w-[220px] truncate">
          {col.maskedSampleValues.length > 0 ? col.maskedSampleValues.slice(0, 3).join(', ') : '—'}
        </td>
      </tr>

      {isExpanded && (
        <tr className="bg-slate-50/80">
          <td colSpan={6} className="px-8 py-4 border-t border-slate-100">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {col.numericStats && (
                <div>
                  <div className="text-xs font-semibold text-slate-800 mb-2">
                    Numeric Distribution Metrics
                  </div>
                  <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-xs text-slate-700">
                    <div>Min: {formatNumber(col.numericStats.min)}</div>
                    <div>Q1: {formatNumber(col.numericStats.q1)}</div>
                    <div>Median: {formatNumber(col.numericStats.median)}</div>
                    <div>Mean: {formatNumber(col.numericStats.mean)}</div>
                    <div>Q3: {formatNumber(col.numericStats.q3)}</div>
                    <div>Max: {formatNumber(col.numericStats.max)}</div>
                    <div>Std: {formatNumber(col.numericStats.std)}</div>
                    <div>Skew: {formatNumber(col.numericStats.skew)}</div>
                    <div>IQR Outliers: {col.numericStats.iqrOutlierCount} ({col.numericStats.iqrOutlierPct.toFixed(1)}%)</div>
                  </div>
                </div>
              )}

              {col.categoricalStats && (
                <div>
                  <div className="text-xs font-semibold text-slate-800 mb-2">
                    Top Levels &amp; Consistency
                  </div>
                  <div className="space-y-1 text-xs text-slate-700">
                    {col.categoricalStats.topValues.slice(0, 5).map((tv) => (
                      <div key={tv.value} className="flex justify-between font-mono tabular-nums">
                        <span className="truncate mr-4">{col.piiDetected ? '[MASKED_PII]' : tv.value}</span>
                        <span>{tv.count.toLocaleString()} ({tv.pct.toFixed(1)}%)</span>
                      </div>
                    ))}
                    {col.categoricalStats.inconsistentGroups.length > 0 && !col.piiDetected && (
                      <div className="pt-2 text-amber-800">
                        Inconsistent variants:{' '}
                        {col.categoricalStats.inconsistentGroups
                          .slice(0, 3)
                          .map((g) => g.variants.map((v) => `"${v.value}"`).join(' / '))
                          .join('; ')}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div>
                <div className="text-xs font-semibold text-slate-800 mb-2">
                  Format &amp; Schema Diagnostics
                </div>
                <div className="space-y-1 text-xs text-slate-600">
                  <div>Original Header: <span className="font-mono text-slate-800">{col.originalName || '(blank)'}</span></div>
                  <div>Non-Missing Rows: <span className="font-mono tabular-nums text-slate-800">{col.nonMissingCount.toLocaleString()}</span></div>
                  {col.numbersStoredAsTextCount > 0 && (
                    <div className="text-amber-800">
                      Numbers stored as text: {col.numbersStoredAsTextCount.toLocaleString()} values ({col.numbersStoredAsTextFormats.join(', ')})
                    </div>
                  )}
                  {col.detectedDateFormats.length > 0 && (
                    <div>
                      Detected date formats: <span className="font-mono text-slate-800">{col.detectedDateFormats.join(', ')}</span>
                      {col.mixedDateFormats && (
                        <span className="text-red-700 font-medium ml-1">(Mixed formats)</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
};
