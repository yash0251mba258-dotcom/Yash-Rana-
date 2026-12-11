export type ColumnType =
  | 'numeric'
  | 'categorical'
  | 'boolean'
  | 'datetime'
  | 'free_text'
  | 'id';

export interface HeaderIssue {
  type: 'blank' | 'duplicate';
  original: string;
  resolved: string;
  columnIndex: number;
}

export interface ParsedDataset {
  fileName: string;
  fileSizeBytes: number;
  fileType: 'csv' | 'xlsx' | 'xls';
  sheetNames: string[];
  selectedSheet?: string;
  encoding: string;
  delimiter?: string;
  headers: string[];
  originalHeaders: string[];
  headerIssues: HeaderIssue[];
  rows: string[][];
}

export interface HistogramBin {
  binStart: number;
  binEnd: number;
  label: string;
  count: number;
}

export interface NumericStats {
  count: number;
  mean: number;
  median: number;
  std: number;
  min: number;
  max: number;
  q1: number;
  q3: number;
  iqr: number;
  skew: number;
  iqrOutlierCount: number;
  iqrOutlierPct: number;
  zeroCount: number;
  negativeCount: number;
  histogram: HistogramBin[];
}

export interface CategoricalTopValue {
  value: string;
  count: number;
  pct: number;
}

export interface InconsistentLevelGroup {
  canonical: string;
  variants: Array<{ value: string; count: number }>;
}

export interface CategoricalStats {
  topValues: CategoricalTopValue[];
  rareLevelsCount: number;
  rareLevelsSample: string[];
  inconsistentGroups: InconsistentLevelGroup[];
}

export interface ColumnProfile {
  name: string;
  originalName: string;
  index: number;
  inferredType: ColumnType;
  missingCount: number;
  missingPct: number;
  nonMissingCount: number;
  uniqueCount: number;
  sampleValues: string[];
  maskedSampleValues: string[];
  isConstant: boolean;
  isHighCardinality: boolean;
  numbersStoredAsTextCount: number;
  numbersStoredAsTextFormats: string[];
  mixedDateFormats: boolean;
  detectedDateFormats: string[];
  numericStats?: NumericStats;
  categoricalStats?: CategoricalStats;
  piiDetected: boolean;
  piiCategories: string[];
}

export type QualitySeverity = 'critical' | 'warning' | 'info';

export interface DataQualityIssue {
  id: string;
  severity: QualitySeverity;
  category: string;
  title: string;
  description: string;
  affectedColumns: string[];
  metricValue?: string;
}

export interface CorrelationPair {
  colA: string;
  colB: string;
  r: number;
}

export interface CorrelationMatrix {
  columns: string[];
  matrix: number[][];
  strongPairs: CorrelationPair[];
}

export interface ClassBalanceEntry {
  label: string;
  count: number;
  pct: number;
}

export interface ClassBalanceReport {
  column: string;
  totalNonMissing: number;
  classes: ClassBalanceEntry[];
  imbalanceRatio: number;
  isImbalanced: boolean;
}

export interface DatasetProfile {
  fileName: string;
  fileSizeBytes: number;
  memorySizeBytes: number;
  fileType: 'csv' | 'xlsx' | 'xls';
  sheetNames: string[];
  selectedSheet?: string;
  encoding: string;
  delimiter?: string;
  rowCount: number;
  columnCount: number;
  duplicateRowCount: number;
  duplicateRowPct: number;
  totalMissingCells: number;
  totalMissingPct: number;
  headerIssues: HeaderIssue[];
  columns: ColumnProfile[];
  correlations: CorrelationMatrix;
  classBalances: ClassBalanceReport[];
  qualityIssues: DataQualityIssue[];
  rawSampleRows: Array<Record<string, string>>;
  maskedSampleRows: Array<Record<string, string>>;
  piiColumns: string[];
  profileDurationMs: number;
}

export interface PreprocessingStep {
  stepTitle: string;
  columns: string[];
  action: string;
  rationale: string;
  priority: 'high' | 'medium' | 'low';
}

export interface ExcludedVariable {
  column: string;
  reason: string;
}

export interface RankedAlgorithm {
  rank: number;
  name: string;
  suitabilityScore: number;
  rationale: string;
  pros: string[];
  cons: string[];
  isRecommendedBest: boolean;
}

export interface EvaluationMetric {
  metric: string;
  reason: string;
}

export interface AnalyticalObjective {
  objectiveType: string;
  title: string;
  description: string;
  feasibilityRationale: string;
  targetVariable: string | null;
  inputVariables: string[];
  excludedVariables: ExcludedVariable[];
  algorithms: RankedAlgorithm[];
  bestAlgorithmJustification: string;
  evaluationMetrics: EvaluationMetric[];
  validationMethod: string;
}

export interface StatisticalTechnique {
  techniqueName: string;
  category: string;
  columnsToUse: string[];
  purpose: string;
  assumptionsOrNotes: string;
}

export interface BusinessInsights {
  applications: string[];
  expectedOutcomes: string[];
  limitations: string[];
  nextSteps: string[];
}

export interface DatasetSummaryAI {
  overview: string;
  likelyDomain: string;
  dataReadiness: string;
  keyObservations: string[];
}

export interface AdvisorResponse {
  datasetSummary: DatasetSummaryAI;
  preprocessingSteps: PreprocessingStep[];
  objectives: AnalyticalObjective[];
  statisticalTechniques: StatisticalTechnique[];
  businessInsights: BusinessInsights;
  validationWarnings?: string[];
}

export interface AnalyzeRequestPayload {
  profile: {
    fileName: string;
    fileType: string;
    rowCount: number;
    columnCount: number;
    memorySizeBytes: number;
    duplicateRowCount: number;
    duplicateRowPct: number;
    totalMissingPct: number;
    columns: Array<{
      name: string;
      inferredType: ColumnType;
      missingCount: number;
      missingPct: number;
      uniqueCount: number;
      sampleValues: string[];
      isConstant: boolean;
      isHighCardinality: boolean;
      numbersStoredAsTextCount: number;
      numbersStoredAsTextFormats: string[];
      mixedDateFormats: boolean;
      detectedDateFormats: string[];
      numericStats?: Omit<NumericStats, 'histogram'>;
      categoricalStats?: {
        topValues: CategoricalTopValue[];
        rareLevelsCount: number;
        inconsistentGroupCount: number;
      };
      piiDetected: boolean;
      piiCategories: string[];
    }>;
    correlations: CorrelationMatrix;
    classBalances: ClassBalanceReport[];
    qualityIssues: DataQualityIssue[];
  };
  sampleRows: Array<Record<string, string>>;
  businessQuestion?: string;
  targetColumn?: string;
}
