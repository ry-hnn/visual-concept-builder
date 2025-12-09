import React, { createContext, useState, useCallback } from 'react';
import type { ConceptNode, Refinement, Project } from '../types';
import { useImageGeneration } from '../hooks/useImageGeneration';
import { buildRefinedPrompt } from '../utils/promptUtils';

interface ProjectContextType {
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

const ProjectContext = createContext<ProjectContextType | undefined>(undefined);



export const ProjectProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [project, setProject] = useState<Project | null>(null);
  const [currentNodeId, setCurrentNodeId] = useState<string | null>(null);
  const { generate } = useImageGeneration();

  const createProject = useCallback((name: string) => {
    const newProject: Project = {
      id: `project-${Date.now()}`,
      name,
      rootNodeId: '',
      nodes: new Map(),
      library: [],
      created: Date.now(),
      updated: Date.now(),
    };
    setProject(newProject);
  }, []);

  const addNode = useCallback((node: ConceptNode) => {
    setProject(prev => {
      if (!prev) return prev;
      const newNodes = new Map(prev.nodes);
      newNodes.set(node.id, node);
      return { ...prev, nodes: newNodes, updated: Date.now() };
    });
  }, []);

  const addRefinement = useCallback((nodeId: string, refinement: Refinement) => {
    setProject(prev => {
      if (!prev) return prev;
      const node = prev.nodes.get(nodeId);
      if (!node) return prev;
      const updatedNode = { ...node, refinements: [...node.refinements, refinement] };
      const newNodes = new Map(prev.nodes);
      newNodes.set(nodeId, updatedNode);
      return { ...prev, nodes: newNodes, updated: Date.now() };
    });
  }, []);



  const setCurrentNode = useCallback((nodeId: string) => {
    setCurrentNodeId(nodeId);
  }, []);

  const getNode = useCallback((nodeId: string) => {
    return project?.nodes.get(nodeId);
  }, [project]);

  const getCurrentNode = useCallback(() => {
    return currentNodeId ? project?.nodes.get(currentNodeId) : undefined;
  }, [project, currentNodeId]);



  const createChildNode = useCallback(async (parentId: string, refinementText: string) => {
    if (!project) return;
    const parentNode = project.nodes.get(parentId);
    if (!parentNode) return;

    const refinement: Refinement = {
      id: `refinement-${Date.now()}`,
      type: 'change_request',
      content: refinementText,
      timestamp: Date.now(),
    };

    const childNode: ConceptNode = {
      id: `node-${Date.now()}`,
      prompt: buildRefinedPrompt(parentNode.prompt, [...parentNode.refinements, refinement]),
      imageUrl: null,
      parentId,
      children: [],
      refinements: [],
      savedElements: [],
      timestamp: Date.now(),
      status: 'pending',
    };

    // Add refinement to parent
    addRefinement(parentId, refinement);

    // Add child node
    addNode(childNode);

    // Update parent's children
    setProject(prev => {
      if (!prev) return prev;
      const parent = prev.nodes.get(parentId);
      if (!parent) return prev;
      const updatedParent = { ...parent, children: [...parent.children, childNode.id] };
      const newNodes = new Map(prev.nodes);
      newNodes.set(parentId, updatedParent);
      return { ...prev, nodes: newNodes, updated: Date.now() };
    });

    // Set as current node
    setCurrentNodeId(childNode.id);

    // Trigger image generation for childNode
    const imageUrl = await generate(childNode.prompt);
    if (imageUrl) {
      const updatedNode = { ...childNode, imageUrl, status: 'complete' as const };
      addNode(updatedNode);
    } else {
      const updatedNode = { ...childNode, status: 'error' as const };
      addNode(updatedNode);
    }
  }, [project, addNode, addRefinement, generate]);

  const value: ProjectContextType = {
    project,
    currentNodeId,
    createProject,
    addNode,
    addRefinement,
    createChildNode,
    setCurrentNode,
    getNode,
    getCurrentNode,
  };

  return (
    <ProjectContext.Provider value={value}>
      {children}
    </ProjectContext.Provider>
  );
};
