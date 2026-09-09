import type { VercelRequest, VercelResponse } from '@vercel/node';
import sharp from 'sharp';

// ─── Templates ────────────────────────────────────────────────────────────────
// All templates are a straight crop/resize of the book-cover master into the
// target dimensions — no text overlay. Kindle Thumbnail shares the master's
// own dimensions, so it's passed through untouched.
export const PROMO_TEMPLATES = {
  'instagram-post': { label: 'Instagram Post', width: 1080, height: 1080 },
  'instagram-reel-cover': { label: 'Instagram Reel Cover', width: 1080, height: 1920 },
  'amazon-ad-banner': { label: 'Amazon Ad Banner', width: 970, height: 250 },
  'facebook-ad-banner': { label: 'Facebook Ad Banner', width: 1200, height: 628 },
  'kindle-thumbnail': { label: 'Kindle Thumbnail', width: 1600, height: 2560 },
  'bookbub-ad': { label: 'BookBub Ad', width: 300, height: 250 },
} as const;

type PromoTemplateKey = keyof typeof PROMO_TEMPLATES;

// ─── Rate limiter / abuse protection (in-memory, per-instance) ────────────────
// No fal.ai cost here, so no daily cap — just a short-window cap since sharp
// processing is CPU-bound and this shouldn't be hammered.
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 5 * 60 * 1000;

const MAX_MASTER_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB decoded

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

  const ip = getClientIp(req);
  const { allowed, retryAfter } = checkRateLimit(ip);
  if (!allowed) {
    res.setHeader('Retry-After', String(retryAfter));
    return res.status(429).json({
      error: `Too many requests. Please wait ${retryAfter}s and try again.`,
    });
  }

  const { masterImage, mediaType, templateKey } = req.body || {};

  if (typeof templateKey !== 'string' || !(templateKey in PROMO_TEMPLATES)) {
    return res.status(400).json({ error: 'Invalid or missing template' });
  }
  const template = PROMO_TEMPLATES[templateKey as PromoTemplateKey];

  if (!masterImage || typeof masterImage !== 'string') {
    return res.status(400).json({ error: 'Master image is required' });
  }
  const resolvedMediaType = mediaType === 'image/png' ? 'image/png' : 'image/jpeg';
  const estimatedBytes = Math.ceil(masterImage.length * 0.75);
  if (estimatedBytes > MAX_MASTER_IMAGE_BYTES) {
    return res.status(400).json({ error: 'Master image too large. Maximum 8 MB.' });
  }

  let masterBuffer: Buffer;
  try {
    masterBuffer = Buffer.from(masterImage, 'base64');
  } catch {
    return res.status(400).json({ error: 'Invalid master image data' });
  }

  try {
    if (templateKey === 'kindle-thumbnail') {
      return res
        .status(200)
        .setHeader('Content-Type', resolvedMediaType)
        .setHeader('Cache-Control', 'private, max-age=3600')
        .send(masterBuffer);
    }

    const cropped = await sharp(masterBuffer)
      .resize(template.width, template.height, { fit: 'cover', position: 'attention' })
      .jpeg({ quality: 92 })
      .toBuffer();

    return res
      .status(200)
      .setHeader('Content-Type', 'image/jpeg')
      .setHeader('Cache-Control', 'private, max-age=3600')
      .send(cropped);
  } catch (error) {
    console.error('[promo-kit/composite] Error:', error instanceof Error ? error.message : error);
    return res.status(500).json({ error: 'Failed to generate promo image. Please try again.' });
  }
}
