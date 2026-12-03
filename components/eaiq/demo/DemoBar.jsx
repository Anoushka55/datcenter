'use client';
// The demo's controls. Each surface runs its own process: the Command Centre's (DC-01 handover,
// the twin, a CRAH failure) and Enterprise Asset Intelligence's (Maximo, readiness and the
// Pier B handover, an escalator bearing). On every screen: a guide
// that says what to do and where, auto-advance once a step's action is done (Go now / Stay
// here), the four steps (click to start any), reset for this process only, the live feed
// (pause, resume, speed) and the question scoreboard.
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { LayoutDashboard, RotateCcw, Pause, Play, ChevronUp, ChevronDown, Radio, AlertTriangle, CircleAlert, Wrench, Info, Loader2, X, ArrowRight, MapPin, CheckCircle2 } from 'lucide-react';
import { demoStore, JOURNEYS, SPEEDS, CC_DC01 } from '@/lib/eaiq/demo-store';
import { bindLive } from '@/lib/eaiq/live-client';
import { useDemoGraph } from '@/lib/eaiq/use-demo-graph';

let booted = false;
function useBoot() {
  useEffect(() => {
    let unbind = () => {};
    (async () => {
      if (!booted) { booted = true; await demoStore.persist.rehydrate(); await demoStore.getState().hydrate(); }
      unbind = bindLive();
    })();
    return () => unbind();
  }, []);
}

const LEVEL = {
  critical: ['bg-[#FDECEA] border-[#B3261E]/40 text-[#8C1D18]', CircleAlert],
  warning: ['bg-[#FFF4E5] border-[#E0A100]/50 text-[#7A4B00]', AlertTriangle],
  action: ['bg-[#E8F1FB] border-[#005EB8]/40 text-[#00338D]', Wrench],
  info: ['bg-white border-[#D8DCE3] text-[#374151]', Info],
};
const clock = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
const DOCS = '/integrations?view=documents';
const HUB = '/eai/integration-hub';

/** What the presenter does at this step of this process, and where. */
function stepOf(g, j) {
  const { step, done } = g[j];
  if (j === 'cc') {
    if (step === 1) return { where: CC_DC01, place: 'Command Centre · DC-01', text: 'Cold. DC-01 is in the portfolio but has no twin: no spaces, no halls, no power or cooling chain, and impact returns nothing.', next: 2 };
    if (step === 2) return g.dc01
      ? { where: DOCS, place: 'Integrations · Documents', text: 'Mapping report: nodes and links created, what did not map and why, which screens now have data.', done: true }
      : { where: DOCS, place: 'Integrations · Documents', text: 'Click “Use COBie_DC01_handover.xlsx”, or drop the workbook on the box.', action: true };
    if (step === 3) return { where: CC_DC01, place: 'Command Centre · DC-01', text: 'The twin is lit: halls and racks placed, headroom computable, impact returns Baggage reconciliation.', next: 4 };
    return done
      ? { where: CC_DC01, place: 'Command Centre · DC-01', text: 'Command Centre story complete. Run it again, or switch to Enterprise Asset Intelligence.', end: true }
      : { where: CC_DC01, place: 'Command Centre · DC-01', text: 'Live: DC01-CRAH-001 stops, rack inlets in Hall L01-01 follow, impact reaches Baggage reconciliation.' };
  }
  if (step === 1) return { where: '/eai/global-portfolio', place: 'EAI · Global Portfolio', text: 'Cold. No asset register: the portfolio, lifecycle and supply chain have nothing real to show.', next: 2 };
  if (step === 2) return g.maximo
    ? { where: HUB, place: 'EAI · Integration Hub', text: 'Maximo is in. The reconciliation found the planted problems: walk through them.', done: true }
    : { where: HUB, place: 'EAI · Integration Hub', text: 'Click “Connect and sync” on the IBM Maximo card.', action: true };
  if (step === 3) return g.pierb
    ? { where: '/eai/real-estate-explorer', place: 'EAI · Real Estate Explorer', scroll: 'pier-twin', text: 'Pier B now has geometry: its digital twin is in the Real Estate Explorer, with units that carry handover data problems outlined. The rest of the estate is still asset data only.', done: true }
    : { where: HUB, place: 'EAI · Integration Hub', scroll: 'readiness', text: 'Readiness: asset data yes, geometry no. 3,754 records are a database, not a twin. Then click “Use COBie_T2_PierB_handover.xlsx” under Documents.', action: true };
  return done
    ? { where: '/eai/asset-lifecycle', place: 'EAI · Asset Lifecycle', text: 'Enterprise Asset Intelligence story complete. Run it again, or switch to the Command Centre.', end: true }
    : { where: '/eai/asset-lifecycle', place: 'EAI · Asset Lifecycle', text: 'Live: escalator bearing vibration and temperature rise together, then a work order is proposed.' };
}

