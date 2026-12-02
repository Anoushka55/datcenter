// lib/eaiq/pack-server.js — server-only: reads the demo pack (data/eaiq-pack, SYNTHETIC)
// once per process and keeps the Maximo mapping, reconciliation and EAI view in memory.
// Route handlers only; never imported by a client component.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseCsv, TABLE_ORDER, mapTables, reconcile, eaiView } from './maximo-pack';
import { BINDINGS } from './telemetry';

const ROOT = path.join(process.cwd(), 'data', 'eaiq-pack');
const PUB = path.join(process.cwd(), 'public', 'eaiq');
let cache = null;
let replayCache = null;

export async function loadSpec() {
  return JSON.parse(await readFile(path.join(PUB, 'cobie_spec.json'), 'utf8'));
}

export async function loadReplay() {
  replayCache ??= JSON.parse(await readFile(path.join(ROOT, 'telemetry_replay.json'), 'utf8'));
  return replayCache;
}

/** The whole extract read, mapped and reconciled. `loadedAt` is when this sync ran. */
export async function maximoPack() {
  if (cache) return cache;
  const t0 = Date.now();
  const T = {};
  for (const t of TABLE_ORDER) T[t] = parseCsv(await readFile(path.join(ROOT, 'maximo_extract', `${t}.csv`), 'utf8'));
  const spec = await loadSpec();
  const loadedAt = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const g = mapTables(T, spec, loadedAt);
  const nodeTypes = {}; for (const n of g.nodes.values()) nodeTypes[n.type] = (nodeTypes[n.type] ?? 0) + 1;
  const rels = {}; for (const e of g.edges) rels[e[1]] = (rels[e[1]] ?? 0) + 1;
  // per table: how many nodes and links that table wrote (each carries its table as source_file)
  const byTable = {};
  for (const n of g.nodes.values()) { const t = n.props.source_file.replace('maximo:', ''); (byTable[t] ??= { nodes: 0, edges: 0 }).nodes += 1; }
  for (const e of g.edges) { const t = e[3].source_file.replace('maximo:', ''); (byTable[t] ??= { nodes: 0, edges: 0 }).edges += 1; }
  const boundPresent = Object.values(BINDINGS).filter((b) => b.surface === 'eai').map((b) => `MXA-${b.site}-${b.assetnum}`).filter((id) => g.nodes.has(id));
  cache = {
    synthetic: true, loaded_at: loadedAt, build_ms: Date.now() - t0, mode: 'Read-only. The one permitted write is creating a work order, after explicit confirmation.',
    tables: TABLE_ORDER.map((t) => ({ table: t, ...g.tables[t], ...(byTable[t] ?? { nodes: 0, edges: 0 }) })),
    graph: { nodes: g.nodes.size, edges: g.edges.length, node_types: nodeTypes, relationships: rels, bound_assets: [...new Set(boundPresent)] },
    reconciliation: reconcile(T),
    view: eaiView(T, spec),
  };
  return cache;
}
