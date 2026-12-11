import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import type { AdvisorResponse } from '../types/analysis';
import type { AnalyzeApiError } from '../lib/apiClient';

interface ObjectivesTabProps {
  advisor: AdvisorResponse | null;
  aiLoading: boolean;
  aiError: AnalyzeApiError | null;
  onRetryAi: () => void;
}

export const ObjectivesTab: React.FC<ObjectivesTabProps> = ({
  advisor,
  aiLoading,
  aiError,
  onRetryAi,
}) => {
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    setSelectedIdx(0);
  }, [advisor]);

  if (aiLoading) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 space-y-5 animate-pulse">
        <div className="h-5 bg-slate-200 rounded w-1/3" />
        <div className="h-4 bg-slate-200 rounded w-2/3" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4">
          <div className="h-32 bg-slate-100 rounded" />
          <div className="h-32 bg-slate-100 rounded" />
          <div className="h-32 bg-slate-100 rounded" />
        </div>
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
              Unable to Load Objective &amp; Algorithm Recommendations{aiError.status ? ` (HTTP ${aiError.status})` : ''}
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

  if (!advisor || advisor.objectives.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
        No feasible machine learning objectives were returned for this dataset.
      </div>
    );
  }

  const active = advisor.objectives[selectedIdx] ?? advisor.objectives[0];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left Objective Selector */}
      <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
          Feasible Objectives ({advisor.objectives.length})
        </div>
        <div className="divide-y divide-slate-200">
          {advisor.objectives.map((obj, idx) => {
            const isSelected = idx === selectedIdx;
            return (
              <button
                key={`${obj.objectiveType}-${idx}`}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                  isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className={`font-semibold ${isSelected ? 'text-blue-700' : 'text-slate-600'}`}>
                    {obj.objectiveType}
                  </span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {obj.algorithms.length} algorithms
                  </span>
                </div>
                <div className="text-sm font-medium text-slate-900 mt-1">{obj.title}</div>
                <div className="text-xs font-mono text-slate-500 mt-1 truncate">
                  Target: {obj.targetVariable ?? 'None (Unsupervised)'}
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right Objective Details */}
      <div className="lg:col-span-8 space-y-6">
        {/* Objective Summary & Variable Assignment */}
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div>
            <div className="text-xs font-medium text-blue-700">{active.objectiveType}</div>
            <h3 className="text-lg font-display font-semibold text-slate-900 mt-0.5">
              {active.title}
            </h3>
            <p className="text-sm text-slate-700 leading-relaxed mt-2">{active.description}</p>
            <p className="text-xs text-slate-500 mt-2">
              Feasibility: {active.feasibilityRationale}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-200 text-xs">
            <div className="space-y-3">
              <div>
                <div className="text-slate-500 font-medium">Target Variable</div>
                <div className="font-mono text-slate-900 font-semibold mt-1">
                  {active.targetVariable ?? 'None (Unsupervised Objective)'}
                </div>
              </div>
              <div>
                <div className="text-slate-500 font-medium">
                  Input Variables ({active.inputVariables.length})
                </div>
                <div className="font-mono text-slate-800 mt-1 leading-relaxed">
                  {active.inputVariables.length > 0 ? active.inputVariables.join(', ') : 'None'}
                </div>
              </div>
            </div>

            <div>
              <div className="text-slate-500 font-medium mb-1.5">
                Excluded Variables ({active.excludedVariables.length})
              </div>
              {active.excludedVariables.length === 0 ? (
                <div className="text-slate-500">No columns excluded for this objective.</div>
              ) : (
                <ul className="space-y-1.5">
                  {active.excludedVariables.map((ex, i) => (
                    <li key={i} className="text-slate-700">
                      <span className="font-mono font-medium text-slate-900">{ex.column}</span>
                      {' — '}
                      <span className="text-slate-600">{ex.reason}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        {/* Ranked Algorithms */}
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-base font-display font-semibold text-slate-900">
                Ranked Algorithm Recommendations
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Suitability reflects theoretical fit to dataset size, types, and quality—not trained accuracy.
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-200">
            {active.algorithms.map((algo) => (
              <div
                key={`${algo.rank}-${algo.name}`}
                className={`p-5 space-y-3 ${algo.isRecommendedBest ? 'bg-blue-50/30' : ''}`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono tabular-nums text-xs font-semibold text-slate-500">
                      #{algo.rank}
                    </span>
                    <h5 className="text-sm font-semibold text-slate-900">{algo.name}</h5>
                    {algo.isRecommendedBest && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Recommended Best
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 min-w-[160px]">
                    <div className="flex-1 h-2 bg-slate-100 rounded overflow-hidden">
                      <div
                        className={`h-full ${algo.isRecommendedBest ? 'bg-blue-600' : 'bg-slate-600'}`}
                        style={{ width: `${algo.suitabilityScore}%` }}
                      />
                    </div>
                    <span className="font-mono tabular-nums text-xs font-semibold text-slate-800 whitespace-nowrap">
                      {algo.suitabilityScore}/100 suitability
                    </span>
                  </div>
                </div>

                <p className="text-sm text-slate-700">{algo.rationale}</p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs pt-1">
                  <div>
                    <div className="font-medium text-emerald-800 mb-1">Strengths</div>
                    <ul className="space-y-1 text-slate-600">
                      {algo.pros.map((p, i) => (
                        <li key={i}>+ {p}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="font-medium text-amber-800 mb-1">Trade-offs</div>
                    <ul className="space-y-1 text-slate-600">
                      {algo.cons.map((c, i) => (
                        <li key={i}>− {c}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="p-5 bg-slate-50 border-t border-slate-200 space-y-1">
            <div className="text-xs font-semibold text-slate-800">
              Best Algorithm Selection Justification
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">
              {active.bestAlgorithmJustification}
            </p>
          </div>
        </section>

        {/* Evaluation Metrics & Validation Strategy */}
        <section className="bg-white border border-slate-200 rounded-lg p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <h4 className="text-sm font-semibold text-slate-900 mb-3">
              Recommended Evaluation Metrics
            </h4>
            <ul className="space-y-2.5 text-xs">
              {active.evaluationMetrics.map((m, i) => (
                <li key={i} className="space-y-0.5">
                  <div className="font-mono font-semibold text-slate-900">{m.metric}</div>
                  <div className="text-slate-600">{m.reason}</div>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-semibold text-slate-900 mb-3">
              Validation Method
            </h4>
            <p className="text-sm text-slate-700 leading-relaxed">{active.validationMethod}</p>
          </div>
        </section>
      </div>
    </div>
  );
};
