import React, { useId, useState } from 'react';
import { Plus, Minus, Maximize2, Navigation } from 'lucide-react';
import { places, nodes, edges } from './data.js';

const trees = [[55,55],[78,82],[112,62],[143,102],[77,125],[117,137],[240,63],[280,85],[300,53],[493,55],[515,80],[505,112],[731,65],[759,47],[861,68],[859,102],[72,250],[56,289],[96,309],[119,349],[55,381],[120,414],[321,127],[320,163],[327,330],[302,359],[487,280],[502,310],[472,371],[527,417],[566,403],[708,381],[741,421],[792,422],[849,398],[864,349],[707,169],[721,202],[866,226],[830,245],[57,199],[502,199]];

function Building({ x, y, w, h, color = '#d4dcd4', windows = true }) {
  return <g>
    <rect x={x + 4} y={y + 9} width={w} height={h} rx="3" fill="#8c9e94" opacity=".17" />
    <path d={`M${x} ${y + h - 4}h${w}v13h-${w}Z`} fill="#b4c0b3" />
    <rect x={x} y={y} width={w} height={h} rx="3" fill={color} stroke="#b9c7b7" strokeWidth="1.5" />
    <rect x={x + 6} y={y + 6} width={w - 12} height={h - 12} rx="2" fill="#e9e9df" stroke="#c7cfc0" />
    {windows && Array.from({ length: Math.floor((w - 14) / 16) }, (_, i) => <rect key={i} x={x + 11 + i * 16} y={y + h - 5} width="8" height="6" rx="1" fill="#6d9389" />)}
    <rect x={x + w / 2 - 7} y={y + h - 1} width="14" height="12" rx="1" fill="#537c6d" />
  </g>;
}

