/**
 * SpaceEditor — éditeur visuel d'espace fermé
 */
import React, { useRef, useState, useCallback } from 'react'
import { borderExitToCoords } from '../App.jsx'

const SNAP = 0.5
const TOOLS = { EXIT: 'exit', WALL: 'wall', SPAWN: 'spawn', ZONE: 'zone', ERASE: 'erase' }
const WALLS = ['top', 'bottom', 'left', 'right']

const BORDER_HOVER_COLOR = '#e0c97a'
const BORDER_COLOR = '#4a4a8a'
const EXIT_COLOR = '#2ecc71'

function snap(v) { return Math.round(v / SNAP) * SNAP }

// ── Preset templates ───────────────────────────────────────────────────────────
const TEMPLATES = [
  {
    id: 'classroom', label: '🏫 Salle de classe', icon: '🏫',
    space: {
      width: 12, height: 8,
      exits: [
        { wall: 'bottom', offset: 2,  width: 1.5, label: 'Porte principale' },
        { wall: 'bottom', offset: 10, width: 1.5, label: 'Porte secours' },
      ],
      walls: [],
      speed_zones: [],
      spawn_area: { x: 1, y: 1, width: 10, height: 5 },
    },
  },
  {
    id: 'corridor', label: '🚪 Couloir', icon: '🚪',
    space: {
      width: 30, height: 5,
      exits: [
        { wall: 'left',  offset: 2.5, width: 2.0, label: 'Entrée' },
        { wall: 'right', offset: 2.5, width: 2.0, label: 'Sortie' },
      ],
      walls: [],
      speed_zones: [],
      spawn_area: { x: 2, y: 0.5, width: 8, height: 4 },
    },
  },
  {
    id: 'amphitheater', label: '🎓 Amphithéâtre', icon: '🎓',
    space: {
      width: 25, height: 18,
      exits: [
        { wall: 'bottom', offset: 5,  width: 2.5, label: 'Sortie gauche' },
        { wall: 'bottom', offset: 12.5, width: 2.5, label: 'Sortie centre' },
        { wall: 'bottom', offset: 20, width: 2.5, label: 'Sortie droite' },
        { wall: 'right',  offset: 5,  width: 2.0, label: 'Sortie urgence' },
      ],
      walls: [
        { x1: 0, y1: 14, x2: 25, y2: 14 },
      ],
      speed_zones: [
        { x: 0, y: 12, width: 25, height: 2, speed_factor: 0.4, label: 'Escaliers' },
      ],
      spawn_area: { x: 1, y: 1, width: 23, height: 11 },
    },
  },
  {
    id: 'concert', label: '🎵 Salle de concert', icon: '🎵',
    space: {
      width: 40, height: 25,
      exits: [
        { wall: 'bottom', offset: 8,  width: 3.0, label: 'Sortie S1' },
        { wall: 'bottom', offset: 20, width: 4.0, label: 'Sortie S2 (principale)' },
        { wall: 'bottom', offset: 32, width: 3.0, label: 'Sortie S3' },
        { wall: 'left',   offset: 12, width: 2.5, label: 'Sortie lat. G' },
        { wall: 'right',  offset: 12, width: 2.5, label: 'Sortie lat. D' },
      ],
      walls: [],
      speed_zones: [],
      spawn_area: { x: 2, y: 2, width: 36, height: 18 },
    },
  },
  {
    id: 'station', label: '🚉 Hall de gare', icon: '🚉',
    space: {
      width: 35, height: 20,
      exits: [
        { wall: 'top',    offset: 10, width: 4.0, label: 'Quais' },
        { wall: 'top',    offset: 25, width: 4.0, label: 'Quais 2' },
        { wall: 'bottom', offset: 17, width: 5.0, label: 'Sortie rue' },
        { wall: 'left',   offset: 10, width: 3.0, label: 'Sortie taxis' },
      ],
      walls: [
        { x1: 7,  y1: 8, x2: 7,  y2: 14 },
        { x1: 14, y1: 8, x2: 14, y2: 14 },
        { x1: 21, y1: 8, x2: 21, y2: 14 },
        { x1: 28, y1: 8, x2: 28, y2: 14 },
      ],
      speed_zones: [],
      spawn_area: { x: 2, y: 2, width: 30, height: 15 },
    },
  },
]

