// lib/eaiq/demo-store.js — the demo's state, shared by both surfaces (the Command Centre
// and Enterprise Asset Intelligence). SYNTHETIC data throughout.
//
// What persists (localStorage) is small: the beat, which sources have been loaded, and the
// live feed's position. The heavy results (Maximo mapping, handover ingestion) are recomputed
// from the pack files when a page loads, so a reload or a jump lands in the same state.
//
// Beats: 1 cold, 2 Maximo connected, 3 still not a twin, 4 handover uploaded, 5 twin lit,
// 6 live. Jumping to a beat loads exactly what that beat needs, instantly.
import { createStore } from 'zustand/vanilla';
import { persist, createJSONStorage } from 'zustand/middleware';
import { useStore } from 'zustand';
import { rowsFromWorkbook, ingest } from './cobie';

export const PACK_DOCS = {
  dc01: { file: 'COBie_DC01_handover.xlsx', siteid: 'DC01', surface: 'command-centre', title: 'DC-01 handover (COBie)' },
  pierb: { file: 'COBie_T2_PierB_handover.xlsx', siteid: 'EIA01', surface: 'eai', title: 'Terminal 2 Pier B handover (COBie)' },
};
export const BEATS = [
  { n: 1, title: 'Cold', home: '/eai/global-portfolio' },
  { n: 2, title: 'Connect Maximo', home: '/eai/integration-hub' },
  { n: 3, title: 'Still not a twin', home: '/eai/integration-hub' },
  { n: 4, title: 'Upload the handover', home: '/integrations?view=documents' },
  { n: 5, title: 'The twin lights up', home: '/command-center?facility=DC-01' },
  { n: 6, title: 'Go live', home: '/eai/asset-lifecycle' },
];
export const SPEEDS = [1, 5, 10, 25];

const initial = {
  beat: 1,
  maximoAt: null,                 // when the connector synced
  docs: { dc01: null, pierb: null },   // { loadedAt, name, fromPack }
  live: { started: false, paused: false, tick: -1, speed: 10 },
  autoPhase: null,                // beat 6: 'escalator' (EAI), then 'crah' (Command Centre), then 'done'
  held: [],                       // auto-advances the presenter chose to stay on
};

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

  setBeat: (beat) => set({ beat }),
  advance: (beat) => set((s) => ({ beat: Math.max(s.beat, beat) })),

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
    await Promise.all(jobs);
    set({ hydrated: true });
  },

  // live feed position (the EventSource itself lives in lib/eaiq/live-client.js)
  // events later than this frame are dropped, so skipping back un-fires them
  onFrame: (frame, routed) => set((s) => ({ frame, live: { ...s.live, tick: frame.t }, events: [...routed, ...s.events.filter((e) => e.t < frame.t)].slice(0, 40) })),
  setPoints: (points) => set({ points }),
  setLive: (patch) => set((s) => ({ live: { ...s.live, ...patch } })),

  /**
   * Go to the START of a beat: load what the earlier beats produced, nothing more, so the
   * presenter performs the beat's own action (beat 2: sync Maximo; beat 4: load the handover).
   * Beat 6 starts the live feed a little before the escalator bearing starts to alarm.
   */
  async goTo(beat) {
    const s = get();
    if (beat < 3) set({ maximo: null, maximoAt: null });
    else if (!s.maximo) await get().loadMaximo();
    if (beat < 5) set({ dc01: null, pierb: null, docs: { dc01: null, pierb: null } });
    else if (!s.dc01) await get().loadDoc('dc01');
    set((x) => ({ beat, held: [], events: [], frame: null, autoPhase: beat === 6 ? 'escalator' : null,
      live: beat === 6 ? { ...x.live, started: true, paused: false, ended: false, tick: 109 } : { ...x.live, started: false, paused: false, ended: false, tick: -1 } }));
  },
  jumpTo(beat) { return get().goTo(beat); },
  hold: (key) => set((s) => ({ held: [...s.held, key] })),
  setPhase: (autoPhase) => set({ autoPhase }),
  reset: () => set({ ...initial, held: [], maximo: null, dc01: null, pierb: null, frame: null, events: [] }),
}), {
  name: 'eaiq-demo-v1',
  storage: createJSONStorage(() => localStorage),
  skipHydration: true,             // rehydrated after mount (DemoProvider) so server and client first renders agree
  partialize: (s) => ({ beat: s.beat, maximoAt: s.maximoAt, docs: s.docs, live: s.live, autoPhase: s.autoPhase, held: s.held }),
}));

export function useDemo(selector = (s) => s) { return useStore(demoStore, selector); }
