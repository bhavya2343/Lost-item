import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, ArrowLeftRight, Bell, Bookmark, BookOpen, Building2, Bus, Check, CheckCircle2, ChevronDown, ChevronRight, CircleHelp, Coffee, Compass, FileText, GraduationCap, Heart, HeartHandshake, Home, LayoutGrid, Map, MapPin, Menu, Navigation, PackageSearch, Plus, Search, ShieldCheck, SlidersHorizontal, Sparkles, Trees, Trophy, Upload, Users, Footprints as Walk, X } from 'lucide-react';
import { ItemArt } from './Illustrations.jsx';
import { places, itemCategories, formatDate, today, itemLocation } from './data.js';

const icons = { library: BookOpen, graduation: GraduationCap, coffee: Coffee, users: Users, heart: Heart, sport: Trophy, home: Home, building: Building2, bus: Bus };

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
  const label = item.sample ? 'Example listing' : item.shared ? (item.resolved ? 'Closed' : { pending: 'In review', hidden: 'Hidden', approved: 'Published' }[item.status]) : 'Your report';
  return <button className={`item-card ${small ? 'small' : ''}`} onClick={() => onOpen(item)}>
    <div className={`item-image ${item.color || 'sage'}`}>{item.photo ? <img loading="lazy" src={item.photo} alt={item.title} /> : <ItemArt kind={item.art || (item.category === 'Electronics' ? 'headphones' : item.category === 'Keys & cards' ? 'keys' : 'backpack')} />}<span className={`item-status ${item.type.toLowerCase()}`}>{item.resolved ? 'Reunited' : item.type}</span></div>
    <div className="item-card-content"><h3>{item.title}</h3><p><MapPin size={13} />{itemLocation(item)}</p><span className="item-date">{formatDate(item.date)}<span>{label}</span></span></div>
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

function ReportForm({ initialType = 'Lost', shared = false, categories = itemCategories, allowPhotoUploads = true, onSubmit }) {
  const [type, setType] = useState(initialType);
  const [photo, setPhoto] = useState('');
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const id = useRef(null);
  async function submit(event) {
    event.preventDefault();
    if (uploading || submitting) return;
    const data = new FormData(event.currentTarget);
    const title = data.get('title').trim();
    const description = data.get('description').trim();
    if (title.length < 3 || description.length < 10) {
      setError('Add an item name with at least 3 characters and a description with at least 10.');
      return;
    }
    id.current ??= crypto.randomUUID();
    setError('');
    setSubmitting(true);
    try {
      await onSubmit({ id: id.current, campusVersion: 'lpu-v1', title, description,
        category: data.get('category'), location: data.get('location'), date: data.get('date'),
        type, photo, color: type === 'Found' ? 'sage' : 'peach' });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }
  return <form onSubmit={submit}>
    <p className="form-intro">{type === 'Lost' ? 'Tell us what you’re looking for. Every detail helps.' : 'Found something? Help it find its way home.'}</p>
    <div className="segmented"><button type="button" className={type === 'Lost' ? 'active' : ''} onClick={() => setType('Lost')}>I lost something</button><button type="button" className={type === 'Found' ? 'active' : ''} onClick={() => setType('Found')}>I found something</button></div>
    <label className="form-field">Item name<input name="title" placeholder="e.g. Blue backpack" minLength={3} maxLength={70} required /></label>
    <div className="form-row"><label className="form-field">Category<select name="category" required>{categories.map(c => <option key={c}>{c}</option>)}</select></label><label className="form-field">{type === 'Lost' ? 'Last seen at' : 'Found at'}<select name="location" required>{places.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div>
    <label className="form-field">Date<input name="date" type="date" required max={today()} defaultValue={today()} /></label>
    <label className="form-field">A few helpful details<textarea name="description" rows={4} placeholder="Colour, brand, and where you last saw it. Keep personal information out of the description." minLength={10} maxLength={1000} required /></label>
    {allowPhotoUploads && <label className="upload-field"><Upload size={19} /><span>{uploading ? 'Preparing your photo…' : photo ? 'Photo added — choose a different one' : 'Add a photo (optional)'}<small>JPG, PNG, or WebP · up to 5 MB</small></span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={async e => { const file = e.target.files?.[0]; if (!file) return; setUploading(true); setError(''); try { setPhoto(await readPhoto(file)); } catch (err) { setError(err.message); } finally { setUploading(false); } }} /></label>}
    {photo && <img className="photo-preview" src={photo} alt="Your selected item" />}{error && <p className="form-error" role="alert">{error}</p>}
    <div className="preview-note"><ShieldCheck size={16} /><span>{shared ? 'An admin will review your report. Its details and photo will be public if approved.' : 'This report will be saved in this browser for your own reference.'}</span></div>
    <Action type="submit" disabled={uploading || submitting} className="full-width">{submitting ? 'Saving…' : shared ? 'Submit for review' : 'Save report'}<ArrowRight size={16} /></Action>
  </form>;
}


export { useStored, Icon, Action, LinkButton, Empty, Modal, PlaceCard, ItemCard, ReportForm };
