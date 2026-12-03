import React, { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, ArrowLeftRight, Bell, Bookmark, BookOpen, Building2, Check, CheckCircle2, ChevronDown, ChevronRight, CircleHelp, Coffee, Compass, FileText, GraduationCap, Heart, HeartHandshake, Home, LayoutGrid, Map, MapPin, Menu, Navigation, PackageSearch, Phone, Plus, Search, ShieldCheck, SlidersHorizontal, Users, Footprints, X } from 'lucide-react';
import LpuMap from './LpuMap.jsx';
import CampusExplorer from './CampusExplorer.jsx';
import { referenceBlocks, referenceSource, getReferenceBlock, matchesReference } from './lpu-reference.js';
import { ItemArt } from './Illustrations.jsx';
import { AuthProvider, useAuth, accountStorageKey, accountRequest } from './auth.jsx';
import { AccountButton, AccountPage, SignInDialog } from './Account.jsx';
import { AdminPanel } from './AdminPanel.jsx';
import { NotificationBell, NotificationsPage, buildNotificationFeed } from './NotificationCenter.jsx';
import { useStored, Icon, Action, LinkButton, Empty, Modal, PlaceCard, ItemCard, ReportForm } from './ui.jsx';
import { campus, geography, sources, places, featuredPlaces, matchesPlace, seedItems, itemCategories, getPlace, findRoute, googleDirections, formatDate, validReports, itemLocation, getBuilding, metres } from './data.js';

const pageInfo = {
  overview: ['Find your place at LPU.', 'A big campus. A better way to get around.', LayoutGrid, 'Overview'],
  map: ['A little direction goes a long way.', 'Explore LPU’s buildings, landmarks, and mapped campus paths.', Map, 'Campus map'],
  'lost-found': ['Let’s bring it back home.', 'Lost something? Found something? Start here.', PackageSearch, 'Lost & found'],
  services: ['The useful side of campus life.', 'Places, services, and everyday essentials at LPU.', Building2, 'Campus directory'],
  saved: ['Your campus favourites.', 'The places you’ll come back to, kept close.', Bookmark, 'Saved places'],
  reports: ['Your reports, together.', 'Check the status of your item reports and review your recovery notes.', FileText, 'My reports'],
  help: ['A helping hand, right here.', 'Useful university links and a little guidance for campus life.', CircleHelp, 'Help & support'],
  account: ['A place for your campus life.', 'Your profile, saved places, and personal reports.', Users, 'My account'],
  notifications: ['Notification center', 'Live Lost & found item updates, reunions, and campus alerts for everyone.', Bell, 'Notifications'],
  admin: ['Admin panel', 'Manage campus moderation, users, roles, notices, and system settings.', ShieldCheck, 'Admin panel'],
};
function currentPage() {
  const page = location.hash.slice(1);
  return Object.hasOwn(pageInfo, page) ? page : 'overview';
}
const mapCategories = ['All', 'Academic', 'Study', 'Food', 'Housing', 'Services', 'Recreation', 'Health', 'Transport'];
const essentialLinks = [
  { name: 'UMS portal', text: 'Timetable, rooms & announcements', icon: GraduationCap, href: 'https://ums.lpu.in/' },
  { name: 'Library resources', text: 'Books, printing & study spaces', icon: BookOpen, href: sources.library },
  { name: 'Campus security', text: 'University safety & support', icon: ShieldCheck, href: sources.security },
];

export default function App() {
  return <AuthProvider><AccountSession /></AuthProvider>;
}

function AccountSession() {
  const { user } = useAuth();
  return <CampusApp key={user?.id || 'guest'} />;
}

