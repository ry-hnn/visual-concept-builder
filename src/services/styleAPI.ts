import type { StyleDNA } from '../types';

const API_ENDPOINT = '/api/extract-style';

export type StylePreset = 'Square (1:1)' | 'Landscape (16:9)' | 'Portrait (9:16)';

interface ImagePayload {
  data: string;      // base64, no data-URL prefix
  mediaType: string;
}

const MAX_DIMENSION = 1024; // Claude needs style info, not full resolution
const JPEG_QUALITY = 0.82;

async function compressImage(file: File): Promise<ImagePayload> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
        if (width > height) {
          height = Math.round((height / width) * MAX_DIMENSION);
          width = MAX_DIMENSION;
        } else {
          width = Math.round((width / height) * MAX_DIMENSION);
          height = MAX_DIMENSION;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) { reject(new Error('Canvas not available')); return; }
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
      const data = dataUrl.split(',')[1];
      resolve({ data, mediaType: 'image/jpeg' });
    };
    img.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error('Failed to load image')); };
    img.src = objectUrl;
  });
}

export async function extractStyleDNA(
  files: File[],
  options?: { preset?: StylePreset; subject?: string }
): Promise<StyleDNA> {
  const images = await Promise.all(files.map(compressImage));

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
