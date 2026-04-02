import { defineConfig, loadEnv } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import Anthropic from '@anthropic-ai/sdk';

// API Server Plugin using Vite's plugin system
const apiServerPlugin = (): Plugin => {
  return {
    name: 'huggingface-api',
    configureServer(server) {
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

        // Load environment variables
        const env = loadEnv(server.config.mode, process.cwd(), '');

        (async () => {
          try {
            const HF_API_URL = env.HF_API_URL || env.VITE_HF_API_URL || 'https://api-inference.huggingface.co/models/stabilityai/stable-diffusion-xl-base-1.0';
            const HF_TOKEN = env.HF_API_TOKEN || env.VITE_HF_API_TOKEN;

            if (!HF_TOKEN) {
              res.writeHead(500, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'HuggingFace API token not configured' }));
              return;
            }

            // Read request body
            const buffers: Buffer[] = [];
            for await (const chunk of req) {
              buffers.push(chunk);
            }
            const body = Buffer.concat(buffers).toString();
            const { prompt, width, height } = JSON.parse(body || '{}');

            if (!prompt) {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Prompt is required' }));
              return;
            }

            const hfResponse = await fetch(HF_API_URL, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${HF_TOKEN}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                inputs: prompt,
                ...(width && height ? { parameters: { width, height } } : {}),
              })
            });

            if (!hfResponse.ok) {
              const responseText = await hfResponse.text();
              let errorData: Record<string, unknown> = {};
              try {
                errorData = JSON.parse(responseText);
              } catch {
                // Response is not JSON
              }
              res.writeHead(hfResponse.status, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: errorData.error || responseText || `API Error: ${hfResponse.status}` }));
              return;
            }

            const contentType = hfResponse.headers.get('content-type') || 'image/png';
            const arrayBuffer = await hfResponse.arrayBuffer();

            res.writeHead(200, { 'Content-Type': contentType });
            res.end(Buffer.from(arrayBuffer));
          } catch (error) {
            console.error('API Error:', error);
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
