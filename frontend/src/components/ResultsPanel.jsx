import React from 'react'

const SEVERITY_COLORS = {
  critical: '#e74c3c',
  high: '#e67e22',
  medium: '#f1c40f',
  low: '#2ecc71'
}

export default function ResultsPanel({ results, space }) {
  const evacuationPct = Math.round((results.agents_evacuated / results.total_agents) * 100)

  return (
    <div style={styles.container}>
      <h2 style={styles.title}>📊 Simulation Results</h2>

      {/* KPI Cards */}
      <div style={styles.kpiGrid}>
        <KpiCard
          label="Evacuation time"
          value={results.evacuation_time_seconds ? `${results.evacuation_time_seconds.toFixed(1)}s` : 'N/A'}
          color="#e0c97a"
        />
        <KpiCard
          label="Agents evacuated"
          value={`${results.agents_evacuated}/${results.total_agents} (${evacuationPct}%)`}
          color="#2ecc71"
        />
        <KpiCard
          label="Peak density"
          value={`${results.max_density} p/m²`}
          color={results.max_density >= 4 ? '#e74c3c' : results.max_density >= 2.5 ? '#f1c40f' : '#2ecc71'}
        />
        <KpiCard
          label="Mean density"
          value={`${results.mean_density} p/m²`}
          color="#3498db"
        />
      </div>

      {/* Density heatmap */}
      <div>
        <h3 style={styles.sectionTitle}>🔥 Density Heatmap</h3>
        <DensityHeatmap grid={results.density_grid} space={space} />
      </div>

      {/* Bottlenecks */}
      <div>
        <h3 style={styles.sectionTitle}>⚠️ Bottlenecks Detected ({results.bottlenecks.length})</h3>
        {results.bottlenecks.length === 0 && (
          <p style={{ color: '#2ecc71', fontSize: 13 }}>✅ No critical bottlenecks detected.</p>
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

function KpiCard({ label, value, color }) {
  return (
    <div style={styles.kpiCard}>
      <div style={{ ...styles.kpiValue, color }}>{value}</div>
      <div style={styles.kpiLabel}>{label}</div>
    </div>
  )
}

function DensityHeatmap({ grid, space }) {
  const rows = grid.length
  const cols = grid[0]?.length || 0
  const maxD = Math.max(...grid.flat(), 0.1)
  const cellW = 320 / cols
  const cellH = (320 * space.height / space.width) / rows

  const densityColor = (d) => {
    const t = Math.min(d / 6, 1)
    const r = Math.round(30 + t * 220)
    const g = Math.round(180 - t * 160)
    const b = Math.round(60 - t * 50)
    return `rgb(${r},${g},${b})`
  }

  return (
    <svg width={320} height={320 * space.height / space.width} style={styles.heatmap}>
      {grid.map((row, ri) =>
        row.map((val, ci) => (
          <rect
            key={`${ri}-${ci}`}
            x={ci * cellW} y={ri * cellH}
            width={cellW} height={cellH}
            fill={densityColor(val)}
            opacity={val > 0 ? 0.85 : 0.2}
          />
        ))
      )}
      {/* Grid overlay */}
      {grid.map((_, ri) =>
        grid[0].map((__, ci) => (
          <rect key={`g-${ri}-${ci}`}
            x={ci * cellW} y={ri * cellH}
            width={cellW} height={cellH}
            fill="none" stroke="#ffffff10" strokeWidth={0.5}
          />
        ))
      )}
    </svg>
  )
}

function RiskAssessment({ results }) {
  const risks = []
  if (results.max_density >= 6) risks.push({ level: 'CRITICAL', msg: 'Density exceeds 6 p/m² — risk of crowd crush. Reduce capacity immediately.' })
  else if (results.max_density >= 4) risks.push({ level: 'HIGH', msg: 'Density above 4 p/m² — uncomfortable and potentially dangerous. Consider additional exits.' })
  if (results.agents_evacuated < results.total_agents * 0.9) risks.push({ level: 'HIGH', msg: `Only ${results.agents_evacuated} of ${results.total_agents} agents evacuated — some exits may be blocked.` })
  if (results.evacuation_time_seconds > 300) risks.push({ level: 'MEDIUM', msg: `Evacuation takes ${Math.round(results.evacuation_time_seconds)}s — consider widening exits or adding new ones.` })

  if (risks.length === 0) return (
    <div style={{ background: '#0d2b1a', border: '1px solid #1a5c34', borderRadius: 8, padding: 12 }}>
      <p style={{ color: '#2ecc71', fontSize: 13 }}>✅ No critical risks detected for this configuration.</p>
    </div>
  )

  return (
    <div>
      <h3 style={styles.sectionTitle}>🛡️ Risk Assessment</h3>
      {risks.map((r, i) => (
        <div key={i} style={{ ...styles.riskRow, background: r.level === 'CRITICAL' ? '#2a0a0a' : '#2a1a0a', borderLeft: `3px solid ${r.level === 'CRITICAL' ? '#e74c3c' : '#f1c40f'}` }}>
          <strong style={{ color: r.level === 'CRITICAL' ? '#e74c3c' : '#f1c40f', fontSize: 11 }}>{r.level}: </strong>
          <span style={{ color: '#ccc', fontSize: 13 }}>{r.msg}</span>
        </div>
      ))}
    </div>
  )
}

const styles = {
  container: { display: 'flex', flexDirection: 'column', gap: 24 },
  title: { fontSize: 18, fontWeight: 700, color: '#e0c97a' },
  kpiGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 },
  kpiCard: { background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 8, padding: '12px 16px' },
  kpiValue: { fontSize: 20, fontWeight: 700, marginBottom: 4 },
  kpiLabel: { fontSize: 12, color: '#888' },
  sectionTitle: { fontSize: 14, fontWeight: 600, color: '#ccc', marginBottom: 10 },
  bottleneckRow: { display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', background: '#1a1a2e', borderRadius: 4, marginBottom: 6 },
  bottleneckLabel: { flex: 1, fontSize: 13, color: '#ccc' },
  bottleneckDensity: { fontSize: 13, color: '#888' },
  heatmap: { border: '1px solid #2a2a4a', borderRadius: 4 },
  riskRow: { borderRadius: 6, padding: '10px 14px', marginBottom: 8 }
}
