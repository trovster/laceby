import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { boundsOf, intersects, mergeChunks, NORTH_YAW, normaliseYaw, project, RESOLUTIONS, rotationMatrix, tileYaw, tilesForView, unproject } from '../src/pocket-city/tiles.ts';

const manifest = JSON.parse(fs.readFileSync(new URL('../public/map/manifest.json', import.meta.url)));
const chunks = manifest.chunks.map(c => JSON.parse(fs.readFileSync(new URL(`../public/map/${c.file}`, import.meta.url))));
const village = mergeChunks(chunks, manifest);
const enu = (lat, lon) => [(lon - manifest.meta.lon) * 111320 * Math.cos(manifest.meta.lat * Math.PI / 180), (lat - manifest.meta.lat) * 110574];
function inside(p, ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}

test('isometric projection and pointer panning round-trip at village edges', () => {
  for (const yaw of [0, 15, 90, 180, 225, 270, 345]) for (const point of [[0, 0], [300.1, -309.67], [-928, 920], [754, -934]]) {
    const result = unproject(project(point, 0, yaw), yaw);
    assert.ok(Math.hypot(result[0] - point[0], result[1] - point[1]) < 1e-9);
  }
});

test('the compass north view and cached-tile rotation use the same geographic projection', () => {
  const north = project([0, 1], 0, NORTH_YAW);
  assert.ok(Math.abs(north[0]) < 1e-9 && north[1] < 0, 'North must point straight up.');
  for (const from of [0, 225, 345]) for (const to of [15, 90, 270]) {
    const p = [-145, 360], [u, v] = project(p, 0, from), [a, b, c, d] = rotationMatrix(from, to);
    const expected = project(p, 0, to);
    assert.ok(Math.hypot(a * u + c * v - expected[0], b * u + d * v - expected[1]) < 1e-9);
  }
  assert.equal(normaliseYaw(-90), 270);
  assert.equal(tileYaw(359), 0);
});

test('tile selection covers every viewport corner including negative map coordinates', () => {
  for (const resolution of RESOLUTIONS) {
    const center = [-415, 320], width = 950, height = 640;
    const [u, v] = project(center), tiles = tilesForView(center, resolution, width, height, 0);
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const p = [u + dx * width / resolution / 2, v + dy * height / resolution / 2];
      assert.ok(tiles.some(tile => {
        const span = tile.size / tile.resolution;
        return p[0] >= tile.x * span && p[0] <= (tile.x + 1) * span && p[1] >= tile.y * span && p[1] <= (tile.y + 1) * span;
      }));
    }
    assert.ok(tiles.every(tile => tile.size / tile.resolution < 285), 'Overview tasks must also cover bounded world sections.');
  }
});

test('spatial chunks preserve Laceby and its requested landmark footprints', () => {
  assert.equal(village.buildings.length, manifest.counts.buildings);
  assert.equal(new Set(village.buildings.map(b => b.id)).size, village.buildings.length);
  assert.ok(village.buildings.length > 1500);
  for (const id of ['w670995796', 'w404269374', 'w404269380', 'w404269383', 'w1188508588', 'w1362621660', 'w1362682698', 'w1362618498', 'w1362625443', 'w1362625444']) {
    const b = village.buildings.find(b => b.id === id);
    assert.ok(b, `Missing landmark ${id}`);
    assert.ok(b.ring.length >= 4);
  }
  for (const id of ['w1362650042', 'w1362650043']) assert.ok(!village.buildings.some(b => b.id === id), 'Open sports courts must not become houses.');
  for (const id of ['mulberries', 'bishops', 'fieldhead', 'allotments', 'legion', 'rookery', 'cemetery']) {
    assert.ok(manifest.landmarks.some(l => l.id === id));
  }
  assert.equal(manifest.landmarks.find(l => l.id === 'bishops').name, 'Bishops Grange');
  assert.equal(manifest.landmarks.find(l => l.id === 'fieldhead').name, 'Levesbi Park');
  assert.deepEqual(manifest.landmarks.filter(l => l.group === 'estate').map(l => l.id).sort(), ['bishops', 'fieldhead', 'mulberries']);
  assert.ok(!manifest.areas?.length, 'Place navigation must not add selection boundaries.');
});

test('the connected tennis courts and north-south adult football pitch have the right geometry', () => {
  const extras = village.extras;
  const tennis = extras.find(e => e.id === 'butt-lane-tennis');
  assert.equal(tennis.kind, 'tennis-pair');
  assert.ok(!extras.some(e => ['w1362650042', 'w1362650043'].includes(e.id)), 'The courts should be one connected site.');
  const pitch = extras.find(e => e.id === 'illustrative-football').ring;
  assert.equal(Math.hypot(pitch[1][0] - pitch[0][0], pitch[1][1] - pitch[0][1]), 50);
  assert.equal(Math.hypot(pitch[3][0] - pitch[0][0], pitch[3][1] - pitch[0][1]), 90);
  assert.equal(pitch[3][0], pitch[0][0]);
  assert.ok(pitch[3][1] > pitch[0][1], 'The goal-to-goal axis must point north-south.');
  const square = extras.find(e => e.id === 'village-square');
  assert.ok(!village.trees.some(t => inside(t, square.ring)), 'The village square should be empty.');
});

