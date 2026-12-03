import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Crosshair, Layers, Maximize2, Minus, Plus, X } from 'lucide-react';
import { geography, places, getPlace, campus, buildingRecords } from './data.js';
import IllustratedMap from './IllustratedMap.jsx';
import GoogleCampusMap from './GoogleCampusMap.jsx';

const SW = campus.bounds[0], NE = campus.bounds[1];
const centreLat = (SW[0] + NE[0]) / 2;
const scaleX = Math.cos(centreLat * Math.PI / 180);
const spanY = NE[0] - SW[0], spanX = (NE[1] - SW[1]) * scaleX;
const scale = Math.min(850 / spanX, 650 / spanY);
const project = ([lng, lat]) => [450 + (lng - (SW[1] + NE[1]) / 2) * scaleX * scale, 350 - (lat - centreLat) * scale];
const points = coordinates => coordinates.map(p => project(p).join(',')).join(' ');
const categoryColor = p => p.category === 'Food' ? '#c67b44' : p.category === 'Health' ? '#b86562' : p.category === 'Housing' ? '#8f819d' : '#536d62';
const htmlText = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function GeoDrawing({ selected, onSelect, onBuilding, route, simple = false }) {
  return <svg className="geo-drawing" viewBox="0 0 900 700" role={onSelect ? 'group' : 'img'} aria-label="LPU geographic campus map with mapped buildings and roads">
    <rect width="900" height="700" fill="#efeee8" />
    <polygon points={points(geography.boundary)} fill="#f7f6ef" stroke="#c69c6d" strokeWidth="1.5" strokeDasharray="5 5" />
    {geography.green.map(g => <polygon key={g.id} points={points(g.coordinates)} fill={['pitch', 'sports_centre'].includes(g.type) ? '#cfdbc5' : '#dce3ce'} stroke="#c9d3bb" strokeWidth=".5" />)}
    {geography.roads.map(r => <polyline key={r.id} points={points(r.coordinates)} stroke="#dddcd4" strokeWidth={r.type === 'footway' ? 2 : 5} fill="none" strokeLinecap="round" />)}
    {geography.roads.map(r => <polyline key={r.id} points={points(r.coordinates)} stroke="#fffef8" strokeWidth={r.type === 'footway' ? 1 : 3} fill="none" strokeLinecap="round" />)}
    {geography.buildings.map(b => <polygon key={b.id} className="building-footprint" data-building-id={b.id} points={points(b.coordinates)} fill="#e0d6c8" stroke="#baaa93" strokeWidth=".8" onClick={() => onBuilding?.(b.id)} role={onBuilding ? 'button' : undefined} tabIndex={onBuilding ? 0 : undefined} aria-label={onBuilding ? `Inspect building ${b.id}` : undefined} onKeyDown={e => { if (onBuilding && ['Enter', ' '].includes(e.key)) { e.preventDefault(); onBuilding(b.id); } }} />)}
    {route?.coordinates?.length > 1 && <polyline className="route-line" points={points(route.coordinates.map(([lat, lng]) => [lng, lat]))} stroke="#c17347" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
    {places.filter(p => !simple || p.priority === 1 || p.id === selected).map(p => {
      const [x, y] = project([p.lng, p.lat]), active = p.id === selected;
      return <g key={p.id} transform={`translate(${x} ${y})`} role={onSelect ? 'button' : undefined} tabIndex={onSelect ? 0 : undefined} aria-label={onSelect ? `View ${p.name}` : undefined} onClick={onSelect ? () => onSelect(p.id) : undefined} onKeyDown={onSelect ? e => { if (['Enter', ' '].includes(e.key)) { e.preventDefault(); onSelect(p.id); } } : undefined} className="geo-marker">
        <circle r={active ? 7 : p.priority === 1 ? 5 : 3} fill={active ? '#c17347' : categoryColor(p)} stroke="#fffdf7" strokeWidth="2" />
        {!simple && (p.priority === 1 || active) && <><rect x="10" y="-10" width={p.name.length * 5.1 + 14} height="20" rx="5" fill="#fffef9" stroke="#e4dfd4" /><text x="17" y="3" fontSize="9" fontFamily="sans-serif" fill="#4f5b4d">{p.name}</text></>}
      </g>;
    })}
  </svg>;
}

function GeographicMap({ selected = 'library', onSelect, onBuilding, buildingNotes = {}, route, compact = false, category = 'All', onLocate, mode, onModeChange }) {
  const container = useRef(null), mapRef = useRef(null), routeRef = useRef(null), markersRef = useRef(new Map()), footprintsRef = useRef(new Map());
  const selectionRef = useRef(onSelect); selectionRef.current = onSelect;
  const buildingSelectRef = useRef(onBuilding), notesRef = useRef(buildingNotes), lastSelectedRef = useRef(selected); buildingSelectRef.current = onBuilding; notesRef.current = buildingNotes;
  const selectedRef = useRef(selected), updateLabelsRef = useRef(null), allLabelsRef = useRef(false); selectedRef.current = selected;
  const [allLabels, setAllLabels] = useState(false); allLabelsRef.current = allLabels;
  const [ready, setReady] = useState(false), [expanded, setExpanded] = useState(false), [message, setMessage] = useState('');
  const satellite = mode === 'satellite';
  const [locating, setLocating] = useState(false);
  const LRef = useRef(null), satelliteRef = useRef(null), vectorRef = useRef(null);
  useEffect(() => {
    if (!container.current?.clientWidth) return;
    let cancelled = false;
    import('leaflet').then(module => {
      if (cancelled) return;
      const L = module.default; LRef.current = L;
      const map = L.map(container.current, { zoomControl: false, attributionControl: true, zoomAnimation: false, markerZoomAnimation: false, fadeAnimation: false, zoomSnap: .25, minZoom: 15, maxZoom: 20, scrollWheelZoom: !compact, maxBounds: L.latLngBounds(campus.bounds).pad(.08), maxBoundsViscosity: .85 }).fitBounds(campus.bounds, { padding: [22, 22] });
      mapRef.current = map;
      map.createPane('campusGeography').style.zIndex = 350;
      map.attributionControl.setPrefix(false); map.attributionControl.addAttribution('<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>');
      const vector = L.layerGroup().addTo(map); vectorRef.current = vector;
      const surfaceOptions = { pane: 'campusGeography', interactive: false };
      L.polygon(geography.boundary.map(([lng, lat]) => [lat, lng]), { ...surfaceOptions, color: '#c29b72', weight: 1.5, dashArray: '5 6', fillColor: '#f8f6ef', fillOpacity: 1 }).addTo(vector);
      for (const g of geography.green) L.polygon(g.coordinates.map(([lng, lat]) => [lat, lng]), { ...surfaceOptions, color: '#cad4bd', weight: .7, fillColor: '#dce4cf', fillOpacity: 1 }).addTo(vector);
      for (const road of geography.roads) {
        const coords = road.coordinates.map(([lng, lat]) => [lat, lng]);
        L.polyline(coords, { ...surfaceOptions, color: '#dedbd1', weight: road.type === 'footway' ? 3 : 8 }).addTo(vector);
        L.polyline(coords, { ...surfaceOptions, color: '#fffdf8', weight: road.type === 'footway' ? 1.5 : 5 }).addTo(vector);
      }
      for (const b of buildingRecords) {
        const polygon = L.polygon(b.coordinates.map(([lng, lat]) => [lat, lng]), { pane: 'campusGeography', className: 'building-footprint', color: '#8e9d89', weight: 1.2, fillColor: '#d8dfc9', fillOpacity: .7, bubblingMouseEvents: false }).addTo(vector);
        polygon.bindTooltip(htmlText(b.title), { className: 'campus-building-label', sticky: true });
        polygon.on('click', () => buildingSelectRef.current?.(b.id));
        polygon.on('mouseover', () => polygon.setStyle({ weight: 3, color: '#dba456', fillOpacity: .55 }));
        polygon.on('mouseout', () => polygon.setStyle({ weight: 1.2, color: '#8e9d89', fillOpacity: satelliteRef.current ? .12 : .7 }));
        footprintsRef.current.set(b.id, polygon);
      }
      for (const p of places) {
        const marker = L.circleMarker([p.lat, p.lng], { radius: 5, color: '#fffdf6', weight: 2, fillColor: categoryColor(p), fillOpacity: 1, bubblingMouseEvents: false });
        marker.bindTooltip(p.block ? `Block ${p.block}${p.id === 'library' ? ' · Library' : ''}` : p.name, { permanent: false, direction: 'auto', className: 'campus-map-label', offset: [7, 0] });
        marker.on('click', () => selectionRef.current?.(p.id)); marker.addTo(map); markersRef.current.set(p.id, marker);
      }
      const updateLabels = () => {
        for (const p of places) {
          const marker = markersRef.current.get(p.id);
          const code = p.block || (/boys.*hostel.*?(\d+)/i.exec(p.name)?.[1] ? `BH${/boys.*hostel.*?(\d+)/i.exec(p.name)[1]}` : /girls.*hostel.*?(\d+)/i.exec(p.name)?.[1] ? `GH${/girls.*hostel.*?(\d+)/i.exec(p.name)[1]}` : null);
          const permanent = p.id === selectedRef.current || (!compact && (allLabelsRef.current || (code && map.getZoom() >= 15.5))) || ['gate', 'uni-mall', 'health'].includes(p.id);
          const label = !compact && code ? code : p.name;
          const direction = code && !compact ? 'center' : map.latLngToContainerPoint([p.lat, p.lng]).y < 80 ? 'bottom' : 'auto';
          if (marker.getTooltip().options.permanent === permanent && marker.getTooltip().options.direction === direction && marker.getTooltip().getContent() === label) continue;
          marker.unbindTooltip().bindTooltip(htmlText(label), { permanent, direction, className: code && !compact ? 'campus-block-label' : 'campus-map-label', offset: direction === 'center' ? [0, 0] : direction === 'bottom' ? [0, 10] : [7, 0] });
        }
        for (const b of buildingRecords) {
          const polygon = footprintsRef.current.get(b.id), note = notesRef.current[b.id];
          const title = note?.name || b.title;
          polygon.unbindTooltip().bindTooltip(htmlText(title), { permanent: Boolean(note) && map.getZoom() >= 16, className: note ? 'campus-note-label' : 'campus-building-label', sticky: !note });
        }
      };
      updateLabelsRef.current = updateLabels;
      map.on('zoomend moveend', updateLabels); updateLabels();
      L.control.scale({ imperial: false, position: 'bottomleft', maxWidth: 80 }).addTo(map);
      setReady(true);
      const observer = new ResizeObserver(() => map.invalidateSize()); observer.observe(container.current);
      map._campusObserver = observer;
    }).catch(() => setMessage('Interactive map unavailable. The local geographic map is shown below.'));
    return () => { cancelled = true; mapRef.current?._campusObserver?.disconnect(); if (mapRef.current) { mapRef.current.off('zoomend moveend', updateLabelsRef.current); mapRef.current.remove(); } updateLabelsRef.current = null; mapRef.current = null; markersRef.current.clear(); footprintsRef.current.clear(); };
  }, [compact]);
  useEffect(() => {
    const map = mapRef.current, L = LRef.current;
    if (!map || !L || !ready) return;
    for (const p of places) {
      const m = markersRef.current.get(p.id), active = p.id === selected;
      m.setStyle({ radius: active ? 8 : 5, fillColor: active ? '#c17347' : categoryColor(p), weight: active ? 3 : 2 });
      if (category === 'All' || p.category === category || active) { if (!map.hasLayer(m)) m.addTo(map); } else if (map.hasLayer(m)) map.removeLayer(m);
    }
    updateLabelsRef.current?.();
    const p = getPlace(selected); if (p && !compact && lastSelectedRef.current !== selected) map.setView([p.lat, p.lng], Math.max(map.getZoom(), 17), { animate: false });
    lastSelectedRef.current = selected;
  }, [selected, category, ready, compact]);
  useEffect(() => { if (ready) updateLabelsRef.current?.(); }, [allLabels, buildingNotes, ready]);
  useEffect(() => {
    if (!mapRef.current || !ready) return;
    if (routeRef.current) mapRef.current.removeLayer(routeRef.current);
    if (route?.coordinates?.length > 1) { routeRef.current = LRef.current.polyline(route.coordinates, { className: 'route-line', color: '#c17347', weight: 5, opacity: .95, lineCap: 'round' }).addTo(mapRef.current); mapRef.current.fitBounds(routeRef.current.getBounds(), { padding: [45, 45], maxZoom: 18 }); }
  }, [route, ready]);
  useEffect(() => {
    const map = mapRef.current, L = LRef.current;
    if (!map || !L || !ready) return;
    if (satellite) {
      const layer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { attribution: 'Imagery © Esri, Maxar, Earthstar Geographics', maxZoom: 20 }).addTo(map);
      layer.on('tileerror', () => setMessage('Satellite imagery could not load. Switch to Campus for the local map.')); satelliteRef.current = layer;
      vectorRef.current.eachLayer(layer => { if (layer.setStyle && layer.options.fill) layer.setStyle({ fillOpacity: .12 }); });
    } else { if (satelliteRef.current) map.removeLayer(satelliteRef.current); satelliteRef.current = null; vectorRef.current.eachLayer(layer => { if (layer.setStyle && layer.options.fill) layer.setStyle({ fillOpacity: .85 }); }); setMessage(''); }
  }, [satellite, ready]);
  useEffect(() => { if (expanded) { const escape = e => { if (e.key === 'Escape') setExpanded(false); }; document.addEventListener('keydown', escape); return () => document.removeEventListener('keydown', escape); } }, [expanded]);
  function locate() {
    if (!navigator.geolocation) { setMessage('Your browser does not support location. Choose a starting place instead.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(pos => {
      const point = { id: 'current', name: 'Your location', lat: pos.coords.latitude, lng: pos.coords.longitude };
      if (point.lat < SW[0] - .002 || point.lat > NE[0] + .002 || point.lng < SW[1] - .002 || point.lng > NE[1] + .002) { setMessage('You’re outside LPU. Choose a campus starting point to plan your walk.'); setLocating(false); return; }
      onLocate?.(point); setLocating(false); setMessage('Your location is shown for this session.');
      if (mapRef.current) { LRef.current.circleMarker([point.lat, point.lng], { radius: 7, color: '#fff', weight: 3, fillColor: '#5689ba', fillOpacity: 1 }).addTo(mapRef.current); mapRef.current.setView([point.lat, point.lng], 18); }
    }, () => { setLocating(false); setMessage('Location was unavailable. Choose a starting place instead.'); }, { timeout: 10000, enableHighAccuracy: true });
  }
  return <div className={`lpu-map ${compact ? 'compact' : ''} ${expanded ? 'expanded' : ''} ${satellite ? 'satellite' : ''}`}>
    <div className="leaflet-surface" ref={container} role="region" aria-label="Interactive LPU campus map" />
    {!ready && <div className="geo-fallback"><GeoDrawing selected={selected} onSelect={onSelect} onBuilding={onBuilding} route={route} simple={compact} /></div>}
    {!compact && <button className={`map-label-toggle ${allLabels ? 'active' : ''}`} aria-label="Show all map labels" aria-pressed={allLabels} onClick={() => setAllLabels(v => !v)}><Layers size={14} />{allLabels ? 'All labels on' : 'Show all labels'}</button>}
    <div className="map-action-stack"><button aria-label="Zoom in" onClick={() => mapRef.current?.zoomIn()}><Plus size={19} /></button><button aria-label="Zoom out" onClick={() => mapRef.current?.zoomOut()}><Minus size={19} /></button><button aria-label="Fit LPU campus" onClick={() => mapRef.current?.fitBounds(campus.bounds, { padding: [25, 25] })}><Maximize2 size={16} /></button><button aria-label={expanded ? 'Exit full map' : 'Expand map'} onClick={() => setExpanded(v => !v)}>{expanded ? <X size={18} /> : <ArrowUpRight size={19} />}</button></div>
    {!compact && <button className="locate-me" onClick={locate} disabled={locating}><Crosshair size={16} />{locating ? 'Locating…' : 'Locate me'}</button>}
    <div className="map-north" aria-hidden="true">N<span>↑</span></div>
    {message && <div className="map-message" role="status">{message}<button aria-label="Dismiss map message" onClick={() => setMessage('')}><X size={14} /></button></div>}
    {!ready && <div className="map-attribution"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a></div>}
  </div>;
}

