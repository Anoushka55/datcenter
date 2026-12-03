'use client';
// The Command Centre's facility lens on DC-01: one data centre, deep and live. Built from
// the DC01 handover (COBie, SYNTHETIC) and whatever the graph joins to it. Data centre only.
// The Command Centre never shows an upload box: what is missing appears as coverage and
// freshness indicators that link to where the knowledge comes from (Integrations).
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Building2, Layers, Server, Snowflake, Zap, AlertTriangle, Clock3, ArrowRight, Activity, Network, CircleAlert, CheckCircle2, ThermometerSun, ChevronRight } from 'lucide-react';
import { useDemoGraph, fmt } from '@/lib/eaiq/use-demo-graph';
import { demoStore } from '@/lib/eaiq/demo-store';
import { impactOf, INLET_LIMIT_C } from '@/lib/eaiq/dc-twin';
import { BINDINGS } from '@/lib/eaiq/telemetry';
import { layoutTwin } from '@/lib/eaiq/twin-layout';
import dynamic from 'next/dynamic';

const Twin3D = dynamic(() => import('./Twin3D'), { ssr: false, loading: () => <div className="h-[570px] animate-pulse rounded-2xl bg-[#0D1A33]" /> });

const TONE = { gap: 'border-[#E0A100]/40 bg-[#FFF8EB] text-[#7A4B00]', stale: 'border-[#E0A100]/40 bg-[#FFF8EB] text-[#7A4B00]', fresh: 'border-[#00857A]/30 bg-[#E9F7F6] text-[#00574F]' };
const CC_POINTS = Object.entries(BINDINGS).filter(([, b]) => b.surface === 'cc');
const IMPACT_CHOICES = ['DC01-CRAH-001', 'DC01-CH-001', 'DC01-UPS-001', 'DC01-PDU-001', 'DC01-TX-001'];

function Tile({ icon: Icon, label, value, sub, tone = 'text-[#1A1F36]', empty }) {
  return (
    <div className={`rounded-xl border bg-white px-4 py-3 ${empty ? 'border-dashed border-[#C9CFD8]' : 'border-[#E3E8EF]'}`}>
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#6B7280]"><Icon size={13} aria-hidden />{label}</p>
      <p className={`mt-1 text-[22px] font-bold tabular-nums ${empty ? 'text-[#9CA3AF]' : tone}`}>{value}</p>
      <p className="mt-0.5 text-[11.5px] leading-snug text-[#6B7280]">{sub}</p>
    </div>
  );
}

