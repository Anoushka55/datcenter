// The six demo beats, end to end on the pack (SYNTHETIC): what the graph holds at each
// beat, how many acceptance questions it can answer, and what the Command Centre twin
// and impact traversal return. Holds the claims the demo makes on screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { rowsFromWorkbook, ingest } from './cobie.js';
import { parseCsv, TABLE_ORDER, mapTables } from './maximo-pack.js';
import { cmdbGraph } from './cmdb-slice.js';
import { telemetryGraph, BINDINGS, routeEvent } from './telemetry.js';
import { buildTwin, mergeGraphs, impactOf } from './dc-twin.js';
import { presentIn, score } from './scoreboard.js';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx');
const pub = new URL('../../public/eaiq/', import.meta.url);
const data = new URL('../../data/eaiq-pack/', import.meta.url);
const spec = JSON.parse(readFileSync(new URL('cobie_spec.json', pub), 'utf8'));
const questions = JSON.parse(readFileSync(new URL('question_inputs.json', pub), 'utf8'));
const replay = JSON.parse(readFileSync(new URL('telemetry_replay.json', data), 'utf8'));
const T = Object.fromEntries(TABLE_ORDER.map((t) => [t, parseCsv(readFileSync(new URL(`maximo_extract/${t}.csv`, data), 'utf8'))]));
const rows = rowsFromWorkbook(XLSX, XLSX.read(readFileSync(new URL('pack/COBie_DC01_handover.xlsx', pub)), { type: 'buffer' }), spec);
const at = '2026-12-02T10:00:00Z';

const maximo = mapTables(T, spec, at);
const dc01 = ingest(rows, spec, 'COBie_DC01_handover.xlsx', at, 'DC01');
const ids = (...gs) => new Set(gs.flatMap((g) => [...g.nodes.keys()]));
const cold = cmdbGraph(new Set(), at);
const withDc = cmdbGraph(ids(dc01.mapped), at);
const live = telemetryGraph(replay, 239, ids(maximo, dc01.mapped), at);

const beats = {
  1: [cold],
  2: [cold, maximo],
  4: [withDc, maximo, dc01.mapped],
  6: [withDc, maximo, dc01.mapped, live],
};
const scores = Object.fromEntries(Object.entries(beats).map(([b, gs]) => [b, score(questions, presentIn(...gs))]));

test('the scoreboard never goes down as beats land, and says what it is', () => {
  const seq = [1, 2, 4, 6].map((b) => scores[b]);
  for (let i = 1; i < seq.length; i++) {
    assert.ok(seq[i].answerable >= seq[i - 1].answerable);
    assert.ok(seq[i].inputs_pct >= seq[i - 1].inputs_pct);
  }
  assert.equal(seq[0].total, 36);
  console.log('scoreboard', JSON.stringify([1, 2, 4, 6].map((b) => [b, scores[b].answerable, `${scores[b].inputs_pct}%`])));
  console.log('answerable at beat 6:', scores[6].questions.filter((q) => q.answerable).map((q) => q.id).join(' '));
  console.log('top blockers at beat 6:', scores[6].blockers.slice(0, 12).map((b) => `${b.input}(${b.questions})`).join(' '));
});

test('before the handover, CMDB server placements are pending and impact reaches nothing', () => {
  assert.equal(cold.pending.length, 6);
  const G = mergeGraphs(cold, maximo);
  assert.equal(G.nodes.has('AST-DC01-CRAH-001'), false);
});

test('after the handover, a CRAH failure in hall 1 traverses to the baggage reconciliation service', () => {
  assert.equal(withDc.pending.length, 0);
  const G = mergeGraphs(dc01.mapped, withDc);
  const hit = impactOf(G, 'AST-DC01-CRAH-001');
  assert.ok(hit.racks.includes('DC01-RK-001') && hit.racks.length >= 6);
  assert.deepEqual(hit.services.map((s) => s.name), ['Baggage reconciliation']);
});

test('the twin: four halls placed, hall 3 reported missing, capacity from the type ratings', () => {
  const G = mergeGraphs(dc01.mapped, withDc);
  const tw = buildTwin(rows, dc01, G, { boundRacks: Object.values(BINDINGS).map((b) => b.rack).filter(Boolean) });
  assert.equal(tw.halls.length, 4); assert.equal(tw.facility.currency, 'INR');
  const h1 = tw.halls.find((h) => h.name === 'L01-Data-hall-01');
  assert.equal(h1.design_kw, 1100); assert.equal(h1.racks.length, 20); assert.equal(h1.positions_free, 4);
  assert.ok(h1.cooling_n1_kw >= h1.design_kw, 'hall 1 holds its design load with its largest cooling unit out');
  const covIds = tw.coverage.map((c) => c.id);
  for (const id of ['unplaced-space', 'ghost-space', 'no-rack-sensing', 'meter-serials', 'chain-age', 'no-type']) assert.ok(covIds.includes(id), id);
  console.log('coverage:', tw.coverage.map((c) => c.title).join(' | '));
  console.log('halls:', tw.halls.map((h) => `${h.name} ${h.racks.length} racks ${h.cooling_kw}kW n+1 ${h.cooling_n1_kw}`).join('; '));
});

test('live events land on the right surface: escalator on EAI, CRAH and racks in the Command Centre', () => {
  const ev = replay.frames.flatMap((f) => f.events ?? []).map((e) => routeEvent(e, replay.points));
  assert.ok(ev.filter((e) => /A100921|Vibration|Bearing/.test(e.message + e.assets)).every((e) => e.surface === 'eai'));
  const crah = ev.find((e) => e.assets.includes('A100397'));
  assert.equal(crah.surface, 'cc'); assert.match(crah.message, /DC01-CRAH-001/);
});

test('every telemetry node and link is declared and carries its source', async () => {
  const { schemaCheck } = await import('./cobie.js');
  const G = mergeGraphs(maximo, dc01.mapped, withDc, live);
  for (const r of schemaCheck(live.nodes, live.edges, { ...spec, node_types: spec.node_types }).filter((r) => r.id !== 'S03')) assert.equal(r.broken.length, 0, r.id);
  const bad = live.edges.filter(([s, r, d]) => !G.nodes.has(d) || !spec.relationships.some(([a, n, b]) => n === r && a === G.nodes.get(s).type && b === G.nodes.get(d).type));
  assert.equal(bad.length, 0, bad.slice(0, 3).join(' '));
});
