'use client';
// The demo's controls, on every screen of both surfaces: the synthetic-data marker, a guide
// that says what to do at each beat and where, auto-advance once a beat's action is done
// (with Go now / Stay here), the six beats (click to start any beat), reset to cold, the live
// feed (pause, resume, speed), the question scoreboard, and live alerts for this surface.
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { FlaskConical, RotateCcw, Pause, Play, ChevronUp, ChevronDown, Radio, AlertTriangle, CircleAlert, Wrench, Info, Loader2, X, ArrowRight, MapPin, CheckCircle2 } from 'lucide-react';
import { demoStore, BEATS, SPEEDS } from '@/lib/eaiq/demo-store';
import { bindLive, skipTo } from '@/lib/eaiq/live-client';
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
const CC_DC01 = '/command-center?facility=DC-01';

/** What the presenter does at each step, and where. `match` decides whether we are on the right screen. */
function stepOf(g) {
  const b = g.beat;
  if (b === 1) return { where: '/eai/global-portfolio', place: 'EAI · Global Portfolio', text: 'Cold. Both surfaces are honestly thin: no asset register, no twin, impact returns null.', next: 2 };
  if (b === 2) return g.maximo
    ? { where: '/eai/integration-hub', place: 'EAI · Integration Hub', text: 'Maximo is in. The reconciliation found the planted problems: walk through them.', done: true }
    : { where: '/eai/integration-hub', place: 'EAI · Integration Hub', text: 'Click “Connect and sync” on the IBM Maximo card.', action: true };
  if (b === 3) return { where: '/eai/integration-hub', place: 'EAI · Integration Hub', scroll: 'readiness', text: 'Readiness: asset data yes, geometry no. 3,754 records are a database, not a twin.', next: 4 };
  if (b === 4) return g.dc01
    ? { where: '/integrations?view=documents', place: 'Integrations · Documents', text: 'Mapping report: nodes and links created, what did not map and why, which screens now have data.', done: true }
    : { where: '/integrations?view=documents', place: 'Integrations · Documents', text: 'Click “Use COBie_DC01_handover.xlsx”, or drop the workbook on the box.', action: true };
  if (b === 5) return { where: CC_DC01, place: 'Command Centre · DC-01', text: 'The twin is lit: halls and racks placed, headroom computable, impact returns Baggage reconciliation.', next: 6 };
  if (g.autoPhase === 'escalator') return { where: '/eai/asset-lifecycle', place: 'EAI · Asset Lifecycle', text: 'Live: escalator bearing vibration and temperature rise together, then a work order is proposed.' };
  if (g.autoPhase === 'crah') return { where: CC_DC01, place: 'Command Centre · DC-01', text: 'Live: DC01-CRAH-001 stops, rack inlets in Hall L01-01 follow, impact reaches Baggage reconciliation.' };
  return { where: CC_DC01, place: 'Command Centre · DC-01', text: 'Story complete. Reset to run it again, or click any beat to start from there.', end: true };
}

/** An automatic move the demo will make on its own, with a countdown. */
function momentOf(g) {
  let m = null;
  if (g.beat === 2 && g.maximo) m = { key: 'b2', label: '3 · Still not a twin', secs: 15, to: 3 };
  else if (g.beat === 4 && g.dc01) m = { key: 'b4', label: '5 · The twin lights up', secs: 10, to: 5 };
  else if (g.beat === 6 && g.autoPhase === 'escalator' && g.live.tick >= 152) m = { key: 'esc', label: 'CRAH failure in the Command Centre', secs: 15, crah: true };
  return m && !g.held.includes(m.key) ? m : null;
}

