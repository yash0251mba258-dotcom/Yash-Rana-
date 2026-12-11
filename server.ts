import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AdvisorResponse,
  AnalyticalObjective,
  AnalyzeRequestPayload,
  PreprocessingStep,
  StatisticalTechnique,
} from './src/types/analysis.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-4-hydrogen';
const REQUEST_TIMEOUT_MS = 75_000;

const ADVISOR_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    datasetSummary: {
      type: Type.OBJECT,
      properties: {
        overview: { type: Type.STRING },
        likelyDomain: { type: Type.STRING },
        dataReadiness: { type: Type.STRING },
        keyObservations: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
      required: ['overview', 'likelyDomain', 'dataReadiness', 'keyObservations'],
    },
    preprocessingSteps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          stepTitle: { type: Type.STRING },
          columns: { type: Type.ARRAY, items: { type: Type.STRING } },
          action: { type: Type.STRING },
          rationale: { type: Type.STRING },
          priority: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
        },
        required: ['stepTitle', 'columns', 'action', 'rationale', 'priority'],
      },
    },
    objectives: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          objectiveType: { type: Type.STRING },
          title: { type: Type.STRING },
          description: { type: Type.STRING },
          feasibilityRationale: { type: Type.STRING },
          targetVariable: { type: Type.STRING, nullable: true },
          inputVariables: { type: Type.ARRAY, items: { type: Type.STRING } },
          excludedVariables: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                column: { type: Type.STRING },
                reason: { type: Type.STRING },
              },
              required: ['column', 'reason'],
            },
          },
          algorithms: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                rank: { type: Type.INTEGER },
                name: { type: Type.STRING },
                suitabilityScore: { type: Type.INTEGER },
                rationale: { type: Type.STRING },
                pros: { type: Type.ARRAY, items: { type: Type.STRING } },
                cons: { type: Type.ARRAY, items: { type: Type.STRING } },
                isRecommendedBest: { type: Type.BOOLEAN },
              },
              required: [
                'rank',
                'name',
                'suitabilityScore',
                'rationale',
                'pros',
                'cons',
                'isRecommendedBest',
              ],
            },
          },
          bestAlgorithmJustification: { type: Type.STRING },
          evaluationMetrics: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                metric: { type: Type.STRING },
                reason: { type: Type.STRING },
              },
              required: ['metric', 'reason'],
            },
          },
          validationMethod: { type: Type.STRING },
        },
        required: [
          'objectiveType',
          'title',
          'description',
          'feasibilityRationale',
          'targetVariable',
          'inputVariables',
          'excludedVariables',
          'algorithms',
          'bestAlgorithmJustification',
          'evaluationMetrics',
          'validationMethod',
        ],
      },
    },
    statisticalTechniques: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          techniqueName: { type: Type.STRING },
          category: { type: Type.STRING },
          columnsToUse: { type: Type.ARRAY, items: { type: Type.STRING } },
          purpose: { type: Type.STRING },
          assumptionsOrNotes: { type: Type.STRING },
        },
        required: [
          'techniqueName',
          'category',
          'columnsToUse',
          'purpose',
          'assumptionsOrNotes',
        ],
      },
    },
    businessInsights: {
      type: Type.OBJECT,
      properties: {
        applications: { type: Type.ARRAY, items: { type: Type.STRING } },
        expectedOutcomes: { type: Type.ARRAY, items: { type: Type.STRING } },
        limitations: { type: Type.ARRAY, items: { type: Type.STRING } },
        nextSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['applications', 'expectedOutcomes', 'limitations', 'nextSteps'],
    },
  },
  required: [
    'datasetSummary',
    'preprocessingSteps',
    'objectives',
    'statisticalTechniques',
    'businessInsights',
  ],
};

