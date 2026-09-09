import { defineConfig, loadEnv } from 'vite';
import type { Plugin, Connect } from 'vite';
import type { ServerResponse } from 'node:http';
import react from '@vitejs/plugin-react';
import Anthropic from '@anthropic-ai/sdk';

async function readJsonBody(req: Connect.IncomingMessage): Promise<unknown> {
  const buffers: Buffer[] = [];
  for await (const chunk of req) buffers.push(chunk as Buffer);
  const raw = Buffer.concat(buffers).toString();
  return raw ? JSON.parse(raw) : {};
}

// Minimal Vercel-request/response-shaped adapter so the real api/*.ts
// serverless handlers (generate-image, promo-kit/composite) can run
// unmodified under the Vite dev server, instead of re-implementing their
// mode branching / sharp pipeline a second time here — that logic is
// complex enough now that hand-duplicating it would drift out of sync.
function adaptResponse(res: ServerResponse) {
  let statusCode = 200;
  const adapted = {
    setHeader(key: string, value: string) {
      res.setHeader(key, value);
      return adapted;
    },
    status(code: number) {
      statusCode = code;
      return adapted;
    },
    json(body: unknown) {
      res.writeHead(statusCode, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    },
    send(body: Buffer | string) {
      res.writeHead(statusCode);
      res.end(body);
    },
    end() {
      res.writeHead(statusCode);
      res.end();
    },
  };
  return adapted;
}

// API Server Plugin using Vite's plugin system
const apiServerPlugin = (): Plugin => {
  return {
    name: 'image-api',
    configureServer(server) {
      // Loaded once at server startup rather than per-request, since
      // generate-image.ts configures the fal.ai client at module load time
      // (the first dynamic import below), so FAL_KEY must already be on
      // process.env before that happens.
      const startupEnv = loadEnv(server.config.mode, process.cwd(), '');
      if (startupEnv.FAL_KEY) process.env.FAL_KEY = startupEnv.FAL_KEY;
      if (startupEnv.ANTHROPIC_API_KEY) process.env.ANTHROPIC_API_KEY = startupEnv.ANTHROPIC_API_KEY;
      if (startupEnv.ALLOWED_ORIGIN) process.env.ALLOWED_ORIGIN = startupEnv.ALLOWED_ORIGIN;

      server.middlewares.use((req, res, next) => {
      const url = req.url || '';

      // Only handle our API endpoint
      if (req.method === 'POST' && url.startsWith('/api/extract-style')) {
        const env = loadEnv(server.config.mode, process.cwd(), '');

        (async () => {
          try {
            const ANTHROPIC_API_KEY = env.ANTHROPIC_API_KEY;
            if (!ANTHROPIC_API_KEY) {
              res.writeHead(503, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'ANTHROPIC_API_KEY not configured' }));
              return;
            }

            const buffers: Buffer[] = [];
            for await (const chunk of req) buffers.push(chunk);
            const { images, preset, subject } = JSON.parse(Buffer.concat(buffers).toString() || '{}');

            if (!images || !Array.isArray(images) || images.length === 0) {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'At least one image is required' }));
              return;
            }

            const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY });

            const SYSTEM_PROMPT = `You are a style extraction expert for an AI art app. Analyze the uploaded images as a mood board (multiple references for colors, textures, composition, lighting, and artistic influences).

Extract the "style DNA" as a detailed text prompt for a fal.ai FLUX text-to-image model. Include:
1. Dominant color palette (5–8 hex codes or descriptive tones).
2. Key textures/materials (e.g., oil paint brushstrokes, matte ceramic).
3. Composition style (e.g., asymmetrical balance, rule of thirds).
4. Lighting/mood (e.g., golden hour glow, cyberpunk neon).
5. Artistic influences (e.g., Van Gogh swirls + Beeple renders).
6. Full synthesized prompt: "[subject description] in the fused style above, high detail, 8k". Append aspect ratio phrasing (e.g., "wide landscape composition").

Also detect:
- Dominant orientation: "landscape" (wider), "portrait" (taller), "square".
- Recommended target_size using common FLUX-friendly resolutions:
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

            type AllowedMediaType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
            const imageContent: Anthropic.ImageBlockParam[] = images.map(
              (img: { data: string; mediaType: AllowedMediaType }) => ({
                type: 'image' as const,
                source: { type: 'base64' as const, media_type: img.mediaType, data: img.data },
              })
            );

            const presetLine = preset ? `User preset: ${preset}` : 'User preset: none';
            const subjectLine = subject ? `Synthesized subject: "${subject}"` : '';
            const userText = ['Analyze these reference images as a mood board and extract the style DNA.', presetLine, subjectLine]
              .filter(Boolean).join('\n');

            const message = await client.messages.create({
              model: 'claude-sonnet-4-6',
              max_tokens: 1024,
              system: SYSTEM_PROMPT,
              messages: [{ role: 'user', content: [...imageContent, { type: 'text', text: userText }] }],
            });

            const textBlock = message.content.find((c) => c.type === 'text');
            if (!textBlock || textBlock.type !== 'text') {
              res.writeHead(502, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Style extraction returned no text. Please try again.' }));
              return;
            }

            const raw = textBlock.text.trim();
            const jsonMatch = raw.match(/\{[\s\S]*\}/);
            if (!jsonMatch) {
              res.writeHead(502, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Failed to parse style response. Please try again.' }));
              return;
            }

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(jsonMatch[0]);
          } catch (error) {
            console.error('[extract-style] Error:', error);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'Style extraction failed' }));
          }
        })();

      } else if (req.method === 'POST' && url.startsWith('/api/generate-image')) {
        (async () => {
          try {
            const body = await readJsonBody(req);
            const { default: handler } = await import('./api/generate-image.ts');
            await handler(
              { method: req.method, headers: req.headers, body } as never,
              adaptResponse(res) as never
            );
          } catch (error) {
            console.error('[generate-image] dev proxy error:', error);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }));
          }
        })();
      } else if (req.method === 'POST' && url.startsWith('/api/promo-kit/composite')) {
        (async () => {
          try {
            const body = await readJsonBody(req);
            const { default: handler } = await import('./api/promo-kit/composite.ts');
            await handler(
              { method: req.method, headers: req.headers, body } as never,
              adaptResponse(res) as never
            );
          } catch (error) {
            console.error('[promo-kit/composite] dev proxy error:', error);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }));
          }
        })();
      } else {
        next();
      }
    });
    }
  };
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), apiServerPlugin()]
});
