import React, { useState, useEffect, useRef, useCallback } from 'react'
import { borderExitToCoords } from '../App.jsx'

const SEVERITY_COLORS = {
  critical: '#e74c3c',
  high:     '#e67e22',
  medium:   '#f1c40f',
  low:      '#2ecc71',
}

// Agent type → display color
const TYPE_COLORS = {
  normal: null,      // use speed-based color
  panic:  '#f1c40f', // yellow
  slow:   '#e67e22', // orange
}

// Speed-based color (cyan → yellow → red) for normal agents
function speedColor(spd) {
  const t = Math.min(spd / (2 * 1.3), 1)
  const r = Math.round(46  + t * 200)
  const g = Math.round(196 - t * 100)
  const b = Math.round(182 - t * 140)
  return `rgb(${r},${g},${b})`
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function ResultsPanel({ results, space }) {
  const evacuationPct = Math.round((results.agents_evacuated / results.total_agents) * 100)
  const isNormalMode  = results.simulation_mode === 'normal'

  return (
    <div style={styles.container}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
        <h2 style={styles.title}>📊 Résultats de simulation</h2>
        <span style={{ ...styles.modeBadge, background: isNormalMode ? '#1a3a2a' : '#3a1a1a',
          border: `1px solid ${isNormalMode ? '#2ecc71' : '#e74c3c'}`,
          color: isNormalMode ? '#2ecc71' : '#e74c3c' }}>
          {isNormalMode ? '🚶 Flux normal' : '🚨 Évacuation'}
        </span>
      </div>

      {/* KPI Cards */}
      <div style={styles.kpiGrid}>
        <KpiCard
          label={isNormalMode ? 'Durée simulée' : "Temps d'évacuation"}
          value={isNormalMode
            ? `${(results.steps_completed * 0.1).toFixed(0)}s`
            : (results.evacuation_time_seconds ? `${results.evacuation_time_seconds.toFixed(1)}s` : 'N/A')}
          color="#e0c97a"
        />
        <KpiCard
          label={isNormalMode ? 'Passages (débit total)' : 'Agents évacués'}
          value={isNormalMode
            ? `${results.agents_evacuated} passages`
            : `${results.agents_evacuated}/${results.total_agents} (${evacuationPct}%)`}
          color="#2ecc71"
        />
        <KpiCard
          label="Densité max"
          value={`${results.max_density} p/m²`}
          color={results.max_density >= 4 ? '#e74c3c' : results.max_density >= 2.5 ? '#f1c40f' : '#2ecc71'}
        />
        <KpiCard
          label="Densité moyenne"
          value={`${results.mean_density} p/m²`}
          color="#3498db"
        />
      </div>

      {/* Animated simulation viewer */}
      {results.animation_frames?.length > 0 && (
        <SimulationViewer results={results} space={space} />
      )}

      {/* Evac curve */}
      {results.evac_curve?.length > 1 && (
        <EvacCurve curve={results.evac_curve} totalAgents={results.total_agents} />
      )}

      {/* Trace map (Phase 9) */}
      {results.trace_grid?.length > 0 && (
        <TraceMap grid={results.trace_grid} space={space} />
      )}

      {/* Config score */}
      <ConfigScore results={results} space={space} />

      {/* Per-exit stats */}
      {results.exit_stats?.length > 0 && (
        <ExitStatsPanel stats={results.exit_stats} />
      )}

      {/* Bottlenecks */}
      <div>
        <h3 style={styles.sectionTitle}>⚠️ Goulots détectés ({results.bottlenecks.length})</h3>
        {results.bottlenecks.length === 0 && (
          <p style={{ color: '#2ecc71', fontSize: 13 }}>✅ Aucun goulot critique détecté.</p>
        )}
        {results.bottlenecks.map((b, i) => (
          <div key={i} style={{ ...styles.bottleneckRow, borderLeft: `3px solid ${SEVERITY_COLORS[b.severity]}` }}>
            <span style={{ color: SEVERITY_COLORS[b.severity], fontWeight: 700, textTransform: 'uppercase', fontSize: 11 }}>
              {b.severity}
            </span>
            <span style={styles.bottleneckLabel}>{b.location}</span>
            <span style={styles.bottleneckDensity}>{b.peak_density} p/m²</span>
          </div>
        ))}
      </div>

      {/* Risk assessment */}
      <RiskAssessment results={results} />
    </div>
  )
}

// ─── Animated viewer ──────────────────────────────────────────────────────────
function SimulationViewer({ results, space }) {
  const frames = results.animation_frames
  const densityFrames = results.density_frames || []

  const [frameIdx, setFrameIdx] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [showHeatmap, setShowHeatmap] = useState(false)
  const [showAgents, setShowAgents] = useState(true)
  const [showLOS, setShowLOS] = useState(false)
  const [showTrace, setShowTrace] = useState(false)
  const intervalRef = useRef(null)

  const MAX_W = 560
  const scale = Math.min(MAX_W / space.width, 28)
  const canvasW = space.width * scale
  const canvasH = space.height * scale

  const currentFrame = frames[frameIdx] || frames[0]
  const densityFrameIdx = Math.floor(frameIdx * densityFrames.length / frames.length)
  const currentDensity = densityFrames[densityFrameIdx] || results.density_grid

  // Convert border-based exits to absolute coords for rendering
  const absExits = (space.exits || []).map(ex =>
    ex.wall ? borderExitToCoords(ex, space) : ex
  )

  const tick = useCallback(() => {
    setFrameIdx(prev => {
      if (prev >= frames.length - 1) {
        return 0   // loop back to start
      }
      return prev + 1
    })
  }, [frames.length])

  useEffect(() => {
    if (playing) {
      intervalRef.current = setInterval(tick, 80 / speed)
    } else {
      clearInterval(intervalRef.current)
    }
    return () => clearInterval(intervalRef.current)
  }, [playing, speed, tick])

  // Reset + autoplay when results change
  useEffect(() => {
    setFrameIdx(0)
    setPlaying(true)
  }, [results])

  const totalEvacuated = currentFrame
    ? currentFrame.active.filter(a => !a).length
    : 0

  return (
    <div style={styles.viewerContainer}>
      <div style={styles.viewerHeader}>
        <h3 style={styles.sectionTitle}>🎬 Replay de simulation</h3>
        <div style={styles.viewerToggles}>
          <ToggleBtn active={showAgents}  onClick={() => setShowAgents(v => !v)}>👤 Agents</ToggleBtn>
          <ToggleBtn active={showHeatmap} onClick={() => setShowHeatmap(v => !v)}>🔥 Densité</ToggleBtn>
          <ToggleBtn active={showLOS}     onClick={() => setShowLOS(v => !v)}>🟩 LOS</ToggleBtn>
          {results.trace_grid?.length > 0 && (
            <ToggleBtn active={showTrace} onClick={() => setShowTrace(v => !v)}>🔵 Traces</ToggleBtn>
          )}
        </div>
      </div>

      {/* Canvas */}
      <div style={{ position: 'relative', width: canvasW, margin: '0 auto' }}>
        <svg width={canvasW} height={canvasH} style={styles.viewerSvg}>
          {/* Background */}
          <rect x={0} y={0} width={canvasW} height={canvasH} fill="#12122a" />
          {/* Floor fill */}
          <rect x={1} y={1} width={canvasW - 2} height={canvasH - 2} fill="#1a1a35" />

          {/* Heatmap overlay */}
          {showHeatmap && currentDensity && (
            <HeatmapOverlay grid={currentDensity} canvasW={canvasW} canvasH={canvasH} />
          )}

          {/* LOS overlay (ISO 13837 Level of Service) */}
          {showLOS && currentDensity && (
            <LOSOverlay grid={currentDensity} canvasW={canvasW} canvasH={canvasH} />
          )}

          {/* Trace overlay (Phase 9) */}
          {showTrace && results.trace_grid?.length > 0 && (
            <TraceOverlay grid={results.trace_grid} canvasW={canvasW} canvasH={canvasH} />
          )}

          {/* Spawn zone */}
          {space.spawn_area && (
            <rect
              x={space.spawn_area.x * scale} y={space.spawn_area.y * scale}
              width={space.spawn_area.width * scale} height={space.spawn_area.height * scale}
              fill="#3498db0d" stroke="#3498db44" strokeWidth={1} strokeDasharray="4 3"
            />
          )}

          {/* Room boundary with exit gaps */}
          <ViewerWalls space={space} absExits={absExits} scale={scale} canvasW={canvasW} canvasH={canvasH} />

          {/* Interior walls */}
          {space.walls.map((wall, i) => (
            <line key={i}
              x1={wall.x1 * scale} y1={wall.y1 * scale}
              x2={wall.x2 * scale} y2={wall.y2 * scale}
              stroke="#8888ee" strokeWidth={3} strokeLinecap="round" />
          ))}

          {/* Exit markers */}
          {absExits.map((exit, i) => {
            const orig = space.exits[i]
            const isHoriz = orig?.wall === 'top' || orig?.wall === 'bottom'
            const ex = exit.x * scale
            const ey = exit.y * scale
            const ew = exit.width * scale
            // Push label inward (never outside SVG)
            const wall = orig?.wall
            const lx = wall === 'right'  ? ex - 6  : wall === 'left' ? ex + 6  : ex
            const ly = wall === 'bottom' ? ey - 10 : wall === 'top'  ? ey + 10 : ey
            const anchor = isHoriz ? 'middle' : (wall === 'right' ? 'end' : 'start')
            return (
              <g key={i}>
                <rect
                  x={isHoriz ? ex - ew / 2 : ex - 3}
                  y={isHoriz ? ey - 3 : ey - ew / 2}
                  width={isHoriz ? ew : 6}
                  height={isHoriz ? 6 : ew}
                  fill="#2ecc71" opacity={0.9} rx={2}
                />
                <text x={lx} y={ly}
                  fill="#2ecc71" fontSize={9} textAnchor={anchor}
                  dominantBaseline="middle">
                  {exit.label}
                </text>
              </g>
            )
          })}

          {/* Agents */}
          {showAgents && currentFrame && currentFrame.positions.map((pos, i) => {
            if (!currentFrame.active[i]) return null
            const agType = currentFrame.agent_types?.[i] ?? 'normal'
            const spd    = currentFrame.speeds?.[i] ?? 0
            const color  = TYPE_COLORS[agType] ?? speedColor(spd)
            return (
              <circle key={i}
                cx={pos[0] * scale} cy={pos[1] * scale}
                r={Math.max(3, (agType === 'slow' ? 0.32 : 0.28) * scale)}
                fill={color}
                stroke="rgba(0,0,0,0.3)"
                strokeWidth={0.5}
                opacity={0.92}
              />
            )
          })}
        </svg>

        {/* Frame info badge */}
        <div style={styles.frameBadge}>
          t = {currentFrame?.t?.toFixed(1)}s &nbsp;|&nbsp;
          {currentFrame ? currentFrame.active.filter(Boolean).length : 0} / {results.total_agents} actifs
        </div>
      </div>

      {/* Legends */}
      <div style={styles.speedLegend}>
        <span style={{ color: '#2ec4b6', fontSize: 10 }}>● Lent</span>
        <div style={styles.speedGradient} />
        <span style={{ color: '#e74c3c', fontSize: 10 }}>● Rapide</span>
        <span style={{ color: '#555', fontSize: 10, marginLeft: 6 }}>|</span>
        <span style={{ color: '#f1c40f', fontSize: 10, marginLeft: 6 }}>● Panique</span>
        <span style={{ color: '#e67e22', fontSize: 10, marginLeft: 6 }}>● PMR</span>
        <span style={{ color: '#555', fontSize: 10, marginLeft: 'auto' }}>🔄 en boucle</span>
      </div>

      {/* LOS legend (only when LOS overlay active) */}
      {showLOS && <LOSLegend />}

      {/* Trace legend (only when trace overlay active) */}
      {showTrace && results.trace_grid?.length > 0 && <TraceLegend />}

      {/* Controls */}
      <div style={styles.playerBar}>
        <button style={styles.playBtn} onClick={() => {
          if (frameIdx >= frames.length - 1) setFrameIdx(0)
          setPlaying(p => !p)
        }}>
          {playing ? '⏸' : '▶'}
        </button>

        <button style={styles.iconBtn} onClick={() => { setFrameIdx(0); setPlaying(false) }}>⏮</button>

        <input
          type="range" min={0} max={frames.length - 1} value={frameIdx}
          onChange={e => { setFrameIdx(+e.target.value); setPlaying(false) }}
          style={styles.slider}
        />

        <button style={styles.iconBtn} onClick={() => setFrameIdx(frames.length - 1)}>⏭</button>

        <select
          value={speed}
          onChange={e => setSpeed(+e.target.value)}
          style={styles.speedSelect}
        >
          <option value={0.5}>0.5×</option>
          <option value={1}>1×</option>
          <option value={2}>2×</option>
          <option value={4}>4×</option>
        </select>
      </div>

      {/* Progress bar */}
      <div style={styles.progressBg}>
        <div style={{ ...styles.progressFill, width: `${(frameIdx / (frames.length - 1)) * 100}%` }} />
      </div>
    </div>
  )
}

// ─── Evacuation curve (SVG inline line chart) ────────────────────────────────
function EvacCurve({ curve, totalAgents }) {
  const W = 520, H = 140, PAD = { top: 14, right: 16, bottom: 32, left: 38 }
  const chartW = W - PAD.left - PAD.right
  const chartH = H - PAD.top  - PAD.bottom

  const maxT = curve[curve.length - 1][0]
  const maxN = totalAgents

  const px = t => PAD.left + (t / maxT) * chartW
  const py = n => PAD.top  + chartH - (n / maxN) * chartH

  // Build SVG polyline points
  const pts = curve.map(([t, n]) => `${px(t).toFixed(1)},${py(n).toFixed(1)}`).join(' ')

  // 90% line reference
  const t90 = curve.find(([, n]) => n <= maxN * 0.1)?.[0]
  const t50 = curve.find(([, n]) => n <= maxN * 0.5)?.[0]

  // X axis ticks (5 evenly spaced)
  const xTicks = Array.from({ length: 6 }, (_, i) => (maxT * i) / 5)
  // Y axis ticks (0, 25%, 50%, 75%, 100%)
  const yTicks = [0, 0.25, 0.5, 0.75, 1.0].map(f => Math.round(f * maxN))

  return (
    <div style={{ background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 10, padding: '14px 16px' }}>
      <h3 style={{ ...styles.sectionTitle, marginBottom: 6 }}>📉 Courbe d'évacuation</h3>
      <div style={{ fontSize: 11, color: '#666', marginBottom: 8 }}>
        Agents restants dans l'espace au fil du temps
        {t90 && <span style={{ color: '#2ecc71', marginLeft: 8 }}>· 90% évacués à {t90.toFixed(1)}s</span>}
        {t50 && <span style={{ color: '#f1c40f', marginLeft: 8 }}>· 50% à {t50.toFixed(1)}s</span>}
      </div>
      <svg width={W} height={H} style={{ display: 'block', maxWidth: '100%' }}>
        {/* Background */}
        <rect x={PAD.left} y={PAD.top} width={chartW} height={chartH} fill="#11112a" rx={4} />

        {/* Grid lines Y */}
        {yTicks.map(n => (
          <g key={n}>
            <line x1={PAD.left} y1={py(n)} x2={PAD.left + chartW} y2={py(n)}
              stroke="#ffffff0a" strokeWidth={1} />
            <text x={PAD.left - 5} y={py(n)} fill="#555" fontSize={9}
              textAnchor="end" dominantBaseline="middle">{n}</text>
          </g>
        ))}

        {/* Grid lines X */}
        {xTicks.map(t => (
          <g key={t}>
            <line x1={px(t)} y1={PAD.top} x2={px(t)} y2={PAD.top + chartH}
              stroke="#ffffff0a" strokeWidth={1} />
            <text x={px(t)} y={PAD.top + chartH + 14} fill="#555" fontSize={9}
              textAnchor="middle">{t.toFixed(0)}s</text>
          </g>
        ))}

        {/* 50% reference dashed */}
        {t50 && (
          <line x1={px(t50)} y1={PAD.top} x2={px(t50)} y2={PAD.top + chartH}
            stroke="#f1c40f44" strokeWidth={1} strokeDasharray="4 3" />
        )}
        {/* 90% reference dashed */}
        {t90 && (
          <line x1={px(t90)} y1={PAD.top} x2={px(t90)} y2={PAD.top + chartH}
            stroke="#2ecc7144" strokeWidth={1} strokeDasharray="4 3" />
        )}

        {/* Area fill */}
        <polyline
          points={`${PAD.left},${PAD.top + chartH} ${pts} ${PAD.left + chartW},${PAD.top + chartH}`}
          fill="#e0c97a18" stroke="none" />

        {/* Line */}
        <polyline points={pts}
          fill="none" stroke="#e0c97a" strokeWidth={2} strokeLinejoin="round" />

        {/* Axis labels */}
        <text x={PAD.left - 28} y={PAD.top + chartH / 2} fill="#555" fontSize={9}
          transform={`rotate(-90, ${PAD.left - 28}, ${PAD.top + chartH / 2})`}
          textAnchor="middle">Agents restants</text>
        <text x={PAD.left + chartW / 2} y={H - 2} fill="#555" fontSize={9}
          textAnchor="middle">Temps (s)</text>
      </svg>
    </div>
  )
}

// ─── Configuration score ──────────────────────────────────────────────────────
function ConfigScore({ results, space }) {
  let score = 100
  const penalties = []

  // Declare isNormalMode first — used throughout this function
  const isNormalMode = results.simulation_mode === 'normal'

  // Max density penalty
  if (results.max_density >= 6) {
    score -= 30; penalties.push({ txt: 'Densité critique (≥6 p/m²)', pts: -30, color: '#e74c3c' })
  } else if (results.max_density >= 4) {
    score -= 15; penalties.push({ txt: 'Densité élevée (≥4 p/m²)', pts: -15, color: '#e67e22' })
  } else if (results.max_density >= 2.5) {
    score -= 5;  penalties.push({ txt: 'Densité modérée (≥2.5 p/m²)', pts: -5, color: '#f1c40f' })
  }

  // Evacuation time penalty (evacuation mode only)
  const evT = results.evacuation_time_seconds || 0
  if (!isNormalMode) {
    if (evT > 300) {
      score -= 25; penalties.push({ txt: `Évacuation très lente (${evT.toFixed(0)}s > 300s)`, pts: -25, color: '#e74c3c' })
    } else if (evT > 180) {
      score -= 15; penalties.push({ txt: `Évacuation lente (${evT.toFixed(0)}s > 180s)`, pts: -15, color: '#e67e22' })
    } else if (evT > 90) {
      score -= 5;  penalties.push({ txt: `Évacuation acceptable (${evT.toFixed(0)}s)`, pts: -5, color: '#f1c40f' })
    }
  }

  // Bottleneck penalty
  const critBN = results.bottlenecks?.filter(b => b.severity === 'critical').length || 0
  const highBN = results.bottlenecks?.filter(b => b.severity === 'high').length || 0
  if (critBN > 0) {
    score -= critBN * 10
    penalties.push({ txt: `${critBN} goulot(s) critique(s)`, pts: -(critBN * 10), color: '#e74c3c' })
  }
  if (highBN > 0) {
    score -= highBN * 5
    penalties.push({ txt: `${highBN} goulot(s) élevé(s)`, pts: -(highBN * 5), color: '#e67e22' })
  }

  // Exit imbalance penalty
  if (results.exit_stats?.length > 1) {
    const utils = results.exit_stats.map(s => s.utilization_pct)
    const imbalance = Math.max(...utils) - Math.min(...utils)
    if (imbalance > 60) {
      score -= 10; penalties.push({ txt: `Déséquilibre des sorties (${imbalance.toFixed(0)}%)`, pts: -10, color: '#e67e22' })
    } else if (imbalance > 40) {
      score -= 5;  penalties.push({ txt: `Déséquilibre modéré (${imbalance.toFixed(0)}%)`, pts: -5, color: '#f1c40f' })
    }
  }

  // Incomplete evacuation (evacuation mode only)
  const pctEvac = results.agents_evacuated / results.total_agents
  if (!isNormalMode && pctEvac < 0.9) {
    score -= 20; penalties.push({ txt: `Évacuation incomplète (${(pctEvac*100).toFixed(0)}%)`, pts: -20, color: '#e74c3c' })
  }

  score = Math.max(0, score)
  const grade = score >= 85 ? { label: 'A — Excellent', color: '#2ecc71' }
              : score >= 70 ? { label: 'B — Bon',       color: '#a8e063' }
              : score >= 55 ? { label: 'C — Acceptable', color: '#f1c40f' }
              : score >= 35 ? { label: 'D — Insuffisant', color: '#e67e22' }
              : { label: 'F — Dangereux', color: '#e74c3c' }

  const arc = (r, pct) => {
    const angle = pct * 2 * Math.PI - Math.PI / 2
    const x = 40 + r * Math.cos(angle)
    const y = 40 + r * Math.sin(angle)
    const large = pct > 0.5 ? 1 : 0
    if (pct >= 0.999) return `M40,${40-r} A${r},${r} 0 1,1 ${39.999},${40-r}`
    return `M40,${40-r} A${r},${r} 0 ${large},1 ${x.toFixed(2)},${y.toFixed(2)}`
  }

  return (
    <div style={{ background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 10, padding: '14px 16px' }}>
      <h3 style={{ ...styles.sectionTitle, marginBottom: 10 }}>🏅 Score de configuration</h3>
      <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>
        {/* Radial gauge */}
        <svg width={80} height={80} style={{ flexShrink: 0 }}>
          <circle cx={40} cy={40} r={32} fill="none" stroke="#2a2a4a" strokeWidth={8} />
          <path d={arc(32, score / 100)} fill="none"
            stroke={grade.color} strokeWidth={8} strokeLinecap="round" />
          <text x={40} y={38} textAnchor="middle" fontSize={18} fontWeight={700}
            fill={grade.color}>{score}</text>
          <text x={40} y={53} textAnchor="middle" fontSize={9} fill="#666">/100</text>
        </svg>
        {/* Grade and penalties */}
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: grade.color, marginBottom: 8 }}>
            {grade.label}
          </div>
          {penalties.length === 0
            ? <div style={{ fontSize: 12, color: '#2ecc71' }}>✅ Configuration optimale — aucune pénalité.</div>
            : penalties.map((p, i) => (
              <div key={i} style={{ fontSize: 11, color: p.color, marginBottom: 3 }}>
                {p.pts} pts · {p.txt}
              </div>
            ))
          }
        </div>
      </div>
    </div>
  )
}

