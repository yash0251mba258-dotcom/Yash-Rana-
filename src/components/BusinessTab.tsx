import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import type { AdvisorResponse } from '../types/analysis';
import type { AnalyzeApiError } from '../lib/apiClient';

interface BusinessTabProps {
  advisor: AdvisorResponse | null;
  aiLoading: boolean;
  aiError: AnalyzeApiError | null;
  onRetryAi: () => void;
}

export const BusinessTab: React.FC<BusinessTabProps> = ({
  advisor,
  aiLoading,
  aiError,
  onRetryAi,
}) => {
  if (aiLoading) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 space-y-4 animate-pulse">
        <div className="h-5 bg-slate-200 rounded w-1/3" />
        <div className="h-4 bg-slate-200 rounded w-full" />
        <div className="h-4 bg-slate-200 rounded w-4/5" />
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
              Unable to Load Business Insights{aiError.status ? ` (HTTP ${aiError.status})` : ''}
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

  if (!advisor) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
        No business insights available yet.
      </div>
    );
  }

  const { applications, expectedOutcomes, limitations, nextSteps } = advisor.businessInsights;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
          <h3 className="text-base font-display font-semibold text-slate-900">
            Business Applications
          </h3>
          <ul className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
            {applications.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="font-mono text-xs text-blue-600 mt-1">0{idx + 1}.</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
          <h3 className="text-base font-display font-semibold text-slate-900">
            Expected Operational Outcomes
          </h3>
          <ul className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
            {expectedOutcomes.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="font-mono text-xs text-emerald-700 mt-1">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
          <h3 className="text-base font-display font-semibold text-slate-900">
            Data Limitations &amp; Caveats
          </h3>
          <ul className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
            {limitations.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="font-mono text-xs text-amber-700 mt-1">!</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
          <h3 className="text-base font-display font-semibold text-slate-900">
            Recommended Next Steps
          </h3>
          <ul className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
            {nextSteps.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="font-mono text-xs text-slate-500 mt-1">→</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {advisor.validationWarnings && advisor.validationWarnings.length > 0 && (
        <section className="bg-slate-50 border border-slate-200 rounded-lg p-5">
          <h4 className="text-xs font-semibold text-slate-800 mb-2">
            Column Grounding Verification Notes
          </h4>
          <ul className="space-y-1 text-xs text-slate-600 font-mono">
            {advisor.validationWarnings.map((w, i) => (
              <li key={i}>• {w}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};
