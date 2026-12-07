import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const KEY_NAME = 'cp9_gemini_key';

// Single model used across all CP9 features (chat, diagram scan, voice, timetable scan, flashcards, study plan)
export const GEMINI_MODEL = 'gemini-3.5-flash-lite';

export type Img = { mime: string; data: string };
export type Msg = { role: 'user' | 'model'; text: string; image?: Img; audio?: Img };
export type ErrorKind = 'network' | 'auth' | 'rate_limit' | 'content' | 'server' | 'unknown';

let memoryKey: string | null = null;
let verifiedKeySig: string | null = null;

// Hosted backend proxy keeps GEMINI_API_KEY off the mobile bundle and Git repo
export const DEFAULT_PROXY_URL = 'https://cp9-college-companion.netlify.app';

export function getProxyUrl(): string {
  const custom = (process.env.EXPO_PUBLIC_AI_PROXY_URL || '').trim();
  return (custom || DEFAULT_PROXY_URL).replace(/\/+$/, '');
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
  verifiedKeySig = null;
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
      message: 'The AI backend service is missing GEMINI_API_KEY configuration on the server.',
      kind: 'auth',
    };
  }
  if (status === 400 && (t.includes('api key') || t.includes('api_key'))) {
    return {
      message: 'The server Gemini key was rejected. Check the backend environment configuration.',
      kind: 'auth',
    };
  }
  if (
    status === 401 ||
    status === 403 ||
    status === 404 ||
    (status === 400 &&
      (t.includes('not found') ||
        t.includes('not supported') ||
        t.includes('not available') ||
        t.includes('unknown model') ||
        t.includes('invalid model')))
  ) {
    return {
      message: "The backend API key can't use this model.",
      kind: 'auth',
    };
  }
  if (status === 429) {
    return {
      message: 'Too many requests, or the free limit is temporarily reached. Wait a moment and tap Retry.',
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

// Verifies that the configured key/proxy can generate content with GEMINI_MODEL before using it.
export async function testModel(key?: string | null): Promise<void> {
  const proxy = isProxyMode();
  if (!proxy && !key) {
    throw new GeminiError('Add your Gemini API key in CP9 settings first.', 401, 'auth');
  }

  const probe = {
    contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
    generationConfig: { temperature: 0, maxOutputTokens: 32 },
  };

  if (proxy) {
    await callProxy('/api/chat', { model: GEMINI_MODEL, ...probe });
    verifiedKeySig = 'PROXY:' + getProxyUrl();
  } else {
    await callDirect('/models/' + encodeURIComponent(GEMINI_MODEL) + ':generateContent', key!, probe);
    verifiedKeySig = key!;
  }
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

export async function ask(key: string | null, system: string, history: Msg[]): Promise<string> {
  const proxy = isProxyMode();
  if (!proxy && !key) {
    throw new GeminiError('Add your Gemini API key in CP9 settings to start chatting.', 401, 'auth');
  }

  const contents = sanitizeHistory(history);
  if (contents.length === 0) {
    throw new GeminiError('Please enter a question or attach a photo before sending.', 400, 'unknown');
  }

  const sig = proxy ? 'PROXY:' + getProxyUrl() : key!;
  if (verifiedKeySig !== sig) {
    await testModel(key);
  }

  const payload = {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: { temperature: 0.7, maxOutputTokens: 4096 },
  };

  const j = proxy
    ? await callProxy('/api/chat', { model: GEMINI_MODEL, ...payload })
    : await callDirect('/models/' + encodeURIComponent(GEMINI_MODEL) + ':generateContent', key!, payload);

  const cand = j && j.candidates && j.candidates[0];
  const parts: any[] = (cand && cand.content && cand.content.parts) || [];
  const answerParts = parts.filter((p) => !p.thought);
  const text = (answerParts.length > 0 ? answerParts : parts)
    .map((p) => (p.text ? String(p.text) : ''))
    .join('')
    .trim();

  if (text) return text;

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
