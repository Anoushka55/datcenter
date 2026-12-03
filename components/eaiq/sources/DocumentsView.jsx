'use client';
// Documents: a handover workbook (COBie) as a knowledge source, beside the connectors.
// Visible stages (parse, validate cross-references, resolve entities, map to graph), then
// the mapping report: nodes and links created, what did not map and why, the validation
// findings, and which screens now have data they did not have before.
import { Fragment, useState } from 'react';
import Link from 'next/link';
import { FileSpreadsheet, Upload, CheckCircle2, Loader2, AlertTriangle, ChevronDown, ChevronRight, ShieldCheck, ArrowRight, Circle } from 'lucide-react';
import { useDemo, demoStore, PACK_DOCS } from '@/lib/eaiq/demo-store';
import { fmt } from '@/lib/eaiq/use-demo-graph';

const STAGES = [
  ['parse', 'Parse', 'Read the 18 COBie worksheets'],
  ['validate', 'Validate cross-references', 'Component to type and space, space to floor, systems, assemblies, connections'],
  ['resolve', 'Resolve entities', 'Name each thing once: duplicates, missing types, unplaced spaces'],
  ['map', 'Map to graph', 'Declared node types and links only, each carrying file and load time'],
];
const SCREENS = {
  dc01: (r) => [
    ['Command Centre · DC-01 twin', '/command-center?facility=DC-01', `${r.graph.node_types.Hall ?? 0} halls, ${r.graph.node_types.Rack ?? 0} racks, floors and spaces to navigate`],
    ['Command Centre · capacity headroom', '/command-center?facility=DC-01', 'Equipment now sits in located spaces with ratings, so positions and cooling margin are computable'],
    ['Command Centre · cooling performance', '/command-center?facility=DC-01', 'Inlet and supply points can bind to racks and CRAHs that now exist'],
    ['Command Centre · impact assessment', '/command-center?facility=DC-01', `${r.graph.relationships.FEEDS ?? 0} feeds and ${r.graph.relationships.POWERS_RACK ?? 0} rack PDU links to traverse; CMDB servers resolve into racks`],
  ],
  pierb: (r) => [
    ['EAI · Real Estate Explorer', '/eai/real-estate-explorer', `Terminal 2 Pier B: ${r.graph.node_types.Location ?? 0} locations with floor areas`],
    ['EAI · Asset Lifecycle', '/eai/asset-lifecycle', `${r.graph.node_types.Warranty ?? 0} warranties and ${r.graph.node_types.AssetModel ?? 0} models from the handover`],
    ['EAI · Supply Chain', '/eai/supply-chain', `${r.graph.node_types.SparePart ?? 0} spare parts named by the contractor`],
  ],
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function Report({ kind, r }) {
  const [open, setOpen] = useState(null);
  const counts = {};
  for (const p of r.problems) counts[p.check] = (counts[p.check] ?? 0) + 1;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        {[['Nodes created', r.graph.nodes], ['Links created', r.graph.edges], ['Rows read', Object.values(r.sheets).reduce((s, v) => s + v.rows, 0)], ['Validation findings', r.problems.length]].map(([t, v], i) => (
          <div key={t} className="rounded-xl border border-[#E3E8EF] bg-white px-4 py-3"><p className="text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">{t}</p><p className={`text-[24px] font-bold tabular-nums ${i === 3 && v ? 'text-[#B3261E]' : 'text-[#1A1F36]'}`}>{fmt(v)}</p></div>))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <div className="rounded-2xl border border-[#E3E8EF] bg-white p-4">
          <h3 className="text-[14px] font-bold text-[#1A1F36]">What mapped, and what did not</h3>
          <table className="mt-2 w-full text-[12.5px]">
            <thead><tr className="border-b border-[#E3E8EF] text-left text-[11px] uppercase tracking-wide text-[#6B7280]"><th className="py-1.5">Sheet</th><th>Rows</th><th>Mapped</th><th>Not mapped</th><th>Becomes</th></tr></thead>
            <tbody>{Object.entries(r.sheets).map(([s, v]) => (
              <Fragment key={s}>
                <tr className={`border-b border-[#F0F2F5] align-top ${v.skipped.length ? 'cursor-pointer hover:bg-[#F8FAFC]' : ''}`} onClick={() => v.skipped.length && setOpen(open === s ? null : s)}>
                  <td className="py-1.5 font-semibold">{v.skipped.length ? (open === s ? <ChevronDown size={12} className="mr-1 inline" /> : <ChevronRight size={12} className="mr-1 inline" />) : <span className="mr-1 inline-block w-3" />}{s}</td>
                  <td className="tabular-nums">{v.rows}</td><td className="tabular-nums">{v.mapped}</td>
                  <td className={`tabular-nums ${v.skipped.length ? 'font-bold text-[#B3261E]' : 'text-[#9CA3AF]'}`}>{v.skipped.length || '—'}{v.warnings.length ? <span className="ml-1 text-[#B26B00]">+{v.warnings.length} warn</span> : null}</td>
                  <td className="text-[11.5px] text-[#4B5563]">{v.target}</td>
                </tr>
                {open === s && (
                  <tr><td colSpan={5} className="bg-[#FBFCFE] px-4 py-2">
                    {Object.entries(v.skipped.reduce((a, x) => { (a[x.reason] ??= []).push(x.row); return a; }, {})).map(([why, rowsOf]) => (
                      <p key={why} className="py-0.5 text-[12px]"><b className="text-[#B3261E]">{rowsOf.length}</b> · {why} <span className="text-[#6B7280]">({rowsOf.slice(0, 6).join(', ')}{rowsOf.length > 6 ? ', …' : ''})</span></p>))}
                    {v.warnings.map((w) => <p key={w.row} className="py-0.5 text-[12px] text-[#7A4B00]">{w.row}: {w.reason}</p>)}
                  </td></tr>)}
              </Fragment>))}</tbody>
          </table>
        </div>
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#E3E8EF] bg-white p-4">
            <h3 className="text-[14px] font-bold text-[#1A1F36]">Validation findings</h3>
            <ul className="mt-2 space-y-1.5 text-[12.5px]">
              {Object.entries(counts).map(([c, n]) => (
                <li key={c} className="flex items-start gap-2"><AlertTriangle size={13} className="mt-0.5 flex-shrink-0 text-[#B3261E]" aria-hidden />
                  <span><b>{r.checks[c]}</b> · {n} <span className="block text-[11.5px] text-[#6B7280]">{r.problems.filter((p) => p.check === c).slice(0, 2).map((p) => `${p.row}: ${p.problem}`).join('; ')}</span></span></li>))}
            </ul>
          </div>
          <div className="rounded-2xl border border-[#E3E8EF] bg-white p-4">
            <h3 className="text-[14px] font-bold text-[#1A1F36]">Checks on what was written</h3>
            <ul className="mt-2 space-y-1 text-[12.5px]">{r.rules.map((x) => (
              <li key={x.id} className="flex items-center gap-2"><ShieldCheck size={13} className={x.broken.length ? 'text-[#B3261E]' : 'text-[#00857A]'} aria-hidden /><span className="w-8 text-[#6B7280]">{x.id}</span><span className="flex-1">{x.rule}</span><b className={x.broken.length ? 'text-[#B3261E]' : 'text-[#00857A]'}>{x.broken.length ? `${x.broken.length} broken` : 'holds'}</b></li>))}</ul>
          </div>
          <div className="rounded-2xl border-2 border-[#00338D]/25 bg-white p-4">
            <h3 className="text-[14px] font-bold text-[#1A1F36]">Screens that now have data they did not have before</h3>
            <ul className="mt-2 space-y-2 text-[12.5px]">{SCREENS[kind](r).map(([t, href, d]) => (
              <li key={t}><Link href={href} className="group flex items-start gap-2"><ArrowRight size={13} className="mt-0.5 text-[#00338D]" aria-hidden /><span><b className="text-[#00338D] group-hover:underline">{t}</b><span className="block text-[#4B5563]">{d}</span></span></Link></li>))}</ul>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DocumentsView({ kind }) {
  const doc = PACK_DOCS[kind];
  const loaded = useDemo((s) => s[kind]);
  const [stage, setStage] = useState(null);
  const [done, setDone] = useState([]);
  const [err, setErr] = useState(null);
  const [drag, setDrag] = useState(false);

  const run = async (file) => {
    setErr(null); setDone([]);
    try {
      let reached = [];
      await demoStore.getState().loadDoc(kind, file, (s) => { reached = [...reached, s]; setStage(s); });
      for (const [s] of STAGES) { setStage(s); await wait(450); setDone((d) => [...d, s]); }
      setStage(null);
      demoStore.getState().advance(kind === 'dc01' ? 'cc' : 'eai', kind === 'dc01' ? 2 : 3);
    } catch (e) { setErr(e.message); setStage(null); }
  };

  const r = loaded?.res;
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#D8DCE3] bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-bold text-[#1A1F36]"><FileSpreadsheet size={17} className="text-[#00338D]" aria-hidden />{doc.title}</h2>
            <p className="mt-0.5 text-[12.5px] text-[#4B5563]">COBie 2.4 workbook, 18 worksheets. {kind === 'dc01' ? 'Builds the Command Centre twin for DC-01. Data centre only.' : 'A second document source for the airport estate. Not used by the Command Centre.'} Synthetic.</p>
            {loaded && <p className="mt-1 text-[12px] text-[#00857A]"><CheckCircle2 size={13} className="mr-1 inline" />Loaded {loaded.name} at {loaded.loadedAt.replace('T', ' ').replace('Z', ' UTC')}. Every node and link records this file and time.</p>}
          </div>
          <a href={`/eaiq/pack/${doc.file}`} download className="rounded-lg border border-[#D8DCE3] px-3 py-1.5 text-[12px] font-semibold text-[#1A1F36] hover:bg-[#F0F4FA]">Download the workbook</a>
        </div>
        <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_1.4fr]">
          <label onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files[0]) run(e.dataTransfer.files[0]); }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center text-[12.5px] ${drag ? 'border-[#00338D] bg-[#F0F4FA]' : 'border-[#C9CFD8] bg-[#FBFCFE]'}`}>
            <Upload size={20} className="text-[#00338D]" aria-hidden />
            <span className="mt-1 font-semibold text-[#1A1F36]">Drop a COBie workbook here, or choose a file</span>
            <span className="text-[#6B7280]">.xlsx, parsed in the browser</span>
            <input type="file" accept=".xlsx" className="sr-only" onChange={(e) => e.target.files[0] && run(e.target.files[0])} />
            <button type="button" onClick={(e) => { e.preventDefault(); run(null); }} className="mt-2 rounded-lg bg-[#00338D] px-3 py-1.5 text-[12px] font-semibold text-white">Use {doc.file}</button>
          </label>
          <ol className="space-y-1.5">
            {STAGES.map(([s, t, d], i) => {
              const ok = done.includes(s); const now = stage === s;
              return (
                <li key={s} className={`flex items-start gap-2 rounded-lg px-2 py-1.5 ${now ? 'bg-[#F0F4FA]' : ''}`}>
                  {ok ? <CheckCircle2 size={16} className="mt-0.5 text-[#00857A]" /> : now ? <Loader2 size={16} className="mt-0.5 animate-spin text-[#00338D]" /> : <Circle size={16} className="mt-0.5 text-[#C9CFD8]" />}
                  <span className="text-[12.5px]"><b className={ok || now ? 'text-[#1A1F36]' : 'text-[#6B7280]'}>{i + 1}. {t}</b><span className="block text-[#6B7280]">{d}</span>
                    {ok && r && s === 'validate' && <span className="block font-semibold text-[#B3261E]">{r.problems.length} findings across {new Set(r.problems.map((p) => p.check)).size} checks</span>}
                    {ok && r && s === 'resolve' && <span className="block font-semibold text-[#1A1F36]">{r.chain.resolved} of {r.chain.components} components resolve component, type, space, floor, facility</span>}
                    {ok && r && s === 'map' && <span className="block font-semibold text-[#00857A]">{fmt(r.graph.nodes)} nodes, {fmt(r.graph.edges)} links</span>}
                  </span>
                </li>);
            })}
          </ol>
        </div>
        {err && <p className="mt-2 text-[12.5px] text-[#B3261E]">Could not read that workbook: {err}</p>}
      </div>
      {r && !stage && <Report kind={kind} r={r} />}
    </div>
  );
}
