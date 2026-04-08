import React, { useState } from 'react'

const DENSITY_LEVELS = [
  { max: 1,   label: 'Très confortable',  color: '#2ecc71', bar: '#2ecc71' },
  { max: 2,   label: 'Confortable',       color: '#a8e063', bar: '#a8e063' },
  { max: 3,   label: 'Serré',             color: '#f1c40f', bar: '#f1c40f' },
  { max: 4,   label: '⚠️ Limite sécurité', color: '#e67e22', bar: '#e67e22' },
  { max: Infinity, label: '🚨 Dangereux',  color: '#e74c3c', bar: '#e74c3c' },
]

const AGENT_TYPE_DEFS = [
  { id: 'normal', icon: '🚶', label: 'Normal',   desc: '1.3 m/s',  color: '#2ec4b6' },
  { id: 'panic',  icon: '🏃', label: 'Panique',  desc: '2.2 m/s',  color: '#f1c40f' },
  { id: 'slow',   icon: '♿', label: 'PMR/Lent', desc: '0.6 m/s',  color: '#e67e22' },
]

function getDensityLevel(density) {
  return DENSITY_LEVELS.find(l => density <= l.max) || DENSITY_LEVELS[DENSITY_LEVELS.length - 1]
}

function panicLabel(v) {
  if (v === 0)   return 'Aucune'
  if (v < 0.1)   return 'Négligeable'
  if (v < 0.3)   return 'Faible'
  if (v < 0.6)   return 'Modérée'
  if (v < 0.9)   return 'Forte'
  return 'Instantanée'
}

