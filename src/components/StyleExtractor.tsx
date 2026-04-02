import React, { useRef, useState } from 'react';
import { extractStyleDNA, type StylePreset } from '../services/styleAPI';
import type { StyleDNA } from '../types';
import './StyleExtractor.css';

const PRESETS: { label: string; value: StylePreset }[] = [
  { label: 'Landscape (16:9)', value: 'Landscape (16:9)' },
  { label: 'Portrait (9:16)', value: 'Portrait (9:16)' },
  { label: 'Square (1:1)', value: 'Square (1:1)' },
];

const MAX_FILES = 5;
const ACCEPTED_TYPES = 'image/jpeg,image/png,image/webp,image/gif';

interface StyleExtractorProps {
  onStyleApplied: (prompt: string, size: { width: number; height: number }) => void;
}

// ─── Modal ────────────────────────────────────────────────────────────────────

interface DNAModalProps {
  dna: StyleDNA;
  imageCount: number;
  onApply: () => void;
  onDiscard: () => void;
}

const DNAModal: React.FC<DNAModalProps> = ({ dna, imageCount, onApply, onDiscard }) => (
  <div className="dna-modal-overlay" onClick={onDiscard}>
    <div className="dna-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Your Style DNA">
      {/* Header */}
      <div className="dna-modal-header">
        <div>
          <h2 className="dna-modal-title">Your Style DNA</h2>
          <p className="dna-modal-subtitle">
            Extracted from {imageCount} reference image{imageCount !== 1 ? 's' : ''}
          </p>
        </div>
        <button className="dna-modal-close" onClick={onDiscard} aria-label="Close">×</button>
      </div>

      {/* Scrollable body */}
      <div className="dna-modal-body">
        {/* Color palette */}
        <section className="dna-section">
          <span className="dna-section-label">Color Palette</span>
          <div className="dna-swatches">
            {dna.colors.map((c, i) => (
              <div key={i} className="dna-swatch-wrap" title={c}>
                <div
                  className="dna-swatch"
                  style={{ background: c.startsWith('#') ? c : undefined }}
                />
                <span className="dna-swatch-name">{c}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Textures + Influences */}
        <div className="dna-grid-2">
          <section className="dna-section">
            <span className="dna-section-label">Textures &amp; Materials</span>
            <div className="dna-chips">
              {dna.textures.map((t, i) => <span key={i} className="dna-chip">{t}</span>)}
            </div>
          </section>
          <section className="dna-section">
            <span className="dna-section-label">Artistic Influences</span>
            <div className="dna-chips">
              {dna.influences.map((inf, i) => <span key={i} className="dna-chip dna-chip-accent">{inf}</span>)}
            </div>
          </section>
        </div>

        {/* Composition + Lighting */}
        <div className="dna-grid-2">
          <section className="dna-section">
            <span className="dna-section-label">Composition</span>
            <p className="dna-detail-text">{dna.composition}</p>
          </section>
          <section className="dna-section">
            <span className="dna-section-label">Lighting &amp; Mood</span>
            <p className="dna-detail-text">{dna.lighting}</p>
          </section>
        </div>

        {/* Output specs */}
        <section className="dna-section dna-specs">
          <span className="dna-section-label">Output Format</span>
          <div className="dna-specs-row">
            <span className="dna-spec-pill">{dna.aspect_ratio}</span>
            <span className="dna-spec-pill">{dna.target_size.width} × {dna.target_size.height}px</span>
            <span className="dna-spec-pill">{dna.orientation}</span>
          </div>
        </section>

        {/* Full prompt */}
        <section className="dna-section dna-prompt-section">
          <span className="dna-section-label">Synthesized Prompt</span>
          <div className="dna-prompt-box">
            <p className="dna-prompt-text">{dna.full_prompt}</p>
          </div>
        </section>
      </div>

      {/* Footer CTA */}
      <div className="dna-modal-footer">
        <p className="dna-next-steps">
          Your style is ready. Apply it to fill the prompt and start generating — or tweak the prompt manually before hitting Generate.
        </p>
        <div className="dna-modal-actions">
          <button className="dna-apply-btn" onClick={onApply}>
            Apply Style &amp; Generate →
          </button>
          <button className="dna-discard-btn" onClick={onDiscard}>
            Discard
          </button>
        </div>
      </div>
    </div>
  </div>
);

// ─── Main component ───────────────────────────────────────────────────────────

export const StyleExtractor: React.FC<StyleExtractorProps> = ({ onStyleApplied }) => {
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [preset, setPreset] = useState<StylePreset | ''>('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [styleDNA, setStyleDNA] = useState<StyleDNA | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    const valid = Array.from(incoming).filter((f) => f.type.startsWith('image/'));
    const combined = [...files, ...valid].slice(0, MAX_FILES);
    setFiles(combined);
    const urls = combined.map((f) => URL.createObjectURL(f));
    setPreviews((prev) => {
      prev.forEach((u) => URL.revokeObjectURL(u));
      return urls;
    });
    setStyleDNA(null);
    setExtractError(null);
  };

  const removeFile = (index: number) => {
    URL.revokeObjectURL(previews[index]);
    setFiles(files.filter((_, i) => i !== index));
    setPreviews(previews.filter((_, i) => i !== index));
    setStyleDNA(null);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    addFiles(e.dataTransfer.files);
  };

  const handleExtract = async () => {
    if (files.length === 0) return;
    setIsExtracting(true);
    setExtractError(null);
    setStyleDNA(null);
    try {
      const result = await extractStyleDNA(files, { preset: preset || undefined });
      setStyleDNA(result);
      setShowModal(true);
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'Extraction failed');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleApply = () => {
    if (!styleDNA) return;
    setShowModal(false);
    onStyleApplied(styleDNA.full_prompt, styleDNA.target_size);
  };

  const handleDiscard = () => {
    setShowModal(false);
  };

  return (
    <>
      <div className="style-extractor">
        {/* Upload zone */}
        <div
          className={`upload-zone ${isDragOver ? 'drag-over' : ''} ${files.length > 0 ? 'has-files' : ''}`}
          onClick={() => fileInputRef.current?.click()}
          onDrop={handleDrop}
          onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
          onDragLeave={() => setIsDragOver(false)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
          aria-label="Upload reference images"
        >
          {files.length === 0 ? (
            <span className="upload-hint">drop images or click to upload (max {MAX_FILES})</span>
          ) : (
            <div className="thumbnail-row" onClick={(e) => e.stopPropagation()}>
              {previews.map((src, i) => (
                <div key={i} className="thumbnail-wrap">
                  <img src={src} alt={`ref ${i + 1}`} className="thumbnail" />
                  <button
                    className="thumb-remove"
                    onClick={() => removeFile(i)}
                    aria-label={`Remove image ${i + 1}`}
                  >×</button>
                </div>
              ))}
              {files.length < MAX_FILES && (
                <div
                  className="thumbnail-add"
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
                  aria-label="Add more images"
                >+</div>
              )}
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_TYPES}
            multiple
            className="file-input-hidden"
            onChange={(e) => addFiles(e.target.files)}
          />
        </div>

        {/* Controls */}
        <div className="extractor-controls">
          <select
            className="preset-select"
            value={preset}
            onChange={(e) => setPreset(e.target.value as StylePreset | '')}
            aria-label="Aspect ratio preset"
          >
            <option value="">auto-detect ratio</option>
            {PRESETS.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
          <button
            className="extract-button"
            onClick={handleExtract}
            disabled={files.length === 0 || isExtracting}
          >
            {isExtracting ? 'Extracting...' : 'Extract Style DNA'}
          </button>
        </div>

        {extractError && <p className="extractor-error">{extractError}</p>}

        {/* Re-open modal if DNA was already extracted */}
        {styleDNA && !showModal && (
          <button className="reopen-modal-btn" onClick={() => setShowModal(true)}>
            View extracted style →
          </button>
        )}
      </div>

      {/* Modal renders outside the extractor box */}
      {showModal && styleDNA && (
        <DNAModal
          dna={styleDNA}
          imageCount={files.length}
          onApply={handleApply}
          onDiscard={handleDiscard}
        />
      )}
    </>
  );
};
