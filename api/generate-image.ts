import type { VercelRequest, VercelResponse } from '@vercel/node';

// ─── Rate Limiter (in-memory, per-instance) ───────────────────────────────────
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 8;
const RATE_WINDOW_MS = 60_000;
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

  // Optional size validation
  let targetWidth = 1024;
  let targetHeight = 1024;
  if (width !== undefined || height !== undefined) {
    const w = Number(width);
    const h = Number(height);
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 256 || h < 256 || w > 1536 || h > 1536 || w % 8 !== 0 || h % 8 !== 0) {
      return res.status(400).json({ error: 'Invalid size. Width and height must be integers between 256–1536 and multiples of 8.' });
    }
    targetWidth = w;
    targetHeight = h;
  }

  // Build Pollinations.AI URL — seed must fit in a 32-bit int (max 2147483647)
  const seed = Math.floor(Math.random() * 2_147_483_647);
  const pollinationsUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(trimmedPrompt)}?width=${targetWidth}&height=${targetHeight}&model=flux&nologo=true&seed=${seed}&referrer=visual-concept-app.vercel.app`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  const pollinationsHeaders: Record<string, string> = {};
  if (process.env.POLLINATIONS_API_KEY) {
    pollinationsHeaders['Authorization'] = `Bearer ${process.env.POLLINATIONS_API_KEY}`;
  }

  try {
    const imageResponse = await fetch(pollinationsUrl, { signal: controller.signal, headers: pollinationsHeaders });
    clearTimeout(timeout);

    if (!imageResponse.ok) {
      const bodyText = await imageResponse.text().catch(() => '<unreadable body>');
      console.error(
        `[generate-image] Pollinations error ${imageResponse.status} ${imageResponse.statusText} — url=${pollinationsUrl} body=${bodyText.slice(0, 500)}`
      );
      return res.status(502).json({ error: 'Image generation failed. Please try again.' });
    }

    const arrayBuffer = await imageResponse.arrayBuffer();
    const contentType = imageResponse.headers.get('content-type') || 'image/jpeg';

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
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
  }
}
