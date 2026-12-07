import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const KEY_NAME = 'cp9_gemini_key';

export const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
] as const;

export const DEFAULT_GEMINI_MODEL = GEMINI_MODELS[0];

const MODEL_PREFERENCE: string[] = [
  ...GEMINI_MODELS,
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
  'gemini-2.5-flash-preview-05-20',
  'gemini-2.0-flash-001',
];

export type Img = { mime: string; data: string };
export type Msg = { role: 'user' | 'model'; text: string; image?: Img; audio?: Img };
export type ErrorKind = 'network' | 'auth' | 'model' | 'rate_limit' | 'content' | 'server' | 'unknown';

let memoryKey: string | null = null;

export function getProxyUrl(): string {
  return (process.env.EXPO_PUBLIC_AI_PROXY_URL || '').trim().replace(/\/+$/, '');
}

export function isProxyMode(): boolean {
  return getProxyUrl().length > 0;
}

// ---------- key (stored in encrypted device storage on mobile, session memory on web) ----------
export async function getKey(): Promise<string | null> {
  if (Platform.OS === 'web') return memoryKey;
  try {
    return await SecureStore.getItemAsync(KEY_NAME);
  } catch {
    return memoryKey;
  }
}

export async function setKey(k: string): Promise<void> {
  const clean = k.trim();
  memoryKey = clean;
  if (Platform.OS === 'web') return;
  try {
    await SecureStore.setItemAsync(KEY_NAME, clean);
  } catch {
    throw new GeminiError('Could not save your key to encrypted device storage.', 0, 'unknown');
  }
}

export async function clearKey(): Promise<void> {
  memoryKey = null;
  if (Platform.OS === 'web') return;
  try {
    await SecureStore.deleteItemAsync(KEY_NAME);
  } catch {}
}

export class GeminiError extends Error {
  code: number;
  kind: ErrorKind;
  constructor(message: string, code: number, kind: ErrorKind = 'unknown') {
    super(message);
    this.name = 'GeminiError';
    this.code = code;
    this.kind = kind;
  }
}

function classifyError(status: number, text: string): { message: string; kind: ErrorKind } {
  const t = text.toLowerCase();
  if (status === 503 && t.includes('gemini_api_key')) {
    return {
      message: 'The AI backend proxy is missing GEMINI_API_KEY in its .env configuration.',
      kind: 'auth',
    };
  }
  if (status === 400 && (t.includes('api key') || t.includes('api_key'))) {
    return {
      message: 'Your Gemini key was rejected. Open CP9 settings and paste a valid key.',
      kind: 'auth',
    };
  }
  if (status === 401 || status === 403) {
    return {
      message: 'Your Gemini key is not authorized. Check it in CP9 settings or create a new one in Google AI Studio.',
      kind: 'auth',
    };
  }
  const isModelNotSupported =
    status === 404 ||
    (status === 400 &&
      (t.includes('not found') ||
        t.includes('not supported') ||
        t.includes('not available') ||
        t.includes('unknown model') ||
        t.includes('invalid model')));

  if (isModelNotSupported) {
    return {
      message: text
        ? `Model unavailable (${text}). Open CP9 settings and tap Refresh model list.`
        : 'This model is not available for your key. Open CP9 settings and pick another model.',
      kind: 'model',
    };
  }
  if (status === 429) {
    return {
      message: 'Too many requests, or the free limit is temporarily reached. Wait a moment and tap Retry, or pick a Flash-Lite model in settings.',
      kind: 'rate_limit',
    };
  }
  if (status >= 500 && status <= 599) {
    return {
      message: 'The AI service is busy right now. Please tap Retry in a moment.',
      kind: 'server',
    };
  }
  return {
    message: text ? `Something went wrong (${status}): ${text}` : `Something went wrong (code ${status}). Try again.`,
    kind: 'unknown',
  };
}

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