function sanitizeAdvisorResponse(
  raw: AdvisorResponse,
  validColumns: Set<string>
): AdvisorResponse {
  const warnings: string[] = [];

  const filterExistingCols = (cols: string[], context: string): string[] => {
    const valid: string[] = [];
    for (const c of cols) {
      if (validColumns.has(c)) {
        if (!valid.includes(c)) valid.push(c);
      } else {
        warnings.push(`Removed unknown column "${c}" referenced in ${context}.`);
      }
    }
    return valid;
  };

  const preprocessingSteps: PreprocessingStep[] = (raw.preprocessingSteps ?? []).map(
    (step) => ({
      ...step,
      columns: filterExistingCols(step.columns ?? [], `preprocessing "${step.stepTitle}"`),
    })
  );

  const objectives: AnalyticalObjective[] = [];
  for (const obj of raw.objectives ?? []) {
    if (obj.targetVariable !== null && obj.targetVariable !== '' && !validColumns.has(obj.targetVariable)) {
      warnings.push(
        `Rejected objective "${obj.title}" because target variable "${obj.targetVariable}" does not exist in the dataset.`
      );
      continue;
    }

    const normalizedTarget =
      obj.targetVariable && obj.targetVariable.trim() !== '' ? obj.targetVariable : null;

    const inputVariables = filterExistingCols(
      obj.inputVariables ?? [],
      `objective "${obj.title}" inputs`
    ).filter((c) => c !== normalizedTarget);

    const excludedVariables = (obj.excludedVariables ?? []).filter((ex) => {
      if (validColumns.has(ex.column)) return true;
      warnings.push(
        `Removed unknown excluded column "${ex.column}" in objective "${obj.title}".`
      );
      return false;
    });

    const sortedAlgos = [...(obj.algorithms ?? [])]
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 5)
      .map((algo, idx) => ({
        ...algo,
        rank: idx + 1,
        suitabilityScore: Math.max(0, Math.min(100, Math.round(algo.suitabilityScore || 0))),
        isRecommendedBest: idx === 0,
      }));

    if (sortedAlgos.length === 0) continue;

    objectives.push({
      ...obj,
      targetVariable: normalizedTarget,
      inputVariables,
      excludedVariables,
      algorithms: sortedAlgos,
    });
  }

  const statisticalTechniques: StatisticalTechnique[] = (
    raw.statisticalTechniques ?? []
  ).map((tech) => ({
    ...tech,
    columnsToUse: filterExistingCols(
      tech.columnsToUse ?? [],
      `statistical technique "${tech.techniqueName}"`
    ),
  }));

  return {
    datasetSummary: {
      overview: raw.datasetSummary?.overview ?? 'No overview provided.',
      likelyDomain: raw.datasetSummary?.likelyDomain ?? 'General / Unspecified',
      dataReadiness: raw.datasetSummary?.dataReadiness ?? 'Requires review',
      keyObservations: Array.isArray(raw.datasetSummary?.keyObservations)
        ? raw.datasetSummary.keyObservations
        : [],
    },
    preprocessingSteps,
    objectives,
    statisticalTechniques,
    businessInsights: {
      applications: Array.isArray(raw.businessInsights?.applications)
        ? raw.businessInsights.applications
        : [],
      expectedOutcomes: Array.isArray(raw.businessInsights?.expectedOutcomes)
        ? raw.businessInsights.expectedOutcomes
        : [],
      limitations: Array.isArray(raw.businessInsights?.limitations)
        ? raw.businessInsights.limitations
        : [],
      nextSteps: Array.isArray(raw.businessInsights?.nextSteps)
        ? raw.businessInsights.nextSteps
        : [],
    },
    validationWarnings: warnings.length > 0 ? warnings : undefined,
  };
}

function buildAdvisorPrompt(payload: AnalyzeRequestPayload): string {
  const validColNames = payload.profile.columns.map((c) => c.name);

  return JSON.stringify(
    {
      validColumnNames: validColNames,
      userContext: {
        businessQuestion: payload.businessQuestion?.trim() || null,
        selectedTargetColumn: payload.targetColumn?.trim() || null,
      },
      datasetProfile: payload.profile,
      maskedSampleRows: payload.sampleRows.slice(0, 10),
    },
    null,
    2
  );
}

