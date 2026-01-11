import type { VercelRequest, VercelResponse } from '@vercel/node';

const HF_API_URL = process.env.VITE_HF_API_URL;
const HF_TOKEN = process.env.VITE_HF_API_TOKEN;

export default async function handler(
  request: VercelRequest,
  response: VercelResponse
) {
  try {
    const { prompt } = request.body || {};

    if (!prompt) {
      return response.status(400).json({ error: 'Prompt is required' });
    }

    if (!HF_API_URL || !HF_TOKEN) {
      return response.status(500).json({ error: 'HuggingFace API not configured' });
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
      const errorData = await hfResponse.json().catch(() => ({}));
      return response.status(hfResponse.status).json({ 
        error: errorData.error || `API Error: ${hfResponse.status}` 
      });
    }

    // Forward the image blob
    const blob = await hfResponse.blob();
    const arrayBuffer = await blob.arrayBuffer();
    
    return response.status(200).setHeader('Content-Type', blob.type).send(Buffer.from(arrayBuffer));

  } catch (error) {
    console.error('Error in generate-image function:', error);
    return response.status(500).json({ 
      error: error instanceof Error ? error.message : 'Unknown error' 
    });
  }
}

