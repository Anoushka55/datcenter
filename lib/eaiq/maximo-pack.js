// lib/eaiq/maximo-pack.js — the IBM Maximo connector on the demo pack's extract.
//
// SYNTHETIC data: a three-terminal airport (data/eaiq-pack/maximo_extract, real
// Maximo table and column names). Read-only. Three jobs, all plain data in and out:
//   mapTables   Maximo rows -> graph nodes and links of the declared model, every
//               node and link carrying its connector table and arrival time
//   reconcile   the data quality findings (the app's test holds these to
//               eaiq-kg/pack.py, which computes them independently)
//   eaiView     what Enterprise Asset Intelligence shows: portfolio, lifecycle,
//               classification, inventory. Assets and stocked items kept apart.
//
// Every join includes SITEID: ASSETNUM and LOCATION are unique only within a site.

export const TABLE_ORDER = ['LOCATIONS', 'CLASSSTRUCTURE', 'FAILURECODE', 'ASSET', 'ASSETANCESTOR', 'ASSETSPEC', 'METER', 'ASSETMETER',
  'JOBPLAN', 'JOBTASK', 'PM', 'WORKORDER', 'LABTRANS', 'ITEM', 'INVENTORY', 'INVBALANCES', 'MATUSETRANS'];
export const ASOF = '2026-12-02';
export const SITE_NAMES = { EIA01: 'International Airport', EIA02: 'EIA02 (second site)' };

/** RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF. Returns row objects keyed by the header. */
export function parseCsv(text) {
  const rows = []; let row = []; let f = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(f); f = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = [];
    } else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

const k = (site, id) => `${site}|${id}`;
const day = (v) => (v ? String(v).slice(0, 10) : '');
const num = (v) => (v === '' || v === undefined || v === null ? null : Number(v));
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== null && v !== undefined && !Number.isNaN(v)));

/** How deep a LOCATIONS code sits: EIA site, EIA-T1 terminal, EIA-T1-PA pier, EIA-T1-PA-L00 level, then rooms. */
export function locationType(l) {
  if (l.TYPE === 'STOREROOM') return 'storeroom';
  const depth = l.LOCATION.split('-').length;
  if (depth === 1) return 'site';
  if (depth === 2) return 'terminal';
  if (depth === 3) return 'pier';
  if (depth === 4) return 'level';
  return (l.DESCRIPTION.split(',')[0] || 'room').toLowerCase();
}

/** Index the tables once: keys always include SITEID. */
export function indexTables(T) {
  const loc = new Map(T.LOCATIONS.map((l) => [k(l.SITEID, l.LOCATION), l]));
  const asset = new Map(T.ASSET.map((a) => [k(a.SITEID, a.ASSETNUM), a]));
  const cls = new Map(T.CLASSSTRUCTURE.map((c) => [c.CLASSSTRUCTUREID, c]));
  const leafOf = (id) => cls.get(id)?.CLASSIFICATIONID;
  const sitesOf = new Map();
  for (const a of T.ASSET) { if (!sitesOf.has(a.ASSETNUM)) sitesOf.set(a.ASSETNUM, new Set()); sitesOf.get(a.ASSETNUM).add(a.SITEID); }
  const bal = new Map(T.INVBALANCES.map((b) => [`${b.SITEID}|${b.LOCATION}|${b.ITEMNUM}`, b]));
  return { loc, asset, cls, leafOf, sitesOf, bal };
}

