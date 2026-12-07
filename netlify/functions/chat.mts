import type { Config } from '@netlify/functions';

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

export default async (req: Request) => {
  const apiKey = (
    Netlify.env.get('CP9_GEMINI_API_KEY') ||
    Netlify.env.get('GEMINI_API_KEY') ||
    ''
  ).trim();
  if (!apiKey) {
    return Response.json(
      { error: { message: 'Server GEMINI_API_KEY is not configured in Netlify environment variables.' } },
      { status: 503 }
    );
  }

  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: { message: 'Invalid JSON request body.' } }, { status: 400 });
  }

  const model =
    typeof payload?.model === 'string' && payload.model.trim() ? payload.model.trim() : DEFAULT_MODEL;
  if (!/^[a-zA-Z0-9._-]+$/.test(model)) {
    return Response.json({ error: { message: 'Invalid model name.' } }, { status: 400 });
  }

  if (!Array.isArray(payload?.contents) || payload.contents.length === 0) {
    return Response.json(
      { error: { message: 'Conversation contents must be a non-empty array.' } },
      { status: 400 }
    );
  }

  const upstreamBody = {
    systemInstruction: payload.systemInstruction,
    contents: payload.contents,
    generationConfig: payload.generationConfig || { temperature: 0.7, maxOutputTokens: 4096 },
  };

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 50000);
  try {
    const upstream = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(upstreamBody),
      signal: ctl.signal,
    });
    const raw = await upstream.text();
    let json: any = null;
    try {
      json = raw ? JSON.parse(raw) : null;
    } catch {}
    return Response.json(json ?? { error: { message: raw || 'Empty response from upstream Gemini.' } }, {
      status: upstream.status,
    });
  } catch (err: any) {
    const isTimeout = err && err.name === 'AbortError';
    return Response.json(
      { error: { message: isTimeout ? 'Upstream AI request timed out.' : err?.message || 'Proxy error.' } },
      { status: isTimeout ? 504 : 502 }
    );
  } finally {
    clearTimeout(timer);
  }
};

export const config: Config = {
  path: '/api/chat',
  method: ['POST'],
};
