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

function resolvePort(): number {
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const parsed = Number(process.argv[portFlagIdx + 1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return Number(process.env.PORT || 3000);
}

const PORT = resolvePort();
const MODEL_NAME = 'gemini-4-hydrogen';
const REQUEST_TIMEOUT_MS = 50_000;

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

  return JSON.stringify({
    validColumnNames: validColNames,
    userContext: {
      businessQuestion: payload.businessQuestion?.trim() || null,
      selectedTargetColumn: payload.targetColumn?.trim() || null,
    },
    datasetProfile: payload.profile,
    maskedSampleRows: payload.sampleRows.slice(0, 10),
  });
}

const SYSTEM_INSTRUCTION = `You are AlgoAdvisor, a senior machine learning architect and statistician.
You receive a deterministic statistical profile, correlation matrix, class balance summary, data quality diagnostics, and up to 10 PII-masked sample rows for an arbitrary unseen dataset.

STRICT RULES:
1. COLUMN GROUNDING: Every column name you reference anywhere (targetVariable, inputVariables, excludedVariables, preprocessingSteps.columns, statisticalTechniques.columnsToUse) MUST be copied character-for-character from "validColumnNames". Never invent, rename, or infer columns that do not exist in "validColumnNames".
2. NO FABRICATED TRAINING OR METRICS: You have NOT trained any model on this data. NEVER claim a model was trained, fitted, or evaluated, and NEVER invent or report accuracy, F1, AUC, precision, recall, RMSE, MAE, or R-squared numbers. The "suitabilityScore" (0-100) reflects theoretical algorithmic fit to the dataset structure only.
3. FEASIBLE OBJECTIVES ONLY: Propose feasible ML/analytical objectives (e.g., Classification, Regression, Clustering, Time-Series Forecasting, Anomaly Detection, Association Rule Mining, Survival Analysis, Text Analytics / NLP, Dimensionality Reduction) ONLY where the dataset's actual columns and types genuinely support them. For example:
   - Only propose Forecasting if a datetime column and time-varying metrics exist.
   - Only propose Survival Analysis if time-to-event / duration AND event-indicator columns exist.
   - Only propose Text Analytics if free_text columns exist.
   - If the user specified selectedTargetColumn, include and prioritize feasible supervised objectives for that target, plus relevant unsupervised or analytical objectives.
4. UNRESTRICTED ALGORITHMS: Do NOT restrict recommendations to any fixed list. Recommend 3 to 5 ranked algorithms per objective drawn from the full breadth of ML, deep tabular, statistical, boosting, kernel, Bayesian, time-series, density, or NLP methods best matched to row count, feature types, skew, outliers, missingness, and class balance. Keep each algorithm name clean and concise.
5. EXPLICIT EXCLUSIONS: In each objective's excludedVariables, list relevant dataset columns that should NOT be used as inputs (e.g. ID columns, constant columns, post-outcome leakage candidates, excessive missingness, or raw unencoded free text when using tabular models) and explain why.
6. TIE PREPROCESSING TO NAMED COLUMNS: Reference exact column names when specifying imputation, formatting cleanup (e.g. currency/percentage strings), date normalization, outlier treatment, encoding, or scaling.
7. STATISTICAL TECHNIQUES: Recommend concrete hypothesis tests, correlation/association methods, group comparison tests, or structural diagnostics using exact column names from validColumnNames.
8. CONCISE & PRACTICAL: Keep likelyDomain to 2-6 words, dataReadiness to 1 concise sentence, and all rationale/pros/cons/insights crisp (1-2 sentences each) so the full structured JSON remains focused and fast.`;

function parseGeminiJson(rawText: string): AdvisorResponse {
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return JSON.parse(cleaned) as AdvisorResponse;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      model: MODEL_NAME,
    });
  });

  app.post('/api/analyze', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      console.error('[POST /api/analyze] Missing or placeholder GEMINI_API_KEY in server environment.');
      res.status(500).json({
        error: 'Gemini API key is not configured on the server. Please set GEMINI_API_KEY in Settings > Secrets.',
        code: 'MISSING_API_KEY',
        status: 500,
        retryable: false,
      });
      return;
    }

    const body = req.body as AnalyzeRequestPayload | undefined;
    if (!body || !body.profile || !Array.isArray(body.profile.columns) || body.profile.columns.length === 0) {
      console.warn('[POST /api/analyze] Invalid payload: missing profile or columns.');
      res.status(400).json({
        error: 'Invalid analysis payload: dataset profile and columns are required.',
        code: 'BAD_REQUEST',
        status: 400,
        retryable: false,
      });
      return;
    }

    const validColumns = new Set(body.profile.columns.map((c) => c.name));
    if (body.targetColumn && body.targetColumn.trim() !== '' && !validColumns.has(body.targetColumn)) {
      console.warn('[POST /api/analyze] Invalid target column requested:', body.targetColumn);
      res.status(400).json({
        error: `Selected target column "${body.targetColumn}" does not exist in the dataset.`,
        code: 'INVALID_TARGET',
        status: 400,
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

    const extractErrorDetails = (err: unknown) => {
      const errAny = err as { status?: number; statusCode?: number; code?: string | number; message?: string; name?: string };
      const rawMessage = err instanceof Error ? err.message : String(err);
      const name = err instanceof Error ? err.name : '';
      let numericStatus =
        typeof errAny?.status === 'number'
          ? errAny.status
          : typeof errAny?.statusCode === 'number'
            ? errAny.statusCode
            : undefined;
      let cleanMessage = rawMessage;
      let apiStatusStr: string | undefined;

      try {
        const parsedErr = JSON.parse(rawMessage) as {
          error?: { code?: number; message?: string; status?: string };
          message?: string;
        };
        if (parsedErr?.error?.message) cleanMessage = parsedErr.error.message;
        else if (parsedErr?.message) cleanMessage = parsedErr.message;
        if (!numericStatus && typeof parsedErr?.error?.code === 'number') {
          numericStatus = parsedErr.error.code;
        }
        if (parsedErr?.error?.status) {
          apiStatusStr = parsedErr.error.status;
        }
      } catch {
        // Keep rawMessage when not JSON
      }

      return { rawMessage, cleanMessage, name, numericStatus, apiStatusStr };
    };

    try {
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        setTimeout(() => {
          const err = new Error('The AI advisory request timed out after 50 seconds.');
          err.name = 'TimeoutError';
          reject(err);
        }, REQUEST_TIMEOUT_MS);
      });

      const isTransientOrTimeoutError = (err: unknown): boolean => {
        const { rawMessage, name, numericStatus } = extractErrorDetails(err);
        if (name === 'TimeoutError' || name === 'AbortError') return true;
        if (numericStatus === 503 || numericStatus === 500 || numericStatus === 502 || numericStatus === 504) return true;
        return /503|UNAVAILABLE|high demand|overloaded|500|INTERNAL|ECONNRESET|timeout|ETIMEDOUT|ABORT/i.test(rawMessage);
      };

      const invokeModelWithTimeout = async (modelName: string, timeoutMs: number) => {
        const isGemini4 = modelName.startsWith('gemini-4-');
        const callPromise = ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: ADVISOR_RESPONSE_SCHEMA,
            thinkingConfig: {
              thinkingLevel: isGemini4 ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
            },
            httpOptions: {
              timeout: timeoutMs,
            },
          },
        });
        const perAttemptTimeout = new Promise<never>((_resolve, reject) => {
          setTimeout(() => {
            const err = new Error(`Model ${modelName} timed out after ${Math.round(timeoutMs / 1000)}s`);
            err.name = 'TimeoutError';
            reject(err);
          }, timeoutMs);
        });
        return Promise.race([callPromise, perAttemptTimeout]);
      };

      const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

      const callWithRetries = async () => {
        const attempts: Array<{ model: string; timeoutMs: number; delayMs: number }> = [
          { model: MODEL_NAME, timeoutMs: 16_000, delayMs: 0 },
          { model: 'gemini-3.5-flash-lite', timeoutMs: 20_000, delayMs: 0 },
          { model: 'gemini-3.5-flash-lite', timeoutMs: 25_000, delayMs: 500 },
        ];
        let lastErr: unknown;
        for (let i = 0; i < attempts.length; i++) {
          const step = attempts[i];
          if (step.delayMs > 0) await sleep(step.delayMs);
          const startedAt = Date.now();
          try {
            const response = await invokeModelWithTimeout(step.model, step.timeoutMs);
            const rawText = response.text;
            if (!rawText || rawText.trim() === '') {
              lastErr = new Error('EMPTY_RESPONSE');
              console.warn(`[POST /api/analyze] Attempt ${i + 1}/${attempts.length} (${step.model}) returned empty response.`);
              continue;
            }
            const parsed = parseGeminiJson(rawText);
            console.log(
              `[POST /api/analyze] Succeeded with ${step.model} in ${Date.now() - startedAt}ms`
            );
            return parsed;
          } catch (err) {
            lastErr = err;
            const { cleanMessage, numericStatus } = extractErrorDetails(err);
            console.warn(
              `[POST /api/analyze] Attempt ${i + 1}/${attempts.length} (${step.model}) failed after ${Date.now() - startedAt}ms:`,
              { status: numericStatus ?? null, message: cleanMessage }
            );
            const canFallback =
              isTransientOrTimeoutError(err) ||
              err instanceof SyntaxError ||
              cleanMessage === 'EMPTY_RESPONSE';
            if (!canFallback) {
              throw err;
            }
          }
        }
        throw lastErr;
      };

      const parsed = await Promise.race([callWithRetries(), timeoutPromise]);
      const sanitized = sanitizeAdvisorResponse(parsed, validColumns);
      res.json(sanitized);
    } catch (err: unknown) {
      const { rawMessage, cleanMessage, name, numericStatus, apiStatusStr } = extractErrorDetails(err);

      console.error('[POST /api/analyze] Request failed:', {
        status: numericStatus ?? null,
        apiStatus: apiStatusStr ?? null,
        name,
        message: cleanMessage,
        rawError: err,
      });

      // Nginx in this runtime intercepts 403/502/503/504 with HTML error pages.
      // Use proxy-safe HTTP status when forwarded through proxy, while keeping exact status in JSON.
      const viaReverseProxy = Boolean(req.headers['x-forwarded-host'] || req.headers['x-forwarded-for']);
      const sendError = (realStatus: number, error: string, code: string, retryable: boolean) => {
        const proxyIntercepted = realStatus === 403 || realStatus === 502 || realStatus === 503 || realStatus === 504;
        const wireStatus = viaReverseProxy && proxyIntercepted ? (realStatus === 403 ? 401 : 500) : realStatus;
        res.status(wireStatus).json({
          error,
          code,
          status: realStatus,
          retryable,
        });
      };

      if (rawMessage === 'EMPTY_RESPONSE') {
        sendError(502, 'The AI advisor returned an empty response. Please retry.', 'EMPTY_RESPONSE', true);
        return;
      }

      if (err instanceof SyntaxError) {
        sendError(
          502,
          `The AI advisor returned invalid JSON output (${cleanMessage}). Please retry the analysis.`,
          'INVALID_JSON',
          true
        );
        return;
      }

      if (name === 'TimeoutError' || /timeout|ETIMEDOUT|DEADLINE_EXCEEDED/i.test(rawMessage)) {
        sendError(
          504,
          `Analysis timed out waiting for the AI model (${cleanMessage}). Please retry.`,
          'TIMEOUT',
          true
        );
        return;
      }

      if (numericStatus === 429 || /429|RESOURCE_EXHAUSTED|rate limit|quota/i.test(rawMessage)) {
        sendError(429, `AI service rate limit or quota reached: ${cleanMessage}`, 'RATE_LIMIT', true);
        return;
      }

      if (numericStatus === 503 || /503|UNAVAILABLE|high demand/i.test(rawMessage)) {
        sendError(503, `AI service temporarily unavailable: ${cleanMessage}`, 'SERVICE_UNAVAILABLE', true);
        return;
      }

      if (
        numericStatus === 401 ||
        numericStatus === 403 ||
        /API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(rawMessage)
      ) {
        const authStatus = numericStatus === 401 ? 401 : 403;
        sendError(
          authStatus,
          `Gemini API authentication failed: ${cleanMessage}. Please check GEMINI_API_KEY in Settings > Secrets.`,
          'AUTH_ERROR',
          false
        );
        return;
      }

      if (numericStatus === 404 || apiStatusStr === 'NOT_FOUND' || /NOT_FOUND|is not found for API version/i.test(rawMessage)) {
        sendError(404, `Gemini model or endpoint not found (${MODEL_NAME}): ${cleanMessage}`, 'MODEL_NOT_FOUND', false);
        return;
      }

      const outStatus = numericStatus && numericStatus >= 400 && numericStatus < 600 ? numericStatus : 500;
      sendError(outStatus, `AI advisory failed: ${cleanMessage}`, apiStatusStr || 'UPSTREAM_ERROR', outStatus >= 500);
    }
  });

  app.use('/api', (req, res) => {
    console.warn(`[API 404] Unmatched route: ${req.method} ${req.originalUrl}`);
    res.status(404).json({
      error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
      code: 'NOT_FOUND',
      status: 404,
      retryable: false,
    });
  });

  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    const errAny = err as { status?: number; statusCode?: number; type?: string; message?: string };
    const status = errAny?.status ?? errAny?.statusCode ?? 500;
    const message = errAny?.message || 'Unexpected server middleware error.';
    console.error(`[API Middleware Error] ${req.method} ${req.originalUrl}:`, { status, type: errAny?.type, message, err });
    res.status(status).json({
      error: message,
      code: errAny?.type || 'MIDDLEWARE_ERROR',
      status,
      retryable: status >= 500,
    });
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
