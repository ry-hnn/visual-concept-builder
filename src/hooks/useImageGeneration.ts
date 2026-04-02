import { useState } from 'react';
import { generateImage } from '../services/imageAPI';

export const useImageGeneration = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = async (
    prompt: string,
    size?: { width: number; height: number }
  ): Promise<string | null> => {
    setIsLoading(true);
    setError(null);
    try {
      const imageUrl = await generateImage(prompt, size);
      return imageUrl;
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