function Coverage({ items }) {
  return (
    <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
      {items.map((c) => (
        <Link key={c.id + c.title} href={c.href ?? '/integrations?view=documents'} className={`group flex items-start gap-2 rounded-xl border px-3 py-2 text-[12.5px] transition-shadow hover:shadow ${TONE[c.tone] ?? TONE.gap}`}>
          {c.tone === 'stale' ? <Clock3 size={14} className="mt-0.5 flex-shrink-0" aria-hidden /> : c.tone === 'fresh' ? <CheckCircle2 size={14} className="mt-0.5 flex-shrink-0" aria-hidden /> : <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" aria-hidden />}
          <span className="min-w-0 flex-1"><b className="font-semibold">{c.title}</b><span className="block opacity-85">{c.detail}</span></span>
          <ArrowRight size={13} className="mt-0.5 flex-shrink-0 opacity-50 group-hover:opacity-100" aria-hidden />
        </Link>))}
    </div>
  );
}

function Chain({ title, icon: Icon, levels, tail }) {
  return (
    <div className="rounded-2xl border border-[#E3E8EF] bg-white p-4">
      <h3 className="mb-3 flex items-center gap-2 text-[13px] font-bold text-[#1A1F36]"><Icon size={15} className="text-[#00338D]" aria-hidden />{title}</h3>
      <div className="flex flex-wrap items-stretch gap-1.5">
        {levels.filter((l) => l.count).map((l, i) => (
          <div key={l.kind} className="flex items-center gap-1.5">
            {i > 0 && <ChevronRight size={14} className="text-[#9CA3AF]" aria-hidden />}
            <div className="min-w-[92px] rounded-lg border border-[#E3E8EF] bg-[#F8FAFC] px-2.5 py-1.5" title={i > 0 ? `${l.fed} of ${l.count} have a recorded feed from the level before` : ''}>
              <p className="text-[11px] text-[#6B7280]">{l.label}</p>
              <p className="text-[16px] font-bold tabular-nums text-[#1A1F36]">{l.count}</p>
              {i > 0 && <p className={`text-[10.5px] ${l.fed < l.count ? 'text-[#B26B00]' : 'text-[#00857A]'}`}>{l.fed} fed</p>}
            </div>
          </div>))}
        {tail && (<div className="flex items-center gap-1.5"><ChevronRight size={14} className="text-[#9CA3AF]" aria-hidden />
          <div className="min-w-[92px] rounded-lg border border-[#00338D]/30 bg-[#F0F4FA] px-2.5 py-1.5"><p className="text-[11px] text-[#6B7280]">{tail.label}</p><p className="text-[16px] font-bold tabular-nums text-[#00338D]">{tail.count}</p><p className="text-[10.5px] text-[#4B5563]">{tail.sub}</p></div></div>)}
      </div>
    </div>
  );
}

function Spark({ values, warn, alarm, unit }) {
  if (!values.length) return <span className="text-[11px] text-[#9CA3AF]">no readings yet</span>;
  const w = 120; const h = 28; const lo = Math.min(...values, warn * 0.7); const hi = Math.max(...values, alarm);
  const y = (v) => h - ((v - lo) / (hi - lo || 1)) * h;
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${(i / Math.max(1, values.length - 1)) * w},${y(v)}`).join(' ');
  const last = values[values.length - 1];
  const col = last >= alarm ? '#B3261E' : last >= warn ? '#B26B00' : '#00857A';
  return (
    <span className="flex items-center gap-2">
      <svg width={w} height={h} aria-hidden><line x1="0" x2={w} y1={y(warn)} y2={y(warn)} stroke="#E0A100" strokeDasharray="3 3" /><line x1="0" x2={w} y1={y(alarm)} y2={y(alarm)} stroke="#B3261E" strokeDasharray="3 3" /><path d={d} fill="none" stroke={col} strokeWidth="1.8" /></svg>
      <b className="w-[64px] text-right tabular-nums" style={{ color: col }}>{last.toFixed(1)} {unit === 'degC' ? '°C' : unit}</b>
    </span>
  );
}

export default function FacilityTwin() {
  const g = useDemoGraph();
  const tw = g.twin;
  const [points, setPoints] = useState(null);
  const [first, setFirst] = useState(null);
  const [hallSel, setHallSel] = useState(null);
  const [impactSel, setImpactSel] = useState(IMPACT_CHOICES[0]);
  const hist = useRef({});
  const [, bump] = useState(0);

  useEffect(() => { fetch('/api/eaiq/telemetry/points').then((r) => r.json()).then((d) => { setPoints(d.points); setFirst(d.first); }); }, []);
  useEffect(() => { if (tw && g.cc.step === 2) demoStore.getState().advance('cc', 3); }, [tw, g.cc.step]);
  useEffect(() => {
    if (!g.frame) { hist.current = {}; return; }
    for (const r of g.frame.readings) {
      let a = (hist.current[r.point] ??= []);
      if (a.length && g.frame.t < a.at(-1).t) a = hist.current[r.point] = [];   // skipped back: start the line again
      if (!a.length || a.at(-1).t !== g.frame.t) a.push({ t: g.frame.t, v: r.value }); if (a.length > 120) a.shift();
    }
    bump((x) => x + 1);
  }, [g.frame]);

  const reading = (p) => g.frame?.readings.find((r) => r.point === p)?.value ?? first?.readings.find((r) => r.point === p)?.value;
  const pt = (p) => points?.find((x) => x.point === p);
  const crahEvent = g.events.find((e) => e.surface === 'cc' && e.level === 'critical' && e.targets?.includes('DC01-CRAH-001'));
  const impact = useMemo(() => (g.G ? impactOf(g.G, `AST-${impactSel}`) : null), [g.G, impactSel]);
  const crahImpact = useMemo(() => (g.G ? impactOf(g.G, 'AST-DC01-CRAH-001') : null), [g.G]);
  const layout = useMemo(() => (tw && g.dc01 ? layoutTwin(g.dc01.rows, tw) : null), [tw, g.dc01]);

  if (!tw) {
    return (
      <div className="space-y-4 px-5 py-5">
        <Header />
        <Coverage items={[
          { id: 'no-handover', tone: 'gap', title: 'No handover loaded for DC-01', detail: 'No spaces, no halls, no power or cooling chain. The Command Centre has no geometry to place anything on.' },
          { id: 'cmdb-pending', tone: 'gap', title: `${g.cmdb.pending.length} servers in the CMDB name racks the graph cannot place`, detail: `${g.cmdb.pending.map((p) => p.rack).join(', ')}: the racks are not in the graph yet.`, href: '/integrations?view=connectors' },
          { id: 'no-live', tone: 'gap', title: 'No live points bound', detail: 'Telemetry cannot attach to assets the twin does not hold.', href: '/integrations?view=connectors' },
        ]} />
        <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
          <Tile icon={Building2} label="Halls placed" value="—" sub="Needs spaces and floors" empty />
          <Tile icon={Server} label="Racks placed" value="—" sub="Needs located racks" empty />
          <Tile icon={Layers} label="Capacity headroom" value="—" sub="Needs equipment in located spaces" empty />
          <Tile icon={ThermometerSun} label="Cooling performance" value="—" sub="Needs meters mapped to assets" empty />
          <Tile icon={Network} label="Impact assessment" value="null" sub="CRAH-001 failing reaches no rack, so no service" empty />
        </div>
      </div>
    );
  }

  const hall = tw.halls.find((h) => h.name === hallSel) ?? tw.halls[0];
  const freePositions = tw.halls.reduce((s, h) => s + (h.positions_free ?? 0), 0);
  const tight = [...tw.halls].sort((a, b) => (a.cooling_n1_kw - a.design_kw) - (b.cooling_n1_kw - b.design_kw))[0];
  const inlets = CC_POINTS.filter(([p]) => p.startsWith('RK-')).map(([p]) => reading(p)).filter((v) => v !== undefined);
  const maxInlet = inlets.length ? Math.max(...inlets) : null;
  const unplacedSpaces = new Set(tw.floors.flatMap((f) => f.spaces.filter((s) => !s.placed).map((s) => s.name)));
  const cov = tw.coverage.map((c) => (c.id === 'no-rack-sensing' || c.id === 'chain-age' ? { ...c, href: '/integrations?view=connectors' } : c));

  // what the 3D twin colours: inlet state per rack, BRS racks, the stopped CRAH and the racks it cools
  const impacted = new Set(crahImpact.racks);
  const twinState = { racks: {}, crahDown: new Set(crahEvent ? ['DC01-CRAH-001'] : []) };
  for (const h of tw.halls) for (const r of h.racks) {
    const p = CC_POINTS.find(([, b]) => b.rack === r)?.[0]; const v = p ? reading(p) : undefined; const P = p ? pt(p) : null;
    const level = v === undefined || !P ? null : v >= P.alarm ? 'alarm' : v >= P.warn ? 'warn' : 'ok';
    const brs = !!(g.G && (g.G.inn.get(`RACK-${r}`) ?? []).some((e) => e[1] === 'INSTALLED_IN'));
    twinState.racks[r] = { temp: v, level, brs, impacted: impacted.has(r) };
  }
  twinState.impactedCount = impacted.size;
  twinState.brsAtRisk = [...impacted].filter((r) => twinState.racks[r]?.brs).length;

  return (
    <div className="space-y-4 px-5 py-5 pb-28">
      <Header twin={tw} />
      <Coverage items={cov} />

      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Tile icon={Building2} label="Halls placed" value={`${tw.halls.length} of ${tw.halls.length + tw.halls_unplaced.length}`} sub={tw.halls_unplaced.length ? `${tw.halls_unplaced.map((h) => h.name).join(', ')} sits on a floor never issued` : 'All halls placed'} />
        <Tile icon={Server} label="Racks placed" value={fmt(tw.racks.placed)} sub={`${tw.racks.with_a_path} with an A-side feed path recorded · ${tw.racks.with_b_path} B-side`} />
        <Tile icon={Layers} label="Capacity headroom" value={`${freePositions} positions`} sub={`${tight.label}: ${fmt(tight.cooling_n1_kw)} kW cooling with its largest unit out, against ${fmt(tight.design_kw)} kW design`} tone={tight.cooling_n1_kw < tight.design_kw ? 'text-[#B3261E]' : 'text-[#1A1F36]'} />
        <Tile icon={ThermometerSun} label="Cooling performance" value={maxInlet === null ? '—' : `${maxInlet.toFixed(1)} °C`} sub={maxInlet === null ? 'No reading yet' : `Highest bound rack inlet in Hall L01-01, limit ${INLET_LIMIT_C} °C (A1). ${g.frame ? 'Live' : 'Last reading at binding'}.`} tone={maxInlet >= INLET_LIMIT_C ? 'text-[#B3261E]' : 'text-[#00857A]'} />
        <Tile icon={Network} label="Impact assessment" value={crahImpact.services.length ? crahImpact.services.map((s) => s.name).join(', ') : 'null'} sub={`If DC01-CRAH-001 fails: ${crahImpact.racks.length} racks at risk, ${crahImpact.servers.length} servers, ${crahImpact.services.length} service`} tone="text-[#00338D]" />
      </div>

      {layout && <Twin3D layout={layout} state={twinState} hall={hall.name} onHall={setHallSel} unplaced={tw.halls_unplaced.map((h) => h.name)} />}

      <div className="grid gap-4 xl:grid-cols-[300px_1fr]">
        <div className="rounded-2xl border border-[#E3E8EF] bg-white p-4">
          <h3 className="mb-2 text-[13px] font-bold text-[#1A1F36]">{tw.facility.name}</h3>
          <div className="space-y-3">
            {[...tw.floors].reverse().map((f) => (
              <div key={f.name}>
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">{f.name}</p>
                <p className="mb-1 text-[11px] text-[#9CA3AF]">{f.description}</p>
                <div className="flex flex-wrap gap-1">
                  {f.spaces.map((s) => (
                    <button key={s.name} type="button" disabled={!s.hall} onClick={() => setHallSel(s.name)}
                      title={s.placed ? `${s.category}, ${s.area_m2} m²` : 'Not placed: its floor was never issued'}
                      className={`rounded-md border px-1.5 py-0.5 text-[10.5px] ${!s.placed ? 'border-dashed border-[#B3261E]/50 text-[#B3261E] line-through' : s.hall ? (hall.name === s.name ? 'border-[#00338D] bg-[#00338D] font-bold text-white' : 'border-[#00338D]/40 bg-[#F0F4FA] font-semibold text-[#00338D] hover:bg-[#E0E9F7]') : 'border-[#E3E8EF] text-[#6B7280]'}`}>
                      {s.name.replace(/^L0\d-/, '')}
                    </button>))}
                </div>
              </div>))}
          </div>
          {tw.halls_unplaced.map((h) => <p key={h.name} className="mt-3 text-[11px] text-[#6B7280]">{h.name} names floor {h.floor}, which the handover never issued, so it is not placed.</p>)}
        </div>

        <div className="rounded-2xl border border-[#E3E8EF] bg-white p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-[15px] font-bold text-[#1A1F36]">{hall.label}</h3>
            <p className="text-[12px] text-[#6B7280]">Design {fmt(hall.design_kw)} kW IT · {hall.design_racks} positions · supply air {hall.supply_air_c} °C</p>
          </div>
          <div className="mt-3 grid gap-4 lg:grid-cols-[1fr_260px]">
            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">Racks · {hall.racks.length} placed, {hall.positions_free} free</p>
              <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
                {hall.racks.map((r) => {
                  const p = CC_POINTS.find(([, b]) => b.rack === r)?.[0]; const v = p ? reading(p) : undefined; const P = p ? pt(p) : null;
                  const hot = v !== undefined && P && v >= P.alarm ? 'alarm' : v !== undefined && P && v >= P.warn ? 'warn' : null;
                  const svc = g.G && (g.G.inn.get(`RACK-${r}`) ?? []).some((e) => e[1] === 'INSTALLED_IN');
                  return (
                    <div key={r} title={`${r}${svc ? ' · carries Baggage reconciliation servers' : ''}${v !== undefined ? ` · inlet ${v.toFixed(1)} °C` : ' · no inlet sensing'}`}
                      className={`rounded-md border px-1 py-1 text-center text-[10px] leading-tight ${hot === 'alarm' ? 'border-[#B3261E] bg-[#FDECEA] text-[#8C1D18]' : hot === 'warn' ? 'border-[#E0A100] bg-[#FFF4E5] text-[#7A4B00]' : v !== undefined ? 'border-[#00857A]/40 bg-[#E9F7F6] text-[#00574F]' : 'border-[#E3E8EF] bg-[#F8FAFC] text-[#6B7280]'}`}>
                      <span className="block font-semibold">{r.slice(-6)}</span>
                      <span className="block tabular-nums">{v !== undefined ? `${v.toFixed(1)}°` : '·'}</span>
                      {svc && <span className="block text-[8.5px] font-bold text-[#00338D]">BRS</span>}
                    </div>);
                })}
                {Array.from({ length: hall.positions_free ?? 0 }).map((_, i) => <div key={i} className="rounded-md border border-dashed border-[#D8DCE3] py-2 text-center text-[10px] text-[#C0C6D0]">free</div>)}
              </div>
            </div>
            <div className="space-y-3">
              <div>
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">Cooling against design load</p>
                {[['Air (CRAH)', hall.air_kw, '#0091DA'], ['Liquid (CDU)', hall.liquid_kw, '#00338D'], ['With largest unit out', hall.cooling_n1_kw, hall.cooling_n1_kw < hall.design_kw ? '#B3261E' : '#00857A']].map(([t, v, c]) => (
                  <div key={t} className="mb-1.5"><div className="flex justify-between text-[11.5px]"><span>{t}</span><b className="tabular-nums">{fmt(v)} kW</b></div>
                    <div className="relative h-2 rounded-full bg-[#F0F2F5]"><span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, (100 * v) / (hall.design_kw * 1.6))}%`, background: c }} />
                      <span className="absolute -top-0.5 h-3 w-0.5 bg-[#1A1F36]" style={{ left: `${100 / 1.6}%` }} title={`Design ${hall.design_kw} kW`} /></div></div>))}
              </div>
              <div>
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">CRAHs · {hall.crah.length}</p>
                <div className="flex flex-wrap gap-1">{hall.crah.map((c) => {
                  const failed = c === 'DC01-CRAH-001' && crahEvent;
                  return <span key={c} className={`rounded-md border px-1.5 py-0.5 text-[10.5px] ${failed ? 'border-[#B3261E] bg-[#FDECEA] font-bold text-[#8C1D18]' : 'border-[#E3E8EF] text-[#374151]'}`}>{c.slice(5)}{failed ? ' · stopped' : ''}</span>;
                })}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Chain title="Power chain, intake to rack PDU" icon={Zap} levels={tw.power} tail={{ label: 'Racks', count: tw.racks.placed, sub: `${tw.racks.with_a_path} on a fed A side` }} />
        <Chain title="Cooling chain, plant to CRAH and CDU" icon={Snowflake} levels={tw.cooling} tail={{ label: 'Racks cooled', count: tw.racks.placed, sub: 'CRAHs cool their own hall (derived)' }} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
        <div className="rounded-2xl border border-[#E3E8EF] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-[13px] font-bold text-[#1A1F36]"><Network size={15} className="text-[#00338D]" aria-hidden />Impact assessment</h3>
            <select value={impactSel} onChange={(e) => setImpactSel(e.target.value)} aria-label="Asset to fail" className="rounded-lg border border-[#D8DCE3] px-2 py-1 text-[12px]">
              {IMPACT_CHOICES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          {impact && (
            <div className="mt-3 space-y-2 text-[12.5px]">
              <p><span className="text-[#6B7280]">Equipment downstream</span> <b>{impact.downstream.length}</b> {impact.downstream.slice(0, 6).join(', ')}{impact.downstream.length > 6 ? '…' : ''}</p>
              <p><span className="text-[#6B7280]">Racks at risk</span> <b>{impact.racks.length}</b></p>
              <p><span className="text-[#6B7280]">Servers in them (CMDB)</span> <b>{impact.servers.length}</b> {impact.servers.join(', ')}</p>
              <p><span className="text-[#6B7280]">Applications</span> <b>{impact.applications.join(', ') || 'none'}</b></p>
              <p className="rounded-lg bg-[#F0F4FA] px-3 py-2"><span className="text-[#6B7280]">Business services</span> <b className="text-[#00338D]">{impact.services.length ? impact.services.map((s) => `${s.name} (criticality ${s.criticality})`).join(', ') : 'none reached'}</b></p>
              <p className="text-[11.5px] text-[#6B7280]">Traversal: FEEDS, then POWERS_RACK or COOLS_RACK, then INSTALLED_IN, RUNS_ON, PART_OF, DELIVERS. Server placements come from the CMDB. Capacity, ride-through and failover are not modelled.</p>
            </div>)}
        </div>

        <div className="rounded-2xl border border-[#E3E8EF] bg-white p-4">
          <h3 className="flex items-center gap-2 text-[13px] font-bold text-[#1A1F36]"><Activity size={15} className="text-[#00338D]" aria-hidden />Live · Hall L01-01 <span className="text-[11px] font-normal text-[#6B7280]">{g.live.owner === 'cc' && g.live.started ? (g.live.paused ? 'paused' : 'over SSE') : 'starts at step 4; last reading at binding shown'}</span></h3>
          <div className="mt-2 divide-y divide-[#F0F2F5]">
            {CC_POINTS.map(([p, b]) => {
              const P = pt(p); const vals = (hist.current[p] ?? []).map((x) => x.v);
              const v = reading(p);
              return (
                <div key={p} className="flex items-center justify-between gap-2 py-1.5 text-[12px]">
                  <span className="w-[140px]"><b>{b.rack ?? b.component}</b><span className="block text-[10.5px] text-[#6B7280]">{p.includes('SUPPLY') ? 'supply air' : 'rack inlet'}</span></span>
                  {P ? (vals.length ? <Spark values={vals} warn={P.warn} alarm={P.alarm} unit={P.unit} /> : <span className="tabular-nums text-[#374151]">{v?.toFixed(1)} °C <span className="text-[10.5px] text-[#9CA3AF]">warn {P.warn} · alarm {P.alarm}</span></span>) : '…'}
                </div>);
            })}
          </div>
          {crahEvent && (
            <div className="mt-3 rounded-xl border border-[#B3261E]/40 bg-[#FDECEA] p-3 text-[12.5px] text-[#8C1D18]">
              <p className="flex items-center gap-1.5 font-bold"><CircleAlert size={14} aria-hidden />DC01-CRAH-001 has stopped</p>
              <p className="mt-1">Racks it cools: {crahImpact.racks.length}. Servers in them: {crahImpact.servers.length}. Service exposed: <b>{crahImpact.services.map((s) => s.name).join(', ')}</b>.</p>
              {g.events.filter((e) => e.surface === 'cc' && e.narrative).slice(0, 1).map((e) => <p key={e.t} className="mt-1 opacity-90">{e.narrative}</p>)}
            </div>)}
        </div>
      </div>
    </div>
  );
}

function Header({ twin }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">Command Centre · facility lens · data centre only</p>
        <h1 className="text-[20px] font-bold text-[#1A1F36]">{twin ? `${twin.facility.name} · ${twin.facility.site}` : 'DC-01 · Example Campus'}</h1>
        <p className="text-[12.5px] text-[#4B5563]">{twin ? String(twin.facility.description ?? '').replace(/\b(synthetic|dummy|sample)\b[^.]*\.\s*/gi, '') : 'A facility in the portfolio with no twin yet.'} Horizon: now to next week.</p>
      </div>
      <div className="flex items-center gap-2 text-[12px]">
        <Link href="/command-center" className="rounded-lg border border-[#D8DCE3] bg-white px-3 py-1.5 font-semibold text-[#374151] hover:bg-[#F0F2F5]">Portfolio overview</Link>
        <Link href="/eai/real-estate-explorer" className="rounded-lg border border-[#D8DCE3] bg-white px-3 py-1.5 font-semibold text-[#00338D] hover:bg-[#F0F4FA]">DC-01 in Enterprise Asset Intelligence</Link>
      </div>
    </div>
  );
}
