import React, { useRef } from 'react'

export default function SaveLoad({ space, numAgents, mode, agentTypes, groups, panicContagion, panicRadius, onLoad }) {
  const fileRef = useRef()

  const handleExport = () => {
    const config = { space, numAgents, mode, agentTypes, groups, panicContagion, panicRadius, exportedAt: new Date().toISOString() }
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href     = url
    a.download = `crowd-config-${Date.now()}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleImport = (e) => {
    const file = e.target.files[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      try {
        const cfg = JSON.parse(ev.target.result)
        onLoad(cfg)
      } catch {
        alert('Fichier JSON invalide.')
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  return (
    <div style={st.row}>
      <button style={st.btn} onClick={handleExport} title="Exporter la configuration">
        💾 Exporter
      </button>
      <button style={st.btn} onClick={() => fileRef.current.click()} title="Importer une configuration">
        📂 Importer
      </button>
      <input ref={fileRef} type="file" accept=".json" style={{ display: 'none' }} onChange={handleImport} />
    </div>
  )
}

const st = {
  row: { display: 'flex', gap: 8, marginBottom: 4 },
  btn: {
    flex: 1, padding: '6px 0', fontSize: 12, fontWeight: 600,
    background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 5,
    color: '#aaa', cursor: 'pointer',
  },
}
