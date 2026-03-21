import { defineConfig, loadEnv } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// API Server Plugin using Vite's plugin system
const apiServerPlugin = (): Plugin => {
  return {
    name: 'huggingface-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
      const url = req.url || '';

      // Only handle our API endpoint
      if (req.method === 'POST' && url.startsWith('/api/generate-image')) {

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
            const { prompt } = JSON.parse(body || '{}');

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
              body: JSON.stringify({ inputs: prompt })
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
