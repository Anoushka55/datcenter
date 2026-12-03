'use client';
// The readiness position: for one scope, which input classes a twin needs are in the graph,
// and from which connection or document. It spans connectors and documents because they
// answer the same question: where the platform's knowledge comes from.
import { CheckCircle2, CircleDashed, CircleDot } from 'lucide-react';
import { useDemoGraph, fmt } from '@/lib/eaiq/use-demo-graph';

const STATE = {
  yes: ['text-[#00857A]', CheckCircle2, 'In the graph'],
  part: ['text-[#B26B00]', CircleDot, 'Partly'],
  no: ['text-[#9CA3AF]', CircleDashed, 'Not yet'],
};

/** scope 'dc01': the data centre (Command Centre); 'estate': the airport estate (EAI). */
export function readiness(g, scope) {
  const dc = g.dc01?.res; const pb = g.pierb?.res; const mx = g.maximo;
  const liveOn = g.live.started && g.live.owner === (scope === 'dc01' ? 'cc' : 'eai');
  if (scope === 'dc01') {
    const n = dc?.graph.node_types ?? {};
    return [
      ['Asset data', dc ? 'yes' : 'no', dc ? `${fmt(n.Asset)} assets, ${fmt(n.Rack)} racks from ${dc.file}` : 'No handover loaded for DC-01'],
      ['Geometry', dc ? 'part' : 'no', dc ? `${fmt(dc.sheets.Coordinate.mapped)} of ${fmt(dc.sheets.Coordinate.rows)} placements; ${dc.sheets.Space.skipped.length} space not placed` : 'No spaces, floors or coordinates'],
      ['Connectivity', dc ? 'part' : 'no', dc ? `${fmt(dc.graph.relationships.FEEDS)} feeds, ${fmt(dc.graph.relationships.POWERS_RACK)} rack PDU links; B side not recorded` : 'No power or cooling chain'],
      ['Behaviour', dc ? 'yes' : 'no', dc ? `${fmt(n.JobPlan)} job plans, ${fmt(n.PMSchedule)} master PM schedules (derived)` : 'No maintenance regimes'],
      ['Services', dc ? 'yes' : 'part', dc ? 'CMDB slice resolved: 6 servers placed in DC01 racks' : `CMDB slice connected; ${g.cmdb.pending.length} server placements pending`],
      ['Live', liveOn ? 'part' : 'no', liveOn ? '7 points bound in Hall L01-01; other halls have no rack sensing' : 'No telemetry bound'],
    ];
  }
  return [
    ['Asset data', mx ? 'yes' : 'no', mx ? `${fmt(mx.view.totals.assets)} assets, ${fmt(mx.view.totals.locations)} locations from IBM Maximo` : 'No asset register connected'],
    ['Inventory', mx ? 'yes' : 'no', mx ? `${fmt(mx.view.totals.items)} items, ${fmt(mx.view.totals.stock_lines)} stock lines in ${mx.view.totals.storerooms} storerooms` : 'No stock position'],
    ['Behaviour', mx ? 'yes' : 'no', mx ? `${fmt(mx.view.totals.work_orders)} work orders, ${fmt(mx.view.totals.pm_schedules)} PM schedules` : 'No work or maintenance history'],
    ['Geometry', pb ? 'part' : 'no', pb ? `Terminal 2 Pier B only (${fmt(pb.sheets.Coordinate.mapped)} placements); no other pier has a handover` : 'No handover: Maximo holds no geometry'],
    ['Connectivity', pb ? 'part' : 'no', pb ? `Pier B baggage flow and chilled water (${fmt(pb.graph.relationships.CONNECTS ?? 0)} connections)` : 'Maximo holds no connections between assets'],
    ['Live', liveOn ? 'part' : 'no', liveOn ? '7 points bound to Maximo assets' : 'No telemetry bound'],
  ];
}

export default function Readiness({ scope, title = 'Readiness position' }) {
  const g = useDemoGraph();
  const rows = readiness(g, scope);
  return (
    <section id="readiness" className="rounded-2xl border border-[#D8DCE3] bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[14px] font-bold text-[#1A1F36]">{title}</h2>
        <p className="text-[11.5px] text-[#6B7280]">{scope === 'dc01' ? 'DC-01, from connections and documents together' : 'Airport estate, from connections and documents together'}</p>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map(([cls, st, detail]) => {
          const [c, Icon, word] = STATE[st];
          return (
            <div key={cls} className="flex items-start gap-2 rounded-xl border border-[#E3E8EF] px-3 py-2">
              <Icon size={16} className={`mt-0.5 flex-shrink-0 ${c}`} aria-hidden />
              <div className="min-w-0"><p className="text-[13px] font-semibold text-[#1A1F36]">{cls} <span className={`text-[11px] font-bold ${c}`}>{word}</span></p><p className="text-[11.5px] text-[#4B5563]">{detail}</p></div>
            </div>);
        })}
      </div>
    </section>
  );
}
