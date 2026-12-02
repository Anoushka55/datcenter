// GET /api/eaiq/telemetry/points — the replay's point list (SYNTHETIC): each point's unit,
// baseline and thresholds, and its first frame. Lets a screen show what is bound, and the
// last known reading, before the live feed starts.
import { loadReplay } from '@/lib/eaiq/pack-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const r = await loadReplay();
  return Response.json({ points: r.points, first: r.frames[0], ticks: r.ticks, tickSeconds: r.tickSeconds, synthetic: true });
}
