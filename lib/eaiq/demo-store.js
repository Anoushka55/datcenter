// lib/eaiq/demo-store.js — the demo's state, shared by both surfaces (the Command Centre
// and Enterprise Asset Intelligence). SYNTHETIC data throughout.
//
// What persists (localStorage) is small: each process's step, which sources have been loaded, and the
// live feed's position. The heavy results (Maximo mapping, handover ingestion) are recomputed
// from the pack files when a page loads, so a reload or a jump lands in the same state.
//
// Two processes, kept apart (see JOURNEYS): the Command Centre's (DC-01 handover, the twin,
// a CRAH failure) and Enterprise Asset Intelligence's (Maximo, readiness and the Pier B
// handover, an escalator bearing). Jumping to a step loads exactly what that step needs.
import { createStore } from 'zustand/vanilla';
import { persist, createJSONStorage } from 'zustand/middleware';
import { useStore } from 'zustand';
import { rowsFromWorkbook, ingest } from './cobie';

export const PACK_DOCS = {
  dc01: { file: 'COBie_DC01_handover.xlsx', siteid: 'DC01', surface: 'command-centre', title: 'DC-01 handover (COBie)' },
  pierb: { file: 'COBie_T2_PierB_handover.xlsx', siteid: 'EIA01', surface: 'eai', title: 'Terminal 2 Pier B handover (COBie)' },
};
export const CC_DC01 = '/command-center?facility=DC-01';
/**
 * Two separate processes, one per surface. Each has its own steps, progress and reset; the
 * only thing they share is the graph (and one telemetry replay, which plays the part of the
 * timeline that belongs to whichever process is live).
 */
export const JOURNEYS = {
  cc: {
    name: 'Command Centre', short: 'CC',
    steps: [
      { n: 1, title: 'Cold', home: CC_DC01 },
      { n: 2, title: 'Upload the handover', home: '/integrations?view=documents' },
      { n: 3, title: 'The twin lights up', home: CC_DC01 },
      { n: 4, title: 'Go live: CRAH failure', home: CC_DC01 },
    ],
    live: { from: 160, end: 194 },     // DC01-CRAH-001 stops at 170; situation raised at 190
  },
  eai: {
    name: 'Enterprise Asset Intelligence', short: 'EAI',
    steps: [
      { n: 1, title: 'Cold', home: '/eai/global-portfolio' },
      { n: 2, title: 'Connect Maximo', home: '/eai/integration-hub' },
      { n: 3, title: 'Still not a twin', home: '/eai/integration-hub' },
      { n: 4, title: 'Go live: escalator', home: '/eai/asset-lifecycle' },
    ],
    live: { from: 110, end: 156 },     // warning at 118, alarm at 150, work order proposed at 152
  },
};
export const SPEEDS = [1, 5, 10, 25];

const journey0 = { step: 1, held: [], done: false };
const initial = {
  cc: journey0,
  eai: journey0,
  maximoAt: null,                 // when the connector synced
  docs: { dc01: null, pierb: null },   // { loadedAt, name, fromPack }
  live: { started: false, paused: false, tick: -1, speed: 10, owner: null },   // owner: the process playing the feed
  classic: { cc: false, eai: false },   // the default view: the original screens and figures, steps hidden
};
const stopped = (live) => ({ ...live, started: false, paused: false, ended: false, tick: -1, owner: null });

let XLSX = null; let spec = null;
async function getSpec() { spec ??= await fetch('/eaiq/cobie_spec.json').then((r) => r.json()); return spec; }
async function getXLSX() { XLSX ??= await import('xlsx'); return XLSX; }

/** Parse and map a handover workbook. `source` is a File or null (the pack's own file). Reports each stage. */
export async function ingestWorkbook(kind, source, onStage = () => {}) {
  const doc = PACK_DOCS[kind];
  const [x, sp] = await Promise.all([getXLSX(), getSpec()]);
  onStage('parse');
  const buf = source ? await source.arrayBuffer() : await fetch(`/eaiq/pack/${doc.file}`).then((r) => r.arrayBuffer());
  const rows = rowsFromWorkbook(x, x.read(buf, { type: 'array' }), sp);
  const name = source?.name ?? doc.file;
  onStage('validate');
  const loadedAt = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  onStage('resolve');
  const res = ingest(rows, sp, name, loadedAt, doc.siteid);
  onStage('map');
  return { rows, res, name, loadedAt };
}

