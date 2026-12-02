// lib/eaiq/telemetry.js — the live feed (data/eaiq-pack/telemetry_replay.json,
// SYNTHETIC, deterministic: 240 frames at 5-second intervals, 14 points, 8 events).
//
// A point list says which asset each point belongs to. The replay names Maximo
// assets; the Command Centre is the data centre only, so its points are bound to
// DC01 handover components here. That binding is configuration (what a BMS point
// schedule does), it is declared below, and nothing else is inferred.

/** Replay point -> Command Centre component (DC01) or EAI asset (Maximo, SITEID + ASSETNUM). */
export const BINDINGS = {
  'ESC-01-VIB': { surface: 'eai', site: 'EIA01', assetnum: 'A100921' },
  'ESC-01-BRG-T': { surface: 'eai', site: 'EIA01', assetnum: 'A100921' },
  'AHU-01-DP': { surface: 'eai', site: 'EIA01', assetnum: 'A100001' },
  'CH-01-APPROACH': { surface: 'eai', site: 'EIA01', assetnum: 'A100087' },
  'BC-01-MOTOR-A': { surface: 'eai', site: 'EIA01', assetnum: 'A101061' },
  'BC-02-MOTOR-A': { surface: 'eai', site: 'EIA01', assetnum: 'A101062' },
  'BC-03-MOTOR-A': { surface: 'eai', site: 'EIA01', assetnum: 'A101063' },
  'CRAH-01-SUPPLY-T': { surface: 'cc', component: 'DC01-CRAH-001' },
  'RK-01-INLET-T': { surface: 'cc', rack: 'DC01-RK-001' },
  'RK-02-INLET-T': { surface: 'cc', rack: 'DC01-RK-006' },
  'RK-03-INLET-T': { surface: 'cc', rack: 'DC01-RK-011' },
  'RK-04-INLET-T': { surface: 'cc', rack: 'DC01-RK-016' },
  'RK-05-INLET-T': { surface: 'cc', rack: 'DC01-RK-021' },
  'RK-06-INLET-T': { surface: 'cc', rack: 'DC01-RK-026' },
};

/** The replay's own asset numbers, read through the bindings, for display on the right surface. */
const BY_ASSETNUM = (() => {
  const m = {};
  return (points) => {
    if (m.ready) return m.map;
    m.map = {};
    for (const p of points) m.map[p.asset] = { point: p.point, ...BINDINGS[p.point] };
    m.ready = true; return m.map;
  };
})();

export const label = (b) => b?.component ?? b?.rack ?? (b ? `${b.site}/${b.assetnum}` : '');

/** Which surface an event belongs on, and the assets it concerns as that surface names them. */
export function routeEvent(event, points) {
  const map = BY_ASSETNUM(points);
  const bound = event.assets.map((a) => map[a]).filter(Boolean);
  const surface = bound.some((b) => b.surface === 'cc') ? 'cc' : 'eai';
  const message = bound.reduce((m, b, i) => m.replaceAll(event.assets[i], label(b)), event.message)
    .replace('in the comms room', surface === 'cc' ? 'in DC-01 Data hall 1' : 'in the comms room')
    .replace('cooling loss in comms room', 'cooling loss in DC-01 Data hall 1');
  return { ...event, surface, targets: bound.map(label), message };
}

/** A point's state against its thresholds. */
export function band(point, value) {
  if (value >= point.alarm) return 'alarm';
  if (value >= point.warn) return 'warning';
  return 'normal';
}

/**
 * Telemetry as graph nodes: a Sensor and its Point per bound point, POINT_OF the asset or rack it is bound to
 * (only when that asset or rack is in the graph), and an Alert per event that has fired, RAISED_ON what it concerns.
 * `present` = Set of node ids already in the graph.
 */
export function telemetryGraph(replay, upToTick, present, loadedAt) {
  const N = new Map(); const E = []; const src = 'telemetry:replay (SSE)';
  const n = (id, type, props) => N.set(id, { type, props: { id, origin: 'observed', created_at: loadedAt, source_file: src, loaded_at: loadedAt, ...props } });
  const e = (s, r, d) => E.push([s, r, d, { origin: 'observed', source_file: src, loaded_at: loadedAt }]);
  const target = (b) => (b.surface === 'cc' ? (b.rack ? `RACK-${b.rack}` : `AST-${b.component}`) : `MXA-${b.site}-${b.assetnum}`);
  for (const p of replay.points) {
    const b = BINDINGS[p.point]; const t = target(b);
    if (!present.has(t)) continue;
    n(`SNS-${p.point}`, 'Sensor', { name: p.point, quantity: p.meter.toLowerCase() });
    n(`PT-${p.point}`, 'Point', { name: p.point, unit: p.unit, timeseries_ref: `replay:${p.point}` });
    e(`SNS-${p.point}`, 'EMITS', `PT-${p.point}`); e(`PT-${p.point}`, 'POINT_OF', t);
    e(`SNS-${p.point}`, 'ATTACHED_TO', t);
  }
  const byAsset = Object.fromEntries(replay.points.map((p) => [p.asset, BINDINGS[p.point]]));
  for (const f of replay.frames) {
    if (f.t > upToTick) break;
    (f.events ?? []).forEach((ev, i) => {
      if (ev.level !== 'warning' && ev.level !== 'critical') return;
      const ts = ev.assets.map((a) => byAsset[a]).filter(Boolean).map(target).filter((t) => present.has(t));
      if (!ts.length) return;
      const id = `ALR-T${f.t}-${i}`;
      n(id, 'Alert', { name: ev.message, severity: ev.level, raised_at: `T+${f.offsetSeconds}s` });
      for (const t of ts) e(id, t.startsWith('RACK-') ? 'RAISED_ON_RACK' : 'RAISED_ON_ASSET', t);
    });
  }
  return { nodes: N, edges: E };
}