export default function LpuMap(props) {
  const [internalMode, setInternalMode] = useState(props.route ? 'campus' : 'illustrated');
  const mode = props.viewMode ?? internalMode;
  const setMode = value => { setInternalMode(value); props.onViewChange?.(value); };
  const previousSelected = useRef(props.selected);
  useEffect(() => { if (props.route) setMode('campus'); }, [props.route]);
  useEffect(() => { if (props.selectedReference) setMode('illustrated'); }, [props.selectedReference]);
  useEffect(() => {
    if (previousSelected.current !== props.selected && !props.selectedReference && !props.compact && mode === 'illustrated') setMode('campus');
    previousSelected.current = props.selected;
  }, [props.selected, props.selectedReference, props.compact, mode]);
  return <div className={`map-view-shell ${props.compact ? 'compact' : ''}`}>
    <div className="map-view-switch" role="group" aria-label="Map view">{[['illustrated', 'Illustrated'], ['campus', 'Campus'], ['satellite', 'Satellite'], ['google', 'Google Maps']].map(([id, label]) => <button key={id} className={mode === id ? 'active' : ''} aria-pressed={mode === id} onClick={() => setMode(id)}>{label}</button>)}</div>
    {mode === 'illustrated' ? <IllustratedMap {...props} /> : mode === 'google' ? <GoogleCampusMap {...props} /> : <GeographicMap {...props} mode={mode} onModeChange={setMode} />}
  </div>;
}
