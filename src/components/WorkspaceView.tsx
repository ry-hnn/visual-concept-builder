import React from 'react';
import { Header } from './Header';
import { PromoKitPicker } from './PromoKitPicker';
import './WorkspaceView.css';

interface WorkspaceViewProps {
  prompt: string;
  setPrompt: (value: string) => void;
  onGenerate: (e: React.FormEvent) => void;
  isLoading: boolean;
  error: string | null;
  generatedImageUrl: string | null;
  onNewConcept?: () => void;
  masterCoverBlob: Blob | null;
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  prompt,
  setPrompt,
  onGenerate,
  isLoading,
  error,
  generatedImageUrl,
  onNewConcept,
  masterCoverBlob,
}) => {
  return (
    <div className="workspace-view">
      <Header
        prompt={prompt}
        setPrompt={setPrompt}
        onGenerate={onGenerate}
        isLoading={isLoading}
        onNewConcept={onNewConcept}
      />
      <main className="workspace-main">
        {error && <p className="workspace-error">{error}</p>}
        {generatedImageUrl && (
          <div className="image-container">
            <img
              src={generatedImageUrl}
              alt="Generated"
              className="generated-image"
            />
          </div>
        )}
        {isLoading && !generatedImageUrl && (
          <div className="loading-placeholder">
            <p>Generating your image...</p>
          </div>
        )}
        {masterCoverBlob && <PromoKitPicker masterImageBlob={masterCoverBlob} />}
      </main>
    </div>
  );
};
