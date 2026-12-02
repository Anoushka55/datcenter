// GET /api/eaiq/maximo/sync — a sync of the Maximo connector as Server-Sent Events.
// The extract is read and mapped for real; the events then report each table as it
// lands (rows read, nodes and links written, running totals), paced so the counts can
// be watched. Then the reconciliation, then the result. ?pace=0 sends without pauses.
import { maximoPack } from '@/lib/eaiq/pack-server';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const pace = Math.max(0, Math.min(2000, Number(new URL(request.url).searchParams.get('pace') ?? 350)));
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event, data) => controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      try {
        send('start', { connector: 'IBM Maximo', mode: 'read-only', synthetic: true });
        const p = await maximoPack();
        let nodes = 0; let edges = 0; let rows = 0;
        for (const t of p.tables) {
          if (request.signal.aborted) return;
          nodes += t.nodes; edges += t.edges; rows += t.rows;
          send('table', { ...t, totals: { rows, nodes, edges } });
          await wait(pace);
        }
        // the connector's own records (source system, sites) are written before the first table
        send('totals', { rows, nodes: p.graph.nodes, edges: p.graph.edges });
        await wait(pace);
        send('reconciliation', p.reconciliation);
        send('done', { loaded_at: p.loaded_at, graph: p.graph, view: p.view });
      } catch (err) {
        send('error', { message: err.message });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' } });
}
