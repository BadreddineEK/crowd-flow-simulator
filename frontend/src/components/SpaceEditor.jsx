import React from 'react'

export default function SpaceEditor({ space, onSpaceChange }) {
  const scale = 12 // pixels per meter

  const updateDimension = (key, value) => {
    onSpaceChange({ ...space, [key]: parseFloat(value) || 0 })
  }

  return (
    <div>
      <h3 style={styles.sectionTitle}>🏛️ Space Configuration</h3>

      <div style={styles.row}>
        <label style={styles.label}>Width (m)</label>
        <input
          type="number" min={5} max={200}
          value={space.width}
          onChange={e => updateDimension('width', e.target.value)}
          style={styles.input}
        />
      </div>
      <div style={styles.row}>
        <label style={styles.label}>Height (m)</label>
        <input
          type="number" min={5} max={200}
          value={space.height}
          onChange={e => updateDimension('height', e.target.value)}
          style={styles.input}
        />
      </div>

      <div style={styles.previewLabel}>Preview ({space.width}m × {space.height}m)</div>
      <svg
        width={space.width * scale}
        height={space.height * scale}
        style={styles.svg}
      >
        {/* Space boundary */}
        <rect x={0} y={0} width={space.width * scale} height={space.height * scale}
          fill="#1e1e3a" stroke="#4a4a8a" strokeWidth={2} />

        {/* Custom walls */}
        {space.walls.map((wall, i) => (
          <line key={i}
            x1={wall.x1 * scale} y1={wall.y1 * scale}
            x2={wall.x2 * scale} y2={wall.y2 * scale}
            stroke="#8888cc" strokeWidth={3} />
        ))}

        {/* Exits */}
        {space.exits.map((exit, i) => (
          <g key={i}>
            <circle cx={exit.x * scale} cy={exit.y * scale} r={exit.width * scale / 2}
              fill="#2ecc71" opacity={0.8} />
            <text x={exit.x * scale} y={exit.y * scale - 8}
              fill="#2ecc71" fontSize={8} textAnchor="middle">{exit.label}</text>
          </g>
        ))}
      </svg>

      <div style={{ marginTop: 12 }}>
        <div style={styles.subTitle}>Exits ({space.exits.length})</div>
        {space.exits.map((exit, i) => (
          <div key={i} style={styles.exitTag}>🟢 {exit.label} — {exit.width}m wide</div>
        ))}
      </div>
    </div>
  )
}

const styles = {
  sectionTitle: { fontSize: 14, fontWeight: 600, color: '#e0c97a', marginBottom: 12 },
  row: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  label: { fontSize: 13, color: '#aaa' },
  input: { width: 80, padding: '4px 8px', background: '#222', border: '1px solid #444', borderRadius: 4, color: '#fff', fontSize: 13 },
  svg: { border: '1px solid #2a2a4a', borderRadius: 4, display: 'block', marginTop: 8 },
  previewLabel: { fontSize: 11, color: '#666', marginTop: 12, marginBottom: 4 },
  subTitle: { fontSize: 12, color: '#888', marginBottom: 6 },
  exitTag: { fontSize: 12, color: '#2ecc71', marginBottom: 3 }
}
