import React from 'react';
import './ModeSelector.css';
import type { GenerationMode } from '../constants/promoKit';

interface ModeSelectorProps {
  mode: GenerationMode;
  onChange: (mode: GenerationMode) => void;
  disabled?: boolean;
}

const MODES: { key: GenerationMode; label: string }[] = [
  { key: 'default', label: 'Default' },
  { key: 'book-cover', label: 'Book Cover' },
  { key: 'platform-preset', label: 'Platform Preset' },
];

export const ModeSelector: React.FC<ModeSelectorProps> = ({ mode, onChange, disabled }) => {
  return (
    <div className="mode-selector" role="tablist" aria-label="Generation mode">
      {MODES.map((m) => (
        <button
          key={m.key}
          type="button"
          role="tab"
          aria-selected={mode === m.key}
          className={`mode-selector-button ${mode === m.key ? 'active' : ''}`}
          onClick={() => onChange(m.key)}
          disabled={disabled}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
};