// ─── Room boundary with exit gaps ────────────────────────────────────────────
function ViewerWalls({ space, absExits, scale, canvasW, canvasH }) {
  const W = space.width
  const H = space.height
  const stroke = '#6a6aaa'
  const sw = 3

  // Build segments for each wall, leaving gaps for exits
  const segmentsForWall = (wallId) => {
    const exits = (space.exits || []).filter(e => e.wall === wallId)
    const wallLen = (wallId === 'top' || wallId === 'bottom') ? W : H
    const gaps = exits.map(e => [e.offset - e.width / 2, e.offset + e.width / 2])
    const segs = []
    let cursor = 0
    gaps.sort((a, b) => a[0] - b[0]).forEach(([s, e]) => {
      if (cursor < s) segs.push([cursor, Math.min(s, wallLen)])
      cursor = Math.max(cursor, e)
    })
    if (cursor < wallLen) segs.push([cursor, wallLen])
    return segs
  }

  const topSegs    = segmentsForWall('top')
  const bottomSegs = segmentsForWall('bottom')
  const leftSegs   = segmentsForWall('left')
  const rightSegs  = segmentsForWall('right')

  return (
    <g>
      {topSegs.map(([a, b], i) => (
        <line key={`t${i}`} x1={a * scale} y1={0} x2={b * scale} y2={0} stroke={stroke} strokeWidth={sw} />
      ))}
      {bottomSegs.map(([a, b], i) => (
        <line key={`bo${i}`} x1={a * scale} y1={canvasH} x2={b * scale} y2={canvasH} stroke={stroke} strokeWidth={sw} />
      ))}
      {leftSegs.map(([a, b], i) => (
        <line key={`l${i}`} x1={0} y1={a * scale} x2={0} y2={b * scale} stroke={stroke} strokeWidth={sw} />
      ))}
      {rightSegs.map(([a, b], i) => (
        <line key={`r${i}`} x1={canvasW} y1={a * scale} x2={canvasW} y2={b * scale} stroke={stroke} strokeWidth={sw} />
      ))}
    </g>
  )
}