// ================================================================ reconciliation
/** The findings a Maximo team recognises. M01-M10 are the pack's planted problems; M11 follows from M09. */
export function reconcile(T, asof = ASOF) {
  const ix = indexTables(T);
  const serials = new Map();
  for (const a of T.ASSET) if (a.SERIALNUM) serials.set(a.SERIALNUM, (serials.get(a.SERIALNUM) ?? 0) + 1);
  const below = T.INVENTORY.filter((i) => Number(ix.bal.get(`${i.SITEID}|${i.LOCATION}|${i.ITEMNUM}`).CURBAL) < Number(i.REORDERPOINT));
  const A = T.ASSET;
  const f = [
    ['M01', 'Assets with no location', A.filter((a) => !a.LOCATION).map((a) => a.ASSETNUM), 180,
      'An asset nobody can walk to. It cannot be inspected, and its failures cannot be placed on a floor.'],
    ['M02', 'Assets in a decommissioned location', A.filter((a) => a.LOCATION && ix.loc.get(k(a.SITEID, a.LOCATION))?.STATUS === 'DECOMMISSIONED').map((a) => a.ASSETNUM), 26,
      'Either the asset moved and nobody updated it, or the location was closed with equipment still in it.'],
    ['M03', 'Assets sharing one default serial number', A.filter((a) => a.SERIALNUM && serials.get(a.SERIALNUM) > 1).map((a) => a.ASSETNUM), 14,
      'A placeholder serial typed in at receipt. Warranty claims and recalls cannot tell these units apart.'],
    ['M04', 'Assets with no classification', A.filter((a) => !a.CLASSSTRUCTUREID).map((a) => a.ASSETNUM), 95,
      'No class means no job plan by class, no spares by class, and no roll-up by equipment type.'],
    ['M05', 'Assets naming a parent that does not exist', A.filter((a) => a.PARENT && !ix.asset.has(k(a.SITEID, a.PARENT))).map((a) => a.ASSETNUM), 31,
      'Broken hierarchy: cost and failures under these assets do not roll up to anything.'],
    ['M06', 'Assets with an install date in the future', A.filter((a) => a.INSTALLDATE && day(a.INSTALLDATE) > asof).map((a) => a.ASSETNUM), 12,
      'Lifecycle and replacement dates computed from these are wrong before they start.'],
    ['M07', 'Assets with no serial number', A.filter((a) => !a.SERIALNUM).map((a) => a.ASSETNUM), 58,
      'Cannot be matched to a handover record, a vendor database or a warranty.'],
    ['M08', 'Work orders against an asset that does not exist', T.WORKORDER.filter((w) => w.ASSETNUM && !ix.asset.has(k(w.SITEID, w.ASSETNUM))).map((w) => w.WONUM), 120,
      'Labour and material booked to nothing: cost that never reaches an asset history.'],
    ['M09', 'Asset numbers reused across two sites', [...ix.sitesOf].filter(([, s]) => s.size > 1).map(([n]) => n).sort(), 40,
      'Any join that leaves out SITEID attaches history to the wrong asset.'],
    ['M10', 'Stock lines below reorder point', below.map((i) => `${i.SITEID}/${i.LOCATION}/${i.ITEMNUM}`), 69,
      'Spares and consumables that should already be on order.'],
    ['M11', 'Assets whose location does not exist at their site', A.filter((a) => a.LOCATION && !ix.loc.has(k(a.SITEID, a.LOCATION))).map((a) => a.ASSETNUM), null,
      'The second site’s assets point at locations that exist only at the first: the same reuse, seen from the location side.'],
  ];
  const trap = T.WORKORDER.filter((w) => w.ASSETNUM && [...(ix.sitesOf.get(w.ASSETNUM) ?? [])].filter((s) => ix.asset.has(k(s, w.ASSETNUM))).length > 1).length;
  return {
    asof,
    findings: f.map(([id, title, rows, planted, why]) => ({ id, title, count: rows.length, planted, why, sample: rows.slice(0, 8) })),
    join_trap: { work_orders: trap, note: 'work orders that would join to two assets if SITEID were left out of the join' },
  };
}

// ================================================================ map onto the graph
const TARGET = {
  LOCATIONS: 'Location (site, terminal, pier, level, room, storeroom) LOCATION_IN parent; Site',
  CLASSSTRUCTURE: 'EquipmentClass CLASS_PARENT EquipmentClass (the client’s own tree)',
  FAILURECODE: 'FailureMode FAILURE_PARENT FailureMode',
  ASSET: 'Asset LOCATED_AT Location, OF_CLASS EquipmentClass, COMPONENT_OF parent Asset; SourceRecord IDENTIFIES',
  ASSETANCESTOR: 'not mapped: the flattened hierarchy is derived from ASSET.PARENT',
  ASSETSPEC: 'Specification SPEC_OF Asset',
  METER: 'Meter',
  ASSETMETER: 'AssetMeter METER_ON Asset, OF_METER Meter; last reading as MeterReading',
  JOBPLAN: 'JobPlan', JOBTASK: 'JobTask TASK_OF JobPlan',
  PM: 'PMSchedule PM_FOR Asset or Location, USES_PLAN JobPlan',
  WORKORDER: 'WorkOrder TARGETS Asset or Location, FROM_PM, REPORTS_FAILURE, PARENT_WO',
  LABTRANS: 'LabourLine LABOUR_ON WorkOrder',
  ITEM: 'Item (spare or consumable; never an Asset)',
  INVENTORY: 'InventoryBalance BALANCE_OF Item, HELD_AT storeroom Location (with INVBALANCES)',
  INVBALANCES: 'merged into InventoryBalance (current balance, bin, physical count)',
  MATUSETRANS: 'InventoryTransaction ISSUED_TO WorkOrder, TXN_ON InventoryBalance',
};