export function MapDrawing({ selected = 'library', onSelect, route, zoom = 1, hero = false }) {
  const uid = useId().replace(/:/g, '');
  const width = 900 / zoom;
  const height = 480 / zoom;
  return <svg className={`campus-drawing ${hero ? 'hero-drawing' : ''}`} viewBox={`${(900 - width) / 2} ${(480 - height) / 2} ${width} ${height}`} role={hero ? undefined : 'img'} aria-label={hero ? undefined : 'Illustrated sample campus map. Select a building to see its details.'} aria-hidden={hero || undefined}>
    <defs>
      <pattern id={`dots-${uid}`} width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r=".7" fill="#adc1a5" opacity=".2" /></pattern>
      <filter id={`shadow-${uid}`} x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#3b5944" floodOpacity=".18" /></filter>
    </defs>
    <rect width="900" height="480" fill="#eaf0e4" />
    <rect width="900" height="480" fill={`url(#dots-${uid})`} />
    <path d="M0 20Q130-20 173 25L199 106Q157 193 10 168Z" fill="#dce8d3" />
    <path d="M28 337Q73 317 110 347T176 389Q161 449 101 442T28 337" fill="#bdd9d9" stroke="#dce8d3" strokeWidth="12" />
    <path d="M470 255Q486 236 540 253L567 364Q516 390 461 342Z" fill="#dce8d3" />
    <path d="M701 31Q773 0 900 17V210Q848 216 828 189L715 153Z" fill="#dce8d3" />
    <path d="M0 461H900M18 0V480M884 0V480" fill="none" stroke="#d4ddce" strokeWidth="24" />
    <path d="M0 461H900M18 0V480M884 0V480" fill="none" stroke="#fafbf6" strokeWidth="18" />
    <path d="M0 461H900" fill="none" stroke="#d3dbc9" strokeDasharray="12 12" strokeWidth="1" />
    {edges.map(e => <path key={`${e.from}-${e.to}`} d={`M${nodes[e.from].x} ${nodes[e.from].y}L${nodes[e.to].x} ${nodes[e.to].y}`} fill="none" stroke={e.accessible ? '#d8dfce' : '#bccbb5'} strokeWidth={e.accessible ? 18 : 7} />)}
    {edges.filter(e => e.accessible).map(e => <path key={`${e.from}-${e.to}`} d={`M${nodes[e.from].x} ${nodes[e.from].y}L${nodes[e.to].x} ${nodes[e.to].y}`} fill="none" stroke="#fafbf6" strokeWidth="13" />)}
    <rect x="725" y="266" width="126" height="83" rx="5" fill="#a8c7a2" stroke="#8eb18b" strokeWidth="4" />
    <rect x="732" y="274" width="112" height="67" fill="none" stroke="#edf4e9" strokeWidth="2" />
    <path d="M788 274V341M732 308H844" fill="none" stroke="#edf4e9" strokeWidth="2" />
    <circle cx="788" cy="308" r="16" fill="none" stroke="#edf4e9" strokeWidth="2" />
    <Building x={352} y={119} w={103} h={52} />
    <Building x={363} y={29} w={88} h={38} color="#d3d8cd" />
    <Building x={576} y={71} w={47} h={65} />
    <Building x={630} y={71} w={69} h={42} />
    <Building x={632} y={122} w={68} h={35} />
    <Building x={756} y={85} w={91} h={49} color="#d9d6c7" />
    <Building x={757} y={144} w={43} h={39} color="#d9d6c7" />
    <Building x={808} y={144} w={40} h={39} color="#d9d6c7" />
    <Building x={155} y={124} w={75} h={44} color="#dcd8cc" />
    <Building x={128} y={250} w={73} h={42} />
    <Building x={350} y={280} w={105} h={48} color="#dcd8cc" />
    <Building x={573} y={285} w={79} h={40} color="#dfd7c5" />
    <rect x="547" y="293" width="20" height="34" rx="2" fill="#d3c7a9" />
    {[298,314,330].map(x => <g key={x}><circle cx={x} cy="287" r="8" fill="#f3ecd6" stroke="#c9c8ab" /><circle cx={x} cy="287" r="2" fill="#b0bda1" /></g>)}
    <rect x="377" y="370" width="50" height="11" rx="5" fill="#b9cfa9" />
    {trees.map(([x, y], i) => <g key={i}><ellipse cx={x + 3} cy={y + 5} rx="12" ry="7" fill="#678562" opacity=".12" /><rect x={x - 1} y={y} width="3" height="10" fill="#a4b195" /><circle cx={x} cy={y - 5} r={i % 3 === 0 ? 13 : 10} fill={['#a8c798','#b4cfa4','#9ebf90'][i % 3]} /><circle cx={x - 3} cy={y - 8} r="5" fill="#c1d9b1" opacity=".65" /></g>)}
    <text x="499" y="294" textAnchor="middle" className="map-zone">THE GREEN</text>
    <text x="99" y="395" textAnchor="middle" className="map-zone">CAMPUS LAKE</text>
    <text x="530" y="451" textAnchor="middle" className="map-zone">UNIVERSITY AVENUE</text>
    {route && route.path.length > 1 && <polyline points={route.path.map(id => `${nodes[id].x},${nodes[id].y}`).join(' ')} fill="none" stroke="#2c7158" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" className="route-line" />}
    {places.map(p => <g key={p.id} transform={`translate(${p.x} ${p.y})`} className={onSelect ? 'map-marker' : ''} role={onSelect ? 'button' : undefined} tabIndex={onSelect ? 0 : undefined} aria-label={onSelect ? `View ${p.name}` : undefined} aria-pressed={onSelect ? selected === p.id : undefined} onClick={onSelect ? () => onSelect(p.id) : undefined} onKeyDown={onSelect ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(p.id); } } : undefined}>
      <circle cy="-7" r={selected === p.id ? 17 : 13} fill={selected === p.id ? '#285e48' : '#fff'} stroke={selected === p.id ? '#fff' : '#ccd9c4'} strokeWidth="2" filter={`url(#shadow-${uid})`} />
      <path d="M-4-12a5 5 0 0 1 8 0c0 4-4 8-4 8s-4-4-4-8Z" fill={selected === p.id ? '#fff' : '#3b6d53'} /><circle cy="-11" r="1.6" fill={selected === p.id ? '#3b6d53' : '#fff'} />
      {!hero && <><rect x={-p.name.length * 2.8 - 7} y="14" width={p.name.length * 5.6 + 14} height="21" rx="5" fill="#fff" fillOpacity=".92" /><text y="28" textAnchor="middle" className="map-label">{p.name}</text></>}
    </g>)}
  </svg>;
}

