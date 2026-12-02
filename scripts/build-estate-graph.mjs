// node scripts/build-estate-graph.mjs <wiki_graph.json from eaiq-kg/export_wiki_graph.py>
//
// Lays the EAiQ estate graph (about 21,000 nodes) out around the market
// knowledge graph and writes public/wiki/estate-graph.json for the Knowledge Wiki.
//
//   market concepts   force layout in the centre (positions only; the concepts stay in data/dcKnowledgeGraph.js)
//   type hubs         one per node type or equipment kind, grouped by layer on a ring around the market
//   instances         filled in rings around their type hub, sorted by id so sites and halls stay together
//   bridges           type hub to the market concept it is an instance of (Chiller to Chilled Water Systems)
//
// Positions are computed here so the browser never simulates 21,000 nodes.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { forceSimulation, forceLink, forceManyBody, forceCollide, forceX, forceY, forceCenter } from 'd3-force';
import { NODES as MARKET_NODES, EDGES as MARKET_EDGES } from '../data/dcKnowledgeGraph.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = process.argv[2] ?? join(root, '..', 'eaiq-kg', 'out', 'wiki_graph.json');
const raw = JSON.parse(readFileSync(src, 'utf8'));

// Colours live in lib/wiki/estate-graph.js (KPMG palette), not in the data.

// Type hub -> market concepts it is an instance or part of. Every id is checked below.
const BRIDGES = {
  Site: ['campus-dc', 'hyperscale-dc'], Hall: ['data-hall', 'white-space'], Row: ['hot-cold-aisle'], Rack: ['rack-density'],
  RedundancyGroup: ['power-redundancy', 'n-plus-one'], Reservation: ['leasing-models'], Zone: ['nfpa-75'],
  Server: ['bare-metal', 'ai-gpu-clusters'], NetworkDevice: ['spine-leaf', 'network-arch'], CarrierCircuit: ['dark-fiber', 'ixps'],
  VirtualMachine: ['virtualization'], Cluster: ['kubernetes'], CloudResource: ['hyperscalers', 'multi-cloud'], CloudAccount: ['hybrid-cloud'], CloudRegion: ['hyperscalers'],
  Application: ['hybrid-cloud'], DataStore: ['vector-db'], Tenant: ['anchor-tenant', 'colocation'], Contract: ['msa'], SLA: ['sla'],
  Tariff: ['discom', 'ppa'], CostCentre: ['capex-opex'], Decision: ['colo-to-cloud'], MigrationWave: ['colo-to-cloud'], Standard: ['uptime-institute'],
  Regulation: ['gdpr', 'iso-27001'], Obligation: ['iso-27001'], Control: ['soc2', 'nist-csf'], Evidence: ['soc2'], Vulnerability: ['nist-csf'], Risk: ['iso-22301'],
  Sensor: ['dcim'], Point: ['dcim'], KPIDefinition: ['pue', 'wue'], KPIObservation: ['pue'], Forecast: ['digital-twin-dc'], Incident: ['dcim'], Alert: ['dcim'],
  WorkOrder: ['dcim'], CommissioningTest: ['tier-iii'], Document: ['rag'], Chunk: ['rag', 'vector-db'], AIModel: ['gen-ai', 'inference'],
  Location: ['digital-twin-dc'], IngestFile: ['digital-twin-dc'], Meter: ['smart-metering'], MeterReading: ['smart-metering'],
  'Asset:utility_feed': ['grid-connectivity'], 'Asset:transformer': ['transformer'], 'Asset:switchgear': ['hv-switchgear'], 'Asset:transfer_switch': ['power-redundancy'],
  'Asset:circuit_breaker': ['hv-switchgear'], 'Asset:ups': ['ups-systems'], 'Asset:battery_string': ['ups-systems', 'bess'], 'Asset:generator': ['dg-sets'],
  'Asset:fuel_tank': ['dg-sets'], 'Asset:busway': ['pdu'], 'Asset:pdu': ['pdu'], 'Asset:rack_pdu': ['pdu'], 'Asset:meter': ['smart-metering'],
  'Asset:cooling_tower': ['cooling-tower'], 'Asset:chiller': ['chilled-water'], 'Asset:pump': ['chilled-water'], 'Asset:cooling_loop': ['chilled-water'],
  'Asset:crah': ['crac-units'], 'Asset:crac': ['crac-units'], 'Asset:in_row_cooler': ['in-row-cooling'], 'Asset:cdu': ['liquid-cooling'], 'Asset:rear_door_hx': ['rear-door-hx'],
};
// Instances that are themselves a market place.
const SITE_CITY = { MUM1: 'mumbai', NVM1: 'mumbai', CHN1: 'chennai', HYD1: 'hyderabad', BLR1: 'bangalore', DEL1: 'delhi-ncr' };

