'use client';
// Enterprise Asset Intelligence, the portfolio lens: every site and asset class, shallower
// per asset but far wider, quarters to years. What the graph holds from connected sources
// (IBM Maximo, handover documents, the live feed). A data centre is one facility in it.
// SYNTHETIC data throughout. All costs INR.
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Building2, Plane, Server, ArrowRight, Database, AlertTriangle, ChevronRight, ChevronDown, Package, Boxes, Activity, Wrench, CircleAlert, Warehouse } from 'lucide-react';
import { useDemoGraph, inr, fmt } from '@/lib/eaiq/use-demo-graph';
import Readiness from '@/components/eaiq/sources/Readiness';
import DocumentsView from '@/components/eaiq/sources/DocumentsView';
import MaximoConnector, { CreateWorkOrder } from './MaximoConnector';
import dynamic from 'next/dynamic';
import { layoutBuilding } from '@/lib/eaiq/twin-layout';

const Twin3D = dynamic(() => import('@/components/eaiq/cc/Twin3D'), { ssr: false, loading: () => <div className="h-[570px] animate-pulse rounded-2xl bg-[#0D1A33]" /> });
const PIER_LEGEND = [
  { title: 'Units', items: [['#F97316', 'baggage handling'], ['#A78BFA', 'escalator, lift, travelator'], ['#CBD5E1', 'boarding bridge'], ['#22D3EE', 'flight information display'], ['#3B82F6', 'HVAC and pumps'], ['#E0A100', 'power'], ['#38BDF8', 'comms room cooling'], ['#64748B', 'equipment rack']] },
  { title: 'Handover data', items: [['#FBBF24', 'unit with a data problem', true]] },
];

/** Terminal 2 Pier B in 3D, from its handover: the only part of the airport estate with geometry. */
function PierTwin({ pierb }) {
  const layout = useMemo(() => layoutBuilding(pierb.rows), [pierb]);
  const flags = useMemo(() => {
    const m = new Map();
    for (const p of pierb.res.problems) if (p.row) m.set(p.row, m.has(p.row) ? `${m.get(p.row)}; ${p.problem}` : p.problem);
    return m;
  }, [pierb]);
  const drawn = new Set(layout.items.map((i) => i.id));
  const flaggedDrawn = [...flags.keys()].filter((k) => drawn.has(k)).length;
  const notDrawn = pierb.rows.Space.filter((sp) => !layout.floors.some((f) => f.name === String(sp.FloorName).trim())).map((sp) => String(sp.Name).trim());
  return (
    <div id="pier-twin" className="space-y-2">
      <Twin3D layout={layout} title="Digital twin · Terminal 2 Pier B" legend={PIER_LEGEND} unitWord="units" startFloor="B-L02-Departures"
        state={{ flags }} unplaced={notDrawn} />
      <p className="text-[12px] text-[#4B5563]">{fmt(layout.items.length)} units from {pierb.name} in the room the handover records them in; {flaggedDrawn} of them are outlined because their handover record has a problem (hover for which). {flags.size - flaggedDrawn} more problem records name a room or type that does not exist, so they cannot be drawn. The handover's placement points put most units on another floor's elevation, so rooms are laid out by area, not by those points. Maximo holds no geometry for the rest of the estate.</p>
    </div>
  );
}

const card = 'rounded-2xl border border-[#E2E8F0] bg-white p-4';

function Kpi({ label, value, sub, tone = 'text-[#1A1F36]' }) {
  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
      <p className="text-[10.5px] font-bold uppercase tracking-wide text-[#6B7280]">{label}</p>
      <p className={`mt-0.5 text-[22px] font-bold tabular-nums ${tone}`}>{value}</p>
      {sub && <p className="text-[11.5px] text-[#6B7280]">{sub}</p>}
    </div>
  );
}

function NotConnected({ what }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-[#C9CFD8] bg-white px-4 py-3 text-[12.5px] text-[#4B5563]">
      <span className="flex items-center gap-2"><Database size={16} className="text-[#9CA3AF]" aria-hidden />No asset register is connected, so {what}.</span>
      <Link href="/eai/integration-hub" className="flex items-center gap-1 font-semibold text-[#00338D]">Integration Hub <ArrowRight size={13} /></Link>
    </div>
  );
}

