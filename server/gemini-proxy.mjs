import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const MAX_BODY_BYTES = 12 * 1024 * 1024;
const TIMEOUT_MS = 60_000;

/** Load key=value pairs from project .env without external dependencies. */
function loadLocalEnv() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const envPath = path.join(root, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (k && !(k in process.env)) process.env[k] = v;
  }
}

loadLocalEnv();

const PORT = Number(process.env.PORT || 8787);

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request payload too large.'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error('Invalid JSON body.'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

async function forwardToGemini(endpoint, apiKey, body) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${GEMINI_BASE}${endpoint}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctl.signal,
    });
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = { error: { message: text || 'Unexpected upstream response.' } };
    }
    return { status: response.status, json };
  } finally {
    clearTimeout(timer);
  }
}

export function createProxyServer() {
  return http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }

    const urlPath = (req.url || '/').split('?')[0];
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();

    if (req.method === 'GET' && urlPath === '/health') {
      sendJson(res, 200, { ok: true, configured: Boolean(apiKey) });
      return;
    }

    if (!apiKey) {
      sendJson(res, 503, {
        error: { message: 'Server GEMINI_API_KEY is not configured. Add it to .env on the server.' },
      });
      return;
    }

    try {
      if (req.method === 'GET' && urlPath === '/api/models') {
        const upstream = await forwardToGemini('/models?pageSize=200', apiKey);
        sendJson(res, upstream.status, upstream.json);
        return;
      }

      if (req.method === 'POST' && urlPath === '/api/chat') {
        const payload = await readJsonBody(req);
        const model = typeof payload.model === 'string' ? payload.model.trim() : '';
        if (!/^[a-zA-Z0-9._-]+$/.test(model)) {
          sendJson(res, 400, { error: { message: 'Invalid or missing model name.' } });
          return;
        }
        if (!Array.isArray(payload.contents) || payload.contents.length === 0) {
          sendJson(res, 400, { error: { message: 'Conversation contents must be a non-empty array.' } });
          return;
        }
        const upstreamBody = {
          systemInstruction: payload.systemInstruction,
          contents: payload.contents,
          generationConfig: payload.generationConfig || { temperature: 0.7, maxOutputTokens: 4096 },
        };
        const upstream = await forwardToGemini(`/models/${encodeURIComponent(model)}:generateContent`, apiKey, upstreamBody);
        sendJson(res, upstream.status, upstream.json);
        return;
      }

      sendJson(res, 404, { error: { message: 'Route not found.' } });
    } catch (err) {
      const status = typeof err?.status === 'number' ? err.status : err?.name === 'AbortError' ? 504 : 502;
      const message = err?.name === 'AbortError' ? 'Upstream AI request timed out.' : err?.message || 'Proxy error.';
      sendJson(res, status, { error: { message } });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createProxyServer();
  server.listen(PORT, () => {
    console.log(`CP9 Gemini proxy listening on http://localhost:${PORT}`);
  });
}