// ─── Heatmap overlay ──────────────────────────────────────────────────────────
function HeatmapOverlay({ grid, canvasW, canvasH }) {
  const rows = grid.length
  const cols = grid[0]?.length || 0
  const cellW = canvasW / cols
  const cellH = canvasH / rows

  const densityColor = (d) => {
    const t = Math.min(d / 6, 1)
    const r = Math.round(20 + t * 220)
    const g = Math.round(180 - t * 170)
    const b = Math.round(60 - t * 55)
    return `rgb(${r},${g},${b})`
  }

  return (
    <g>
      {grid.map((row, ri) =>
        row.map((val, ci) => (
          val > 0.05 && <rect key={`${ri}-${ci}`}
            x={ci * cellW} y={ri * cellH}
            width={cellW} height={cellH}
            fill={densityColor(val)}
            opacity={Math.min(0.75, val / 4)}
          />
        ))
      )}
    </g>
  )
}

// ─── LOS overlay (ISO 13837 Level of Service) ─────────────────────────────────
// LOS grades based on pedestrian density (persons/m²)
const LOS_LEVELS = [
  { max: 0.5, color: '#1a6b3c', label: 'A', desc: 'Libre (≤0.5 p/m²)' },  // deep green
  { max: 1.0, color: '#2ecc71', label: 'B', desc: 'Fluide (≤1 p/m²)' },   // green
  { max: 2.0, color: '#a8e063', label: 'C', desc: 'Normal (≤2 p/m²)' },   // lime
  { max: 3.0, color: '#f1c40f', label: 'D', desc: 'Restreint (≤3 p/m²)' },// yellow
  { max: 4.5, color: '#e67e22', label: 'E', desc: 'Critique (≤4.5 p/m²)' },// orange
  { max: Infinity, color: '#c0392b', label: 'F', desc: 'Dangereux (>4.5 p/m²)' }, // red
]

