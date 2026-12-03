// The 3D layout of DC-01: everything placed lands inside its own room on its own floor, racks
// do not overlap, and the handover's unusable placement points are measured, not drawn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { rowsFromWorkbook, ingest } from './cobie.js';
import { cmdbGraph } from './cmdb-slice.js';
import { buildTwin, mergeGraphs } from './dc-twin.js';
import { layoutTwin, placementCheck, FOOTPRINT } from './twin-layout.js';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx');
const pub = new URL('../../public/eaiq/', import.meta.url);
const spec = JSON.parse(readFileSync(new URL('cobie_spec.json', pub), 'utf8'));
const rows = rowsFromWorkbook(XLSX, XLSX.read(readFileSync(new URL('pack/COBie_DC01_handover.xlsx', pub)), { type: 'buffer' }), spec);
const at = '2026-12-02T10:00:00Z';
const res = ingest(rows, spec, 'COBie_DC01_handover.xlsx', at, 'DC01');
const G = mergeGraphs(res.mapped, cmdbGraph(new Set(res.mapped.nodes.keys()), at));
const tw = buildTwin(rows, res, G);
const L = layoutTwin(rows, tw);

test('every floor of the twin is laid out, with its rooms inside the footprint', () => {
  assert.deepEqual(L.floors.map((f) => f.name), tw.floors.map((f) => f.name));
  assert.deepEqual(L.floors.map((f) => f.elevation), [0, 7, 13.5, 20]);
  for (const r of L.rooms) {
    assert.ok(r.x >= 0 && r.z >= 0 && r.x + r.w <= FOOTPRINT.w + 1e-6 && r.z + r.d <= FOOTPRINT.d + 1e-6, r.name);
    assert.ok(r.w > 2 && r.d > 2, `${r.name} too small: ${r.w}×${r.d}`);
  }
  const placed = tw.floors.flatMap((f) => f.spaces.filter((s) => s.placed).map((s) => s.name)).sort();
  assert.deepEqual(L.rooms.map((r) => r.name).sort(), placed);
});

test('every item sits inside its own room, on its room’s floor', () => {
  const room = Object.fromEntries(L.rooms.map((r) => [r.name, r]));
  for (const i of L.items) {
    const r = room[i.room];
    assert.equal(i.floor, r.floor, i.id);
    assert.ok(i.x - i.w / 2 >= r.x - 1e-6 && i.x + i.w / 2 <= r.x + r.w + 1e-6 && i.z - i.d / 2 >= r.z - 1e-6 && i.z + i.d / 2 <= r.z + r.d + 1e-6, `${i.id} outside ${r.name}`);
  }
});

test('one rack per placed rack, in its hall, none overlapping, free positions to the design', () => {
  const racks = L.items.filter((i) => i.kind === 'rack');
  assert.equal(racks.length, tw.racks.placed);
  for (const h of tw.halls) {
    assert.deepEqual(racks.filter((r) => r.room === h.name).map((r) => r.id).sort(), [...h.racks].sort(), h.name);
    assert.equal(L.free.filter((f) => f.room === h.name).length, h.positions_free ?? 0, h.name);
  }
  for (let a = 0; a < racks.length; a++) for (let b = a + 1; b < racks.length; b++) {
    const p = racks[a]; const q = racks[b];
    if (p.floor !== q.floor) continue;
    const overlap = Math.abs(p.x - q.x) < (p.w + q.w) / 2 - 1e-6 && Math.abs(p.z - q.z) < (p.d + q.d) / 2 - 1e-6;
    assert.ok(!overlap, `${p.id} overlaps ${q.id}`);
  }
  assert.ok(L.items.filter((i) => i.kind === 'crah').length >= 7);
});

test('the handover’s placement points contradict their rooms, and that is measured', () => {
  const pc = placementCheck(rows);
  assert.equal(pc.total, 490);
  assert.ok(pc.wrongFloor / pc.checked > 0.5, JSON.stringify(pc));
  assert.ok(pc.scattered >= 10, JSON.stringify(pc));
  const cov = tw.coverage.find((c) => c.id === 'placements');
  assert.ok(cov && /laid out by room/i.test(cov.detail), 'twin reports the placement gap');
  console.log('placements:', JSON.stringify(pc));
});