function Bars({ rows, value, label, max, color = '#00338D', right }) {
  const m = max ?? Math.max(1, ...rows.map(value));
  return (
    <div className="space-y-1">{rows.map((r) => (
      <div key={label(r)} className="grid grid-cols-[150px_1fr_auto] items-center gap-2 text-[12px]">
        <span className="truncate">{label(r)}</span>
        <span className="h-2 rounded-full" style={{ width: `${Math.max(2, (100 * value(r)) / m)}%`, background: color }} />
        <span className="text-right tabular-nums text-[#374151]">{right ? right(r) : fmt(value(r))}</span>
      </div>))}</div>
  );
}

// ------------------------------------------------------------------ Global portfolio
export function EstatePortfolio() {
  const g = useDemoGraph(); const v = g.maximo?.view; const tw = g.twin;
  const findings = g.maximo?.reconciliation.findings.reduce((s, f) => s + (f.count ? 1 : 0), 0);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[18px] font-bold text-[#1A1F36]">Portfolio · all sites, all asset classes</h1>
        <p className="text-[12.5px] text-[#4B5563]">One graph, two lenses. A data centre is one facility here; the Command Centre is where it is run. Horizon: quarters to years.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi label="Facilities" value={v ? v.terminals.length + 1 : 1} sub={v ? '3 terminals and DC-01' : 'DC-01 only; no register connected'} />
        <Kpi label="Assets" value={v ? fmt(v.totals.assets) : '—'} sub={v ? `${v.totals.sites} Maximo sites` : 'Not connected'} />
        <Kpi label="Replacement value" value={v ? inr(v.totals.replace_inr) : '—'} sub={v ? 'Maximo REPLACECOST, INR' : ''} />
        <Kpi label="Open work orders" value={v ? fmt(v.totals.open_wo) : '—'} sub={v ? `${fmt(v.totals.overdue_pm)} PM schedules overdue` : ''} />
        <Kpi label="Data quality findings" value={g.maximo ? findings : '—'} sub={g.maximo ? 'From the Maximo reconciliation' : ''} tone={findings ? 'text-[#B3261E]' : 'text-[#1A1F36]'} />
      </div>
      {!v && <NotConnected what="the terminals and their assets are not in the portfolio" />}
      <div className={card}>
        <h2 className="mb-2 text-[14px] font-bold text-[#1A1F36]">Facilities</h2>
        <table className="w-full text-[12.5px]">
          <thead><tr className="border-b border-[#E2E8F0] text-left text-[10.5px] uppercase tracking-wide text-[#6B7280]"><th className="py-1.5">Facility</th><th>Kind</th><th>Assets</th><th>Replacement value</th><th>Open work</th><th>Past design life</th><th>Twin</th><th /></tr></thead>
          <tbody>
            {(v?.terminals ?? []).map((t) => (
              <tr key={t.id} className="border-b border-[#F0F2F5]"><td className="py-2 font-semibold"><Plane size={13} className="mr-1.5 inline text-[#00338D]" />{t.name} <span className="text-[11px] text-[#6B7280]">{t.id}</span></td>
                <td>Airport terminal</td><td className="tabular-nums">{fmt(t.assets)}</td><td className="tabular-nums">{inr(t.replace_inr)}</td><td className="tabular-nums">{fmt(t.open_wo)}</td><td className="tabular-nums">{fmt(t.past_life)}</td>
                <td className="text-[11.5px] text-[#6B7280]">{t.id === 'EIA-T2' && g.pierb ? 'Pier B geometry' : 'asset data only'}</td>
                <td><Link href={`/eai/real-estate-explorer?site=${t.id}`} className="text-[12px] font-semibold text-[#00338D]">Explore</Link></td></tr>))}
            <tr className="bg-[#F8FAFC]"><td className="py-2 font-semibold"><Server size={13} className="mr-1.5 inline text-[#00338D]" />DC-01 Data Hall Building</td>
              <td>Data centre</td><td className="tabular-nums">{tw ? fmt(g.dc01.res.graph.node_types.Asset + g.dc01.res.graph.node_types.Rack) : '—'}</td><td className="text-[11.5px] text-[#6B7280]">{tw ? 'handover carries no costs' : '—'}</td><td>—</td><td>—</td>
              <td className="text-[11.5px]">{tw ? <span className="font-semibold text-[#00857A]">{tw.halls.length} halls, {tw.racks.placed} racks</span> : <span className="text-[#B26B00]">not built</span>}</td>
              <td><Link href="/command-center?facility=DC-01" className="flex items-center gap-1 text-[12px] font-bold text-[#00338D]">Command Centre <ArrowRight size={12} /></Link></td></tr>
          </tbody>
        </table>
      </div>
      {v && (
        <div className="grid gap-4 xl:grid-cols-2">
          <div className={card}><h2 className="mb-2 text-[14px] font-bold text-[#1A1F36]">Assets by class group</h2>
            <Bars rows={v.classes.slice(0, 12)} value={(c) => c.assets} label={(c) => c.group} /></div>
          <div className={card}><h2 className="mb-2 text-[14px] font-bold text-[#1A1F36]">Replacement value by class group</h2>
            <Bars rows={[...v.classes].sort((a, b) => b.replace_inr - a.replace_inr).slice(0, 12)} value={(c) => c.replace_inr} label={(c) => c.group} right={(c) => inr(c.replace_inr)} color="#0091DA" /></div>
        </div>)}
    </div>
  );
}

