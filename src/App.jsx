import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, ArrowLeftRight, Bell, Bookmark, BookOpen, Building2, Bus, Check, CheckCircle2, ChevronDown, ChevronRight, CircleHelp, Coffee, Compass, FileText, GraduationCap, Heart, HeartHandshake, Home, LayoutGrid, Map, MapPin, Menu, Navigation, PackageSearch, Plus, Search, ShieldCheck, SlidersHorizontal, Sparkles, Trees, Trophy, Upload, Users, Footprints as Walk, X } from 'lucide-react';
import { CampusMap, ItemArt, MapDrawing } from './Illustrations.jsx';
import CampusHero from './CampusHero.jsx';
import { places, nodes, seedItems, itemCategories, getPlace, findRoute, formatDate, today, validReports } from './data.js';

const icons = { library: BookOpen, graduation: GraduationCap, coffee: Coffee, users: Users, heart: Heart, sport: Trophy, home: Home, building: Building2, bus: Bus };
const pages = {
  overview: { title: 'Make yourself at home.', subtitle: 'Your campus essentials, all in one place.', label: 'Overview', icon: LayoutGrid },
  map: { title: 'Your next stop, sorted.', subtitle: 'Find a place. Take the easy way there.', label: 'Campus map', icon: Map },
  'lost-found': { title: 'Lost things. Found connections.', subtitle: 'A little community spirit brings things back home.', label: 'Lost & found', icon: PackageSearch },
  services: { title: 'Campus life, made easier.', subtitle: 'From your first coffee to your next big idea.', label: 'Campus services', icon: Building2 },
  saved: { title: 'Your familiar favourites.', subtitle: 'Keep the places you love a little closer.', label: 'Saved places', icon: Bookmark },
  reports: { title: 'A little help, kept together.', subtitle: 'Your item reports and recovery notes on this device.', label: 'My reports', icon: FileText },
  help: { title: 'We all need a little direction.', subtitle: 'Everything you need to get started with Campusly.', label: 'Help & support', icon: CircleHelp },
};

function useStored(key, fallback, validate) {
  const [value, setValue] = useState(() => {
    try { const stored = JSON.parse(localStorage.getItem(key)); return validate(stored) ? stored : fallback; } catch { return fallback; }
  });
  const [error, setError] = useState('');
  function save(next) {
    setValue(next);
    try { localStorage.setItem(key, JSON.stringify(next)); setError(''); } catch { setError('Your browser could not save this change. It is available until you close or reload this page. Try a smaller photo or allow browser storage.'); }
  }
  return [value, save, error];
}

function Icon({ name, ...props }) { const Component = icons[name] || MapPin; return <Component {...props} />; }
function Action({ children, onClick, secondary = false, className = '', type = 'button', disabled = false }) {
  return <button className={`button ${secondary ? 'secondary' : 'primary'} ${className}`} type={type} onClick={onClick} disabled={disabled}>{children}</button>;
}
function LinkButton({ children, onClick }) { return <button className="text-link" onClick={onClick}>{children}<ArrowRight size={15} /></button>; }
function Empty({ icon: Component = Search, title, children, action }) { return <div className="empty-state"><div className="empty-icon"><Component size={28} /></div><h3>{title}</h3><p>{children}</p>{action}</div>; }

function Modal({ title, children, onClose, wide = false }) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => { const dialog = ref.current; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} className={`modal ${wide ? 'wide' : ''}`} aria-labelledby={id} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="modal-header"><h2 id={id}>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={21} /></button></div>
    <div className="modal-body">{children}</div>
  </dialog>;
}

function PlaceCard({ place, saved, onSave, onOpen, onDirections }) {
  return <article className="place-card">
    <div className="place-card-top"><span className={`tile-icon ${place.color}`}><Icon name={place.icon} size={23} /></span><button className={`icon-button bookmark-button ${saved ? 'is-saved' : ''}`} aria-label={`${saved ? 'Unsave' : 'Save'} ${place.name}`} aria-pressed={saved} onClick={() => onSave(place.id)}><Bookmark size={18} fill={saved ? 'currentColor' : 'none'} /></button></div>
    <span className="eyebrow">{place.category}</span><button className="title-button" onClick={() => onOpen(place.id)}><h3>{place.name}</h3></button>
    <p>{place.description}</p><div className="place-meta"><MapPin size={14} />{place.zone}</div><div className="place-hours">{place.hours}</div>
    <button className="place-directions" onClick={() => onDirections(place.id)}><Navigation size={15} />Get directions<ArrowUpRight size={15} /></button>
  </article>;
}

