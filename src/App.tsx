import './App.css'
import { useState } from 'react'
import { useImageGeneration } from './hooks/useImageGeneration'
import { LandingView } from './components/LandingView'
import { WorkspaceView } from './components/WorkspaceView'

type ViewMode = 'landing' | 'workspace'

// Get initial theme from localStorage synchronously to avoid useEffect warning
const getInitialTheme = (): boolean => {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem('theme')
    if (saved !== null) {
      return saved === 'dark'
    }
  }
  return false // Default to light mode
}

function App() {
  const [view, setView] = useState<ViewMode>('landing')
  const [prompt, setPrompt] = useState('')
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null)
  const [isDarkMode, setIsDarkMode] = useState(getInitialTheme)
  const { generate, isLoading, error } = useImageGeneration()

  const handleToggleTheme = () => {
    const newMode = !isDarkMode
    setIsDarkMode(newMode)
    localStorage.setItem('theme', newMode ? 'dark' : 'light')
  }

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
          isDarkMode={isDarkMode}
          onToggleTheme={handleToggleTheme}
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

