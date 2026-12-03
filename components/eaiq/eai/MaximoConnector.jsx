'use client';
// IBM Maximo, in Enterprise Asset Intelligence: the enterprise asset management system beside
// asset lifecycle and supply chain. Read-only. A sync reads the pack's extract (SYNTHETIC
// airport), maps it table by table (counts climb as each lands), then reconciles. The one
// permitted write is creating a work order, behind an explicit confirmation.
import { useState } from 'react';
import { Database, RefreshCw, CheckCircle2, AlertTriangle, ChevronDown, ChevronRight, Lock, Plus, X, ShieldCheck, Loader2 } from 'lucide-react';
import { useDemo, demoStore } from '@/lib/eaiq/demo-store';
import { fmt } from '@/lib/eaiq/use-demo-graph';

export function CreateWorkOrder({ draft, onClose }) {
  const [desc, setDesc] = useState(draft.description);
  const [prio, setPrio] = useState(draft.priority ?? 2);
  const [sure, setSure] = useState(false);
  const [done, setDone] = useState(null);
  const payload = { siteid: draft.siteid, assetnum: draft.assetnum, description: desc, worktype: draft.worktype ?? 'CM', wopriority: prio, jpnum: draft.jpnum, status: 'WAPPR' };
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Create a work order in IBM Maximo">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E3E8EF] px-5 py-3.5">
          <h3 className="text-[15px] font-bold text-[#1A1F36]">Create a work order in IBM Maximo</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-[#6B7280] hover:bg-[#F0F2F5]"><X size={16} /></button>
        </div>
        {done ? (
          <div className="space-y-3 px-5 py-4 text-[13px]">
            <p className="flex items-center gap-2 font-semibold text-[#00857A]"><CheckCircle2 size={16} aria-hidden />Recorded.</p>
            <p className="text-[#4B5563]">This is a synthetic environment, so nothing was sent to Maximo. Against a live connection this request goes to the MXWODETAIL object structure, for site {payload.siteid} only:</p>
            <pre className="overflow-x-auto rounded-lg bg-[#F8FAFC] p-3 text-[12px]">{JSON.stringify(done, null, 2)}</pre>
            <button type="button" onClick={onClose} className="rounded-lg bg-[#00338D] px-4 py-2 text-[13px] font-semibold text-white">Close</button>
          </div>
        ) : (
          <div className="space-y-3 px-5 py-4 text-[13px]">
            <p className="rounded-lg bg-[#F4F7FD] px-3 py-2 text-[12.5px] text-[#1A1F36]"><Lock size={13} className="mr-1 inline" aria-hidden />The connector is read-only. Creating a work order is the one thing it may write, and only after you confirm.</p>
            <p><span className="text-[#6B7280]">Asset</span> <b>{draft.siteid} / {draft.assetnum}</b> {draft.label}{draft.jpnum && <span className="text-[#6B7280]"> · job plan {draft.jpnum}</span>}</p>
            <label className="block"><span className="text-[12px] font-semibold text-[#374151]">Description</span>
              <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-[#D8DCE3] px-3 py-2" /></label>
            <label className="block"><span className="text-[12px] font-semibold text-[#374151]">Priority</span>
              <select value={prio} onChange={(e) => setPrio(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-[#D8DCE3] px-3 py-2">{[1, 2, 3, 4, 5].map((p) => <option key={p}>{p}</option>)}</select></label>
            <label className="flex items-start gap-2"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-0.5" />
              <span>I confirm this work order should be created in Maximo for site {draft.siteid}, status WAPPR (waiting approval).</span></label>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={onClose} className="rounded-lg border border-[#D8DCE3] px-4 py-2 font-semibold text-[#374151]">Cancel</button>
              <button type="button" disabled={!sure || !desc.trim()} onClick={() => setDone(payload)} className="rounded-lg bg-[#00338D] px-4 py-2 font-semibold text-white disabled:opacity-40">Create work order</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function MaximoConnector() {
  const maximo = useDemo((s) => s.maximo);
  const [rows, setRows] = useState([]);
  const [totals, setTotals] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [recon, setRecon] = useState(null);
  const [openF, setOpenF] = useState(null);
  const [wo, setWo] = useState(null);
  const shownRecon = recon ?? maximo?.reconciliation;
  const shownTables = rows.length ? rows : maximo?.tables ?? [];
  const shownTotals = totals ?? (maximo ? { rows: maximo.tables.reduce((s, t) => s + t.rows, 0), nodes: maximo.graph.nodes, edges: maximo.graph.edges } : null);

  const sync = () => {
    setSyncing(true); setRows([]); setTotals(null); setRecon(null);
    const es = new EventSource('/api/eaiq/maximo/sync');
    es.addEventListener('table', (m) => { const t = JSON.parse(m.data); setRows((r) => [...r, t]); setTotals(t.totals); });
    es.addEventListener('totals', (m) => setTotals(JSON.parse(m.data)));
    es.addEventListener('reconciliation', (m) => setRecon(JSON.parse(m.data)));
    es.addEventListener('done', () => {
      es.close();
      fetch('/api/eaiq/maximo').then((r) => r.json()).then((full) => { demoStore.getState().setMaximo(full); demoStore.getState().advance('eai', 2); setSyncing(false); });
    });
    es.addEventListener('error', () => { es.close(); setSyncing(false); });
  };

  return (
    <section className="rounded-2xl border border-[#D8DCE3] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2"><Database size={18} className="text-[#00338D]" aria-hidden /><h2 className="text-[17px] font-bold text-[#1A1F36]">IBM Maximo</h2>
            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${maximo ? 'border-[#00857A]/30 bg-[#E9F7F6] text-[#00857A]' : 'border-[#E3E8EF] text-[#8792A6]'}`}>{maximo ? 'connected' : 'not connected'}</span>
            <span className="rounded-full border border-[#E3E8EF] px-2 py-0.5 text-[11px] font-semibold text-[#4B5563]"><Lock size={11} className="mr-0.5 inline" />read-only</span></div>
          <p className="mt-1 text-[12.5px] text-[#4B5563]">Enterprise asset management for the airport estate: assets, locations, work, PM schedules, job plans, items, stock and meters. Real Maximo table and column names; every join keys on SITEID. Synthetic extract.</p>
          {maximo && <p className="mt-0.5 text-[12px] text-[#6B7280]">Last sync {maximo.loaded_at.replace('T', ' ').replace('Z', ' UTC')}. Every node and link records its Maximo table and this time.</p>}
        </div>
        <button type="button" onClick={sync} disabled={syncing} className="flex items-center gap-2 rounded-lg bg-[#00338D] px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-60">
          {syncing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}{maximo ? 'Sync again' : 'Connect and sync'}
        </button>
      </div>

      {(shownTables.length > 0 || syncing) && (
        <div className="mt-4 grid gap-4 xl:grid-cols-[1.2fr_1fr]">
          <div>
            <div className="mb-3 grid grid-cols-3 gap-2">
              {[['Maximo rows read', shownTotals?.rows], ['Graph nodes written', shownTotals?.nodes], ['Graph links written', shownTotals?.edges]].map(([t, v]) => (
                <div key={t} className="rounded-xl border border-[#E3E8EF] px-3 py-2"><p className="text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">{t}</p><p className="text-[22px] font-bold tabular-nums text-[#1A1F36]">{fmt(v ?? 0)}</p></div>))}
            </div>
            <table className="w-full text-[12px]">
              <thead><tr className="border-b border-[#E3E8EF] text-left text-[10.5px] uppercase tracking-wide text-[#6B7280]"><th className="py-1">Table</th><th>Rows</th><th>Nodes</th><th>Links</th><th>Becomes</th></tr></thead>
              <tbody>{shownTables.map((t) => (
                <tr key={t.table} className="border-b border-[#F0F2F5] align-top">
                  <td className="py-1 font-semibold">{t.table}</td><td className="tabular-nums">{fmt(t.rows)}</td><td className="tabular-nums">{fmt(t.nodes)}</td><td className="tabular-nums">{fmt(t.edges)}</td>
                  <td className="text-[11px] text-[#4B5563]">{t.target}{t.note ? <span className="block text-[#B26B00]">{t.note}</span> : null}</td></tr>))}
                {syncing && <tr><td colSpan={5} className="py-1.5 text-[#6B7280]"><Loader2 size={12} className="mr-1 inline animate-spin" />reading…</td></tr>}</tbody>
            </table>
          </div>
          <div>
            {maximo && (<>
              <h3 className="mb-1.5 text-[12px] font-bold uppercase tracking-wide text-[#6B7280]">Assets and stock, kept apart</h3>
              <div className="grid grid-cols-2 gap-2 text-[12.5px]">
                <div className="rounded-xl border border-[#E3E8EF] p-3"><p className="font-bold text-[#1A1F36]">Asset · {fmt(maximo.view.totals.assets)}</p><p className="text-[#4B5563]">A maintained item with a lifecycle, a location, a parent, work orders and failure history. An escalator, a chiller, a jet bridge.</p></div>
                <div className="rounded-xl border border-[#E3E8EF] p-3"><p className="font-bold text-[#1A1F36]">Item · {fmt(maximo.view.totals.items)}</p><p className="text-[#4B5563]">A stocked thing with a balance, a storeroom, a reorder point and a unit cost. Filters, belts, lamps, toilet tissue.</p></div>
              </div>
              <h3 className="mb-1.5 mt-3 text-[12px] font-bold uppercase tracking-wide text-[#6B7280]">Checks on what was written</h3>
              <p className="flex items-center gap-1.5 text-[12.5px] text-[#00857A]"><ShieldCheck size={14} aria-hidden />Declared types, links and properties only; every node and link carries its table and load time (S01-S03, P01, P02 hold in the test suite).</p>
            </>)}
          </div>
        </div>)}

      {shownRecon && (
        <div className="mt-5 rounded-2xl border-2 border-[#00338D]/25 p-4" id="reconciliation">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-[16px] font-bold text-[#1A1F36]">Reconciliation report</h3>
            <p className="text-[12px] text-[#6B7280]">As of {shownRecon.asof}. {fmt(shownRecon.join_trap.work_orders)} work orders would attach to two assets if a join left out SITEID; none here does.</p>
          </div>
          <div className="mt-2 divide-y divide-[#F0F2F5] rounded-xl border border-[#E3E8EF]">
            {shownRecon.findings.map((f) => (
              <div key={f.id}>
                <button type="button" onClick={() => setOpenF(openF === f.id ? null : f.id)} aria-expanded={openF === f.id} className="flex w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-[#F8FAFC]">
                  {openF === f.id ? <ChevronDown size={14} className="mt-0.5 text-[#6B7280]" /> : <ChevronRight size={14} className="mt-0.5 text-[#6B7280]" />}
                  <span className="w-8 text-[11.5px] text-[#8792A6]">{f.id}</span>
                  <span className="flex-1"><span className="text-[13px] font-semibold text-[#1A1F36]">{f.title}</span><span className="block text-[12px] text-[#6B7280]">{f.why}</span></span>
                  <span className={`text-[20px] font-bold tabular-nums ${f.count ? 'text-[#B3261E]' : 'text-[#00857A]'}`}>{fmt(f.count)}</span>
                </button>
                {openF === f.id && (
                  <div className="flex flex-wrap items-center gap-1.5 px-4 pb-3 pl-[60px] text-[12px]">
                    <span className="text-[#6B7280]">First of {fmt(f.count)}:</span>
                    {f.sample.map((x) => <code key={x} className="rounded bg-[#F0F2F5] px-1.5 py-0.5">{x}</code>)}
                    {f.id === 'M10' && <span className="block w-full pt-1 text-[#6B7280]">The pack README plants 69; its generator selected lines under 8 units. Maximo’s own test, current balance below reorder point, gives the figure shown.</span>}
                    {f.id === 'M02' && <button type="button" onClick={() => setWo({ siteid: 'EIA01', assetnum: f.sample[0], label: '', description: `Verify location of ${f.sample[0]}: Maximo places it in a decommissioned location` })}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg border border-[#D8DCE3] px-2 py-1 text-[11.5px] font-semibold text-[#00338D] hover:bg-[#F0F4FA]"><Plus size={12} aria-hidden />Work order to verify</button>}
                  </div>)}
              </div>))}
          </div>
        </div>)}
      {!maximo && !syncing && <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-[#6B7280]"><AlertTriangle size={13} aria-hidden />Not connected. Enterprise Asset Intelligence has no asset register for the airport estate.</p>}
      {wo && <CreateWorkOrder draft={wo} onClose={() => setWo(null)} />}
    </section>
  );
}
