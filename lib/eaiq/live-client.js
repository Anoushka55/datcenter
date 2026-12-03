// lib/eaiq/live-client.js — the browser end of the telemetry feed: one EventSource on
// /api/eaiq/telemetry, shared by every screen, driven by the demo store's live state.
// Pause closes the stream and remembers the tick; resume reopens it from the next tick.
import { demoStore } from './demo-store';
import { routeEvent } from './telemetry';

let es = null; let openKey = null;

function close() { if (es) { es.close(); es = null; openKey = null; } }

function open(from, speed) {
  close();
  openKey = `${from}|${speed}`;
  es = new EventSource(`/api/eaiq/telemetry?from=${from}&speed=${speed}`);
  es.addEventListener('meta', (m) => demoStore.getState().setPoints(JSON.parse(m.data).points));
  es.addEventListener('frame', (m) => {
    const f = JSON.parse(m.data);
    const pts = demoStore.getState().points ?? [];
    const routed = (f.events ?? []).map((e) => ({ ...routeEvent(e, pts), t: f.t, offset: f.offsetSeconds }));
    demoStore.getState().onFrame(f, routed);
  });
  es.addEventListener('end', () => { close(); demoStore.getState().setLive({ ended: true }); });
}

/** Keep the EventSource in step with the store. Returns an unsubscribe function. */
export function bindLive() {
  const sync = (s) => {
    const { started, paused, tick, speed } = s.live;
    if (!started || paused || !s.live.owner || s[s.live.owner].step !== 4) { close(); return; }
    const from = Math.max(0, tick + 1);
    if (!es) open(from, speed);
    else if (!openKey.endsWith(`|${speed}`)) open(from, speed);
  };
  sync(demoStore.getState());
  const unsub = demoStore.subscribe(sync);
  return () => { unsub(); close(); };
}

/** Jump the replay to a tick (for "skip to the escalator" / "skip to the CRAH"). */
export function skipTo(tick) {
  close();   // the store subscription reopens from the new tick
  demoStore.getState().setLive({ tick: tick - 1, paused: false, started: true, ended: false });
}
