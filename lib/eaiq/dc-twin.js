// lib/eaiq/dc-twin.js — the Command Centre's facility twin, built from the DC01 handover
// (COBie_DC01_handover.xlsx, SYNTHETIC) as mapped by lib/eaiq/cobie.js, joined with whatever
// else the graph holds (the CMDB slice, telemetry bindings). Data centre only.
//
// Everything here is computed from the mapped graph and the workbook's own rows:
// halls and their racks, the power chain (transformer to rack PDU) and the cooling chain
// (pump to chiller to CRAH), capacity and cooling headroom from the type ratings, impact
// traversals, and the coverage and freshness indicators the Command Centre shows instead
// of an upload box.

import { placementCheck } from './twin-layout.js';

const str = (v) => (v === null || v === undefined ? '' : String(v));
const POWER_ORDER = ['switchgear', 'transformer', 'lv_switchboard', 'ups', 'pdu', 'busway', 'rack_pdu'];
const POWER_LABEL = { switchgear: 'HV switchgear', transformer: 'Transformers', lv_switchboard: 'LV switchboards', ups: 'UPS', pdu: 'Floor PDUs', busway: 'Busways', rack_pdu: 'Rack PDUs' };
const COOL_ORDER = ['cooling_tower', 'dry_cooler', 'pump', 'chiller', 'crah', 'cdu'];
const COOL_LABEL = { cooling_tower: 'Cooling towers', dry_cooler: 'Dry coolers', pump: 'Chilled water pumps', chiller: 'Chillers', crah: 'CRAHs', cdu: 'CDUs (liquid)' };
export const INLET_LIMIT_C = 27;   // ASHRAE A1 recommended upper inlet temperature; the halls declare thermal envelope A1

/** Merge several { nodes: Map, edges: [] } graphs into one index. */
export function mergeGraphs(...gs) {
  const nodes = new Map(); const edges = [];
  for (const g of gs) if (g) { for (const [k, v] of g.nodes) nodes.set(k, v); edges.push(...g.edges); }
  const out = new Map(); const inn = new Map();
  for (const ed of edges) {
    const [s, , d] = ed;
    if (!out.has(s)) out.set(s, []); out.get(s).push(ed);
    if (!inn.has(d)) inn.set(d, []); inn.get(d).push(ed);
  }
  return { nodes, edges, out, inn };
}

const outs = (G, id, rel) => (G.out.get(id) ?? []).filter((e) => e[1] === rel).map((e) => e[2]);
const ins = (G, id, rel) => (G.inn.get(id) ?? []).filter((e) => e[1] === rel).map((e) => e[0]);

/** Type ratings from the workbook's Attribute sheet: { typeName: { 'Cooling capacity': [120, 'kW'], ... } }. */
function ratings(rows) {
  const r = {};
  for (const a of rows.Attribute) if (a.SheetName === 'Type') (r[a.RowName] ??= {})[str(a.Description)] = [Number(a.Value), str(a.Unit)];
  return r;
}