/**
 * Map the extract onto the graph. `tables` lists which tables to map (in TABLE_ORDER), so a sync can
 * report each table as it lands. Returns { nodes: Map, edges: [], tables: {name: {rows, mapped, skipped, target}} }.
 */
export function mapTables(T, spec, loadedAt) {
  const ix = indexTables(T);
  const N = new Map(); const E = [];
  const rep = {};
  let table = '';
  const n = (id, type, props = {}, origin = 'external') => {
    const { name = id, ...rest } = props;
    N.set(id, { type, props: { id, name, origin, created_at: loadedAt, source_file: `maximo:${table}`, loaded_at: loadedAt, ...clean(rest) } });
    return id;
  };
  const e = (s, r, d, props = {}, origin = 'external') => E.push([s, r, d, { origin, source_file: `maximo:${table}`, loaded_at: loadedAt, ...props }]);
  const begin = (t) => { table = t; rep[t] = { rows: T[t].length, mapped: 0, skipped: 0, reasons: {}, target: TARGET[t] }; };
  const skip = (why) => { rep[table].skipped += 1; rep[table].reasons[why] = (rep[table].reasons[why] ?? 0) + 1; };
  const ok = () => { rep[table].mapped += 1; };
  const LID = (s, l) => `MXL-${s}-${l}`; const AID = (s, a) => `MXA-${s}-${a}`;

  table = 'connector';
  n('SRC-MAXIMO', 'SourceSystem', { name: 'IBM Maximo', authority_rank: 1 });
  for (const s of new Set(T.ASSET.map((a) => a.SITEID))) n(`SITE-${s}`, 'Site', { name: SITE_NAMES[s] ?? s, currency: 'INR' });

  begin('LOCATIONS');
  for (const l of T.LOCATIONS) {
    n(LID(l.SITEID, l.LOCATION), 'Location', { name: l.DESCRIPTION || l.LOCATION, location_type: locationType(l), status: l.STATUS.toLowerCase(), siteid: l.SITEID,
      storeroom: l.TYPE === 'STOREROOM', decommissioned: l.STATUS === 'DECOMMISSIONED' });
  }
  for (const l of T.LOCATIONS) {
    if (l.PARENT && ix.loc.has(k(l.SITEID, l.PARENT))) e(LID(l.SITEID, l.LOCATION), 'LOCATION_IN', LID(l.SITEID, l.PARENT));
    else e(LID(l.SITEID, l.LOCATION), 'LOCATION_IN', `SITE-${l.SITEID}`);
    ok();
  }
  // a storeroom serves the terminal it sits in
  for (const l of T.LOCATIONS) if (l.TYPE === 'STOREROOM' && l.PARENT) e(LID(l.SITEID, l.LOCATION), 'STORE_SERVES', LID(l.SITEID, l.PARENT));

  begin('CLASSSTRUCTURE');
  for (const c of T.CLASSSTRUCTURE) {
    const kind = spec.maximo_class_kind[c.CLASSIFICATIONID];
    n(`MXC-${c.CLASSSTRUCTUREID}`, 'EquipmentClass', { name: c.DESCRIPTION, classstructure_id: c.CLASSSTRUCTUREID, description: c.CLASSIFICATIONID,
      standard_term: kind ? spec.kinds[kind].term : '' });
    ok();
  }
  for (const c of T.CLASSSTRUCTURE) if (c.PARENT) e(`MXC-${c.CLASSSTRUCTUREID}`, 'CLASS_PARENT', `MXC-${c.PARENT}`);

  begin('FAILURECODE');
  for (const f of T.FAILURECODE) { n(`MXF-${f.FAILURECODE}`, 'FailureMode', { name: f.DESCRIPTION, failure_code: f.FAILURECODE, code_level: f.TYPE.toLowerCase() }); ok(); }
  for (const f of T.FAILURECODE) if (f.PARENT) e(`MXF-${f.FAILURECODE}`, 'FAILURE_PARENT', `MXF-${f.PARENT}`);

  begin('ASSET');
  for (const a of T.ASSET) {
    const kind = a.CLASSSTRUCTUREID ? spec.maximo_class_kind[ix.leafOf(a.CLASSSTRUCTUREID)] ?? 'unclassified' : 'unclassified';
    const id = n(AID(a.SITEID, a.ASSETNUM), 'Asset', { name: a.DESCRIPTION, asset_type: kind, assetnum: a.ASSETNUM, siteid: a.SITEID, status: a.STATUS.toLowerCase(),
      serial_number: a.SERIALNUM, install_date: day(a.INSTALLDATE), replace_cost: num(a.REPLACECOST), priority: num(a.PRIORITY), failure_code: a.FAILURECODE,
      total_cost: num(a.TOTALCOST), classstructure_id: a.CLASSSTRUCTUREID });
    const sr = n(`SREC-MAXIMO-${a.SITEID}-${a.ASSETNUM}`, 'SourceRecord', { name: `ASSET ${a.SITEID}/${a.ASSETNUM}`, source_key: `ASSET:${a.SITEID}:${a.ASSETNUM}`, serial_seen: a.SERIALNUM });
    e(sr, 'IDENTIFIES', id, { confidence: 1, match_rule: 'Maximo SITEID + ASSETNUM' }); e(sr, 'FROM_SYSTEM', 'SRC-MAXIMO');
    if (a.CLASSSTRUCTUREID && ix.cls.has(a.CLASSSTRUCTUREID)) e(id, 'OF_CLASS', `MXC-${a.CLASSSTRUCTUREID}`);
    ok();
  }
  for (const a of T.ASSET) {
    if (a.LOCATION && ix.loc.has(k(a.SITEID, a.LOCATION))) e(AID(a.SITEID, a.ASSETNUM), 'LOCATED_AT', LID(a.SITEID, a.LOCATION));
    if (a.PARENT && ix.asset.has(k(a.SITEID, a.PARENT))) e(AID(a.SITEID, a.ASSETNUM), 'COMPONENT_OF', AID(a.SITEID, a.PARENT));
  }

  begin('ASSETANCESTOR');
  for (let i = 0; i < T.ASSETANCESTOR.length; i++) skip('derived from ASSET.PARENT, not stored twice');

  begin('ASSETSPEC');
  T.ASSETSPEC.forEach((s, i) => {
    if (!ix.asset.has(k(s.SITEID, s.ASSETNUM))) { skip('asset not in the extract'); return; }
    const sp = n(`MXS-${i}`, 'Specification', { name: s.ASSETATTRID, attribute: s.ASSETATTRID, value: s.NUMVALUE || s.ALNVALUE, unit: s.MEASUREUNITID });
    e(sp, 'SPEC_OF', AID(s.SITEID, s.ASSETNUM)); ok();
  });

  begin('METER');
  for (const m of T.METER) { n(`MXM-${m.METERNAME}`, 'Meter', { name: m.DESCRIPTION, meter_type: m.METERTYPE.toLowerCase(), unit: m.MEASUREUNITID }); ok(); }

  begin('ASSETMETER');
  for (const m of T.ASSETMETER) {
    if (!ix.asset.has(k(m.SITEID, m.ASSETNUM))) { skip('asset not in the extract'); continue; }
    const id = n(`MXAM-${m.SITEID}-${m.ASSETNUM}-${m.METERNAME}`, 'AssetMeter', { name: `${m.ASSETNUM} ${m.METERNAME}`, siteid: m.SITEID,
      last_reading: num(m.LASTREADING), last_read_at: m.LASTREADINGDATE });
    e(id, 'METER_ON', AID(m.SITEID, m.ASSETNUM)); e(id, 'OF_METER', `MXM-${m.METERNAME}`);
    if (m.LASTREADING !== '') {
      const r = n(`${id}-R0`, 'MeterReading', { name: `${m.ASSETNUM} ${m.METERNAME} reading`, reading: num(m.LASTREADING), read_at: m.LASTREADINGDATE, siteid: m.SITEID });
      e(r, 'READING_OF', id);
    }
    ok();
  }

  begin('JOBPLAN');
  for (const j of T.JOBPLAN) { n(`MXJ-${j.SITEID}-${j.JPNUM}`, 'JobPlan', { name: j.DESCRIPTION, jpnum: j.JPNUM, siteid: j.SITEID, duration_hours: num(j.JPDURATION) }); ok(); }
  begin('JOBTASK');
  for (const t of T.JOBTASK) {
    const jp = `MXJ-${t.SITEID}-${t.JPNUM}`;
    if (!N.has(jp)) { skip('job plan not in the extract'); continue; }
    e(n(`${jp}-T${t.JPTASK}`, 'JobTask', { name: t.DESCRIPTION, task_number: num(t.JPTASK), duration_hours: num(t.JPDURATION) }), 'TASK_OF', jp); ok();
  }

  begin('PM');
  for (const p of T.PM) {
    const id = n(`MXPM-${p.SITEID}-${p.PMNUM}`, 'PMSchedule', { name: p.DESCRIPTION, pmnum: p.PMNUM, siteid: p.SITEID, frequency: num(p.FREQUENCY), frequency_unit: p.FREQUNIT,
      next_due: day(p.NEXTDATE), last_completed: day(p.LASTCOMPDATE), status: p.STATUS, meter_based: false });
    if (p.ASSETNUM && ix.asset.has(k(p.SITEID, p.ASSETNUM))) e(id, 'PM_FOR', AID(p.SITEID, p.ASSETNUM));
    else if (p.LOCATION && ix.loc.has(k(p.SITEID, p.LOCATION))) e(id, 'PM_FOR', LID(p.SITEID, p.LOCATION));
    if (p.JPNUM && N.has(`MXJ-${p.SITEID}-${p.JPNUM}`)) e(id, 'USES_PLAN', `MXJ-${p.SITEID}-${p.JPNUM}`);
    ok();
  }

  begin('WORKORDER');
  for (const w of T.WORKORDER) {
    const id = n(`MXW-${w.SITEID}-${w.WONUM}`, 'WorkOrder', { name: w.DESCRIPTION, wonum: w.WONUM, siteid: w.SITEID, status: w.STATUS, worktype: w.WORKTYPE,
      wo_priority: num(w.PRIORITY), reported_date: w.REPORTDATE, actual_start: w.ACTSTART, actual_finish: w.ACTFINISH, failure_code: w.FAILURECODE,
      labour_hours: num(w.ACTLABHRS), labour_cost: num(w.ACTLABCOST), material_cost: num(w.ACTMATCOST) });
    if (w.ASSETNUM && ix.asset.has(k(w.SITEID, w.ASSETNUM))) e(id, 'TARGETS', AID(w.SITEID, w.ASSETNUM));
    else if (w.LOCATION && ix.loc.has(k(w.SITEID, w.LOCATION))) e(id, 'TARGETS', LID(w.SITEID, w.LOCATION));
    if (w.PMNUM && N.has(`MXPM-${w.SITEID}-${w.PMNUM}`)) e(id, 'FROM_PM', `MXPM-${w.SITEID}-${w.PMNUM}`);
    if (w.FAILURECODE && N.has(`MXF-${w.FAILURECODE}`)) e(id, 'REPORTS_FAILURE', `MXF-${w.FAILURECODE}`);
    ok();
  }
  for (const w of T.WORKORDER) if (w.PARENT && N.has(`MXW-${w.SITEID}-${w.PARENT}`)) e(`MXW-${w.SITEID}-${w.WONUM}`, 'PARENT_WO', `MXW-${w.SITEID}-${w.PARENT}`);
  rep.WORKORDER.note = `${T.WORKORDER.filter((w) => w.ASSETNUM && !ix.asset.has(k(w.SITEID, w.ASSETNUM))).length} are loaded with no asset to target (finding M08)`;

  begin('LABTRANS');
  T.LABTRANS.forEach((l, i) => {
    const wo = `MXW-${l.SITEID}-${l.REFWO}`;
    if (!N.has(wo)) { skip('work order not in the extract'); return; }
    e(n(`MXLT-${i}`, 'LabourLine', { name: `${l.CRAFT} on ${l.REFWO}`, laborcode: l.LABORCODE, craft: l.CRAFT, hours: num(l.REGULARHRS), line_cost: num(l.LINECOST), siteid: l.SITEID }), 'LABOUR_ON', wo);
    ok();
  });

  begin('ITEM');
  for (const it of T.ITEM) {
    const consumable = /CONSUMABLE/.test(it.COMMODITYGROUP);
    n(`MXIT-${it.ITEMNUM}`, 'Item', { name: it.DESCRIPTION, itemnum: it.ITEMNUM, item_kind: consumable ? 'consumable' : 'spare', order_unit: it.ORDERUNIT,
      commodity: it.COMMODITYGROUP, consumable, rotating: it.ROTATING === '1' });
    ok();
  }

  begin('INVENTORY');
  for (const i of T.INVENTORY) {
    const b = ix.bal.get(`${i.SITEID}|${i.LOCATION}|${i.ITEMNUM}`);
    const id = n(`MXIB-${i.SITEID}-${i.LOCATION}-${i.ITEMNUM}`, 'InventoryBalance', { name: `${i.ITEMNUM} at ${i.LOCATION}`, siteid: i.SITEID, curbal: num(b?.CURBAL),
      reorder_point: num(i.REORDERPOINT), eoq: num(i.EOQ), unit_cost: num(i.AVGCOST), bin: b?.BINNUM, physical_count: num(b?.PHYSCNT), reserved: num(b?.RESERVEDQTY), issue_unit: i.ISSUEUNIT });
    if (N.has(`MXIT-${i.ITEMNUM}`)) e(id, 'BALANCE_OF', `MXIT-${i.ITEMNUM}`);
    if (ix.loc.has(k(i.SITEID, i.LOCATION))) e(id, 'HELD_AT', LID(i.SITEID, i.LOCATION));
    ok();
  }
  begin('INVBALANCES');
  for (const b of T.INVBALANCES) { if (N.has(`MXIB-${b.SITEID}-${b.LOCATION}-${b.ITEMNUM}`)) ok(); else skip('no INVENTORY line'); }

  begin('MATUSETRANS');
  T.MATUSETRANS.forEach((m, i) => {
    const wo = `MXW-${m.SITEID}-${m.REFWO}`;
    const id = n(`MXTX-${i}`, 'InventoryTransaction', { name: `${m.ISSUETYPE} ${m.ITEMNUM}`, txn_type: m.ISSUETYPE.toLowerCase(), quantity: num(m.QUANTITY), txn_date: m.TRANSDATE,
      unit_cost: num(m.UNITCOST), siteid: m.SITEID });
    if (N.has(wo)) e(id, 'ISSUED_TO', wo);
    const ib = `MXIB-${m.SITEID}-${m.LOCATION}-${m.ITEMNUM}`;
    if (N.has(ib)) e(id, 'TXN_ON', ib);
    ok();
  });
  return { nodes: N, edges: E, tables: rep };
}

