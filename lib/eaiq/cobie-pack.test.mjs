// The demo pack's two handover workbooks through the browser's COBie ingestion
// must agree with eaiq-kg/cobie.py (public/eaiq/cobie_reports.json, written by
// eaiq-kg/pack.py): same problems, same per-sheet outcome, same graph.
// DC01 builds the Command Centre twin; T2 Pier B is an EAI document source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { rowsFromWorkbook, ingest } from './cobie.js';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx');
const root = new URL('../../public/eaiq/', import.meta.url);
const spec = JSON.parse(readFileSync(new URL('cobie_spec.json', root), 'utf8'));
const py = JSON.parse(readFileSync(new URL('cobie_reports.json', root), 'utf8'));

for (const [file, ref] of Object.entries(py)) {
  const rows = rowsFromWorkbook(XLSX, XLSX.read(readFileSync(new URL(`pack/${file}`, root)), { type: 'buffer' }), spec);
  const js = ingest(rows, spec, file, ref.loaded_at, ref.siteid);

  test(`${file}: the same cross-reference and completeness problems as cobie.py`, () => {
    assert.deepEqual(js.problems, ref.problems);
  });

  test(`${file}: the same per-sheet outcome`, () => {
    for (const [s, v] of Object.entries(ref.sheets)) {
      assert.equal(js.sheets[s].mapped, v.mapped, s);
      assert.deepEqual(js.sheets[s].skipped, v.skipped, s);
      assert.deepEqual(js.sheets[s].warnings, v.warnings, s);
    }
  });

  test(`${file}: the same graph, every link declared and carrying its file and load time`, () => {
    assert.deepEqual(js.graph.node_types, ref.graph.node_types);
    assert.deepEqual(js.graph.relationships, ref.graph.relationships);
    for (const r of js.rules) assert.equal(r.broken.length, 0, `${r.id}: ${r.broken.slice(0, 3).join(', ')}`);
  });

  test(`${file}: currency is INR`, () => {
    assert.equal(rows.Facility[0].CurrencyUnit, 'INR');
  });
}

test('DC01: data halls become Halls and racks become Racks, powered and cooled', () => {
  const ref = py['COBie_DC01_handover.xlsx'];
  assert.equal(ref.graph.node_types.Hall, 4);          // hall 3 sits on a floor that was never issued
  assert.ok(ref.graph.relationships.POWERS_RACK > 0 && ref.graph.relationships.COOLS_RACK > 0);
});
