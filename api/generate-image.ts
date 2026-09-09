import type { VercelRequest, VercelResponse } from '@vercel/node';
import { fal, ApiError } from '@fal-ai/client';
import sharp from 'sharp';

fal.config({ credentials: process.env.FAL_KEY });

// Production model.
const FLUX_PRO_MODEL = 'fal-ai/flux-pro/v1.1';

// Cheaper/faster fallback for a future free-tier or preview mode. Not wired
// to the UI yet — kept here so it's ready to switch on later. Unlike
// flux-pro/v1.1, flux/schnell's schema accepts num_inference_steps and
// guidance_scale.
export const FLUX_SCHNELL_CONFIG = {
  model: 'fal-ai/flux/schnell',
  defaultInput: {
    num_inference_steps: 28,
    guidance_scale: 3.5,
  },
} as const;

// flux-pro/v1.1 silently clamps custom image_size requests to its own grid
// instead of erroring — confirmed empirically against the live API: max side
// ~1440px, both dimensions snapped to multiples of 32 (e.g. a request for
// 1600x2560 came back as 1440x1440; 1000x1600 came back as 992x1440). So for
// any target outside that safe zone (Book Cover, most Platform Presets), we
// request the largest aspect-matched size fal.ai will honor exactly, then
// use sharp to resize up to the real target. Default mode's sizes (1024x1024
// and the existing style-extraction presets) already fall inside this safe
// zone, so it's untouched.
const FAL_SAFE_MAX_SIDE = 1440;
const FAL_SAFE_GRID = 32;

function computeSafeNativeSize(targetWidth: number, targetHeight: number): { width: number; height: number } {
  const scale = Math.min(1, FAL_SAFE_MAX_SIDE / targetWidth, FAL_SAFE_MAX_SIDE / targetHeight);
  const snap = (n: number) => Math.max(FAL_SAFE_GRID, Math.floor((n * scale) / FAL_SAFE_GRID) * FAL_SAFE_GRID);
  return { width: snap(targetWidth), height: snap(targetHeight) };
}

// KDP ideal ebook cover size (5:8). fal.ai cannot produce this natively (see
// above), so this is always reached via the safe-size + sharp-upscale path.
const BOOK_COVER_SIZE = { width: 1600, height: 2560 };

export const PLATFORM_PRESETS = {
  'instagram-post-square': { label: 'Instagram Post (Square)', width: 1080, height: 1080 },
  'instagram-post-portrait': { label: 'Instagram Post (Portrait)', width: 1080, height: 1350 },
  'instagram-story-reel': { label: 'Instagram Story/Reel', width: 1080, height: 1920 },
  'facebook-post': { label: 'Facebook Post', width: 1200, height: 630 },
  'linkedin-post': { label: 'LinkedIn Post', width: 1200, height: 627 },
  tiktok: { label: 'TikTok', width: 1080, height: 1920 },
  'youtube-thumbnail': { label: 'YouTube Thumbnail', width: 1280, height: 720 },
  'amazon-ad-banner': { label: 'Amazon Ad Banner', width: 970, height: 250 },
  'twitter-post': { label: 'X/Twitter Post', width: 1600, height: 900 },
} as const;

type PlatformPresetKey = keyof typeof PLATFORM_PRESETS;
type GenerationMode = 'default' | 'book-cover' | 'platform-preset';

