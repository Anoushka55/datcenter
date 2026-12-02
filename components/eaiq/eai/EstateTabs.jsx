'use client';
// Enterprise Asset Intelligence modules show the estate the graph actually holds (from
// connected sources) beside the illustrative portfolio each module shipped with.
import { useState } from 'react';
import { FlaskConical } from 'lucide-react';

export default function EstateTabs({ title, estate, children }) {
  const [tab, setTab] = useState('estate');
  return (
    <div className="flex min-h-full flex-col">
      <div className="flex flex-shrink-0 items-center gap-2 border-b border-[#E2E8F0] bg-white px-5 py-2">
        {[['estate', `${title} · estate from connected sources`], ['sample', 'Illustrative portfolio']].map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} aria-pressed={tab === k}
            className={`rounded-lg px-3 py-1.5 text-[12px] font-semibold ${tab === k ? 'bg-[#00338D] text-white' : 'text-[#4B5563] hover:bg-[#F0F2F5]'}`}>{label}</button>))}
        <span className="ml-auto flex items-center gap-1 text-[11px] text-[#7A4B00]"><FlaskConical size={12} aria-hidden />Both views are synthetic</span>
      </div>
      {tab === 'estate' ? <div className="flex-1 bg-[#F4F6F9] px-5 py-4 pb-28">{estate}</div> : children}
    </div>
  );
}