export const demoStore = createStore(persist((set, get) => ({
  ...initial,
  // runtime only (not persisted)
  maximo: null, dc01: null, pierb: null, frame: null, events: [], points: null, hydrated: false,

  /** Move a process forward (never back) to `step`. */
  advance: (j, step) => set((s) => ({ [j]: { ...s[j], step: Math.max(s[j].step, step) } })),

  /** After a sync stream finishes, or when restoring. */
  setMaximo: (maximo) => set({ maximo, maximoAt: maximo.loaded_at }),
  async loadMaximo() {
    if (get().maximo) return get().maximo;
    const m = await fetch('/api/eaiq/maximo').then((r) => r.json());
    set({ maximo: m, maximoAt: get().maximoAt ?? m.loaded_at });
    return m;
  },
  async loadDoc(kind, source = null, onStage) {
    const out = await ingestWorkbook(kind, source, onStage);
    set((s) => ({ [kind]: out, docs: { ...s.docs, [kind]: { loadedAt: out.loadedAt, name: out.name, fromPack: !source } } }));
    return out;
  },
  /** Restore runtime results for what the persisted state says is loaded. */
  async hydrate() {
    const s = get();
    const jobs = [];
    if (s.maximoAt && !s.maximo) jobs.push(get().loadMaximo());
    for (const kind of Object.keys(PACK_DOCS)) if (s.docs[kind] && !s[kind]) jobs.push(ingestWorkbook(kind, null).then((out) => set({ [kind]: out })));
    // a live step that has run keeps its bound points across a reload, even while the feed is paused
    if (s.live.owner && s.live.started && !s.points) jobs.push(fetch('/api/eaiq/telemetry/points').then((r) => r.json()).then((d) => set({ points: d.points })));
    await Promise.all(jobs);
    set({ hydrated: true });
  },

  // live feed position (the EventSource itself lives in lib/eaiq/live-client.js)
  // events later than this frame are dropped, so skipping back un-fires them
  onFrame: (frame, routed) => set((s) => ({ frame, live: { ...s.live, tick: frame.t }, events: [...routed, ...s.events.filter((e) => e.t < frame.t)].slice(0, 40) })),
  setPoints: (points) => set({ points }),
  setLive: (patch) => set((s) => ({ live: { ...s.live, ...patch } })),

  /**
   * Go to the START of a step in one process: load what its earlier steps produced, nothing
   * more, so the presenter performs the step's own action. The other process is untouched,
   * except that only one process can play the live feed at a time.
   */
  async goTo(j, step) {
    const s = get();
    if (j === 'cc') {
      if (step < 3) set({ dc01: null, docs: { ...get().docs, dc01: null } });
      else if (!s.dc01) await get().loadDoc('dc01');
    } else {
      if (step < 3) set({ maximo: null, maximoAt: null });
      else if (!s.maximo) await get().loadMaximo();
      if (step < 4) set({ pierb: null, docs: { ...get().docs, pierb: null } });
      else if (!s.pierb) await get().loadDoc('pierb');
    }
    const other = j === 'cc' ? 'eai' : 'cc';
    set((x) => {
      const out = { [j]: { step, held: [], done: false } };
      if (step === 4) {
        out.live = { ...x.live, owner: j, started: true, paused: false, ended: false, tick: JOURNEYS[j].live.from - 1 };
        out.events = []; out.frame = null;
        if (x.live.owner === other && x[other].step === 4 && !x[other].done) out[other] = { ...x[other], step: 3, done: false };
      } else if (x.live.owner === j) {
        out.live = stopped(x.live); out.events = []; out.frame = null;
      }
      return out;
    });
  },
  setClassic: (j, on) => set((s) => ({ classic: { ...s.classic, [j]: on } })),
  hold: (j, key) => set((s) => ({ [j]: { ...s[j], held: [...s[j].held, key] } })),
  finish: (j) => set((s) => ({ [j]: { ...s[j], done: true }, live: s.live.owner === j ? { ...s.live, paused: true } : s.live })),
  /** Back to cold for one process only. */
  reset: (j) => set((s) => {
    const out = { [j]: journey0 };
    if (j === 'cc') Object.assign(out, { dc01: null, docs: { ...s.docs, dc01: null } });
    else Object.assign(out, { maximo: null, maximoAt: null, pierb: null, docs: { ...s.docs, pierb: null } });
    if (s.live.owner === j) Object.assign(out, { live: stopped(s.live), events: [], frame: null });
    return out;
  }),
}), {
  name: 'eaiq-demo-v2',
  storage: createJSONStorage(() => localStorage),
  skipHydration: true,             // rehydrated after mount (DemoProvider) so server and client first renders agree
  partialize: (s) => ({ cc: s.cc, eai: s.eai, maximoAt: s.maximoAt, docs: s.docs, live: s.live, events: s.events, classic: s.classic }),
}));

export function useDemo(selector = (s) => s) { return useStore(demoStore, selector); }
