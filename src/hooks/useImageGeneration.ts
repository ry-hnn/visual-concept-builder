import { useState } from 'react';
import { generateImage } from '../services/imageAPI';

export const useImageGeneration = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = async (prompt: string): Promise<string | null> => {
    setIsLoading(true);
    setError(null);
    try {
      // Check if API key is set, otherwise mock the response
      const apiKey = import.meta.env.VITE_HF_API_TOKEN;
      console.log('HuggingFace API Key present:', !!apiKey); // Debug log
      let imageUrl: string;

      if (!apiKey) {
        console.log('Using placeholder image - no HuggingFace API key found');
        // Mock response for demo purposes
        await new Promise(resolve => setTimeout(resolve, 2000)); // Simulate delay
        imageUrl = `https://picsum.photos/512/512?random=${Date.now()}`; // Placeholder image
      } else {
        console.log('Using HuggingFace API');
        imageUrl = await generateImage(prompt);
      }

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
