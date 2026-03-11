import React from 'react';
import './LandingView.css';
import { PromptTips } from './PromptTips';

interface LandingViewProps {
  prompt: string;
  setPrompt: (value: string) => void;
  onGenerate: (e: React.FormEvent) => void;
  isLoading: boolean;
  error: string | null;
  isDarkMode: boolean;
  onToggleTheme: () => void;
}

export const LandingView: React.FC<LandingViewProps> = ({
  prompt,
  setPrompt,
  onGenerate,
  isLoading,
  error,
  isDarkMode,
  onToggleTheme,
}) => {
  return (
    <div className={`landing-view ${isDarkMode ? '' : 'light-mode'}`}>
      <button className="theme-toggle" onClick={onToggleTheme} title="Toggle dark/light mode" />
      <div className="landing-content">
        <h1 className="landing-title">INNOVATE</h1>
        <form onSubmit={onGenerate} className="landing-form">
          <input
            type="text"
            placeholder="Enter your prompt..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="landing-input"
            autoFocus
          />
          <button type="submit" disabled={isLoading} className="landing-button">
            {isLoading ? 'Generating...' : 'Generate'}
          </button>
        </form>
        {error && <p className="error-message">{error}</p>}
        <PromptTips />
      </div>
    </div>
  );
};

