// lib/eaiq/cobie.js — COBie 2.4 ingestion in the browser.
//
// A port of eaiq-kg/cobie.py (read, cross-reference checks, mapping onto the
// graph's types), driven by the same spec (public/eaiq/cobie_spec.json). The
// test (cobie.test.mjs) holds this port to the Python report on the synthetic
// workbook: same problems, same per-sheet outcome, same graph counts.
//
// No spreadsheet library is imported here: the caller turns the file into
// { sheetName: [rowObject] } with xlsx (already a dependency), so this module
// stays plain data in, plain data out.

const str = (v) => (v === null || v === undefined ? '' : String(v));
const split = (v) => str(v).split(',').map((x) => x.trim()).filter(Boolean);
const slug = (s) => str(s).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const num = (v) => (v === '' || v === null || v === undefined ? 0 : Number(v));

/** Workbook (from xlsx's read) -> { sheet: [row] } for the 18 COBie sheets, blank rows dropped. */
export function rowsFromWorkbook(XLSX, wb, spec) {
  const out = {};
  for (const s of Object.keys(spec.sheets)) {
    const ws = wb.Sheets[s];
    if (!ws) { out[s] = []; continue; }
    const rows = XLSX.utils.sheet_to_json(ws, { defval: '', raw: true });
    out[s] = rows
      .map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [String(k).trim(), v])))
      .filter((r) => Object.values(r).some((v) => v !== '' && v !== null && v !== undefined));
  }
  return out;
}

/** Cross-reference checks between worksheets: [{ check, sheet, row, problem }]. */
export function validate(wb, spec) {
  const S = Object.keys(spec.sheets);
  const names = Object.fromEntries(S.map((s) => [s, (wb[s] ?? []).map((r) => str(r[spec.key[s]]).trim())]));
  const have = Object.fromEntries(S.map((s) => [s, new Set(names[s])]));
  const out = [];
  const bad = (check, sheet, row, problem) => out.push({ check, sheet, row: str(row), problem });
  if (wb.Facility.length !== 1) bad('C13', 'Facility', '', `expected one facility row, found ${wb.Facility.length}`);
  for (const r of wb.Component) {
    if (!have.Type.has(str(r.TypeName))) bad('C01', 'Component', r.Name, `TypeName '${str(r.TypeName)}' is not on the Type sheet`);
    for (const sp of split(r.Space).length ? split(r.Space) : ['']) if (!have.Space.has(sp)) bad('C02', 'Component', r.Name, `Space '${sp}' is not on the Space sheet`);
  }
  for (const r of wb.Component) {
    const gaps = [['serial number', 'SerialNumber'], ['warranty start date', 'WarrantyStartDate']].filter(([, f]) => !str(r[f]).trim()).map(([w]) => w);
    if (gaps.length) bad('C14', 'Component', r.Name, `no ${gaps.join(' and no ')} recorded`);
  }
  for (const r of wb.Space) if (!have.Floor.has(str(r.FloorName))) bad('C03', 'Space', r.Name, `FloorName '${str(r.FloorName)}' is not on the Floor sheet`);
  for (const r of wb.Zone) for (const sp of split(r.SpaceNames)) if (!have.Space.has(sp)) bad('C04', 'Zone', r.Name, `space '${sp}' is not on the Space sheet`);
  for (const r of wb.System) for (const c of split(r.ComponentNames)) if (!have.Component.has(c)) bad('C05', 'System', r.Name, `component '${c}' is not on the Component sheet`);
  for (const r of wb.Assembly) {
    const sh = str(r.SheetName);
    for (const c of [r.ParentName, ...split(r.ChildNames)]) if (!have[sh] || !have[sh].has(str(c))) bad('C06', 'Assembly', r.Name, `'${str(c)}' is not on the ${sh} sheet`);
  }
  for (const r of wb.Connection) {
    const sh = str(r.SheetName);
    for (const c of [r.RowName1, r.RowName2]) if (!have[sh] || !have[sh].has(str(c))) bad('C07', 'Connection', r.Name, `'${str(c)}' is not on the ${sh} sheet`);
  }
  for (const r of wb.Spare) if (!have.Type.has(str(r.TypeName))) bad('C08', 'Spare', r.Name, `TypeName '${str(r.TypeName)}' is not on the Type sheet`);
  const tasks = new Map();
  for (const r of wb.Job) { const k = `${str(r.TypeName)}|${str(r.Name)}`; if (!tasks.has(k)) tasks.set(k, new Set()); tasks.get(k).add(str(r.TaskNumber)); }
  for (const r of wb.Job) {
    if (!have.Type.has(str(r.TypeName))) bad('C09', 'Job', r.Name, `TypeName '${str(r.TypeName)}' is not on the Type sheet`);
    for (const p of split(r.Priors)) if (!tasks.get(`${str(r.TypeName)}|${str(r.Name)}`).has(p)) bad('C09', 'Job', `${r.Name} task ${str(r.TaskNumber)}`, `prior task ${p} does not exist in this job`);
    for (const res of split(r.ResourceNames)) if (!have.Resource.has(res)) bad('C09', 'Job', r.Name, `resource '${res}' is not on the Resource sheet`);
  }
  for (const s of ['Attribute', 'Document', 'Coordinate', 'Impact']) {
    for (const r of wb[s]) {
      const sh = str(r.SheetName);
      if (!have[sh] || !have[sh].has(str(r.RowName))) bad('C10', s, r.Name, `points to ${sh} '${str(r.RowName)}', which does not exist`);
    }
  }
  for (const r of wb.Issue) {
    const sh = str(r.SheetName1);
    if (!have[sh] || !have[sh].has(str(r.RowName1))) bad('C10', 'Issue', r.Name, `points to ${sh} '${str(r.RowName1)}', which does not exist`);
  }
  for (const s of S) {
    for (const r of wb[s]) if (r.CreatedBy && !have.Contact.has(str(r.CreatedBy))) bad('C11', s, r[spec.key[s]], `CreatedBy '${str(r.CreatedBy)}' is not on the Contact sheet`);
    const seen = new Set();
    for (const n of names[s]) { if (seen.has(n) && s !== 'Job' && s !== 'Attribute') bad('C12', s, n, 'name appears more than once'); seen.add(n); }
  }
  return out;
}