function Scoreboard({ score, onClose }) {
  return (
    <div className="absolute bottom-[calc(100%+10px)] left-1/2 w-[640px] max-w-[92vw] -translate-x-1/2 rounded-2xl border border-[#D8DCE3] bg-white p-4 text-[#1A1F36] shadow-2xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[15px] font-bold">Acceptance questions the graph can answer: {score.answerable} of {score.total}</p>
          <p className="mt-0.5 text-[12px] text-[#4B5563]">A question counts when every node type and link its query reads is present in the graph. {score.inputs_pct}% of all the inputs the 36 questions read are in place. Presence is necessary, not proof: the question still has to be run.</p>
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

export default function DemoBar({ surface }) {
  useBoot();
  const router = useRouter();
  const pathname = usePathname();
  const g = useDemoGraph();
  const [busy, setBusy] = useState(null);
  const [open, setOpen] = useState(true);
  const [board, setBoard] = useState(false);
  const [here, setHere] = useState('');
  const [count, setCount] = useState(null);
  const live = g.live;
  const step = stepOf(g);
  const moment = momentOf(g);
  const mine = g.events.filter((e) => e.surface === surface && e.level !== 'info' && live.tick - e.t <= 20 && live.tick >= e.t).slice(0, 2);
  const elsewhere = g.events.filter((e) => e.surface !== surface && (e.level === 'critical' || e.level === 'action')).length;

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
      await demoStore.getState().goTo(n);
      if (n === 6) skipTo(110);
      router.push(BEATS[n - 1].home);
      if (n === 3) scrollToId('readiness');
    } finally { setBusy(null); }
  };
  const toCrah = () => { demoStore.getState().setPhase('crah'); router.push(CC_DC01); skipTo(166); };
  const reset = () => { demoStore.getState().reset(); router.push(BEATS[0].home); };
  const goNow = () => { setCount(null); if (moment.crah) toCrah(); else go(moment.to); };

  // the countdown for an automatic move; the live feed pauses while it runs
  const runRef = useRef(null);
  useEffect(() => {
    if (!moment) { setCount(null); return undefined; }
    if (moment.crah && !live.paused) demoStore.getState().setLive({ paused: true });
    if (moment.key === 'b2') scrollToId('reconciliation');
    setCount(moment.secs);
    runRef.current = moment;
    const t = setInterval(() => setCount((c) => (c === null ? null : c - 1)), 1000);
    return () => clearInterval(t);
  }, [moment?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (count === 0 && runRef.current) { runRef.current = null; goNow(); } }, [count]); // eslint-disable-line react-hooks/exhaustive-deps

  // beat 6 ends after the CRAH situation is raised
  useEffect(() => { if (g.beat === 6 && g.autoPhase === 'crah' && live.tick >= 194) demoStore.getState().setPhase('done'); }, [g.beat, g.autoPhase, live.tick]);
  // landing on beat 3 scrolls to the readiness position
  useEffect(() => { if (g.beat === 3 && pathname === '/eai/integration-hub') scrollToId('readiness'); }, [g.beat, pathname]);

  return (
    <div className="pointer-events-none fixed bottom-3 left-1/2 z-[90] flex -translate-x-1/2 flex-col items-center gap-2" data-demo-bar>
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
          <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-[#00338D] text-[12px] font-bold text-white">{g.beat}</span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">Step {g.beat} of 6 · {BEATS[g.beat - 1]?.title}{step.done && <CheckCircle2 size={12} className="ml-1 inline text-[#00857A]" />}</p>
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
              <button type="button" onClick={() => { runRef.current = null; demoStore.getState().hold(moment.key); setCount(null); }} className="rounded-lg border border-[#D8DCE3] px-2.5 py-1.5 text-[12px] font-semibold text-[#374151]">Stay here</button>
            </div>
          ) : step.next ? (
            <button type="button" onClick={() => go(step.next)} disabled={busy} className="flex flex-shrink-0 items-center gap-1 rounded-lg bg-[#00338D] px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-60">
              {busy ? <Loader2 size={13} className="animate-spin" /> : null}Next: {BEATS[step.next - 1].title}<ArrowRight size={13} />
            </button>
          ) : g.held.length && step.done ? (
            <button type="button" onClick={() => go(g.beat + 1)} className="flex flex-shrink-0 items-center gap-1 rounded-lg bg-[#00338D] px-3 py-1.5 text-[12px] font-semibold text-white">Next: {BEATS[g.beat]?.title}<ArrowRight size={13} /></button>
          ) : g.beat === 6 && g.autoPhase === 'escalator' && g.held.includes('esc') ? (
            <button type="button" onClick={toCrah} className="flex flex-shrink-0 items-center gap-1 rounded-lg bg-[#00338D] px-3 py-1.5 text-[12px] font-semibold text-white">Next: CRAH failure<ArrowRight size={13} /></button>
          ) : step.end ? (
            <button type="button" onClick={reset} className="flex flex-shrink-0 items-center gap-1 rounded-lg bg-[#00338D] px-3 py-1.5 text-[12px] font-semibold text-white"><RotateCcw size={13} />Run it again</button>
          ) : null}
        </div>)}

      <div className="pointer-events-auto relative flex items-center gap-2 rounded-2xl border border-white/15 bg-[#0B1F4D]/95 px-2.5 py-1.5 text-white shadow-2xl backdrop-blur">
        {board && g.score && <Scoreboard score={g.score} onClose={() => setBoard(false)} />}
        <span className="flex items-center gap-1.5 rounded-lg bg-[#FFF8EB] px-2 py-1 text-[10.5px] font-extrabold uppercase tracking-wide text-[#7A4B00]" title="Every site, asset, person and figure in this demo is invented">
          <FlaskConical size={12} aria-hidden />Synthetic data
        </span>
        {open && (<>
          <div className="flex items-center gap-1" role="group" aria-label="Demo beats: start any beat">
            {BEATS.map((b) => (
              <button key={b.n} type="button" onClick={() => go(b.n)} title={`Start beat ${b.n}: ${b.title}`} aria-current={g.beat === b.n ? 'step' : undefined}
                className={`flex h-7 min-w-7 items-center justify-center rounded-lg px-1.5 text-[11.5px] font-bold transition-colors ${g.beat === b.n ? 'bg-white text-[#00338D]' : g.beat > b.n ? 'bg-white/20 text-white' : 'text-white/60 hover:bg-white/10'}`}>
                {busy === b.n ? <Loader2 size={12} className="animate-spin" /> : b.n}
              </button>))}
          </div>
          <span className="h-5 w-px bg-white/20" />
          <button type="button" onClick={() => setBoard((v) => !v)} className="rounded-lg px-2 py-1 text-left hover:bg-white/10" title="Acceptance questions the graph can answer now">
            <span className="block text-[10px] uppercase tracking-wide text-white/60">Questions answerable</span>
            <span className="block whitespace-nowrap text-[13px] font-bold tabular-nums">{g.score ? `${g.score.answerable} of ${g.score.total}` : '…'}<span className="ml-1.5 text-[11px] font-semibold text-white/70">· inputs {g.score?.inputs_pct ?? '…'}%</span></span>
          </button>
          {g.beat >= 6 && (<>
            <span className="h-5 w-px bg-white/20" />
            <div className="flex items-center gap-1.5">
              <Radio size={13} className={live.started && !live.paused && !live.ended ? 'animate-pulse text-[#5CE1A4]' : 'text-white/50'} aria-hidden />
              <span className="w-[86px] text-[11.5px] tabular-nums text-white/85">T+{clock(Math.max(0, live.tick + 1) * 5)} / 20:00</span>
              <button type="button" onClick={() => demoStore.getState().setLive({ paused: !live.paused })} aria-label={live.paused ? 'Resume live feed' : 'Pause live feed'} className="rounded-lg p-1.5 hover:bg-white/10">{live.paused ? <Play size={14} /> : <Pause size={14} />}</button>
              <select value={live.speed} onChange={(e) => demoStore.getState().setLive({ speed: Number(e.target.value) })} aria-label="Replay speed" className="rounded-md bg-white/10 px-1 py-0.5 text-[11px] text-white">
                {SPEEDS.map((x) => <option key={x} value={x} className="text-black">{x}×</option>)}
              </select>
              {elsewhere > 0 && <span className="rounded-md bg-[#B3261E] px-1.5 py-0.5 text-[10.5px] font-bold" title="Critical alerts on the other surface">{elsewhere} on {surface === 'cc' ? 'EAI' : 'Command Centre'}</span>}
            </div>
          </>)}
          <span className="h-5 w-px bg-white/20" />
          <button type="button" onClick={reset} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold text-white/85 hover:bg-white/10" title="Reset to cold"><RotateCcw size={13} />Reset</button>
        </>)}
        <button type="button" onClick={() => setOpen((v) => !v)} aria-label={open ? 'Collapse demo controls' : 'Expand demo controls'} className="rounded-lg p-1 text-white/70 hover:bg-white/10">{open ? <ChevronDown size={14} /> : <ChevronUp size={14} />}</button>
      </div>
    </div>
  );
}
