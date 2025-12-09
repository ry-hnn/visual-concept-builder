import './App.css'
import { useState } from 'react'
import { useImageGeneration } from './hooks/useImageGeneration'
import { LandingView } from './components/LandingView'
import { WorkspaceView } from './components/WorkspaceView'

type ViewMode = 'landing' | 'workspace'

function App() {
  const [view, setView] = useState<ViewMode>('landing')
  const [prompt, setPrompt] = useState('')
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null)
  const { generate, isLoading, error } = useImageGeneration()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (prompt.trim()) {
      const imageUrl = await generate(prompt)
      if (imageUrl) {
        setGeneratedImageUrl(imageUrl)
        // Transition to workspace view after first generation
        setView('workspace')
      }
    }
  }

  const handleNewConcept = () => {
    setView('landing')
    setPrompt('')
    setGeneratedImageUrl(null)
  }

  return (
    <>
      {view === 'landing' ? (
        <LandingView
          prompt={prompt}
          setPrompt={setPrompt}
          onGenerate={handleSubmit}
          isLoading={isLoading}
          error={error}
        />
      ) : (
        <WorkspaceView
          prompt={prompt}
          setPrompt={setPrompt}
          onGenerate={handleSubmit}
          isLoading={isLoading}
          error={error}
          generatedImageUrl={generatedImageUrl}
          onNewConcept={handleNewConcept}
        />
      )}
    </>
  )
}

export default App