/** Map a workbook onto graph types. Returns { nodes: Map(id -> {type, props}), edges: [[s, r, d, props]], report }. */
export function mapGraph(wb, spec, sourceFile, loadedAt, siteid) {
  const N = new Map(); const E = [];
  const prov = { source_file: sourceFile, loaded_at: loadedAt };
  const rep = Object.fromEntries(Object.keys(spec.sheets).map((s) => [s, { rows: wb[s].length, mapped: 0, skipped: [], warnings: [], target: '' }]));
  const n = (id, type, props = {}, origin = 'external') => { const { name = id, ...rest } = props; N.set(id, { type, props: { id, name, origin, created_at: loadedAt, ...prov, ...rest } }); return id; };
  const e = (s, r, d, props = {}, origin = 'external') => E.push([s, r, d, { origin, ...prov, ...props }]);
  const skip = (s, row, reason) => rep[s].skipped.push({ row: str(row), reason });
  const warn = (s, row, reason) => rep[s].warnings.push({ row: str(row), reason });
  const SITEID = siteid || spec.siteid;
  const RACK_CATS = new Set(spec.rack_categories ?? []); const HALL_CATS = new Set(spec.hall_categories ?? []);

  const fid = `FILE:${sourceFile}`;
  n(fid, 'IngestFile', { name: sourceFile, input_class: 'asset data, connectivity, behaviour, geometry (coordinates)', file_format: 'COBie 2.4 (.xlsx)', loaded_at: loadedAt,
    state: 'mapped', parser: 'lib/eaiq/cobie.js', rows: Object.values(wb).reduce((a, v) => a + v.length, 0) });
  n('SRC-COBIE', 'SourceSystem', { name: 'COBie handover', authority_rank: 3 });

  rep.Contact.target = 'Person, Vendor (WORKS_FOR)';
  const vendorOf = {};
  for (const r of wb.Contact) {
    const v = n(`VEN-${slug(r.Company)}`, 'Vendor', { name: r.Company, vendor_kind: str(r.Category).toLowerCase() });
    const p = n(`PER-${slug(r.Email)}`, 'Person', { name: `${str(r.GivenName)} ${str(r.FamilyName)}`.trim(), email: r.Email, role_title: r.Category });
    e(p, 'WORKS_FOR', v); vendorOf[r.Email] = v; rep.Contact.mapped += 1;
  }

  rep.Facility.target = 'Site, Location (facility)';
  const fac = wb.Facility[0];
  if (!fac) return { nodes: N, edges: E, report: rep };
  const site = n(`SITE-${SITEID}`, 'Site', { name: fac.SiteName, project: fac.ProjectName, length_unit: fac.LinearUnits, area_unit: fac.AreaUnits, currency: fac.CurrencyUnit });
  const facloc = n(`LOC-${slug(fac.Name)}`, 'Location', { name: fac.Name, location_type: 'facility', status: 'operating', siteid: SITEID });
  e(facloc, 'LOCATION_IN', site); rep.Facility.mapped = 1;

  rep.Floor.target = 'Location (floor) LOCATION_IN facility';
  const floors = {};
  for (const r of wb.Floor) {
    floors[r.Name] = n(`LOC-${slug(r.Name)}`, 'Location', { name: r.Name, location_type: 'floor', status: 'operating', siteid: SITEID, elevation_m: num(r.Elevation), height_m: num(r.Height) });
    e(floors[r.Name], 'LOCATION_IN', facloc); rep.Floor.mapped += 1;
  }

  rep.Space.target = 'Location (space) LOCATION_IN floor; a data hall is also a Hall (HALL_IN); SourceRecord IDENTIFIES';
  const spaces = {}; const halls = {};
  for (const r of wb.Space) {
    if (!(r.FloorName in floors)) { skip('Space', r.Name, `floor '${str(r.FloorName)}' does not exist, so the space cannot be placed`); continue; }
    const i = n(`LOC-${slug(r.Name)}`, 'Location', { name: r.Name, location_type: str(r.Category).toLowerCase(), status: 'operating', siteid: SITEID, area_m2: num(r.NetArea), height_m: num(r.UsableHeight) });
    e(i, 'LOCATION_IN', floors[r.FloorName]); spaces[r.Name] = i;
    if (HALL_CATS.has(str(r.Category).toLowerCase())) { const h = n(`HALL-${slug(r.Name)}`, 'Hall', { name: r.Name }); e(site, 'SITE_HAS_HALL', h); e(h, 'HALL_IN', i); halls[r.Name] = h; }
    const sr = n(`SREC-COBIE-Space-${slug(r.Name)}`, 'SourceRecord', { name: `Space ${r.Name}`, source_key: `Space:${r.Name}` });
    e(sr, 'IDENTIFIES', i, { confidence: 1.0, match_rule: 'COBie Space.Name' }); e(sr, 'FROM_SYSTEM', 'SRC-COBIE'); e(sr, 'IN_FILE', fid);
    rep.Space.mapped += 1;
  }

  rep.Zone.target = 'Zone, Location IN_ZONE';
  for (const r of wb.Zone) {
    const z = n(`ZONE-${slug(r.Name)}`, 'Zone', { name: r.Name, zone_kind: r.Category });
    for (const sp of split(r.SpaceNames)) if (sp in spaces) e(spaces[sp], 'IN_ZONE', z);
    rep.Zone.mapped += 1;
  }

  const eqc = (kind) => {
    const id = `EQC-${kind}`;
    if (N.has(id)) return id;
    const k = spec.kinds[kind];
    n(id, 'EquipmentClass', { name: kind.replace(/_/g, ' '), standard_term: k.term, medium: k.layer === 'DC3' ? 'cooling' : k.layer === 'DC2' ? 'power' : 'facility' });
    let i = id; let g = k.group;
    while (g) {
      const gi = `EQC-${g}`; const known = N.has(gi);
      if (!known) n(gi, 'EquipmentClass', { name: spec.class_groups[g].label, description: 'classification group' });
      e(i, 'CLASS_PARENT', gi);
      if (known) break;
      i = gi; g = spec.class_groups[g].parent;
    }
    return id;
  };

  rep.Type.target = 'AssetModel (SOLD_BY Vendor)';
  const models = {}; const kindOfType = {}; const warranty = {};
  for (const r of wb.Type) {
    const kind = spec.kind_by_category[str(r.Category)] ?? null;
    const maker = vendorOf[r.Manufacturer] ? N.get(vendorOf[r.Manufacturer]).props.name : r.Manufacturer;
    const m = n(`MDL-${slug(r.Name)}`, 'AssetModel', { name: r.Name, manufacturer: maker, model_number: r.ModelNumber, category: r.Category,
      warranty_months: Math.trunc(num(r.WarrantyDurationParts) * 12), replacement_cost: num(r.ReplacementCost), design_life_years: Math.trunc(num(r.ExpectedLife)) });
    if (vendorOf[r.Manufacturer]) e(m, 'SOLD_BY', vendorOf[r.Manufacturer]);
    models[r.Name] = m; kindOfType[r.Name] = kind; warranty[r.Name] = [num(r.WarrantyDurationParts), vendorOf[r.WarrantyGuarantorParts]];
    rep.Type.mapped += 1;
    if (!kind && !RACK_CATS.has(str(r.Category))) skip('Type', r.Name, `category '${str(r.Category)}' is not in the classification, so its components cannot be classed`);
  }

  rep.Component.target = 'Asset (asset_type from Type.Category), LOCATED_AT Location, OF_MODEL, OF_CLASS, COVERED_BY Warranty; racks become Rack; SourceRecord IDENTIFIES';
  const assets = {}; const racks = {}; const seen = new Set(); const roomOf = {};
  const rackTypes = new Set(wb.Type.filter((r) => RACK_CATS.has(str(r.Category))).map((r) => str(r.Name)));
  for (const r of wb.Component) {
    const name = r.Name;
    if (seen.has(name)) { skip('Component', name, 'duplicate name: the second row is not loaded, because an asset can only be identified once'); continue; }
    seen.add(name);
    if (!(r.TypeName in models)) { skip('Component', name, `type '${str(r.TypeName)}' does not exist, so the asset has no model or class`); continue; }
    const kind = kindOfType[r.TypeName]; const isRack = rackTypes.has(str(r.TypeName));
    if (!kind && !isRack) { skip('Component', name, 'its type has no equipment class'); continue; }
    const sp = split(r.Space).map((s) => spaces[s]).find(Boolean);
    if (!sp) { skip('Component', name, `space '${str(r.Space)}' does not exist; ${isRack ? 'a rack' : 'an asset'} needs a location`); continue; }
    if (isRack) {
      const k = n(`RACK-${slug(name)}`, 'Rack', { name, siteid: SITEID }); e(k, 'LOCATED_AT', sp); roomOf[k] = sp;
      const sr = n(`SREC-COBIE-Component-${slug(name)}`, 'SourceRecord', { name: `Component ${name}`, source_key: `Component:${name}`, serial_seen: r.SerialNumber });
      e(sr, 'IDENTIFIES', k, { confidence: 1.0, match_rule: 'COBie Component.Name' }); e(sr, 'FROM_SYSTEM', 'SRC-COBIE'); e(sr, 'IN_FILE', fid);
      racks[name] = k; rep.Component.mapped += 1; continue;
    }
    const a = n(`AST-${slug(name)}`, 'Asset', { name, asset_type: kind, siteid: SITEID, tag: r.TagNumber, serial_number: r.SerialNumber, install_date: str(r.InstallationDate).slice(0, 10), status: 'in_service' });
    e(a, 'LOCATED_AT', sp); e(a, 'OF_MODEL', models[r.TypeName]); e(a, 'OF_CLASS', eqc(kind)); roomOf[a] = sp;
    const [yrs, guarantor] = warranty[r.TypeName];
    if (yrs && r.WarrantyStartDate) {
      const start = new Date(`${str(r.WarrantyStartDate).slice(0, 10)}T00:00:00Z`);
      const w = n(`WAR-${slug(name)}`, 'Warranty', { expires_on: new Date(start.getTime() + Math.trunc(365 * yrs) * 86400000).toISOString().slice(0, 10) });
      e(a, 'COVERED_BY', w);
      if (guarantor) e(w, 'WARRANTY_FROM', guarantor);
    }
    const sr = n(`SREC-COBIE-Component-${slug(name)}`, 'SourceRecord', { name: `Component ${name}`, source_key: `Component:${name}`, serial_seen: r.SerialNumber });
    e(sr, 'IDENTIFIES', a, { confidence: 1.0, match_rule: 'COBie Component.Name' }); e(sr, 'FROM_SYSTEM', 'SRC-COBIE'); e(sr, 'IN_FILE', fid);
    assets[name] = a; rep.Component.mapped += 1;
  }

  // a CRAH cools the racks in its own data hall (derived from location; airflow is not modelled)
  const hallRooms = new Set(Object.keys(halls).map((s) => spaces[s]));
  for (const ai of Object.values(assets)) {
    if (['crah', 'crac', 'in_row_cooler'].includes(N.get(ai).props.asset_type) && hallRooms.has(roomOf[ai])) {
      for (const k of Object.values(racks)) if (roomOf[k] === roomOf[ai]) e(ai, 'COOLS_RACK', k, {}, 'derived');
    }
  }

  rep.System.target = 'AssetSystem, Asset IN_SYSTEM, SYSTEM_AT Site';
  const systems = {};
  for (const r of wb.System) {
    const s = n(`SYS-${slug(r.Name)}`, 'AssetSystem', { name: r.Name, system_category: r.Category, siteid: SITEID }); e(s, 'SYSTEM_AT', site); systems[r.Name] = s;
    const listed = split(r.ComponentNames); const missing = listed.filter((c) => !(c in assets) && !(c in racks));
    for (const c of listed) { if (c in assets) e(assets[c], 'IN_SYSTEM', s); else if (c in racks) e(racks[c], 'IN_SYSTEM', s); }
    rep.System.mapped += 1;
    if (missing.length) warn('System', r.Name, `mapped, but ${missing.length} listed component(s) are not loaded: ${missing.join(', ')}`);
  }

  rep.Assembly.target = "Asset COMPONENT_OF Asset (Maximo ASSET.PARENT); a rack's own PDUs POWERS_RACK the rack";
  for (const r of wb.Assembly) {
    if (r.SheetName !== 'Component') { skip('Assembly', r.Name, `assemblies of ${str(r.SheetName)} rows are not mapped; only component assemblies become asset parents`); continue; }
    if (r.ParentName in racks) {
      for (const c of split(r.ChildNames)) if (c in assets) { const tail = c.split('-').pop(); e(assets[c], 'POWERS_RACK', racks[r.ParentName], { side: ['A', 'B'].includes(tail) ? tail : '' }); }
      rep.Assembly.mapped += 1; continue;
    }
    if (!(r.ParentName in assets)) { skip('Assembly', r.Name, 'parent not loaded'); continue; }
    for (const c of split(r.ChildNames)) if (c in assets) e(assets[c], 'COMPONENT_OF', assets[r.ParentName]);
    rep.Assembly.mapped += 1;
  }

  rep.Connection.target = 'Asset CONNECTS Asset; supply types also FEEDS (proposed)';
  for (const r of wb.Connection) {
    const a = assets[r.RowName1]; const b = assets[r.RowName2];
    if (!a || !b) { skip('Connection', r.Name, 'one end is not loaded'); continue; }
    e(a, 'CONNECTS', b, { port_from: r.PortName1, port_to: r.PortName2, connection_type: r.ConnectionType });
    if (spec.supply_medium[r.ConnectionType]) e(a, 'FEEDS', b, { medium: spec.supply_medium[r.ConnectionType], normally_open: false }, 'proposed');
    rep.Connection.mapped += 1;
  }

  rep.Spare.target = 'SparePart PART_FOR AssetModel, SUPPLIED_BY Vendor';
  for (const r of wb.Spare) {
    if (!(r.TypeName in models)) { skip('Spare', r.Name, 'type not loaded'); continue; }
    const sp = n(`SPR-${slug(r.Name)}`, 'SparePart', { name: r.Name, part_number: r.PartNumber });
    e(sp, 'PART_FOR', models[r.TypeName]);
    for (const s of split(r.Suppliers)) if (vendorOf[s]) e(sp, 'SUPPLIED_BY', vendorOf[s]);
    rep.Spare.mapped += 1;
  }

  rep.Resource.target = 'Item (tools and materials)';
  const items = {};
  for (const r of wb.Resource) {
    if (str(r.Category).toLowerCase() === 'training') { skip('Resource', r.Name, 'training is not a stocked item; no model type holds it yet'); continue; }
    items[r.Name] = n(`ITEM-${slug(r.Name)}`, 'Item', { name: r.Name, item_kind: str(r.Category).toLowerCase() }); rep.Resource.mapped += 1;
  }

  rep.Job.target = 'JobPlan per job, JobTask per row (PRIOR_TASK), master PMSchedule PM_FOR each asset of the type (derived)';
  const plans = {};
  for (const r of wb.Job) {
    if (!(r.TypeName in models)) { skip('Job', `${r.Name} task ${str(r.TaskNumber)}`, 'type not loaded'); continue; }
    const key = `${r.TypeName}|${r.Name}`;
    if (!(key in plans)) {
      const jp = n(`JP-${slug(r.TypeName)}-${slug(r.Name)}`, 'JobPlan', { name: r.Name, siteid: SITEID, duration_hours: 0 });
      e(jp, 'PLAN_FOR', models[r.TypeName]);
      const pm = n(`PM-${slug(r.TypeName)}-${slug(r.Name)}`, 'PMSchedule', { name: `${r.Name} (master)`, siteid: SITEID, frequency: Math.trunc(num(r.Frequency)),
        frequency_unit: `${str(r.FrequencyUnit).toUpperCase()}S`, status: 'ACTIVE', meter_based: false }, 'derived');
      e(pm, 'USES_PLAN', jp, {}, 'derived');
      for (const ai of Object.values(assets)) if (N.get(ai).props.asset_type === kindOfType[r.TypeName]) e(pm, 'PM_FOR', ai, {}, 'derived');
      plans[key] = jp;
    }
    const jp = plans[key]; const jpp = N.get(jp).props; jpp.duration_hours = Math.round((jpp.duration_hours + num(r.Duration)) * 100) / 100;
    const t = n(`${jp}-T${str(r.TaskNumber)}`, 'JobTask', { name: r.Description, task_number: Math.trunc(num(r.TaskNumber)), duration_hours: num(r.Duration) });
    e(t, 'TASK_OF', jp);
    for (const res of split(r.ResourceNames)) if (items[res]) e(t, 'NEEDS_ITEM', items[res]);
    rep.Job.mapped += 1;
  }
  for (const r of wb.Job) {
    const key = `${r.TypeName}|${r.Name}`;
    if (!(key in plans)) continue;
    for (const p of split(r.Priors)) {
      const pi = `${plans[key]}-T${p}`;
      if (N.has(pi)) e(`${plans[key]}-T${str(r.TaskNumber)}`, 'PRIOR_TASK', pi);
      else warn('Job', `${r.Name} task ${str(r.TaskNumber)}`, `mapped, but prior task ${p} does not exist`);
    }
  }

  const target = (sheet, row) => ({ Component: { ...assets, ...racks }, Space: spaces, Floor: floors, Type: models, System: systems }[sheet]?.[row]) || (sheet === 'Facility' ? facloc : null);

  rep.Document.target = 'Document DESCRIBES Asset, AssetModel, Location or AssetSystem';
  for (const r of wb.Document) {
    const t = target(r.SheetName, r.RowName);
    if (!t) { skip('Document', r.Name, `its ${str(r.SheetName)} '${str(r.RowName)}' is not loaded`); continue; }
    const d = n(`DOC-${slug(r.Name)}`, 'Document', { name: r.Name, doc_kind: r.Category, source_uri: `${str(r.Directory)}/${str(r.File)}` }); e(d, 'DESCRIBES', t);
    rep.Document.mapped += 1;
  }

  rep.Attribute.target = 'Specification SPEC_OF Asset, AssetModel or Location';
  wb.Attribute.forEach((r, k) => {
    const t = target(r.SheetName, r.RowName);
    if (!t || !['Asset', 'AssetModel', 'Location'].includes(N.get(t).type)) { skip('Attribute', `${r.Name} on ${str(r.RowName)}`, `its ${str(r.SheetName)} '${str(r.RowName)}' is not loaded`); return; }
    const sp = n(`SPEC-${String(k).padStart(5, '0')}`, 'Specification', { name: r.Name, attribute: r.Name, value: str(r.Value), unit: str(r.Unit) }); e(sp, 'SPEC_OF', t);
    rep.Attribute.mapped += 1;
  });

  for (const [s, h] of Object.entries(halls)) {   // a hall's design load, from its space's attributes
    for (const r of wb.Attribute) {
      if (r.SheetName === 'Space' && r.RowName === s && str(r.Description).toLowerCase() === 'design it load' && str(r.Unit) === 'kW') N.get(h).props.design_kw = num(r.Value);
    }
  }

  rep.Coordinate.target = 'x_m, y_m, z_m, rotation_deg on the Asset or Location (geometry, not links)';
  for (const r of wb.Coordinate) {
    const t = target(r.SheetName, r.RowName);
    if (!t) { skip('Coordinate', r.Name, `its ${str(r.SheetName)} '${str(r.RowName)}' is not loaded`); continue; }
    const p = N.get(t).props; p.x_m = num(r.CoordinateXAxis); p.y_m = num(r.CoordinateYAxis); p.z_m = num(r.CoordinateZAxis);
    if (['Asset', 'Rack'].includes(N.get(t).type)) p.rotation_deg = num(r.ClockwiseRotation);
    rep.Coordinate.mapped += 1;
  }

  rep.Issue.target = 'Snag SNAG_ON Asset or Location';
  for (const r of wb.Issue) {
    const t = target(r.SheetName1, r.RowName1);
    if (!t) { skip('Issue', r.Name, 'its target is not loaded'); continue; }
    const s = n(`SNAG-${slug(r.Name)}`, 'Snag', { name: r.Description, issue_kind: r.Type, severity: r.Risk, status: 'open' }); e(s, 'SNAG_ON', t);
    rep.Issue.mapped += 1;
  }

  rep.Impact.target = 'not mapped';
  for (const r of wb.Impact) skip('Impact', r.Name, 'lifecycle impact (a UK addition to COBie) has no model type yet');
  return { nodes: N, edges: E, report: rep };
}

