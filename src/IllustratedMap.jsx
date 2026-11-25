import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Maximize2, Minus, Plus, X } from 'lucide-react';
import { referenceBlocks, referenceSource } from './lpu-reference.js';

export default function IllustratedMap({ selectedReference, selected, onReferenceSelect, compact, filterIds }) {
  const container = useRef(null), mapRef = useRef(null), markersRef = useRef(new Map());
  const selectRef = useRef(onReferenceSelect); selectRef.current = onReferenceSelect;
  const [ready, setReady] = useState(false), [expanded, setExpanded] = useState(false);
  const bounds = [[0, 0], [referenceSource.height, referenceSource.width]];
  useEffect(() => {
    if (!container.current?.clientWidth) return;
    let cancelled = false;
    let observer;
    import('leaflet').then(module => {
      if (cancelled) return;
      const L = module.default;
      const map = L.map(container.current, { crs: L.CRS.Simple, zoomControl: false, attributionControl: false, zoomAnimation: false, markerZoomAnimation: false, fadeAnimation: false, minZoom: -3, maxZoom: 2, zoomSnap: .25, scrollWheelZoom: !compact, maxBounds: L.latLngBounds(bounds).pad(.3) });
      mapRef.current = map;
      L.imageOverlay(referenceSource.image, bounds, { alt: 'LPU isometric campus illustration by Takur Akhil Teja Talla, 2020', className: 'illustrated-campus-image' }).addTo(map);
      for (const b of referenceBlocks.filter(b => b.point)) {
        const dense = Number(b.block) >= 25 && Number(b.block) <= 38;
        const marker = L.marker([referenceSource.height - b.point[1], b.point[0]], { icon: L.divIcon({ className: `illustrated-hotspot ${dense ? 'dense' : ''}`, html: `<span>${b.block}</span>`, iconSize: [24, 24], iconAnchor: [12, 12] }), keyboard: true, title: `Block ${b.block}: ${b.name}`, alt: `Block ${b.block}: ${b.name}` });
        marker.bindTooltip(`Block ${b.block} · ${b.name}`, { direction: 'top', className: 'campus-map-label' });
        marker.on('click', () => selectRef.current?.(b.id));
        marker.addTo(map); markersRef.current.set(b.id, marker);
      }
      map.fitBounds(bounds, { padding: [14, 55] });
      const scaleLabels = () => container.current?.classList.toggle('overview-scale', map.getZoom() < -.75);
      map.on('zoomend', scaleLabels); scaleLabels();
      observer = new ResizeObserver(() => map.invalidateSize()); observer.observe(container.current);
      setReady(true);
    });
    return () => { cancelled = true; observer?.disconnect(); mapRef.current?.remove(); mapRef.current = null; markersRef.current.clear(); };
  }, [compact]);
  useEffect(() => {
    if (!ready) return;
    for (const b of referenceBlocks.filter(b => b.point)) {
      const el = markersRef.current.get(b.id)?.getElement();
      el?.classList.toggle('is-selected', b.id === selectedReference || (!selectedReference && b.placeId === selected));
      el?.classList.toggle('is-muted', filterIds != null && !filterIds.includes(b.id));
    }
    const block = referenceBlocks.find(b => b.id === selectedReference);
    if (block?.point) mapRef.current.setView([referenceSource.height - block.point[1], block.point[0]], Math.max(mapRef.current.getZoom(), -.5), { animate: false });
  }, [selectedReference, selected, filterIds, ready]);
  useEffect(() => {
    if (!expanded) return;
    const escape = e => { if (e.key === 'Escape') setExpanded(false); };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [expanded]);
  return <div className={`lpu-map illustrated-map ${compact ? 'compact' : ''} ${expanded ? 'expanded' : ''}`}>
    <div ref={container} className="leaflet-surface" role="region" aria-label="Illustrated LPU campus map with clickable numbered blocks" />
    {!ready && <div className="illustrated-fallback"><svg viewBox={`0 0 ${referenceSource.width} ${referenceSource.height}`} role="group" aria-label="Illustrated LPU campus map"><image href={referenceSource.image} width={referenceSource.width} height={referenceSource.height} />{referenceBlocks.filter(b => b.point).map(b => <g key={b.id} role="button" tabIndex={0} aria-label={`Block ${b.block}: ${b.name}`} onClick={() => onReferenceSelect?.(b.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onReferenceSelect?.(b.id); } }} transform={`translate(${b.point.join(' ')})`}><circle r="18" fill={selectedReference === b.id ? '#a66b42' : '#fffdf8'} stroke="#a66b42" strokeWidth="3" /><text textAnchor="middle" y="6" fill={selectedReference === b.id ? '#fff' : '#3d453a'} fontSize="18" fontWeight="700">{b.block}</text></g>)}</svg></div>}
    <div className="map-action-stack"><button aria-label="Zoom in" onClick={() => mapRef.current?.zoomIn()}><Plus size={19} /></button><button aria-label="Zoom out" onClick={() => mapRef.current?.zoomOut()}><Minus size={19} /></button><button aria-label="Fit LPU campus" onClick={() => mapRef.current?.fitBounds(bounds, { padding: [14, 55] })}><Maximize2 size={17} /></button><button aria-label={expanded ? 'Exit full map' : 'Expand map'} onClick={() => setExpanded(v => !v)}>{expanded ? <X size={18} /> : <ArrowUpRight size={19} />}</button></div>
    {!compact && <div className="illustrated-hint">Click a block number to explore</div>}
    <a className="illustration-credit" href={referenceSource.url} target="_blank" rel="noopener noreferrer">2020 illustration · {referenceSource.author}<ArrowUpRight size={11} /></a>
  </div>;
}
