import React from 'react';
import './Header.css';

interface HeaderProps {
  prompt: string;
  setPrompt: (value: string) => void;
  onGenerate: (e: React.FormEvent) => void;
  isLoading: boolean;
  onNewConcept?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  prompt,
  setPrompt,
  onGenerate,
  isLoading,
  onNewConcept,
}) => {
  return (
    <header className="workspace-header">
      <div className="header-content">
        <h1 className="header-title" onClick={onNewConcept} style={{ cursor: onNewConcept ? 'pointer' : 'default' }}>
          INNOV8IVE
        </h1>
        <form onSubmit={onGenerate} className="header-form">
          <input
            type="text"
            placeholder="Enter your prompt..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="header-input"
          />
          <button type="submit" disabled={isLoading} className="header-button">
            {isLoading ? 'Generating...' : 'Generate'}
          </button>
        </form>
        {onNewConcept && (
          <button onClick={onNewConcept} className="new-concept-button">
            New Concept
          </button>
        )}
      </div>
    </header>
  );
};
