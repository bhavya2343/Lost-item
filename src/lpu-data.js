import facts from './lpu-location-facts.json' with { type: 'json' };
import geography from './lpu-geography.json' with { type: 'json' };
export { geography };
export const campus = { name: 'Lovely Professional University', shortName: 'LPU Campus', location: 'Phagwara, Punjab', centre: geography.meta.centre, bounds: geography.meta.viewBounds || geography.meta.bounds, outlineBounds: geography.meta.bounds };
export const sources = { geography: 'https://www.openstreetmap.org/relation/21599790', locations: 'https://github.com/minalnain-09/campus-navigator/blob/main/places.json', library: 'https://www.lpu.in/academics/libraries.php/', health: 'https://www.lpu.in/student-services/healthcare.php', security: 'https://www.lpu.in/student-services/security.php', guide: 'https://www.lpu.in/events/freshmeninduction/download/Freshmen-Induction-Brochure-2024.pdf' };
const categories = { academic: 'Academic', food: 'Food', hostel: 'Housing', admin: 'Services', sports: 'Recreation', help: 'Health' };
const icons = { Academic: 'graduation', Food: 'coffee', Housing: 'home', Services: 'building', Recreation: 'sport', Health: 'heart', Study: 'library', Transport: 'bus' };
const colors = { Academic: 'blue', Food: 'peach', Housing: 'lavender', Services: 'sage', Recreation: 'sage', Health: 'pink', Study: 'sage', Transport: 'blue' };
const aliases = { 'central-library': 'library', 'cc-food-court': 'cafe', 'uni-health-center': 'health', 'sports-complex': 'sports', 'main-gate-entry': 'gate', 'division-of-admission-block': 'admin' };
export const places = facts.filter(p => p.id !== 'block-37').map(p => {
  const id = aliases[p.id] || p.id;
  const category = id === 'library' ? 'Study' : p.group === 'Gate' ? 'Transport' : categories[p.category];
  const block = id === 'library' ? '37' : p.block;
  const coords = id === 'library' ? facts.find(p => p.id === 'block-37') : p;
  const name = id === 'health' ? 'Uni Health Centre' : p.name;
  const description = id === 'library' ? 'Study spaces, books, e-resources, and printing at LPU’s Central Library in Block 37.' : id === 'health' ? 'LPU’s on-campus health centre, with emergency care and ambulance support.' : p.id === 'uni-mall' ? 'Everyday essentials, shops, and places to eat at the campus Uni Mall.' : p.id === 'block-32' ? 'Academic Block 32. The 2024 induction guide lists Student Relationship support in Room 100; confirm the current desk through LPU.' : p.group === 'Gate' ? 'A campus entrance. Check university entry rules and access before travelling.' : category === 'Food' ? 'A food stop on the LPU campus. Check the outlet for its current menu and opening hours.' : category === 'Housing' ? 'A residential campus landmark. Access is subject to residence rules.' : category === 'Recreation' ? 'A place for sports and recreation. Check local availability and access.' : block ? `Find Block ${block} on the LPU campus. Check your timetable or UMS for the room and floor.` : `A campus landmark in ${p.group.toLowerCase()}. Check LPU for current services and access.`;
  return { id, name, block, category, icon: icons[category], color: colors[category], lat: coords.lat, lng: coords.lng, aliases: [...p.aliases, ...(id === 'library' ? ['block 37', '37', 'b37'] : []), ...(block ? [block, `block ${block}`] : [])], zone: block ? `Block ${block}` : p.group, description, reportedUse: p.reportedUse || '', locationNote: p.locationNote || '', hours: id === 'library' ? 'Book circulation: 8 AM – 9 PM' : id === 'health' ? 'Emergency services: 24 hours' : 'Check current hours locally', amenities: id === 'library' ? ['Books & e-resources', 'Study spaces', 'Printing'] : id === 'health' ? ['Emergency care', 'Ambulance', 'OPD services'] : block ? ['Academic block', 'Check room in UMS'] : [p.group, 'Campus access rules apply'], priority: p.priority, source: id === 'library' ? sources.library : id === 'health' ? sources.health : p.source || sources.locations, coordinateSource: p.source || sources.locations, coordinateStatus: 'Community-mapped pin', phone: id === 'health' ? '01824501227' : undefined };
});
export const getPlace = id => places.find(p => p.id === id);
export const featuredPlaces = ['library', 'uni-mall', 'health', 'gate'].map(getPlace);
export const normalize = text => String(text).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function matchesPlace(place, query) { const text = normalize([place.name, place.block, place.category, place.zone, place.description, place.reportedUse, ...place.aliases].join(' ')); return normalize(query).split(' ').every(w => text.split(' ').some(t => t.startsWith(w))); }

