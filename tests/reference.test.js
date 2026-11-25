import test from 'node:test';
import assert from 'node:assert/strict';
import { referenceBlocks, referenceSource, matchesReference } from '../src/lpu-reference.js';
import { getPlace } from '../src/data.js';

test('reference hotspots stay within the illustration and do not invent geographic pins', () => {
  assert.equal(referenceBlocks.length, 50);
  assert.equal(new Set(referenceBlocks.map(b => b.id)).size, referenceBlocks.length);
  assert.equal(referenceBlocks.filter(b => b.point).length, 45);
  for (const block of referenceBlocks) {
    if (block.point) {
      assert.ok(block.point[0] >= 0 && block.point[0] < referenceSource.width, block.id);
      assert.ok(block.point[1] >= 0 && block.point[1] < referenceSource.height, block.id);
    }
    if (block.placeId) assert.ok(getPlace(block.placeId), block.id);
    assert.equal(block.lat, undefined);
    assert.equal(block.lng, undefined);
  }
});

test('departments and block numbers find the source index independently of current directory labels', () => {
  assert.deepEqual(referenceBlocks.filter(b => matchesReference(b, 'pharmacy')).map(b => b.block), ['4', '7']);
  assert.deepEqual(referenceBlocks.filter(b => matchesReference(b, 'Block 6')).map(b => b.block), ['6']);
  assert.deepEqual(referenceBlocks.filter(b => matchesReference(b, 'computer science')).map(b => b.block), ['34']);
  const research = referenceBlocks.find(b => b.block === '37');
  assert.equal(research.name, 'Research');
  assert.equal(getPlace(research.placeId).name, 'Central Library');
});
