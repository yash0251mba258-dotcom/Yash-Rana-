import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  Cloud,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Upload,
} from 'lucide-react';
import type { AdvisorResponse, DatasetProfile } from './types/analysis';
import {
  DatasetParseError,
  loadUploadedFile,
  parseLoadedUpload,
  type LoadedUpload,
} from './lib/parser';
import { profileDataset } from './lib/profiler';
import { requestAdvisorAnalysis, type AnalyzeApiError } from './lib/apiClient';
import { formatBytes, formatTypeLabel } from './lib/formatters';
import { generateMarkdownReport, triggerDownload } from './lib/reportGenerator';
import { auth, googleProvider } from './lib/firebase';
import {
  deleteAnalysisFromFirestore,
  listUserAnalyses,
  saveAnalysisToFirestore,
  syncUserProfile,
  type SavedAnalysisRecord,
} from './lib/analysisStore';
import { SavedAnalysesPanel } from './components/SavedAnalysesPanel';
import { OverviewTab } from './components/OverviewTab';
import { DataQualityTab } from './components/DataQualityTab';
import { ObjectivesTab } from './components/ObjectivesTab';
import { StatisticsTab } from './components/StatisticsTab';
import { BusinessTab } from './components/BusinessTab';

type WorkspaceTab =
  | 'overview'
  | 'quality'
  | 'objectives'
  | 'statistics'
  | 'business';

