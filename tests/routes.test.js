import test from 'node:test';
import assert from 'node:assert/strict';
import { findRoute, edges, nodes, places, getPlace, campus, geography, matchesPlace, metres, googleDirections, validReports } from '../src/data.js';

test('real LPU geography and named pins remain inside the campus bounds', () => {
  assert.equal(geography.buildings.length, 138);
  assert.equal(places.length, 110);
  assert.equal(new Set(places.map(p => p.id)).size, places.length);
  for (const p of places) {
    assert.ok(p.lat >= campus.bounds[0][0] && p.lat <= campus.bounds[1][0], p.name);
    assert.ok(p.lng >= campus.bounds[0][1] && p.lng <= campus.bounds[1][1], p.name);
    assert.equal(p.coordinateStatus, 'Community-mapped pin');
  }
});

test('connected routes follow adjacent mapped roads with measured distances', () => {
  const start = getPlace('gate');
  let connected = 0;
  for (const end of places.filter(p => p.id !== 'gate')) {
    const route = findRoute(start.id, end.id);
    if (!route) continue;
    connected++;
    assert.deepEqual(route.coordinates[0], [start.lat, start.lng]);
    assert.deepEqual(route.coordinates.at(-1), [end.lat, end.lng]);
    let distance = metres(start, nodes[route.path[0]]) + metres(end, nodes[route.path.at(-1)]);
    for (let i = 1; i < route.path.length; i++) {
      const edge = edges.find(e => (e.from === route.path[i - 1] && e.to === route.path[i]) || (e.to === route.path[i - 1] && e.from === route.path[i]));
      assert.ok(edge, `Missing mapped road for ${end.name}`);
      distance += edge.distance;
    }
    assert.equal(route.distance, Math.round(distance));
    assert.equal(route.minutes, Math.max(1, Math.ceil(route.distance / 75)));
    assert.equal(route.estimated, true);
  }
  assert.equal(connected, 94);
  assert.equal(findRoute('gate', 'library').distance, 1074);
});

test('avoiding mapped stairs traverses permitted road segments', () => {
  for (const id of ['library', 'uni-mall', 'health', 'sports']) {
    const ordinary = findRoute('gate', id), route = findRoute('gate', id, true);
    assert.ok(route);
    assert.ok(route.distance >= ordinary.distance);
    for (let i = 1; i < route.path.length; i++) {
      assert.ok(edges.some(e => e.accessible && ((e.from === route.path[i - 1] && e.to === route.path[i]) || (e.to === route.path[i - 1] && e.from === route.path[i]))));
    }
  }
});

test('same-place, invalid, distant, and unmapped routes have explicit outcomes', () => {
  const same = findRoute('library', 'library');
  assert.equal(same.distance, 0);
  assert.equal(same.minutes, 0);
  assert.deepEqual(same.path, []);
  assert.deepEqual(same.coordinates, [[getPlace('library').lat, getPlace('library').lng]]);
  assert.equal(findRoute('missing', 'library'), null);
  assert.equal(findRoute('gate', 'missing'), null);
  assert.equal(findRoute(null, 'library'), null);
  assert.equal(findRoute({ id: 'current', lat: 28.6, lng: 77.2 }, 'library'), null);
  assert.equal(findRoute('gate', 'cricket-ground'), null);
  assert.equal(findRoute('gate', 'food-factory-non-veg'), null);
});

test('block aliases and external directions use actual LPU coordinates', () => {
  for (const alias of ['37', 'b37', 'Block 37']) assert.deepEqual(places.filter(p => matchesPlace(p, alias)).map(p => p.id), ['library']);
  const url = new URL(googleDirections(getPlace('library'), getPlace('gate')));
  assert.equal(url.searchParams.get('destination'), '31.251914,75.703995');
  assert.equal(url.searchParams.get('origin'), '31.26055,75.706795');
  assert.equal(url.searchParams.get('travelmode'), 'walking');
});

test('malformed persisted reports are rejected', () => {
  assert.equal(validReports({ title: 'Bottle' }), false);
  assert.equal(validReports([{ id: '1', title: 'Bottle', type: 'Found' }]), false);
  assert.equal(validReports([{ id: '1', title: 'Bottle', description: 'Blue bottle', type: 'Found', category: 'Everyday essentials', location: 'cafe', date: '2026-11-19' }]), true);
});
