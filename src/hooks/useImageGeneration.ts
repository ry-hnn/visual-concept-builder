import { useState } from 'react';
import { generateImage } from '../services/imageAPI';
import type { GenerateImageOptions, GenerateImageResult } from '../services/imageAPI';

export const useImageGeneration = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = async (
    prompt: string,
    options?: GenerateImageOptions
  ): Promise<GenerateImageResult | null> => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await generateImage(prompt, options);
      return result;
    } catch (err) {
      console.error('Image generation error:', err);
      setError(err instanceof Error ? err.message : 'An error occurred');
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  return {
    generate,
    isLoading,
    error,
  };
};
