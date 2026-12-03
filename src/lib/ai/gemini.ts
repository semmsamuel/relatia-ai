/**
 * Gemini API (@google/genai) schema generator. SERVER-ONLY: reads GEMINI_API_KEY from the environment.
 * [BACKEND] — src/lib/ai
 */
import { GoogleGenAI } from '@google/genai';
import type { SchemaGraph } from '@/types/schema';
import { aiOutputToSchemaGraph } from './convert';
import { SYSTEM_INSTRUCTION, buildUserPrompt } from './prompts';

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
export const MAX_PROMPT_LENGTH = 4000;
const DEFAULT_TIMEOUT_MS = 60_000;

export type AIGenerationErrorCode = 'CONFIG' | 'INVALID_INPUT' | 'UPSTREAM' | 'TIMEOUT' | 'INVALID_OUTPUT';

export class AIGenerationError extends Error {
  constructor(
    readonly code: AIGenerationErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'AIGenerationError';
  }
}

export interface GenerateSchemaInput {
  prompt: string;
  currentSchema?: SchemaGraph | null;
}

export interface GenerateSchemaOptions {
  /** Override API key (defaults to process.env.GEMINI_API_KEY). */
  apiKey?: string;
  /** Override model (defaults to process.env.GEMINI_MODEL or DEFAULT_GEMINI_MODEL). */
  model?: string;
  /** Request timeout in ms. Default: 60s. */
  timeoutMs?: number;
  /** Max retries on transient 429/5xx upstream errors. Default: 1. */
  maxRetries?: number;
  /** Inject a client (tests). */
  client?: Pick<GoogleGenAI, 'models'>;
}

export interface GenerateSchemaDetailedResult {
  schema: SchemaGraph;
  warnings: string[];
  model: string;
}

const EMPTY_SCHEMA: SchemaGraph = { tables: [], relations: [] };

let cachedClient: { key: string; client: GoogleGenAI } | null = null;

function getClient(apiKey: string): GoogleGenAI {
  if (cachedClient?.key !== apiKey) cachedClient = { key: apiKey, client: new GoogleGenAI({ apiKey }) };
  return cachedClient.client;
}

const BLOCKED_FINISH_REASONS = new Set(['SAFETY', 'RECITATION', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII']);

/** Strip optional ```json fences or surrounding prose and parse JSON. */
function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new SyntaxError('No JSON object found in model response');
  }
}

function isTransientUpstreamError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: unknown; code?: unknown }).status ?? (err as { code?: unknown }).code;
  if (typeof status === 'number') return status === 429 || (status >= 500 && status <= 504);
  if (typeof status === 'string') return ['429', '500', '502', '503', '504', 'ECONNRESET', 'ETIMEDOUT'].includes(status);
  return false;
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const t = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(signal.reason);
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** Full variant returning warnings & model used. */
export async function generateSchemaDetailed(
  input: GenerateSchemaInput,
  options: GenerateSchemaOptions = {},
): Promise<GenerateSchemaDetailedResult> {
  if (typeof window !== 'undefined') {
    throw new AIGenerationError('CONFIG', 'generateSchema must only run on the server');
  }
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
  if (!prompt) throw new AIGenerationError('INVALID_INPUT', 'Prompt is required');
  if (prompt.length > MAX_PROMPT_LENGTH) {
    throw new AIGenerationError('INVALID_INPUT', `Prompt exceeds ${MAX_PROMPT_LENGTH} characters`);
  }
  const currentSchema = input.currentSchema ?? EMPTY_SCHEMA;

  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY;
  if (!options.client && !apiKey) throw new AIGenerationError('CONFIG', 'GEMINI_API_KEY is not configured');
  const client = options.client ?? getClient(apiKey!);
  const model = options.model ?? process.env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL;

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = Math.max(0, options.maxRetries ?? 1);
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let text: string | undefined;
  let finishReason: string | undefined;
  try {
    let attempt = 0;
    for (;;) {
      try {
        const response = await client.models.generateContent({
          model,
          contents: buildUserPrompt(prompt, currentSchema),
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        });
        text = response.text;
        finishReason = response.candidates?.[0]?.finishReason;
        break;
      } catch (e) {
        if (controller.signal.aborted) {
          throw new AIGenerationError('TIMEOUT', `Gemini request timed out after ${timeoutMs}ms`, { cause: e });
        }
        if (attempt < maxRetries && isTransientUpstreamError(e)) {
          attempt++;
          await delay(300 * attempt, controller.signal);
          continue;
        }
        throw new AIGenerationError('UPSTREAM', 'Gemini request failed', { cause: e });
      }
    }
  } catch (e) {
    if (e instanceof AIGenerationError) throw e;
    if (controller.signal.aborted) {
      throw new AIGenerationError('TIMEOUT', `Gemini request timed out after ${timeoutMs}ms`, { cause: e });
    }
    throw new AIGenerationError('UPSTREAM', 'Gemini request failed', { cause: e });
  } finally {
    clearTimeout(timer);
  }

  if (!text) {
    if (finishReason && BLOCKED_FINISH_REASONS.has(finishReason)) {
      throw new AIGenerationError('INVALID_OUTPUT', 'Gemini refused to generate schema for this prompt');
    }
    throw new AIGenerationError('INVALID_OUTPUT', 'Gemini returned an empty response');
  }

  let raw: unknown;
  try {
    raw = extractJson(text);
  } catch (e) {
    throw new AIGenerationError('INVALID_OUTPUT', 'Gemini returned malformed JSON', { cause: e });
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray((raw as { tables?: unknown }).tables)) {
    throw new AIGenerationError('INVALID_OUTPUT', 'Gemini returned an unexpected JSON structure');
  }

  const { schema, warnings } = aiOutputToSchemaGraph(raw, currentSchema);
  if (schema.tables.length === 0) {
    throw new AIGenerationError('INVALID_OUTPUT', 'Gemini returned no usable tables');
  }
  return { schema, warnings, model };
}

/**
 * Generate (or iteratively modify) a schema from a natural-language prompt.
 * Contract for `POST /api/ai/generate`: resolves to a SchemaGraph `{ tables, relations }`.
 * Throws `AIGenerationError` (check `.code`: INVALID_INPUT -> 400, others -> 500/502/504).
 */
export async function generateSchema(
  input: GenerateSchemaInput,
  options: GenerateSchemaOptions = {},
): Promise<SchemaGraph> {
  return (await generateSchemaDetailed(input, options)).schema;
}