// ================================================================ what EAI shows
const yearsBetween = (a, b) => (new Date(b) - new Date(a)) / (365.25 * 86400000);

/** Portfolio, lifecycle, classification and inventory from the extract. Costs are INR as recorded. */
export function eaiView(T, spec, asof = ASOF) {
  const ix = indexTables(T);
  const termOf = (a) => (a.LOCATION ? a.LOCATION.split('-').slice(0, 2).join('-') : null);
  const kindOf = (a) => (a.CLASSSTRUCTUREID ? spec.maximo_class_kind[ix.leafOf(a.CLASSSTRUCTUREID)] ?? 'unclassified' : 'unclassified');
  const topOf = (id) => { let c = ix.cls.get(id); while (c?.PARENT) c = ix.cls.get(c.PARENT); return c?.DESCRIPTION ?? 'Not classified'; };
  const groupOf = (id) => { let c = ix.cls.get(id); const path = []; while (c) { path.unshift(c); c = ix.cls.get(c.PARENT); } return path[1]?.DESCRIPTION ?? path[0]?.DESCRIPTION ?? 'Not classified'; };
  const life = { escalator: 25, travelator: 25, lift: 25, goods_lift: 25, chiller: 20, air_handling_unit: 20, cooling_tower: 20, jet_bridge: 25, baggage_conveyor: 15,
    baggage_scanner: 10, fids_screen: 7, crah: 15, ups: 12, generator: 25, transformer: 30, network_switch: 7, server_unit: 5, storage_array: 6 };
  const designLife = (kind) => life[kind] ?? 15;
  const open = new Set(['WAPPR', 'APPR', 'INPRG', 'WMATL']);
  const yearAgo = new Date(new Date(asof) - 365 * 86400000).toISOString().slice(0, 10);

  const woBy = new Map();
  for (const w of T.WORKORDER) {
    if (!w.ASSETNUM) continue;
    const key = k(w.SITEID, w.ASSETNUM);
    if (!woBy.has(key)) woBy.set(key, { open: 0, cm12: 0, cost: 0 });
    const r = woBy.get(key);
    if (open.has(w.STATUS)) r.open += 1;
    if ((w.WORKTYPE === 'CM' || w.WORKTYPE === 'EM') && day(w.REPORTDATE) >= yearAgo) r.cm12 += 1;
    r.cost += Number(w.ACTTOTALCOST || 0);
  }

  const terminals = {};
  for (const l of T.LOCATIONS) if (locationType(l) === 'terminal') terminals[l.LOCATION] = { id: l.LOCATION, name: l.DESCRIPTION, site: l.SITEID, assets: 0, replace_inr: 0, open_wo: 0, past_life: 0, piers: 0, rooms: 0, storerooms: 0 };
  for (const l of T.LOCATIONS) {
    const t = terminals[l.LOCATION.split('-').slice(0, 2).join('-')];
    if (!t || l.LOCATION === t.id) continue;
    const lt = locationType(l);
    if (lt === 'pier') t.piers += 1; else if (lt === 'storeroom') t.storerooms += 1; else if (lt !== 'level') t.rooms += 1;
  }
  const byClass = {}; const byYear = {}; const watch = [];
  let replace = 0; let pastLife = 0;
  for (const a of T.ASSET) {
    const kind = kindOf(a); const w = woBy.get(k(a.SITEID, a.ASSETNUM)) ?? { open: 0, cm12: 0, cost: 0 };
    const age = a.INSTALLDATE ? yearsBetween(day(a.INSTALLDATE), asof) : null;
    const remaining = age === null ? null : designLife(kind) - age;
    const cost = Number(a.REPLACECOST || 0); replace += cost;
    const t = terminals[termOf(a)];
    if (t) { t.assets += 1; t.replace_inr += cost; t.open_wo += w.open; if (remaining !== null && remaining < 0) t.past_life += 1; }
    if (remaining !== null && remaining < 0) pastLife += 1;
    const g = groupOf(a.CLASSSTRUCTUREID);
    byClass[g] ??= { group: g, top: topOf(a.CLASSSTRUCTUREID), assets: 0, replace_inr: 0, cm12: 0 };
    byClass[g].assets += 1; byClass[g].replace_inr += cost; byClass[g].cm12 += w.cm12;
    const y = day(a.INSTALLDATE).slice(0, 4) || 'unknown'; byYear[y] = (byYear[y] ?? 0) + 1;
    if (a.STATUS !== 'DECOMMISSIONED' && remaining !== null && (remaining < 2 || w.cm12 >= 4)) {
      watch.push({ site: a.SITEID, assetnum: a.ASSETNUM, name: a.DESCRIPTION, kind, location: a.LOCATION, installed: day(a.INSTALLDATE),
        remaining_years: Math.round(remaining * 10) / 10, faults_12m: w.cm12, open_wo: w.open, replace_inr: cost, priority: Number(a.PRIORITY) });
    }
  }
  watch.sort((x, y) => (x.remaining_years - y.remaining_years) || (y.faults_12m - x.faults_12m));

  // inventory: a stocked thing is an Item with balances, never an Asset
  const items = new Map(T.ITEM.map((i) => [i.ITEMNUM, i]));
  const stores = {};
  let belowCount = 0; let stockValue = 0;
  const lines = [];
  for (const i of T.INVENTORY) {
    const b = ix.bal.get(`${i.SITEID}|${i.LOCATION}|${i.ITEMNUM}`); const it = items.get(i.ITEMNUM);
    const cur = Number(b?.CURBAL ?? 0); const rop = Number(i.REORDERPOINT); const value = cur * Number(i.AVGCOST || 0);
    const consumable = /CONSUMABLE/.test(it?.COMMODITYGROUP ?? '');
    const s = (stores[i.LOCATION] ??= { id: i.LOCATION, name: ix.loc.get(k(i.SITEID, i.LOCATION))?.DESCRIPTION ?? i.LOCATION, lines: 0, below: 0, zero: 0, value_inr: 0, consumable_lines: 0 });
    s.lines += 1; s.value_inr += value; stockValue += value; if (consumable) s.consumable_lines += 1;
    if (cur < rop) { s.below += 1; belowCount += 1; lines.push({ store: i.LOCATION, itemnum: i.ITEMNUM, name: it?.DESCRIPTION ?? i.ITEMNUM, commodity: it?.COMMODITYGROUP, consumable, curbal: cur, reorder_point: rop, eoq: Number(i.EOQ), unit_cost_inr: Number(i.AVGCOST), short_by: rop - cur }); }
    if (cur === 0) s.zero += 1;
  }
  lines.sort((x, y) => (x.curbal / x.reorder_point) - (y.curbal / y.reorder_point));
  const commodities = {};
  for (const it of T.ITEM) commodities[it.COMMODITYGROUP] = (commodities[it.COMMODITYGROUP] ?? 0) + 1;
  const issued = {};
  for (const m of T.MATUSETRANS) issued[m.ITEMNUM] = (issued[m.ITEMNUM] ?? 0) + Number(m.LINECOST || 0);

  const woStatus = {}; const woType = {};
  for (const w of T.WORKORDER) { woStatus[w.STATUS] = (woStatus[w.STATUS] ?? 0) + 1; woType[w.WORKTYPE] = (woType[w.WORKTYPE] ?? 0) + 1; }
  const overduePm = T.PM.filter((p) => p.STATUS === 'ACTIVE' && p.NEXTDATE && day(p.NEXTDATE) < asof).length;

  const assetsAt = {};
  for (const a of T.ASSET) if (a.LOCATION) assetsAt[k(a.SITEID, a.LOCATION)] = (assetsAt[k(a.SITEID, a.LOCATION)] ?? 0) + 1;
  const locations = T.LOCATIONS.map((l) => ({ id: l.LOCATION, site: l.SITEID, parent: l.PARENT || null, name: String(l.DESCRIPTION ?? '').replace(/^Example\s+/i, ''), type: locationType(l), status: l.STATUS,
    assets: assetsAt[k(l.SITEID, l.LOCATION)] ?? 0 }));

  return {
    asof, currency: 'INR', locations,
    totals: { assets: T.ASSET.length, sites: new Set(T.ASSET.map((a) => a.SITEID)).size, locations: T.LOCATIONS.length, replace_inr: replace, past_life: pastLife,
      work_orders: T.WORKORDER.length, open_wo: [...open].reduce((s, x) => s + (woStatus[x] ?? 0), 0), pm_schedules: T.PM.length, overdue_pm: overduePm,
      items: T.ITEM.length, stock_lines: T.INVENTORY.length, below_reorder: belowCount, stock_value_inr: Math.round(stockValue), storerooms: Object.keys(stores).length },
    terminals: Object.values(terminals),
    classes: Object.values(byClass).sort((a, b) => b.assets - a.assets),
    install_years: Object.entries(byYear).sort(([a], [b]) => a.localeCompare(b)).map(([year, assets]) => ({ year, assets })),
    watch: watch.slice(0, 40),
    work: { status: woStatus, type: woType },
    inventory: { stores: Object.values(stores).sort((a, b) => a.id.localeCompare(b.id)), below: lines.slice(0, 60), commodities,
      top_issued: Object.entries(issued).sort(([, a], [, b]) => b - a).slice(0, 10).map(([itemnum, inr]) => ({ itemnum, name: items.get(itemnum)?.DESCRIPTION ?? itemnum, inr: Math.round(inr) })),
      consumables: T.ITEM.filter((i) => /CONSUMABLE/.test(i.COMMODITYGROUP)).map((i) => ({ itemnum: i.ITEMNUM, name: i.DESCRIPTION })) },
  };
}