const SYSTEM_INSTRUCTION = `You are AlgoAdvisor, a senior machine learning architect and statistician.
You receive a deterministic statistical profile, correlation matrix, class balance summary, data quality diagnostics, and up to 10 PII-masked sample rows for an arbitrary unseen dataset.

STRICT RULES:
1. COLUMN GROUNDING: Every column name you reference anywhere (targetVariable, inputVariables, excludedVariables, preprocessingSteps.columns, statisticalTechniques.columnsToUse) MUST be copied character-for-character from "validColumnNames". Never invent, rename, or infer columns that do not exist in "validColumnNames".
2. NO FABRICATED TRAINING OR METRICS: You have NOT trained any model on this data. NEVER claim a model was trained, fitted, or evaluated, and NEVER invent or report accuracy, F1, AUC, precision, recall, RMSE, MAE, or R-squared numbers. The "suitabilityScore" (0-100) reflects theoretical algorithmic fit to the dataset structure only.
3. FEASIBLE OBJECTIVES ONLY: Propose ALL feasible ML/analytical objectives (e.g., Classification, Regression, Clustering, Time-Series Forecasting, Anomaly Detection, Association Rule Mining, Survival Analysis, Text Analytics / NLP, Dimensionality Reduction) ONLY where the dataset's actual columns and types genuinely support them. For example:
   - Only propose Forecasting if a datetime column and time-varying metrics exist.
   - Only propose Survival Analysis if time-to-event / duration AND event-indicator columns exist.
   - Only propose Text Analytics if free_text columns exist.
   - If the user specified selectedTargetColumn, include and prioritize feasible supervised objectives for that target, plus relevant unsupervised or analytical objectives.
4. UNRESTRICTED ALGORITHMS: Do NOT restrict recommendations to any fixed list. Recommend 3 to 5 ranked algorithms per objective drawn from the full breadth of ML, deep tabular, statistical, boosting, kernel, Bayesian, time-series, density, or NLP methods best matched to row count, feature types, skew, outliers, missingness, and class balance.
5. EXPLICIT EXCLUSIONS: In each objective's excludedVariables, list relevant dataset columns that should NOT be used as inputs (e.g. ID columns, constant columns, post-outcome leakage candidates, excessive missingness, or raw unencoded free text when using tabular models) and explain why.
6. TIE PREPROCESSING TO NAMED COLUMNS: Reference exact column names when specifying imputation, formatting cleanup (e.g. currency/percentage strings), date normalization, outlier treatment, encoding, or scaling.
7. STATISTICAL TECHNIQUES: Recommend concrete hypothesis tests, correlation/association methods, group comparison tests, or structural diagnostics using exact column names from validColumnNames.
8. CONCISE & PRACTICAL: Keep rationale, pros, cons, and business insights concrete, grounded in the observed data, and free of hype.`;

function parseGeminiJson(rawText: string): AdvisorResponse {
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return JSON.parse(cleaned) as AdvisorResponse;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/analyze', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(500).json({
        error: 'Gemini API key is not configured on the server. Please set GEMINI_API_KEY in Settings > Secrets.',
        code: 'MISSING_API_KEY',
        retryable: false,
      });
      return;
    }

    const body = req.body as AnalyzeRequestPayload | undefined;
    if (!body || !body.profile || !Array.isArray(body.profile.columns) || body.profile.columns.length === 0) {
      res.status(400).json({
        error: 'Invalid analysis payload: dataset profile and columns are required.',
        code: 'BAD_REQUEST',
        retryable: false,
      });
      return;
    }

    const validColumns = new Set(body.profile.columns.map((c) => c.name));
    if (body.targetColumn && body.targetColumn.trim() !== '' && !validColumns.has(body.targetColumn)) {
      res.status(400).json({
        error: `Selected target column "${body.targetColumn}" does not exist in the dataset.`,
        code: 'INVALID_TARGET',
        retryable: false,
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const prompt = buildAdvisorPrompt(body);

    try {
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        setTimeout(() => {
          const err = new Error('The AI advisory request timed out after 75 seconds.');
          err.name = 'TimeoutError';
          reject(err);
        }, REQUEST_TIMEOUT_MS);
      });

      const response = await Promise.race([
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: prompt,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: ADVISOR_RESPONSE_SCHEMA,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          },
        }),
        timeoutPromise,
      ]);

      const rawText = response.text;
      if (!rawText || rawText.trim() === '') {
        res.status(502).json({
          error: 'The AI advisor returned an empty response. Please retry.',
          code: 'EMPTY_RESPONSE',
          retryable: true,
        });
        return;
      }

      let parsed: AdvisorResponse;
      try {
        parsed = parseGeminiJson(rawText);
      } catch {
        res.status(502).json({
          error: 'The AI advisor returned invalid JSON output. Please retry the analysis.',
          code: 'INVALID_JSON',
          retryable: true,
        });
        return;
      }

      const sanitized = sanitizeAdvisorResponse(parsed, validColumns);
      res.json(sanitized);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      const name = err instanceof Error ? err.name : '';

      if (name === 'TimeoutError' || /timeout|ETIMEDOUT|DEADLINE_EXCEEDED/i.test(message)) {
        res.status(504).json({
          error: 'Analysis timed out waiting for the AI model. Please retry.',
          code: 'TIMEOUT',
          retryable: true,
        });
        return;
      }

      if (/429|RESOURCE_EXHAUSTED|rate limit|quota/i.test(message)) {
        res.status(429).json({
          error: 'AI service rate limit or quota reached. Wait a few seconds and click Retry.',
          code: 'RATE_LIMIT',
          retryable: true,
        });
        return;
      }

      if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(message)) {
        res.status(403).json({
          error: 'Gemini API authentication failed. Please check GEMINI_API_KEY in Settings > Secrets.',
          code: 'AUTH_ERROR',
          retryable: false,
        });
        return;
      }

      res.status(500).json({
        error: `AI advisory failed: ${message}`,
        code: 'UPSTREAM_ERROR',
        retryable: true,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AlgoAdvisor server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
