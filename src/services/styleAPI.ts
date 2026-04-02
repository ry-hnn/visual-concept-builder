import type { StyleDNA } from '../types';

const API_ENDPOINT = '/api/extract-style';

export type StylePreset = 'Square (1:1)' | 'Landscape (16:9)' | 'Portrait (9:16)';

interface ImagePayload {
  data: string;      // base64, no data-URL prefix
  mediaType: string;
}

async function fileToPayload(file: File): Promise<ImagePayload> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      // Strip the "data:<type>;base64," prefix
      const [prefix, data] = dataUrl.split(',');
      const mediaType = prefix.replace('data:', '').replace(';base64', '');
      resolve({ data, mediaType });
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export async function extractStyleDNA(
  files: File[],
  options?: { preset?: StylePreset; subject?: string }
): Promise<StyleDNA> {
  const images = await Promise.all(files.map(fileToPayload));

  const response = await fetch(API_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      images,
      preset: options?.preset,
      subject: options?.subject,
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || `Style extraction failed: ${response.status}`);
  }

  return response.json() as Promise<StyleDNA>;
}