// ------------------------------------------------------------------ Real estate explorer
function LocNode({ n, kids, depth, open, toggle }) {
  const ch = kids[n.id] ?? []; const isOpen = open.has(n.id);
  return (
    <div>
      <button type="button" onClick={() => ch.length && toggle(n.id)} className="flex w-full items-center gap-1.5 rounded-md px-1 py-0.5 text-left text-[12px] hover:bg-[#F0F4FA]" style={{ paddingLeft: depth * 14 }}>
        {ch.length ? (isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />) : <span className="w-3" />}
        <span className={n.status === 'DECOMMISSIONED' ? 'text-[#B3261E] line-through' : 'text-[#1A1F36]'}>{n.name}</span>
        <span className="text-[10.5px] text-[#6B7280]">{n.type}</span>
        {n.assets > 0 && <span className="ml-auto text-[10.5px] tabular-nums text-[#4B5563]">{n.assets} assets</span>}
      </button>
      {isOpen && ch.map((c) => <LocNode key={c.id} n={c} kids={kids} depth={depth + 1} open={open} toggle={toggle} />)}
    </div>
  );
}

export function EstateExplorer() {
  const g = useDemoGraph(); const v = g.maximo?.view; const tw = g.twin;
  const [open, setOpen] = useState(new Set(['EIA', 'EIA-T2']));
  const kids = useMemo(() => {
    const k = {};
    for (const l of v?.locations ?? []) if (l.parent) (k[l.parent] ??= []).push(l);
    return k;
  }, [v]);
  const toggle = (id) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const root = v?.locations.find((l) => !l.parent);
  return (
    <div className="space-y-4">
      <div><h1 className="text-[18px] font-bold text-[#1A1F36]">Real estate explorer · nested locations</h1>
        <p className="text-[12.5px] text-[#4B5563]">Site, terminal, pier, level, room and storeroom, as Maximo nests them. An asset references its current location and can move. The data centre is one facility in the portfolio: open it to run it in the Command Centre.</p></div>
      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <div className={card}>
          <h2 className="mb-2 flex items-center gap-2 text-[14px] font-bold text-[#1A1F36]"><Plane size={15} className="text-[#00338D]" />International Airport</h2>
          {root ? <LocNode n={root} kids={kids} depth={0} open={open} toggle={toggle} /> : <NotConnected what="the airport's locations are unknown" />}
          {v && <p className="mt-2 text-[11.5px] text-[#6B7280]">{fmt(v.totals.locations)} locations. Struck through: decommissioned, yet {g.maximo.reconciliation.findings.find((f) => f.id === 'M02').count} assets are still recorded in them.</p>}
        </div>
        <div className="space-y-4">
          <Link href="/command-center?facility=DC-01" className="block rounded-2xl border-2 border-[#00338D]/30 bg-white p-4 hover:shadow-md">
            <p className="flex items-center gap-2 text-[14px] font-bold text-[#1A1F36]"><Server size={16} className="text-[#00338D]" />DC-01 Data Hall Building <ArrowRight size={14} className="ml-auto text-[#00338D]" /></p>
            <p className="text-[12px] text-[#4B5563]">Data centre · one facility in this portfolio</p>
            <p className="mt-2 text-[12.5px]">{tw ? <>{tw.floors.length} floors, {tw.halls.length} halls, {tw.racks.placed} racks in the twin. <b className="text-[#00338D]">Open in the Command Centre</b> for live operations.</> : <>No twin yet: its handover has not been loaded. <b className="text-[#00338D]">Open in the Command Centre</b> to see what is missing.</>}</p>
          </Link>
          <div className={card}>
            <h2 className="mb-1 text-[14px] font-bold text-[#1A1F36]">Terminal 2 Pier B handover</h2>
            {g.pierb ? (
              <p className="text-[12.5px] text-[#4B5563]">{g.pierb.res.graph.node_types.Location} locations with floor areas and {g.pierb.res.sheets.Coordinate.mapped} placements from {g.pierb.name}. The only part of the estate with geometry.</p>
            ) : <p className="text-[12.5px] text-[#4B5563]">Not loaded. Maximo holds no geometry, so no pier can be drawn. <Link href="/eai/integration-hub#documents" className="font-semibold text-[#00338D]">Load it under Documents</Link>.</p>}
          </div>
        </div>
      </div>
      {g.pierb ? <PierTwin pierb={g.pierb} /> : (
        <div className="rounded-2xl border border-dashed border-[#C9CFD8] bg-white p-6 text-center text-[12.5px] text-[#6B7280]">
          No digital twin for the airport yet: Maximo has assets and locations but no geometry. Load the Terminal 2 Pier B handover under <Link href="/eai/integration-hub#documents" className="font-semibold text-[#00338D]">Documents</Link> to build one for the pier.
        </div>)}
    </div>
  );
}