async function requestJson(url: string, headers: Record<string, string>, body?: object): Promise<any> {
  if (isOffline()) {
    throw new GeminiError('No internet connection. Connect to Wi-Fi or mobile data and tap Retry.', 0, 'network');
  }

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 60000);
  try {
    const res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctl.signal,
    });
    const raw = await res.text();
    let json: any = null;
    try {
      json = raw ? JSON.parse(raw) : null;
    } catch {}
    if (!res.ok) {
      const msg = json && json.error && json.error.message ? String(json.error.message) : raw;
      const mapped = classifyError(res.status, msg);
      throw new GeminiError(mapped.message, res.status, mapped.kind);
    }
    if (!json) {
      throw new GeminiError('Received an unreadable response from the AI service. Please tap Retry.', 0, 'server');
    }
    return json;
  } catch (e: any) {
    if (e instanceof GeminiError) throw e;
    if (e && e.name === 'AbortError') {
      throw new GeminiError('The request timed out. Check your internet connection and tap Retry.', 0, 'network');
    }
    throw new GeminiError('Could not reach the AI service. Check your internet connection and tap Retry.', 0, 'network');
  } finally {
    clearTimeout(timer);
  }
}

async function callDirect(endpoint: string, key: string, body?: object): Promise<any> {
  return requestJson(
    BASE + endpoint,
    { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body
  );
}

async function callProxy(endpoint: string, body?: object): Promise<any> {
  return requestJson(
    getProxyUrl() + endpoint,
    { 'Content-Type': 'application/json' },
    body
  );
}

function modelVersion(name: string): number {
  const m = name.match(/gemini-(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) : 0;
}

function isPreview(name: string): boolean {
  return /(preview|exp|experimental)/.test(name);
}

// Models this key/proxy can use for chat, ordered with most reliable free-tier models first.
export async function listModels(key?: string | null): Promise<string[]> {
  const j = isProxyMode()
    ? await callProxy('/api/models')
    : key
      ? await callDirect('/models?pageSize=200', key)
      : (() => { throw new GeminiError('Add your Gemini API key in CP9 settings first.', 401, 'auth'); })();

  const all: any[] = (j && j.models) || [];
  const names = all
    .filter((m) => (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0)
    .map((m) => String(m.name).replace('models/', ''))
    .filter((n) => n.indexOf('gemini') === 0)
    .filter((n) => !/(image|tts|embedding|robotics|live|audio|computer|native|vision|aqa|veo|imagen)/.test(n))
    .filter((n) => n.indexOf('flash') >= 0 || n.indexOf('pro') >= 0);

  return names.sort((a, b) => {
    const pa = MODEL_PREFERENCE.indexOf(a);
    const pb = MODEL_PREFERENCE.indexOf(b);
    if (pa >= 0 || pb >= 0) return (pa < 0 ? 999 : pa) - (pb < 0 ? 999 : pb);

    const pva = isPreview(a) ? 1 : 0;
    const pvb = isPreview(b) ? 1 : 0;
    if (pva !== pvb) return pva - pvb;

    const va = modelVersion(a);
    const vb = modelVersion(b);
    if (va !== vb) return vb - va;

    const rank = (n: string) => (n.includes('flash-lite') ? 0 : n.includes('flash') ? 1 : 2);
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra - rb;

    return a.localeCompare(b);
  });
}

// Picks a sensible starting model: stable Flash-Lite first, then stable Flash, then best available.
export function pickDefault(models: string[]): string {
  for (const preferred of MODEL_PREFERENCE) {
    if (models.indexOf(preferred) >= 0) return preferred;
  }
  const lite = models.filter((n) => n.includes('flash-lite') && !isPreview(n));
  const liteAny = models.filter((n) => n.includes('flash-lite'));
  const flash = models.filter((n) => n.includes('flash') && !isPreview(n));
  const pool = lite.length ? lite : liteAny.length ? liteAny : flash.length ? flash : models;
  return pool.length ? pool[0] : DEFAULT_GEMINI_MODEL;
}

export function sanitizeHistory(history: Msg[]): { role: 'user' | 'model'; parts: any[] }[] {
  const cleaned = history.filter((m) => m.text.trim().length > 0 || Boolean(m.image) || Boolean(m.audio));
  while (cleaned.length > 0 && cleaned[0].role === 'model') cleaned.shift();

  const out: { role: 'user' | 'model'; parts: any[] }[] = [];
  for (const m of cleaned) {
    const parts: any[] = [];
    if (m.text.trim()) parts.push({ text: m.text.trim() });
    if (m.image) parts.push({ inlineData: { mimeType: m.image.mime, data: m.image.data } });
    if (m.audio) {
      if (!m.text.trim()) parts.push({ text: "Listen carefully to the student's voice message (English or Hinglish) and reply helpfully." });
      parts.push({ inlineData: { mimeType: m.audio.mime, data: m.audio.data } });
    }
    if (parts.length === 0) continue;

    const prev = out[out.length - 1];
    if (prev && prev.role === m.role) {
      prev.parts.push(...parts);
    } else {
      out.push({ role: m.role, parts });
    }
  }
  return out;
}

export function speechCleanText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^[-*\u2022]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function ask(
  key: string | null,
  model: string,
  system: string,
  history: Msg[]
): Promise<{ text: string; model: string }> {
  const proxy = isProxyMode();
  if (!proxy && !key) {
    throw new GeminiError('Add your Gemini API key in CP9 settings to start chatting.', 401, 'auth');
  }

  const contents = sanitizeHistory(history);
  if (contents.length === 0) {
    throw new GeminiError('Please enter a question or attach a photo before sending.', 400, 'unknown');
  }

  const activeModel = (model || DEFAULT_GEMINI_MODEL).trim();
  const payload = {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: { temperature: 0.7, maxOutputTokens: 4096 },
  };

  const sendForModel = (m: string) =>
    proxy
      ? callProxy('/api/chat', { model: m, ...payload })
      : callDirect('/models/' + encodeURIComponent(m) + ':generateContent', key!, payload);

  let usedModel = activeModel;
  let j: any;

  try {
    j = await sendForModel(usedModel);
  } catch (e: any) {
    if (!(e instanceof GeminiError) || (e.kind !== 'model' && e.kind !== 'rate_limit')) {
      throw e;
    }

    let discovered: string[] = [];
    try {
      discovered = await listModels(key);
    } catch {}

    const candidates = Array.from(
      new Set([...discovered, ...MODEL_PREFERENCE].filter((c) => c && c !== usedModel))
    ).slice(0, 5);

    if (candidates.length === 0) throw e;

    let lastErr: any = e;
    let succeeded = false;
    for (const candidate of candidates) {
      try {
        j = await sendForModel(candidate);
        usedModel = candidate;
        succeeded = true;
        break;
      } catch (retryErr: any) {
        lastErr = retryErr;
        if (!(retryErr instanceof GeminiError) || (retryErr.kind !== 'model' && retryErr.kind !== 'rate_limit')) {
          throw retryErr;
        }
      }
    }
    if (!succeeded) throw lastErr;
  }

  const cand = j && j.candidates && j.candidates[0];
  const parts: any[] = (cand && cand.content && cand.content.parts) || [];
  const text = parts.map((p) => (p.text ? String(p.text) : '')).join('').trim();

  if (text) return { text, model: usedModel };

  const blockReason = j && j.promptFeedback && j.promptFeedback.blockReason;
  const finishReason = cand && cand.finishReason;
  if (
    blockReason ||
    finishReason === 'SAFETY' ||
    finishReason === 'RECITATION' ||
    finishReason === 'PROHIBITED_CONTENT' ||
    finishReason === 'BLOCKLIST' ||
    finishReason === 'SPII'
  ) {
    throw new GeminiError('CP9 could not answer that one. Try rephrasing your question.', 0, 'content');
  }
  throw new GeminiError('CP9 sent back an empty answer. Please tap Retry.', 0, 'server');
}
