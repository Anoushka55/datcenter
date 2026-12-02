'use client';
// Detail for a node in the enriched knowledge graph: what it is, what it holds and what it
// links to. Every linked name is a button that moves the graph to that node.
import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { relationshipGroups } from '@/lib/wiki/estate-graph';

const SHOW = 6;
const human = (k) => k.replace(/_/g, ' ');

// Pale colours (the market concepts) need KPMG blue text to read on white.
const isPale = (hex) => {
  const n = parseInt(String(hex).slice(1, 7), 16);
  return Number.isFinite(n) && (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.72;
};

function Chip({ color, children }) {
  const pale = isPale(color);
  return <span className="inline-block text-[9px] px-2 py-0.5 rounded-full font-semibold" style={{ background: pale ? `${color}66` : `${color}18`, color: pale ? '#00338D' : color }}>{children}</span>;
}

function Group({ g, nodeById, onFocus }) {
  const [open, setOpen] = useState(false);
  const ids = open ? g.ids : g.ids.slice(0, SHOW);
  return (
    <div className="py-2 border-t border-grey-border first:border-t-0">
      <p className="text-[10px] font-semibold text-text-secondary mb-1">
        <span className="text-text-muted">{g.out ? '→' : '←'}</span> {g.label} <span className="text-text-muted font-normal">· {g.ids.length.toLocaleString('en-IN')}</span>
      </p>
      <div className="flex flex-wrap gap-1">
        {ids.map((id) => {
          const n = nodeById.get(id);
          return (
            <button key={id} onClick={() => onFocus(id)} title={n?.description ?? id}
              className="text-[10px] px-1.5 py-0.5 rounded border border-grey-border bg-white hover:border-[#005EB8] hover:text-[#005EB8] text-text-primary max-w-full truncate">
              {n?.label ?? id}
            </button>
          );
        })}
        {g.ids.length > SHOW && (
          <button onClick={() => setOpen(!open)} className="text-[10px] px-1.5 py-0.5 text-[#005EB8] hover:underline">
            {open ? 'Fewer' : `+${(g.ids.length - SHOW).toLocaleString('en-IN')} more`}
          </button>
        )}
      </div>
    </div>
  );
}

export default function NodeDetail({ node, graph, nodeById, categories, onFocus, onClose }) {
  const groups = useMemo(() => relationshipGroups(graph.adjacency, node.id), [graph, node.id]);
  const cat = categories.find((c) => c.id === node.category);
  const type = node.kg ? graph.types[node.type] : null;
  const color = cat?.color ?? '#64748b';
  // For a market concept: the estate types that are instances of it.
  const evidence = node.tier === 'concept' ? (graph.adjacency.get(node.id) ?? []).filter((l) => l.label === 'instance of' || l.label === 'located in') : [];

  return (
    <div className="absolute top-3 right-3 bottom-3 w-80 z-40 bg-white border border-grey-border rounded-xl shadow-xl flex flex-col overflow-hidden">
      <div className="p-3.5 border-b border-grey-border">
        <div className="flex items-start gap-2">
          <div className="w-3 h-3 rounded-full flex-shrink-0 mt-1" style={{ background: color, boxShadow: '0 0 0 1px rgba(0,51,141,0.28)' }} />
          <p className="font-bold text-text-primary text-sm leading-snug flex-1 break-words">{node.label}</p>
          <button onClick={onClose} aria-label="Close" className="text-text-muted hover:text-text-primary"><X size={14} /></button>
        </div>
        <div className="flex flex-wrap gap-1 mt-2">
          <Chip color={color}>{cat?.label ?? node.category}</Chip>
          {type && <Chip color="#475569">{node.hub ? 'Type' : type.label}</Chip>}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {type ? (
          <div>
            <p className="text-[9px] font-bold text-text-muted uppercase tracking-widest mb-1">{node.hub ? 'Definition' : `What a ${type.label.toLowerCase()} is`}</p>
            <p className="text-[11px] text-text-secondary leading-relaxed">{type.definition || 'No definition yet.'}</p>
            {type.term && <p className="text-[10px] text-text-muted mt-1">Standard term {type.term}</p>}
          </div>
        ) : (
          <p className="text-[11px] text-text-secondary leading-relaxed">{node.description}</p>
        )}

        {node.hub && (
          <div>
            <p className="text-[9px] font-bold text-text-muted uppercase tracking-widest mb-1">In the estate</p>
            <p className="text-[11px] text-text-primary"><span className="font-bold">{type.count.toLocaleString('en-IN')}</span> {type.count === 1 ? 'record' : 'records'}, highlighted on the graph{type.count ? '' : '. None in the sample yet'}.</p>
            {type.props?.length > 0 && <p className="text-[10px] text-text-muted mt-1.5 leading-relaxed">Fields: {type.props.map(human).join(', ')}</p>}
          </div>
        )}

        {node.tier === 'instance' && node.props && (
          <div>
            <p className="text-[9px] font-bold text-text-muted uppercase tracking-widest mb-1">Record</p>
            <table className="w-full text-[10px]">
              <tbody>
                <tr className="border-t border-grey-border"><td className="py-1 pr-2 text-text-muted align-top">id</td><td className="py-1 text-text-primary break-all">{node.id}</td></tr>
                {Object.entries(node.props).map(([k, v]) => (
                  <tr key={k} className="border-t border-grey-border"><td className="py-1 pr-2 text-text-muted align-top whitespace-nowrap">{human(k)}</td><td className="py-1 text-text-primary break-words">{v}</td></tr>
                ))}
              </tbody>
            </table>
            <button onClick={() => onFocus(`type:${node.type}`)} className="mt-1.5 text-[10px] font-semibold text-[#005EB8] hover:underline">All {type.count.toLocaleString('en-IN')} of this type →</button>
          </div>
        )}

        {evidence.length > 0 && (
          <div>
            <p className="text-[9px] font-bold text-text-muted uppercase tracking-widest mb-1">Seen in the estate</p>
            <div className="space-y-1">
              {evidence.map((l) => {
                const n = nodeById.get(l.id);
                const t = n?.hub ? graph.types[n.type] : null;
                return (
                  <button key={l.id} onClick={() => onFocus(l.id)} className="w-full flex items-center gap-2 text-left text-[11px] px-2 py-1.5 rounded-lg border border-grey-border hover:border-[#005EB8]">
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: categories.find((c) => c.id === n?.category)?.color }} />
                    <span className="flex-1 truncate text-text-primary">{n?.label ?? l.id}</span>
                    <span className="text-[10px] text-text-muted">{t ? `${t.count.toLocaleString('en-IN')} records` : 'site'}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <p className="text-[9px] font-bold text-text-muted uppercase tracking-widest mb-0.5">Relationships</p>
          {groups.length === 0 ? <p className="text-[11px] text-text-muted">None recorded.</p>
            : groups.map((g) => <Group key={g.key} g={g} nodeById={nodeById} onFocus={onFocus} />)}
        </div>
      </div>

    </div>
  );
}