export default function SpaceEditor({ space, onSpaceChange }) {
  const svgRef = useRef(null)
  const [tool, setTool] = useState(TOOLS.EXIT)
  const [hoveredBorder, setHoveredBorder] = useState(null)
  const [drawing, setDrawing] = useState(false)
  const [startPt, setStartPt] = useState(null)
  const [cursor, setCursor] = useState(null)
  const [hoveredItem, setHoveredItem] = useState(null)
  const [exitLabel, setExitLabel] = useState('Sortie')
  const [exitWidth, setExitWidth] = useState(2)
  const [exitOpenAt, setExitOpenAt] = useState('')
  const [exitCloseAt, setExitCloseAt] = useState('')
  const [showGrid, setShowGrid] = useState(true)
  const [zoneLabel, setZoneLabel] = useState('Zone lente')
  const [zoneFactor, setZoneFactor] = useState(0.5)
  const [showTemplates, setShowTemplates] = useState(false)

  const CANVAS_MAX = 360
  const scale = Math.min(CANVAS_MAX / space.width, 360 / space.height, 22)
  const W = space.width  * scale
  const H = space.height * scale

  const toMeters = useCallback((e) => {
    const rect = svgRef.current.getBoundingClientRect()
    return {
      x: snap(Math.max(0, Math.min(space.width,  (e.clientX - rect.left)  / scale))),
      y: snap(Math.max(0, Math.min(space.height, (e.clientY - rect.top)   / scale))),
    }
  }, [scale, space.width, space.height])

  const detectBorder = useCallback((x, y) => {
    const M = 1.5
    if (y <= M)                   return 'top'
    if (y >= space.height - M)    return 'bottom'
    if (x <= M)                   return 'left'
    if (x >= space.width  - M)    return 'right'
    return null
  }, [space.width, space.height])

  const onMouseMove = useCallback((e) => {
    const pt = toMeters(e)
    setCursor(pt)
    if (tool === TOOLS.EXIT) setHoveredBorder(detectBorder(pt.x, pt.y))
    else setHoveredBorder(null)
  }, [toMeters, tool, detectBorder])

  const onMouseDown = useCallback((e) => {
    if (e.button !== 0) return
    if (tool === TOOLS.ERASE) return
    const pt = toMeters(e)
    setDrawing(true)
    setStartPt(pt)
  }, [toMeters, tool])

  const onMouseUp = useCallback((e) => {
    if (!drawing || !startPt) return
    const pt = toMeters(e)
    setDrawing(false)
    setStartPt(null)

    if (tool === TOOLS.EXIT) {
      const border = detectBorder(pt.x, pt.y)
      if (!border) return
      const offset = border === 'top' || border === 'bottom' ? pt.x : pt.y
      const label  = exitLabel.trim() || `Sortie ${space.exits.length + 1}`
      const exitObj = { wall: border, offset, width: parseFloat(exitWidth) || 1.5, label }
      if (exitOpenAt  !== '') exitObj.open_at  = parseFloat(exitOpenAt)
      if (exitCloseAt !== '') exitObj.close_at = parseFloat(exitCloseAt)
      onSpaceChange({ ...space, exits: [...space.exits, exitObj] })
    } else if (tool === TOOLS.WALL) {
      if (Math.hypot(pt.x - startPt.x, pt.y - startPt.y) < 0.3) return
      onSpaceChange({
        ...space,
        walls: [...space.walls, { x1: startPt.x, y1: startPt.y, x2: pt.x, y2: pt.y }],
      })
    } else if (tool === TOOLS.SPAWN) {
      const sw = Math.abs(pt.x - startPt.x)
      const sh = Math.abs(pt.y - startPt.y)
      if (sw < 0.5 || sh < 0.5) return
      onSpaceChange({
        ...space,
        spawn_area: { x: Math.min(startPt.x, pt.x), y: Math.min(startPt.y, pt.y), width: sw, height: sh },
      })
    } else if (tool === TOOLS.ZONE) {
      const sw = Math.abs(pt.x - startPt.x)
      const sh = Math.abs(pt.y - startPt.y)
      if (sw < 0.5 || sh < 0.5) return
      const zones = space.speed_zones || []
      onSpaceChange({
        ...space,
        speed_zones: [...zones, {
          x: Math.min(startPt.x, pt.x), y: Math.min(startPt.y, pt.y),
          width: sw, height: sh,
          speed_factor: parseFloat(zoneFactor) || 0.5,
          label: zoneLabel.trim() || 'Zone',
        }],
      })
    }
  }, [drawing, startPt, tool, toMeters, detectBorder, space, onSpaceChange,
      exitLabel, exitWidth, exitOpenAt, exitCloseAt, zoneLabel, zoneFactor])

  const onErase = useCallback((type, idx) => {
    if (tool !== TOOLS.ERASE) return
    if (type === 'exit')  onSpaceChange({ ...space, exits: space.exits.filter((_, i) => i !== idx) })
    if (type === 'wall')  onSpaceChange({ ...space, walls: space.walls.filter((_, i) => i !== idx) })
    if (type === 'spawn') onSpaceChange({ ...space, spawn_area: null })
    if (type === 'zone')  onSpaceChange({ ...space, speed_zones: (space.speed_zones||[]).filter((_, i) => i !== idx) })
  }, [tool, space, onSpaceChange])

  const gridLines = []
  if (showGrid) {
    for (let x = 0; x <= space.width; x++) {
      gridLines.push(<line key={`gx${x}`} x1={x*scale} y1={0} x2={x*scale} y2={H} stroke="#ffffff07" strokeWidth={0.5}/>)
    }
    for (let y = 0; y <= space.height; y++) {
      gridLines.push(<line key={`gy${y}`} x1={0} y1={y*scale} x2={W} y2={y*scale} stroke="#ffffff07" strokeWidth={0.5}/>)
    }
  }

  function exitSegment(exit) {
    const { wall, offset, width } = exit
    const half = width / 2
    const sw = scale
    switch (wall) {
      case 'top':    return { x1:(offset-half)*sw, y1:0,  x2:(offset+half)*sw, y2:0  }
      case 'bottom': return { x1:(offset-half)*sw, y1:H,  x2:(offset+half)*sw, y2:H  }
      case 'left':   return { x1:0, y1:(offset-half)*sw,  x2:0,  y2:(offset+half)*sw }
      case 'right':  return { x1:W, y1:(offset-half)*sw,  x2:W,  y2:(offset+half)*sw }
      default: return null
    }
  }

  function borderStroke(side) {
    if (tool === TOOLS.EXIT && hoveredBorder === side) return BORDER_HOVER_COLOR
    return BORDER_COLOR
  }

  const sa = space.spawn_area
  const spawnM2 = sa ? sa.width * sa.height : 0
  const preview = drawing && startPt && cursor

  return (
    <div>
      <div style={s.header}>
        <span style={s.title}>🏛️ Éditeur d'espace</span>
        <div style={s.dims}>
          <DimInput label="L" value={space.width}  min={4} max={200}
            onChange={v => onSpaceChange({ ...space, width: v })} />
          <span style={s.dimSep}>×</span>
          <DimInput label="H" value={space.height} min={4} max={200}
            onChange={v => onSpaceChange({ ...space, height: v })} />
          <span style={s.dimUnit}>m</span>
          <button onClick={() => setShowGrid(g => !g)}
            style={{ ...s.miniBtn, marginLeft: 8, background: showGrid ? '#2a2a4a' : '#1a1a2e' }}>
            {showGrid ? '⊞' : '⊟'}
          </button>
          <button onClick={() => setShowTemplates(t => !t)}
            style={{ ...s.miniBtn, marginLeft: 4, background: showTemplates ? '#2a2a4a' : '#1a1a2e', color: '#e0c97a' }}>
            📐 Templates
          </button>
        </div>
      </div>

      {/* Templates panel */}
      {showTemplates && (
        <div style={s.templatePanel}>
          <div style={{ fontSize: 11, color: '#888', marginBottom: 6 }}>
            Choisir un modèle prédéfini — remplace l'espace actuel
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {TEMPLATES.map(tpl => (
              <button key={tpl.id} style={s.tplBtn}
                onClick={() => {
                  onSpaceChange({ ...tpl.space })
                  setShowTemplates(false)
                }}>
                <span style={{ fontSize: 18 }}>{tpl.icon}</span>
                <span style={{ fontSize: 10, marginTop: 2, color: '#ccc', lineHeight: 1.2, textAlign: 'center' }}>
                  {tpl.label.replace(/^.\s/, '')}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div style={s.toolbar}>
        {[
          { id: TOOLS.EXIT,  icon: '🚪', label: 'Sortie',     tip: 'Cliquer sur un bord' },
          { id: TOOLS.WALL,  icon: '🧱', label: 'Cloison',    tip: 'Glisser pour tracer' },
          { id: TOOLS.SPAWN, icon: '👥', label: 'Départ',     tip: 'Glisser pour délimiter' },
          { id: TOOLS.ZONE,  icon: '🐢', label: 'Zone lente', tip: 'Glisser pour zone vitesse réduite' },
          { id: TOOLS.ERASE, icon: '✕',  label: 'Effacer',    tip: 'Cliquer un élément' },
        ].map(t => (
          <button key={t.id} title={t.tip}
            onClick={() => setTool(t.id)}
            style={{ ...s.toolBtn, ...(tool === t.id ? s.toolActive : {}) }}>
            <span style={{ fontSize: 15 }}>{t.icon}</span>
            <span style={{ fontSize: 10, marginTop: 2 }}>{t.label}</span>
          </button>
        ))}
        <button title="Tout effacer"
          onClick={() => onSpaceChange({ ...space, exits: [], walls: [], spawn_area: null, speed_zones: [] })}
          style={{ ...s.toolBtn, marginLeft: 'auto', color: '#555' }}>
          <span style={{ fontSize: 15 }}>🗑</span>
          <span style={{ fontSize: 10, marginTop: 2 }}>Clear</span>
        </button>
      </div>

      {/* Paramètres sortie */}
      {tool === TOOLS.EXIT && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 6 }}>
          <div style={s.optRow}>
            <input placeholder="Nom de la sortie" value={exitLabel}
              onChange={e => setExitLabel(e.target.value)}
              style={{ ...s.inp, flex: 1 }} />
            <input type="number" min={0.5} max={10} step={0.5} value={exitWidth}
              onChange={e => setExitWidth(e.target.value)}
              style={{ ...s.inp, width: 52 }} />
            <span style={s.inpUnit}>m large</span>
          </div>
          <div style={s.optRow}>
            <span style={{ ...s.inpUnit, minWidth: 'max-content' }}>⏰ Ouvre à</span>
            <input type="number" min={0} step={5} placeholder="0s"
              value={exitOpenAt} onChange={e => setExitOpenAt(e.target.value)}
              style={{ ...s.inp, width: 56 }} />
            <span style={s.inpUnit}>s &nbsp;/ Ferme à</span>
            <input type="number" min={0} step={5} placeholder="fin"
              value={exitCloseAt} onChange={e => setExitCloseAt(e.target.value)}
              style={{ ...s.inp, width: 56 }} />
            <span style={s.inpUnit}>s &nbsp;(vide = toujours)</span>
          </div>
        </div>
      )}

      {/* Paramètres zone de vitesse */}
      {tool === TOOLS.ZONE && (
        <div style={s.optRow}>
          <input placeholder="Nom (escaliers, foule…)" value={zoneLabel}
            onChange={e => setZoneLabel(e.target.value)}
            style={{ ...s.inp, flex: 1 }} />
          <input type="range" min={0.1} max={1.0} step={0.05} value={zoneFactor}
            onChange={e => setZoneFactor(e.target.value)}
            style={{ width: 80 }} />
          <span style={s.inpUnit}>×{parseFloat(zoneFactor).toFixed(2)} vitesse</span>
        </div>
      )}

      {/* Hint contextuel */}
      <div style={s.hint}>
        {tool === TOOLS.EXIT  && <><span style={{ color: BORDER_HOVER_COLOR }}>▲</span> Approche un bord (il devient jaune) puis clique</>}
        {tool === TOOLS.WALL  && '🧱 Glisse pour tracer une cloison intérieure'}
        {tool === TOOLS.SPAWN && '👥 Glisse pour définir la zone de départ des agents'}
        {tool === TOOLS.ZONE  && '🐢 Glisse pour définir une zone à vitesse réduite (escaliers, foule…)'}
        {tool === TOOLS.ERASE && '✕ Clique sur une sortie, cloison, zone ou spawn pour supprimer'}
        {cursor && <span style={{ marginLeft: 8, color: '#444', fontSize: 10 }}>({cursor.x}, {cursor.y})m</span>}
      </div>

      {/* SVG */}
      <svg ref={svgRef} width={W} height={H} style={s.svg}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={() => { setCursor(null); setHoveredBorder(null); setDrawing(false) }}
      >
        <rect x={0} y={0} width={W} height={H} fill="#111128" />
        {gridLines}

        {/* Zones de vitesse */}
        {(space.speed_zones || []).map((z, i) => {
          const hov = tool===TOOLS.ERASE && hoveredItem?.type==='zone' && hoveredItem.idx===i
          const alpha = Math.round((1 - z.speed_factor) * 0.45 * 255).toString(16).padStart(2,'0')
          return (
            <g key={i}
              style={{ cursor: tool===TOOLS.ERASE ? 'pointer' : 'default' }}
              onMouseEnter={() => setHoveredItem({ type:'zone', idx:i })}
              onMouseLeave={() => setHoveredItem(null)}
              onClick={() => onErase('zone', i)}
            >
              <rect x={z.x*scale} y={z.y*scale} width={z.width*scale} height={z.height*scale}
                fill={hov ? `#e74c3c${alpha}` : `#1abc9c${alpha}`}
                stroke={hov ? '#e74c3c' : '#1abc9c'}
                strokeWidth={1.5} strokeDasharray="6 3"/>
              <text x={z.x*scale + z.width*scale/2} y={z.y*scale + z.height*scale/2}
                fill={hov ? '#e74c3c' : '#1abc9c'} fontSize={8}
                textAnchor="middle" dominantBaseline="middle"
                style={{ pointerEvents:'none', userSelect:'none' }}>
                {z.label || 'Zone'} ×{z.speed_factor}
              </text>
            </g>
          )
        })}

        {/* Zone spawn */}
        {sa && (
          <>
            <rect x={sa.x*scale} y={sa.y*scale} width={sa.width*scale} height={sa.height*scale}
              fill="#3498db14"
              stroke={tool===TOOLS.ERASE && hoveredItem?.type==='spawn' ? '#e74c3c' : '#3498db'}
              strokeWidth={1.5} strokeDasharray="5 3"
              style={{ cursor: tool===TOOLS.ERASE ? 'pointer' : 'default' }}
              onMouseEnter={() => setHoveredItem({ type:'spawn' })}
              onMouseLeave={() => setHoveredItem(null)}
              onClick={() => onErase('spawn', 0)}
            />
            <text x={sa.x*scale + sa.width*scale/2} y={sa.y*scale + sa.height*scale/2}
              fill="#3498db66" fontSize={9} textAnchor="middle" dominantBaseline="middle"
              style={{ pointerEvents:'none', userSelect:'none' }}>
              max {Math.floor(sa.width*sa.height*4)} pers.
            </text>
          </>
        )}

        {/* Cloisons */}
        {space.walls.map((w, i) => {
          const hov = tool===TOOLS.ERASE && hoveredItem?.type==='wall' && hoveredItem.idx===i
          return (
            <line key={i}
              x1={w.x1*scale} y1={w.y1*scale} x2={w.x2*scale} y2={w.y2*scale}
              stroke={hov ? '#e74c3c' : '#7777cc'} strokeWidth={hov ? 5 : 3} strokeLinecap="round"
              style={{ cursor: tool===TOOLS.ERASE ? 'pointer' : 'default' }}
              onMouseEnter={() => setHoveredItem({ type:'wall', idx:i })}
              onMouseLeave={() => setHoveredItem(null)}
              onClick={() => onErase('wall', i)}
            />
          )
        })}

        {/* Bords du rectangle avec ouvertures */}
        {WALLS.map(side => (
          <WallWithExits key={side} side={side} space={space} scale={scale} W={W} H={H}
            color={borderStroke(side)}
            exits={space.exits.filter(e => e.wall === side)}
          />
        ))}

        {/* Sorties (segment vert) */}
        {space.exits.map((exit, i) => {
          const seg = exitSegment(exit)
          if (!seg) return null
          const hov = tool===TOOLS.ERASE && hoveredItem?.type==='exit' && hoveredItem.idx===i
          const cx = (seg.x1+seg.x2)/2
          const cy = (seg.y1+seg.y2)/2
          const isVert = exit.wall==='left' || exit.wall==='right'
          const dx = isVert ? (exit.wall==='left' ? -14 : 14) : 0
          const dy = isVert ? 0 : (exit.wall==='top' ? -10 : 10)
          return (
            <g key={i}
              style={{ cursor: tool===TOOLS.ERASE ? 'pointer' : 'default' }}
              onMouseEnter={() => setHoveredItem({ type:'exit', idx:i })}
              onMouseLeave={() => setHoveredItem(null)}
              onClick={() => onErase('exit', i)}
            >
              <line x1={seg.x1} y1={seg.y1} x2={seg.x2} y2={seg.y2}
                stroke={hov ? '#e74c3c' : EXIT_COLOR}
                strokeWidth={hov ? 7 : 5} strokeLinecap="round"/>
              <text x={cx+dx} y={cy+dy} fill={EXIT_COLOR} fontSize={8}
                textAnchor="middle" dominantBaseline="middle"
                style={{ pointerEvents:'none', userSelect:'none' }}>
                {exit.label}
              </text>
            </g>
          )
        })}

        {/* Preview wall */}
        {tool===TOOLS.WALL && preview && (
          <line x1={startPt.x*scale} y1={startPt.y*scale}
            x2={cursor.x*scale} y2={cursor.y*scale}
            stroke="#7777cc55" strokeWidth={2} strokeDasharray="5 4"/>
        )}

        {/* Preview spawn */}
        {tool===TOOLS.SPAWN && preview && (
          <rect
            x={Math.min(startPt.x,cursor.x)*scale} y={Math.min(startPt.y,cursor.y)*scale}
            width={Math.abs(cursor.x-startPt.x)*scale} height={Math.abs(cursor.y-startPt.y)*scale}
            fill="#3498db0d" stroke="#3498db55" strokeWidth={1} strokeDasharray="4 3"/>
        )}

        {/* Preview zone de vitesse */}
        {tool===TOOLS.ZONE && preview && (
          <rect
            x={Math.min(startPt.x,cursor.x)*scale} y={Math.min(startPt.y,cursor.y)*scale}
            width={Math.abs(cursor.x-startPt.x)*scale} height={Math.abs(cursor.y-startPt.y)*scale}
            fill="#1abc9c15" stroke="#1abc9c66" strokeWidth={1} strokeDasharray="5 3"/>
        )}

        {/* Preview exit : ligne verte sur le bord survolé */}
        {tool===TOOLS.EXIT && cursor && hoveredBorder && (() => {
          const ew = parseFloat(exitWidth) || 1.5
          const half = ew / 2
          let x1, y1, x2, y2
          switch (hoveredBorder) {
            case 'top':    x1=(cursor.x-half)*scale; y1=0;  x2=(cursor.x+half)*scale; y2=0; break
            case 'bottom': x1=(cursor.x-half)*scale; y1=H;  x2=(cursor.x+half)*scale; y2=H; break
            case 'left':   x1=0; y1=(cursor.y-half)*scale;  x2=0;  y2=(cursor.y+half)*scale; break
            case 'right':  x1=W; y1=(cursor.y-half)*scale;  x2=W;  y2=(cursor.y+half)*scale; break
            default: return null
          }
          return <line x1={x1} y1={y1} x2={x2} y2={y2}
            stroke={EXIT_COLOR} strokeWidth={5} strokeLinecap="round" opacity={0.6}/>
        })()}

        {/* Curseur crosshair */}
        {cursor && (
          <>
            <line x1={cursor.x*scale} y1={0} x2={cursor.x*scale} y2={H} stroke="#ffffff09" strokeWidth={1}/>
            <line x1={0} y1={cursor.y*scale} x2={W} y2={cursor.y*scale} stroke="#ffffff09" strokeWidth={1}/>
          </>
        )}
      </svg>

      {/* Légende */}
      <div style={s.legend}>
        <span style={s.li}><span style={{ color:EXIT_COLOR }}>━━</span> {space.exits.length} sortie{space.exits.length!==1?'s':''}</span>
        <span style={s.li}><span style={{ color:'#7777cc' }}>━</span> {space.walls.length} cloison{space.walls.length!==1?'s':''}</span>
        {sa && <span style={s.li}><span style={{ color:'#3498db' }}>⬚</span> {sa.width.toFixed(1)}×{sa.height.toFixed(1)}m ({spawnM2.toFixed(0)}m²)</span>}
        {(space.speed_zones||[]).length > 0 && (
          <span style={s.li}><span style={{ color:'#1abc9c' }}>⬚</span> {space.speed_zones.length} zone{space.speed_zones.length!==1?'s':''} de vitesse</span>
        )}
        {space.exits.some(e => e.open_at != null || e.close_at != null) && (
          <span style={s.li}><span style={{ color:'#e0c97a' }}>⏰</span> portes dynamiques actives</span>
        )}
      </div>
    </div>
  )
}

function WallWithExits({ side, space, scale, W, H, color, exits }) {
  const len = (side === 'top' || side === 'bottom') ? space.width : space.height
  let open = exits.map(e => [e.offset - e.width/2, e.offset + e.width/2])
  open.sort((a, b) => a[0] - b[0])

  const segments = []
  let pos = 0
  for (const [a, b] of open) {
    if (a > pos) segments.push([pos, a])
    pos = Math.max(pos, b)
  }
  if (pos < len) segments.push([pos, len])

  return (
    <>
      {segments.map(([a, b], i) => {
        let x1, y1, x2, y2
        switch (side) {
          case 'top':    x1=a*scale; y1=0;       x2=b*scale; y2=0;       break
          case 'bottom': x1=a*scale; y1=H;        x2=b*scale; y2=H;       break
          case 'left':   x1=0;       y1=a*scale;  x2=0;       y2=b*scale; break
          case 'right':  x1=W;       y1=a*scale;  x2=W;       y2=b*scale; break
          default: return null
        }
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2}
          stroke={color} strokeWidth={3} strokeLinecap="square"/>
      })}
    </>
  )
}

function DimInput({ label, value, min, max, onChange }) {
  return (
    <div style={{ display:'flex', alignItems:'center', gap:3 }}>
      <span style={{ fontSize:10, color:'#555' }}>{label}</span>
      <input type="number" min={min} max={max} value={value}
        onChange={e => onChange(Math.max(min, Math.min(max, parseFloat(e.target.value)||min)))}
        style={{ width:44, padding:'3px 5px', background:'#1a1a2e', border:'1px solid #333',
                 borderRadius:4, color:'#ccc', fontSize:12, textAlign:'center' }} />
    </div>
  )
}

const s = {
  header:   { display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:10 },
  title:    { fontSize:13, fontWeight:600, color:'#e0c97a' },
  dims:     { display:'flex', alignItems:'center', gap:4 },
  dimSep:   { color:'#444', fontSize:12 },
  dimUnit:  { color:'#555', fontSize:11 },
  miniBtn:  { padding:'3px 7px', border:'1px solid #333', borderRadius:4, color:'#888', cursor:'pointer', fontSize:12 },
  templatePanel: { background:'#12122a', border:'1px solid #2a2a4a', borderRadius:8, padding:'10px 12px', marginBottom:10 },
  tplBtn:   { display:'flex', flexDirection:'column', alignItems:'center', padding:'8px 10px', minWidth:72,
              background:'#1a1a3a', border:'1px solid #2a2a4a', borderRadius:8, cursor:'pointer',
              transition:'border-color 0.15s', gap:3 },
  toolbar:  { display:'flex', gap:5, marginBottom:7 },
  toolBtn:  { display:'flex', flexDirection:'column', alignItems:'center', padding:'5px 8px',
              background:'#1a1a2e', border:'1px solid #2a2a3e', borderRadius:6,
              color:'#666', cursor:'pointer', minWidth:52, lineHeight:1.2 },
  toolActive:{ background:'#22224a', border:'1px solid #e0c97a', color:'#e0c97a' },
  optRow:   { display:'flex', alignItems:'center', gap:6, marginBottom:6 },
  inp:      { padding:'4px 7px', background:'#1a1a2e', border:'1px solid #333', borderRadius:4, color:'#ccc', fontSize:12 },
  inpUnit:  { color:'#555', fontSize:11, whiteSpace:'nowrap' },
  hint:     { fontSize:11, color:'#555', minHeight:16, marginBottom:5 },
  svg:      { border:'1px solid #2a2a3e', borderRadius:6, display:'block', cursor:'crosshair' },
  legend:   { display:'flex', flexWrap:'wrap', gap:10, marginTop:7 },
  li:       { fontSize:10, color:'#555', display:'flex', alignItems:'center', gap:4 },
}
