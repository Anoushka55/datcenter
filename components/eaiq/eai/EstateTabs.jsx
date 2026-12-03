'use client';
// Enterprise Asset Intelligence modules show the estate the graph actually holds (from
// connected sources) beside the portfolio overview each module shipped with. In the default
// view (the demo bar's "Default view") the portfolio overview opens first.
import { useEffect, useState } from 'react';
import { useDemo } from '@/lib/eaiq/demo-store';

export default function EstateTabs({ title, estate, children }) {
  const classic = useDemo((s) => s.classic?.eai);
  const [tab, setTab] = useState('estate');
  useEffect(() => { setTab(classic ? 'sample' : 'estate'); }, [classic]);
  return (
    <div className="flex min-h-full flex-col">
      <div className="flex flex-shrink-0 items-center gap-2 border-b border-[#E2E8F0] bg-white px-5 py-2">
        {[['estate', `${title} · estate from connected sources`], ['sample', 'Portfolio overview']].map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} aria-pressed={tab === k}
            className={`rounded-lg px-3 py-1.5 text-[12px] font-semibold ${tab === k ? 'bg-[#00338D] text-white' : 'text-[#4B5563] hover:bg-[#F0F2F5]'}`}>{label}</button>))}
      </div>
      {tab === 'estate' ? <div className="flex-1 bg-[#F4F6F9] px-5 py-4 pb-28">{estate}</div> : children}
    </div>
  );
}
