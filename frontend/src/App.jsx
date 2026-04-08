import React, { useState, useCallback, useEffect } from 'react'
import SpaceEditor from './components/SpaceEditor.jsx'
import SimControls from './components/SimControls.jsx'
import ResultsPanel from './components/ResultsPanel.jsx'
import SaveLoad from './components/SaveLoad.jsx'
import ComparePanel from './components/ComparePanel.jsx'
import OptimizePanel from './components/OptimizePanel.jsx'
import { runSimulation } from './api/client.js'

// Densité réaliste ISO 13837 : 2 p/m² confort, 4 p/m² max sécuritaire
export const MAX_DENSITY = 4    // personnes/m²
export const COMFORT_DENSITY = 2 // personnes/m²

const DEFAULT_SPACE = {
  width: 20,
  height: 15,
  exits: [
    { wall: 'bottom', offset: 9, width: 2, label: 'Sortie principale' },
    { wall: 'right',  offset: 7, width: 1.5, label: 'Sortie latérale' },
  ],
  walls: [],
  speed_zones: [],
  spawn_area: { x: 2, y: 2, width: 12, height: 8 },
}

const LS_KEY = 'crowd-sim-config'

function loadFromStorage() {
  try {
    const s = localStorage.getItem(LS_KEY)
    return s ? JSON.parse(s) : null
  } catch { return null }
}