export function pointInFootprint(place, coordinates) {
  let inside = false;
  for (let i = 0, j = coordinates.length - 1; i < coordinates.length; j = i++) {
    const [xi, yi] = coordinates[i], [xj, yj] = coordinates[j];
    if ((yi > place.lat) !== (yj > place.lat) && place.lng < (xj - xi) * (place.lat - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export const buildingRecords = geography.buildings.map(b => {
  const ring = b.coordinates.slice(0, -1), lng = ring.reduce((s, p) => s + p[0], 0) / ring.length, lat = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const contained = places.filter(p => pointInFootprint(p, b.coordinates));
  return { ...b, lat, lng, placeIds: contained.map(p => p.id), title: b.name || (contained.length ? contained.map(p => p.name).join(' / ') : 'Unlabelled building'), source: `https://www.openstreetmap.org/way/${b.id}` };
});
export const getBuilding = id => buildingRecords.find(b => b.id === id);
export function parseRoomSearch(query) {
  const match = String(query).trim().match(/^(?:block\s*)?(\d{1,2}[a-z]?)\s*(?:[-/]\s*|(?:room|rm)\s*)([a-z]?\d{2,4}[a-z]?)$/i);
  return match ? { block: match[1].toUpperCase(), room: match[2].toUpperCase(), query: `block ${match[1]}` } : null;
}
export function metres(a, b) { const rad = Math.PI / 180, dlat = (b.lat - a.lat) * rad, dlng = (b.lng - a.lng) * rad; const h = Math.sin(dlat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dlng / 2) ** 2; return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)); }
export const nodes = geography.nodes;
export const edges = geography.roads.filter(r => r.foot !== 'no' && r.access !== 'no').flatMap(r => r.nodeIds.slice(1).map((to, i) => ({ from: r.nodeIds[i], to, distance: metres(nodes[r.nodeIds[i]], nodes[to]), accessible: r.type !== 'steps', name: r.name || (['footway', 'pedestrian'].includes(r.type) ? 'Campus walkway' : 'Campus road') })));
const adjacent = new Map();
for (const e of edges) { if (!adjacent.has(e.from)) adjacent.set(e.from, []); if (!adjacent.has(e.to)) adjacent.set(e.to, []); adjacent.get(e.from).push({ ...e, next: e.to }); adjacent.get(e.to).push({ ...e, next: e.from }); }
function nearest(point) { let result = null; for (const id of adjacent.keys()) { const distance = metres(point, nodes[id]); if (!result || distance < result.distance) result = { id, distance }; } return result?.distance <= 120 ? result : null; }
export function findRoute(from, to, avoidStairs = false) {
  const start = typeof from === 'object' ? from : getPlace(from), end = getPlace(to);
  if (!start || !end) return null;
  if (start.id === end.id) return { path: [], coordinates: [[end.lat, end.lng]], distance: 0, minutes: 0, steps: [], estimated: true };
  const first = nearest(start), last = nearest(end);
  if (!first || !last) return null;
  const distances = new Map([[first.id, 0]]), previous = new Map(), remaining = new Set(adjacent.keys());
  while (remaining.size) {
    let current = null, best = Infinity;
    for (const id of remaining) { const d = distances.get(id) ?? Infinity; if (d < best) { best = d; current = id; } }
    if (!current) break;
    remaining.delete(current); if (current === last.id) break;
    for (const edge of adjacent.get(current) || []) { if (avoidStairs && !edge.accessible) continue; const d = best + edge.distance; if (d < (distances.get(edge.next) ?? Infinity)) { distances.set(edge.next, d); previous.set(edge.next, { id: current, name: edge.name, distance: edge.distance }); } }
  }
  if (!Number.isFinite(distances.get(last.id))) return null;
  const path = [last.id], segments = [];
  while (path[0] !== first.id) { const p = previous.get(path[0]); if (!p) return null; segments.unshift(p); path.unshift(p.id); }
  const steps = [];
  for (const s of segments) { if (steps.at(-1)?.name === s.name) steps.at(-1).distance += s.distance; else steps.push({ name: s.name, distance: s.distance }); }
  const distance = Math.round(distances.get(last.id) + first.distance + last.distance);
  return { path, coordinates: [[start.lat, start.lng], ...path.map(id => [nodes[id].lat, nodes[id].lng]), [end.lat, end.lng]], distance, minutes: Math.max(1, Math.ceil(distance / 75)), steps: steps.map(s => ({ ...s, distance: Math.round(s.distance) })), connectors: Math.round(first.distance + last.distance), estimated: true };
}
export function googleDirections(place, origin) { const url = new URL('https://www.google.com/maps/dir/'); url.searchParams.set('api', '1'); url.searchParams.set('destination', `${place.lat},${place.lng}`); url.searchParams.set('travelmode', 'walking'); if (origin) url.searchParams.set('origin', `${origin.lat},${origin.lng}`); return url.href; }
export const seedItems = [
  { id: 'sample-1', title: 'Wireless headphones', category: 'Electronics', type: 'Found', location: 'library', description: 'Example listing: headphones found near the library. Use identifying details when creating a real report.', date: '2026-11-18', art: 'headphones', color: 'sage', sample: true, campusVersion: 'lpu-v1' },
  { id: 'sample-2', title: 'Blue water bottle', category: 'Everyday essentials', type: 'Found', location: 'sports', description: 'Example listing: a reusable bottle left near the sports complex.', date: '2026-11-18', art: 'bottle', color: 'blue', sample: true, campusVersion: 'lpu-v1' },
  { id: 'sample-3', title: 'Keys with a green tag', category: 'Keys & cards', type: 'Found', location: 'cafe', description: 'Example listing: keys with a green tag found near the food court.', date: '2026-11-17', art: 'keys', color: 'peach', sample: true, campusVersion: 'lpu-v1' },
  { id: 'sample-4', title: 'Everyday backpack', category: 'Bags & accessories', type: 'Lost', location: 'block-25', description: 'Example listing: a brown backpack last seen in an academic block.', date: '2026-11-17', art: 'backpack', color: 'lavender', sample: true, campusVersion: 'lpu-v1' },
];
export const itemCategories = ['Electronics', 'Keys & cards', 'Bags & accessories', 'Everyday essentials', 'Books & stationery', 'Other'];
export const formatDate = date => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Calcutta' }).format(new Date(`${date}T12:00:00+05:30`));
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Calcutta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export function validReports(v) { return Array.isArray(v) && v.every(r => r && typeof r.id === 'string' && typeof r.title === 'string' && typeof r.description === 'string' && ['Lost', 'Found'].includes(r.type) && itemCategories.includes(r.category) && typeof r.location === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && Number.isFinite(new Date(`${r.date}T12:00:00`).getTime())); }
export function itemLocation(item) { const old = { library: 'Central Library', cafe: 'Campus Café', center: 'Student Centre', health: 'Health Centre', sports: 'Sports Complex', hostel: 'Maple Residence', engineering: 'Engineering Block', arts: 'Arts & Sciences', admin: 'Administration', gate: 'Main Gate' }; if (!item.campusVersion && !item.sample) return `Earlier demo · ${old[item.location] || item.location}`; return getPlace(item.location)?.name || 'Campus location'; }
