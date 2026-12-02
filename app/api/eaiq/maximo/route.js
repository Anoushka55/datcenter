// GET /api/eaiq/maximo — the IBM Maximo connector's result on the demo pack's extract
// (SYNTHETIC airport): per-table mapping, graph counts, reconciliation, and the EAI view.
// Read-only. Used to restore state after a reload or a jump to a later demo beat.
import { maximoPack } from '@/lib/eaiq/pack-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json(await maximoPack());
}
