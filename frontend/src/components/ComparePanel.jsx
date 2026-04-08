/**
 * ComparePanel — compare deux simulations A vs B côte à côte
 */
import React from 'react'

const METRICS = [
  {
    key: 'evacuation_time_seconds',
    label: "Temps d'évacuation",
    unit: 's',
    format: v => v?.toFixed(1) ?? 'N/A',
    better: 'lower',
    color: '#e0c97a',
  },
  {
    key: 'max_density',
    label: 'Densité max',
    unit: 'p/m²',
    format: v => v?.toFixed(2) ?? 'N/A',
    better: 'lower',
    color: '#e74c3c',
  },
  {
    key: 'mean_density',
    label: 'Densité moyenne',
    unit: 'p/m²',
    format: v => v?.toFixed(2) ?? 'N/A',
    better: 'lower',
    color: '#3498db',
  },
  {
    key: 'agents_evacuated',
    label: 'Agents évacués',
    unit: '',
    format: (v, r) => `${v} / ${r.total_agents} (${r.total_agents > 0 ? ((v/r.total_agents)*100).toFixed(0) : 0}%)`,
    better: 'higher',
    color: '#2ecc71',
  },
]

function winner(metricDef, a, b) {
  const va = a?.[metricDef.key]
  const vb = b?.[metricDef.key]
  if (va == null || vb == null) return null
  if (metricDef.better === 'lower')  return va < vb ? 'A' : va > vb ? 'B' : null
  return va > vb ? 'A' : va < vb ? 'B' : null
}

function tally(resultsA, resultsB) {
  let scoreA = 0, scoreB = 0
  METRICS.forEach(m => {
    const w = winner(m, resultsA, resultsB)
    if (w === 'A') scoreA++
    else if (w === 'B') scoreB++
  })
  return { scoreA, scoreB }
}

export default function ComparePanel({ resultsA, resultsB }) {
  if (!resultsA && !resultsB) return null

  const { scoreA, scoreB } = tally(resultsA, resultsB)
  const verdict = resultsA && resultsB
    ? (scoreA > scoreB ? '🏆 Config A gagne' : scoreB > scoreA ? '🏆 Config B gagne' : '🤝 Égalité')
    : null

  return (
    <div style={s.container}>
      <div style={s.header}>
        <span style={s.title}>📊 Comparaison A / B</span>
        {verdict && (
          <span style={{
            ...s.verdictBadge,
            background: scoreA > scoreB ? '#0d2b1a' : scoreB > scoreA ? '#1a0d2b' : '#1a1a1a',
            border: `1px solid ${scoreA > scoreB ? '#2ecc71' : scoreB > scoreA ? '#9b59b6' : '#555'}`,
            color: scoreA > scoreB ? '#2ecc71' : scoreB > scoreA ? '#b07fe0' : '#888',
          }}>
            {verdict}
          </span>
        )}
      </div>

      {/* Column headers */}
      <div style={s.columns}>
        <div style={{ ...s.colHeader, flex: 2 }} />
        <div style={{ ...s.colHeader, ...s.colA }}>
          A {resultsA && <span style={s.scoreBadge}>{scoreA}</span>}
          {!resultsA && <span style={s.empty}>—</span>}
        </div>
        <div style={{ ...s.colHeader, ...s.colB }}>
          B {resultsB && <span style={s.scoreBadge}>{scoreB}</span>}
          {!resultsB && <span style={s.empty}>—</span>}
        </div>
      </div>

      {/* Metric rows */}
      {METRICS.map(m => {
        const va = resultsA?.[m.key]
        const vb = resultsB?.[m.key]
        const w = winner(m, resultsA, resultsB)

        return (
          <div key={m.key} style={s.row}>
            <div style={{ flex: 2, fontSize: 12, color: '#888' }}>{m.label}</div>

            <div style={{
              ...s.cell, ...s.colA,
              background: w === 'A' ? '#0d2b1a' : 'transparent',
              border: w === 'A' ? '1px solid #2ecc7144' : '1px solid transparent',
              color: w === 'A' ? '#2ecc71' : '#ccc',
            }}>
              {resultsA ? m.format(va, resultsA) : '—'}
              {w === 'A' && <span style={{ marginLeft: 4, fontSize: 10 }}>✓</span>}
              {m.unit && va != null && <span style={{ fontSize: 10, color: '#666', marginLeft: 3 }}>{m.unit}</span>}
            </div>

            <div style={{
              ...s.cell, ...s.colB,
              background: w === 'B' ? '#1a0d2b' : 'transparent',
              border: w === 'B' ? '1px solid #9b59b644' : '1px solid transparent',
              color: w === 'B' ? '#b07fe0' : '#ccc',
            }}>
              {resultsB ? m.format(vb, resultsB) : '—'}
              {w === 'B' && <span style={{ marginLeft: 4, fontSize: 10 }}>✓</span>}
              {m.unit && vb != null && <span style={{ fontSize: 10, color: '#666', marginLeft: 3 }}>{m.unit}</span>}
            </div>
          </div>
        )
      })}

      {/* Evac curve overlay (if both have data) */}
      {resultsA?.evac_curve?.length > 1 && resultsB?.evac_curve?.length > 1 && (
        <DualEvacCurve
          curveA={resultsA.evac_curve}
          curveB={resultsB.evac_curve}
          totalA={resultsA.total_agents}
          totalB={resultsB.total_agents}
        />
      )}
    </div>
  )
}

