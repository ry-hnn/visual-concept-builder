import React, { useRef, useState } from 'react';
import './LandingView.css';
import { PromptTips } from './PromptTips';
import { StyleExtractor } from './StyleExtractor';

interface LandingViewProps {
  prompt: string;
  setPrompt: (value: string) => void;
  onGenerate: (e: React.FormEvent) => void;
  isLoading: boolean;
  error: string | null;
  isDarkMode: boolean;
  onToggleTheme: () => void;
  onStyleApplied: (prompt: string, size: { width: number; height: number }) => void;
}

export const LandingView: React.FC<LandingViewProps> = ({
  prompt,
  setPrompt,
  onGenerate,
  isLoading,
  error,
  isDarkMode,
  onToggleTheme,
  onStyleApplied,
}) => {
  const [showStyleDNA, setShowStyleDNA] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handlePromptChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setPrompt(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 'px';
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onGenerate(e as unknown as React.FormEvent);
    }
  };
  const [activeStyleLabel, setActiveStyleLabel] = useState<string | null>(null);

  const handleStyleApplied = (extractedPrompt: string, size: { width: number; height: number }) => {
    setShowStyleDNA(false);
    setActiveStyleLabel(`${size.width}×${size.height}`);
    onStyleApplied(extractedPrompt, size);
  };

  const clearActiveStyle = () => {
    setActiveStyleLabel(null);
    setPrompt('');
    onStyleApplied('', { width: 0, height: 0 });
  };

  return (
    <div className={`landing-view ${isDarkMode ? '' : 'light-mode'}`}>
      <button className="theme-toggle" onClick={onToggleTheme} title="Toggle dark/light mode" />
      <div className="landing-content">
        <h1 className="landing-title">INNOVATE</h1>
        <form onSubmit={onGenerate} className="landing-form">
          <textarea
            ref={textareaRef}
            rows={1}
            placeholder={activeStyleLabel ? 'Refine or edit the style prompt…' : 'Enter your prompt…'}
            value={prompt}
            onChange={handlePromptChange}
            onKeyDown={handleKeyDown}
            className={`landing-input ${activeStyleLabel ? 'style-active-input' : ''}`}
            autoFocus
          />
          <button type="submit" disabled={isLoading} className="landing-button">
            {isLoading ? 'Generating...' : 'Generate'}
          </button>
        </form>

        {activeStyleLabel && (
          <div className="style-active-badge">
            <span className="style-active-dot" />
            Style DNA active · {activeStyleLabel}
            <button className="style-active-clear" onClick={clearActiveStyle} aria-label="Clear style">×</button>
          </div>
        )}

        {error && <p className="error-message">{error}</p>}

        <button
          className={`style-dna-toggle ${showStyleDNA ? 'active' : ''}`}
          onClick={() => setShowStyleDNA((v) => !v)}
          type="button"
        >
          {showStyleDNA ? '— Style DNA' : '+ Style DNA'}
        </button>

        {showStyleDNA && <StyleExtractor onStyleApplied={handleStyleApplied} />}

        {!showStyleDNA && !activeStyleLabel && <PromptTips />}
      </div>
    </div>
  );
};