const marketIds = new Set(MARKET_NODES.map((n) => n.id));
for (const [k, ids] of [...Object.entries(BRIDGES), ...Object.entries(SITE_CITY).map(([k, v]) => [k, [v]])]) {
  for (const id of ids) if (!marketIds.has(id)) throw new Error(`bridge ${k} -> ${id}: no such market concept`);
}

for (const n of raw.nodes) if (marketIds.has(n[0]) || n[0].startsWith('type:')) throw new Error(`estate id ${n[0]} collides with a market or hub id`);

const human = (s) => s.replace(/^Asset:/, '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, (_, a, b) => `${a} ${b.toLowerCase()}`).replace(/^\w/, (c) => c.toUpperCase());
const relLabel = (r) => r.toLowerCase().replace(/_/g, ' ');
const natural = new Intl.Collator('en', { numeric: true }).compare;
let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296); // same layout every run

// ---- 1. market concepts in the centre ----------------------------------------
// Spread wide enough that the concept labels stay readable next to 21,000 estate dots.
const mNodes = MARKET_NODES.map((n) => ({ id: n.id, r: (n.size ?? 8) * 0.55 + 14 }));
const mSim = forceSimulation(mNodes)
  .force('link', forceLink(MARKET_EDGES.map((e) => ({ ...e }))).id((d) => d.id).distance(90).strength(0.2))
  .force('charge', forceManyBody().strength(-420))
  .force('collide', forceCollide((d) => d.r).iterations(2))
  .force('x', forceX(0).strength(0.05))
  .force('y', forceY(0).strength(0.05))
  .force('center', forceCenter(0, 0))
  .stop();
for (let i = 0; i < 500; i++) mSim.tick();
const marketR = Math.max(...mNodes.map((n) => Math.hypot(n.x, n.y) + n.r));

// ---- 2. clusters (type hubs) on a ring, grouped by layer --------------------
const SP = 7; // spacing between records in a small type
// Large types pack tighter so the discs stay closer in size (a 2,900-record type is about half
// the radius it would be at full spacing). Never below 3.8, so dots do not touch.
const spacing = (n) => Math.max(3.8, SP * Math.min(1, (150 / Math.max(1, n)) ** 0.2));
const members = new Map();
for (const n of raw.nodes) { if (!members.has(n[1])) members.set(n[1], []); members.get(n[1]).push(n); }
const layerOrder = raw.layers.map((l) => l[0]);
const clusters = Object.entries(raw.types).map(([name, t]) => {
  const count = members.get(name)?.length ?? 0;
  return { name, ...t, count, R: spacing(count) * Math.sqrt(count / Math.PI) + SP * 1.6 };
});
const area = (cs) => cs.reduce((s, c) => s + (c.R + 14) ** 2, 0);
const byLayer = new Map(layerOrder.map((l) => [l, clusters.filter((c) => c.layer === l)]));
const total = layerOrder.reduce((s, l) => s + Math.sqrt(area(byLayer.get(l))) + 120, 0);
const ringR = marketR + 260 + Math.sqrt(area(clusters)) * 0.42;
let acc = 0;
const anchor = {};
for (const l of layerOrder) {
  const w = Math.sqrt(area(byLayer.get(l))) + 120;
  const a = ((acc + w / 2) / total) * 2 * Math.PI - Math.PI / 2;
  acc += w;
  anchor[l] = { x: Math.cos(a) * ringR, y: Math.sin(a) * ringR };
}
// Cluster-to-cluster links from the data: two types are near each other when their instances are linked.
const clusterOf = new Map(raw.nodes.map((n) => [n[0], n[1]]));
const pairCount = new Map();
for (const [s, r, d] of raw.edges) {
  const a = clusterOf.get(s); const b = clusterOf.get(d);
  if (a === b) continue;
  const k = `${a}\u0000${r}\u0000${b}`;
  pairCount.set(k, (pairCount.get(k) ?? 0) + 1);
}
const cIndex = new Map(clusters.map((c, i) => [c.name, i]));
const cLinks = [];
const seenPair = new Set();
for (const k of pairCount.keys()) {
  const [a, , b] = k.split('\u0000'); const key = [a, b].sort().join('|');
  if (seenPair.has(key)) continue; seenPair.add(key);
  cLinks.push({ source: cIndex.get(a), target: cIndex.get(b) });
}
for (const c of clusters) { const p = anchor[c.layer]; c.x = p.x + (rand() - 0.5) * 40; c.y = p.y + (rand() - 0.5) * 40; }
const keepOut = (alpha) => {
  for (const c of clusters) {
    const d = Math.hypot(c.x, c.y) || 1; const min = marketR + 120 + c.R;
    if (d < min) { c.x *= min / d; c.y *= min / d; c.vx = 0; c.vy = 0; } // hard: the market disc stays clear
  }
};
const cSim = forceSimulation(clusters)
  .force('x', forceX((c) => anchor[c.layer].x).strength(0.09))
  .force('y', forceY((c) => anchor[c.layer].y).strength(0.09))
  .force('link', forceLink(cLinks).distance((l) => l.source.R + l.target.R + 80).strength(0.015))
  .force('collide', forceCollide((c) => c.R + 16).strength(1).iterations(4))
  .force('keepOut', keepOut)
  .stop();