// ------------------------------------------------------------------ Asset lifecycle
function useHistory(frame, points) {
  const h = useRef({}); const [, bump] = useState(0);
  useEffect(() => {
    if (!frame) { h.current = {}; return; }
    for (const r of frame.readings) if (points.includes(r.point)) {
      let a = (h.current[r.point] ??= []);
      if (a.length && frame.t < a.at(-1).t) a = h.current[r.point] = [];   // the replay was skipped back: start the line again
      if (!a.length || a.at(-1).t !== frame.t) a.push({ t: frame.t, v: r.value }); if (a.length > 160) a.shift();
    }
    bump((x) => x + 1);
  }, [frame]);
  return h.current;
}

function Line({ values, warn, alarm, unit, label }) {
  const w = 260; const hgt = 54;
  if (!values.length) return <p className="text-[12px] text-[#9CA3AF]">{label}: no readings yet</p>;
  const lo = Math.min(...values, warn * 0.5); const hi = Math.max(...values, alarm * 1.05);
  const y = (v) => hgt - ((v - lo) / (hi - lo)) * hgt;
  const last = values.at(-1); const col = last >= alarm ? '#B3261E' : last >= warn ? '#B26B00' : '#00857A';
  return (
    <div><p className="flex justify-between text-[12px]"><span>{label}</span><b style={{ color: col }}>{last.toFixed(1)} {unit === 'degC' ? '°C' : unit}</b></p>
      <svg width={w} height={hgt} className="w-full" viewBox={`0 0 ${w} ${hgt}`} preserveAspectRatio="none" aria-hidden>
        <line x1="0" x2={w} y1={y(warn)} y2={y(warn)} stroke="#E0A100" strokeDasharray="4 3" /><line x1="0" x2={w} y1={y(alarm)} y2={y(alarm)} stroke="#B3261E" strokeDasharray="4 3" />
        <path d={values.map((v, i) => `${i ? 'L' : 'M'}${(i / Math.max(1, values.length - 1)) * w},${y(v)}`).join(' ')} fill="none" stroke={col} strokeWidth="2" />
      </svg></div>
  );
}

