// imageAPI.ts
const API_BASE_URL = 'https://api.replicate.com/v1';
const API_KEY = import.meta.env.VITE_REPLICATE_API_TOKEN;

export interface GenerateImageOptions {
  prompt: string;
}

export interface ReplicatePrediction {
  id: string;
  status: 'starting' | 'processing' | 'succeeded' | 'failed' | 'cancelled';
  output: string[] | null;
  error: string | null;
}

export async function generateImage(options: GenerateImageOptions): Promise<string> {
  const apiToken = API_KEY;

  if (!apiToken) {
    throw new Error('VITE_REPLICATE_API_TOKEN is not set');
  }

  // Create prediction
  const response = await fetch(`${API_BASE_URL}/predictions`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      version: 'black-forest-labs/flux-1.1-pro',
      input: {
        prompt: options.prompt,
        aspect_ratio: '1:1',
      }
    })
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(`API request failed: ${response.status} ${response.statusText}. ${errorData.detail || ''}`);
  }

  const prediction: ReplicatePrediction = await response.json();

  // Poll for completion
  const result = await pollForCompletion(prediction.id, apiToken);

  if (result.status === 'failed') {
    throw new Error(`Image generation failed: ${result.error || 'Unknown error'}`);
  }

  if (!result.output || result.output.length === 0) {
    throw new Error('No image URL returned from API');
  }

  return result.output[0];
}

async function pollForCompletion(predictionId: string, apiToken: string): Promise<ReplicatePrediction> {
  const maxAttempts = 60; // 60 seconds max
  let attempts = 0;

  while (attempts < maxAttempts) {
    const response = await fetch(`${API_BASE_URL}/predictions/${predictionId}`, {
      headers: {
        'Authorization': `Bearer ${apiToken}`,
      },
    });

    if (!response.ok) {
      throw new Error(`Polling failed: ${response.statusText}`);
    }

    const result: ReplicatePrediction = await response.json();

    if (result.status === 'succeeded') {
      return result;
    }

    if (result.status === 'failed') {
      return result;
    }

    // Wait 1 second before next poll
    await new Promise(resolve => setTimeout(resolve, 1000));
    attempts++;
  }

  throw new Error('Image generation timed out');
}
