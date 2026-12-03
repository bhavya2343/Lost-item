import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Maximize2, X } from 'lucide-react';
import { campus, getPlace, googleDirections, places } from './data.js';

let mapsScriptPromise = null;

function loadGoogleMaps(apiKey) {
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (mapsScriptPromise) return mapsScriptPromise;
  mapsScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`;
    script.async = true;
    script.defer = true;
    const timer = setTimeout(() => {
      mapsScriptPromise = null;
      reject(new Error('Google Maps timed out.'));
    }, 15000);
    script.onload = () => {
      clearTimeout(timer);
      if (window.google?.maps?.Map) resolve(window.google.maps);
      else {
        mapsScriptPromise = null;
        reject(new Error('Google Maps could not initialize.'));
      }
    };
    script.onerror = () => {
      clearTimeout(timer);
      mapsScriptPromise = null;
      reject(new Error('Google Maps could not load.'));
    };
    document.head.appendChild(script);
  });
  return mapsScriptPromise;
}

function lpuEmbedUrl(place, showCampusOverview = false) {
  if (showCampusOverview || !place) {
    return `https://maps.google.com/maps?q=Lovely+Professional+University,Phagwara,Punjab&ll=${campus.centre[0]},${campus.centre[1]}&z=16&output=embed`;
  }
  const label = encodeURIComponent(`${place.name}, Lovely Professional University`);
  return `https://maps.google.com/maps?q=${place.lat},${place.lng}+(${label})&ll=${place.lat},${place.lng}&z=17&output=embed`;
}

export default function GoogleCampusMap({ selected = 'library', onSelect, route, compact = false, category = 'All' }) {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const routeRef = useRef(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const [jsReady, setJsReady] = useState(false);
  const [jsFailed, setJsFailed] = useState(false);
  const [mapType, setMapType] = useState('roadmap');
  const [expanded, setExpanded] = useState(false);
  const [overviewLock, setOverviewLock] = useState(false);

  const selectedPlace = getPlace(selected) || getPlace('library');
  const useJsApi = Boolean(apiKey) && !jsFailed;

  useEffect(() => {
    setOverviewLock(false);
  }, [selected]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = e => { if (e.key === 'Escape') setExpanded(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [expanded]);

  useEffect(() => {
    if (!useJsApi || !containerRef.current) return;
    let cancelled = false;
    loadGoogleMaps(apiKey).then(maps => {
      if (cancelled || !containerRef.current) return;
      const [sw, ne] = campus.bounds;
      const map = new maps.Map(containerRef.current, {
        center: { lat: campus.centre[0], lng: campus.centre[1] },
        zoom: compact ? 15 : 16,
        minZoom: 15,
        maxZoom: 20,
        mapTypeId: mapType,
        streetViewControl: false,
        fullscreenControl: false,
        mapTypeControl: false,
        restriction: {
          latLngBounds: {
            south: sw[0] - 0.0025,
            west: sw[1] - 0.0025,
            north: ne[0] + 0.0025,
            east: ne[1] + 0.0025,
          },
          strictBounds: true,
        },
      });
      mapRef.current = map;
      setJsReady(true);
    }).catch(() => {
      if (!cancelled) setJsFailed(true);
    });
    return () => {
      cancelled = true;
      markersRef.current.forEach(m => m.setMap(null));
      markersRef.current = [];
      routeRef.current?.setMap(null);
      routeRef.current = null;
      mapRef.current = null;
      setJsReady(false);
    };
  }, [apiKey, useJsApi, compact]);

  useEffect(() => {
    if (mapRef.current && window.google?.maps) {
      mapRef.current.setMapTypeId(mapType);
    }
  }, [mapType]);

  useEffect(() => {
    const map = mapRef.current;
    const maps = window.google?.maps;
    if (!map || !maps || !jsReady) return;

    markersRef.current.forEach(m => m.setMap(null));
    markersRef.current = [];

    const visiblePlaces = places.filter(p => category === 'All' || p.category === category || p.id === selected);
    for (const p of visiblePlaces) {
      const active = p.id === selected;
      const marker = new maps.Marker({
        map,
        position: { lat: p.lat, lng: p.lng },
        title: p.block ? `Block ${p.block} · ${p.name}` : p.name,
        zIndex: active ? 200 : 10,
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: active ? 8 : 5.5,
          fillColor: active ? '#c17347' : '#536d62',
          fillOpacity: 1,
          strokeColor: '#fffdf6',
          strokeWeight: active ? 2.5 : 1.5,
        },
      });
      marker.addListener('click', () => onSelectRef.current?.(p.id));
      markersRef.current.push(marker);
    }

    if (selectedPlace && !compact) {
      map.panTo({ lat: selectedPlace.lat, lng: selectedPlace.lng });
      if ((map.getZoom() || 16) < 17) map.setZoom(17);
    }
  }, [selected, category, jsReady, compact, selectedPlace]);

  useEffect(() => {
    const map = mapRef.current;
    const maps = window.google?.maps;
    if (!map || !maps || !jsReady) return;
    routeRef.current?.setMap(null);
    routeRef.current = null;
    if (route?.coordinates?.length > 1) {
      const path = route.coordinates.map(([lat, lng]) => ({ lat, lng }));
      routeRef.current = new maps.Polyline({
        map,
        path,
        strokeColor: '#c17347',
        strokeOpacity: 0.95,
        strokeWeight: 5,
      });
      const bounds = new maps.LatLngBounds();
      path.forEach(pt => bounds.extend(pt));
      map.fitBounds(bounds, 45);
    }
  }, [route, jsReady]);

  function resetCampusView() {
    if (mapRef.current && window.google?.maps) {
      const [sw, ne] = campus.bounds;
      mapRef.current.fitBounds({ south: sw[0], west: sw[1], north: ne[0], east: ne[1] });
    } else {
      setOverviewLock(true);
    }
  }

  return (
    <div className={`lpu-map google-campus-map ${compact ? 'compact' : ''} ${expanded ? 'expanded' : ''}`}>
      {useJsApi ? (
        <div className="leaflet-surface" ref={containerRef} role="region" aria-label="Google Maps view of LPU campus" />
      ) : (
        <iframe
          className="google-map-iframe"
          title={`Google Maps · ${overviewLock ? 'Lovely Professional University' : selectedPlace?.name || 'LPU Campus'}`}
          src={lpuEmbedUrl(selectedPlace, overviewLock)}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
        />
      )}

      <div className="map-action-stack">
        <button aria-label="Fit LPU campus" title="Fit LPU campus" onClick={resetCampusView}>
          <Maximize2 size={16} />
        </button>
        <button aria-label={expanded ? 'Exit full map' : 'Expand map'} onClick={() => setExpanded(v => !v)}>
          {expanded ? <X size={18} /> : <ArrowUpRight size={19} />}
        </button>
      </div>

      <div className="google-map-bar">
        {useJsApi ? (
          <div className="google-map-types" role="group" aria-label="Google map type">
            {[['roadmap', 'Map'], ['hybrid', 'Satellite']].map(([id, label]) => (
              <button key={id} className={mapType === id ? 'active' : ''} onClick={() => setMapType(id)}>{label}</button>
            ))}
          </div>
        ) : (
          <span className="google-map-badge">LPU Campus · Google Maps</span>
        )}
        <a
          className="google-map-external"
          href={googleDirections(selectedPlace)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open in Google Maps <ArrowUpRight size={13} />
        </a>
      </div>
    </div>
  );
}