/** Components that resolve the full chain Component -> Type -> Space -> Floor -> Facility. */
export function chainCheck(wb) {
  const types = new Set(wb.Type.map((r) => str(r.Name))); const spaces = new Set(wb.Space.map((r) => str(r.Name))); const floors = new Set(wb.Floor.map((r) => str(r.Name)));
  const floorOf = Object.fromEntries(wb.Space.map((r) => [str(r.Name), str(r.FloorName)]));
  const resolved = wb.Component.filter((r) => types.has(str(r.TypeName)) && split(r.Space).some((sp) => spaces.has(sp) && floors.has(floorOf[sp])) && wb.Facility.length === 1).length;
  return { components: wb.Component.length, resolved };
}

/** Declared-schema checks on the mapped graph (S01-S03) and the provenance rule (P01). */
export function schemaCheck(nodes, edges, spec) {
  const types = new Set(spec.node_types);
  const allowed = new Set(spec.relationships.map(([s, r, d]) => `${s}|${r}|${d}`));
  const origins = new Set(['observed', 'derived', 'proposed', 'external']);
  // declared properties (as eaiq-kg/schema_check.py): id, origin and created_at are system fields on every node
  const nodeProps = spec.node_props ? Object.fromEntries(Object.entries(spec.node_props).map(([t, v]) => [t, new Set([...v, 'id', 'origin', 'created_at', 'source_file', 'loaded_at'])])) : null;
  const edgeProps = spec.edge_props ? new Map(spec.edge_props.map(([s, r, d, v]) => [`${s}|${r}|${d}`, new Set([...v, 'origin'])])) : null;
  const badOrigin = []; const badType = []; const badEdge = []; const badProv = []; const badNodeProv = [];
  for (const [id, { type, props }] of nodes) {
    if (!props.source_file || !props.loaded_at) badNodeProv.push(id);
    if (!types.has(type)) badType.push(id);
    else if (nodeProps && Object.keys(props).some((k) => !nodeProps[type].has(k))) badType.push(`${id} (${Object.keys(props).filter((k) => !nodeProps[type].has(k)).join(', ')})`);
    if (!origins.has(props.origin)) badOrigin.push(id);
  }
  for (const [s, r, d, p] of edges) {
    const a = nodes.get(s); const b = nodes.get(d); const k = a && b ? `${a.type}|${r}|${b.type}` : null;
    if (!k || !allowed.has(k)) badEdge.push(`${s}-${r}->${d}`);
    else if (edgeProps && Object.keys(p).some((x) => !edgeProps.get(k).has(x))) badType.push(`${s}-${r}->${d} (${Object.keys(p).filter((x) => !edgeProps.get(k).has(x)).join(', ')})`);
    if (!origins.has(p.origin)) badOrigin.push(`${s}-${r}->${d}`);
    if (!p.source_file || !p.loaded_at) badProv.push(`${s}-${r}->${d}`);
  }
  return [
    { id: 'S01', rule: 'Every node and link has a valid origin', broken: badOrigin },
    { id: 'S02', rule: 'Only declared types and properties are used', broken: badType },
    { id: 'S03', rule: 'Every link joins allowed types', broken: badEdge },
    { id: 'P01', rule: 'Every ingested link records its source file and load time', broken: badProv },
    { id: 'P02', rule: 'Every ingested node records its source file and load time', broken: badNodeProv },
  ];
}

/** The whole pipeline: rows -> problems, mapping, report. */
export function ingest(wb, spec, sourceFile, loadedAt, siteid) {
  const problems = validate(wb, spec);
  const { nodes, edges, report } = mapGraph(wb, spec, sourceFile, loadedAt, siteid);
  const nodeTypes = {}; for (const { type } of nodes.values()) nodeTypes[type] = (nodeTypes[type] ?? 0) + 1;
  const rels = {}; for (const [, r] of edges) rels[r] = (rels[r] ?? 0) + 1;
  const classes = {};
  for (const [s, v] of Object.entries(report)) {
    const c = spec.contributes[s];
    if (!c) continue;
    classes[c] ??= { sheets: [], rows: 0, mapped: 0 };
    classes[c].sheets.push(s); classes[c].rows += v.rows; classes[c].mapped += v.mapped;
  }
  return { file: sourceFile, loaded_at: loadedAt, sheets: report, problems, checks: spec.checks, chain: chainCheck(wb),
    graph: { nodes: nodes.size, edges: edges.length, node_types: nodeTypes, relationships: rels }, rules: schemaCheck(nodes, edges, spec), input_classes: classes,
    mapped: { nodes, edges } };
}
