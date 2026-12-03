// Each surface's scoreboard counts only its own sources, never goes down as its steps land,
// and an empty graph answers nothing (not even the questions that read only platform answers).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { rowsFromWorkbook, ingest } from './cobie.js';
import { parseCsv, TABLE_ORDER, mapTables } from './maximo-pack.js';
import { cmdbGraph } from './cmdb-slice.js';
import { telemetryGraph } from './telemetry.js';
import { presentIn, score } from './scoreboard.js';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx');
const pub = new URL('../../public/eaiq/', import.meta.url);
const data = new URL('../../data/eaiq-pack/', import.meta.url);
const spec = JSON.parse(readFileSync(new URL('cobie_spec.json', pub), 'utf8'));
const Q = JSON.parse(readFileSync(new URL('question_inputs.json', pub), 'utf8'));
const replay = JSON.parse(readFileSync(new URL('telemetry_replay.json', data), 'utf8'));
const T = Object.fromEntries(TABLE_ORDER.map((t) => [t, parseCsv(readFileSync(new URL(`maximo_extract/${t}.csv`, data), 'utf8'))]));
const at = '2026-12-02T10:00:00Z';
const wb = (f) => rowsFromWorkbook(XLSX, XLSX.read(readFileSync(new URL(`pack/${f}`, pub)), { type: 'buffer' }), spec);
const dc = ingest(wb('COBie_DC01_handover.xlsx'), spec, 'a', at, 'DC01').mapped;
const pb = ingest(wb('COBie_T2_PierB_handover.xlsx'), spec, 'b', at, 'EIA01').mapped;
const mx = mapTables(T, spec, at);
const ids = (g) => new Set(g.nodes.keys());
const s = (...g) => score(Q, presentIn(...g));

test('an empty graph answers nothing', () => {
  const r = s();
  assert.equal(r.answerable, 0);
  assert.equal(r.inputs_pct, 0);
});

test('Command Centre: never goes down across its steps', () => {
  const steps = [s(cmdbGraph(new Set(), at)), s(cmdbGraph(ids(dc), at), dc), s(cmdbGraph(ids(dc), at), dc, telemetryGraph(replay, 239, ids(dc), at))];
  for (let i = 1; i < steps.length; i++) {
    assert.ok(steps[i].answerable >= steps[i - 1].answerable && steps[i].inputs_pct >= steps[i - 1].inputs_pct);
  }
  assert.ok(steps[1].inputs_pct > steps[0].inputs_pct, 'the handover adds inputs');
});

test('EAI: never goes down across its steps, and starts at zero', () => {
  const steps = [s(), s(mx), s(mx, pb), s(mx, pb, telemetryGraph(replay, 239, ids(mx), at))];
  assert.equal(steps[0].answerable, 0);
  for (let i = 1; i < steps.length; i++) {
    assert.ok(steps[i].answerable >= steps[i - 1].answerable && steps[i].inputs_pct >= steps[i - 1].inputs_pct, `step ${i + 1}`);
  }
  assert.ok(steps[2].inputs_pct > steps[1].inputs_pct, 'Pier B adds inputs');
});
