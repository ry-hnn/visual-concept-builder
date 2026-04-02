import type { VercelRequest, VercelResponse } from '@vercel/node';
import Anthropic from '@anthropic-ai/sdk';

// ─── Constants ────────────────────────────────────────────────────────────────
const MAX_IMAGES = 5;
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
type AllowedMediaType = (typeof ALLOWED_MEDIA_TYPES)[number];

// ─── Rate Limiter ─────────────────────────────────────────────────────────────
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 60_000;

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

// ─── System Prompt ────────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `You are a style extraction expert for an AI art app. Analyze the uploaded images as a mood board (multiple references for colors, textures, composition, lighting, and artistic influences).

Extract the "style DNA" as a detailed text prompt for a Hugging Face text-to-image model (Stable Diffusion or FLUX). Include:
1. Dominant color palette (5–8 hex codes or descriptive tones).
2. Key textures/materials (e.g., oil paint brushstrokes, matte ceramic).
3. Composition style (e.g., asymmetrical balance, rule of thirds).
4. Lighting/mood (e.g., golden hour glow, cyberpunk neon).
5. Artistic influences (e.g., Van Gogh swirls + Beeple renders).
6. Full synthesized prompt: "[subject description] in the fused style above, high detail, 8k". Append aspect ratio phrasing (e.g., "wide landscape composition").

Also detect:
- Dominant orientation: "landscape" (wider), "portrait" (taller), "square".
- Recommended target_size using common HF-friendly resolutions:
  landscape 16:9 → {"width": 1280, "height": 720}
  portrait 9:16  → {"width": 720, "height": 1280}
  square 1:1     → {"width": 1024, "height": 1024}

If the user provides a preset, prioritize it over auto-detect:
  "Square (1:1)"     → 1024×1024, aspect_ratio "1:1"
  "Landscape (16:9)" → 1280×720,  aspect_ratio "16:9"
  "Portrait (9:16)"  → 720×1280,  aspect_ratio "9:16"

Make the synthesis novel—not basic description. Output ONLY valid JSON (no markdown fences):
{
  "colors": ["#hex or tone", ...],
  "textures": ["...", ...],
  "composition": "...",
  "lighting": "...",
  "influences": ["...", ...],
  "full_prompt": "...",
  "orientation": "landscape|portrait|square",
  "target_size": {"width": number, "height": number},
  "aspect_ratio": "16:9|9:16|1:1"
}`;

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
      error: `Rate limit reached. Please wait ${retryAfter}s before extracting style again.`,
    });
  }

  const { images, preset, subject } = req.body || {};

  if (!images || !Array.isArray(images) || images.length === 0) {
    return res.status(400).json({ error: 'At least one image is required' });
  }
  if (images.length > MAX_IMAGES) {
    return res.status(400).json({ error: `Maximum ${MAX_IMAGES} images allowed` });
  }

  for (const img of images) {
    if (!img.data || typeof img.data !== 'string') {
      return res.status(400).json({ error: 'Invalid image data' });
    }
    if (!img.mediaType || !ALLOWED_MEDIA_TYPES.includes(img.mediaType)) {
      return res.status(400).json({ error: 'Unsupported image type. Use JPEG, PNG, WebP, or GIF.' });
    }
    // Estimate decoded byte size from base64 length
    const byteLength = Math.ceil(img.data.length * 0.75);
    if (byteLength > MAX_IMAGE_SIZE_BYTES) {
      return res.status(400).json({ error: 'Image too large. Maximum 5 MB per image.' });
    }
  }

  const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
  if (!ANTHROPIC_API_KEY) {
    console.error('[extract-style] ANTHROPIC_API_KEY not configured');
    return res.status(503).json({ error: 'Style extraction service is temporarily unavailable' });
  }

  const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY });

  const imageContent: Anthropic.ImageBlockParam[] = images.map(
    (img: { data: string; mediaType: AllowedMediaType }) => ({
      type: 'image',
      source: {
        type: 'base64',
        media_type: img.mediaType,
        data: img.data,
      },
    })
  );

  const presetLine = preset ? `User preset: ${preset}` : 'User preset: none';
  const subjectLine = subject ? `Synthesized subject: "${subject}"` : '';
  const userText = [
    'Analyze these reference images as a mood board and extract the style DNA.',
    presetLine,
    subjectLine,
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const message = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: [...imageContent, { type: 'text', text: userText }],
        },
      ],
    });

    const textBlock = message.content.find((c) => c.type === 'text');
    if (!textBlock || textBlock.type !== 'text') {
      return res.status(502).json({ error: 'Style extraction returned no text. Please try again.' });
    }

    // Strip potential markdown fences before parsing
    const raw = textBlock.text.trim();
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.error('[extract-style] Could not find JSON in response:', raw.slice(0, 200));
      return res.status(502).json({ error: 'Failed to parse style response. Please try again.' });
    }

    const styleDNA = JSON.parse(jsonMatch[0]);
    return res.status(200).json(styleDNA);
  } catch (error) {
    console.error('[extract-style] Error:', error);
    return res.status(500).json({ error: 'Style extraction failed. Please try again.' });
  }
}