for (let i = 0; i < 900; i++) cSim.tick();

// ---- 3. instances in rings around their hub ----------------------------------
function ringFill(n) {
  const pts = [];
  const sp = spacing(n);
  for (let k = 1; pts.length < n; k++) {
    const r = SP * 0.9 + sp * (k - 0.4); const slots = Math.max(6, Math.floor((2 * Math.PI * r) / sp));
    const take = Math.min(slots, n - pts.length);
    const off = k * 0.7;
    for (let i = 0; i < take; i++) { const a = off + (i / take) * 2 * Math.PI; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
  }
  return pts;
}
const round = (v) => Math.round(v * 10) / 10;
const outNodes = [];
const idx = new Map();
const hubSize = () => 10; // every type hub the same size
for (const c of clusters) {
  idx.set(`type:${c.name}`, outNodes.length);
  outNodes.push([`type:${c.name}`, human(c.name), `kg-${c.layer}`, c.name, round(c.x), round(c.y), hubSize(), 1]);
  const list = (members.get(c.name) ?? []).slice().sort((a, b) => natural(a[0], b[0]));
  const pts = ringFill(list.length);
  c.disc = pts.length ? round(Math.max(...pts.map(([px, py]) => Math.hypot(px, py)))) : 0;
  list.forEach((n, i) => {
    idx.set(n[0], outNodes.length);
    outNodes.push([n[0], n[2], `kg-${c.layer}`, c.name, round(c.x + pts[i][0]), round(c.y + pts[i][1]), 3, 0, n[3]]);
  });
}

// ---- 4. links ------------------------------------------------------------------
const rels = [];
const relIdx = new Map();
const rel = (r) => { if (!relIdx.has(r)) { relIdx.set(r, rels.length); rels.push(r); } return relIdx.get(r); };
const edges = raw.edges.map(([s, r, d]) => [idx.get(s), idx.get(d), rel(relLabel(r))]);
// Type-level links: one per pair of linked types (from the data), and schema pairs with no data yet.
const typeLinks = new Set();
const typeEdge = (a, r, b) => {
  const ia = idx.get(`type:${a}`); const ib = idx.get(`type:${b}`);
  if (ia == null || ib == null || ia === ib) return;
  const key = [ia, ib].sort((x, y) => x - y).join('|');
  if (typeLinks.has(key)) return; typeLinks.add(key);
  edges.push([ia, ib, rel(relLabel(r))]);
};
for (const k of pairCount.keys()) { const [a, r, b] = k.split('\u0000'); typeEdge(a, r, b); }
for (const [a, r, b] of raw.schema) if (a !== 'Asset' && b !== 'Asset') typeEdge(a, r, b);
const bridges = [];
for (const [k, ids] of Object.entries(BRIDGES)) {
  const i = idx.get(`type:${k}`);
  if (i == null) continue;
  for (const m of ids) bridges.push([i, m, 'instance of']);
}
for (const [site, city] of Object.entries(SITE_CITY)) if (idx.has(site)) bridges.push([idx.get(site), city, 'located in']);

const market = Object.fromEntries(mNodes.map((n) => [n.id, [round(n.x), round(n.y)]]));
const layers = raw.layers.map(([id, side, label]) => ({ id: `kg-${id}`, code: id, side, label }));
const types = Object.fromEntries(clusters.map((c) => [c.name, { label: human(c.name), layer: c.layer, base: c.base, kind: c.kind ?? null, term: c.term ?? null, definition: c.definition, props: c.props, count: c.count, disc: c.disc }]));

const out = {
  counts: { nodes: outNodes.length, instances: raw.nodes.length, types: clusters.length, links: edges.length, bridges: bridges.length },
  layers, types, rels, market,
  // node: [id, label, category, type, x, y, size, isHub, props?]
  nodes: outNodes,
  // link: [source index, target index, relationship index]
  edges,
  // bridge: [estate node index, market concept id, label]
  bridges,
};
const dest = join(root, 'public', 'wiki', 'estate-graph.json');
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, JSON.stringify(out));
console.log(`wrote ${dest}`, out.counts, `market radius ${Math.round(marketR)}, ring ${Math.round(ringR)}`);
