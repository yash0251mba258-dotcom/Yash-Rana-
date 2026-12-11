import React from 'react';
import type { User } from 'firebase/auth';
import {
  BookmarkCheck,
  Cloud,
  Loader2,
  LogIn,
  LogOut,
  Trash2,
} from 'lucide-react';
import type { SavedAnalysisRecord } from '../lib/analysisStore';

interface SavedAnalysesPanelProps {
  authReady: boolean;
  user: User | null;
  authBusy: boolean;
  authError: string | null;
  savedList: SavedAnalysisRecord[];
  listLoading: boolean;
  activeSavedId: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onLoadAnalysis: (record: SavedAnalysisRecord) => void;
  onDeleteAnalysis: (id: string) => void;
}

export const SavedAnalysesPanel: React.FC<SavedAnalysesPanelProps> = ({
  authReady,
  user,
  authBusy,
  authError,
  savedList,
  listLoading,
  activeSavedId,
  onSignIn,
  onSignOut,
  onLoadAnalysis,
  onDeleteAnalysis,
}) => {
  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Cloud className="w-4 h-4 text-blue-600 shrink-0" />
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900">
              Saved Cloud Analyses
            </h2>
            <p className="text-xs text-slate-500">
              {user
                ? `Signed in as ${user.email ?? user.displayName ?? 'Google User'} · ${savedList.length} saved report(s)`
                : 'Sign in with Google to save profiles and AI recommendations across sessions.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!authReady ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Checking session...
            </span>
          ) : user ? (
            <button
              type="button"
              onClick={onSignOut}
              disabled={authBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authBusy}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {authBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LogIn className="w-3.5 h-3.5" />
              )}
              Sign In with Google
            </button>
          )}
        </div>
      </div>

      {authError && (
        <div className="px-5 py-3 bg-red-50 border-b border-red-200 text-xs text-red-700">
          {authError}
        </div>
      )}

      {user && (
        <div>
          {listLoading ? (
            <div className="p-6 flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              Loading your saved analyses...
            </div>
          ) : savedList.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">
              No saved analyses yet. Upload a dataset and click "Save to Cloud" to store its profile and AI recommendations here.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {savedList.map((item) => {
                const isActive = item.id === activeSavedId;
                return (
                  <div
                    key={item.id}
                    className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isActive ? 'bg-blue-50/40' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-slate-900 truncate">
                          {item.title}
                        </span>
                        {isActive && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 shrink-0">
                            <BookmarkCheck className="w-3.5 h-3.5" />
                            Loaded
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums">
                        {item.rowCount.toLocaleString()} × {item.columnCount} · {item.likelyDomain} · Updated{' '}
                        {new Date(item.updatedAtMs).toLocaleDateString()}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onLoadAnalysis(item)}
                        className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Open Report
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAnalysis(item.id)}
                        aria-label={`Delete ${item.title}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
