import React, { useState } from 'react';
import './PromptTips.css';

interface SectionProps {
  title: string;
  emoji: string;
  children: React.ReactNode;
}

const Section: React.FC<SectionProps> = ({ title, emoji, children }) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="section">
      <button
        className="section-header"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
      >
        <span className="section-title">
          <span className="emoji">{emoji}</span>
          {title}
        </span>
        <span className={`arrow ${isOpen ? 'open' : ''}`}>▼</span>
      </button>
      {isOpen && <div className="section-content">{children}</div>}
    </div>
  );
};

export const PromptTips: React.FC = () => {
  const [isVisible, setIsVisible] = useState(false);

  return (
    <>
      <button className="prompt-tips-toggle" onClick={() => setIsVisible(!isVisible)}>
        {isVisible ? '✕ Hide Tips' : '☰ Tips'}
      </button>
      <div className={`prompt-tips-container ${isVisible ? 'visible' : ''}`}>
        <div className="sections">
          <Section emoji="✍️" title="Writing">
            <ul>
              <li>Be specific about your subject</li>
              <li>Describe the setting or environment</li>
              <li>Include emotional tone or mood</li>
              <li>Use descriptive adjectives</li>
              <li>Put important elements first</li>
            </ul>
          </Section>

          <Section emoji="💡" title="Lighting">
            <div className="subsections">
              <div className="subsection">
                <h4>Lighting</h4>
                <ul>
                  <li>Golden hour, blue hour, midday</li>
                  <li>Soft, hard, rim, back, side lighting</li>
                  <li>Dramatic, ambient, volumetric</li>
                </ul>
              </div>
              <div className="subsection">
                <h4>Composition</h4>
                <ul>
                  <li>Wide angle, close-up, macro</li>
                  <li>Rule of thirds, centered</li>
                  <li>Shallow depth of field, bokeh</li>
                </ul>
              </div>
            </div>
          </Section>

          <Section emoji="🎨" title="Style">
            <ul>
              <li>Photography: portrait, landscape, cinematic</li>
              <li>Art: impressionism, surrealism, abstract</li>
              <li>Digital: vector, low poly, 3D render</li>
              <li>Traditional: watercolor, oil, charcoal</li>
            </ul>
          </Section>

          <Section emoji="📝" title="Examples">
            <div className="examples">
              <div className="example-card">
                "Cozy coffee shop interior, golden hour, warm sunlight through windows, vintage furniture, shallow depth of field, cinematic"
              </div>
              <div className="example-card">
                "Majestic lion portrait, dramatic side lighting, golden hour, intense amber eyes, national geographic style, 8k"
              </div>
              <div className="example-card">
                "Futuristic cityscape at night, neon purple blue lights, flying cars, sleek glass skyscrapers, cyberpunk, Blade Runner"
              </div>
            </div>
          </Section>
        </div>
      </div>
    </>
  );
};

