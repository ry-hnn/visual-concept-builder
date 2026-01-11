import { createContext } from 'react';
import type { ConceptNode, Refinement, Project } from '../types';

export interface ProjectContextType {
  project: Project | null;
  currentNodeId: string | null;
  createProject: (name: string) => void;
  addNode: (node: ConceptNode) => void;
  addRefinement: (nodeId: string, refinement: Refinement) => void;
  createChildNode: (parentId: string, refinementText: string) => Promise<void>;
  setCurrentNode: (nodeId: string) => void;
  getNode: (nodeId: string) => ConceptNode | undefined;
  getCurrentNode: () => ConceptNode | undefined;
}

export const ProjectContext = createContext<ProjectContextType | undefined>(undefined);

