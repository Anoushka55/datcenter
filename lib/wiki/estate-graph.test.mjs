// The enriched knowledge graph: public/wiki/estate-graph.json (built by
// scripts/build-estate-graph.mjs from eaiq-kg) merged with the market graph.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildEstateGraph, relationshipGroups, searchNodes } from './estate-graph.js';
import { NODES, EDGES, CATEGORIES } from '../../data/dcKnowledgeGraph.js';

const est = JSON.parse(readFileSync(new URL('../../public/wiki/estate-graph.json', import.meta.url), 'utf8'));
const g = buildEstateGraph(est, { nodes: NODES, edges: EDGES, categories: CATEGORIES });

test('the counts hold and no label reads as placeholder data', () => {
  const placeholder = /(sample|synthetic|dummy|example|illustrative)/i;
  for (const n of est.nodes) {
    assert.ok(!placeholder.test(n[1]), `label ${n[1]}`);
    for (const v of Object.values(n[8] ?? {})) assert.ok(!placeholder.test(v), `${n[0]}: ${v}`);
  }
  assert.ok(!/synthetic/i.test(JSON.stringify(est)));
  assert.equal(est.nodes.length, est.counts.nodes);
  assert.equal(est.edges.length, est.counts.links);
  assert.ok(est.counts.instances > 20000, `only ${est.counts.instances} estate records`);
});

test('every node has a unique id, a position and a known category', () => {
  const ids = new Set();
  const cats = new Set(g.categories.map((c) => c.id));
  for (const n of g.nodes) {
    assert.ok(!ids.has(n.id), `duplicate ${n.id}`); ids.add(n.id);
    assert.ok(Number.isFinite(n.fx) && Number.isFinite(n.fy), `${n.id} has no position`);
    assert.ok(cats.has(n.category), `${n.id}: unknown category ${n.category}`);
  }
  assert.equal(g.nodes.length, NODES.length + est.nodes.length);
});

test('every link joins two nodes that exist', () => {
  const ids = new Set(g.nodes.map((n) => n.id));
  for (const e of g.edges) assert.ok(ids.has(e.source) && ids.has(e.target), `${e.source} -> ${e.target}`);
  const tiers = new Set(g.edges.map((e) => e.tier));
  assert.deepEqual([...tiers].sort(), ['bridge', 'instance', 'market', 'type']);
});

test('estate types bridge to the market concepts they are instances of', () => {
  const chiller = relationshipGroups(g.adjacency, 'type:Asset:chiller').find((x) => x.label === 'instance of');
  assert.deepEqual(chiller.ids, ['chilled-water']);
  const seen = (g.adjacency.get('chilled-water') ?? []).filter((l) => l.label === 'instance of').map((l) => l.id).sort();
  assert.deepEqual(seen, ['type:Asset:chiller', 'type:Asset:cooling_loop', 'type:Asset:pump']);
  assert.ok((g.adjacency.get('mumbai') ?? []).some((l) => l.id === 'MUM1' && l.label === 'located in'));
});

test('a type hub reports how many records it holds and has a definition', () => {
  const hubs = g.nodes.filter((n) => n.hub);
  assert.equal(hubs.length, est.counts.types);
  const racks = g.nodes.filter((n) => n.type === 'Rack' && !n.hub).length;
  assert.equal(g.types.Rack.count, racks);
  const undefinedTypes = hubs.filter((h) => !g.types[h.type].definition).map((h) => h.type);
  assert.deepEqual(undefinedTypes, []);
});

test('the layout keeps the estate outside the market and records apart', () => {
  const r = Math.max(...NODES.map((n) => Math.hypot(...est.market[n.id])));
  const estate = g.nodes.filter((n) => n.kg);
  assert.ok(estate.every((n) => Math.hypot(n.fx, n.fy) > r + 40), 'an estate node sits inside the market');
  // No two records closer than 3.5 units (spacing is 3.8 to 7), checked on a grid.
  const cell = new Map();
  let close = 0;
  for (const n of estate) {
    const kx = Math.floor(n.fx / 3.5); const ky = Math.floor(n.fy / 3.5);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const m of cell.get(`${kx + dx},${ky + dy}`) ?? []) if (Math.hypot(m.fx - n.fx, m.fy - n.fy) < 3.5) close++;
    }
    const k = `${kx},${ky}`; if (!cell.has(k)) cell.set(k, []); cell.get(k).push(n);
  }
  assert.equal(close, 0);
});

test('search puts concepts and types before records', () => {
  const hits = searchNodes(g.nodes, 'cooling tower');
  assert.ok(hits.length > 2);
  assert.equal(hits[0].tier, 'concept');
  assert.ok(hits.findIndex((h) => h.tier === 'instance') > hits.findIndex((h) => h.tier === 'hub'));
  assert.deepEqual(searchNodes(g.nodes, 'c'), []);
});
