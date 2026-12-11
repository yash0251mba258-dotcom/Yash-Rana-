import React, { useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import type { AdvisorResponse } from '../types/analysis';
import type { AnalyzeApiError } from '../lib/apiClient';

interface StatisticsTabProps {
  advisor: AdvisorResponse | null;
  aiLoading: boolean;
  aiError: AnalyzeApiError | null;
  onRetryAi: () => void;
}

export const StatisticsTab: React.FC<StatisticsTabProps> = ({
  advisor,
  aiLoading,
  aiError,
  onRetryAi,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const categories = useMemo(() => {
    if (!advisor) return [];
    return Array.from(new Set(advisor.statisticalTechniques.map((t) => t.category)));
  }, [advisor]);

  const filtered = useMemo(() => {
    if (!advisor) return [];
    if (categoryFilter === 'all') return advisor.statisticalTechniques;
    return advisor.statisticalTechniques.filter((t) => t.category === categoryFilter);
  }, [advisor, categoryFilter]);

  if (aiLoading) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 space-y-4 animate-pulse">
        <div className="h-5 bg-slate-200 rounded w-1/3" />
        <div className="h-4 bg-slate-200 rounded w-full" />
        <div className="h-4 bg-slate-200 rounded w-5/6" />
      </div>
    );
  }

  if (aiError) {
    return (
      <div className="bg-white border border-red-200 rounded-lg p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-red-900">
              Unable to Load Statistical Recommendations{aiError.status ? ` (HTTP ${aiError.status})` : ''}
            </h3>
            <p className="text-xs text-red-700 mt-1 break-words">{aiError.message}</p>
            {aiError.code && (
              <p className="text-[11px] font-mono text-red-600 mt-1">Code: {aiError.code}</p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onRetryAi}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Retry Analysis
        </button>
      </div>
    );
  }

  if (!advisor || advisor.statisticalTechniques.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
        No statistical techniques returned for this dataset.
      </div>
    );
  }

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-display font-semibold text-slate-900">
            Statistical &amp; Analytical Techniques
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Hypothesis tests, association diagnostics, and inferential methods matched to your column types.
          </p>
        </div>

        {categories.length > 1 && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                categoryFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              All ({advisor.statisticalTechniques.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === cat ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="divide-y divide-slate-200">
        {filtered.map((tech, idx) => (
          <div key={idx} className="p-5 grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-4 space-y-1">
              <div className="text-xs text-blue-700 font-medium">{tech.category}</div>
              <div className="text-sm font-semibold text-slate-900">{tech.techniqueName}</div>
              <div className="text-xs font-mono text-slate-600 pt-1">
                Columns: {tech.columnsToUse.length > 0 ? tech.columnsToUse.join(', ') : 'Multiple / Dataset-wide'}
              </div>
            </div>

            <div className="md:col-span-8 space-y-2 text-sm">
              <p className="text-slate-700 leading-relaxed">{tech.purpose}</p>
              <p className="text-xs text-slate-500 leading-relaxed">
                Assumptions &amp; Notes: {tech.assumptionsOrNotes}
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