export function CampusMap({ selected, onSelect, route, large = false }) {
  const [zoom, setZoom] = useState(1);
  return <div className={`map-canvas ${large ? 'large' : ''}`}>
    <MapDrawing selected={selected} onSelect={onSelect} route={route} zoom={zoom} />
    <div className="map-top-label"><span className="status-dot" /> SAMPLE CAMPUS MAP</div>
    <div className="map-compass"><Navigation size={17} fill="currentColor" /><span>N</span></div>
    <div className="map-controls"><button aria-label="Zoom in" disabled={zoom >= 1.8} onClick={() => setZoom(z => Math.min(1.8, z + .2))}><Plus size={17} /></button><button aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom(z => Math.max(1, z - .2))}><Minus size={17} /></button><button aria-label="Reset map view" onClick={() => setZoom(1)}><Maximize2 size={15} /></button></div>
    <div className="map-scale"><span />200 m <small>approx.</small></div>
  </div>;
}

export function ItemArt({ kind = 'backpack', className = '' }) {
  return <svg className={`item-art ${className}`} viewBox="0 0 240 160" aria-hidden="true">
    <ellipse cx="120" cy="136" rx="52" ry="7" fill="#243e34" opacity=".09" />
    {kind === 'headphones' ? <g transform="rotate(-12 120 80)"><path d="M78 91V68a43 43 0 0 1 86 0v24" fill="none" stroke="#35413e" strokeWidth="14" /><path d="M79 66a43 43 0 0 1 84 0" fill="none" stroke="#5d6862" strokeWidth="7" /><rect x="69" y="78" width="26" height="45" rx="11" fill="#303a37" /><rect x="78" y="82" width="17" height="37" rx="7" fill="#57625b" /><rect x="148" y="78" width="26" height="45" rx="11" fill="#303a37" /><rect x="148" y="82" width="17" height="37" rx="7" fill="#57625b" /></g>
    : kind === 'bottle' ? <g transform="rotate(12 120 80)"><rect x="103" y="21" width="35" height="19" rx="6" fill="#56758b" /><rect x="98" y="35" width="45" height="98" rx="16" fill="#7bafcc" /><rect x="102" y="41" width="9" height="82" rx="4" fill="#bdd9e8" opacity=".65" /><path d="M110 23v-5q12-9 23 0v5" fill="none" stroke="#47677c" strokeWidth="4" /><path d="M99 110h44" stroke="#6798b4" strokeWidth="2" /></g>
    : kind === 'keys' ? <g transform="rotate(-23 120 80)"><circle cx="110" cy="53" r="22" fill="none" stroke="#a6aaa0" strokeWidth="5" /><path d="M103 72v49h12v-8h8v-8h-10V73" fill="#b9bbb0" stroke="#949b90" strokeWidth="2" /><path d="m119 67 26 42-10 7-5-8-8 4-5-8 9-5-17-26" fill="#d5c6a4" stroke="#b5a382" strokeWidth="2" /><rect x="80" y="65" width="28" height="46" rx="6" fill="#5b8d64" /><circle cx="95" cy="74" r="3" fill="#dfe8d9" /></g>
    : <g transform="rotate(-7 120 80)"><path d="M106 34v-7q14-12 28 0v8" fill="none" stroke="#836952" strokeWidth="6" /><rect x="85" y="35" width="74" height="99" rx="23" fill="#b89775" /><rect x="93" y="42" width="59" height="70" rx="18" fill="#c3a383" /><rect x="98" y="90" width="48" height="36" rx="9" fill="#a98a69" /><path d="M102 99h40" stroke="#80664f" strokeWidth="2" /><rect x="112" y="58" width="19" height="12" rx="2" fill="#e9dcc4" /><path d="M83 65q-15 30 2 55M160 65q15 30-2 55" fill="none" stroke="#947654" strokeWidth="5" /></g>}
  </svg>;
}
