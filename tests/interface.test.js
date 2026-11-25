import test, { before, beforeEach, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';

let dom, root, App, createRoot;

before(async () => {
  dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://127.0.0.1:5173/#overview', pretendToBeVisual: true });
  for (const key of ['window', 'document', 'location', 'localStorage', 'HTMLElement', 'HTMLInputElement', 'FormData', 'Event', 'MouseEvent']) globalThis[key] = dom.window[key];
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.scrollTo = () => {};
  // jsdom has no native top-layer UI; exercise dialog contents and dismissal.
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  await mkdir('artifacts/testing', { recursive: true });
  await build({ entryPoints: ['src/LpuApp.jsx'], outfile: 'artifacts/testing/app.mjs', bundle: true, platform: 'node', format: 'esm', packages: 'external', logLevel: 'silent' });
  ({ createRoot } = await import('react-dom/client'));
  ({ default: App } = await import(pathToFileURL(resolve('artifacts/testing/app.mjs')).href));
});

beforeEach(async () => {
  localStorage.clear();
  dom.window.history.replaceState({}, '', '/#overview');
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(React.createElement(App)));
});
afterEach(async () => { await act(async () => root.unmount()); });
after(() => dom.window.close());

const bodyText = () => document.body.textContent;
const button = text => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === text);
async function click(element) { assert.ok(element, 'Expected UI control to exist'); await act(async () => { element.click(); await new Promise(resolve => setTimeout(resolve, 15)); }); }
async function visit(page) { await click(document.querySelector(`a[href="#${page}"]`)); }
async function fill(selector, value) {
  const input = document.querySelector(selector);
  assert.ok(input, `Expected ${selector}`);
  await act(async () => {
    const prototype = input.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : input.tagName === 'SELECT' ? dom.window.HTMLSelectElement.prototype : dom.window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, value);
    input.dispatchEvent(new dom.window.Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
}
async function submit(form) { await act(async () => { form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); await new Promise(resolve => setTimeout(resolve, 15)); }); }
async function reloadApp() { await act(async () => root.unmount()); root = createRoot(document.getElementById('root')); await act(async () => root.render(React.createElement(App))); }

test('a saved campus place survives a fresh app mount and can be unsaved', async () => {
  await click([...document.querySelectorAll('.popular-place')].find(b => b.textContent.includes('Central Library')));
  await click(button('Save place'));
  assert.deepEqual(JSON.parse(localStorage.getItem('campusly:lpu:saved:v1')), ['library']);
  await click(document.querySelector('[aria-label="Close dialog"]'));
  await visit('saved');
  await reloadApp();
  assert.equal(document.querySelectorAll('.place-card').length, 1);
  assert.match(document.querySelector('.place-card').textContent, /Central Library/);
  await click(document.querySelector('[aria-label="Unsave Central Library"]'));
  assert.match(bodyText(), /Your favourites start here/);
});

test('the planner draws an estimated LPU path and supports avoiding mapped stairs', async () => {
  await visit('map');
  await click(document.querySelector('#map-tab-route'));
  await fill('.route-form select', 'gate');
  const selects = document.querySelectorAll('.route-form select');
  await act(async () => { selects[1].value = 'library'; selects[1].dispatchEvent(new dom.window.Event('change', { bubbles: true })); });
  await click(button('Find my route'));
  const result = document.querySelector('.route-result').textContent;
  assert.match(result, /1,074 m.*Mapped walking route/);
  assert.match(result, /Start at Main Gate/);
  assert.match(result, /Arrive near Central Library/);
  assert.match(result, /Estimated from mapped paths/);
  assert.ok(document.querySelectorAll('.route-result li').length >= 3);
  assert.ok(document.querySelector('.route-line'));
  await click(document.querySelector('.route-form input[type="checkbox"]'));
  assert.equal(document.querySelector('.route-result'), null);
  await click(button('Find my route'));
  assert.match(document.querySelector('.route-result').textContent, /Mapped walking route/);
  assert.match(document.querySelector('.checkbox-field').textContent, /Accessibility and access need local confirmation/);
});

test('unconnected LPU destinations offer an external map without inventing a path', async () => {
  await visit('map');
  await click(document.querySelector('#map-tab-route'));
  const destination = document.querySelectorAll('.route-form select')[1];
  await act(async () => { destination.value = 'cricket-ground'; destination.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });
  await click(button('Find my route'));
  assert.equal(document.querySelector('.route-result'), null);
  assert.equal(document.querySelector('.route-line'), null);
  assert.match(document.querySelector('.route-unavailable').textContent, /No complete path is mapped yet/);
  assert.match(document.querySelector('.route-unavailable a').href, /google.com\/maps\/dir/);
});

test('a report is saved, restored, and can be marked as reunited', async () => {
  await visit('lost-found');
  await click(button('Report an item'));
  await fill('input[name="title"]', 'Blue notebook');
  await fill('textarea[name="description"]', 'A blue notebook with a constellation drawing on the cover.');
  await submit(document.querySelector('dialog form'));
  assert.match(bodyText(), /Your item reports/);
  assert.match(bodyText(), /Blue notebook/);
  const persisted = JSON.parse(localStorage.getItem('campusly:reports:v1'));
  assert.equal(persisted.length, 1);
  assert.equal(persisted[0].title, 'Blue notebook');
  assert.equal(persisted[0].campusVersion, 'lpu-v1');
  await reloadApp();
  await click([...document.querySelectorAll('.item-card')].find(b => b.textContent.includes('Blue notebook')));
  await click(button('Mark as reunited'));
  assert.match(document.querySelector('.item-card').textContent, /Reunited/);
  assert.equal(JSON.parse(localStorage.getItem('campusly:reports:v1'))[0].resolved, true);
});

test('the illustrated index exposes missing departments and keeps historical labels separate from geographic facts', async () => {
  await visit('map');
  await click(document.querySelector('#map-tab-index'));
  assert.equal(document.querySelectorAll('.reference-results .explorer-place').length, 50);
  await fill('[aria-label="Find a campus block or landmark"]', 'Architecture');
  await click(document.querySelector('.reference-results .explorer-place-select'));
  assert.match(document.querySelector('.reference-selected').textContent, /Architecture & Planning/);
  await click(button('Information'));
  assert.match(document.querySelector('dialog').textContent, /2020 reference/);
  assert.ok(![...document.querySelectorAll('dialog button')].some(b => b.textContent.includes('Get directions')));
  await click(document.querySelector('[aria-label="Close dialog"]'));
  await fill('[aria-label="Find a campus block or landmark"]', 'Block 37');
  await click(document.querySelector('.reference-results .explorer-place-select'));
  await click(button('Information'));
  assert.match(document.querySelector('dialog').textContent, /Research/);
  assert.match(document.querySelector('dialog').textContent, /Central Library/);
  assert.ok([...document.querySelectorAll('dialog button')].some(b => b.textContent.includes('Get directions')));
});

test('directory, lost-and-found, and global search return matching results', async () => {
  await visit('services');
  await fill('[aria-label="Search campus services"]', 'Block 37');
  assert.equal(document.querySelectorAll('.place-card').length, 1);
  assert.match(document.querySelector('.place-card').textContent, /Central Library/);
  await visit('lost-found');
  await fill('[aria-label="Search lost and found"]', 'keys');
  assert.equal(document.querySelectorAll('.item-card').length, 1);
  assert.match(document.querySelector('.item-card').textContent, /Keys with a green tag/);
  await click(button('Lost'));
  assert.equal(document.querySelectorAll('.item-card').length, 0);
  assert.match(bodyText(), /No matches just yet/);
  await fill('[aria-label="Search campus places and items"]', 'library');
  await submit(document.querySelector('.global-search'));
  assert.match(document.querySelector('dialog').textContent, /Central Library/);
  assert.match(document.querySelector('dialog').textContent, /Wireless headphones/);
});

test('a recovery note is retained in My reports without implying delivery', async () => {
  await visit('lost-found');
  await click([...document.querySelectorAll('.item-card')].find(b => b.textContent.includes('Wireless headphones')));
  await click(button('This might be mine'));
  await fill('textarea[name="note"]', 'The headphones have a small green star on the left ear cup.');
  await submit(document.querySelector('dialog form'));
  assert.match(bodyText(), /small green star/);
  assert.match(bodyText(), /Campus staff have not received these notes/);
  await reloadApp();
  assert.match(document.querySelector('.notes-list').textContent, /small green star/);
});

test('earlier demo reports retain their original location without real LPU directions', async () => {
  const legacy = { id: 'legacy', title: 'Earlier bottle', description: 'A bottle saved in the earlier preview.', type: 'Found', category: 'Everyday essentials', location: 'cafe', date: '2026-11-19' };
  localStorage.setItem('campusly:reports:v1', JSON.stringify([legacy]));
  await reloadApp();
  await visit('reports');
  const card = document.querySelector('.item-card');
  assert.match(card.textContent, /Earlier demo · Campus Café/);
  await click(card);
  assert.ok(![...document.querySelectorAll('dialog button')].some(b => b.textContent.includes('View on map')));
  assert.equal(JSON.parse(localStorage.getItem('campusly:reports:v1'))[0].location, 'cafe');
});