function CampusApp() {
  const auth = useAuth();
  const storageKey = key => accountStorageKey(key, auth.user?.id);
  const [page, setPage] = useState(currentPage);
  const [mobile, setMobile] = useState(false), [modal, setModal] = useState(null), [toast, setToast] = useState('');
  const [query, setQuery] = useState(''), [directoryQuery, setDirectoryQuery] = useState(''), [directoryCategory, setDirectoryCategory] = useState('All');
  const [saved, saveSaved, savedError] = useStored(storageKey('campusly:lpu:saved:v1'), [], v => Array.isArray(v) && v.every(id => getPlace(id)));
  const [localReports, saveReports, reportsError] = useStored(storageKey('campusly:reports:v1'), [], validReports);
  const [board, setBoard] = useState({ enabled: false, items: [], mine: [] });
  const [boardError, setBoardError] = useState('');
  const [boardVersion, setBoardVersion] = useState(0);
  const [site, setSite] = useState({ settings: { helplinePhone: '01824-501227', allowPhotoUploads: 'true', requireReportApproval: 'true', siteBanner: '', maintenanceMode: 'false' }, categories: itemCategories, notifications: [], content: [], mapOverrides: [] });
  const [siteVersion, setSiteVersion] = useState(0);
  const [liveNotifications, setLiveNotifications] = useState([]);
  const [notifVersion, setNotifVersion] = useState(0);
  const [seenAt, setSeenAt] = useStored('campusly:notifications:seenAt:v1', 0, v => typeof v === 'number' && Number.isFinite(v));
  const [complaintStatus, setComplaintStatus] = useState({ pending: false, message: '', error: '' });
  const [buildingNotes, saveBuildingNotes] = useStored(storageKey('campusly:lpu:building-notes:v1'), {}, v => v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([id, n]) => getBuilding(id) && n && typeof n.name === 'string' && typeof n.details === 'string'));
  const [notes, saveNotes, notesError] = useStored(storageKey('campusly:notes:v1'), [], v => Array.isArray(v) && v.every(n => n && typeof n.id === 'string' && typeof n.title === 'string' && typeof n.note === 'string'));
  const [selected, setSelected] = useState('library'), [from, setFrom] = useState('gate'), [to, setTo] = useState('library');
  const [selectedReference, setSelectedReference] = useState(null);
  const [avoidStairs, setAvoidStairs] = useState(false), [route, setRoute] = useState(null), [routeAttempted, setRouteAttempted] = useState(false), [currentLocation, setCurrentLocation] = useState(null);
  const [mapQuery, setMapQuery] = useState(''), [mapCategory, setMapCategory] = useState('All');
  const [itemQuery, setItemQuery] = useState(''), [itemType, setItemType] = useState('All items'), [itemCategory, setItemCategory] = useState('All categories');
  const reports = [...board.mine, ...localReports];
  const allItems = [...localReports, ...board.items, ...seedItems];
  const notificationFeed = buildNotificationFeed({ serverNotifications: liveNotifications, localReports, boardItems: board.items }).map(item => ({
    ...item,
    unread: !item.isExample && Number(item.created_at || 0) > seenAt,
  }));
  const unreadNotifications = notificationFeed.filter(item => item.unread).length;
  const selectedPlace = getPlace(selected) || getPlace('library');
  const directory = places.filter(p => matchesPlace(p, directoryQuery) && (directoryCategory === 'All' || p.category === directoryCategory));
  const directoryReference = referenceBlocks.filter(b => matchesReference(b, directoryQuery) && (directoryCategory === 'All' || b.category === directoryCategory));
  const foundItems = allItems.filter(i => (itemType === 'All items' || i.type === itemType) && (itemCategory === 'All categories' || i.category === itemCategory) && `${i.title} ${i.description} ${itemLocation(i)}`.toLowerCase().includes(itemQuery.toLowerCase().trim()));
  const mapMatches = places.filter(p => matchesPlace(p, mapQuery) && (mapCategory === 'All' || p.category === mapCategory));
  useEffect(() => { const change = () => { setPage(currentPage()); setMobile(false); window.scrollTo({ top: 0 }); }; window.addEventListener('hashchange', change); return () => window.removeEventListener('hashchange', change); }, []);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 4000); return () => clearTimeout(timer); }, [toast]);
  useEffect(() => {
    if (auth.loading) return;
    const controller = new AbortController();
    accountRequest('/api/reports', { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      setBoard(data);
      setBoardError('');
    }).catch(() => {
      if (controller.signal.aborted) return;
      setBoard(current => ({ ...current, enabled: false, items: [] }));
      setBoardError('Shared reports are unavailable. You can still use reports saved in this browser.');
    });
    return () => controller.abort();
  }, [auth.loading, page, boardVersion]);
  useEffect(() => {
    const controller = new AbortController();
    accountRequest('/api/site', { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted && data?.categories) setSite(data);
    }).catch(() => {});
    return () => controller.abort();
  }, [page, siteVersion]);
  useEffect(() => {
    if (auth.loading) return;
    const controller = new AbortController();
    accountRequest('/api/notifications', { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted && Array.isArray(data?.notifications)) setLiveNotifications(data.notifications);
    }).catch(() => {});
    return () => controller.abort();
  }, [auth.loading, page, boardVersion, siteVersion, notifVersion]);
  function navigate(next) { setMobile(false); if (page === next) window.scrollTo({ top: 0, behavior: 'smooth' }); else location.hash = next; }
  function toggleSave(id) { const exists = saved.includes(id); saveSaved(exists ? saved.filter(x => x !== id) : [...saved, id]); setToast(exists ? 'Removed from saved places.' : 'Saved for your next campus day.'); }
  function selectPlace(id) { setSelectedReference(null); setSelected(id); setTo(id); setRoute(null); setRouteAttempted(false); }
  function selectReference(id) { const b = getReferenceBlock(id); setSelectedReference(id); if (getPlace(b?.placeId)) { setSelected(b.placeId); setTo(b.placeId); } setRoute(null); setRouteAttempted(false); }
  function openPlace(id) { setSelected(id); setModal({ type: 'place', id }); }
  function directions(id) { setSelectedReference(null); setTo(id); setSelected(id); setRoute(findRoute(from === 'current' ? currentLocation : from, id, avoidStairs)); setRouteAttempted(true); setModal(null); navigate('map'); }
  function report(type = 'Lost') {
    setModal({ type: 'report', initialType: type, shared: Boolean(auth.user && board.enabled) });
  }
  function updateSharedReport(item) {
    setBoard(current => ({ ...current,
      items: item.resolved ? current.items.filter(report => report.id !== item.id) : current.items,
      mine: [item, ...current.mine.filter(report => report.id !== item.id)],
    }));
    setBoardVersion(current => current + 1);
  }
  async function submitReport(item, shared) {
    if (shared) {
      const result = await auth.sessionRequest('/api/reports', item);
      updateSharedReport(result.report);
    } else {
      saveReports([item, ...localReports]);
    }
    setModal(null);
    setToast(shared ? 'Your report was submitted for review.' : 'Your report was saved on this device.');
    navigate('reports');
  }
  async function resolveItem(item) {
    if (modal.resolving) return;
    setModal({ ...modal, resolving: true, error: '' });
    try {
      if (item.shared) {
        const result = await auth.sessionRequest(`/api/reports/${item.id}/reunite`, {});
        updateSharedReport(result.report);
      } else {
        saveReports(localReports.map(report => report.id === item.id ? { ...report, resolved: true } : report));
      }
      setModal(current => current?.item === item ? null : current);
      setToast('Your report is marked as reunited.');
    } catch (err) {
      setModal(current => current?.item === item ? { ...current, resolving: false, error: err.message } : current);
    }
  }
  function openItemNotification(item) {
    if (item.created_at && Number(item.created_at) > seenAt) setSeenAt(Number(item.created_at));
    if (item.report_id) {
      const target = [...reports, ...allItems].find(entry => entry.id === item.report_id);
      if (target) {
        setModal({ type: 'item', item: target });
        return;
      }
      if (item.kind === 'report_status') { navigate('reports'); return; }
      navigate('lost-found');
      return;
    }
    if (item.kind === 'announcement') navigate('overview');
  }
  function markAllNotificationsRead() {
    const latest = Math.max(Date.now(), ...notificationFeed.map(n => Number(n.created_at || 0)));
    setSeenAt(latest);
  }
  function search(e) { e.preventDefault(); if (query.trim()) setModal({ type: 'search', query: query.trim() }); }
  const placeProps = p => ({ key: p.id, place: p, saved: saved.includes(p.id), onSave: toggleSave, onOpen: openPlace, onDirections: directions });
  const openItem = item => setModal({ type: 'item', item });
  const [title, subtitle] = pageInfo[page];

  return <div className="app-shell">
    {mobile && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMobile(false)} />}
    <aside className={`sidebar ${mobile ? 'open' : ''}`}>
      <a href="#overview" className="brand" aria-label="Campusly overview"><span className="brand-mark"><Compass size={26} strokeWidth={1.6} /></span><span>campusly<span className="brand-dot">.</span></span></a>
      <div className="campus-label"><span className="campus-badge">LPU</span><div>Lovely Professional<small>University · Phagwara</small></div></div>
      <span className="nav-caption">YOUR CAMPUS</span>
      <nav aria-label="Main navigation">{['overview', 'map', 'lost-found', 'services'].map(id => { const Component = pageInfo[id][2]; return <a href={`#${id}`} key={id} className={`nav-item ${page === id ? 'active' : ''}`} aria-current={page === id ? 'page' : undefined}><Component size={19} /><span>{pageInfo[id][3]}</span>{id === 'lost-found' && <span className="nav-badge">{allItems.length}</span>}</a>; })}</nav>
      <span className="nav-caption second">YOUR SHORTCUTS</span>
      <nav aria-label="Personal navigation">{['saved', 'reports', 'notifications', 'account'].map(id => { const Component = pageInfo[id][2]; return <a href={`#${id}`} key={id} className={`nav-item ${page === id ? 'active' : ''}`} aria-current={page === id ? 'page' : undefined}><Component size={19} /><span>{pageInfo[id][3]}</span>{id === 'saved' && saved.length > 0 && <span className="nav-badge">{saved.length}</span>}{id === 'notifications' && unreadNotifications > 0 && <span className="nav-badge">{unreadNotifications}</span>}</a>; })}</nav>
      <div className="sidebar-bottom"><div className="kindness-card"><HeartHandshake size={29} strokeWidth={1.5} /><h3>Make someone’s day.</h3><p>A found item. A small favour.<br />A campus that cares.</p><button onClick={() => report('Found')}>Report a found item<ArrowUpRight size={15} /></button></div><a href="#help" className={`nav-item help-link ${page === 'help' ? 'active' : ''}`}><CircleHelp size={19} /><span>Help & support</span><ArrowUpRight size={15} /></a><div className="sidebar-footer"><span className="status-dot" />Built for life at LPU</div></div>
    </aside>
    <main className="main-content">
      <header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobile(true)}><Menu size={23} /></button><span className="topbar-breadcrumb">LPU Campus<ChevronRight size={14} /><strong>{pageInfo[page][3]}</strong></span></div><div className="topbar-actions"><form className="global-search" onSubmit={search}><Search size={18} /><input value={query} onChange={e => setQuery(e.target.value)} aria-label="Search campus places and items" placeholder="Search blocks, places, lost items…" /><kbd>↵</kbd></form><NotificationBell notifications={notificationFeed} unreadCount={unreadNotifications} onMarkAllRead={markAllNotificationsRead} onSelectNotification={openItemNotification} onOpenPage={() => navigate('notifications')} onRefresh={() => setNotifVersion(v => v + 1)} isSignedIn={Boolean(auth.user)} /><button className="icon-button" aria-label="About the campus map" onClick={() => setModal({ type: 'sources' })}><CircleHelp size={21} /></button><AccountButton onSignIn={() => { if (page === 'account') window.scrollTo({ top: 0, behavior: 'smooth' }); else setModal({ type: 'auth' }); }} onNavigate={navigate} /></div></header>
      <div className="page-content"><div className="page-heading"><div>{page !== 'admin' && <span className="eyebrow heading-eyebrow">LOVELY PROFESSIONAL UNIVERSITY</span>}<h1>{title}</h1><p>{subtitle}</p></div><div className="page-heading-action">{page === 'overview' ? <span className="location-tag"><MapPin size={15} />Phagwara, Punjab</span> : page === 'lost-found' || page === 'reports' ? <Action onClick={() => report('Lost')}><Plus size={16} />Report an item</Action> : null}</div></div>
      {boardError && (page === 'lost-found' || (page === 'reports' && auth.user)) && <div className="storage-error" role="status">{boardError} <button className="text-link" onClick={() => setBoardVersion(current => current + 1)}>Try again</button></div>}
      {(savedError || reportsError || notesError) && <div className="storage-error" role="alert">{savedError || reportsError || notesError}</div>}
      {(site.settings.maintenanceMode === 'true' || site.settings.siteBanner || site.notifications.length > 0) && page !== 'admin' && (
        <div className="site-notices" role="region" aria-label="Campus announcements">
          {site.settings.maintenanceMode === 'true' && <div className="site-notice warning"><strong>Maintenance notice</strong><span>Campusly is undergoing maintenance. Some features may update slowly.</span></div>}
          {site.settings.siteBanner && <div className="site-notice info"><strong>Campus notice</strong><span>{site.settings.siteBanner}</span></div>}
          {site.notifications.map(n => <div key={n.id} className={`site-notice ${n.level}`}><strong>{n.title}</strong><span>{n.message}</span></div>)}
        </div>
      )}

      {page === 'overview' && <>
        <section className="welcome-strip"><div><span className="eyebrow">600 ACRES. A LITTLE MORE FAMILIAR.</span><h2>Less looking around.<br /><em>More finding your way.</em></h2><p>Find your next classroom, your favourite food stop,<br className="desktop-break" /> or the thing you thought you’d lost.</p></div><div className="welcome-stats"><div><strong>{places.length}</strong><span>campus landmarks</span></div><div><strong>{geography.buildings.length}</strong><span>mapped buildings</span></div><span className="stat-note"><span className="status-dot" />Real campus geography</span></div></section>
        <div className="home-main-grid"><section className="section-card map-preview"><div className="section-heading"><div><span className="eyebrow">CAMPUS EXPLORER</span><h2>Your campus, mapped.</h2></div><LinkButton onClick={() => navigate('map')}>Open full map</LinkButton></div><LpuMap compact selected={selected} onSelect={openPlace} onReferenceSelect={id => setModal({ type: 'reference', id })} /><div className="home-map-footer"><span><span className="legend-dot" />Illustration, campus map, satellite & Google Maps</span><button className="text-link" onClick={() => setModal({ type: 'sources' })}>Map information<CircleHelp size={13} /></button></div></section>
          <aside className="first-week-card"><span className="eyebrow">A GOOD PLACE TO START</span><h2>New here?<br />We’ve got you.</h2><p>A few things to make the first few days easier.</p><button className="starter-link" onClick={() => directions('block-32')}><span className="tile-icon peach"><Users size={20} /></span><span>Student support<small>Block 32 · check current desk</small></span><ArrowUpRight size={16} /></button><button className="starter-link" onClick={() => openPlace('library')}><span className="tile-icon sage"><BookOpen size={20} /></span><span>Books & printing<small>Central Library · Block 37</small></span><ArrowUpRight size={16} /></button><a className="starter-link" href="https://ums.lpu.in/" target="_blank" rel="noopener noreferrer"><span className="tile-icon lavender"><GraduationCap size={20} /></span><span>Find your classroom<small>Check your timetable in UMS</small></span><ArrowUpRight size={16} /></a><div className="health-callout"><Heart size={19} /><div><strong>Need medical help?</strong><span>Uni Health Centre · 24-hour helpline</span><a href="tel:+911824501227"><Phone size={13} />01824-501227</a></div></div></aside></div>
        <section className="popular-section"><div className="section-heading"><div><h2>A few places you’ll want to know.</h2><p>Save a shortcut. Make the next walk easier.</p></div><LinkButton onClick={() => navigate('services')}>Campus directory</LinkButton></div><div className="popular-grid">{featuredPlaces.map(p => <button className="popular-place" key={p.id} onClick={() => openPlace(p.id)}><span className={`tile-icon ${p.color}`}><Icon name={p.icon} size={23} /></span><div><h3>{p.name}</h3><p>{p.zone}</p></div><ChevronRight size={17} /></button>)}</div></section>
        <section className="home-community"><div><span className="eyebrow">GOOD PEOPLE. HAPPY REUNIONS.</span><h2>Lost something?<br />Your campus can help.</h2><p>Search item listings or save a report with the details that matter.</p><div className="community-actions"><Action onClick={() => navigate('lost-found')}>Browse lost & found<ArrowRight size={16} /></Action><Action secondary onClick={() => report('Found')}><Plus size={16} />I found something</Action></div></div><div className="home-found-items">{allItems.filter(i => i.type === 'Found' && !i.resolved).slice(0, 2).map(i => <ItemCard key={i.id} item={i} small onOpen={openItem} />)}</div></section>
      </>}

      {page === 'map' && <CampusExplorer selected={selected} selectedReference={selectedReference} onReferenceSelect={selectReference} onReferenceDetails={id => setModal({ type: 'reference', id })} onSelect={selectPlace} onDetails={openPlace} onBuilding={id => setModal({ type: 'building', id })} buildingNotes={buildingNotes} saved={saved} onSave={toggleSave} from={from} setFrom={setFrom} to={to} avoidStairs={avoidStairs} setAvoidStairs={setAvoidStairs} route={route} setRoute={setRoute} routeAttempted={routeAttempted} setRouteAttempted={setRouteAttempted} currentLocation={currentLocation} setCurrentLocation={setCurrentLocation} onSources={() => setModal({ type: 'sources' })} />}

      {page === 'services' && <><div className="essential-links">{essentialLinks.map(l => <a href={l.href} target="_blank" rel="noopener noreferrer" key={l.name}><l.icon size={21} /><div><h3>{l.name}</h3><p>{l.text}</p></div><ArrowUpRight size={17} /></a>)}</div><div className="filter-bar service-filters"><label className="inline-search"><Search size={18} /><input value={directoryQuery} onChange={e => setDirectoryQuery(e.target.value)} aria-label="Search campus services" placeholder="Search a block, place, or service…" /></label><div className="category-tabs">{['All', 'Academic', 'Study', 'Food', 'Housing', 'Services', 'Health', 'Recreation'].map(c => <button key={c} className={directoryCategory === c ? 'active' : ''} onClick={() => setDirectoryCategory(c)}>{c}</button>)}</div></div><div className="results-label">{directory.length} campus places<span>Community-mapped locations · verified service links</span></div>{directory.length ? <div className="places-grid">{directory.map(p => <PlaceCard {...placeProps(p)} />)}</div> : directoryQuery.trim() && directoryReference.length ? null : <Empty title="No matching campus place." action={<Action secondary onClick={() => { setDirectoryQuery(''); setDirectoryCategory('All'); }}>Clear filters</Action>}>Try a block number or a different landmark.</Empty>}{directoryQuery.trim() && directoryReference.length > 0 && <section className="directory-reference-section"><div className="section-heading"><div><h2>Matches in the illustrated map</h2><p>Block labels from the 2020 reference.</p></div></div><div className="directory-reference-grid">{directoryReference.map(b => <button className="search-result" key={b.id} onClick={() => setModal({ type: 'reference', id: b.id })}><span className="reference-block-number">{b.block}</span><div><strong>{b.name}</strong><small>Block {b.block} · {b.category}</small></div><ChevronRight size={16} /></button>)}</div></section>}</>}

      {page === 'lost-found' && <><section className="lost-banner"><span className="lost-banner-icon"><HeartHandshake size={40} strokeWidth={1.4} /></span><div><span className="eyebrow">LITTLE ACTS. BIG IMPACT.</span><h2>A little detail. A happy reunion.</h2><p>Search listings or add a report with a photo and a campus location.</p></div><Action secondary onClick={() => report('Found')}><Plus size={16} />I found something</Action></section><div className="filter-bar"><div className="segmented compact">{['All items', 'Found', 'Lost'].map(t => <button key={t} className={itemType === t ? 'active' : ''} onClick={() => setItemType(t)}>{t}</button>)}</div><div className="filters-right"><label className="inline-search"><Search size={18} /><input aria-label="Search lost and found" value={itemQuery} onChange={e => setItemQuery(e.target.value)} placeholder="Search for an item…" /></label><label className="filter-select"><SlidersHorizontal size={16} /><select aria-label="Item category" value={itemCategory} onChange={e => setItemCategory(e.target.value)}>{['All categories', ...site.categories].map(c => <option key={c}>{c}</option>)}</select></label></div></div><div className="results-label">{foundItems.length} {foundItems.length === 1 ? 'item' : 'items'}<span>Published reports, example listings, and your saved reports</span></div>{foundItems.length ? <div className="items-grid">{foundItems.map(i => <ItemCard key={i.id} item={i} onOpen={openItem} />)}</div> : <Empty icon={PackageSearch} title="No matches just yet." action={<Action secondary onClick={() => { setItemQuery(''); setItemType('All items'); setItemCategory('All categories'); }}>Clear filters</Action>}>Try another name, category, or campus location.</Empty>}<div className="community-note"><Heart size={19} /><p>{board.enabled ? (site.settings.requireReportApproval === 'false' ? 'Submitted reports appear on this board.' : 'Approved reports appear on this board.') : 'You can save a private report in this browser.'}</p></div></>}

      {page === 'saved' && (saved.length ? <div className="places-grid">{places.filter(p => saved.includes(p.id)).map(p => <PlaceCard {...placeProps(p)} />)}</div> : <Empty icon={Bookmark} title="Your favourites start here." action={<Action onClick={() => navigate('services')}>Explore campus places<ArrowRight size={16} /></Action>}>Save the places you use most. They’ll be here next time you visit.</Empty>)}

      {page === 'reports' && <><div className="section-heading"><div><h2>Your item reports<span className="small-pill">{reports.length}</span></h2><p>Submitted reports follow your account. Private reports stay in this browser.</p></div></div>{reports.length ? <div className="items-grid">{reports.map(i => <ItemCard key={i.id} item={i} onOpen={openItem} />)}</div> : <Empty icon={FileText} title="Nothing to keep track of. Yet.">Save an item report to see it here.</Empty>}<section className="notes-section"><div className="section-heading"><div><h2>Recovery notes</h2><p>Details saved for your follow-up. Campus staff have not received these notes.</p></div></div>{notes.length ? <div className="notes-list">{notes.map(n => <article className="note-card" key={n.id}><span className="tile-icon sage"><FileText size={21} /></span><div><h3>{n.title}</h3><p>{n.note}</p><span className="eyebrow">SAVED ON YOUR DEVICE</span></div></article>)}</div> : <p className="quiet-text">No recovery notes saved yet.</p>}</section></>}

      {page === 'notifications' && <NotificationsPage notifications={notificationFeed} unreadCount={unreadNotifications} onMarkAllRead={markAllNotificationsRead} onSelectNotification={openItemNotification} onNavigate={navigate} isSignedIn={Boolean(auth.user)} />}

      {page === 'admin' && <AdminPanel onSignIn={() => setModal({ type: 'auth' })} categories={site.categories} onSiteChange={() => setSiteVersion(v => v + 1)} />}

      {page === 'account' && <AccountPage savedCount={saved.length} reportCount={reports.length} noteCount={notes.length} onNavigate={navigate} />}

      {page === 'help' && <><div className="help-contact-grid"><article className="help-contact"><Heart size={26} /><span className="eyebrow">UNI HEALTH CENTRE</span><h2>Medical help on campus</h2><p>LPU lists a 24-hour helpline and emergency services.</p><a href={`tel:+91${(site.settings.helplinePhone || '01824501227').replace(/\D/g, '')}`} className="button primary"><Phone size={17} />{site.settings.helplinePhone || '01824-501227'}</a><a href={sources.health} target="_blank" rel="noopener noreferrer" className="text-link">Official health information<ArrowUpRight size={14} /></a></article><article className="help-contact"><ShieldCheck size={26} /><span className="eyebrow">UNIVERSITY SUPPORT</span><h2>Stay connected to LPU</h2><p>Use official university channels for campus security, current desk locations, and announcements.</p><a href={sources.security} target="_blank" rel="noopener noreferrer" className="button secondary">Campus security<ArrowUpRight size={16} /></a><a href="https://ums.lpu.in/" target="_blank" rel="noopener noreferrer" className="text-link">Open UMS<ArrowUpRight size={14} /></a>{site.settings.supportEmail && <a href={`mailto:${site.settings.supportEmail}`} className="text-link">{site.settings.supportEmail}<ArrowUpRight size={14} /></a>}</article></div>
      {site.content.length > 0 && <section className="section-card complaint-card"><h2>Campusly guidelines</h2>{site.content.map(block => <div key={block.key}><strong>{block.title}</strong><p>{block.body}</p></div>)}</section>}
      <section className="section-card complaint-card"><h2>Submit a complaint or map feedback</h2><p>Report a disputed listing, inaccurate campus map pin, or safety concern to Campusly moderators.</p>
        <form className="complaint-form" onSubmit={async e => {
          e.preventDefault();
          const form = e.currentTarget;
          const fd = new FormData(form);
          setComplaintStatus({ pending: true, message: '', error: '' });
          try {
            const payload = { subject: fd.get('subject'), category: fd.get('category'), details: fd.get('details') };
            if (auth.user) await auth.sessionRequest('/api/complaints', payload);
            else await accountRequest('/api/complaints', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
            form.reset();
            setComplaintStatus({ pending: false, message: 'Your complaint was sent to campus moderators.', error: '' });
          } catch (err) {
            setComplaintStatus({ pending: false, message: '', error: err.message });
          }
        }}>
          <div className="form-row">
            <label className="form-field">Subject<input name="subject" required minLength={4} maxLength={120} placeholder="Brief summary of the issue" /></label>
            <label className="form-field">Category<select name="category" required>{['Report dispute', 'Map correction', 'Safety concern', 'Account issue', 'Other'].map(c => <option key={c} value={c}>{c}</option>)}</select></label>
          </div>
          <label className="form-field">Details<textarea name="details" rows={3} required minLength={10} maxLength={1500} placeholder="Describe what happened or which campus location needs attention…" /></label>
          {complaintStatus.error && <p className="form-error" role="alert">{complaintStatus.error}</p>}
          {complaintStatus.message && <p className="admin-notice" role="status">{complaintStatus.message}</p>}
          <div><Action type="submit" disabled={complaintStatus.pending}>{complaintStatus.pending ? 'Sending…' : 'Send to moderators'}<ArrowRight size={16} /></Action></div>
        </form>
      </section>
      <section className="section-card faq-card"><h2>A little guidance</h2>{[['How accurate is the campus map?', 'The campus boundary, building footprints and roads come from OpenStreetMap. Named pins and block numbers come from a community LPU map. The library’s Block 37 location and key service information are checked against LPU sources. This is not a university-certified survey; confirm entrances, access, and unnamed blocks on campus.'], ['How are walking routes calculated?', 'Routes follow the downloaded OpenStreetMap path network, with short estimated connections to the nearest mapped path. Distances and walking times are estimates. Unconnected destinations show a Google Maps link instead of an invented route. Avoid mapped stairs does not guarantee a fully accessible path.'], ['Who can see my item reports?', 'A moderator can see reports submitted for review, and approved reports are public. Private reports, saved places, and recovery notes stay in this browser.'], ['How do I find my classroom?', 'Search your block number in the map or directory. Check your timetable in UMS for the room and floor. For example, searching 37 takes you to Central Library.'], ['Why are earlier reports marked as a demo?', 'Reports saved before the LPU update are preserved with their original demo location labels, so they are not silently assigned to a different real campus location.']].map(([q, a]) => <details key={q}><summary>{q}<ChevronDown size={17} /></summary><p>{a}</p></details>)}</section></>}

      <footer className="main-footer"><span><Compass size={15} />A little less lost. A little more LPU.</span><span>Independent campus companion<button onClick={() => setModal({ type: 'sources' })}>Map & data sources</button></span></footer></div>
    </main>

    {toast && <div className="toast" role="status"><CheckCircle2 size={19} />{toast}<button aria-label="Dismiss notification" onClick={() => setToast('')}><X size={15} /></button></div>}
    {modal?.type === 'report' && <Modal title="Let’s bring it back home." onClose={() => setModal(null)}><ReportForm initialType={modal.initialType} shared={modal.shared} categories={site.categories} allowPhotoUploads={site.settings.allowPhotoUploads !== 'false'} onSubmit={item => submitReport(item, modal.shared)} /></Modal>}
    {modal?.type === 'auth' && <SignInDialog onClose={() => setModal(null)} />}
    {modal?.type === 'place' && (() => { const p = getPlace(modal.id); const override = site.mapOverrides.find(o => o.place_id === p.id); return <Modal title={p.name} onClose={() => setModal(null)}><div className={`place-modal-art ${p.color}`}><Icon name={p.icon} size={48} strokeWidth={1.3} /><span>{p.zone}</span></div><span className="eyebrow">{p.category}{p.block ? ` · BLOCK ${p.block}` : ''}</span><p className="detail-description">{p.description}</p>{override && <div className={`site-notice ${override.status === 'closed' ? 'urgent' : 'warning'}`} style={{ marginBottom: 12 }}><strong>Campus status: {override.status}</strong><span>{override.note}</span></div>}{p.reportedUse && <div className="place-reported-use"><strong>Community-reported use</strong><p>{p.reportedUse}</p></div>}{p.locationNote && <p className="preview-note">{p.locationNote}</p>}<div className="detail-line"><MapPin size={18} /><span>{p.lat.toFixed(6)}, {p.lng.toFixed(6)}<small>{p.coordinateStatus}</small></span></div><div className="detail-line"><Building2 size={18} /><span>{p.hours}</span></div>{p.phone && <a className="detail-line" href={`tel:+91${p.phone}`}><Phone size={17} />01824-501227 · Health helpline</a>}<div className="amenity-tags">{p.amenities.map(a => <span key={a}><Check size={13} />{a}</span>)}</div><div className="modal-actions"><Action onClick={() => directions(p.id)}><Navigation size={16} />Get directions</Action><Action secondary onClick={() => toggleSave(p.id)}><Bookmark size={16} fill={saved.includes(p.id) ? 'currentColor' : 'none'} />{saved.includes(p.id) ? 'Saved' : 'Save place'}</Action></div><div className="detail-source-links"><a href={p.source} target="_blank" rel="noopener noreferrer">{p.source.includes('lpu.in') ? 'Official LPU information' : 'Location source'}<ArrowUpRight size={13} /></a><a href={googleDirections(p)} target="_blank" rel="noopener noreferrer">Google Maps<ArrowUpRight size={13} /></a></div></Modal>; })()}
    {modal?.type === 'item' && <Modal title={modal.item.title} onClose={() => setModal(null)}><div className={`detail-item-image ${modal.item.color || 'sage'}`}>{modal.item.photo ? <img src={modal.item.photo} alt={modal.item.title} /> : <ItemArt kind={modal.item.art} />}<span className={`item-status ${modal.item.type.toLowerCase()}`}>{modal.item.resolved ? 'Reunited' : modal.item.type}</span></div><span className="eyebrow">{modal.item.category} · {modal.item.sample ? 'EXAMPLE LISTING' : modal.item.shared ? { pending: 'IN REVIEW', approved: 'PUBLISHED REPORT', hidden: 'HIDDEN REPORT' }[modal.item.status] : 'YOUR REPORT'}</span><p className="detail-description">{modal.item.description}</p><div className="detail-line"><MapPin size={18} /><span>{itemLocation(modal.item)}</span>{modal.item.campusVersion && getPlace(modal.item.location) && <button className="text-link" onClick={() => directions(modal.item.location)}>View on map<ArrowUpRight size={14} /></button>}</div><div className="detail-line"><FileText size={18} /><span>{modal.item.type} on {formatDate(modal.item.date)}</span></div>{reports.some(r => r.id === modal.item.id) ? <>{modal.error && <p className="form-error report-action-error" role="alert">{modal.error}</p>}<Action className="full-width" disabled={modal.item.resolved || modal.resolving} onClick={() => resolveItem(modal.item)}><CheckCircle2 size={16} />{modal.item.resolved ? 'Marked as reunited' : modal.resolving ? 'Saving…' : 'Mark as reunited'}</Action></> : <><div className="preview-note"><ShieldCheck size={16} /><span>{modal.item.sample ? 'This is an example listing. Recovery notes are saved in this browser.' : 'Recovery notes are private to this browser. They do not contact the person who posted this report.'}</span></div><Action className="full-width" onClick={() => setModal({ type: 'note', item: modal.item })}>{modal.item.type === 'Found' ? 'This might be mine' : 'I have information'}<ArrowRight size={16} /></Action></>}</Modal>}
    {modal?.type === 'note' && <Modal title="A detail can make a difference." onClose={() => setModal(null)}><p className="form-intro">Save identifying details about <strong>{modal.item.title}</strong> for your follow-up.</p><form onSubmit={e => { e.preventDefault(); const note = new FormData(e.currentTarget).get('note').trim(); if (note.length < 10) return; saveNotes([{ id: crypto.randomUUID(), itemId: modal.item.id, title: modal.item.title, note }, ...notes]); setModal(null); setToast('Your recovery note was saved on this device.'); navigate('reports'); }}><label className="form-field">How can you identify this item?<textarea name="note" rows={5} minLength={10} maxLength={1000} required placeholder="Brand, unique markings, or another identifying detail…" /></label><div className="preview-note"><ShieldCheck size={16} /><span>This stays on your device. Campus staff have not been contacted.</span></div><Action type="submit" className="full-width">Save recovery note<ArrowRight size={16} /></Action></form></Modal>}
    {modal?.type === 'reference' && (() => {
      const b = getReferenceBlock(modal.id), p = getPlace(b.placeId);
      return <Modal title={`Block ${b.block} · ${b.name}`} onClose={() => setModal(null)}>
        <div className="reference-detail-banner"><span className="reference-block-number large">{b.block}</span><div><span className="eyebrow">{b.category} · 2020 MAP INDEX</span><h3>{b.name}</h3></div></div>
        <p className="detail-description">The illustrated map identifies Block {b.block} as {b.name}. This is a label from the 2020 reference; departments and services may have moved since then.</p>
        {p ? <div className="reference-current-place"><span className="eyebrow">GEOGRAPHIC DIRECTORY</span><h3>{p.name}</h3><p>{p.description}</p><div className="modal-actions"><Action onClick={() => directions(p.id)}><Navigation size={16} />Get directions</Action><Action secondary onClick={() => openPlace(p.id)}>Directory details<ArrowUpRight size={14} /></Action></div></div> : <div className="preview-note">This block has a reference label, but no verified geographic pin in this directory yet. Use campus signs or university support to locate the entrance.</div>}
        <div className="reference-room-help"><GraduationCap size={21} /><div><h3>Looking for a classroom?</h3><p>Check your UMS timetable for the block, room, and floor.</p><a className="text-link" href="https://ums.lpu.in/" target="_blank" rel="noopener noreferrer">Open UMS<ArrowUpRight size={13} /></a></div></div>
        <div className="detail-source-links"><a href={referenceSource.url} target="_blank" rel="noopener noreferrer">Original map by {referenceSource.author}<ArrowUpRight size={13} /></a></div>
      </Modal>;
    })()}
    {modal?.type === 'building' && (() => {
      const b = getBuilding(modal.id), note = buildingNotes[b.id];
      const nearby = places.map(p => ({ p, distance: Math.round(metres(b, p)) })).filter(x => x.distance < 100).sort((a, c) => a.distance - c.distance).slice(0, 5);
      return <Modal title={note?.name || b.title} onClose={() => setModal(null)} wide>
        <div className="building-detail-banner"><Building2 size={38} /><div><span className="eyebrow">BUILDING OUTLINE</span><h3>{b.name || 'Building identity needs confirmation'}</h3><p>{b.levels ? `${b.levels} floors recorded in OpenStreetMap` : 'The source does not specify floors.'}</p></div></div>
        <div className="building-facts"><div><small>Map identifier</small><strong>OSM {b.id}</strong></div><div><small>Reported pins inside</small><strong>{b.placeIds.length}</strong></div><div><small>Room layout</small><strong>Not available</strong></div></div>
        <p className="detail-description">This outline shows the physical building. Its name, numbered block, entrance and room layout may be missing or out of date. Nearby pins are listed as references and do not prove the building’s identity.</p>
        <div className="building-nearby"><h3>Reported places nearby</h3>{nearby.length ? nearby.map(({ p, distance }) => <button key={p.id} onClick={() => openPlace(p.id)}><MapPin size={16} /><span>{p.name}<small>{distance} m from outline centre · {b.placeIds.includes(p.id) ? 'Pin inside this outline' : 'Nearby pin'}</small></span><ChevronRight size={15} /></button>) : <p>No named pin is mapped within 100 m.</p>}</div>
        <div className="detail-source-links"><a href={b.source} target="_blank" rel="noopener noreferrer">Inspect OpenStreetMap record<ArrowUpRight size={14} /></a><a href={googleDirections(b)} target="_blank" rel="noopener noreferrer">Building centre in Google Maps<ArrowUpRight size={14} /></a></div>
        <form className="building-note-form" onSubmit={e => { e.preventDefault(); const values = new FormData(e.currentTarget); saveBuildingNotes({ ...buildingNotes, [b.id]: { name: values.get('name').trim(), block: values.get('block').trim(), details: values.get('details').trim() } }); setModal(null); setToast('Your building label was saved on this device.'); }}><h3>Add information you know</h3><p>Your label appears on this map and stays on your device.</p><label className="form-field">Building name<input name="name" defaultValue={note?.name || ''} minLength={3} maxLength={80} required placeholder="Name shown on the building" /></label><label className="form-field">Block number (optional)<input name="block" defaultValue={note?.block || ''} maxLength={10} placeholder="e.g. 14 or 41D" /></label><label className="form-field">Useful details<textarea name="details" rows={3} defaultValue={note?.details || ''} maxLength={1500} placeholder="Department, entrance, room or floor information you know" /></label><Action type="submit" className="full-width">Save building information<Check size={16} /></Action></form>
      </Modal>;
    })()}
    {modal?.type === 'search' && <Modal title={`Results for “${modal.query}”`} onClose={() => setModal(null)} wide><div className="search-results"><h3>Campus places</h3>{places.filter(p => matchesPlace(p, modal.query)).map(p => <button className="search-result" key={p.id} onClick={() => openPlace(p.id)}><span className={`tile-icon ${p.color}`}><Icon name={p.icon} size={20} /></span><div><strong>{p.name}</strong><small>{p.category} · {p.zone}</small></div><ChevronRight size={16} /></button>)}{!places.some(p => matchesPlace(p, modal.query)) && <p className="quiet-text">No known match. Try “37”, “Uni Mall”, or “food”.</p>}<h3>Illustrated block index · 2020</h3>{referenceBlocks.filter(b => matchesReference(b, modal.query)).map(b => <button className="search-result" key={b.id} onClick={() => setModal({ type: 'reference', id: b.id })}><span className="reference-block-number">{b.block}</span><div><strong>{b.name}</strong><small>Block {b.block} · 2020 reference</small></div><ChevronRight size={16} /></button>)}<h3>Lost & found</h3>{allItems.filter(i => `${i.title} ${i.description} ${itemLocation(i)}`.toLowerCase().includes(modal.query.toLowerCase())).map(i => <button className="search-result" key={i.id} onClick={() => openItem(i)}><span className={`tile-icon ${i.color || 'sage'}`}><PackageSearch size={20} /></span><div><strong>{i.title}</strong><small>{i.type} · {itemLocation(i)}</small></div><ChevronRight size={16} /></button>)}{!allItems.some(i => `${i.title} ${i.description} ${itemLocation(i)}`.toLowerCase().includes(modal.query.toLowerCase())) && <p className="quiet-text">No item matches. Try another name.</p>}</div></Modal>}
    {modal?.type === 'sources' && <Modal title="A real campus. Clear sources." onClose={() => setModal(null)}><div className="source-summary"><Map size={30} /><div><h3>LPU · Phagwara, Punjab</h3><p>{geography.buildings.length} mapped building outlines · {places.length} named campus places</p></div></div><p className="detail-description">The Illustrated view uses the LPU map you shared, created by Takur Akhil Teja Talla in 2020, with 45 clickable markers and an index of 50 blocks. Its department labels are dated reference information. The Campus view and walking paths use OpenStreetMap geography. Block and landmark pins use two public community LPU directories. The OpenStreetMap university outline is partial; the view extends east to include additional reported sports facilities. Library and healthcare details are checked against LPU’s website. Exact entrances, current block labels, access, and room layouts still need on-campus verification. Buildings without a known name stay unlabelled; you can save your own information for them.</p><div className="source-links">{[['Campus geography · OpenStreetMap', sources.geography], ['Block & landmark coordinates · community map', sources.locations], ['Library · official LPU information', sources.library], ['Healthcare · official LPU information', sources.health], ['Student support · LPU induction guide', sources.guide]].map(([name, href]) => <a href={href} target="_blank" rel="noopener noreferrer" key={name}>{name}<ArrowUpRight size={15} /></a>)}</div><div className="preview-note"><MapPin size={16} /><span>Map data snapshot: 20 November 2026. This is an independent campus companion, not a university-certified survey.</span></div></Modal>}
  </div>;
}