const WORKSPACE_TABS: Array<{ id: WorkspaceTab; label: string; navLabel: string }> = [
  { id: 'overview', label: 'Overview', navLabel: 'Overview' },
  { id: 'quality', label: 'Data Quality', navLabel: 'Data Quality' },
  { id: 'objectives', label: 'Objectives & Algorithms', navLabel: 'Objectives' },
  { id: 'statistics', label: 'Statistical Techniques', navLabel: 'Statistics' },
  { id: 'business', label: 'Business Insights', navLabel: 'Insights' },
];

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [loadedUpload, setLoadedUpload] = useState<LoadedUpload | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [profiling, setProfiling] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const [profile, setProfile] = useState<DatasetProfile | null>(null);
  const [businessQuestion, setBusinessQuestion] = useState('');
  const [targetColumn, setTargetColumn] = useState('');

  const [advisor, setAdvisor] = useState<AdvisorResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<AnalyzeApiError | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');

  // Firebase Auth & Firestore state
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [savedList, setSavedList] = useState<SavedAnalysisRecord[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [savingCloud, setSavingCloud] = useState(false);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);

  const refreshSavedAnalyses = useCallback(async (uid: string) => {
    setListLoading(true);
    setCloudError(null);
    try {
      const list = await listUserAnalyses(uid);
      setSavedList(list);
    } catch (err) {
      setCloudError(
        err instanceof Error ? err.message : 'Unable to load saved analyses from Firestore.'
      );
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        void syncUserProfile(user).catch((err) => {
          setCloudError(
            err instanceof Error ? err.message : 'Unable to sync user profile.'
          );
        });
        void refreshSavedAnalyses(user.uid);
      } else {
        setSavedList([]);
        setActiveSavedId(null);
      }
    });
    return unsubscribe;
  }, [refreshSavedAnalyses]);

  const handleSignIn = useCallback(async (): Promise<User | null> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      return cred.user;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
      return null;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOut(auth);
      setShowSavedDrawer(false);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Sign out failed.');
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleSaveToCloud = useCallback(async () => {
    if (!profile) return;
    let currentUser = firebaseUser;
    if (!currentUser) {
      currentUser = await handleSignIn();
      if (!currentUser) return;
    }
    setSavingCloud(true);
    setCloudError(null);
    setCloudNotice(null);
    try {
      const savedId = await saveAnalysisToFirestore({
        ownerId: currentUser.uid,
        existingId: activeSavedId,
        profile,
        advisor,
        businessQuestion,
        targetColumn,
      });
      setActiveSavedId(savedId);
      setCloudNotice(activeSavedId ? 'Saved report updated in cloud.' : 'Report saved to cloud.');
      await refreshSavedAnalyses(currentUser.uid);
    } catch (err: unknown) {
      setCloudError(
        err instanceof Error ? err.message : 'Failed to save analysis to Firestore.'
      );
    } finally {
      setSavingCloud(false);
    }
  }, [
    activeSavedId,
    advisor,
    businessQuestion,
    firebaseUser,
    handleSignIn,
    profile,
    refreshSavedAnalyses,
    targetColumn,
  ]);

  const cancelInFlightAi = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  const handleLoadSavedAnalysis = useCallback(
    (record: SavedAnalysisRecord) => {
      cancelInFlightAi();
      setParseError(null);
      setLoadedUpload(null);
      setSelectedSheet(record.selectedSheet);
      setProfile(record.profile);
      setAdvisor(record.advisor);
      setBusinessQuestion(record.businessQuestion);
      setTargetColumn(record.targetColumn);
      setAiLoading(false);
      setAiError(null);
      setActiveSavedId(record.id);
      setCloudNotice(null);
      setCloudError(null);
      setShowSavedDrawer(false);
      setActiveTab('overview');
    },
    [cancelInFlightAi]
  );

  const handleDeleteSavedAnalysis = useCallback(
    async (id: string) => {
      if (!firebaseUser) return;
      setCloudError(null);
      try {
        await deleteAnalysisFromFirestore(id);
        if (activeSavedId === id) {
          setActiveSavedId(null);
        }
        await refreshSavedAnalyses(firebaseUser.uid);
      } catch (err: unknown) {
        setCloudError(
          err instanceof Error ? err.message : 'Failed to delete saved analysis.'
        );
      }
    },
    [activeSavedId, firebaseUser, refreshSavedAnalyses]
  );

  const runAiAdvisory = useCallback(
    async (
      currentProfile: DatasetProfile,
      question: string,
      target: string
    ) => {
      cancelInFlightAi();
      const controller = new AbortController();
      abortRef.current = controller;

      setAiLoading(true);
      setAiError(null);
      setAdvisor(null);

      try {
        const result = await requestAdvisorAnalysis(
          currentProfile,
          question,
          target,
          controller.signal
        );
        if (!controller.signal.aborted) {
          setAdvisor(result);
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const apiErr = err as AnalyzeApiError;
        setAiError({
          message: apiErr?.message ?? 'Failed to reach AI advisory service. Please retry.',
          code: apiErr?.code ?? 'UNKNOWN',
          status: apiErr?.status,
          retryable: apiErr?.retryable ?? true,
        });
      } finally {
        if (abortRef.current === controller) {
          setAiLoading(false);
        }
      }
    },
    [cancelInFlightAi]
  );

  const processUploadSheet = useCallback(
    async (
      upload: LoadedUpload,
      sheetName: string | undefined,
      question: string,
      target: string
    ) => {
      cancelInFlightAi();
      setProfiling(true);
      setParseError(null);
      setProfile(null);
      setAdvisor(null);
      setAiError(null);
      setActiveSavedId(null);
      setCloudNotice(null);

      try {
        const parsed = await parseLoadedUpload(upload, sheetName);
        const computedProfile = await profileDataset(parsed);
        const validTarget = computedProfile.columns.some((c) => c.name === target)
          ? target
          : '';
        if (validTarget !== target) {
          setTargetColumn('');
        }
        setProfile(computedProfile);
        setSelectedSheet(parsed.selectedSheet ?? '');
        setActiveTab('overview');
        setProfiling(false);

        // Kick off server-side Gemini advisory automatically
        void runAiAdvisory(computedProfile, question, validTarget);
      } catch (err: unknown) {
        setProfiling(false);
        if (err instanceof DatasetParseError) {
          setParseError(err.message);
        } else {
          setParseError(
            err instanceof Error
              ? err.message
              : 'An unexpected error occurred while reading the dataset.'
          );
        }
      }
    },
    [cancelInFlightAi, runAiAdvisory]
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      // Immediately clear all prior state when a new file arrives
      cancelInFlightAi();
      setParseError(null);
      setProfile(null);
      setAdvisor(null);
      setAiError(null);
      setTargetColumn('');
      setSelectedSheet('');
      setLoadedUpload(null);
      setActiveSavedId(null);
      setCloudNotice(null);
      setProfiling(true);

      try {
        const upload = await loadUploadedFile(file);
        setLoadedUpload(upload);
        const initialSheet = upload.sheetNames[0];
        await processUploadSheet(upload, initialSheet, businessQuestion, '');
      } catch (err: unknown) {
        setProfiling(false);
        if (err instanceof DatasetParseError) {
          setParseError(err.message);
        } else {
          setParseError(
            err instanceof Error
              ? err.message
              : 'Could not read the uploaded file.'
          );
        }
      }
    },
    [businessQuestion, cancelInFlightAi, processUploadSheet]
  );

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleFileSelected(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFileSelected(file);
    }
  };

  const handleSheetChange = (newSheet: string) => {
    if (!loadedUpload || newSheet === selectedSheet) return;
    setTargetColumn('');
    setSelectedSheet(newSheet);
    void processUploadSheet(loadedUpload, newSheet, businessQuestion, '');
  };

  const handleRerunAi = () => {
    if (!profile) return;
    void runAiAdvisory(profile, businessQuestion, targetColumn);
  };

  const handleDownloadMarkdown = () => {
    if (!profile) return;
    const md = generateMarkdownReport(profile, advisor, businessQuestion, targetColumn);
    const baseName = profile.fileName.replace(/\.[^.]+$/, '');
    triggerDownload(`${baseName}_algoadvisor_report.md`, md, 'text/markdown;charset=utf-8');
  };

  const handleDownloadJson = () => {
    if (!profile) return;
    const payload = {
      generatedAt: new Date().toISOString(),
      businessQuestion: businessQuestion || null,
      targetColumn: targetColumn || null,
      profile: {
        ...profile,
        rawSampleRows: undefined,
      },
      advisor,
    };
    const baseName = profile.fileName.replace(/\.[^.]+$/, '');
    triggerDownload(
      `${baseName}_algoadvisor_report.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
  };

  const openFilePicker = () => {
    fileInputRef.current?.click();
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.xlsx,.xls"
        onChange={handleInputChange}
        className="hidden"
        aria-label="Upload CSV or Excel dataset"
      />

      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-[1320px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-lg font-display font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            AlgoAdvisor
          </a>

          {profile ? (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              {WORKSPACE_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    activeTab === t.id
                      ? 'text-slate-900 border-blue-600'
                      : 'border-transparent hover:text-slate-900'
                  }`}
                >
                  {t.navLabel}
                </button>
              ))}
            </nav>
          ) : (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              <a
                href="#upload-panel"
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Upload
              </a>
              <a
                href="#capabilities"
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Profiling
              </a>
              <a
                href="#capabilities"
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Modeling
              </a>
              <a
                href="#capabilities"
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Privacy
              </a>
            </nav>
          )}

          <div className="shrink-0">
            {profile ? (
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download Report
              </button>
            ) : (
              <button
                type="button"
                onClick={openFilePicker}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Dataset
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1320px] w-full mx-auto px-6 py-8">
        {/* Global Parse Error Banner (works both before and after upload) */}
        {parseError && (
          <div className="mb-6 bg-red-50 border border-red-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-red-900">
                  Could not load dataset
                </div>
                <div className="text-xs text-red-700 mt-0.5">{parseError}</div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {loadedUpload && loadedUpload.sheetNames.length > 1 && (
                <select
                  value={selectedSheet}
                  onChange={(e) => handleSheetChange(e.target.value)}
                  className="text-xs bg-white border border-red-300 rounded-md px-2.5 py-1.5 text-slate-800"
                >
                  {loadedUpload.sheetNames.map((s) => (
                    <option key={s} value={s}>
                      Sheet: {s}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={openFilePicker}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                Choose Another File
              </button>
            </div>
          </div>
        )}

        {/* Profiling Loading State */}
        {profiling && (
          <div className="bg-white border border-slate-200 rounded-lg p-12 text-center space-y-3 mb-8">
            <Loader2 className="w-7 h-7 text-blue-600 animate-spin mx-auto" />
            <h2 className="text-base font-display font-semibold text-slate-900">
              Parsing &amp; Profiling Dataset
            </h2>
            <p className="text-xs text-slate-500">
              Scanning all rows for schema types, missing tokens, distributions, correlations, and quality diagnostics...
            </p>
          </div>
        )}

        {/* Landing / Upload State */}
        {!profile && !profiling && (
          <div className="space-y-12 py-4">
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
                <h1 className="text-3xl sm:text-4xl font-display font-bold text-slate-900 tracking-tight text-balance leading-tight">
                  Profile any tabular dataset and pinpoint the right analytical methods
                </h1>
                <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                  Upload any CSV or Excel workbook. AlgoAdvisor computes deterministic statistics across every row in your browser, masks personal data, and recommends preprocessing steps, machine learning algorithms, and statistical tests grounded strictly in your columns.
                </p>

                <div className="pt-2 space-y-3 max-w-xl">
                  <label
                    htmlFor="initial-business-question"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Optional Business Question or Goal
                  </label>
                  <textarea
                    id="initial-business-question"
                    rows={2}
                    value={businessQuestion}
                    onChange={(e) => setBusinessQuestion(e.target.value)}
                    placeholder="e.g., What drives customer attrition, or how can we forecast weekly demand?"
                    className="w-full text-sm bg-white border border-slate-300 rounded-md px-3.5 py-2.5 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="lg:col-span-6 flex">
                <div
                  id="upload-panel"
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={openFilePicker}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openFilePicker();
                    }
                  }}
                  className={`w-full flex flex-col items-center justify-center text-center p-10 rounded-lg border-2 border-dashed transition-colors cursor-pointer ${
                    isDragging
                      ? 'border-blue-600 bg-blue-50/60'
                      : 'border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50/60'
                  }`}
                >
                  <div className="w-12 h-12 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700 mb-4">
                    <FileSpreadsheet className="w-6 h-6" />
                  </div>
                  <div className="text-base font-display font-semibold text-slate-900">
                    Drop a dataset file here, or click to browse
                  </div>
                  <p className="text-xs text-slate-500 mt-2 max-w-sm leading-relaxed">
                    Supports .csv (auto-detecting UTF-8/UTF-16/Latin-1 encodings and comma, semicolon, tab, or pipe delimiters), .xlsx, and .xls with multi-sheet selection.
                  </p>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openFilePicker();
                    }}
                    className="mt-6 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors cursor-pointer"
                  >
                    Select .csv / .xlsx / .xls File
                  </button>
                </div>
              </div>
            </section>

            {/* Capability Strip */}
            <section
              id="capabilities"
              className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200"
            >
              <div className="p-6 space-y-2">
                <div className="text-xs font-medium text-blue-700">01. Deterministic Profiling</div>
                <h2 className="text-base font-display font-semibold text-slate-900">
                  Full-Row Statistical Audits
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Computes exact missingness (including NA, N/A, null, ?, -), numeric quartiles, skewness, IQR outliers, formatted numbers stored as text, mixed date formats, inconsistent categorical casing/spelling, correlations, and class balance across every row.
                </p>
              </div>
              <div className="p-6 space-y-2">
                <div className="text-xs font-medium text-blue-700">02. Privacy Safeguards</div>
                <h2 className="text-base font-display font-semibold text-slate-900">
                  Automatic PII Masking
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Emails, phone numbers, government IDs, financial accounts, IP addresses, street addresses, and personal name columns are masked prior to sending the structural profile and 10 sample rows to the advisory engine.
                </p>
              </div>
              <div className="p-6 space-y-2">
                <div className="text-xs font-medium text-blue-700">03. Grounded Recommendations</div>
                <h2 className="text-base font-display font-semibold text-slate-900">
                  Feasible Objectives &amp; Methods
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Identifies only modeling objectives supported by your actual columns, ranks 3–5 tailored algorithms per objective without fabricated accuracy claims, flags leakage/ID exclusions, and exports a full Markdown or JSON report.
                </p>
              </div>
            </section>

            {/* Saved Cloud Analyses on Landing */}
            <SavedAnalysesPanel
              authReady={authReady}
              user={firebaseUser}
              authBusy={authBusy}
              authError={authError}
              savedList={savedList}
              listLoading={listLoading}
              activeSavedId={activeSavedId}
              onSignIn={() => void handleSignIn()}
              onSignOut={() => void handleSignOut()}
              onLoadAnalysis={handleLoadSavedAnalysis}
              onDeleteAnalysis={(id) => void handleDeleteSavedAnalysis(id)}
            />
          </div>
        )}

        {/* Active Dataset Workspace */}
        {profile && !profiling && (
          <div className="space-y-6">
            {/* Context & Controls Toolbar */}
            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <h1 className="text-lg font-display font-semibold text-slate-900 truncate">
                      {profile.fileName}
                    </h1>
                    <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                      {formatBytes(profile.fileSizeBytes)} · {profile.rowCount.toLocaleString()} × {profile.columnCount}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    Profiled in <span className="font-mono tabular-nums">{profile.profileDurationMs} ms</span>
                    {profile.selectedSheet ? ` · Sheet: ${profile.selectedSheet}` : ''}
                    {profile.piiColumns.length > 0
                      ? ` · ${profile.piiColumns.length} PII column(s) masked`
                      : ''}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {loadedUpload && loadedUpload.sheetNames.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <label
                        htmlFor="excel-sheet-select"
                        className="text-xs font-medium text-slate-600 whitespace-nowrap"
                      >
                        Sheet:
                      </label>
                      <select
                        id="excel-sheet-select"
                        value={selectedSheet}
                        onChange={(e) => handleSheetChange(e.target.value)}
                        className="text-xs font-mono bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 max-w-[180px]"
                      >
                        {loadedUpload.sheetNames.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowSavedDrawer((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Cloud className="w-3.5 h-3.5 text-blue-600" />
                    Saved ({savedList.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSaveToCloud()}
                    disabled={savingCloud || !authReady}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {savingCloud ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : activeSavedId ? (
                      <BookmarkCheck className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Bookmark className="w-3.5 h-3.5" />
                    )}
                    {firebaseUser
                      ? activeSavedId
                        ? 'Update Saved'
                        : 'Save to Cloud'
                      : 'Sign In & Save'}
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Export JSON
                  </button>

                  <button
                    type="button"
                    onClick={openFilePicker}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Upload New File
                  </button>
                </div>
              </div>

              {(cloudNotice || cloudError) && (
                <div
                  className={`text-xs px-3 py-2 rounded-md border ${
                    cloudError
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                >
                  {cloudError ?? cloudNotice}
                </div>
              )}

              {showSavedDrawer && (
                <div className="pt-2">
                  <SavedAnalysesPanel
                    authReady={authReady}
                    user={firebaseUser}
                    authBusy={authBusy}
                    authError={authError}
                    savedList={savedList}
                    listLoading={listLoading}
                    activeSavedId={activeSavedId}
                    onSignIn={() => void handleSignIn()}
                    onSignOut={() => void handleSignOut()}
                    onLoadAnalysis={handleLoadSavedAnalysis}
                    onDeleteAnalysis={(id) => void handleDeleteSavedAnalysis(id)}
                  />
                </div>
              )}

              {/* Business Question + Optional Target Selector */}
              <div className="pt-4 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                <div className="lg:col-span-6">
                  <label
                    htmlFor="workspace-business-question"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Business Question (Optional)
                  </label>
                  <input
                    id="workspace-business-question"
                    type="text"
                    value={businessQuestion}
                    onChange={(e) => setBusinessQuestion(e.target.value)}
                    placeholder="e.g., Identify high-risk accounts or forecast quarterly revenue"
                    className="w-full text-xs bg-white border border-slate-300 rounded-md px-3 py-2 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="lg:col-span-4">
                  <label
                    htmlFor="target-column-select"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Target Column (Optional)
                  </label>
                  <select
                    id="target-column-select"
                    value={targetColumn}
                    onChange={(e) => setTargetColumn(e.target.value)}
                    className="w-full text-xs font-mono bg-white border border-slate-300 rounded-md px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Auto-detect / All feasible objectives</option>
                    {profile.columns.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name} ({formatTypeLabel(c.inferredType)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-2 flex justify-end">
                  <button
                    type="button"
                    onClick={handleRerunAi}
                    disabled={aiLoading}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {aiLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Analyzing...
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-3.5 h-3.5" />
                        Update Advisory
                      </>
                    )}
                  </button>
                </div>
              </div>
            </section>

            {/* Workspace Navigation Tabs */}
            <div className="border-b border-slate-200 flex items-center justify-between gap-4 overflow-x-auto">
              <div className="flex items-center gap-1">
                {WORKSPACE_TABS.map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'border-blue-600 text-blue-700'
                          : 'border-transparent text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {aiLoading && (
                <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 pr-2 whitespace-nowrap shrink-0">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                  Generating AI advisory...
                </div>
              )}
            </div>

            {/* Tab Views */}
            {activeTab === 'overview' && (
              <OverviewTab
                profile={profile}
                advisor={advisor}
                aiLoading={aiLoading}
                aiError={aiError}
                onRetryAi={handleRerunAi}
              />
            )}

            {activeTab === 'quality' && (
              <DataQualityTab
                profile={profile}
                advisor={advisor}
                aiLoading={aiLoading}
                aiError={aiError}
                onRetryAi={handleRerunAi}
              />
            )}

            {activeTab === 'objectives' && (
              <ObjectivesTab
                advisor={advisor}
                aiLoading={aiLoading}
                aiError={aiError}
                onRetryAi={handleRerunAi}
              />
            )}

            {activeTab === 'statistics' && (
              <StatisticsTab
                advisor={advisor}
                aiLoading={aiLoading}
                aiError={aiError}
                onRetryAi={handleRerunAi}
              />
            )}

            {activeTab === 'business' && (
              <BusinessTab
                advisor={advisor}
                aiLoading={aiLoading}
                aiError={aiError}
                onRetryAi={handleRerunAi}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
