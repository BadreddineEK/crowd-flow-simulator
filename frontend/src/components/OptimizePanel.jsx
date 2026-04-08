/**
 * Phase 6 – OptimizePanel
 * Allows the user to trigger hill-climbing exit optimisation and
 * apply the best configuration found.
 */
import { useState } from 'react'
import { optimizeExits } from '../api/client'

// ── Mini SVG line chart for optimisation history ───────────────────────────
function HistoryChart({ history }) {
  if (!history || history.length < 2) return null
  const W = 260, H = 60, PAD = 6
  const min = Math.min(...history)
  const max = Math.max(...history)
  const range = max - min || 1
  const xs = history.map((_, i) => PAD + (i / (history.length - 1)) * (W - 2 * PAD))
  const ys = history.map(v => H - PAD - ((v - min) / range) * (H - 2 * PAD))
  const d = xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${ys[i].toFixed(1)}`).join(' ')
  const best = Math.min(...history)
  const bestIdx = history.lastIndexOf(best)

  return (
    <svg width={W} height={H} style={{ display: 'block', margin: '6px auto 0' }}>
      {/* grid */}
      {[0.25, 0.5, 0.75].map(f => (
        <line key={f}
          x1={PAD} y1={PAD + f * (H - 2 * PAD)}
          x2={W - PAD} y2={PAD + f * (H - 2 * PAD)}
          stroke="#ffffff18" strokeWidth={0.5}
        />
      ))}
      {/* line */}
      <path d={d} fill="none" stroke="#a78bfa" strokeWidth={1.5} strokeLinejoin="round" />
      {/* best dot */}
      <circle cx={xs[bestIdx]} cy={ys[bestIdx]} r={3} fill="#4ade80" />
      {/* labels */}
      <text x={PAD} y={H - 1} fontSize={8} fill="#94a3b8">{max.toFixed(0)}s</text>
      <text x={PAD} y={PAD + 7} fontSize={8} fill="#94a3b8">{min.toFixed(0)}s</text>
    </svg>
  )
}

// ── Exit position badge ────────────────────────────────────────────────────
function ExitBadge({ exit }) {
  const w = exit.orientation === 'vertical' ? exit.height : exit.width
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 4,
      background: '#1e293b', borderRadius: 6, padding: '2px 8px',
      fontSize: 11, color: '#e2e8f0', border: '1px solid #334155'
    }}>
      <span style={{ color: '#facc15' }}>⛶</span>
      {exit.label || 'Sortie'} · <b style={{ color: '#4ade80' }}>{w.toFixed(1)}m</b>
      {' '}@ ({exit.x.toFixed(1)}, {exit.y.toFixed(1)})
    </span>
  )
}

// ── Main component ─────────────────────────────────────────────────────────
export default function OptimizePanel({ space, crowd, onApply }) {
  const [status,     setStatus]     = useState('idle')   // idle | loading | done | error
  const [result,     setResult]     = useState(null)
  const [iterations, setIterations] = useState(20)
  const [errorMsg,   setErrorMsg]   = useState('')

  async function handleOptimize() {
    if (!space || !crowd) return
    setStatus('loading')
    setResult(null)
    setErrorMsg('')
    try {
      const data = await optimizeExits({ space, crowd, iterations })
      setResult(data)
      setStatus('done')
    } catch (err) {
      setErrorMsg(err?.response?.data?.detail ?? err.message ?? 'Erreur inconnue')
      setStatus('error')
    }
  }

  function handleApply() {
    if (result?.best_space) {
      onApply(result.best_space)
      setStatus('applied')
    }
  }

  const hasExits = space?.exits?.length > 0

  return (
    <div style={{
      background: '#0f172a', border: '1px solid #334155',
      borderRadius: 12, padding: '16px 18px', marginTop: 12,
      fontFamily: 'system-ui, sans-serif', fontSize: 13, color: '#e2e8f0',
    }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <span style={{ fontSize: 18 }}>🔧</span>
        <span style={{ fontWeight: 700, fontSize: 15, color: '#f1f5f9' }}>
          Optimisation automatique des sorties
        </span>
        <span style={{
          marginLeft: 'auto', fontSize: 10, background: '#1e293b',
          color: '#64748b', padding: '2px 7px', borderRadius: 20,
          border: '1px solid #334155',
        }}>Phase 6</span>
      </div>

      <p style={{ color: '#94a3b8', fontSize: 12, margin: '0 0 12px', lineHeight: 1.5 }}>
        L'algorithme teste <b style={{ color: '#cbd5e1' }}>{iterations}</b> configurations
        en déplaçant les sorties (hill-climbing + recuit simulé) et retourne la meilleure trouvée.
      </p>

      {/* Iterations slider */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <label style={{ color: '#94a3b8', fontSize: 12, whiteSpace: 'nowrap' }}>
          Itérations :
        </label>
        <input type="range" min={5} max={60} step={5} value={iterations}
          onChange={e => setIterations(Number(e.target.value))}
          style={{ flex: 1, accentColor: '#a78bfa' }}
        />
        <span style={{ minWidth: 28, color: '#a78bfa', fontWeight: 700, fontSize: 13 }}>
          {iterations}
        </span>
        <span style={{ color: '#475569', fontSize: 11 }}>
          ~{Math.round(iterations * 3)}s
        </span>
      </div>

      {/* Run button */}
      <button
        onClick={handleOptimize}
        disabled={status === 'loading' || !hasExits}
        style={{
          width: '100%', padding: '9px 0', borderRadius: 8, border: 'none',
          cursor: status === 'loading' || !hasExits ? 'not-allowed' : 'pointer',
          background: status === 'loading'
            ? '#374151'
            : !hasExits
              ? '#1e293b'
              : 'linear-gradient(135deg, #7c3aed, #a855f7)',
          color: !hasExits ? '#475569' : '#fff',
          fontWeight: 700, fontSize: 14,
          transition: 'opacity 0.2s',
        }}
      >
        {status === 'loading'
          ? '⏳ Optimisation en cours…'
          : !hasExits
            ? 'Aucune sortie à optimiser'
            : '🚀 Lancer l\'optimisation'}
      </button>

      {/* Loading bar */}
      {status === 'loading' && (
        <div style={{ marginTop: 8 }}>
          <div style={{
            height: 3, borderRadius: 2, background: '#1e293b', overflow: 'hidden'
          }}>
            <div style={{
              height: '100%', background: 'linear-gradient(90deg, #7c3aed, #a855f7)',
              animation: 'slide 1.2s linear infinite',
              width: '40%',
            }} />
          </div>
          <style>{`@keyframes slide { from{transform:translateX(-100%)} to{transform:translateX(350%)} }`}</style>
        </div>
      )}

      {/* Error */}
      {status === 'error' && (
        <div style={{
          marginTop: 10, padding: '8px 12px', background: '#450a0a',
          border: '1px solid #7f1d1d', borderRadius: 8, color: '#fca5a5', fontSize: 12,
        }}>
          ❌ {errorMsg}
        </div>
      )}

      {/* Results */}
      {status !== 'idle' && status !== 'loading' && result && (
        <div style={{ marginTop: 14 }}>
          {/* Metric cards */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
            <MetricCard
              label="Temps original"
              value={result.original_evac_time != null
                ? `${result.original_evac_time.toFixed(1)}s` : 'N/A'}
              sub="config. actuelle"
              color="#64748b"
            />
            <MetricCard
              label="Meilleur temps"
              value={result.best_evac_time != null
                ? `${result.best_evac_time.toFixed(1)}s` : 'N/A'}
              sub={result.improvement_seconds > 0
                ? `−${result.improvement_seconds.toFixed(1)}s (${result.improvement_pct}%)` : 'Pas d\'amélioration'}
              color={result.improvement_seconds > 0 ? '#4ade80' : '#94a3b8'}
            />
          </div>

          {/* Optimisation history chart */}
          <div style={{
            background: '#1e293b', borderRadius: 8, padding: '8px 10px', marginBottom: 10,
          }}>
            <div style={{ fontSize: 11, color: '#64748b', marginBottom: 2 }}>
              Convergence ({result.iterations_run} itérations)
            </div>
            <HistoryChart history={result.history} />
          </div>

          {/* Suggested exits */}
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 11, color: '#64748b', marginBottom: 6 }}>
              Configuration suggérée :
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {result.best_space.exits.map((ex, i) => (
                <ExitBadge key={i} exit={ex} />
              ))}
            </div>
          </div>

          {/* Suggestion text */}
          <div style={{
            background: '#172033', border: '1px solid #1e3a5f',
            borderRadius: 8, padding: '8px 12px', color: '#93c5fd',
            fontSize: 12, lineHeight: 1.5, marginBottom: 10,
          }}>
            💡 {result.suggestion}
          </div>

          {/* Apply button */}
          {status !== 'applied' && result.improvement_seconds > 0 && (
            <button
              onClick={handleApply}
              style={{
                width: '100%', padding: '9px 0', borderRadius: 8, border: 'none',
                cursor: 'pointer',
                background: 'linear-gradient(135deg, #065f46, #059669)',
                color: '#fff', fontWeight: 700, fontSize: 14,
              }}
            >
              ✅ Appliquer cette configuration
            </button>
          )}
          {status === 'applied' && (
            <div style={{
              textAlign: 'center', padding: '8px', color: '#4ade80',
              fontWeight: 700, fontSize: 13,
            }}>
              ✓ Configuration appliquée à l'espace
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function MetricCard({ label, value, sub, color }) {
  return (
    <div style={{
      flex: 1, background: '#1e293b', borderRadius: 8, padding: '8px 10px',
      border: `1px solid ${color}40`,
    }}>
      <div style={{ fontSize: 10, color: '#64748b', marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 800, color }}>{value}</div>
      <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 2 }}>{sub}</div>
    </div>
  )
}
