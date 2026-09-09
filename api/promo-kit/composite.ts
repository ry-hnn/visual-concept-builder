import type { VercelRequest, VercelResponse } from '@vercel/node';
import sharp from 'sharp';

// ─── Templates ────────────────────────────────────────────────────────────────
export const PROMO_TEMPLATES = {
  'instagram-post': { label: 'Instagram Post', width: 1080, height: 1080, textOverlay: true },
  'instagram-reel-cover': { label: 'Instagram Reel Cover', width: 1080, height: 1920, textOverlay: true },
  'amazon-ad-banner': { label: 'Amazon Ad Banner', width: 970, height: 250, textOverlay: true },
  'facebook-ad-banner': { label: 'Facebook Ad Banner', width: 1200, height: 628, textOverlay: true },
  // Same dimensions as the book-cover master — passed straight through,
  // no crop, no text.
  'kindle-thumbnail': { label: 'Kindle Thumbnail', width: 1600, height: 2560, textOverlay: false },
  'bookbub-ad': { label: 'BookBub Ad', width: 300, height: 250, textOverlay: true },
} as const;

type PromoTemplateKey = keyof typeof PROMO_TEMPLATES;

// ─── Rate limiter / abuse protection (in-memory, per-instance) ────────────────
// No fal.ai cost here, so no daily cap — just a short-window cap since sharp
// processing is CPU-bound and this shouldn't be hammered.
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 5 * 60 * 1000;

const MAX_MASTER_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB decoded
const MAX_TITLE_LENGTH = 200;
const MAX_AUTHOR_LENGTH = 150;
const MAX_TAGLINE_LENGTH = 200;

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

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

// Bottom-aligned semi-transparent bar with centered text — title (bold),
// author, and an optional italic tagline. Font sizes and the bar height
// scale with the template's own height so a 250px-tall banner and a
// 1920px-tall reel cover both get proportionate, legible text. Uses the
// generic "serif" family rather than a named font (e.g. Georgia) since the
// production (Vercel) runtime isn't guaranteed to have specific fonts
// installed for SVG text rendering — see PR notes.
function buildTextOverlaySvg(width: number, height: number, title: string, author: string, tagline?: string): string {
  const lines: { text: string; size: number; weight: string; style: string }[] = [
    { text: escapeXml(title), size: clamp(height * 0.075, 18, 90), weight: 'bold', style: 'normal' },
    { text: escapeXml(author), size: clamp(height * 0.045, 14, 52), weight: 'normal', style: 'normal' },
  ];
  if (tagline) {
    lines.push({ text: escapeXml(tagline), size: clamp(height * 0.035, 12, 38), weight: 'normal', style: 'italic' });
  }

  const padding = clamp(height * 0.035, 10, 40);
  const lineGap = padding * 0.6;
  const lineBoxHeight = (size: number) => size * 1.25;
  const contentHeight = lines.reduce((sum, l) => sum + lineBoxHeight(l.size), 0) + lineGap * (lines.length - 1);
  const barHeight = Math.min(height * 0.5, contentHeight + padding * 2);
  const barY = height - barHeight;

  // Each line occupies a box of size*1.25 (approximating ascent + descent);
  // the baseline sits at ~0.8 of that box down from its top, leaving room
  // for descenders below the last line before the bar's bottom padding.
  let boxTop = barY + padding;
  const textElements = lines
    .map((line) => {
      const baseline = boxTop + line.size * 0.8;
      const el = `<text x="${width / 2}" y="${baseline}" font-family="serif" font-size="${line.size}" font-weight="${line.weight}" font-style="${line.style}" fill="#ffffff" text-anchor="middle">${line.text}</text>`;
      boxTop += lineBoxHeight(line.size) + lineGap;
      return el;
    })
    .join('\n');

  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="${barY}" width="${width}" height="${barHeight}" fill="#000000" fill-opacity="0.55" />
    ${textElements}
  </svg>`;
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

  const { masterImage, mediaType, templateKey, title, author, tagline } = req.body || {};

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

  if (template.textOverlay) {
    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Title is required' });
    }
    if (!author || typeof author !== 'string' || !author.trim()) {
      return res.status(400).json({ error: 'Author is required' });
    }
    if (title.length > MAX_TITLE_LENGTH) {
      return res.status(400).json({ error: `Title must be ${MAX_TITLE_LENGTH} characters or fewer` });
    }
    if (author.length > MAX_AUTHOR_LENGTH) {
      return res.status(400).json({ error: `Author must be ${MAX_AUTHOR_LENGTH} characters or fewer` });
    }
    if (tagline !== undefined && (typeof tagline !== 'string' || tagline.length > MAX_TAGLINE_LENGTH)) {
      return res.status(400).json({ error: `Tagline must be ${MAX_TAGLINE_LENGTH} characters or fewer` });
    }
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
      .toBuffer();

    const svg = buildTextOverlaySvg(template.width, template.height, title.trim(), author.trim(), tagline?.trim() || undefined);

    const composited = await sharp(cropped)
      .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
      .jpeg({ quality: 92 })
      .toBuffer();

    return res
      .status(200)
      .setHeader('Content-Type', 'image/jpeg')
      .setHeader('Cache-Control', 'private, max-age=3600')
      .send(composited);
  } catch (error) {
    console.error('[promo-kit/composite] Error:', error instanceof Error ? error.message : error);
    return res.status(500).json({ error: 'Failed to generate promo image. Please try again.' });
  }
}
