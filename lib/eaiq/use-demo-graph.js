'use client';
// lib/eaiq/use-demo-graph.js — what the graph holds right now, derived from the demo store:
// the CMDB slice (connected from cold), the Maximo connector, the handovers, the live feed.
// Every screen reads presence, the scoreboard, the twin and impact from here, so both
// surfaces always agree.
import { useEffect, useMemo, useState } from 'react';
import { useDemo } from './demo-store';
import { cmdbGraph } from './cmdb-slice';
import { telemetryGraph, BINDINGS } from './telemetry';
import { buildTwin, mergeGraphs } from './dc-twin';
import { presentIn, score } from './scoreboard';
import { fmtInr } from '@/lib/nexus/format';

/** INR as an Indian finance audience reads it: full rupees below a lakh, lakh or crore above. */
export const inr = (n) => (n === null || n === undefined ? '—' : Math.abs(n) < 1e5 ? `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n)}` : fmtInr(n));
export const fmt = (n) => new Intl.NumberFormat('en-IN').format(n ?? 0);

const BOUND_RACKS = Object.values(BINDINGS).map((b) => b.rack).filter(Boolean);
let questionsCache = null;

/** A stand-in graph with one node per type and one link per name, for a source known only by its counts. */
function countsGraph(nodeTypes, rels) {
  return { nodes: new Map(Object.keys(nodeTypes).map((t) => [`#${t}`, { type: t, props: {} }])), edges: Object.keys(rels).map((r) => ['', r, '', {}]) };
}

export function useDemoGraph() {
  const s = useDemo();
  const [questions, setQuestions] = useState(questionsCache);
  useEffect(() => { if (!questionsCache) fetch('/eaiq/question_inputs.json').then((r) => r.json()).then((q) => { questionsCache = q; setQuestions(q); }); }, []);

  const dcIds = useMemo(() => new Set(s.dc01 ? s.dc01.res.mapped.nodes.keys() : []), [s.dc01]);
  const cmdb = useMemo(() => cmdbGraph(dcIds, '2026-12-02T09:00:00Z'), [dcIds]);
  const maximoG = useMemo(() => (s.maximo ? countsGraph(s.maximo.graph.node_types, s.maximo.graph.relationships) : null), [s.maximo]);
  const tele = useMemo(() => {
    if (!s.live.started || !s.points) return null;
    const present = new Set([...dcIds, ...(s.maximo?.graph.bound_assets ?? [])]);
    const frames = Object.values(s.events.reduce((acc, e) => { (acc[e.t] ??= { t: e.t, offsetSeconds: e.offset, events: [] }).events.push(e); return acc; }, {})).sort((a, b) => a.t - b.t);
    return telemetryGraph({ points: s.points, frames }, s.live.tick, present, '2026-12-02T10:00:00Z');
  }, [s.live.started, s.live.tick, s.points, s.events, dcIds, s.maximo]);

  const scoreNow = useMemo(() => (questions ? score(questions, presentIn(cmdb, maximoG, s.dc01?.res.mapped, s.pierb?.res.mapped, tele)) : null),
    [questions, cmdb, maximoG, s.dc01, s.pierb, tele]);
  const G = useMemo(() => (s.dc01 ? mergeGraphs(s.dc01.res.mapped, cmdb) : null), [s.dc01, cmdb]);
  const twin = useMemo(() => (s.dc01 && G ? buildTwin(s.dc01.rows, s.dc01.res, G, { boundRacks: BOUND_RACKS }) : null), [s.dc01, G]);
  return { ...s, cmdb, score: scoreNow, G, twin, boundRacks: BOUND_RACKS };
}
