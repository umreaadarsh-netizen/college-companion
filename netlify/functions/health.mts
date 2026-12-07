import type { Config } from '@netlify/functions';

export default async () => {
  const configured = Boolean(
    (Netlify.env.get('CP9_GEMINI_API_KEY') || Netlify.env.get('GEMINI_API_KEY') || '').trim()
  );
  return Response.json({ ok: true, configured });
};

export const config: Config = {
  path: '/health',
  method: ['GET'],
};