function losColor(density) {
  for (const lvl of LOS_LEVELS) {
    if (density <= lvl.max) return lvl.color
  }
  return LOS_LEVELS[LOS_LEVELS.length - 1].color
}

function LOSOverlay({ grid, canvasW, canvasH }) {
  const rows = grid.length
  const cols = grid[0]?.length || 0
  if (rows === 0 || cols === 0) return null
  const cellW = canvasW / cols
  const cellH = canvasH / rows

  return (
    <g>
      {grid.map((row, ri) =>
        row.map((val, ci) => {
          if (val < 0.05) return null
          const color = losColor(val)
          // Opacity scales with density but stays readable
          const opacity = Math.min(0.82, 0.3 + val / 6 * 0.52)
          return (
            <rect key={`${ri}-${ci}`}
              x={ci * cellW} y={ri * cellH}
              width={cellW + 0.5} height={cellH + 0.5}
              fill={color}
              opacity={opacity}
            />
          )
        })
      )}
    </g>
  )
}

// LOS legend strip shown below the viewer
function LOSLegend() {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 0,
      background: '#11112a', borderRadius: 6, overflow: 'hidden',
      border: '1px solid #2a2a4a', fontSize: 10,
    }}>
      {LOS_LEVELS.map(lvl => (
        <div key={lvl.label} style={{
          flex: 1, background: lvl.color + 'cc',
          padding: '4px 2px', textAlign: 'center',
          color: lvl.label <= 'C' ? '#001a0a' : '#fff',
          fontWeight: 700, lineHeight: 1.3,
        }}>
          <div style={{ fontSize: 11 }}>{lvl.label}</div>
          <div style={{ fontSize: 9, opacity: 0.85, fontWeight: 400 }}>
            {lvl.desc.split('(')[1]?.replace(')', '') ?? ''}
          </div>
        </div>
      ))}
    </div>
  )
}