/** An automatic move this process will make on its own, with a countdown. */
function momentOf(g, j, onExplorer) {
  const { step, held } = g[j];
  let m = null;
  if (j === 'cc' && step === 2 && g.dc01) m = { key: 'cc2', label: '3 · The twin lights up', secs: 10, to: 3 };
  if (j === 'eai' && step === 2 && g.maximo) m = { key: 'eai2', label: '3 · Still not a twin', secs: 15, to: 3, scroll: 'reconciliation' };
  if (j === 'eai' && step === 3 && g.pierb && !onExplorer) m = { key: 'eai3', label: 'Pier B digital twin', secs: 6, nav: '/eai/real-estate-explorer', scroll: null };
  if (j === 'eai' && step === 3 && g.pierb && onExplorer) m = { key: 'eai3b', label: '4 · Go live: escalator', secs: 25, to: 4 };
  return m && !held.includes(m.key) ? m : null;
}

function Scoreboard({ score, where, onClose }) {
  return (
    <div className="absolute bottom-[calc(100%+10px)] left-1/2 w-[640px] max-w-[92vw] -translate-x-1/2 rounded-2xl border border-[#D8DCE3] bg-white p-4 text-[#1A1F36] shadow-2xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[15px] font-bold">{where}: acceptance questions answerable from its own sources: {score.answerable} of {score.total}</p>
          <p className="mt-0.5 text-[12px] text-[#4B5563]">A question counts when every node type and link its query reads is present. Across all {score.total} questions, {score.inputs_pct}% of the node types and links they read are in place from this surface's sources alone. Presence is necessary, not proof: the question still has to be run.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-[#6B7280] hover:bg-[#F0F2F5]"><X size={15} /></button>
      </div>
      <div className="mt-3 grid max-h-[300px] grid-cols-2 gap-x-4 gap-y-1 overflow-y-auto text-[12px]">
        {score.questions.map((q) => (
          <div key={q.id} className="flex items-baseline gap-2" title={q.missing.length ? `Missing: ${q.missing.join(', ')}` : 'All inputs present'}>
            <span className={`w-9 font-semibold ${q.answerable ? 'text-[#00857A]' : 'text-[#8792A6]'}`}>{q.id}</span>
            <span className={`flex-1 truncate ${q.answerable ? 'font-semibold' : 'text-[#4B5563]'}`}>{q.title}</span>
            <span className="tabular-nums text-[#6B7280]">{q.has}/{q.needs}</span>
          </div>))}
      </div>
      <p className="mt-3 border-t border-[#F0F2F5] pt-2 text-[12px] text-[#4B5563]"><b className="text-[#1A1F36]">What would unlock the most:</b> {score.blockers.slice(0, 8).map((b) => `${b.input} (${b.questions})`).join(' · ')}. The demo pack holds facility data only; most of these come from a DCIM, a CMDB, ITSM and commercial records.</p>
    </div>
  );
}

