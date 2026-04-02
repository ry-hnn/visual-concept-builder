// types.ts
interface ConceptNode {
  id: string;
  prompt: string;
  imageUrl: string | null;
  parentId: string | null;
  children: string[];
  refinements: Refinement[];
  savedElements: SavedElement[];
  timestamp: number;
  status: 'pending' | 'generating' | 'complete' | 'error';
}

interface Refinement {
  id: string;
  type: 'note' | 'change_request';
  content: string;
  timestamp: number;
}

interface SavedElement {
  id: string;
  type: 'style' | 'object' | 'color' | 'composition';
  name: string;
  description: string;
  thumbnailUrl: string;
  extractedFrom: string; // node id
}

interface Project {
  id: string;
  name: string;
  rootNodeId: string;
  nodes: Map<string, ConceptNode>;
  library: SavedElement[];
  created: number;
  updated: number;
}

interface StyleDNA {
  colors: string[];
  textures: string[];
  composition: string;
  lighting: string;
  influences: string[];
  full_prompt: string;
  orientation: 'landscape' | 'portrait' | 'square';
  target_size: { width: number; height: number };
  aspect_ratio: '16:9' | '9:16' | '1:1';
}

export type { ConceptNode, Refinement, SavedElement, Project, StyleDNA };