// ─── Trace map colormap ───────────────────────────────────────────────────────
// v in [0,1]: 0 → transparent, low → navy, mid → blue, high → cyan, top → white
function traceColor(v) {
  if (v < 0.01) return null
  if (v < 0.15) {
    const a = (v / 0.15) * 0.55
    return `rgba(13,27,74,${a.toFixed(2)})`       // deep navy
  }
  if (v < 0.40) {
    const t = (v - 0.15) / 0.25
    const a = 0.55 + t * 0.2
    const g = Math.round(50 + t * 80)
    return `rgba(10,${g},200,${a.toFixed(2)})`    // navy → blue
  }
  if (v < 0.70) {
    const t = (v - 0.40) / 0.30
    const r = Math.round(t * 0)
    const g = Math.round(100 + t * 112)
    const b = Math.round(200 + t * 55)
    const a = 0.75 + t * 0.10
    return `rgba(${r},${g},${b},${a.toFixed(2)})` // blue → cyan
  }
  // cyan → white
  const t = (v - 0.70) / 0.30
  const rgb = Math.round(0 + t * 255)
  const g   = Math.round(212 + t * 43)
  const b   = Math.round(255)
  return `rgba(${rgb},${g},${b},0.92)`            // cyan → white-hot
}

// SVG overlay for the animated viewer
function TraceOverlay({ grid, canvasW, canvasH }) {
  const rows = grid.length
  const cols = grid[0]?.length || 0
  if (rows === 0 || cols === 0) return null
  const cellW = canvasW / cols
  const cellH = canvasH / rows

  return (
    <g>
      {grid.map((row, ri) =>
        row.map((val, ci) => {
          const color = traceColor(val)
          if (!color) return null
          return (
            <rect key={`${ri}-${ci}`}
              x={ci * cellW} y={ri * cellH}
              width={cellW + 0.5} height={cellH + 0.5}
              fill={color}
            />
          )
        })
      )}
    </g>
  )
}

