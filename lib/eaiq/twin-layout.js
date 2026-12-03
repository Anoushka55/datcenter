// lib/eaiq/twin-layout.js — DC-01 laid out in 3D from what the handover gets right: the
// floors and their elevations, the rooms and their areas, and which equipment sits in which
// room. Racks stand in rows in their own hall at its design positions; CRAHs line the long
// walls; plant fills its room.
//
// The handover's own placement points are NOT used for position. They contradict their
// rooms: equipment in a Level 1 hall carries the elevation of other floors, and each room's
// equipment is spread over the whole building. placementCheck() measures that, and the twin
// reports it as a gap rather than drawing it.

const str = (v) => (v === null || v === undefined ? '' : String(v).trim());

/** Building footprint in metres: the extent of the handover's placement grid (72 × 48 m). */
export const FOOTPRINT = { w: 72, d: 48 };

/** What kind of thing a COBie Type category draws as, and its size in metres (w along x, d along z, h). */
export const CATEGORY = {
  'Equipment rack': { kind: 'rack', size: [0.6, 1.2, 2.2] },
  'Computer room air handler': { kind: 'crah', size: [2.2, 0.9, 1.9] },
  'Coolant distribution unit': { kind: 'cdu', size: [0.8, 1.2, 2.0] },
  Busway: { kind: 'busway', size: [0, 0.3, 0.25] },
  Containment: { kind: 'containment', size: [0, 0, 0] },
  'Rack PDU': { kind: null },
  'Uninterruptible power supply': { kind: 'power', size: [1.4, 1.0, 2.0] },
  'Battery cabinet': { kind: 'power', size: [1.2, 0.8, 2.0] },
  'LV switchboard': { kind: 'power', size: [3.0, 0.8, 2.2] },
  'Power distribution unit': { kind: 'power', size: [0.9, 0.6, 1.8] },
  'HV switchgear': { kind: 'power', size: [3.2, 1.3, 2.2] },
  Transformer: { kind: 'power', size: [2.4, 2.4, 2.4] },
  Generator: { kind: 'power', size: [4.0, 1.8, 2.4] },
  'Fuel tank': { kind: 'power', size: [4.0, 2.0, 2.0] },
  'Power meter': { kind: 'misc', size: [0.4, 0.2, 0.6] },
  Chiller: { kind: 'cooling', size: [5.0, 2.4, 2.6] },
  Pump: { kind: 'cooling', size: [1.2, 0.8, 1.0] },
  'Cooling tower': { kind: 'cooling', size: [3.0, 3.0, 4.0] },
  'Dry cooler': { kind: 'cooling', size: [4.0, 2.0, 2.0] },
  'Gas suppression': { kind: 'misc', size: [0.5, 0.5, 1.6] },
  'Aspirating detection': { kind: 'misc', size: [0.6, 0.3, 0.6] },
  'Fire alarm panel': { kind: 'misc', size: [0.8, 0.3, 1.2] },
  'BMS controller': { kind: 'misc', size: [0.8, 0.4, 1.8] },
  // airport terminal (Pier B)
  'Baggage conveyor': { kind: 'baggage', size: [6.0, 1.0, 0.9] },
  'Baggage reclaim carousel': { kind: 'baggage', size: [9.0, 4.0, 1.0] },
  'Hold baggage screening machine': { kind: 'baggage', size: [5.0, 2.2, 2.2] },
  'Flight information display': { kind: 'fids', size: [1.4, 0.3, 1.8] },
  'Passenger boarding bridge': { kind: 'bridge', size: [3.0, 18.0, 3.0] },
  Escalator: { kind: 'vertical', size: [1.6, 10.0, 3.5] },
  Travelator: { kind: 'vertical', size: [1.4, 18.0, 0.6] },
  'Passenger lift': { kind: 'vertical', size: [2.2, 2.2, 3.2] },
  'Air handling unit': { kind: 'cooling', size: [4.0, 2.0, 2.2] },
  'LV switchgear': { kind: 'power', size: [3.0, 0.8, 2.2] },
};
const DEFAULT = { kind: 'misc', size: [0.8, 0.8, 1.5] };

