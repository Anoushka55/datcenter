// GET /api/eaiq/telemetry?from=0&speed=10 — the deterministic telemetry replay
// (data/eaiq-pack/telemetry_replay.json, SYNTHETIC) as Server-Sent Events.
// One-way data, a plain route handler, no custom server. Each event carries one frame
// (readings for all 14 points plus any events firing at that tick) and its tick as the
// event id, so a browser that reconnects resumes from Last-Event-ID. `speed` divides the
// replay's 5-second interval (1 = real time). After the last frame the stream ends.
import { loadReplay } from '@/lib/eaiq/pack-server';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const url = new URL(request.url);
  const replay = await loadReplay();
  const resume = Number(request.headers.get('last-event-id'));
  const from = Number.isFinite(resume) && request.headers.get('last-event-id') ? resume + 1 : Math.max(0, Number(url.searchParams.get('from') ?? 0));
  const speed = Math.max(1, Math.min(50, Number(url.searchParams.get('speed') ?? 10)));
  const interval = (replay.tickSeconds * 1000) / speed;
  const enc = new TextEncoder();
  let timer = null;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(enc.encode(`retry: 2000\nevent: meta\ndata: ${JSON.stringify({ ticks: replay.ticks, tickSeconds: replay.tickSeconds, speed, points: replay.points, synthetic: true })}\n\n`));
      let t = from;
      const tick = () => {
        if (request.signal.aborted) return;
        const f = replay.frames[t];
        if (!f) { controller.enqueue(enc.encode('event: end\ndata: {}\n\n')); controller.close(); return; }
        controller.enqueue(enc.encode(`id: ${f.t}\nevent: frame\ndata: ${JSON.stringify(f)}\n\n`));
        t += 1; timer = setTimeout(tick, interval);
      };
      tick();
    },
    cancel() { clearTimeout(timer); },
  });
  request.signal.addEventListener('abort', () => clearTimeout(timer));
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' } });
}
