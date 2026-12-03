'use client';
// Connectors that feed the Command Centre (one data centre, live and operational).
// Enterprise asset management (IBM Maximo) is not here: it belongs to Enterprise Asset
// Intelligence, beside asset lifecycle and supply chain.
import Link from 'next/link';
import { Database, Radio, Server, ArrowRight, Clock3, CheckCircle2 } from 'lucide-react';
import { useDemoGraph } from '@/lib/eaiq/use-demo-graph';
import { CMDB_SOURCE } from '@/lib/eaiq/cmdb-slice';

const FAMILIES = [
  ['Building and plant', [['BMS (BACnet/IP)', 'available'], ['EPMS (Modbus TCP)', 'available']]],
  ['Data centre infrastructure', [['DCIM', 'available'], ['Rack power (PDU SNMP)', 'available']]],
  ['IT and services', [['CMDB', 'connected'], ['ITSM', 'available']]],
  ['Live telemetry', [['Replay feed over SSE', 'connected']]],
];

export default function CcConnectors() {
  const g = useDemoGraph();
  const liveOn = g.live.owner === 'cc' && g.live.started;
  return (
    <div className="space-y-4">
      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {FAMILIES.map(([f, cs]) => (
          <div key={f} className="rounded-xl border border-[#D8DCE3] bg-white p-4">
            <p className="text-[13px] font-bold text-[#1A1F36]">{f}</p>
            <ul className="mt-2 space-y-1.5 text-[12.5px]">{cs.map(([n, st]) => (
              <li key={n} className="flex items-center justify-between gap-2"><span className={st === 'connected' ? 'font-semibold text-[#1A1F36]' : 'text-[#4B5563]'}>{n}</span>
                <span className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${st === 'connected' ? 'border-[#00857A]/30 bg-[#E9F7F6] text-[#00857A]' : 'border-[#E3E8EF] text-[#8792A6]'}`}>{st}</span></li>))}</ul>
          </div>))}
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-2xl border border-[#D8DCE3] bg-white p-4">
          <h3 className="flex items-center gap-2 text-[14px] font-bold text-[#1A1F36]"><Server size={16} className="text-[#00338D]" aria-hidden />CMDB · services and server placement</h3>
          <p className="mt-1 text-[12.5px] text-[#4B5563]">{CMDB_SOURCE}. One service, one application, two components, six servers that name the DC01 racks they sit in.</p>
          <ul className="mt-2 space-y-1 text-[12.5px]">
            {g.cmdb.pending.length
              ? g.cmdb.pending.map((p) => <li key={p.server} className="flex items-center gap-2"><Clock3 size={13} className="text-[#B26B00]" aria-hidden /><b>{p.server}</b> placement pending: {p.reason}</li>)
              : <li className="flex items-center gap-2"><CheckCircle2 size={13} className="text-[#00857A]" aria-hidden />All six server placements resolved into DC01 racks; impact can now reach Baggage reconciliation.</li>}
          </ul>
        </div>
        <div className="rounded-2xl border border-[#D8DCE3] bg-white p-4">
          <h3 className="flex items-center gap-2 text-[14px] font-bold text-[#1A1F36]"><Radio size={16} className="text-[#00338D]" aria-hidden />Live telemetry · Server-Sent Events</h3>
          <p className="mt-1 text-[12.5px] text-[#4B5563]">Deterministic replay: 240 frames at 5-second intervals, 14 points, 8 scripted events. One-way, a plain route handler (<code>/api/eaiq/telemetry</code>), reconnects by itself from the last frame.</p>
          <p className="mt-2 text-[12.5px]"><b>Bound in DC-01:</b> DC01-CRAH-001 supply air and six rack inlets in Hall L01-01 (DC01-RK-001, 006, 011, 016, 021, 026). Point bindings are configuration, declared in <code>lib/eaiq/telemetry.js</code>.</p>
          <p className="mt-1 text-[12.5px] text-[#4B5563]">{liveOn ? `Streaming: frame ${g.live.tick + 1} of 240${g.live.paused ? ', paused' : ''}.` : 'Not streaming. The feed starts at step 4 of the Command Centre demo.'}</p>
        </div>
      </section>

      <Link href="/eai/integration-hub" className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-[#00338D]/40 bg-[#F4F7FD] px-4 py-3 text-[12.5px] text-[#1A1F36] hover:bg-[#EAF0FA]">
        <span className="flex items-center gap-2"><Database size={16} className="text-[#00338D]" aria-hidden /><span><b>IBM Maximo is connected in Enterprise Asset Intelligence.</b> Enterprise asset management serves the portfolio lens (asset lifecycle, supply chain), not this operations console.</span></span>
        <ArrowRight size={15} className="text-[#00338D]" aria-hidden />
      </Link>
    </div>
  );
}