/** How far the handover's placement points disagree with the rooms they belong to. */
export function placementCheck(rows) {
  const floorOf = Object.fromEntries(rows.Space.map((s) => [str(s.Name), str(s.FloorName)]));
  const elev = Object.fromEntries(rows.Floor.map((f) => [str(f.Name), Number(f.Elevation)]));
  const spaceOf = Object.fromEntries(rows.Component.map((c) => [str(c.Name), str(c.Space)]));
  let total = 0; let checked = 0; let wrongFloor = 0;
  const pts = {};
  for (const c of rows.Coordinate ?? []) {
    if (str(c.SheetName) !== 'Component') continue;
    total += 1;
    const space = spaceOf[str(c.RowName)];
    const e = elev[floorOf[space]];
    if (e === undefined) continue;
    checked += 1;
    if (Number(c.CoordinateZAxis) !== e) wrongFloor += 1;
    (pts[space] ??= []).push([Number(c.CoordinateXAxis) / 1000, Number(c.CoordinateYAxis) / 1000]);
  }
  // a room whose equipment spans more than half the building in both directions is not a room
  const scattered = Object.values(pts).filter((p) => p.length >= 3).filter((p) => {
    const xs = p.map((q) => q[0]); const ys = p.map((q) => q[1]);
    return Math.max(...xs) - Math.min(...xs) > FOOTPRINT.w / 2 && Math.max(...ys) - Math.min(...ys) > FOOTPRINT.d / 2;
  }).length;
  return { total, checked, wrongFloor, rooms: Object.keys(pts).length, scattered };
}

/** Split a rectangle among items in proportion to their areas, along x. */
function strip(items, x0, z0, w, d, gap) {
  const sum = items.reduce((s, i) => s + i.area, 0) || 1;
  const free = w - gap * (items.length - 1);
  let x = x0;
  return items.map((it) => { const iw = (free * it.area) / sum; const r = { ...it, x: x, z: z0, w: iw, d }; x += iw + gap; return r; });
}

/** Rooms of one floor packed into the footprint: big rooms in a back band, the rest in front, proportions kept. */
function packFloor(spaces, W, D) {
  const M = 1; const CORRIDOR = 2.5; const GAP = 0.6;
  const big = spaces.filter((s) => s.area >= 250).sort((a, b) => a.name.localeCompare(b.name));
  const small = spaces.filter((s) => s.area < 250).sort((a, b) => a.name.localeCompare(b.name));
  const sum = spaces.reduce((s, r) => s + r.area, 0) || 1;
  const bands = [big, small].filter((b) => b.length);
  const usable = D - 2 * M - CORRIDOR * (bands.length - 1);
  let z = M; const out = [];
  for (const band of bands) {
    const share = band.reduce((s, r) => s + r.area, 0) / sum;
    const d = bands.length === 1 ? usable : usable * share;
    // a long band of small rooms reads better as two rows
    if (band === small && band.length > 6 && d > 10) {
      const half = Math.ceil(band.length / 2); const dd = (d - GAP) / 2;
      out.push(...strip(band.slice(0, half), M, z, W - 2 * M, dd, GAP), ...strip(band.slice(half), M, z + dd + GAP, W - 2 * M, dd, GAP));
    } else out.push(...strip(band, M, z, W - 2 * M, d, GAP));
    z += d + CORRIDOR;
  }
  return out;
}

/** Shelf-pack equipment into a room, shrinking spacing (then size) until it fits. */
function packRoom(room, things) {
  const PAD = 0.8;
  for (let k = 1; k > 0.3; k *= 0.85) {
    const out = []; let x = room.x + PAD; let z = room.z + PAD; let rowD = 0; let ok = true;
    for (const t of things) {
      const [w, d] = [t.size[0] * k, t.size[1] * k];
      if (x + w > room.x + room.w - PAD) { x = room.x + PAD; z += rowD + PAD * k; rowD = 0; }
      if (z + d > room.z + room.d - PAD || w > room.w - 2 * PAD) { ok = false; break; }
      out.push({ ...t, x: x + w / 2, z: z + d / 2, w, d, h: t.size[2] * Math.max(k, 0.6) });
      x += w + PAD * k; rowD = Math.max(rowD, d);
    }
    if (ok) return out;
  }
  return things.map((t) => ({ ...t, x: room.x + room.w / 2, z: room.z + room.d / 2, w: t.size[0] * 0.3, d: t.size[1] * 0.3, h: t.size[2] * 0.5 }));
}

