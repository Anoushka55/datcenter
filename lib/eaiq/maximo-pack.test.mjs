// The Maximo connector on the demo pack's extract (SYNTHETIC airport).
// Reconciliation is held to eaiq-kg/pack.py, which computes it independently;
// the mapped graph must use only declared types, links and properties, and every
// node and link must record the connector table it came from and when.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv, TABLE_ORDER, reconcile, mapTables, eaiView } from './maximo-pack.js';
import { schemaCheck } from './cobie.js';

const dir = new URL('../../data/eaiq-pack/maximo_extract/', import.meta.url);
const T = Object.fromEntries(TABLE_ORDER.map((t) => [t, parseCsv(readFileSync(new URL(`${t}.csv`, dir), 'utf8'))]));
const spec = JSON.parse(readFileSync(new URL('../../public/eaiq/cobie_spec.json', import.meta.url), 'utf8'));
const py = JSON.parse(readFileSync(new URL('../../public/eaiq/maximo_reconciliation.json', import.meta.url), 'utf8'));

test('the extract reads with its published row counts', () => {
  const want = { ASSET: 3754, LOCATIONS: 175, WORKORDER: 7690, PM: 1594, ITEM: 444, INVENTORY: 924, INVBALANCES: 924, CLASSSTRUCTURE: 100, ASSETMETER: 680, METER: 8 };
  for (const [t, n] of Object.entries(want)) assert.equal(T[t].length, n, t);
});

test('the parser keeps quoted commas inside a field', () => {
  assert.deepEqual(parseCsv('A,B\n"x, y",2\r\n'), [{ A: 'x, y', B: '2' }]);
});

test('reconciliation matches eaiq-kg/pack.py finding for finding', () => {
  const js = reconcile(T);
  assert.deepEqual(js.findings.map((f) => [f.id, f.count, f.sample]), py.findings.map((f) => [f.id, f.count, f.sample]));
  assert.equal(js.join_trap.work_orders, py.join_trap.work_orders);
});

test('the planted problems are found at their planted counts (M10 uses the reorder point, not the README)', () => {
  const f = Object.fromEntries(reconcile(T).findings.map((x) => [x.id, x]));
  for (const id of ['M01', 'M02', 'M03', 'M04', 'M05', 'M06', 'M07', 'M08', 'M09']) assert.equal(f[id].count, f[id].planted, id);
  assert.ok(f.M10.count >= f.M10.planted);
});

const g = mapTables(T, spec, '2026-12-02T10:00:00Z');

test('the mapped graph passes S01-S03 and both provenance rules', () => {
  for (const r of schemaCheck(g.nodes, g.edges, spec)) assert.equal(r.broken.length, 0, `${r.id}: ${r.broken.slice(0, 3).join('; ')}`);
});

test('every ITEM line, consumables included, is an Item and never an Asset', () => {
  const items = [...g.nodes.values()].filter((x) => x.type === 'Item');
  assert.equal(items.length, T.ITEM.length);
  const tissue = g.nodes.get('MXIT-TISSUE-TOILET');
  assert.equal(tissue.type, 'Item'); assert.equal(tissue.props.item_kind, 'consumable');
  assert.ok(![...g.nodes.keys()].some((id) => id.startsWith('MXA-') && /TISSUE|TOWEL|SOAP/.test(g.nodes.get(id).props.name)));
});

test('every asset reads as a declared kind, keyed by site', () => {
  const assets = [...g.nodes.values()].filter((x) => x.type === 'Asset');
  assert.equal(assets.length, 3754);
  for (const a of assets) assert.ok(spec.kinds[a.props.asset_type], a.props.asset_type);
  assert.ok(g.nodes.has('MXA-EIA01-A100921') && g.nodes.get('MXA-EIA01-A100921').props.asset_type === 'escalator');
});

test('locations nest site > terminal > pier > level > room, and storerooms are locations', () => {
  const t = (id) => g.nodes.get(`MXL-EIA01-${id}`).props.location_type;
  assert.deepEqual(['EIA', 'EIA-T1', 'EIA-T1-PA', 'EIA-T1-PA-L00', 'EIA-T1-STR-CLEANING'].map(t), ['site', 'terminal', 'pier', 'level', 'storeroom']);
});

test('the EAI view is in INR and keeps assets and stock apart', () => {
  const v = eaiView(T, spec);
  assert.equal(v.currency, 'INR');
  assert.equal(v.totals.assets, 3754); assert.equal(v.totals.items, 444);
  assert.equal(v.terminals.length, 3);
  assert.equal(v.totals.below_reorder, reconcile(T).findings.find((f) => f.id === 'M10').count);
});