export default function App() {
  const saved = loadFromStorage()
  const [space, setSpace]                   = useState(saved?.space           ?? DEFAULT_SPACE)
  const [numAgents, setNumAgents]           = useState(saved?.numAgents       ?? 80)
  const [mode, setMode]                     = useState(saved?.mode            ?? 'evacuation')
  const [agentTypes, setAgentTypes]         = useState(saved?.agentTypes      ?? [])
  const [groups, setGroups]                 = useState(saved?.groups          ?? [])
  const [panicContagion, setPanicContagion] = useState(saved?.panicContagion  ?? 0)
  const [panicRadius, setPanicRadius]       = useState(saved?.panicRadius     ?? 3)
  const [results, setResults]               = useState(null)
  const [resultsA, setResultsA]             = useState(null)
  const [compareMode, setCompareMode]       = useState(false)
  const [loading, setLoading]               = useState(false)
  const [error, setError]                   = useState(null)

  // Auto-save to localStorage on every change
  useEffect(() => {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ space, numAgents, mode, agentTypes, groups, panicContagion, panicRadius })) }
    catch {}
  }, [space, numAgents, mode, agentTypes, groups, panicContagion, panicRadius])

  const handleLoad = useCallback((cfg) => {
    if (cfg.space)                        setSpace(cfg.space)
    if (cfg.numAgents)                    setNumAgents(cfg.numAgents)
    if (cfg.mode)                         setMode(cfg.mode)
    if (cfg.agentTypes)                   setAgentTypes(cfg.agentTypes)
    if (cfg.groups)                       setGroups(cfg.groups)
    if (cfg.panicContagion != null)       setPanicContagion(cfg.panicContagion)
    if (cfg.panicRadius    != null)       setPanicRadius(cfg.panicRadius)
    setResults(null)
    setError(null)
  }, [])

  // Capacité max réaliste pour la zone de spawn
  const spawnArea = space.spawn_area
  const spawnM2   = spawnArea ? spawnArea.width * spawnArea.height : 0
  const maxRealistic = Math.floor(spawnM2 * MAX_DENSITY)
  const isOverCapacity = numAgents > maxRealistic

  // Apply optimized space returned by the backend (absolute exit coords → border exits)
  const handleApplyOptimized = useCallback((optimizedSpace) => {
    const W = optimizedSpace.width  ?? space.width
    const H = optimizedSpace.height ?? space.height
    const borderExits = (optimizedSpace.exits ?? []).map(ex => {
      const isHorizontal = ex.orientation !== 'vertical'
      if (isHorizontal) {
        const wall = ex.y < H / 2 ? 'top' : 'bottom'
        return { ...ex, wall, offset: ex.x, open_at: ex.open_at, close_at: ex.close_at }
      } else {
        const wall = ex.x < W / 2 ? 'left' : 'right'
        return { ...ex, wall, offset: ex.y, open_at: ex.open_at, close_at: ex.close_at }
      }
    })
    setSpace(prev => ({ ...prev, exits: borderExits }))
  }, [space.width, space.height])

  const handleSimulate = useCallback(async () => {
    if (!space.spawn_area) {
      setError('Dessine d\'abord une zone de spawn sur le canvas (outil 👥).')
      return
    }
    if (space.exits.length === 0) {
      setError('Ajoute au moins une sortie (outil 🚪).')
      return
    }
    setLoading(true)
    setError(null)
    setResults(null)
    try {
      const absoluteExits = space.exits.map(ex => {
        const coords = borderExitToCoords(ex, space)
        if (ex.open_at  != null) coords.open_at  = ex.open_at
        if (ex.close_at != null) coords.close_at = ex.close_at
        return coords
      })
      const result = await runSimulation({
        space: { ...space, exits: absoluteExits },
        crowd: {
          num_agents: numAgents,
          spawn_area: space.spawn_area,
          mode,
          agent_types: agentTypes,
          groups,
          panic_contagion: panicContagion,
          panic_radius: panicRadius,
        },
      })
      if (compareMode && results) {
        // We already have A; this run is B
        setResultsA(results)
        setResults(result)
      } else {
        setResults(result)
        setResultsA(null)
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [space, numAgents, mode, agentTypes, groups, panicContagion, panicRadius])

  return (
    <div style={styles.app}>
      <header style={styles.header}>
        <h1 style={styles.title}>🕌 Crowd Flow Simulator</h1>
        <span style={styles.version}>v0.6.0</span>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          {results && (
            <button
              onClick={() => {
                if (compareMode) {
                  setCompareMode(false)
                  setResultsA(null)
                } else {
                  setCompareMode(true)
                }
              }}
              title={compareMode ? 'Quitter le mode comparaison' : 'Verrouiller ces résultats comme A et lancer B'}
              style={{
                padding: '5px 12px', fontSize: 12, fontWeight: 600, borderRadius: 5, cursor: 'pointer',
                background: compareMode ? '#2a1a4a' : '#1a1a2e',
                border: compareMode ? '1px solid #9b59b6' : '1px solid #2a2a4a',
                color: compareMode ? '#b07fe0' : '#888',
              }}>
              {compareMode ? '✕ Stop A/B' : '📊 Comparer A/B'}
            </button>
          )}
          <SaveLoad
            space={space} numAgents={numAgents} mode={mode} agentTypes={agentTypes}
            groups={groups} panicContagion={panicContagion} panicRadius={panicRadius}
            onLoad={handleLoad}
          />
        </div>
      </header>

      <main style={styles.main}>
        {/* Panneau gauche — éditeur + contrôles */}
        <div style={styles.leftPanel}>
          <div style={styles.scrollable}>
            <SpaceEditor space={space} onSpaceChange={setSpace} />

            <div style={styles.divider} />

            <OptimizePanel
              space={(() => {
                const absoluteExits = (space.exits ?? []).map(ex => {
                  const coords = borderExitToCoords(ex, space)
                  if (ex.open_at  != null) coords.open_at  = ex.open_at
                  if (ex.close_at != null) coords.close_at = ex.close_at
                  return coords
                })
                return { ...space, exits: absoluteExits }
              })()}
              crowd={{
                num_agents: numAgents,
                spawn_area: space.spawn_area,
                mode,
                agent_types: agentTypes,
                groups,
                panic_contagion: panicContagion,
                panic_radius: panicRadius,
              }}
              onApply={handleApplyOptimized}
            />

            <div style={styles.divider} />

            <SimControls
              numAgents={numAgents}
              onNumAgents={setNumAgents}
              mode={mode}
              onMode={setMode}
              agentTypes={agentTypes}
              onAgentTypes={setAgentTypes}
              groups={groups}
              onGroups={setGroups}
              panicContagion={panicContagion}
              onPanicContagion={setPanicContagion}
              panicRadius={panicRadius}
              onPanicRadius={setPanicRadius}
              spawnM2={spawnM2}
              maxRealistic={maxRealistic}
              isOverCapacity={isOverCapacity}
              onSimulate={handleSimulate}
              loading={loading}
            />
          </div>
        </div>

        {/* Panneau droit — résultats */}
        <div style={styles.rightPanel}>
          {error && <div style={styles.errorBox}>⚠️ {error}</div>}

          {results && (
            <>
              <ResultsPanel results={results} space={space} />
              {compareMode && resultsA && (
                <ComparePanel resultsA={resultsA} resultsB={results} />
              )}
              {compareMode && !resultsA && (
                <div style={{ marginTop: 12, padding: '10px 14px', background: '#1a1a2e',
                  border: '1px solid #9b59b644', borderRadius: 8, color: '#9b59b6', fontSize: 12 }}>
                  📊 Config A verrouillée — modifie les paramètres et lance une nouvelle simulation pour obtenir B.
                </div>
              )}
            </>
          )}

          {!results && !loading && !error && (
            <div style={styles.placeholder}>
              <div style={styles.placeholderInner}>
                <div style={{ fontSize: 52, marginBottom: 16 }}>🕌</div>
                <p style={styles.placeholderText}>
                  Configure l'espace à gauche puis lance la simulation.
                </p>
                <div style={styles.steps}>
                  {[
                    ['🚪', 'Place les sorties sur les bords'],
                    ['🧱', 'Dessine des murs intérieurs (optionnel)'],
                    ['👥', 'Définis la zone de départ'],
                    ['▶', 'Lance la simulation'],
                  ].map(([icon, txt]) => (
                    <div key={txt} style={styles.step}>
                      <span style={styles.stepIcon}>{icon}</span>
                      <span style={styles.stepTxt}>{txt}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {loading && (
            <div style={styles.placeholder}>
              <div style={styles.placeholderInner}>
                <div style={{ fontSize: 40 }}>⏳</div>
                <p style={{ color: '#e0c97a', fontSize: 15, marginTop: 12 }}>
                  Simulation en cours…
                </p>
                <p style={{ color: '#555', fontSize: 12 }}>
                  {numAgents} agents · modèle Social Force
                </p>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

// Convertit une sortie "bord" en {x, y, width, label} absolu pour le backend
export function borderExitToCoords(exit, space) {
  const { wall, offset, width, label } = exit
  switch (wall) {
    case 'top':    return { x: offset, y: 0,            width, label }
    case 'bottom': return { x: offset, y: space.height, width, label }
    case 'left':   return { x: 0,      y: offset,       width, label }
    case 'right':  return { x: space.width, y: offset,  width, label }
    default:       return { x: offset, y: 0,            width, label }
  }
}

const styles = {
  app:       { minHeight: '100vh', display: 'flex', flexDirection: 'column', background: '#0f0f1e' },
  header:    { padding: '13px 24px', background: '#12122a', borderBottom: '1px solid #2a2a4a', display: 'flex', alignItems: 'center', gap: 12 },
  title:     { fontSize: 20, fontWeight: 700, color: '#e0c97a', margin: 0 },
  version:   { fontSize: 11, color: '#666', background: '#1e1e3a', padding: '2px 8px', borderRadius: 4 },
  main:      { display: 'flex', flex: 1, overflow: 'hidden', height: 'calc(100vh - 50px)' },
  leftPanel: { width: 400, background: '#161625', borderRight: '1px solid #2a2a3e', display: 'flex', flexDirection: 'column' },
  scrollable:{ flex: 1, overflowY: 'auto', padding: '16px 16px', display: 'flex', flexDirection: 'column' },
  divider:   { height: 1, background: '#2a2a4a', margin: '14px 0' },
  rightPanel:{ flex: 1, overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column' },
  errorBox:  { background: '#3a1515', border: '1px solid #8b2020', borderRadius: 8, padding: '10px 14px', color: '#ff6b6b', marginBottom: 16, fontSize: 13 },
  placeholder:     { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  placeholderInner:{ display: 'flex', flexDirection: 'column', alignItems: 'center' },
  placeholderText: { color: '#555', fontSize: 14, textAlign: 'center', maxWidth: 280, margin: '0 0 20px' },
  steps:     { display: 'flex', flexDirection: 'column', gap: 10 },
  step:      { display: 'flex', alignItems: 'center', gap: 12 },
  stepIcon:  { fontSize: 20, width: 30, textAlign: 'center' },
  stepTxt:   { color: '#555', fontSize: 13 },
}