export function EstateLifecycle() {
  const g = useDemoGraph(); const v = g.maximo?.view;
  const [wo, setWo] = useState(null);
  const hist = useHistory(g.frame, ['ESC-01-VIB', 'ESC-01-BRG-T']);
  const pts = Object.fromEntries((g.points ?? []).map((p) => [p.point, p]));
  const escEvents = g.events.filter((e) => e.surface === 'eai' && e.assets?.includes('A100921'));
  const proposal = escEvents.find((e) => e.level === 'action');
  const maxYear = v ? Math.max(...v.install_years.map((y) => y.assets)) : 1;
  return (
    <div className="space-y-4">
      <div><h1 className="text-[18px] font-bold text-[#1A1F36]">Asset lifecycle · every class, every site</h1>
        <p className="text-[12.5px] text-[#4B5563]">Install dates, design life, failure history and replacement value from IBM Maximo. An escalator and a chiller sit in one classification tree with the data centre’s CRAHs and UPS.</p></div>
      {!v ? <NotConnected what="there is no lifecycle to show" /> : (<>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label="Assets" value={fmt(v.totals.assets)} sub={`${fmt(v.classes.length)} class groups`} />
          <Kpi label="Past design life" value={fmt(v.totals.past_life)} sub="Install date plus design life by class (proposed table)" tone="text-[#B3261E]" />
          <Kpi label="Replacement value" value={inr(v.totals.replace_inr)} sub="Maximo REPLACECOST" />
          <Kpi label="Install dates in the future" value={fmt(g.maximo.reconciliation.findings.find((f) => f.id === 'M06').count)} sub="Lifecycle dates wrong before they start" tone="text-[#B3261E]" />
        </div>
        {g.live.owner === 'eai' && (
          <div className="rounded-2xl border-2 border-[#E0A100]/40 bg-white p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="flex items-center gap-2 text-[14px] font-bold text-[#1A1F36]"><Activity size={15} className="text-[#00338D]" />Live condition · Escalator 1 (EIA01 / A100921), Terminal 1 Pier B</h2>
              <span className="text-[11.5px] text-[#6B7280]">{g.live.started ? (g.live.paused ? 'paused' : 'over SSE') : 'starts at step 4'}</span>
            </div>
            <div className="mt-2 grid gap-4 md:grid-cols-2">
              <Line values={(hist['ESC-01-VIB'] ?? []).map((x) => x.v)} warn={pts['ESC-01-VIB']?.warn ?? 4.5} alarm={pts['ESC-01-VIB']?.alarm ?? 7.1} unit="mm/s" label="Vibration" />
              <Line values={(hist['ESC-01-BRG-T'] ?? []).map((x) => x.v)} warn={pts['ESC-01-BRG-T']?.warn ?? 72} alarm={pts['ESC-01-BRG-T']?.alarm ?? 85} unit="degC" label="Bearing temperature" />
            </div>
            {escEvents.filter((e) => e.narrative).slice(0, 1).map((e) => <p key={e.t} className="mt-2 rounded-lg bg-[#FDECEA] px-3 py-2 text-[12.5px] text-[#8C1D18]"><CircleAlert size={13} className="mr-1 inline" /><b>{e.message}.</b> {e.narrative}</p>)}
            {proposal && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#E8F1FB] px-3 py-2 text-[12.5px] text-[#00338D]">
                <span><Wrench size={13} className="mr-1 inline" />{proposal.message}. Spares on hand are in Supply Chain.</span>
                <button type="button" onClick={() => setWo({ siteid: 'EIA01', assetnum: 'A100921', label: 'Escalator 1', jpnum: 'JP-ESC-M', priority: 1, description: 'Bearing wear on Escalator 1: vibration and bearing temperature in alarm together. Inspect and replace bearing per JP-ESC-M.' })}
                  className="rounded-lg bg-[#00338D] px-3 py-1.5 text-[12px] font-semibold text-white">Review and create work order</button>
              </div>)}
          </div>)}
        <div className="grid gap-4 xl:grid-cols-[1fr_1.4fr]">
          <div className={card}><h2 className="mb-2 text-[14px] font-bold text-[#1A1F36]">Install year</h2>
            <div className="flex h-[140px] items-end gap-1">{v.install_years.map((y) => (
              <div key={y.year} className="flex flex-1 flex-col items-center gap-1" title={`${y.year}: ${y.assets} assets`}>
                <span className={`w-full rounded-t ${y.year > '2026' ? 'bg-[#B3261E]' : 'bg-[#0091DA]'}`} style={{ height: `${(110 * y.assets) / maxYear}px` }} />
                <span className="text-[9.5px] text-[#6B7280]">{y.year.slice(2)}</span></div>))}</div>
            <p className="mt-1 text-[11px] text-[#6B7280]">Red: install dates after today.</p></div>
          <div className={card}><h2 className="mb-2 text-[14px] font-bold text-[#1A1F36]">Replace or renew: least life left, most faults</h2>
            <div className="max-h-[260px] overflow-y-auto"><table className="w-full text-[12px]">
              <thead><tr className="sticky top-0 border-b border-[#E2E8F0] bg-white text-left text-[10.5px] uppercase tracking-wide text-[#6B7280]"><th className="py-1">Asset</th><th>Class</th><th>Installed</th><th>Life left</th><th>Faults 12m</th><th>Replace</th></tr></thead>
              <tbody>{v.watch.map((a) => (
                <tr key={a.site + a.assetnum} className="border-b border-[#F0F2F5]"><td className="py-1"><b>{a.assetnum}</b> <span className="text-[#6B7280]">{a.name.split(',')[0]}</span></td><td>{a.kind.replace(/_/g, ' ')}</td><td>{a.installed}</td>
                  <td className={a.remaining_years < 0 ? 'font-bold text-[#B3261E]' : ''}>{a.remaining_years} y</td><td className="tabular-nums">{a.faults_12m}</td><td className="tabular-nums">{inr(a.replace_inr)}</td></tr>))}</tbody>
            </table></div></div>
        </div>
      </>)}
      {wo && <CreateWorkOrder draft={wo} onClose={() => setWo(null)} />}
    </div>
  );
}

