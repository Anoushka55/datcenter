// The browser's COBie ingestion must agree with eaiq-kg/cobie.py on the same
// (synthetic) workbook: same problems, same per-sheet outcome, same graph.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { rowsFromWorkbook, ingest } from './cobie.js';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx');
const root = new URL('../../public/eaiq/', import.meta.url);
const spec = JSON.parse(readFileSync(new URL('cobie_spec.json', root), 'utf8'));
const py = JSON.parse(readFileSync(new URL('cobie_report.json', root), 'utf8'));
const wb = XLSX.read(readFileSync(new URL('COBie_Northbay_T2.xlsx', root)), { type: 'buffer' });
const rows = rowsFromWorkbook(XLSX, wb, spec);
const js = ingest(rows, spec, py.file, py.loaded_at);

test('all 18 worksheets are read', () => {
  assert.equal(Object.keys(rows).length, 18);
  for (const [s, v] of Object.entries(py.sheets)) assert.equal(rows[s].length, v.rows, s);
});

test('the same cross-reference problems as the Python checker, in the same order', () => {
  assert.deepEqual(js.problems, py.problems);
});

test('the same per-sheet outcome: mapped, skipped and warnings with their reasons', () => {
  for (const [s, v] of Object.entries(py.sheets)) {
    assert.equal(js.sheets[s].mapped, v.mapped, s);
    assert.deepEqual(js.sheets[s].skipped, v.skipped, s);
    assert.deepEqual(js.sheets[s].warnings, v.warnings, s);
    assert.equal(js.sheets[s].target, v.target, s);
  }
});

test('the same graph: node and link counts by type', () => {
  assert.equal(js.graph.nodes, py.graph.nodes);
  assert.equal(js.graph.edges, py.graph.edges);
  assert.deepEqual(js.graph.node_types, py.graph.node_types);
  assert.deepEqual(js.graph.relationships, py.graph.relationships);
  assert.deepEqual(js.chain, py.chain);
});

test('the mapped graph uses declared types and links, and every link carries its file and load time', () => {
  for (const r of js.rules) assert.equal(r.broken.length, 0, `${r.id}: ${r.broken.slice(0, 3).join(', ')}`);
});
