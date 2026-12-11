import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { footprintRoofGeometry } from '../src/pocket-city/roof-geometry.js';

const area = r => Math.abs(r.reduce((s, a, i) => { const b = r[(i + 1) % r.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);
const manifest = JSON.parse(fs.readFileSync(new URL('../public/map/manifest.json', import.meta.url)));
const buildings = [...new Map(manifest.chunks.flatMap(c => JSON.parse(fs.readFileSync(new URL(`../public/map/${c.file}`, import.meta.url))).buildings).map(b => [b.id, b])).values()];

test('every published house roof covers its own footprint and closes its attic edges', () => {
  const houses = buildings.filter(b => b.footprintRoof);
  assert.ok(houses.length > 1400, 'The audit must cover all generic residential roofs.');
  for (const b of houses) {
    const mesh = footprintRoofGeometry(b.ring, b.roofFrame || b.obb);
    assert.ok(mesh.slopes.length > 0, `${b.id} has no roof cap.`);
    const coverage = mesh.slopes.reduce((s, r) => s + area(r), 0);
    assert.ok(Math.abs(coverage - area(b.ring)) < .0001, `${b.id} has a gap or excess roof area.`);
    for (const p of [...mesh.slopes.flat(), ...mesh.fascias.flat(), ...mesh.ridge.flat()]) {
      assert.ok(p.every(Number.isFinite), `${b.id} has a nonfinite roof vertex.`);
      assert.ok(p[2] >= 0 && p[2] <= 1, `${b.id} has an invalid roof height.`);
    }
    for (const fascia of mesh.fascias) {
      assert.equal(fascia[0][2], 0); assert.equal(fascia[1][2], 0);
      assert.ok(fascia[2][2] + fascia[3][2] > 0, `${b.id} has an open gable.`);
    }
  }
});

test('attached homes have a common ridge frame across each accepted roof group', () => {
  const groups = new Map();
  for (const b of buildings.filter(b => b.roofGroup)) {
    if (!groups.has(b.roofGroup)) groups.set(b.roofGroup, []);
    groups.get(b.roofGroup).push(b);
  }
  assert.ok(groups.size > 10, 'The shared-roof audit must include attached homes.');
  for (const members of groups.values()) {
    assert.ok(members.length >= 2);
    for (const b of members) assert.deepEqual(b.roofFrame, members[0].roofFrame);
  }
});

test('a concave house retains its notch and complete roof height', () => {
  const ring = [[0, 0], [12, 0], [12, 4], [7, 4], [7, 10], [0, 10]];
  const mesh = footprintRoofGeometry(ring, { c: [6, 5], ax: [1, 0], L: 12, W: 10 });
  assert.equal(mesh.slopes.reduce((s, r) => s + area(r), 0), area(ring));
  assert.ok(mesh.fascias.some(face => face.some(p => p[0] === 7 && p[1] >= 4)), 'The internal corner needs a closed attic face.');
});

test('a ridge crossing a deep notch creates separate roof pieces without a connecting edge', () => {
  const b = buildings.find(b => b.id === 'w1362847369');
  const mesh = footprintRoofGeometry(b.ring, b.roofFrame || b.obb);
  assert.equal(mesh.slopes.length, 3);
  assert.equal(mesh.ridge.length, 2);
  assert.ok(Math.abs(mesh.slopes.reduce((s, r) => s + area(r), 0) - area(b.ring)) < .0001);
});