// ─── Overlaid dual evac curve ─────────────────────────────────────────────────
function DualEvacCurve({ curveA, curveB, totalA, totalB }) {
  const W = 480, H = 130, PAD = { top: 12, right: 14, bottom: 28, left: 36 }
  const chartW = W - PAD.left - PAD.right
  const chartH = H - PAD.top  - PAD.bottom

  const maxT = Math.max(curveA[curveA.length - 1][0], curveB[curveB.length - 1][0])
  const maxN = Math.max(totalA, totalB)

  const px = t => PAD.left + (t / maxT) * chartW
  const py = n => PAD.top  + chartH - (n / maxN) * chartH

  const ptsA = curveA.map(([t, n]) => `${px(t).toFixed(1)},${py(n).toFixed(1)}`).join(' ')
  const ptsB = curveB.map(([t, n]) => `${px(t).toFixed(1)},${py(n).toFixed(1)}`).join(' ')

  const xTicks = Array.from({ length: 5 }, (_, i) => (maxT * i) / 4)

  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontSize: 11, color: '#666', marginBottom: 6 }}>Courbes d'évacuation superposées</div>
      <svg width={W} height={H} style={{ display: 'block', maxWidth: '100%' }}>
        <rect x={PAD.left} y={PAD.top} width={chartW} height={chartH} fill="#0d0d20" rx={4} />
        {xTicks.map(t => (
          <g key={t}>
            <line x1={px(t)} y1={PAD.top} x2={px(t)} y2={PAD.top + chartH} stroke="#ffffff08" strokeWidth={1} />
            <text x={px(t)} y={PAD.top + chartH + 14} fill="#444" fontSize={9} textAnchor="middle">
              {t.toFixed(0)}s
            </text>
          </g>
        ))}
        {/* Area A */}
        <polyline
          points={`${PAD.left},${PAD.top + chartH} ${ptsA} ${PAD.left + chartW},${PAD.top + chartH}`}
          fill="#2ecc7114" stroke="none" />
        <polyline points={ptsA} fill="none" stroke="#2ecc71" strokeWidth={2} />
        {/* Area B */}
        <polyline
          points={`${PAD.left},${PAD.top + chartH} ${ptsB} ${PAD.left + chartW},${PAD.top + chartH}`}
          fill="#9b59b614" stroke="none" />
        <polyline points={ptsB} fill="none" stroke="#9b59b6" strokeWidth={2} strokeDasharray="6 3" />
      </svg>
      <div style={{ display: 'flex', gap: 14, marginTop: 4 }}>
        <span style={{ fontSize: 10, color: '#2ecc71' }}>━ Config A</span>
        <span style={{ fontSize: 10, color: '#9b59b6' }}>╌ Config B</span>
      </div>
    </div>
  )
}

const s = {
  container:   { background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 10, padding: '14px 16px', marginTop: 8 },
  header:      { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  title:       { fontSize: 14, fontWeight: 700, color: '#e0c97a' },
  verdictBadge:{ fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 6 },
  columns:     { display: 'flex', gap: 8, marginBottom: 6 },
  colHeader:   { fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 },
  colA:        { flex: 1, color: '#2ecc71', justifyContent: 'center' },
  colB:        { flex: 1, color: '#9b59b6', justifyContent: 'center' },
  scoreBadge:  { background: '#2a2a4a', borderRadius: 3, padding: '1px 5px', fontSize: 11 },
  empty:       { color: '#555', fontWeight: 400 },
  row:         { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 },
  cell:        { flex: 1, fontSize: 12, fontWeight: 600, padding: '5px 8px', borderRadius: 5, textAlign: 'center', transition: 'background 0.2s' },
}
