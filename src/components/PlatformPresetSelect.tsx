import React from 'react';
import './PlatformPresetSelect.css';
import { PLATFORM_PRESETS } from '../constants/promoKit';
import type { PlatformPresetKey } from '../constants/promoKit';

interface PlatformPresetSelectProps {
  value: PlatformPresetKey | undefined;
  onChange: (key: PlatformPresetKey) => void;
  disabled?: boolean;
}

export const PlatformPresetSelect: React.FC<PlatformPresetSelectProps> = ({ value, onChange, disabled }) => {
  return (
    <select
      className="platform-preset-select"
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value as PlatformPresetKey)}
      disabled={disabled}
    >
      <option value="" disabled>
        Choose a platform…
      </option>
      {PLATFORM_PRESETS.map((preset) => (
        <option key={preset.key} value={preset.key}>
          {preset.label} — {preset.width}×{preset.height}
        </option>
      ))}
    </select>
  );
};