/** The twin. `res` is ingest() output (with .mapped), `G` the merged graph (DC01 plus anything joined to it). */
export function buildTwin(rows, res, G, { asof = '2026-12-02', boundRacks = [] } = {}) {
  const fac = rows.Facility[0];
  const rate = ratings(rows);
  const typeOf = Object.fromEntries(rows.Component.map((c) => [str(c.Name), str(c.TypeName)]));
  const node = (id) => G.nodes.get(id);
  const assets = [...res.mapped.nodes.values()].filter((x) => x.type === 'Asset');
  const racksAll = [...res.mapped.nodes.values()].filter((x) => x.type === 'Rack');
  const roomOf = (id) => outs(G, id, 'LOCATED_AT')[0];
  const cap = (name, attr) => rate[typeOf[name]]?.[attr]?.[0] ?? 0;

  // floors and spaces as loaded
  const floors = rows.Floor.map((f) => ({ name: str(f.Name), description: str(f.Description), elevation_mm: Number(f.Elevation), spaces: [] }));
  const floorBy = Object.fromEntries(floors.map((f) => [f.name, f]));
  const hallsByRoom = {};
  for (const [id, n] of res.mapped.nodes) if (n.type === 'Hall') hallsByRoom[outs(G, id, 'HALL_IN')[0]] = id;
  for (const s of rows.Space) {
    const id = `LOC-${str(s.Name).replace(/[^A-Za-z0-9]+/g, '-')}`;
    const placed = res.mapped.nodes.has(id);
    const f = floorBy[str(s.FloorName)];
    const entry = { id, name: str(s.Name), category: str(s.Category), area_m2: Number(s.NetArea), placed, hall: hallsByRoom[id] ?? null };
    if (f) f.spaces.push(entry);
  }

  // halls: racks, cooling and capacity from the type ratings
  const hallAttr = (space, what) => {
    const a = rows.Attribute.find((x) => x.SheetName === 'Space' && x.RowName === space && str(x.Description).toLowerCase() === what);
    return a ? Number(a.Value) : null;
  };
  const halls = Object.entries(hallsByRoom).map(([room, hid]) => {
    const h = node(hid).props; const space = h.name;
    const inRoom = (pred) => assets.filter((a) => roomOf(a.props.id) === room && pred(a.props));
    const racks = racksAll.filter((r) => roomOf(r.props.id) === room).map((r) => r.props.name).sort();
    const crah = inRoom((p) => p.asset_type === 'crah').map((a) => a.props.name).sort();
    const cdu = inRoom((p) => p.asset_type === 'cdu').map((a) => a.props.name).sort();
    const airKw = crah.reduce((s, c) => s + cap(c, 'Cooling capacity'), 0);
    const liquidKw = cdu.reduce((s, c) => s + cap(c, 'Cooling capacity'), 0);
    const units = [...crah, ...cdu].map((c) => cap(c, 'Cooling capacity'));
    const designKw = h.design_kw ?? hallAttr(space, 'design it load');
    const designRacks = hallAttr(space, 'design rack count');
    return { id: hid, room, name: space, label: `Hall ${space.slice(0, 3)}-${space.slice(-2)}`, design_kw: designKw, design_racks: designRacks,
      racks, crah, cdu, air_kw: airKw, liquid_kw: liquidKw, cooling_kw: airKw + liquidKw,
      cooling_n1_kw: airKw + liquidKw - (units.length ? Math.max(...units) : 0),
      positions_free: designRacks === null ? null : designRacks - racks.length,
      supply_air_c: hallAttr(space, 'supply air temperature'), sensed_racks: racks.filter((r) => boundRacks.includes(r)) };
  }).sort((a, b) => a.name.localeCompare(b.name));

  // the chains, level by level, with what reaches the racks
  const kindCount = (k) => assets.filter((a) => a.props.asset_type === k).length;
  const feeds = res.mapped.edges.filter((e) => e[1] === 'FEEDS');
  const power = POWER_ORDER.map((k) => ({ kind: k, label: POWER_LABEL[k], count: kindCount(k),
    fed: assets.filter((a) => a.props.asset_type === k && feeds.some((e) => e[2] === a.props.id && e[3].medium === 'power')).length }));
  const cooling = COOL_ORDER.map((k) => ({ kind: k, label: COOL_LABEL[k], count: kindCount(k),
    fed: assets.filter((a) => a.props.asset_type === k && feeds.some((e) => e[2] === a.props.id && e[3].medium === 'cooling')).length }));
  const powered = res.mapped.edges.filter((e) => e[1] === 'POWERS_RACK');
  const racksWithFedSide = (side) => new Set(powered.filter((e) => e[3].side === side && feeds.some((f) => f[2] === e[0])).map((e) => e[2])).size;

  // coverage and freshness: what the handover did not give the Command Centre
  const cov = [];
  const unplaced = res.sheets.Space.skipped;
  for (const s of unplaced) {
    const lost = res.sheets.Component.skipped.filter((c) => c.reason.includes(`'${s.row}'`));
    const racksLost = lost.filter((c) => /RK-\d+$/.test(c.row)).length; const crahLost = lost.filter((c) => /CRAH/.test(c.row)).length;
    cov.push({ id: 'unplaced-space', tone: 'gap', title: `${s.row} is not in the twin`,
      detail: `${s.reason}. ${racksLost} racks, ${crahLost} CRAHs and ${lost.length - racksLost - crahLost} other components in it cannot be placed.` });
  }
  const ghost = res.problems.filter((p) => p.check === 'C02');
  if (ghost.length) {
    const spaces = [...new Set(ghost.map((p) => p.problem.match(/'([^']+)'/)[1]))];
    cov.push({ id: 'ghost-space', tone: 'gap', title: `${ghost.length} components sit in a space the handover never issued`, detail: `${ghost.map((p) => p.row).join(', ')} reference ${spaces.join(', ')}.` });
  }
  const unsensed = halls.filter((h) => !h.sensed_racks.length).map((h) => h.label);
  if (unsensed.length) cov.push({ id: 'no-rack-sensing', tone: 'gap', title: `No rack-level thermal sensing in ${unsensed.join(', ')}`, detail: 'No inlet temperature point is bound to a rack in these halls, so cooling performance there cannot be computed.' });
  const meters = res.problems.filter((p) => p.check === 'C14' && /-PM-/.test(p.row));
  if (meters.length) cov.push({ id: 'meter-serials', tone: 'gap', title: `${meters.length} branch circuit meters have no serial number`, detail: 'Per-rack energy attribution depends on this metering and cannot be verified until they are recorded.' });
  const bFed = racksWithFedSide('B'); const aFed = racksWithFedSide('A');
  if (aFed && !bFed) cov.push({ id: 'b-side', tone: 'gap', title: 'B-side supply to rack PDUs is not in the handover', detail: `${aFed} racks have an A-side feed path; none has a B-side path recorded, so 2N cannot be confirmed from the model.` });
  const conDates = rows.Connection.map((c) => str(c.CreatedOn).slice(0, 10)).filter(Boolean).sort();
  const confirmed = conDates[conDates.length - 1];
  if (confirmed) {
    const days = Math.round((new Date(asof) - new Date(confirmed)) / 86400000);
    cov.push({ id: 'chain-age', tone: days > 30 ? 'stale' : 'fresh', title: `Power and cooling chain last confirmed ${days} days ago`, detail: `From the handover dated ${confirmed}. No live connection to the EPMS or BMS confirms it since.` });
  }
  const pc = placementCheck(rows);
  if (pc.total && (pc.wrongFloor || pc.scattered)) cov.push({ id: 'placements', tone: 'gap', title: `${pc.wrongFloor} of ${pc.checked} placement points contradict their own rooms`, detail: `They carry another floor's elevation, and ${pc.scattered} of ${pc.rooms} rooms have equipment spread across the whole building. The 3D twin is laid out by room, not by these points.` });
  const missingType = res.problems.filter((p) => p.check === 'C01');
  if (missingType.length) cov.push({ id: 'no-type', tone: 'gap', title: `${missingType.length} installed units have no type record`, detail: `${missingType.map((p) => p.row).join(', ')}: ${missingType[0].problem}. They are not in the twin.` });

  return {
    facility: { name: str(fac.Name), site: str(fac.SiteName), project: str(fac.ProjectName), currency: str(fac.CurrencyUnit), description: str(fac.Description), category: str(fac.Category) },
    floors, halls, power, cooling,
    racks: { placed: racksAll.length, with_a_path: aFed, with_b_path: bFed },
    halls_unplaced: rows.Space.filter((s) => str(s.Category).toLowerCase() === 'data hall' && !res.mapped.nodes.has(`LOC-${str(s.Name).replace(/[^A-Za-z0-9]+/g, '-')}`)).map((s) => ({ name: str(s.Name), floor: str(s.FloorName) })),
    coverage: cov,
  };
}

/** Everything downstream of an asset: assets fed, racks powered or cooled, then servers, applications, services. */
export function impactOf(G, assetId) {
  const seen = new Set([assetId]); const q = [assetId];
  while (q.length) { const x = q.shift(); for (const y of outs(G, x, 'FEEDS')) if (!seen.has(y)) { seen.add(y); q.push(y); } }
  const racks = new Set();
  for (const a of seen) { for (const r of outs(G, a, 'POWERS_RACK')) racks.add(r); for (const r of outs(G, a, 'COOLS_RACK')) racks.add(r); }
  const servers = new Set(); for (const r of racks) for (const s of ins(G, r, 'INSTALLED_IN')) servers.add(s);
  const comps = new Set(); for (const s of servers) for (const c of ins(G, s, 'RUNS_ON')) comps.add(c);
  const apps = new Set(); for (const c of comps) for (const a of outs(G, c, 'PART_OF')) apps.add(a);
  const services = new Set(); for (const a of apps) for (const b of outs(G, a, 'DELIVERS')) services.add(b);
  const name = (id) => G.nodes.get(id)?.props.name ?? id;
  return { asset: name(assetId), downstream: [...seen].filter((x) => x !== assetId).map(name), racks: [...racks].map(name).sort(),
    servers: [...servers].map(name).sort(), applications: [...apps].map(name), services: [...services].map((id) => ({ id, name: name(id), criticality: G.nodes.get(id)?.props.criticality })) };
}
