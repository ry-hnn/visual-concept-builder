import type { VercelRequest, VercelResponse } from '@vercel/node';

// ─── Rate Limiter (in-memory, per-instance) ───────────────────────────────────
// Good enough for Vercel's warm-instance reuse. Upgrade to Upstash Redis
// (@upstash/ratelimit) for distributed limits across cold starts.
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 8;           // requests per window
const RATE_WINDOW_MS = 60_000;  // 1 minute
const MAX_PROMPT_LENGTH = 1000;
const FETCH_TIMEOUT_MS = 45_000;

function getClientIp(req: VercelRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') return forwarded.split(',')[0].trim();
  return 'unknown';
}

function checkRateLimit(ip: string): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  const record = rateLimitMap.get(ip);

  if (!record || now > record.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { allowed: true, retryAfter: 0 };
  }
  if (record.count >= RATE_LIMIT) {
    return { allowed: false, retryAfter: Math.ceil((record.resetAt - now) / 1000) };
  }
  record.count++;
  return { allowed: true, retryAfter: 0 };
}

function setSecurityHeaders(res: VercelResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Cache-Control', 'no-store');
}

// ─── Handler ──────────────────────────────────────────────────────────────────
export default async function handler(req: VercelRequest, res: VercelResponse) {
  setSecurityHeaders(res);

  // CORS – set ALLOWED_ORIGIN in Vercel dashboard to your production URL.
  // Falls back to '*' so it works without that var (still safe; token is server-only).
  const allowedOrigin = process.env.ALLOWED_ORIGIN || '*';
  const origin = req.headers.origin || '';
  const corsOrigin = allowedOrigin === '*' ? '*' : origin === allowedOrigin ? origin : '';
  if (corsOrigin) res.setHeader('Access-Control-Allow-Origin', corsOrigin);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  // Rate limit
  const ip = getClientIp(req);
  const { allowed, retryAfter } = checkRateLimit(ip);
  if (!allowed) {
    res.setHeader('Retry-After', String(retryAfter));
    return res.status(429).json({
      error: `Rate limit reached. Please wait ${retryAfter}s before generating another image.`,
    });
  }

  // Input validation
  const { prompt, width, height } = req.body || {};
  if (!prompt || typeof prompt !== 'string') {
    return res.status(400).json({ error: 'Prompt is required' });
  }
  const trimmedPrompt = prompt.trim();
  if (trimmedPrompt.length === 0) {
    return res.status(400).json({ error: 'Prompt cannot be empty' });
  }
  if (trimmedPrompt.length > MAX_PROMPT_LENGTH) {
    return res.status(400).json({
      error: `Prompt must be ${MAX_PROMPT_LENGTH} characters or fewer`,
    });
  }

  // Optional size validation (HF-friendly dimensions: 512–1536, multiples of 8)
  let targetWidth: number | undefined;
  let targetHeight: number | undefined;
  if (width !== undefined || height !== undefined) {
    const w = Number(width);
    const h = Number(height);
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 256 || h < 256 || w > 1536 || h > 1536 || w % 8 !== 0 || h % 8 !== 0) {
      return res.status(400).json({ error: 'Invalid size. Width and height must be integers between 256–1536 and multiples of 8.' });
    }
    targetWidth = w;
    targetHeight = h;
  }

  // Credentials – prefer non-VITE_ vars (server-only). Falls back to VITE_ vars
  // for backwards-compat, but set HF_API_TOKEN + HF_API_URL in Vercel dashboard
  // and delete the VITE_-prefixed versions there to prevent client-bundle exposure.
  const HF_API_URL = process.env.HF_API_URL || process.env.VITE_HF_API_URL;
  const HF_TOKEN = process.env.HF_API_TOKEN || process.env.VITE_HF_API_TOKEN;

  if (!HF_API_URL || !HF_TOKEN) {
    console.error('[generate-image] HuggingFace env vars not configured');
    return res.status(503).json({ error: 'Image generation service is temporarily unavailable' });
  }
  console.log('[generate-image] Using URL:', HF_API_URL);

  // Fetch with timeout
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const hfResponse = await fetch(HF_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${HF_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: trimmedPrompt,
        ...(targetWidth && targetHeight ? { parameters: { width: targetWidth, height: targetHeight } } : {}),
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!hfResponse.ok) {
      const hfErrorText = await hfResponse.text().catch(() => '');
      console.error(`[generate-image] HF API error ${hfResponse.status}:`, hfErrorText);
      if (hfResponse.status === 503) {
        return res.status(503).json({
          error: 'Model is warming up. Please try again in about 20 seconds.',
        });
      }
      if (hfResponse.status === 401 || hfResponse.status === 403) {
        return res.status(503).json({ error: 'Image generation service is temporarily unavailable' });
      }
      return res.status(502).json({ error: 'Image generation failed. Please try again.' });
    }

    const blob = await hfResponse.blob();
    const arrayBuffer = await blob.arrayBuffer();
    const contentType = hfResponse.headers.get('content-type') || 'image/png';

    return res
      .status(200)
      .setHeader('Content-Type', contentType)
      .setHeader('Cache-Control', 'private, max-age=3600')
      .send(Buffer.from(arrayBuffer));
  } catch (error) {
    clearTimeout(timeout);
    if (error instanceof Error && error.name === 'AbortError') {
      return res.status(504).json({ error: 'Image generation timed out. Please try again.' });
    }
    console.error('[generate-image] Unhandled error:', error instanceof Error ? error.message : error);
    console.error('[generate-image] HF_API_URL configured:', !!process.env.HF_API_URL || !!process.env.VITE_HF_API_URL);
    console.error('[generate-image] HF_API_TOKEN configured:', !!process.env.HF_API_TOKEN || !!process.env.VITE_HF_API_TOKEN);
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
  }
}