// Legend strip for the trace overlay
function TraceLegend() {
  const stops = [
    { color: 'rgba(13,27,74,0.5)',   label: 'Rare' },
    { color: 'rgba(10,90,200,0.7)',  label: 'Faible' },
    { color: 'rgba(0,180,240,0.85)', label: 'Modéré' },
    { color: 'rgba(100,230,255,0.92)',label: 'Élevé' },
    { color: 'rgba(255,255,255,0.92)',label: 'Corridor' },
  ]
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 0, background: '#11112a', borderRadius: 6, overflow: 'hidden', border: '1px solid #2a2a4a', fontSize: 10 }}>
      {stops.map((s, i) => (
        <div key={i} style={{ flex: 1, background: s.color, padding: '4px 2px', textAlign: 'center', color: i < 2 ? '#aac' : '#001a2a', fontWeight: 600, lineHeight: 1.3 }}>
          {s.label}
        </div>
      ))}
    </div>
  )
}

// ─── Standalone trace map section ─────────────────────────────────────────────
function TraceMap({ grid, space }) {
  const W = 520, H = Math.round(520 * space.height / space.width)
  const rows = grid.length
  const cols = grid[0]?.length || 0
  const cellW = W / cols
  const cellH = H / rows

  // Find the single hottest cell as "main corridor" annotation
  let hotRow = 0, hotCol = 0, hotVal = 0
  grid.forEach((row, ri) => row.forEach((v, ci) => {
    if (v > hotVal) { hotVal = v; hotRow = ri; hotCol = ci }
  }))

  // Count cells at various thresholds
  const totalCells = rows * cols
  const activeCells  = grid.flat().filter(v => v > 0.01).length
  const corridorCells = grid.flat().filter(v => v > 0.60).length

  return (
    <div style={{ background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 10, padding: '14px 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <h3 style={{ ...styles.sectionTitle, margin: 0 }}>🗺️ Carte de trajectoires</h3>
        <div style={{ display: 'flex', gap: 16, fontSize: 11, color: '#888' }}>
          <span>📍 Zones actives: <strong style={{ color: '#ccc' }}>{((activeCells / totalCells) * 100).toFixed(0)}%</strong></span>
          <span>🔵 Corridors: <strong style={{ color: '#00d4ff' }}>{((corridorCells / totalCells) * 100).toFixed(1)}%</strong></span>
        </div>
      </div>
      <div style={{ fontSize: 11, color: '#666', marginBottom: 8 }}>
        Superposition de toutes les positions d'agents à chaque pas de temps — révèle les corridors naturels et les zones mortes.
      </div>

      <div style={{ position: 'relative', width: W, margin: '0 auto' }}>
        <svg width={W} height={H} style={{ border: '1px solid #2a2a4a', borderRadius: 6, display: 'block' }}>
          {/* Dark background */}
          <rect x={0} y={0} width={W} height={H} fill="#060614" />

          {/* Trace cells */}
          {grid.map((row, ri) =>
            row.map((val, ci) => {
              const color = traceColor(val)
              if (!color) return null
              return (
                <rect key={`${ri}-${ci}`}
                  x={ci * cellW} y={ri * cellH}
                  width={cellW + 0.5} height={cellH + 0.5}
                  fill={color}
                />
              )
            })
          )}

          {/* Room boundary */}
          <rect x={0} y={0} width={W} height={H} fill="none" stroke="#6a6aaa" strokeWidth={2} />

          {/* Hottest-spot annotation */}
          {hotVal > 0.5 && (() => {
            const cx = (hotCol + 0.5) * cellW
            const cy = (hotRow + 0.5) * cellH
            const labelX = cx > W * 0.6 ? cx - 6 : cx + 6
            const anchor = cx > W * 0.6 ? 'end' : 'start'
            return (
              <g>
                <circle cx={cx} cy={cy} r={6} fill="none" stroke="#ffffff" strokeWidth={1.5} opacity={0.8} />
                <circle cx={cx} cy={cy} r={2} fill="#ffffff" opacity={0.9} />
                <text x={labelX} y={cy - 8} fill="#ffffff" fontSize={9} textAnchor={anchor} opacity={0.85}>
                  Corridor principal
                </text>
              </g>
            )
          })()}
        </svg>
      </div>

      {/* Color scale legend */}
      <div style={{ marginTop: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <span style={{ fontSize: 10, color: '#666', width: 60 }}>Passages →</span>
          <div style={{
            flex: 1, height: 8, borderRadius: 4,
            background: 'linear-gradient(to right, rgba(13,27,74,0.5), rgba(10,90,200,0.7), rgba(0,180,240,0.85), rgba(100,230,255,0.92), rgba(255,255,255,0.95))',
            border: '1px solid #2a2a4a',
          }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#555', marginLeft: 68 }}>
          <span>Rare</span><span>Faible</span><span>Modéré</span><span>Élevé</span><span>Corridor</span>
        </div>
      </div>
    </div>
  )
}

// ─── Per-exit statistics ──────────────────────────────────────────────────────
function ExitStatsPanel({ stats }) {
  const maxFlow = Math.max(...stats.map(s => s.flow_rate), 0.01)

  return (
    <div>
      <h3 style={styles.sectionTitle}>🚪 Performance par sortie</h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {stats.map((s, i) => (
          <div key={i} style={styles.exitStatRow}>
            <div style={styles.exitStatHeader}>
              <span style={styles.exitStatLabel}>{s.label}</span>
              <span style={styles.exitStatBadge}>{s.agents_count} agents</span>
            </div>

            {/* Utilisation bar */}
            <div style={styles.exitStatBarBg}>
              <div style={{
                ...styles.exitStatBarFill,
                width: `${s.utilization_pct}%`,
                background: s.utilization_pct > 60 ? '#2ecc71'
                          : s.utilization_pct > 25 ? '#f1c40f' : '#e74c3c',
              }} />
            </div>

            <div style={styles.exitStatMeta}>
              <span>🔢 {s.utilization_pct.toFixed(0)}% des évacués</span>
              <span>⚡ {s.flow_rate.toFixed(2)} pers/s</span>
              <span>⏱ moy {s.avg_time.toFixed(1)}s</span>
            </div>
          </div>
        ))}
      </div>
      {/* Optimization hint */}
      {stats.length > 1 && (() => {
        const sorted = [...stats].sort((a, b) => b.utilization_pct - a.utilization_pct)
        const max = sorted[0], min = sorted[sorted.length - 1]
        if (max.utilization_pct - min.utilization_pct > 40) {
          return (
            <div style={styles.optimHint}>
              💡 <strong>{min.label}</strong> est sous-utilisée ({min.utilization_pct.toFixed(0)}%).
              Essaie de la déplacer pour équilibrer les flux.
            </div>
          )
        }
        return null
      })()}
    </div>
  )
}

// ─── Shared helpers ───────────────────────────────────────────────────────────
function KpiCard({ label, value, color }) {
  return (
    <div style={styles.kpiCard}>
      <div style={{ ...styles.kpiValue, color }}>{value}</div>
      <div style={styles.kpiLabel}>{label}</div>
    </div>
  )
}

function ToggleBtn({ active, onClick, children }) {
  return (
    <button onClick={onClick} style={{ ...styles.toggleBtn, ...(active ? styles.toggleBtnOn : {}) }}>
      {children}
    </button>
  )
}

function RiskAssessment({ results }) {
  const risks = []
  if (results.max_density >= 6)
    risks.push({ level: 'CRITIQUE', msg: 'Densité dépasse 6 p/m² — risque d\'écrasement. Réduire immédiatement la capacité.' })
  else if (results.max_density >= 4)
    risks.push({ level: 'ÉLEVÉ', msg: 'Densité supérieure à 4 p/m² — inconfortable et potentiellement dangereux. Envisager des sorties supplémentaires.' })
  if (results.agents_evacuated < results.total_agents * 0.9)
    risks.push({ level: 'ÉLEVÉ', msg: `Seulement ${results.agents_evacuated} sur ${results.total_agents} agents évacués — certaines sorties pourraient être bloquées.` })
  if (results.evacuation_time_seconds > 300)
    risks.push({ level: 'MOYEN', msg: `L'évacuation prend ${Math.round(results.evacuation_time_seconds)}s — élargir les sorties ou en ajouter de nouvelles.` })

  if (risks.length === 0) return (
    <div style={{ background: '#0d2b1a', border: '1px solid #1a5c34', borderRadius: 8, padding: 12 }}>
      <p style={{ color: '#2ecc71', fontSize: 13, margin: 0 }}>✅ Aucun risque critique détecté pour cette configuration.</p>
    </div>
  )

  return (
    <div>
      <h3 style={styles.sectionTitle}>🛡️ Évaluation des risques</h3>
      {risks.map((r, i) => (
        <div key={i} style={{ ...styles.riskRow, background: r.level === 'CRITICAL' ? '#2a0a0a' : '#2a1a0a', borderLeft: `3px solid ${r.level === 'CRITICAL' ? '#e74c3c' : '#f1c40f'}` }}>
          <strong style={{ color: r.level === 'CRITICAL' ? '#e74c3c' : '#f1c40f', fontSize: 11 }}>{r.level}: </strong>
          <span style={{ color: '#ccc', fontSize: 13 }}>{r.msg}</span>
        </div>
      ))}
    </div>
  )
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = {
  container: { display: 'flex', flexDirection: 'column', gap: 24 },
  title: { fontSize: 18, fontWeight: 700, color: '#e0c97a', margin: 0 },
  modeBadge: { fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 4 },
  kpiGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 },
  kpiCard: { background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 8, padding: '12px 16px' },
  kpiValue: { fontSize: 20, fontWeight: 700, marginBottom: 4 },
  kpiLabel: { fontSize: 12, color: '#888' },
  sectionTitle: { fontSize: 14, fontWeight: 600, color: '#ccc', marginBottom: 10, margin: '0 0 10px' },
  bottleneckRow: { display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', background: '#1a1a2e', borderRadius: 4, marginBottom: 6 },
  bottleneckLabel: { flex: 1, fontSize: 13, color: '#ccc' },
  bottleneckDensity: { fontSize: 13, color: '#888' },
  riskRow: { borderRadius: 6, padding: '10px 14px', marginBottom: 8 },
  // exit stats
  exitStatRow:    { background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 8, padding: '10px 12px' },
  exitStatHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  exitStatLabel:  { fontSize: 13, color: '#ccc', fontWeight: 600 },
  exitStatBadge:  { fontSize: 11, color: '#888', background: '#252540', padding: '2px 6px', borderRadius: 3 },
  exitStatBarBg:  { height: 6, background: '#2a2a4a', borderRadius: 3, marginBottom: 6 },
  exitStatBarFill:{ height: '100%', borderRadius: 3, transition: 'width 0.4s' },
  exitStatMeta:   { display: 'flex', gap: 12, fontSize: 11, color: '#666' },
  optimHint:      { marginTop: 8, fontSize: 12, color: '#e0c97a', background: '#1e1a0a', border: '1px solid #4a3a0a', borderRadius: 6, padding: '8px 12px' },

  // Viewer
  viewerContainer: { background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 10, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 },
  viewerHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  viewerToggles: { display: 'flex', gap: 6 },
  viewerSvg: { border: '1px solid #2a2a4a', borderRadius: 6, display: 'block' },
  frameBadge: { position: 'absolute', bottom: 6, right: 8, fontSize: 10, color: '#ffffff88', background: '#00000055', padding: '2px 6px', borderRadius: 4, pointerEvents: 'none' },
  playerBar: { display: 'flex', alignItems: 'center', gap: 8 },
  playBtn: { width: 36, height: 36, borderRadius: '50%', background: '#e0c97a', border: 'none', color: '#0f0f0f', fontSize: 16, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  iconBtn: { background: 'none', border: '1px solid #333', borderRadius: 4, color: '#888', cursor: 'pointer', padding: '4px 8px', fontSize: 14 },
  slider: { flex: 1, accentColor: '#e0c97a' },
  speedSelect: { background: '#222', border: '1px solid #444', color: '#aaa', borderRadius: 4, padding: '3px 6px', fontSize: 12 },
  progressBg: { height: 3, background: '#2a2a4a', borderRadius: 2, overflow: 'hidden' },
  progressFill: { height: '100%', background: '#e0c97a', transition: 'width 0.08s linear', borderRadius: 2 },
  toggleBtn: { padding: '4px 10px', fontSize: 11, border: '1px solid #333', borderRadius: 4, background: '#222', color: '#666', cursor: 'pointer' },
  toggleBtnOn: { background: '#2a2a4a', border: '1px solid #e0c97a', color: '#e0c97a' },
  speedLegend: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 },
  speedGradient: { flex: 1, height: 4, borderRadius: 2, background: 'linear-gradient(to right, #2ec4b6, #e0c97a, #e74c3c)' },
}