/** Racks in pods (two rows facing a cold aisle) at the hall's design positions, centred in the hall. */
function packHall(room, racks, positions, others) {
  const RW = 0.6; const RD = 1.2; const COLD = 1.2; const HOT = 1.8;
  const n = Math.max(positions, racks.length);
  const perRow = n <= 56 ? Math.max(4, Math.ceil(n / 4)) : 14;
  let rowsN = Math.ceil(n / perRow); if (rowsN % 2) rowsN += 1;
  const pods = rowsN / 2;
  const blockW = perRow * RW; const blockD = pods * (2 * RD + COLD) + (pods - 1) * HOT;
  const x0 = room.x + (room.w - blockW) / 2; const z0 = room.z + (room.d - blockD) / 2;
  const slots = [];
  for (let p = 0; p < pods; p++) {
    const pz = z0 + p * (2 * RD + COLD + HOT);
    for (const [row, zc, faceCold] of [[2 * p, pz + RD / 2, 1], [2 * p + 1, pz + RD + COLD + RD / 2, -1]]) {
      for (let i = 0; i < perRow; i++) slots.push({ row, x: x0 + RW * (i + 0.5), z: zc, face: faceCold });
    }
  }
  const items = []; const free = [];
  slots.slice(0, n).forEach((s, i) => {
    const base = { x: s.x, z: s.z, w: RW, d: RD, h: 2.2, row: s.row };
    if (i < racks.length) items.push({ ...racks[i], ...base });
    else free.push(base);
  });
  const aisles = Array.from({ length: pods }, (_, p) => ({ x: x0 + blockW / 2, z: z0 + p * (2 * RD + COLD + HOT) + RD + COLD / 2, w: blockW, d: COLD + 2 * RD, h: 2.4 }));

  // CRAHs along the two long walls, CDUs along the left wall, the rest along the right wall
  const crah = others.filter((o) => o.kind === 'crah'); const cdu = others.filter((o) => o.kind === 'cdu');
  const busway = others.filter((o) => o.kind === 'busway');
  const rest = others.filter((o) => !['crah', 'cdu', 'busway', 'containment'].includes(o.kind));
  const half = Math.ceil(crah.length / 2);
  crah.forEach((c, i) => {
    const top = i < half; const k = top ? i : i - half; const m = top ? half : crah.length - half;
    items.push({ ...c, x: room.x + (room.w * (k + 1)) / (m + 1), z: top ? room.z + 0.9 : room.z + room.d - 0.9, w: c.size[0], d: c.size[1], h: c.size[2] });
  });
  cdu.forEach((c, i) => items.push({ ...c, x: room.x + 1.0, z: room.z + (room.d * (i + 1)) / (cdu.length + 1), w: c.size[1], d: c.size[0], h: c.size[2] }));
  rest.forEach((c, i) => items.push({ ...c, x: room.x + room.w - 0.8, z: room.z + (room.d * (i + 1)) / (rest.length + 1), w: c.size[1], d: c.size[0], h: c.size[2] }));
  busway.forEach((b, i) => {
    const s = slots.find((q) => q.row === i % rowsN);
    if (s) items.push({ ...b, x: x0 + blockW / 2, z: s.z, y: 2.6, w: blockW, d: 0.3, h: 0.25 });
  });
  return { items, free, aisles: others.some((o) => o.kind === 'containment') ? aisles : [] };
}

