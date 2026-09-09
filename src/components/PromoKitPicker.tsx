import React, { useState } from 'react';
import './PromoKitPicker.css';
import { PROMO_TEMPLATES } from '../constants/promoKit';
import type { PromoTemplateKey } from '../constants/promoKit';
import { compositePromoImage } from '../services/promoKitAPI';

interface PromoKitPickerProps {
  masterImageBlob: Blob;
}

export const PromoKitPicker: React.FC<PromoKitPickerProps> = ({ masterImageBlob }) => {
  const [templateKey, setTemplateKey] = useState<PromoTemplateKey | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);

  const handleSelectTemplate = async (key: PromoTemplateKey) => {
    setTemplateKey(key);
    setResultUrl(null);
    setError(null);
    setIsLoading(true);
    try {
      const url = await compositePromoImage(masterImageBlob, key);
      setResultUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate promo image');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="promo-kit-picker">
      <h3 className="promo-kit-title">Promo Kit</h3>
      <p className="promo-kit-subtitle">Pick a template to crop from your book cover.</p>

      <div className="promo-template-grid">
        {PROMO_TEMPLATES.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`promo-template-button ${templateKey === t.key ? 'active' : ''}`}
            onClick={() => handleSelectTemplate(t.key)}
            disabled={isLoading}
          >
            <span className="promo-template-label">{t.label}</span>
            <span className="promo-template-dims">
              {t.width}×{t.height}
            </span>
          </button>
        ))}
      </div>

      {isLoading && <p className="promo-status">Generating…</p>}
      {error && <p className="promo-error">{error}</p>}

      {resultUrl && (
        <div className="promo-result">
          <img src={resultUrl} alt="Promo preview" className="promo-result-image" />
          <a href={resultUrl} download={`${templateKey}.jpg`} className="promo-download-button">
            Download
          </a>
        </div>
      )}
    </div>
  );
};
