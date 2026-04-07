import React from 'react'

export default function SimControls({ config, onChange, onSimulate, loading }) {
  const update = (key, value) => onChange({ ...config, [key]: value })
  const updateSpawn = (key, value) => onChange({
    ...config,
    spawn_area: { ...config.spawn_area, [key]: parseFloat(value) || 0 }
  })

  return (
    <div>
      <h3 style={styles.sectionTitle}>👥 Crowd Parameters</h3>

      <div style={styles.row}>
        <label style={styles.label}>Number of agents</label>
        <input
          type="number" min={1} max={2000}
          value={config.num_agents}
          onChange={e => update('num_agents', parseInt(e.target.value))}
          style={styles.input}
        />
      </div>

      <div style={styles.row}>
        <label style={styles.label}>Mode</label>
        <select value={config.mode} onChange={e => update('mode', e.target.value)} style={styles.input}>
          <option value="evacuation">🚨 Evacuation</option>
          <option value="normal">🚶 Normal flow</option>
        </select>
      </div>

      <div style={styles.subTitle}>Spawn area (meters)</div>
      <div style={styles.grid2}>
        {['x', 'y', 'width', 'height'].map(k => (
          <div key={k} style={styles.row}>
            <label style={styles.label}>{k}</label>
            <input type="number" min={0} value={config.spawn_area[k]}
              onChange={e => updateSpawn(k, e.target.value)}
              style={{ ...styles.input, width: 60 }} />
          </div>
        ))}
      </div>

      <button
        onClick={onSimulate}
        disabled={loading}
        style={{ ...styles.btn, ...(loading ? styles.btnDisabled : {}) }}
      >
        {loading ? '⏳ Simulating...' : '▶ Run Simulation'}
      </button>
    </div>
  )
}

const styles = {
  sectionTitle: { fontSize: 14, fontWeight: 600, color: '#e0c97a', marginBottom: 12 },
  row: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  label: { fontSize: 13, color: '#aaa' },
  input: { width: 80, padding: '4px 8px', background: '#222', border: '1px solid #444', borderRadius: 4, color: '#fff', fontSize: 13 },
  subTitle: { fontSize: 12, color: '#888', marginBottom: 6, marginTop: 8 },
  grid2: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' },
  btn: { width: '100%', marginTop: 16, padding: '10px 0', background: '#e0c97a', color: '#0f0f0f', fontWeight: 700, fontSize: 14, border: 'none', borderRadius: 6, cursor: 'pointer' },
  btnDisabled: { opacity: 0.5, cursor: 'not-allowed' }
}