function ItemCard({ item, onOpen, small = false }) {
  return <button className={`item-card ${small ? 'small' : ''}`} onClick={() => onOpen(item)}>
    <div className={`item-image ${item.color || 'sage'}`}>{item.photo ? <img src={item.photo} alt={item.title} /> : <ItemArt kind={item.art || (item.category === 'Electronics' ? 'headphones' : item.category === 'Keys & cards' ? 'keys' : 'backpack')} />}<span className={`item-status ${item.type.toLowerCase()}`}>{item.resolved ? 'Reunited' : item.type}</span></div>
    <div className="item-card-content"><h3>{item.title}</h3><p><MapPin size={13} />{getPlace(item.location)?.name}</p><span className="item-date">{formatDate(item.date)}<span>{item.sample ? 'Sample listing' : 'Your report'}</span></span></div>
  </button>;
}

async function readPhoto(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Please choose a JPG, PNG, or WebP photo.');
  if (file.size > 5 * 1024 * 1024) throw new Error('Please choose a photo smaller than 5 MB.');
  const source = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('That photo could not be opened.')); reader.readAsDataURL(file); });
  const img = await new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('That photo could not be opened.')); img.src = source; });
  const scale = Math.min(1, 800 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas'); canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', .78);
}

function ReportForm({ initialType = 'Lost', onSubmit }) {
  const [type, setType] = useState(initialType);
  const [photo, setPhoto] = useState('');
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  return <form onSubmit={e => { e.preventDefault(); const data = new FormData(e.currentTarget); const title = data.get('title').trim(); const description = data.get('description').trim(); if (title.length < 3 || description.length < 10) { setError('Add an item name with at least 3 characters and a description with at least 10.'); return; } onSubmit({ id: crypto.randomUUID(), title, description, category: data.get('category'), location: data.get('location'), date: data.get('date'), type, photo, color: type === 'Found' ? 'sage' : 'peach' }); }}>
    <p className="form-intro">{type === 'Lost' ? 'Tell us what you’re looking for. Every detail helps.' : 'Found something? Help it find its way home.'}</p>
    <div className="segmented"><button type="button" className={type === 'Lost' ? 'active' : ''} onClick={() => setType('Lost')}>I lost something</button><button type="button" className={type === 'Found' ? 'active' : ''} onClick={() => setType('Found')}>I found something</button></div>
    <label className="form-field">Item name<input name="title" placeholder="e.g. Blue backpack" minLength={3} maxLength={70} required /></label>
    <div className="form-row"><label className="form-field">Category<select name="category" required>{itemCategories.map(c => <option key={c}>{c}</option>)}</select></label><label className="form-field">{type === 'Lost' ? 'Last seen at' : 'Found at'}<select name="location" required>{places.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div>
    <label className="form-field">Date<input name="date" type="date" required max={today()} defaultValue={today()} /></label>
    <label className="form-field">A few helpful details<textarea name="description" rows={4} placeholder="Colour, brand, and where you last saw it. Keep personal information out of the description." minLength={10} maxLength={1000} required /></label>
    <label className="upload-field"><Upload size={19} /><span>{uploading ? 'Preparing your photo…' : photo ? 'Photo added — choose a different one' : 'Add a photo (optional)'}<small>JPG, PNG, or WebP · up to 5 MB</small></span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={async e => { const file = e.target.files?.[0]; if (!file) return; setUploading(true); setError(''); try { setPhoto(await readPhoto(file)); } catch (err) { setError(err.message); } finally { setUploading(false); } }} /></label>
    {photo && <img className="photo-preview" src={photo} alt="Your selected item" />}{error && <p className="form-error" role="alert">{error}</p>}
    <div className="preview-note"><ShieldCheck size={16} /><span>Preview: this report is saved on your device. It is not sent to campus staff.</span></div>
    <Action type="submit" disabled={uploading} className="full-width">Save report<ArrowRight size={16} /></Action>
  </form>;
}

export default function App() {
  const [page, setPage] = useState(() => pages[location.hash.slice(1)] ? location.hash.slice(1) : 'overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState('');
  const [search, setSearch] = useState('');
  const [saved, saveSaved, savedError] = useStored('campusly:saved:v1', [], v => Array.isArray(v) && v.every(id => places.some(p => p.id === id)));
  const [reports, saveReports, reportsError] = useStored('campusly:reports:v1', [], validReports);
  const [notes, saveNotes, notesError] = useStored('campusly:notes:v1', [], v => Array.isArray(v) && v.every(n => n && typeof n.id === 'string' && typeof n.itemId === 'string' && typeof n.title === 'string' && typeof n.note === 'string'));
  const [selected, setSelected] = useState('library');
  const [from, setFrom] = useState('gate');
  const [to, setTo] = useState('library');
  const [accessible, setAccessible] = useState(false);
  const [route, setRoute] = useState(null);
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeCategory, setPlaceCategory] = useState('All places');
  const [itemQuery, setItemQuery] = useState('');
  const [itemType, setItemType] = useState('All items');
  const [itemCategory, setItemCategory] = useState('All categories');
  const allItems = [...reports, ...seedItems];
  const currentPlace = getPlace(selected);
  const visiblePlaces = places.filter(p => (placeCategory === 'All places' || p.category === placeCategory) && `${p.name} ${p.category} ${p.description}`.toLowerCase().includes(placeQuery.toLowerCase().trim()));
  const visibleItems = allItems.filter(i => (itemType === 'All items' || i.type === itemType) && (itemCategory === 'All categories' || i.category === itemCategory) && `${i.title} ${i.description} ${getPlace(i.location)?.name}`.toLowerCase().includes(itemQuery.toLowerCase().trim()));

  useEffect(() => { const change = () => { setPage(pages[location.hash.slice(1)] ? location.hash.slice(1) : 'overview'); setMobileOpen(false); window.scrollTo({ top: 0 }); }; window.addEventListener('hashchange', change); return () => window.removeEventListener('hashchange', change); }, []);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 4500); return () => clearTimeout(timer); }, [toast]);
  function navigate(next) { if (page === next) { setMobileOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }); } else location.hash = next; }
  function toggleSave(id) { const exists = saved.includes(id); saveSaved(exists ? saved.filter(x => x !== id) : [...saved, id]); setToast(exists ? 'Place removed from your favourites.' : 'A familiar place, saved for later.'); }
  function directions(id) { setTo(id); setSelected(id); setRoute(findRoute(from, id, accessible)); setModal(null); navigate('map'); }
  function openPlace(id) { setSelected(id); setModal({ type: 'place', id }); }
  function openItem(item) { setModal({ type: 'item', item }); }
  function report(type = 'Lost') { setModal({ type: 'report', initialType: type }); }
  const placeProps = p => ({ key: p.id, place: p, saved: saved.includes(p.id), onSave: toggleSave, onOpen: openPlace, onDirections: directions });

  return <div className="app-shell">
    {mobileOpen && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
    <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
      <a href="#overview" className="brand" aria-label="Campusly overview"><span className="brand-mark"><Compass size={29} strokeWidth={1.7} /></span><span>campusly<span className="brand-dot">.</span></span></a>
      <div className="campus-label"><span className="campus-mini-icon"><Trees size={15} /></span><div>Greenfield Campus<small>600-acre demo campus</small></div></div>
      <div className="nav-caption">EXPLORE YOUR CAMPUS</div>
      <nav aria-label="Main navigation">{['overview', 'map', 'lost-found', 'services'].map(id => { const Component = pages[id].icon; return <a key={id} href={`#${id}`} className={`nav-item ${page === id ? 'active' : ''}`} aria-current={page === id ? 'page' : undefined}><Component size={19} /><span>{pages[id].label}</span>{id === 'lost-found' && <span className="nav-badge">{allItems.length}</span>}</a>; })}</nav>
      <div className="nav-caption second">A LITTLE MORE YOU</div>
      <nav aria-label="Personal navigation">{['saved', 'reports'].map(id => { const Component = pages[id].icon; return <a key={id} href={`#${id}`} className={`nav-item ${page === id ? 'active' : ''}`} aria-current={page === id ? 'page' : undefined}><Component size={19} /><span>{pages[id].label}</span>{id === 'saved' && saved.length > 0 && <span className="nav-badge">{saved.length}</span>}</a>; })}</nav>
      <div className="sidebar-bottom"><div className="kindness-card"><HeartHandshake size={28} strokeWidth={1.5} /><h3>Little acts. Big impact.</h3><p>Found something?<br />Make someone’s day.</p><button onClick={() => report('Found')}>Report a found item<ArrowUpRight size={15} /></button></div><a href="#help" className={`nav-item help-link ${page === 'help' ? 'active' : ''}`}><CircleHelp size={19} /><span>Help & support</span><ArrowUpRight size={15} /></a><div className="sidebar-footer"><span className="status-dot" />A campus that feels like home.</div></div>
    </aside>

    <main className="main-content" id="main-content">
      <header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={22} /></button><span className="topbar-breadcrumb">My campus<ChevronRight size={13} /><strong>{pages[page].label}</strong></span></div><div className="topbar-actions"><form className="global-search" onSubmit={e => { e.preventDefault(); if (search.trim()) setModal({ type: 'search', query: search.trim() }); }}><Search size={17} /><input aria-label="Search campus places and items" placeholder="Search places, things, anything…" value={search} onChange={e => setSearch(e.target.value)} /><kbd>↵</kbd></form><button className="icon-button notification-button" aria-label="Campus updates" onClick={() => setModal({ type: 'updates' })}><Bell size={20} /><span /></button><button className="avatar" aria-label="Open my reports" onClick={() => navigate('reports')}>Y</button></div></header>
      <div className="page-content"><div className="page-heading"><div><span className="eyebrow heading-eyebrow">YOUR CAMPUS, CONNECTED</span><h1>{pages[page].title}</h1><p>{pages[page].subtitle}</p></div><span className="community-label"><span className="status-dot" />A place for everyone</span></div>
      {(savedError || reportsError || notesError) && <div className="storage-error" role="alert">{savedError || reportsError || notesError}</div>}

      {page === 'overview' && <>
        <CampusHero onExplore={() => navigate('map')} onPlace={openPlace} />
        <div className="quick-actions">{[
          { icon: Navigation, title: 'Find your way', detail: 'Less wandering. More arriving.', color: 'sage', action: () => navigate('map') },
          { icon: PackageSearch, title: 'Lost something?', detail: 'Let’s get it back to you.', color: 'peach', action: () => navigate('lost-found') },
          { icon: Coffee, title: 'Campus essentials', detail: 'Good coffee. Helpful places.', color: 'lavender', action: () => navigate('services') },
          { icon: Bookmark, title: 'Your saved places', detail: 'Your go-to spots, one tap away.', color: 'blue', action: () => navigate('saved') },
        ].map(a => <button className="quick-action" key={a.title} onClick={a.action}><span className={`tile-icon ${a.color}`}><a.icon size={22} /></span><div><h3>{a.title}</h3><p>{a.detail}</p></div><ArrowUpRight size={17} /></button>)}</div>
        <div className="dashboard-grid"><section className="section-card map-preview"><div className="section-heading"><div><h2>A whole campus to explore<span className="small-pill">600 acres</span></h2><p>Your next favourite place is just around the corner.</p></div><LinkButton onClick={() => navigate('map')}>Open map</LinkButton></div><CampusMap selected={selected} onSelect={openPlace} /><div className="map-footer"><span><span className="legend-dot" />Academic & student spaces</span><span><span className="legend-dot light" />Green spaces</span><span>Made for a little exploring<Navigation size={13} /></span></div></section>
          <section className="section-card found-preview"><div className="section-heading"><div><h2>Finders, keep helping.</h2><p>A few things looking for their people.</p></div><span className="heart-badge"><Heart size={18} /></span></div><div className="small-item-grid">{allItems.filter(i => i.type === 'Found' && !i.resolved).slice(0, 2).map(i => <ItemCard key={i.id} item={i} small onOpen={openItem} />)}</div><div className="found-footer"><LinkButton onClick={() => navigate('lost-found')}>Browse lost & found</LinkButton><button className="small-report-button" onClick={() => report('Found')}><Plus size={15} />Report item</button></div></section></div>
        <section className="popular-section"><div className="section-heading"><div><h2>A few campus favourites</h2><p>Good places to start. Great places to come back to.</p></div><LinkButton onClick={() => navigate('services')}>All campus services</LinkButton></div><div className="popular-grid">{places.slice(0, 4).map(p => <button className="popular-place" key={p.id} onClick={() => openPlace(p.id)}><span className={`tile-icon ${p.color}`}><Icon name={p.icon} size={21} /></span><div><h3>{p.name}</h3><p>{p.category} · {p.zone}</p></div><ChevronRight size={17} /></button>)}</div></section>
      </>}

      {page === 'map' && <><div className="sample-banner"><Trees size={18} /><span>You’re exploring a sample campus. Routes and distances are illustrative.</span></div><div className="map-page-grid"><section className="section-card route-planner"><div className="section-heading"><div><h2>Where are we headed?</h2><p>Make your next walk a little easier.</p></div><Navigation size={22} /></div><form className="route-form" onSubmit={e => { e.preventDefault(); setRoute(findRoute(from, to, accessible)); setSelected(to); }}><label className="form-field">Starting point<select value={from} onChange={e => { setFrom(e.target.value); setRoute(null); }}>{places.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}</select></label><button type="button" className="swap-button" aria-label="Swap starting point and destination" onClick={() => { setFrom(to); setTo(from); setRoute(null); }}><ArrowLeftRight size={16} /></button><label className="form-field">Destination<select value={to} onChange={e => { setTo(e.target.value); setSelected(e.target.value); setRoute(null); }}>{places.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}</select></label><label className="checkbox-field"><input type="checkbox" checked={accessible} onChange={e => { setAccessible(e.target.checked); setRoute(null); }} /><span>Prefer a step-free route<small>Avoid the stairs shortcut.</small></span></label><Action type="submit" className="full-width">Find my route<ArrowRight size={16} /></Action></form>{route && <div className="route-result" aria-live="polite"><span className="route-result-icon"><Walk size={23} /></span><div><h3>{route.distance === 0 ? 'You’re already here!' : `${route.minutes} min walk`}</h3><p>{route.distance === 0 ? 'Choose a different destination to explore.' : `${route.distance.toLocaleString()} m · ${accessible ? 'Step-free path' : 'Shortest walking path'}`}</p></div>{route.path.length > 1 && <ol>{route.path.map(id => <li key={id}><span />{nodes[id].name}</li>)}</ol>}</div>}<div className="route-help"><ShieldCheck size={17} /><span>Follow campus signs and check local access when using a real campus map.</span></div></section><section className="section-card full-map"><CampusMap large selected={selected} route={route} onSelect={id => { setSelected(id); setTo(id); setRoute(null); }} /><div className="selected-place"><span className={`tile-icon ${currentPlace.color}`}><Icon name={currentPlace.icon} size={24} /></span><div><span className="eyebrow">{currentPlace.category}</span><h3>{currentPlace.name}</h3><p>{currentPlace.zone} · {currentPlace.hours}</p></div><button className="icon-button bookmark-button" aria-label={`${saved.includes(selected) ? 'Unsave' : 'Save'} ${currentPlace.name}`} aria-pressed={saved.includes(selected)} onClick={() => toggleSave(selected)}><Bookmark size={20} fill={saved.includes(selected) ? 'currentColor' : 'none'} /></button><Action secondary onClick={() => openPlace(selected)}>Details<ArrowUpRight size={15} /></Action></div></section></div><section className="map-destinations"><div className="section-heading"><div><h2>Or start with a familiar place</h2><p>Pick a campus destination.</p></div></div><div className="destination-chips">{places.map(p => <button key={p.id} className={selected === p.id ? 'active' : ''} onClick={() => { setSelected(p.id); setTo(p.id); setRoute(null); }}><Icon name={p.icon} size={16} />{p.name}</button>)}</div></section></>}

      {page === 'lost-found' && <><section className="lost-banner"><span className="lost-banner-icon"><HeartHandshake size={39} strokeWidth={1.4} /></span><div><h2>Good people. Happy reunions.</h2><p>Lost your keys? Found a bottle? You’re in the right place.</p></div><Action onClick={() => report('Lost')}><Plus size={17} />Report an item</Action></section><div className="filter-bar"><div className="segmented compact">{['All items', 'Found', 'Lost'].map(type => <button key={type} className={itemType === type ? 'active' : ''} onClick={() => setItemType(type)}>{type}</button>)}</div><div className="filters-right"><label className="inline-search"><Search size={17} /><input aria-label="Search lost and found" placeholder="Search for an item…" value={itemQuery} onChange={e => setItemQuery(e.target.value)} /></label><label className="filter-select"><SlidersHorizontal size={16} /><select aria-label="Item category" value={itemCategory} onChange={e => setItemCategory(e.target.value)}>{['All categories', ...itemCategories].map(c => <option key={c}>{c}</option>)}</select></label></div></div><div className="results-label">{visibleItems.length} {visibleItems.length === 1 ? 'item' : 'items'}<span>Sample listings & your device’s reports</span></div>{visibleItems.length ? <div className="items-grid">{visibleItems.map(i => <ItemCard key={i.id} item={i} onOpen={openItem} />)}</div> : <Empty title="No matches just yet." icon={PackageSearch} action={<Action secondary onClick={() => { setItemQuery(''); setItemType('All items'); setItemCategory('All categories'); }}>Clear filters</Action>}>Try a different name, place, or category.</Empty>}<div className="community-note"><Heart size={19} /><p>A helpful detail can make all the difference.<strong> Describe what makes your item yours.</strong></p></div></>}

      {page === 'services' && <><div className="filter-bar service-filters"><label className="inline-search"><Search size={17} /><input aria-label="Search campus services" placeholder="Find a place or service…" value={placeQuery} onChange={e => setPlaceQuery(e.target.value)} /></label><div className="category-tabs">{['All places', 'Study', 'Academic', 'Food', 'Services', 'Health'].map(c => <button key={c} className={placeCategory === c ? 'active' : ''} onClick={() => setPlaceCategory(c)}>{c}</button>)}</div></div><div className="results-label">{visiblePlaces.length} places to discover<span>Sample campus directory</span></div>{visiblePlaces.length ? <div className="places-grid">{visiblePlaces.map(p => <PlaceCard {...placeProps(p)} />)}</div> : <Empty title="Let’s look somewhere else." action={<Action secondary onClick={() => { setPlaceQuery(''); setPlaceCategory('All places'); }}>Clear filters</Action>}>Try a different place or choose another category.</Empty>}</>}

      {page === 'saved' && <>{saved.length ? <div className="places-grid">{places.filter(p => saved.includes(p.id)).map(p => <PlaceCard {...placeProps(p)} />)}</div> : <Empty icon={Bookmark} title="Your favourites start here." action={<Action onClick={() => navigate('services')}>Explore campus places<ArrowRight size={16} /></Action>}>Tap the bookmark on a place to keep it handy for your next campus day.</Empty>}</>}

      {page === 'reports' && <><div className="section-heading"><div><h2>Your item reports<span className="small-pill">{reports.length}</span></h2><p>Saved privately on this device.</p></div><Action onClick={() => report('Lost')}><Plus size={16} />New report</Action></div>{reports.length ? <div className="items-grid">{reports.map(i => <ItemCard key={i.id} item={i} onOpen={openItem} />)}</div> : <Empty icon={FileText} title="Nothing to keep track of. Yet.">Your lost and found reports will appear here after you save one.</Empty>}<section className="notes-section"><div className="section-heading"><div><h2>Recovery notes</h2><p>Details you’ve saved about items. Campus staff have not received these notes.</p></div></div>{notes.length ? <div className="notes-list">{notes.map(n => <article key={n.id} className="note-card"><span className="tile-icon sage"><FileText size={21} /></span><div><h3>{n.title}</h3><p>{n.note}</p><span className="eyebrow">Saved on your device</span></div></article>)}</div> : <p className="quiet-text">No recovery notes saved yet.</p>}</section></>}

      {page === 'help' && <div className="help-grid"><section className="section-card faq-card"><h2>A little guidance</h2>{[
        ['What is Campusly?', 'Campusly is your campus companion for finding places, exploring student services, and organising lost-and-found reports. This preview uses an illustrated fictional Greenfield Campus.'],
        ['How do I get directions?', 'Open Campus map, choose your starting point and destination, then select Find my route. You can request a step-free path. The route follows a sample network of campus walkways, so it is not suitable for real-world navigation yet.'],
        ['Who can see my reports?', 'Reports, photos, saved places, and recovery notes stay in this browser on this device. Other students and campus staff cannot see them. A shared database and campus accounts are needed before public launch.'],
        ['How do I recover an item?', 'Open an item and save a note describing its identifying details. In a real campus rollout, the student support desk should verify ownership and arrange collection. This preview does not send messages or arrange handovers.'],
        ['Where do I get urgent help?', 'For urgent help, contact your university’s security or health team using its official website, or your local emergency service. The places shown here are examples and do not provide a live emergency contact.'],
      ].map(([q, a]) => <details key={q}><summary>{q}<ChevronDown size={17} /></summary><p>{a}</p></details>)}</section><section className="help-community"><HeartHandshake size={46} strokeWidth={1.3} /><h2>A kinder campus starts with us.</h2><p>Look out for each other. Return what you find. Make a new place feel familiar.</p><Action onClick={() => report('Found')}>I found something<ArrowRight size={16} /></Action><span>Every little bit helps.</span></section></div>}

      <footer className="main-footer"><span><Compass size={14} />A little less lost. A little more connected.</span><span>Made for campus life<span className="footer-dot">·</span>Sample campus preview</span></footer></div>
    </main>

    {toast && <div className="toast" role="status"><CheckCircle2 size={19} />{toast}<button aria-label="Dismiss notification" onClick={() => setToast('')}><X size={15} /></button></div>}

    {modal?.type === 'report' && <Modal title="Let’s bring it back home." onClose={() => setModal(null)}><ReportForm initialType={modal.initialType} onSubmit={item => { saveReports([item, ...reports]); setModal(null); setToast('Your report was saved on this device.'); navigate('reports'); }} /></Modal>}
    {modal?.type === 'place' && (() => { const p = getPlace(modal.id); return <Modal title={p.name} onClose={() => setModal(null)}><div className={`place-modal-art ${p.color}`}><Icon name={p.icon} size={56} strokeWidth={1.2} /><span>{p.zone}</span></div><span className="eyebrow">{p.category} · Sample campus place</span><p className="detail-description">{p.description}</p><div className="detail-line"><MapPin size={18} /><span>{p.zone}</span></div><div className="detail-line"><Building2 size={18} /><span>{p.hours}<small>Illustrative opening hours</small></span></div><div className="amenity-tags">{p.amenities.map(a => <span key={a}><Check size={13} />{a}</span>)}</div><div className="modal-actions"><Action onClick={() => directions(p.id)}><Navigation size={16} />Get directions</Action><Action secondary onClick={() => toggleSave(p.id)}><Bookmark size={16} fill={saved.includes(p.id) ? 'currentColor' : 'none'} />{saved.includes(p.id) ? 'Saved' : 'Save place'}</Action></div>{p.id === 'center' && <button className="text-link centre-lost-link" onClick={() => { setModal(null); navigate('lost-found'); }}>Visit lost & found<ArrowRight size={15} /></button>}</Modal>; })()}
    {modal?.type === 'item' && <Modal title={modal.item.title} onClose={() => setModal(null)}><div className={`detail-item-image ${modal.item.color || 'sage'}`}>{modal.item.photo ? <img src={modal.item.photo} alt={modal.item.title} /> : <ItemArt kind={modal.item.art} />}<span className={`item-status ${modal.item.type.toLowerCase()}`}>{modal.item.resolved ? 'Reunited' : modal.item.type}</span></div><span className="eyebrow">{modal.item.category} · {modal.item.sample ? 'Sample listing' : 'Your report'}</span><p className="detail-description">{modal.item.description}</p><div className="detail-line"><MapPin size={18} /><span>{getPlace(modal.item.location)?.name}</span><button className="text-link" onClick={() => directions(modal.item.location)}>View on map<ArrowUpRight size={14} /></button></div><div className="detail-line"><FileText size={18} /><span>{modal.item.type} on {formatDate(modal.item.date)}</span></div>{reports.some(r => r.id === modal.item.id) ? <Action className="full-width" disabled={modal.item.resolved} onClick={() => { saveReports(reports.map(r => r.id === modal.item.id ? { ...r, resolved: true } : r)); setModal(null); setToast('A happy reunion! Your report is marked as reunited.'); }}>{modal.item.resolved ? <><CheckCircle2 size={16} />Marked as reunited</> : <><CheckCircle2 size={16} />Mark as reunited</>}</Action> : <><div className="preview-note"><ShieldCheck size={16} /><span>This is a sample listing. Recovery notes are saved on your device and are not sent to anyone.</span></div><Action className="full-width" onClick={() => setModal({ type: 'note', item: modal.item })}>{modal.item.type === 'Found' ? 'This might be mine' : 'I have information'}<ArrowRight size={16} /></Action></>}</Modal>}
    {modal?.type === 'note' && <Modal title="A detail can make a difference." onClose={() => setModal(null)}><p className="form-intro">Save identifying details about <strong>{modal.item.title}</strong> for your own follow-up.</p><form onSubmit={e => { e.preventDefault(); const note = new FormData(e.currentTarget).get('note').trim(); if (note.length < 10) return; saveNotes([{ id: crypto.randomUUID(), itemId: modal.item.id, title: modal.item.title, note }, ...notes]); setModal(null); setToast('Your recovery note was saved on this device.'); navigate('reports'); }}><label className="form-field">How can you identify this item?<textarea name="note" placeholder="Brand, unique markings, contents, or another identifying detail…" minLength={10} maxLength={1000} rows={5} required /></label><div className="preview-note"><ShieldCheck size={16} /><span>This note stays on your device. Campus staff have not been contacted.</span></div><Action type="submit" className="full-width">Save recovery note<ArrowRight size={16} /></Action></form></Modal>}
    {modal?.type === 'search' && <Modal title={`Results for “${modal.query}”`} onClose={() => setModal(null)} wide><div className="search-results"><h3>Campus places</h3>{places.filter(p => `${p.name} ${p.category} ${p.description}`.toLowerCase().includes(modal.query.toLowerCase())).map(p => <button key={p.id} className="search-result" onClick={() => openPlace(p.id)}><span className={`tile-icon ${p.color}`}><Icon name={p.icon} size={20} /></span><div><strong>{p.name}</strong><small>{p.category} · {p.zone}</small></div><ChevronRight size={16} /></button>)}{!places.some(p => `${p.name} ${p.category} ${p.description}`.toLowerCase().includes(modal.query.toLowerCase())) && <p className="quiet-text">No places match. Try “library” or “coffee”.</p>}<h3>Lost & found</h3>{allItems.filter(i => `${i.title} ${i.description} ${getPlace(i.location)?.name}`.toLowerCase().includes(modal.query.toLowerCase())).map(i => <button key={i.id} className="search-result" onClick={() => openItem(i)}><span className={`tile-icon ${i.color || 'sage'}`}><PackageSearch size={20} /></span><div><strong>{i.title}</strong><small>{i.type} · {getPlace(i.location)?.name}</small></div><ChevronRight size={16} /></button>)}{!allItems.some(i => `${i.title} ${i.description} ${getPlace(i.location)?.name}`.toLowerCase().includes(modal.query.toLowerCase())) && <p className="quiet-text">No items match. Try another name or campus location.</p>}</div></Modal>}
    {modal?.type === 'updates' && <Modal title="A little campus news." onClose={() => setModal(null)}><div className="update-card"><span className="tile-icon sage"><Trees size={24} /></span><div><span className="eyebrow">WELCOME TO THE PREVIEW</span><h3>There’s a whole campus to discover.</h3><p>Try a walking route, bookmark your favourite places, or save your first lost-and-found report.</p></div></div><div className="preview-note"><ShieldCheck size={16} /><span>Live campus announcements will be available after your university is connected.</span></div><Action onClick={() => { setModal(null); navigate('map'); }}>Let’s explore<ArrowRight size={16} /></Action></Modal>}
  </div>;
}
