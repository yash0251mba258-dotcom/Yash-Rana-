import React, { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, Info, RefreshCw } from 'lucide-react';
import type { AdvisorResponse, DatasetProfile, QualitySeverity } from '../types/analysis';
import type { AnalyzeApiError } from '../lib/apiClient';
import { ClassBalanceChart, CorrelationHeatmap, MissingValuesChart } from './Charts';

interface DataQualityTabProps {
  profile: DatasetProfile;
  advisor: AdvisorResponse | null;
  aiLoading: boolean;
  aiError: AnalyzeApiError | null;
  onRetryAi: () => void;
}

export const DataQualityTab: React.FC<DataQualityTabProps> = ({
  profile,
  advisor,
  aiLoading,
  aiError,
  onRetryAi,
}) => {
  const [severityFilter, setSeverityFilter] = useState<'all' | QualitySeverity>('all');

  const counts = useMemo(() => {
    const c = { critical: 0, warning: 0, info: 0 };
    for (const issue of profile.qualityIssues) c[issue.severity]++;
    return c;
  }, [profile.qualityIssues]);

  const filteredIssues = useMemo(() => {
    if (severityFilter === 'all') return profile.qualityIssues;
    return profile.qualityIssues.filter((i) => i.severity === severityFilter);
  }, [profile.qualityIssues, severityFilter]);

  const renderSeverityLabel = (severity: QualitySeverity) => {
    if (severity === 'critical') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          Critical
        </span>
      );
    }
    if (severity === 'warning') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          Warning
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 whitespace-nowrap">
        <Info className="w-3.5 h-3.5 shrink-0" />
        Info
      </span>
    );
  };

  return (
    <div className="space-y-8">
      {/* Deterministic Data Quality Issues List */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-display font-semibold text-slate-900">
              Data Quality Diagnostics
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Automated structural checks computed across all {profile.rowCount.toLocaleString()} rows and {profile.columnCount} columns.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md self-start">
            {(
              [
                { key: 'all', label: `All (${profile.qualityIssues.length})` },
                { key: 'critical', label: `Critical (${counts.critical})` },
                { key: 'warning', label: `Warning (${counts.warning})` },
                { key: 'info', label: `Info (${counts.info})` },
              ] as const
            ).map((btn) => (
              <button
                key={btn.key}
                type="button"
                onClick={() => setSeverityFilter(btn.key)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  severityFilter === btn.key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {filteredIssues.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No data quality issues in this severity category.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredIssues.map((issue) => (
              <div key={issue.id} className="p-5 flex flex-col md:flex-row md:items-start gap-4">
                <div className="md:w-36 shrink-0 space-y-1">
                  {renderSeverityLabel(issue.severity)}
                  <div className="text-xs text-slate-500">{issue.category}</div>
                  {issue.metricValue && (
                    <div className="text-xs font-mono tabular-nums text-slate-700 font-medium">
                      {issue.metricValue}
                    </div>
                  )}
                </div>

                <div className="flex-1 space-y-1.5">
                  <div className="text-sm font-semibold text-slate-900">{issue.title}</div>
                  <p className="text-sm text-slate-600 leading-relaxed">{issue.description}</p>
                  {issue.affectedColumns.length > 0 && (
                    <div className="text-xs text-slate-500 pt-1">
                      Affected columns:{' '}
                      <span className="font-mono text-slate-800">
                        {issue.affectedColumns.join(', ')}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Missing Values & Class Balance Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <section className="bg-white border border-slate-200 rounded-lg p-6">
          <h3 className="text-base font-display font-semibold text-slate-900 mb-1">
            Missing Values by Column
          </h3>
          <p className="text-xs text-slate-500 mb-5">
            Treats empty cells, NA, N/A, null, ?, and - as missing.
          </p>
          <MissingValuesChart columns={profile.columns} />
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-6">
          <h3 className="text-base font-display font-semibold text-slate-900 mb-1">
            Class Balance Explorer
          </h3>
          <p className="text-xs text-slate-500 mb-5">
            Inspects distribution balance for candidate categorical and boolean targets.
          </p>
          <ClassBalanceChart classBalances={profile.classBalances} />
        </section>
      </div>

      {/* Correlation Matrix */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <h3 className="text-base font-display font-semibold text-slate-900 mb-1">
          Numeric Correlation Matrix (Pearson r)
        </h3>
        <p className="text-xs text-slate-500 mb-5">
          Pairwise linear correlation computed across non-missing pairs in numeric and binary numeric columns.
        </p>
        <CorrelationHeatmap correlations={profile.correlations} />
      </section>

      {/* AI Preprocessing Roadmap */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-200">
          <h3 className="text-base font-display font-semibold text-slate-900">
            Recommended Preprocessing Steps
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Tailored transformations tied directly to observed columns in this dataset.
          </p>
        </div>

        {aiLoading && (
          <div className="p-6 space-y-4 animate-pulse">
            <div className="h-4 bg-slate-200 rounded w-1/3" />
            <div className="h-4 bg-slate-200 rounded w-5/6" />
            <div className="h-4 bg-slate-200 rounded w-2/3" />
          </div>
        )}

        {!aiLoading && aiError && (
          <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm text-red-700 break-words">{aiError.message}</div>
              {aiError.code && (
                <div className="text-[11px] font-mono text-red-600">Code: {aiError.code}</div>
              )}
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
        )}

        {!aiLoading && !aiError && advisor && (
          <div className="divide-y divide-slate-200">
            {advisor.preprocessingSteps.map((step, idx) => (
              <div key={idx} className="p-5 flex flex-col md:flex-row md:items-start gap-4">
                <div className="md:w-32 shrink-0 text-xs">
                  <div
                    className={`font-semibold uppercase tracking-wide ${
                      step.priority === 'high'
                        ? 'text-red-700'
                        : step.priority === 'medium'
                          ? 'text-amber-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {step.priority} Priority
                  </div>
                </div>
                <div className="flex-1 space-y-1.5">
                  <div className="text-sm font-semibold text-slate-900">{step.stepTitle}</div>
                  <div className="text-xs font-mono text-blue-700">
                    Columns: {step.columns.length > 0 ? step.columns.join(', ') : 'Dataset-wide'}
                  </div>
                  <p className="text-sm text-slate-700">{step.action}</p>
                  <p className="text-xs text-slate-500">Rationale: {step.rationale}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