// ─── Rate Limiter (in-memory, per-instance) ───────────────────────────────────
// Daily cap per IP to bound fal.ai spend. Resets on a rolling 24h window per IP,
// not a shared clock boundary — an IP that generates at 11pm gets a new window
// starting from that request, not at midnight. Covers every mode below since
// they all share this one fal.ai-calling endpoint.
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 8;
const RATE_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_PROMPT_LENGTH = 1000;
const FETCH_TIMEOUT_MS = 60_000;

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
    const retryHours = Math.max(1, Math.ceil(retryAfter / 3600));
    return res.status(429).json({
      error: `Daily image generation limit reached. Please try again in about ${retryHours}h.`,
    });
  }

  // Input validation
  const { prompt, width, height, mode: rawMode, presetKey } = req.body || {};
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

  const mode: GenerationMode = rawMode === 'book-cover' || rawMode === 'platform-preset' ? rawMode : 'default';

  // Resolve the target output size per mode.
  let targetWidth: number;
  let targetHeight: number;

  if (mode === 'book-cover') {
    targetWidth = BOOK_COVER_SIZE.width;
    targetHeight = BOOK_COVER_SIZE.height;
  } else if (mode === 'platform-preset') {
    if (typeof presetKey !== 'string' || !(presetKey in PLATFORM_PRESETS)) {
      return res.status(400).json({ error: 'Invalid or missing platform preset' });
    }
    const preset = PLATFORM_PRESETS[presetKey as PlatformPresetKey];
    targetWidth = preset.width;
    targetHeight = preset.height;
  } else {
    // Default mode — existing behavior, unchanged.
    targetWidth = 1024;
    targetHeight = 1024;
    if (width !== undefined || height !== undefined) {
      const w = Number(width);
      const h = Number(height);
      if (!Number.isInteger(w) || !Number.isInteger(h) || w < 256 || h < 256 || w > 1536 || h > 1536 || w % 8 !== 0 || h % 8 !== 0) {
        return res.status(400).json({ error: 'Invalid size. Width and height must be integers between 256–1536 and multiples of 8.' });
      }
      targetWidth = w;
      targetHeight = h;
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const needsUpscale = mode !== 'default';
    const requestSize = needsUpscale ? computeSafeNativeSize(targetWidth, targetHeight) : { width: targetWidth, height: targetHeight };

    const result = await fal.subscribe(FLUX_PRO_MODEL, {
      input: {
        prompt: trimmedPrompt,
        image_size: requestSize,
        num_images: 1,
        output_format: 'jpeg',
      },
      abortSignal: controller.signal,
    });

    const imageUrl = result?.data?.images?.[0]?.url;
    if (!imageUrl) {
      console.error('[generate-image] fal.ai returned no image:', JSON.stringify(result?.data).slice(0, 500));
      return res.status(502).json({ error: 'Image generation failed. Please try again.' });
    }

    // Fetch the generated image bytes so the response contract (raw image
    // blob) stays identical to what the frontend already expects.
    const imageResponse = await fetch(imageUrl, { signal: controller.signal });
    clearTimeout(timeout);

    if (!imageResponse.ok) {
      console.error(
        `[generate-image] Failed to fetch fal.ai output ${imageResponse.status} ${imageResponse.statusText} — url=${imageUrl}`
      );
      return res.status(502).json({ error: 'Image generation failed. Please try again.' });
    }

    let outputBuffer = Buffer.from(await imageResponse.arrayBuffer());
    let contentType = imageResponse.headers.get('content-type') || 'image/jpeg';

    if (needsUpscale) {
      outputBuffer = await sharp(outputBuffer)
        .resize(targetWidth, targetHeight, { fit: 'fill' })
        .jpeg({ quality: 92 })
        .toBuffer();
      contentType = 'image/jpeg';
    }

    return res
      .status(200)
      .setHeader('Content-Type', contentType)
      .setHeader('Cache-Control', 'private, max-age=3600')
      .send(outputBuffer);
  } catch (error) {
    clearTimeout(timeout);

    if (error instanceof Error && error.name === 'AbortError') {
      return res.status(504).json({ error: 'Image generation timed out. Please try again.' });
    }

    if (error instanceof ApiError) {
      console.error(`[generate-image] fal.ai error ${error.status}:`, JSON.stringify(error.body).slice(0, 500));
      if (error.status === 429) {
        return res.status(502).json({ error: 'Image generation is busy right now. Please try again in a moment.' });
      }
      if (error.status === 422 || error.status === 400) {
        return res.status(400).json({ error: 'Your prompt could not be processed. Try rephrasing it.' });
      }
      return res.status(502).json({ error: 'Image generation failed. Please try again.' });
    }

    console.error('[generate-image] Unhandled error:', error instanceof Error ? error.message : error);
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
  }
}
