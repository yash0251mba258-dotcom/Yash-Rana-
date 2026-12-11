import type { AdvisorResponse, DatasetProfile } from '../types/analysis';
import { formatBytes, formatNumber, formatTypeLabel } from './formatters';

export function generateMarkdownReport(
  profile: DatasetProfile,
  advisor: AdvisorResponse | null,
  businessQuestion?: string,
  targetColumn?: string
): string {
  const lines: string[] = [];
  const generatedAt = new Date().toISOString();

  lines.push(`# AlgoAdvisor Dataset & ML Advisory Report`);
  lines.push('');
  lines.push(`- **File:** ${profile.fileName}${profile.selectedSheet ? ` (Sheet: ${profile.selectedSheet})` : ''}`);
  lines.push(`- **Generated:** ${generatedAt}`);
  lines.push(`- **Dimensions:** ${profile.rowCount.toLocaleString()} rows × ${profile.columnCount} columns`);
  lines.push(`- **Estimated Memory Size:** ${formatBytes(profile.memorySizeBytes)}`);
  lines.push(`- **Duplicate Rows:** ${profile.duplicateRowCount.toLocaleString()} (${profile.duplicateRowPct.toFixed(2)}%)`);
  lines.push(`- **Overall Missing Cells:** ${profile.totalMissingCells.toLocaleString()} (${profile.totalMissingPct.toFixed(2)}%)`);
  if (businessQuestion?.trim()) {
    lines.push(`- **Business Question:** ${businessQuestion.trim()}`);
  }
  if (targetColumn?.trim()) {
    lines.push(`- **Selected Target Column:** ${targetColumn.trim()}`);
  }
  lines.push('');

  if (advisor) {
    lines.push(`## 1. Executive Summary & Domain`);
    lines.push(`- **Likely Domain:** ${advisor.datasetSummary.likelyDomain}`);
    lines.push(`- **Data Readiness:** ${advisor.datasetSummary.dataReadiness}`);
    lines.push('');
    lines.push(advisor.datasetSummary.overview);
    lines.push('');
    if (advisor.datasetSummary.keyObservations.length > 0) {
      lines.push(`### Key Observations`);
      for (const obs of advisor.datasetSummary.keyObservations) {
        lines.push(`- ${obs}`);
      }
      lines.push('');
    }
  }

  lines.push(`## 2. Column Profiles`);
  lines.push(`| Column | Type | Missing | Unique | Key Diagnostics |`);
  lines.push(`| --- | --- | --- | --- | --- |`);
  for (const col of profile.columns) {
    const diagnostics: string[] = [];
    if (col.isConstant) diagnostics.push('Constant');
    if (col.isHighCardinality) diagnostics.push('High cardinality');
    if (col.numbersStoredAsTextCount > 0) {
      diagnostics.push(`Numbers as text (${col.numbersStoredAsTextFormats.join(', ')})`);
    }
    if (col.mixedDateFormats) diagnostics.push('Mixed date formats');
    if (col.piiDetected) diagnostics.push(`PII masked (${col.piiCategories.join(', ')})`);
    if (col.numericStats) {
      diagnostics.push(
        `Mean ${formatNumber(col.numericStats.mean)}, Median ${formatNumber(col.numericStats.median)}, Std ${formatNumber(col.numericStats.std)}, IQR Outliers ${col.numericStats.iqrOutlierCount}`
      );
    } else if (col.categoricalStats && col.categoricalStats.topValues.length > 0) {
      const top = col.categoricalStats.topValues[0];
      const topDisp = col.piiDetected ? '[MASKED_PII]' : top.value;
      diagnostics.push(`Top: "${topDisp}" (${top.pct.toFixed(1)}%)`);
    }
    lines.push(
      `| ${col.name} | ${formatTypeLabel(col.inferredType)} | ${col.missingCount.toLocaleString()} (${col.missingPct.toFixed(1)}%) | ${col.uniqueCount.toLocaleString()} | ${diagnostics.join('; ') || 'Nominal'} |`
    );
  }
  lines.push('');

  lines.push(`## 3. Data Quality Diagnostics`);
  if (profile.qualityIssues.length === 0) {
    lines.push(`No significant data quality issues detected.`);
  } else {
    for (const issue of profile.qualityIssues) {
      lines.push(`- **[${issue.severity.toUpperCase()}] ${issue.title}**${issue.metricValue ? ` (${issue.metricValue})` : ''}: ${issue.description}${issue.affectedColumns.length > 0 ? ` Columns: ${issue.affectedColumns.join(', ')}.` : ''}`);
    }
  }
  lines.push('');

  if (profile.correlations.strongPairs.length > 0) {
    lines.push(`### Strong Numeric Correlations (|r| >= 0.5)`);
    for (const pair of profile.correlations.strongPairs) {
      lines.push(`- ${pair.colA} ↔ ${pair.colB}: r = ${pair.r.toFixed(3)}`);
    }
    lines.push('');
  }

  if (advisor) {
    lines.push(`## 4. Recommended Preprocessing Steps`);
    for (const step of advisor.preprocessingSteps) {
      lines.push(`- **[${step.priority.toUpperCase()}] ${step.stepTitle}** (${step.columns.join(', ') || 'Dataset-wide'})`);
      lines.push(`  - Action: ${step.action}`);
      lines.push(`  - Rationale: ${step.rationale}`);
    }
    lines.push('');

    lines.push(`## 5. Feasible Analytical Objectives & Ranked Algorithms`);
    for (const obj of advisor.objectives) {
      lines.push(`### ${obj.objectiveType}: ${obj.title}`);
      lines.push(obj.description);
      lines.push('');
      lines.push(`- **Feasibility Rationale:** ${obj.feasibilityRationale}`);
      lines.push(`- **Target Variable:** ${obj.targetVariable ?? 'None (Unsupervised)'}`);
      lines.push(`- **Input Variables:** ${obj.inputVariables.join(', ') || 'None'}`);
      if (obj.excludedVariables.length > 0) {
        lines.push(`- **Excluded Variables:**`);
        for (const ex of obj.excludedVariables) {
          lines.push(`  - ${ex.column}: ${ex.reason}`);
        }
      }
      lines.push(`- **Validation Method:** ${obj.validationMethod}`);
      lines.push(`- **Evaluation Metrics:** ${obj.evaluationMetrics.map((m) => `${m.metric} (${m.reason})`).join('; ')}`);
      lines.push('');
      lines.push(`#### Ranked Algorithms`);
      for (const algo of obj.algorithms) {
        lines.push(`${algo.rank}. **${algo.name}** (Suitability: ${algo.suitabilityScore}/100${algo.isRecommendedBest ? ' — Recommended Best' : ''})`);
        lines.push(`   - Rationale: ${algo.rationale}`);
        lines.push(`   - Pros: ${algo.pros.join('; ')}`);
        lines.push(`   - Cons: ${algo.cons.join('; ')}`);
      }
      lines.push('');
      lines.push(`- **Best Algorithm Justification:** ${obj.bestAlgorithmJustification}`);
      lines.push('');
    }

    lines.push(`## 6. Statistical & Analytical Techniques`);
    for (const tech of advisor.statisticalTechniques) {
      lines.push(`- **${tech.techniqueName}** (${tech.category}) — Columns: ${tech.columnsToUse.join(', ') || 'N/A'}`);
      lines.push(`  - Purpose: ${tech.purpose}`);
      lines.push(`  - Assumptions / Notes: ${tech.assumptionsOrNotes}`);
    }
    lines.push('');

    lines.push(`## 7. Business Applications, Outcomes & Limitations`);
    lines.push(`### Applications`);
    for (const item of advisor.businessInsights.applications) lines.push(`- ${item}`);
    lines.push('');
    lines.push(`### Expected Outcomes`);
    for (const item of advisor.businessInsights.expectedOutcomes) lines.push(`- ${item}`);
    lines.push('');
    lines.push(`### Limitations & Risks`);
    for (const item of advisor.businessInsights.limitations) lines.push(`- ${item}`);
    lines.push('');
    lines.push(`### Recommended Next Steps`);
    for (const item of advisor.businessInsights.nextSteps) lines.push(`- ${item}`);
  }

  return lines.join('\n');
}

export function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