test('the selected western buildings and outlying properties are omitted', () => {
  const excluded = ['w159340432', 'w697221860', 'w1360208227', 'w1362629682', 'w1422844114',
    'w1362639631', 'w1362639632', 'w1362639633', 'w1362639634', 'w1362639635', 'w1362629681',
    ...Array.from({ length: 6 }, (_, i) => `w${1362633134 + i}`),
    ...Array.from({ length: 7 }, (_, i) => `w${1362922958 + i}`), 'w1567763502',
    ...Array.from({ length: 10 }, (_, i) => `w${1332423492 + i}`)];
  for (const id of excluded) assert.ok(!village.buildings.some(b => b.id === id), `Unwanted property ${id} remains.`);
  // The stretch beyond the BMW junction and the western filling station should be blank.
  for (const [lat, lon] of [[53.5417, -.1565], [53.5358, -.1825]]) {
    const p = enu(lat, lon);
    assert.ok(!village.roads.some(r => inside(p, r[0])));
    assert.ok(!village.buildings.some(b => Math.hypot(b.obb.c[0] - p[0], b.obb.c[1] - p[1]) < 50));
  }
});

test('named roads include local streets and repeat along their mapped carriageways', () => {
  for (const name of ['Cooper Lane', 'Grimsby Road', 'Charles Avenue', 'Keith Crescent', 'Hawerby Road']) {
    assert.ok(manifest.streets.some(s => s.name === name), `Missing road name ${name}`);
  }
  for (const name of ['Grimsby Road', 'Cooper Lane', 'High Street', 'Butt Lane']) {
    const labels = manifest.streets.filter(s => s.name === name);
    assert.ok(labels.length > 1, `${name} should repeat along its length.`);
    for (const [i, label] of labels.entries()) {
      assert.ok(!labels.slice(i + 1).some(other => Math.hypot(other.at[0] - label.at[0], other.at[1] - label.at[1]) < 64.9), 'Parallel carriageways must not double up their names.');
    }
  }
  for (const label of manifest.streets) {
    assert.ok(Math.abs(Math.hypot(...label.along) - 1) < 1e-6, 'Road labels need a measured unit tangent.');
    assert.ok(village.roads.some(r => inside(label.at, r[0]) && !r.slice(1).some(hole => inside(label.at, hole))), `${label.name} must sit along its road.`);
  }
});

test('the northern dogleg is removed and labels sit beside the requested features', () => {
  const p = enu(53.54895, -.1668);
  assert.ok(!village.roads.some(r => inside(p, r[0])), 'The dogleg road must not remain in the northern fringe.');
  assert.equal(manifest.landmarks.find(l => l.id === 'church').height, 10);
  const estate = manifest.landmarks.find(l => l.id === 'fieldhead');
  assert.ok(estate.at[1] < -550 && estate.at[1] > -670, 'Levesbi Park should be labelled among its houses.');
  assert.equal(manifest.landmarks.find(l => l.id === 'school').name, 'Stanford School');
  assert.equal(manifest.landmarks.find(l => l.id === 'square').short, 'Village Square');
});

test('the A46, western junction and eastern BMW junction are present', () => {
  for (const [lat, lon] of [[53.5357706, -.180356], [53.5355261, -.1799481], [53.5352902, -.180332], [53.5355227, -.1807567], [53.53585, -.18065], [53.5380628, -.1741354], [53.5412957, -.1588970]]) {
    const p = enu(lat, lon);
    assert.ok(village.roads.some(rings => inside(p, rings[0]) && !rings.slice(1).some(r => inside(p, r))), `Missing road at ${lat},${lon}`);
  }
  assert.ok(village.centerlines.some(r => r.name === 'High Street'));
  assert.ok(village.centerlines.some(r => r.name === 'Barton Street'), 'The A18 western approach should remain.');
  assert.ok(village.centerlines.some(r => r.name === 'Caistor Road'), 'The western parallel road should remain.');
});

test('Aylesby and the two detached housing pockets are outside the map', () => {
  for (const [lat, lon] of [[53.55119, -.18236], [53.54211, -.18657], [53.54042, -.18363]]) {
    const p = enu(lat, lon);
    assert.ok(!manifest.boundary.some(r => inside(p, r[0])));
    assert.ok(!village.buildings.some(b => Math.hypot(b.obb.c[0] - p[0], b.obb.c[1] - p[1]) < 150));
  }
  assert.equal(manifest.boundary.length, 1, 'The village boundary must not contain isolated pockets.');
});

test('each zoom builds only the buildings intersecting its tile, with no duplicates', () => {
  const center = manifest.landmarks.find(l => l.id === 'church').at;
  for (const yaw of [0, 90, 225, 270]) for (const resolution of RESOLUTIONS) {
    const tile = tilesForView(center, resolution, 960, 640, 0, yaw)[0];
    const refs = chunks.filter((c, i) => intersects(tile.bounds, manifest.chunks[i].bounds));
    const scene = mergeChunks(refs, manifest, tile);
    assert.ok(scene.buildings.length > 0);
    assert.ok(scene.buildings.length < 500);
    assert.equal(new Set(scene.buildings.map(b => b.id)).size, scene.buildings.length);
    const doubled = mergeChunks([...refs, ...refs], manifest, tile);
    assert.equal(doubled.buildings.length, scene.buildings.length);
  }
});

test('published village geometry is finite and its landmark locations lie in the village', () => {
  for (const b of village.buildings) for (const p of b.ring) assert.ok(p.every(Number.isFinite));
  for (const landmark of manifest.landmarks) assert.ok(manifest.boundary.some(r => inside(landmark.at, r[0])));
  const bounds = boundsOf(village.buildings.flatMap(b => b.ring));
  assert.ok(bounds[2] - bounds[0] > 1000 && bounds[3] - bounds[1] > 1000, 'The map must retain the full village settlement.');
});
