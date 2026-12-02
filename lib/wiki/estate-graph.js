// lib/wiki/estate-graph.js — the market knowledge graph enriched with the EAiQ estate graph.
//
// public/wiki/estate-graph.json (built by scripts/build-estate-graph.mjs from eaiq-kg) holds about 21,000 estate nodes with positions, plus positions for the market
// concepts. This merges the two into one node and link list for DCKnowledgeGraph, with fixed
// positions so the browser never runs a force simulation over 21,000 nodes.
//
// Link tiers: market (concept to concept), bridge (estate type or site to the concept it is
// an instance of), type (one per pair of linked estate types), instance (record to record).

const humanProp = (k) => k.replace(/_/g, ' ');

// KPMG colours, one family per side, so the map reads as a few regions rather than 32 colours:
// data centre cobalt, IT Pacific blue, enterprise purple, shared teal and light blue,
// facilities pink, and the market concepts in pale ice at the centre.
export const LAYER_COLORS = {
  DC1: '#1E49E2', DC2: '#3D6BFF', DC3: '#5E86FF',
  IT1: '#00B8F5', IT2: '#38CCFA',
  EN1: '#7213EA', EN2: '#8B3DF1', EN3: '#A266F5', EN4: '#B98CF8',
  X1: '#00A3A1', X2: '#17BAB7', X3: '#0091DA', X4: '#2AA7E6', X5: '#3FC6C2', X6: '#5FB9EC', X7: '#2E9C9A',
  FM1: '#FD349C', FM2: '#FD5CB0', FM3: '#FE84C3', FM4: '#FEA6D3', FM5: '#FFC2E1',
};
const MARKET_COLORS = ['#ACEAFF', '#C9F1FF', '#9FDCFF', '#BFD3FF', '#D8E6FF', '#B5E6F5', '#CFE8FF', '#A9D6F5', '#E3F6FF', '#C4DDF7', '#9ECDEF'];

export function buildEstateGraph(est, market) {
  const types = est.types;
  const layers = Object.fromEntries(est.layers.map((l) => [l.id, { ...l, color: LAYER_COLORS[l.code] }]));
  const nodes = [];
  for (const n of market.nodes) {
    const p = est.market[n.id];
    nodes.push(p ? { ...n, x: p[0], y: p[1], fx: p[0], fy: p[1], tier: 'concept' } : { ...n, tier: 'concept' });
  }
  const estate = est.nodes.map(([id, label, category, type, x, y, size, hub, props]) => {
    const t = types[type];
    const description = hub
      ? `${t.count.toLocaleString('en-IN')} in the estate. ${t.definition}`
      : [t.label, ...Object.entries(props ?? {}).filter(([k]) => k !== 'source' && k !== 'origin').slice(0, 3).map(([k, v]) => `${humanProp(k)} ${v}`)].join(' · ');
    return { id, label, category, type, x, y, fx: x, fy: y, size, hub: !!hub, count: hub ? t.count : undefined, disc: hub ? t.disc : undefined, kg: true, tier: hub ? 'hub' : 'instance', props: props ?? null, description, layer: layers[category] };
  });
  nodes.push(...estate);

  const edges = market.edges.filter((e) => e.source && e.target).map((e) => ({ ...e, tier: 'market' }));
  for (const [s, t, r] of est.edges) {
    const a = estate[s]; const b = estate[t];
    edges.push({ source: a.id, target: b.id, label: est.rels[r], tier: a.hub || b.hub ? 'type' : 'instance' });
  }
  for (const [s, m, label] of est.bridges) edges.push({ source: estate[s].id, target: m, label, tier: 'bridge' });

  const categories = [
    ...market.categories.map((c, i) => ({ ...c, color: MARKET_COLORS[i % MARKET_COLORS.length], group: 'Market knowledge' })),
    ...est.layers.map((l) => ({ id: l.id, label: l.label, color: LAYER_COLORS[l.code], group: `Estate graph · ${l.side}` })),
  ];

  // Who links to whom, for the detail panel: id -> [{ id, label, out }]
  const adjacency = new Map();
  const add = (a, b, label, out) => { if (!adjacency.has(a)) adjacency.set(a, []); adjacency.get(a).push({ id: b, label, out }); };
  for (const e of edges) { add(e.source, e.target, e.label, true); add(e.target, e.source, e.label, false); }

  return { nodes, edges, categories, adjacency, types, counts: est.counts };
}

/** Links grouped by relationship and direction, largest group first. */
export function relationshipGroups(adjacency, id) {
  const groups = new Map();
  for (const l of adjacency.get(id) ?? []) {
    const k = `${l.out ? '→' : '←'} ${l.label ?? 'related to'}`;
    if (!groups.has(k)) groups.set(k, { key: k, label: l.label ?? 'related to', out: l.out, ids: [] });
    groups.get(k).ids.push(l.id);
  }
  return [...groups.values()].sort((a, b) => b.ids.length - a.ids.length || a.key.localeCompare(b.key));
}

/** Up to `limit` nodes whose label or id contains the query; concepts and type hubs first. */
export function searchNodes(nodes, query, limit = 8) {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const rank = (n) => (n.tier === 'concept' ? 0 : n.tier === 'hub' ? 1 : 2);
  const hits = [];
  for (const n of nodes) {
    const l = String(n.label).toLowerCase();
    if (l.includes(q) || String(n.id).toLowerCase().includes(q)) hits.push([rank(n) * 2 + (l.startsWith(q) ? 0 : 1), n]);
  }
  return hits.sort((a, b) => a[0] - b[0] || String(a[1].label).localeCompare(String(b[1].label))).slice(0, limit).map((h) => h[1]);
}
