import React, { useState } from 'react'
import SpaceEditor from './components/SpaceEditor.jsx'
import SimControls from './components/SimControls.jsx'
import ResultsPanel from './components/ResultsPanel.jsx'
import { runSimulation } from './api/client.js'

const DEFAULT_SPACE = {
  width: 20,
  height: 30,
  walls: [],
  exits: [
    { x: 10, y: 30, width: 2, label: 'Main exit' },
    { x: 2, y: 15, width: 1.5, label: 'Side exit' }
  ]
}

export default function App() {
  const [space, setSpace] = useState(DEFAULT_SPACE)
  const [crowdConfig, setCrowdConfig] = useState({
    num_agents: 150,
    spawn_area: { x: 2, y: 2, width: 16, height: 12 },
    mode: 'evacuation'
  })
  const [results, setResults] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const handleSimulate = async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await runSimulation({ space, crowd: crowdConfig })
      setResults(result)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={styles.app}>
      <header style={styles.header}>
        <h1 style={styles.title}>🕌 Crowd Flow Simulator</h1>
        <span style={styles.version}>v0.1.0 MVP</span>
      </header>

      <main style={styles.main}>
        <div style={styles.leftPanel}>
          <SpaceEditor space={space} onSpaceChange={setSpace} />
          <SimControls
            config={crowdConfig}
            onChange={setCrowdConfig}
            onSimulate={handleSimulate}
            loading={loading}
          />
        </div>

        <div style={styles.rightPanel}>
          {error && <div style={styles.error}>⚠️ {error}</div>}
          {results && <ResultsPanel results={results} space={space} />}
          {!results && !loading && (
            <div style={styles.placeholder}>
              <p>Configure your space and click <strong>Run Simulation</strong> to see results.</p>
            </div>
          )}
          {loading && <div style={styles.loading}>⏳ Running simulation...</div>}
        </div>
      </main>
    </div>
  )
}

const styles = {
  app: { minHeight: '100vh', display: 'flex', flexDirection: 'column' },
  header: { padding: '16px 24px', background: '#1a1a2e', borderBottom: '1px solid #333', display: 'flex', alignItems: 'center', gap: 12 },
  title: { fontSize: 22, fontWeight: 700, color: '#e0c97a' },
  version: { fontSize: 12, color: '#888', background: '#333', padding: '2px 8px', borderRadius: 4 },
  main: { display: 'flex', flex: 1, gap: 0 },
  leftPanel: { width: 380, background: '#161625', borderRight: '1px solid #2a2a3e', padding: 20, display: 'flex', flexDirection: 'column', gap: 20 },
  rightPanel: { flex: 1, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 },
  placeholder: { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#666', fontSize: 15 },
  loading: { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#e0c97a', fontSize: 16 },
  error: { background: '#3a1515', border: '1px solid #8b2020', borderRadius: 8, padding: '12px 16px', color: '#ff6b6b' }
}
