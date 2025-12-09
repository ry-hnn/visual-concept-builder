import type { Refinement } from '../types';

export const buildRefinedPrompt = (originalPrompt: string, refinements: Refinement[]) => {
  const changeRequests = refinements
    .filter(r => r.type === 'change_request')
    .map(r => r.content)
    .join('. ');
  return changeRequests ? `${originalPrompt}. Changes: ${changeRequests}` : originalPrompt;
};