const scrollToId = (id, tries = 12) => {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  else if (tries) setTimeout(() => scrollToId(id, tries - 1), 250);
};

const btn = 'flex flex-shrink-0 items-center gap-1 rounded-lg bg-[#00338D] px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-60';

export default function DemoBar({ surface }) {
  useBoot();
  const j = surface === 'cc' ? 'cc' : 'eai';
  const other = j === 'cc' ? 'eai' : 'cc';
  const J = JOURNEYS[j];
  const router = useRouter();
  const pathname = usePathname();
  const g = useDemoGraph();
  const [busy, setBusy] = useState(null);
  const [open, setOpen] = useState(true);
  const [board, setBoard] = useState(false);
  const [here, setHere] = useState('');
  const [count, setCount] = useState(null);
  const me = g[j];
  const classic = !!g.classic?.[j];
  const sc = g.scores?.[j];
  const live = g.live;
  const liveHere = live.owner === j && me.step === 4;
  const step = stepOf(g, j);
  const moment = classic ? null : momentOf(g, j, pathname === '/eai/real-estate-explorer');
  const mine = liveHere ? g.events.filter((e) => e.surface === surface && e.level !== 'info' && live.tick - e.t <= 20 && live.tick >= e.t).slice(0, 2) : [];

  // where we are (path and query), kept current as the page changes its own query string
  useEffect(() => {
    const read = () => setHere(window.location.pathname + window.location.search);
    read(); const t = setInterval(read, 700);
    return () => clearInterval(t);
  }, [pathname]);
  const [wantPath, wantQuery] = step.where.split('?');
  const onPlace = here.split('?')[0] === wantPath && (!wantQuery || here.includes(wantQuery));

  const go = async (n) => {
    setBusy(n);
    try {
      await demoStore.getState().goTo(j, n);
      router.push(J.steps[n - 1].home);
      if (j === 'eai' && n === 3) scrollToId('readiness');
    } finally { setBusy(null); }
  };
  const reset = () => { demoStore.getState().reset(j); router.push(J.steps[0].home); };
  const DEFAULT_HOME = j === 'cc' ? '/command-center' : '/eai/global-portfolio';
  const toDefault = () => { demoStore.getState().setClassic(j, true); router.push(DEFAULT_HOME); };
  const toSteps = () => { demoStore.getState().setClassic(j, false); router.push(step.where); if (step.scroll) scrollToId(step.scroll); };
  const switchOver = () => router.push(JOURNEYS[other].steps[Math.max(0, g[other].step - 1)].home);
  const goNow = () => { setCount(null); if (moment.nav) { router.push(moment.nav); scrollToId('pier-twin'); } else go(moment.to); };

  // the countdown for an automatic move
  const runRef = useRef(null);
  useEffect(() => {
    if (!moment) { setCount(null); return undefined; }
    if (moment.scroll) scrollToId(moment.scroll);
    setCount(moment.secs);
    runRef.current = moment;
    const t = setInterval(() => setCount((c) => (c === null ? null : c - 1)), 1000);
    return () => clearInterval(t);
  }, [moment?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (count === 0 && runRef.current) { runRef.current = null; goNow(); } }, [count]); // eslint-disable-line react-hooks/exhaustive-deps

  // the live step ends once this process's part of the replay has played
  useEffect(() => { if (liveHere && !me.done && (live.tick >= J.live.end || live.ended)) demoStore.getState().finish(j); }, [liveHere, me.done, live.tick, live.ended]); // eslint-disable-line react-hooks/exhaustive-deps

  if (classic) {
    return (
      <div className="pointer-events-none fixed bottom-3 left-1/2 z-[90] -translate-x-1/2" data-demo-bar data-journey={j} data-classic>
        <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-white/15 bg-[#0B1F4D]/95 px-3 py-1.5 text-[11.5px] text-white shadow-2xl backdrop-blur">
          <LayoutDashboard size={13} className="text-white/70" aria-hidden />
          <span className="font-semibold text-white/85">Default view · {J.name}</span>
          <button type="button" onClick={toSteps} className="flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-semibold text-[#00338D] hover:bg-[#E8F1FB]">Back to guided steps<ArrowRight size={12} /></button>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed bottom-3 left-1/2 z-[90] flex -translate-x-1/2 flex-col items-center gap-2" data-demo-bar data-journey={j}>
      {mine.map((e) => {
        const [cls, Icon] = LEVEL[e.level] ?? LEVEL.info;
        return (
          <div key={`${e.t}-${e.message}`} className={`pointer-events-auto flex w-[560px] max-w-[92vw] items-start gap-2 rounded-xl border px-3 py-2 text-[12.5px] shadow-lg ${cls}`} role="status">
            <Icon size={15} className="mt-0.5 flex-shrink-0" aria-hidden />
            <div className="min-w-0"><p className="font-semibold">T+{clock(e.offset)} · {e.message}</p>{e.narrative && <p className="mt-0.5 opacity-90">{e.narrative}</p>}</div>
          </div>);
      })}

      {open && (
        <div className="pointer-events-auto flex w-[860px] max-w-[94vw] items-center gap-3 rounded-2xl border border-[#00338D]/25 bg-white px-3 py-2 text-[12.5px] text-[#1A1F36] shadow-xl" data-demo-guide>
          <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-[#00338D] text-[12px] font-bold text-white">{me.step}</span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">{J.name} · step {me.step} of 4 · {J.steps[me.step - 1]?.title}{(step.done || step.end) && <CheckCircle2 size={12} className="ml-1 inline text-[#00857A]" />}</p>
            <p className={step.action ? 'font-semibold text-[#00338D]' : ''}>{step.text}</p>
          </div>
          {!onPlace && here && (
            <button type="button" onClick={() => { router.push(step.where); if (step.scroll) scrollToId(step.scroll); }} className="flex flex-shrink-0 items-center gap-1 rounded-lg border border-[#00338D] px-2.5 py-1.5 text-[12px] font-semibold text-[#00338D] hover:bg-[#F0F4FA]">
              <MapPin size={13} />Go to {step.place}
            </button>)}
          {moment && count !== null ? (
            <div className="flex flex-shrink-0 items-center gap-1.5">
              <span className="text-[12px] text-[#4B5563]">Next: <b>{moment.label}</b> in <b className="tabular-nums">{count}s</b></span>
              <button type="button" onClick={goNow} className="rounded-lg bg-[#00338D] px-2.5 py-1.5 text-[12px] font-semibold text-white">Go now</button>
              <button type="button" onClick={() => { runRef.current = null; demoStore.getState().hold(j, moment.key); setCount(null); }} className="rounded-lg border border-[#D8DCE3] px-2.5 py-1.5 text-[12px] font-semibold text-[#374151]">Stay here</button>
            </div>
          ) : step.next ? (
            <button type="button" onClick={() => go(step.next)} disabled={!!busy} className={btn}>
              {busy ? <Loader2 size={13} className="animate-spin" /> : null}Next: {J.steps[step.next - 1].title}<ArrowRight size={13} />
            </button>
          ) : step.done ? (
            <button type="button" onClick={() => go(me.step + 1)} disabled={!!busy} className={btn}>Next: {J.steps[me.step]?.title}<ArrowRight size={13} /></button>
          ) : step.end ? (
            <div className="flex flex-shrink-0 items-center gap-1.5">
              <button type="button" onClick={reset} className={btn}><RotateCcw size={13} />Run it again</button>
              <button type="button" onClick={switchOver} className="flex items-center gap-1 rounded-lg border border-[#00338D] px-2.5 py-1.5 text-[12px] font-semibold text-[#00338D] hover:bg-[#F0F4FA]">Switch to {JOURNEYS[other].short}<ArrowRight size={13} /></button>
            </div>
          ) : null}
        </div>)}

      <div className="pointer-events-auto relative flex items-center gap-2 rounded-2xl border border-white/15 bg-[#0B1F4D]/95 px-2.5 py-1.5 text-white shadow-2xl backdrop-blur">
        {board && sc && <Scoreboard score={sc} where={J.name} onClose={() => setBoard(false)} />}
        {open && (<>
          <span className="text-[10.5px] font-bold uppercase tracking-wide text-white/60">{J.short} steps</span>
          <div className="flex items-center gap-1" role="group" aria-label={`${J.name}: start any step`}>
            {J.steps.map((b) => (
              <button key={b.n} type="button" onClick={() => go(b.n)} title={`Start step ${b.n}: ${b.title}`} aria-current={me.step === b.n ? 'step' : undefined}
                className={`flex h-7 min-w-7 items-center justify-center rounded-lg px-1.5 text-[11.5px] font-bold transition-colors ${me.step === b.n ? 'bg-white text-[#00338D]' : me.step > b.n ? 'bg-white/20 text-white' : 'text-white/60 hover:bg-white/10'}`}>
                {busy === b.n ? <Loader2 size={12} className="animate-spin" /> : b.n}
              </button>))}
          </div>
          <span className="h-5 w-px bg-white/20" />
          <button type="button" onClick={() => setBoard((v) => !v)} className="rounded-lg px-2 py-1 text-left hover:bg-white/10" title="Acceptance questions the graph can answer now">
            <span className="block text-[10px] uppercase tracking-wide text-white/60">Questions answerable</span>
            <span className="block whitespace-nowrap text-[13px] font-bold tabular-nums">{sc ? `${sc.answerable} of ${sc.total}` : '…'}<span className="ml-1.5 text-[11px] font-semibold text-white/70">· {sc?.inputs_pct ?? '…'}% of the data they need</span></span>
          </button>
          {liveHere && (<>
            <span className="h-5 w-px bg-white/20" />
            <div className="flex items-center gap-1.5">
              <Radio size={13} className={live.started && !live.paused && !live.ended ? 'animate-pulse text-[#5CE1A4]' : 'text-white/50'} aria-hidden />
              <span className="w-[86px] text-[11.5px] tabular-nums text-white/85">T+{clock(Math.max(0, live.tick + 1) * 5)} / 20:00</span>
              <button type="button" onClick={() => demoStore.getState().setLive({ paused: !live.paused })} aria-label={live.paused ? 'Resume live feed' : 'Pause live feed'} className="rounded-lg p-1.5 hover:bg-white/10">{live.paused ? <Play size={14} /> : <Pause size={14} />}</button>
              <select value={live.speed} onChange={(e) => demoStore.getState().setLive({ speed: Number(e.target.value) })} aria-label="Replay speed" className="rounded-md bg-white/10 px-1 py-0.5 text-[11px] text-white">
                {SPEEDS.map((x) => <option key={x} value={x} className="text-black">{x}×</option>)}
              </select>
            </div>
          </>)}
          <span className="h-5 w-px bg-white/20" />
          <button type="button" onClick={reset} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold text-white/85 hover:bg-white/10" title={`Reset ${J.name} to step 1 (the other surface is untouched)`}><RotateCcw size={13} />Reset</button>
          <button type="button" onClick={toDefault} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold text-white/85 hover:bg-white/10" title={`Show the original ${J.name} screens and figures, without the guided steps`}><LayoutDashboard size={13} />Default view</button>
        </>)}
        <button type="button" onClick={() => setOpen((v) => !v)} aria-label={open ? 'Collapse demo controls' : 'Expand demo controls'} className="rounded-lg p-1 text-white/70 hover:bg-white/10">{open ? <ChevronDown size={14} /> : <ChevronUp size={14} />}</button>
      </div>
    </div>
  );
}
