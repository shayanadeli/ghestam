/**
 * Cloudflare Workers AI helpers (Whisper transcription + plan extraction)
 * with bounded timeouts and deterministic local fallback.
 */
import {
  parsePlanFromText,
  validateExtractedDraft,
  type ExtractedPlanDraft,
} from '../shared/quick-parse';
import type { Env } from '../shared/types';

export const AI_TIMEOUT_MS = 4000;
export const MAX_VOICE_BYTES = 2 * 1024 * 1024;
export const MAX_VOICE_DURATION_SECONDS = 60;

export const WHISPER_MODEL = '@cf/openai/whisper-large-v3-turbo';
export const PLAN_EXTRACTION_MODEL = '@cf/meta/llama-3.1-8b-instruct';

async function runAiWithTimeout(
  ai: Env['AI'],
  model: string,
  input: Record<string, unknown>,
  timeoutMs: number
): Promise<unknown> {
  if (!ai || typeof ai.run !== 'function') return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const runPromise = Promise.resolve().then(() => ai.run(model, input));
    const timeoutPromise = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    return await Promise.race([runPromise, timeoutPromise]);
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function readTranscription(result: unknown): string | null {
  if (typeof result === 'string') {
    const text = result.trim();
    return text || null;
  }
  if (!result || typeof result !== 'object') return null;
  const obj = result as Record<string, any>;
  const candidates = [
    obj.text,
    obj.transcription,
    obj.result?.text,
    obj.result?.transcription,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return null;
}

/**
 * Transcribes voice/audio bytes using Workers AI Whisper.
 * Returns null on unavailable binding, invalid input, timeout or any AI error.
 */
export async function transcribeVoice(
  ai: Env['AI'],
  audioBytes: Uint8Array,
  timeoutMs: number = AI_TIMEOUT_MS
): Promise<string | null> {
  if (!ai || typeof ai.run !== 'function') return null;
  if (!(audioBytes instanceof Uint8Array)) return null;
  if (audioBytes.length === 0 || audioBytes.length > MAX_VOICE_BYTES) return null;
  try {
    const result = await runAiWithTimeout(
      ai,
      WHISPER_MODEL,
      {
        audio: Array.from(audioBytes),
        language: 'fa',
        task: 'transcribe',
      },
      timeoutMs
    );
    return readTranscription(result);
  } catch {
    return null;
  }
}

function buildExtractionPrompt(todayIso: string): string {
  return [
    'You extract a single debt/installment/loan/check plan from Persian text or Iranian bank SMS.',
    `Today's Gregorian ISO date is ${todayIso}.`,
    'Return ONLY one strict JSON object (no markdown fences, no commentary) with these fields:',
    '{',
    '  "title": string (short Persian title, max 120 chars),',
    '  "plan_type": "installment" | "check" | "single",',
    '  "provider": "bank_loan" | "store" | "digipay" | "snapppay" | "car" | "other",',
    '  "amount": integer Toman per installment (if source says ریال, divide by 10),',
    '  "installment_count": integer >= 1 (1 for checks/single commitments),',
    '  "first_due_date": Gregorian ISO date YYYY-MM-DD (convert Jalali dates),',
    '  "interval_months": integer >= 1 (default 1),',
    '  "sayadi_id": optional string of 16 digits (only for Sayadi checks),',
    '  "recipient_name": optional string',
    '}',
    'Rules: amount must be positive integer Toman; never invent a plan if no amount exists.',
    'If no plan can be extracted return {"error":"no_plan"}.',
  ].join('\n');
}

function readModelText(result: unknown): string | null {
  if (typeof result === 'string') return result;
  if (!result || typeof result !== 'object') return null;
  const obj = result as Record<string, any>;
  if (typeof obj.response === 'string') return obj.response;
  if (typeof obj.result?.response === 'string') return obj.result.response;
  if (typeof obj.text === 'string') return obj.text;
  const choiceContent = obj.choices?.[0]?.message?.content;
  if (typeof choiceContent === 'string') return choiceContent;
  if (obj.response && typeof obj.response === 'object') {
    try {
      return JSON.stringify(obj.response);
    } catch {
      return null;
    }
  }
  return null;
}

function extractJsonObject(raw: string): string | null {
  let text = raw.trim();
  if (!text) return null;
  // Strip markdown code fences if present.
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first < 0 || last <= first) return null;
  return text.slice(first, last + 1);
}

/**
 * Extracts a validated plan draft using Workers AI, falling back seamlessly to the
 * deterministic local parser on any AI error, timeout, invalid JSON or validation failure.
 */
export async function extractPlanWithAI(
  ai: Env['AI'],
  text: string,
  todayIso: string,
  timeoutMs: number = AI_TIMEOUT_MS
): Promise<ExtractedPlanDraft | null> {
  const fallback = parsePlanFromText(text, todayIso);
  if (!ai || typeof ai.run !== 'function') return fallback;
  try {
    const result = await runAiWithTimeout(
      ai,
      PLAN_EXTRACTION_MODEL,
      {
        messages: [
          { role: 'system', content: buildExtractionPrompt(todayIso) },
          { role: 'user', content: text },
        ],
        temperature: 0.1,
        max_tokens: 512,
      },
      timeoutMs
    );
    if (result === null) return fallback;
    const modelText = readModelText(result);
    if (!modelText) return fallback;
    const jsonText = extractJsonObject(modelText);
    if (!jsonText) return fallback;
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      return fallback;
    }
    const validated = validateExtractedDraft(parsed, todayIso);
    return validated ?? fallback;
  } catch {
    return fallback;
  }
}
