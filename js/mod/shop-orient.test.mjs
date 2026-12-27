import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickFrontWall, isLodgingOrSacred } from './shop-orient.js';

const wall = (over) => ({ x: 0, z: 0, nx: 0, nz: 1, l: 10, face: 0, ...over });

test('pickFrontWall picks the main road (cls 2) over the nearer back lane (cls 5)', () => {
  const lane = wall({ face: 0 }),
    main = wall({ face: 1 });
  const streetFn = (w) => (w === lane ? [3, 5] : [8, 2]); // lane: residential 3 m off; main road: primary 8 m off
  assert.equal(pickFrontWall([lane, main], streetFn), main);
});

test('pickFrontWall breaks a tie on cls by the smaller kerb', () => {
  const near = wall({ face: 0 }),
    far = wall({ face: 1 });
  const streetFn = (w) => (w === near ? [4, 2] : [9, 2]);
  assert.equal(pickFrontWall([near, far], streetFn), near);
});

test('pickFrontWall breaks a tie on cls and kerb by the longer wall', () => {
  const short = wall({ face: 0, l: 6 }),
    long = wall({ face: 1, l: 14 });
  assert.equal(pickFrontWall([short, long], () => [5, 3]), long);
});

test('pickFrontWall returns null when every wall is beyond maxKerb', () => {
  const walls = [wall({ face: 0 }), wall({ face: 1 })];
  assert.equal(pickFrontWall(walls, () => [20, 2]), null);
  assert.equal(pickFrontWall(walls, () => [99, 9]), null); // no road found at all
  assert.equal(pickFrontWall(walls, () => [5, 2], 4), null); // a tighter maxKerb
  assert.equal(pickFrontWall([], () => [1, 0]), null);
});

test('pickFrontWall stays deterministic on a full tie (first wall wins)', () => {
  const a = wall({ face: 0 }),
    b = wall({ face: 1 });
  assert.equal(pickFrontWall([a, b], () => [5, 2]), a);
});

test('isLodgingOrSacred is true for lodgings, sacred places, pharmacies', () => {
  for (const c of [
    'hotel',
    'buddhist_place_of_worship',
    'pharmacy',
    'resort',
    'lodging',
    'lodge',
    'hindu_place_of_worship',
    'religious_organization',
    'hospital',
    'clinic',
    'atm',
    'guest_house',
  ])
    assert.equal(isLodgingOrSacred(c), true, c);
});

test('isLodgingOrSacred is false for ordinary retail', () => {
  for (const c of ['cafe', 'auto_dealer', 'school', 'restaurant', 'bank', 'hardware_store', ''])
    assert.equal(isLodgingOrSacred(c), false, c);
});
