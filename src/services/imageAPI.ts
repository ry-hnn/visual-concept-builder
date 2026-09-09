import type { GenerationMode } from '../constants/promoKit';

// API endpoint for the serverless function
const API_ENDPOINT = '/api/generate-image';

export interface GenerateImageOptions {
  width?: number;
  height?: number;
  mode?: GenerationMode;
  presetKey?: string;
}

export interface GenerateImageResult {
  url: string;
  blob: Blob;
}

export async function generateImage(
  prompt: string,
  options?: GenerateImageOptions
): Promise<GenerateImageResult> {
  try {
    const response = await fetch(API_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ prompt, ...options })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || `API Error: ${response.status}`);
    }

    const blob: Blob = await response.blob();
    return { url: URL.createObjectURL(blob), blob };
  } catch (error) {
    console.error('Error generating image:', error);
    if (error instanceof Error) {
      throw error;
    }
    throw new Error('Unknown error occurred');
  }
}
