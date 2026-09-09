import type { PromoTemplateKey } from '../constants/promoKit';

const API_ENDPOINT = '/api/promo-kit/composite';

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function compositePromoImage(
  masterImageBlob: Blob,
  templateKey: PromoTemplateKey,
  title: string,
  author: string,
  tagline?: string
): Promise<string> {
  try {
    const arrayBuffer = await masterImageBlob.arrayBuffer();
    const masterImage = arrayBufferToBase64(arrayBuffer);

    const response = await fetch(API_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        masterImage,
        mediaType: masterImageBlob.type || 'image/jpeg',
        templateKey,
        title,
        author,
        tagline,
      })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || `API Error: ${response.status}`);
    }

    const blob: Blob = await response.blob();
    return URL.createObjectURL(blob);
  } catch (error) {
    console.error('Error generating promo image:', error);
    if (error instanceof Error) {
      throw error;
    }
    throw new Error('Unknown error occurred');
  }
}
