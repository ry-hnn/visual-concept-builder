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
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [tagline, setTagline] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);

  const selectedTemplate = PROMO_TEMPLATES.find((t) => t.key === templateKey) ?? null;
  const needsText = selectedTemplate !== null && selectedTemplate.key !== 'kindle-thumbnail';

  const handleSelectTemplate = (key: PromoTemplateKey) => {
    setTemplateKey(key);
    setResultUrl(null);
    setError(null);
  };

  const handleGenerate = async () => {
    if (!templateKey) return;
    if (needsText && (!title.trim() || !author.trim())) {
      setError('Title and author are required.');
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const url = await compositePromoImage(
        masterImageBlob,
        templateKey,
        title.trim(),
        author.trim(),
        tagline.trim() || undefined
      );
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
          >
            <span className="promo-template-label">{t.label}</span>
            <span className="promo-template-dims">
              {t.width}×{t.height}
            </span>
          </button>
        ))}
      </div>

      {templateKey && needsText && (
        <div className="promo-text-fields">
          <input
            type="text"
            placeholder="Book title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            className="promo-text-input"
          />
          <input
            type="text"
            placeholder="Author name"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            maxLength={150}
            className="promo-text-input"
          />
          <input
            type="text"
            placeholder="Tagline (optional)"
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
            maxLength={200}
            className="promo-text-input"
          />
        </div>
      )}

      {templateKey && (
        <button type="button" onClick={handleGenerate} disabled={isLoading} className="promo-generate-button">
          {isLoading ? 'Generating…' : 'Generate Promo Image'}
        </button>
      )}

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