// ------------------------------------------------------------------ Supply chain (inventory)
export function EstateSupply() {
  const g = useDemoGraph(); const v = g.maximo?.view; const inv = v?.inventory;
  return (
    <div className="space-y-4">
      <div><h1 className="text-[18px] font-bold text-[#1A1F36]">Supply chain · stock, storerooms and reorder</h1>
        <p className="text-[12.5px] text-[#4B5563]">An item is a stocked thing with a balance, a storeroom, a reorder point and a unit cost. It is never an asset: toilet tissue has no lifecycle, an escalator has no reorder point.</p></div>
      {!v ? <NotConnected what="there is no stock position" /> : (<>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label="Items" value={fmt(v.totals.items)} sub={`${inv.consumables.length} consumables, the rest spares`} />
          <Kpi label="Stock lines" value={fmt(v.totals.stock_lines)} sub={`${v.totals.storerooms} storerooms`} />
          <Kpi label="Below reorder point" value={fmt(v.totals.below_reorder)} sub="Current balance below the reorder point" tone="text-[#B3261E]" />
          <Kpi label="Stock value" value={inr(v.totals.stock_value_inr)} sub="Balance × average cost, INR" />
        </div>
        <div className="grid gap-4 xl:grid-cols-[1fr_1.4fr]">
          <div className={card}><h2 className="mb-2 flex items-center gap-2 text-[14px] font-bold text-[#1A1F36]"><Warehouse size={15} className="text-[#00338D]" />Storerooms</h2>
            <table className="w-full text-[12px]"><thead><tr className="border-b border-[#E2E8F0] text-left text-[10.5px] uppercase tracking-wide text-[#6B7280]"><th className="py-1">Storeroom</th><th>Lines</th><th>Below</th><th>At zero</th><th>Value</th></tr></thead>
              <tbody>{inv.stores.map((s) => (
                <tr key={s.id} className="border-b border-[#F0F2F5]"><td className="py-1">{s.name}{s.consumable_lines ? <span className="ml-1 text-[10.5px] text-[#6B7280]">{s.consumable_lines} consumable</span> : null}</td><td className="tabular-nums">{s.lines}</td>
                  <td className={`tabular-nums ${s.below ? 'font-bold text-[#B3261E]' : ''}`}>{s.below}</td><td className="tabular-nums">{s.zero}</td><td className="tabular-nums">{inr(s.value_inr)}</td></tr>))}</tbody></table></div>
          <div className={card}><h2 className="mb-2 flex items-center gap-2 text-[14px] font-bold text-[#1A1F36]"><AlertTriangle size={15} className="text-[#B3261E]" />Should already be on order</h2>
            <div className="max-h-[300px] overflow-y-auto"><table className="w-full text-[12px]">
              <thead><tr className="sticky top-0 border-b border-[#E2E8F0] bg-white text-left text-[10.5px] uppercase tracking-wide text-[#6B7280]"><th className="py-1">Item</th><th>Storeroom</th><th>On hand</th><th>Reorder at</th><th>EOQ</th><th>Unit cost</th></tr></thead>
              <tbody>{inv.below.map((l) => (
                <tr key={l.store + l.itemnum} className="border-b border-[#F0F2F5]"><td className="py-1"><b>{l.itemnum}</b> <span className="text-[#6B7280]">{l.name}</span>{l.consumable && <span className="ml-1 rounded bg-[#F0F2F5] px-1 text-[10px]">consumable</span>}</td>
                  <td>{l.store.replace('EIA-', '')}</td><td className={`tabular-nums ${l.curbal === 0 ? 'font-bold text-[#B3261E]' : ''}`}>{l.curbal}</td><td className="tabular-nums">{l.reorder_point}</td><td className="tabular-nums">{l.eoq}</td><td className="tabular-nums">{inr(l.unit_cost_inr)}</td></tr>))}</tbody>
            </table></div></div>
        </div>
        <div className="grid gap-4 xl:grid-cols-2">
          <div className={card}><h2 className="mb-2 flex items-center gap-2 text-[14px] font-bold text-[#1A1F36]"><Package size={15} className="text-[#00338D]" />Consumables are items</h2>
            <div className="flex flex-wrap gap-1.5">{inv.consumables.map((c) => <span key={c.itemnum} className="rounded-md border border-[#E2E8F0] px-2 py-0.5 text-[11.5px]">{c.name}</span>)}</div>
            <p className="mt-2 text-[11.5px] text-[#6B7280]">Washroom and cleaning lines, PPE and tags. Stock control, not asset management: none of them is an Asset in the graph.</p></div>
          <div className={card}><h2 className="mb-2 flex items-center gap-2 text-[14px] font-bold text-[#1A1F36]"><Boxes size={15} className="text-[#00338D]" />Most issued to work orders</h2>
            <Bars rows={inv.top_issued} value={(r) => r.inr} label={(r) => r.name} right={(r) => inr(r.inr)} color="#0091DA" /></div>
        </div>
      </>)}
    </div>
  );
}

// ------------------------------------------------------------------ Integration hub (sources)
export function EstateSources() {
  return (
    <div className="space-y-4">
      <div><h1 className="text-[18px] font-bold text-[#1A1F36]">Where this lens’s knowledge comes from</h1>
        <p className="text-[12.5px] text-[#4B5563]">Connections and documents for the estate. The readiness position spans both: asset records alone are not a twin.</p></div>
      <Readiness scope="estate" title="Readiness position · airport estate" />
      <MaximoConnector />
      <div id="documents"><DocumentsView kind="pierb" /></div>
    </div>
  );
}