/** The extent of a handover's placement grid, in whole metres: the building footprint. */
export function extentOf(rows) {
  const pts = (rows.Coordinate ?? []).map((c) => [Number(c.CoordinateXAxis), Number(c.CoordinateYAxis)]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (!pts.length) return FOOTPRINT;
  return { w: Math.ceil(Math.max(...pts.map((q) => q[0])) / 1000), d: Math.ceil(Math.max(...pts.map((q) => q[1])) / 1000) };
}

/**
 * Lay out any handover building. `floors` (optional) is a list of { name, description, spaces:
 * [{ name, category, area_m2, placed }] }; by default it comes from the Floor and Space sheets,
 * a space being placed when its floor exists. `halls` maps a data hall's name to its design
 * (design_racks): racks in a hall stand in pods. Boarding bridges stand outside the building on
 * the airside edge, in line with their gate.
 */
export function layoutBuilding(rows, { floors: given, halls = {}, footprint } = {}) {
  const { w: W, d: D } = footprint ?? extentOf(rows);
  const typeCat = Object.fromEntries(rows.Type.map((t) => [str(t.Name), str(t.Category)]));
  const floorRows = Object.fromEntries(rows.Floor.map((f) => [str(f.Name), f]));
  const floorList = given ?? [...rows.Floor].sort((x, y) => Number(x.Elevation) - Number(y.Elevation)).map((f) => ({
    name: str(f.Name), description: str(f.Description),
    spaces: rows.Space.filter((sp) => str(sp.FloorName) === str(f.Name)).map((sp) => ({ name: str(sp.Name), category: str(sp.Category), area_m2: Number(sp.NetArea), placed: true })),
  }));
  const bySpace = {};
  for (const c of rows.Component) {
    const cat = typeCat[str(c.TypeName)];
    if (!cat) continue;                                   // no type record: not in the twin
    const spec = CATEGORY[cat] ?? DEFAULT;
    if (!spec.kind) continue;                             // rack PDUs sit inside their rack
    (bySpace[str(c.Space)] ??= []).push({ id: str(c.Name), category: cat, kind: spec.kind, size: spec.size,
      installed: str(c.InstallationDate).slice(0, 10), warranty: str(c.WarrantyStartDate).slice(0, 10), serial: str(c.SerialNumber) });
  }
  const floors = []; const rooms = []; const items = []; const free = []; const aisles = [];
  floorList.forEach((f, idx) => {
    const fr = floorRows[f.name] ?? {};
    floors.push({ name: f.name, index: idx, description: f.description, elevation: Number(fr.Elevation ?? 0) / 1000, height: Number(fr.Height ?? 4000) / 1000 });
    const spaces = f.spaces.filter((sp) => sp.placed).map((sp) => ({ name: sp.name, category: sp.category, area: sp.area_m2 || 50, hall: !!halls[sp.name] }));
    for (const r of packFloor(spaces, W, D)) {
      const room = { ...r, floor: f.name };
      rooms.push(room);
      const things = (bySpace[r.name] ?? []).sort((x, y) => x.id.localeCompare(y.id));
      const at = (i) => ({ ...i, floor: f.name, room: r.name });
      if (halls[r.name]) {
        const racks = things.filter((t) => t.kind === 'rack');
        const h = packHall(room, racks, halls[r.name].design_racks ?? racks.length, things.filter((t) => t.kind !== 'rack'));
        items.push(...h.items.map(at)); free.push(...h.free.map(at)); aisles.push(...h.aisles.map(at));
      } else {
        const bridges = things.filter((t) => t.kind === 'bridge');
        bridges.forEach((b, i) => items.push(at({ ...b, outside: true, x: r.x + (r.w * (i + 1)) / (bridges.length + 1), z: D + b.size[1] / 2 + 0.5, w: b.size[0], d: b.size[1], h: b.size[2] })));
        const sized = things.filter((t) => t.kind !== 'bridge' && t.size[0] > 0).sort((x, y) => y.size[0] * y.size[1] - x.size[0] * x.size[1]);
        items.push(...packRoom(room, sized).map(at));
      }
    }
  });
  return { footprint: { w: W, d: D }, floors, rooms, items, free, aisles };
}

/** DC-01: the Command Centre twin's floors and halls, in the data centre's footprint. */
export function layoutTwin(rows, twin) {
  return layoutBuilding(rows, { floors: twin.floors, halls: Object.fromEntries(twin.halls.map((h) => [h.name, h])), footprint: FOOTPRINT });
}
