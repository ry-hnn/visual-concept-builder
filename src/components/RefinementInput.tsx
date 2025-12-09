import React, { useState } from 'react';
import { useProject } from '../hooks/useProject';

const RefinementInput: React.FC = () => {
  const { getCurrentNode, createChildNode } = useProject();
  const [refinementText, setRefinementText] = useState('');

  const currentNode = getCurrentNode();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentNode || !refinementText.trim()) return;

    await createChildNode(currentNode.id, refinementText);
    setRefinementText('');
  };

  return (
    <form onSubmit={handleSubmit} style={{ marginTop: '20px' }}>
      <textarea
        value={refinementText}
        onChange={(e) => setRefinementText(e.target.value)}
        placeholder="Describe the changes you want to make (e.g., 'make it more vibrant', 'add sunset lighting')"
        style={{
          width: '100%',
          minHeight: '100px',
          padding: '12px',
          borderRadius: '8px',
          border: '1px solid #ccc',
          fontSize: '16px',
          resize: 'vertical'
        }}
        required
      />
      <button
        type="submit"
        disabled={!refinementText.trim()}
        style={{
          marginTop: '10px',
          padding: '12px 24px',
          backgroundColor: '#007bff',
          color: 'white',
          border: 'none',
          borderRadius: '8px',
          fontSize: '16px',
          cursor: 'pointer',
          opacity: refinementText.trim() ? 1 : 0.6
        }}
      >
        Generate Variation
      </button>
    </form>
  );
};

export default RefinementInput;
