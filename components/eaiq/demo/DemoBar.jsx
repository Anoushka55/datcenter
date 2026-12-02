'use client';
// The demo's controls, on every screen of both surfaces: the synthetic-data marker, the
// six beats (click to jump; jumping loads exactly what that beat needs), reset to cold,
// the live feed (pause, resume, speed, skip to an event), the question scoreboard, and
// the live alerts that belong on this surface.
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FlaskConical, RotateCcw, Pause, Play, ChevronUp, ChevronDown, Radio, AlertTriangle, CircleAlert, Wrench, Info, Loader2, X } from 'lucide-react';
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

export default function DemoBar({ surface }) {
  useBoot();
  const router = useRouter();
  const g = useDemoGraph();
  const [busy, setBusy] = useState(null);
  const [open, setOpen] = useState(true);
  const [board, setBoard] = useState(false);
  const live = g.live;
  // alerts for this surface while they are recent (within 20 replay ticks, 100 s of replay time)
  const mine = g.events.filter((e) => e.surface === surface && e.level !== 'info' && live.tick - e.t <= 20 && live.tick >= e.t).slice(0, 2);
  const elsewhere = g.events.filter((e) => e.surface !== surface && (e.level === 'critical' || e.level === 'action')).length;

  const jump = async (n) => {
    setBusy(n);
    try { await demoStore.getState().jumpTo(n); router.push(BEATS[n - 1].home); } finally { setBusy(null); }
  };
  const reset = () => { demoStore.getState().reset(); router.push(BEATS[0].home); };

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
      <div className="pointer-events-auto relative flex items-center gap-2 rounded-2xl border border-white/15 bg-[#0B1F4D]/95 px-2.5 py-1.5 text-white shadow-2xl backdrop-blur">
        {board && g.score && <Scoreboard score={g.score} onClose={() => setBoard(false)} />}
        <span className="flex items-center gap-1.5 rounded-lg bg-[#FFF8EB] px-2 py-1 text-[10.5px] font-extrabold uppercase tracking-wide text-[#7A4B00]" title="Every site, asset, person and figure in this demo is invented">
          <FlaskConical size={12} aria-hidden />Synthetic data
        </span>
        {open && (<>
          <div className="flex items-center gap-1" role="group" aria-label="Demo beats">
            {BEATS.map((b) => (
              <button key={b.n} type="button" onClick={() => jump(b.n)} title={`${b.n}. ${b.title}`} aria-current={g.beat === b.n ? 'step' : undefined}
                className={`flex h-7 min-w-7 items-center justify-center rounded-lg px-1.5 text-[11.5px] font-bold transition-colors ${g.beat === b.n ? 'bg-white text-[#00338D]' : g.beat > b.n ? 'bg-white/20 text-white' : 'text-white/60 hover:bg-white/10'}`}>
                {busy === b.n ? <Loader2 size={12} className="animate-spin" /> : b.n}
              </button>))}
            <span className="ml-1 hidden text-[11.5px] text-white/75 xl:inline">{BEATS[g.beat - 1]?.title}</span>
          </div>
          <span className="h-5 w-px bg-white/20" />
          <button type="button" onClick={() => setBoard((v) => !v)} className="rounded-lg px-2 py-1 text-left hover:bg-white/10" title="Acceptance questions the graph can answer now">
            <span className="block text-[10px] uppercase tracking-wide text-white/60">Questions answerable</span>
            <span className="block text-[13px] font-bold tabular-nums">{g.score ? `${g.score.answerable} of ${g.score.total}` : '…'}<span className="ml-1.5 text-[11px] font-semibold text-white/70">· inputs {g.score?.inputs_pct ?? '…'}%</span></span>
          </button>
          <span className="h-5 w-px bg-white/20" />
          {g.beat >= 6 ? (
            <div className="flex items-center gap-1.5">
              <Radio size={13} className={live.started && !live.paused && !live.ended ? 'animate-pulse text-[#5CE1A4]' : 'text-white/50'} aria-hidden />
              <span className="w-[86px] text-[11.5px] tabular-nums text-white/85">T+{clock(Math.max(0, live.tick + 1) * 5)} / 20:00</span>
              {!live.started || live.ended
                ? <button type="button" onClick={() => { demoStore.getState().setLive({ started: true, paused: false, ended: false, tick: live.ended ? -1 : live.tick }); }} className="rounded-lg bg-[#5CE1A4] px-2 py-1 text-[11.5px] font-bold text-[#0B1F4D]">{live.ended ? 'Replay' : 'Start'}</button>
                : <button type="button" onClick={() => demoStore.getState().setLive({ paused: !live.paused })} aria-label={live.paused ? 'Resume live feed' : 'Pause live feed'} className="rounded-lg p-1.5 hover:bg-white/10">{live.paused ? <Play size={14} /> : <Pause size={14} />}</button>}
              <select value={live.speed} onChange={(e) => demoStore.getState().setLive({ speed: Number(e.target.value) })} aria-label="Replay speed" className="rounded-md bg-white/10 px-1 py-0.5 text-[11px] text-white">
                {SPEEDS.map((x) => <option key={x} value={x} className="text-black">{x}×</option>)}
              </select>
              <button type="button" onClick={() => skipTo(140)} className="rounded-md px-1.5 py-0.5 text-[11px] text-white/80 hover:bg-white/10" title="Skip to just before the escalator alarm">Escalator</button>
              <button type="button" onClick={() => skipTo(166)} className="rounded-md px-1.5 py-0.5 text-[11px] text-white/80 hover:bg-white/10" title="Skip to just before the CRAH stops">CRAH</button>
              {elsewhere > 0 && <span className="rounded-md bg-[#B3261E] px-1.5 py-0.5 text-[10.5px] font-bold" title="Critical alerts on the other surface">{elsewhere} on {surface === 'cc' ? 'EAI' : 'Command Centre'}</span>}
            </div>
          ) : <span className="text-[11.5px] text-white/55">Live feed starts at beat 6</span>}
          <span className="h-5 w-px bg-white/20" />
          <button type="button" onClick={reset} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold text-white/85 hover:bg-white/10" title="Reset to cold"><RotateCcw size={13} />Reset</button>
        </>)}
        <button type="button" onClick={() => setOpen((v) => !v)} aria-label={open ? 'Collapse demo controls' : 'Expand demo controls'} className="rounded-lg p-1 text-white/70 hover:bg-white/10">{open ? <ChevronDown size={14} /> : <ChevronUp size={14} />}</button>
      </div>
    </div>
  );
}