export default function SimControls({
  numAgents, onNumAgents,
  mode, onMode,
  agentTypes, onAgentTypes,
  groups, onGroups,
  panicContagion, onPanicContagion,
  panicRadius, onPanicRadius,
  spawnM2, maxRealistic, isOverCapacity,
  onSimulate, loading,
}) {
  const [showTypes,    setShowTypes]    = useState(false)
  const [showBehavior, setShowBehavior] = useState(false)

  const density = spawnM2 > 0 ? numAgents / spawnM2 : 0
  const level   = getDensityLevel(density)
  const barPct  = Math.min(100, (density / 4) * 100)

  const typeMap = {}
  ;(agentTypes || []).forEach(t => { typeMap[t.type_id] = t.count })
  const assignedCount = Object.values(typeMap).reduce((a, b) => a + b, 0)
  const normalCount = Math.max(0, numAgents - assignedCount)

  const setTypeCount = (typeId, count) => {
    const others = (agentTypes || []).filter(t => t.type_id !== typeId)
    const newTypes = count > 0 ? [...others, { type_id: typeId, count }] : others
    const total = newTypes.reduce((a, t) => a + t.count, 0)
    if (total > numAgents) return
    onAgentTypes(newTypes)
  }

  // Groups: single group config with size + count
  const group0 = (groups || [])[0] || { size: 3, count: 2, type_id: 'normal' }
  const setGroup = (field, val) => {
    onGroups([{ ...group0, [field]: val }])
  }
  const groupEnabled = (groups || []).length > 0 && group0.count > 0

  return (
    <div>
      <h3 style={st.title}>👥 Paramètres de simulation</h3>

      {/* Nombre d'agents */}
      <div style={st.row}>
        <label style={st.label}>Nombre de personnes</label>
        <input type="number" min={1} max={5000} value={numAgents}
          onChange={e => onNumAgents(Math.max(1, parseInt(e.target.value) || 1))}
          style={{ ...st.input, borderColor: isOverCapacity ? '#e74c3c' : '#333' }}
        />
      </div>

      {/* Indicateur de densité */}
      {spawnM2 > 0 && (
        <div style={st.densityBox}>
          <div style={st.densityHeader}>
            <span style={st.densityLabel}>Densité dans la zone de départ</span>
            <span style={{ color: level.color, fontWeight: 700, fontSize: 13 }}>
              {density.toFixed(1)} p/m²
            </span>
          </div>
          <div style={st.barBg}>
            <div style={{ ...st.barFill, width: `${barPct}%`, background: level.bar }} />
            {[1, 2, 3, 4].map(v => (
              <div key={v} style={{ ...st.barMark, left: `${(v/4)*100}%` }}>
                <div style={st.barMarkLine} />
                <span style={st.barMarkLabel}>{v}</span>
              </div>
            ))}
          </div>
          <div style={{ ...st.densityStatus, color: level.color }}>
            {level.label}
            {spawnM2 > 0 && (
              <span style={{ color: '#555', fontWeight: 400, marginLeft: 6 }}>
                · zone {spawnM2.toFixed(0)}m² · max recommandé : {maxRealistic} pers.
              </span>
            )}
          </div>
          {isOverCapacity && (
            <div style={st.warning}>
              ⚠️ Densité supérieure à 4 p/m² — risque d'écrasement.
              Réduire à <strong>{maxRealistic}</strong> personnes ou agrandir la zone de départ.
            </div>
          )}
        </div>
      )}

      {!spawnM2 && (
        <div style={st.infoBox}>
          ℹ️ Utilise l'outil <strong>👥 Départ</strong> pour délimiter la zone de départ sur le canvas.
        </div>
      )}

      {/* Types d'agents */}
      <div style={st.typesSection}>
        <button style={st.typesToggle} onClick={() => setShowTypes(v => !v)}>
          🧑‍🤝‍🧑 Composition du groupe
          <span style={st.typesChevron}>{showTypes ? '▲' : '▼'}</span>
          <span style={st.typesSummary}>
            {AGENT_TYPE_DEFS.map(t => {
              const cnt = t.id === 'normal' ? normalCount : (typeMap[t.id] || 0)
              return cnt > 0 ? <span key={t.id} style={{ color: t.color, marginLeft: 5 }}>{t.icon}{cnt}</span> : null
            })}
          </span>
        </button>
        {showTypes && (
          <div style={st.typesPanel}>
            <div style={st.typesInfo}>
              Les agents ont des vitesses et comportements différents.<br/>
              Le reste ({normalCount}) sera Normal.
            </div>
            {AGENT_TYPE_DEFS.filter(t => t.id !== 'normal').map(t => (
              <div key={t.id} style={st.typeRow}>
                <span style={{ fontSize: 16 }}>{t.icon}</span>
                <div style={st.typeInfo}>
                  <span style={{ color: t.color, fontWeight: 600, fontSize: 12 }}>{t.label}</span>
                  <span style={{ color: '#555', fontSize: 10 }}> {t.desc}</span>
                </div>
                <div style={st.typeInputWrap}>
                  <input type="range" min={0} max={numAgents}
                    value={typeMap[t.id] || 0}
                    onChange={e => setTypeCount(t.id, parseInt(e.target.value))}
                    style={st.typeSlider}
                  />
                  <span style={{ ...st.typeCount, color: t.color }}>{typeMap[t.id] || 0}</span>
                </div>
              </div>
            ))}
            <div style={st.breakdownBar}>
              {AGENT_TYPE_DEFS.map(t => {
                const cnt = t.id === 'normal' ? normalCount : (typeMap[t.id] || 0)
                const pct = numAgents > 0 ? (cnt / numAgents) * 100 : 0
                return pct > 0 ? (
                  <div key={t.id} style={{ ...st.breakdownSeg, width: `${pct}%`, background: t.color }}
                    title={`${t.label}: ${cnt}`} />
                ) : null
              })}
            </div>
          </div>
        )}
      </div>

      {/* ⚙️ Comportements avancés */}
      <div style={st.typesSection}>
        <button style={st.typesToggle} onClick={() => setShowBehavior(v => !v)}>
          ⚙️ Comportements avancés
          <span style={st.typesChevron}>{showBehavior ? '▲' : '▼'}</span>
          {(panicContagion > 0 || groupEnabled) && (
            <span style={{ marginLeft: 'auto', fontSize: 10, color: '#e0c97a' }}>
              {panicContagion > 0 ? '😱' : ''}{groupEnabled ? '👨‍👩‍👧' : ''}
            </span>
          )}
        </button>
        {showBehavior && (
          <div style={st.typesPanel}>

            {/* Panic contagion */}
            <div style={{ marginBottom: 14 }}>
              <div style={st.behaviorRowHeader}>
                <span style={st.behaviorLabel}>😱 Contagion de panique</span>
                <span style={{ color: panicContagion > 0 ? '#f1c40f' : '#555', fontSize: 11, fontWeight: 600 }}>
                  {panicLabel(parseFloat(panicContagion))}
                </span>
              </div>
              <input type="range" min={0} max={1} step={0.05}
                value={panicContagion}
                onChange={e => onPanicContagion(parseFloat(e.target.value))}
                style={{ ...st.typeSlider, width: '100%', marginTop: 4 }}
              />
              <div style={st.behaviorHint}>
                Probabilité qu'un agent normal proche d'un agent paniqué bascule en mode panique.
              </div>
              {parseFloat(panicContagion) > 0 && (
                <div style={st.behaviorSubRow}>
                  <span style={st.inpUnit}>Rayon de contagion</span>
                  <input type="number" min={0.5} max={15} step={0.5}
                    value={panicRadius}
                    onChange={e => onPanicRadius(parseFloat(e.target.value) || 3)}
                    style={{ ...st.input, width: 55 }}
                  />
                  <span style={st.inpUnit}>m</span>
                </div>
              )}
            </div>

            {/* Groupes familiaux */}
            <div>
              <div style={st.behaviorRowHeader}>
                <span style={st.behaviorLabel}>👨‍👩‍👧 Groupes familiaux</span>
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                  <input type="checkbox" checked={groupEnabled}
                    onChange={e => {
                      if (e.target.checked) onGroups([{ ...group0, count: Math.max(1, group0.count) }])
                      else onGroups([])
                    }}
                    style={{ accentColor: '#e0c97a' }}
                  />
                  <span style={{ fontSize: 11, color: '#888' }}>{groupEnabled ? 'Actifs' : 'Désactivés'}</span>
                </label>
              </div>
              {groupEnabled && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
                  <div style={st.behaviorSubRow}>
                    <span style={st.inpUnit}>Taille par groupe</span>
                    <input type="range" min={2} max={8} step={1}
                      value={group0.size}
                      onChange={e => setGroup('size', parseInt(e.target.value))}
                      style={{ ...st.typeSlider, flex: 1 }}
                    />
                    <span style={{ ...st.typeCount, color: '#e0c97a' }}>{group0.size} pers.</span>
                  </div>
                  <div style={st.behaviorSubRow}>
                    <span style={st.inpUnit}>Nb. de groupes</span>
                    <input type="number" min={1} max={50} step={1}
                      value={group0.count}
                      onChange={e => setGroup('count', Math.max(1, parseInt(e.target.value) || 1))}
                      style={{ ...st.input, width: 55 }}
                    />
                  </div>
                  <div style={st.behaviorSubRow}>
                    <span style={st.inpUnit}>Type</span>
                    <select value={group0.type_id}
                      onChange={e => setGroup('type_id', e.target.value)}
                      style={{ ...st.input, flex: 1 }}>
                      {AGENT_TYPE_DEFS.map(t => (
                        <option key={t.id} value={t.id}>{t.icon} {t.label}</option>
                      ))}
                    </select>
                  </div>
                  <div style={st.behaviorHint}>
                    {group0.count} groupe{group0.count > 1 ? 's' : ''} de {group0.size} = {group0.count * group0.size} agents liés.<br/>
                    Ils restent groupés via une force de cohésion.
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Mode */}
      <div style={{ ...st.row, marginTop: 10 }}>
        <label style={st.label}>Mode</label>
        <div style={st.modeGroup}>
          {[
            { id: 'evacuation', icon: '🚨', label: 'Évacuation' },
            { id: 'normal',     icon: '🚶', label: 'Flux normal' },
          ].map(m => (
            <button key={m.id} onClick={() => onMode(m.id)}
              style={{ ...st.modeBtn, ...(mode === m.id ? st.modeBtnOn : {}) }}>
              {m.icon} {m.label}
            </button>
          ))}
        </div>
      </div>

      {mode === 'normal' && (
        <div style={st.modeInfo}>
          🚶 Flux continu : les agents traversent et réapparaissent dans la zone de départ.
          Toutes les sorties sont actives. Utile pour mesurer le débit et la densité en régime permanent.
        </div>
      )}

      {/* Bouton lancer */}
      <button onClick={onSimulate} disabled={loading}
        style={{ ...st.runBtn, ...(loading ? st.runBtnDisabled : {}) }}>
        {loading ? '⏳ Simulation en cours…' : '▶ Lancer la simulation'}
      </button>

      {/* Légende densité */}
      <div style={st.scaleBox}>
        <div style={st.scaleTitle}>Référence densité (ISO 13837)</div>
        <div style={st.scaleRow}>
          {DENSITY_LEVELS.filter(l => l.max < Infinity).map(l => (
            <div key={l.max} style={st.scaleDot}>
              <span style={{ ...st.scaleSwatch, background: l.bar }} />
              <span style={{ fontSize: 10, color: '#555' }}>{l.max} p/m²</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

const st = {
  title:        { fontSize: 13, fontWeight: 600, color: '#e0c97a', marginBottom: 12 },
  row:          { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  label:        { fontSize: 12, color: '#888' },
  input:        { padding: '5px 8px', background: '#1a1a2e', border: '1px solid #333', borderRadius: 4, color: '#fff', fontSize: 12 },
  inpUnit:      { fontSize: 11, color: '#555', whiteSpace: 'nowrap' },
  densityBox:   { background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 8, padding: '10px 12px', marginBottom: 10 },
  densityHeader:{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  densityLabel: { fontSize: 11, color: '#666' },
  barBg:        { position: 'relative', height: 8, background: '#2a2a4a', borderRadius: 4, marginBottom: 16, overflow: 'visible' },
  barFill:      { height: '100%', borderRadius: 4, transition: 'width 0.3s, background 0.3s' },
  barMark:      { position: 'absolute', top: 0, transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center' },
  barMarkLine:  { width: 1, height: 8, background: '#333' },
  barMarkLabel: { fontSize: 9, color: '#444', marginTop: 2 },
  densityStatus:{ fontSize: 12, fontWeight: 600, marginTop: 4 },
  warning:      { marginTop: 8, fontSize: 11, color: '#e74c3c', background: '#2a0a0a', border: '1px solid #5a1a1a', borderRadius: 4, padding: '6px 10px' },
  infoBox:      { fontSize: 11, color: '#555', background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 4, padding: '7px 10px', marginBottom: 10 },
  typesSection: { marginBottom: 10 },
  typesToggle:  { width: '100%', display: 'flex', alignItems: 'center', gap: 6, background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 6, padding: '7px 10px', color: '#ccc', fontSize: 12, cursor: 'pointer', textAlign: 'left' },
  typesChevron: { marginLeft: 'auto', fontSize: 10, color: '#555' },
  typesSummary: { display: 'flex', alignItems: 'center', fontSize: 12 },
  typesPanel:   { background: '#14142a', border: '1px solid #2a2a4a', borderTop: 'none', borderRadius: '0 0 6px 6px', padding: '10px 12px' },
  typesInfo:    { fontSize: 10, color: '#555', marginBottom: 10, lineHeight: 1.5 },
  typeRow:      { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 },
  typeInfo:     { flex: '0 0 90px' },
  typeInputWrap:{ flex: 1, display: 'flex', alignItems: 'center', gap: 6 },
  typeSlider:   { flex: 1, accentColor: '#e0c97a' },
  typeCount:    { fontSize: 12, fontWeight: 700, minWidth: 28, textAlign: 'right' },
  breakdownBar: { display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', marginTop: 8 },
  breakdownSeg: { height: '100%', transition: 'width 0.2s' },
  // behaviors
  behaviorRowHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 },
  behaviorLabel:     { fontSize: 12, color: '#aaa', fontWeight: 600 },
  behaviorHint:      { fontSize: 10, color: '#555', lineHeight: 1.5, marginTop: 4 },
  behaviorSubRow:    { display: 'flex', alignItems: 'center', gap: 8 },
  // mode
  modeGroup:    { display: 'flex', gap: 6 },
  modeBtn:      { padding: '5px 10px', fontSize: 12, border: '1px solid #333', borderRadius: 4, background: '#1a1a2e', color: '#666', cursor: 'pointer' },
  modeBtnOn:    { background: '#22224a', border: '1px solid #e0c97a', color: '#e0c97a' },
  modeInfo:     { fontSize: 11, color: '#888', background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 4, padding: '6px 10px', marginBottom: 8 },
  runBtn:       { width: '100%', marginTop: 14, padding: '11px 0', background: '#e0c97a', color: '#0f0f0f', fontWeight: 700, fontSize: 14, border: 'none', borderRadius: 6, cursor: 'pointer' },
  runBtnDisabled:{ opacity: 0.5, cursor: 'not-allowed' },
  scaleSwatch:  { width: 10, height: 10, borderRadius: 2, display: 'inline-block' },
}
