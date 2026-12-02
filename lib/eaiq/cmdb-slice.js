// lib/eaiq/cmdb-slice.js — a SYNTHETIC stand-in for a CMDB extract. NOT part of the demo pack.
//
// The pack carries facility data only, but the live CRAH event "traverses to a business
// service", and the replay names that service (baggage reconciliation). Something has to
// say which servers sit in which racks and what runs on them; in production that is the
// CMDB. This slice is the smallest version of it: one service, one application, two
// components, six servers placed in DC01 racks by rack name.
//
// It is connected from cold. Its server placements cannot be resolved until the racks
// exist in the graph (the DC01 handover), so before then they are reported as pending,
// and impact assessment has nothing to traverse.

export const CMDB_SOURCE = 'cmdb:slice (synthetic stand-in, not in the pack)';
export const SERVICE = { id: 'BS-BRS', name: 'Baggage reconciliation', criticality: 1 };
const RACKS = ['DC01-RK-001', 'DC01-RK-006', 'DC01-RK-011', 'DC01-RK-016', 'DC01-RK-021', 'DC01-RK-026'];

/** The slice as graph nodes and links. `present` = Set of node ids already in the graph. */
export function cmdbGraph(present, loadedAt) {
  const N = new Map(); const E = []; const pending = [];
  const n = (id, type, props) => N.set(id, { type, props: { id, origin: 'external', created_at: loadedAt, source_file: CMDB_SOURCE, loaded_at: loadedAt, ...props } });
  const e = (s, r, d, extra = {}) => E.push([s, r, d, { origin: 'external', source_file: CMDB_SOURCE, loaded_at: loadedAt, ...extra }]);
  n(SERVICE.id, 'BusinessService', { name: SERVICE.name, criticality: SERVICE.criticality });
  n('APP-BRS', 'Application', { name: 'Baggage reconciliation system', app_tier: 1 });
  e('APP-BRS', 'DELIVERS', SERVICE.id);
  n('CMP-BRS-API', 'Component', { name: 'BRS matching service', component_kind: 'service' });
  n('CMP-BRS-DB', 'Component', { name: 'BRS database', component_kind: 'database' });
  e('CMP-BRS-API', 'PART_OF', 'APP-BRS'); e('CMP-BRS-DB', 'PART_OF', 'APP-BRS');
  RACKS.forEach((rack, i) => {
    const s = `SRV-BRS-${String(i + 1).padStart(2, '0')}`;
    n(s, 'Server', { name: s, server_kind: i < 4 ? 'application' : 'database', psu_count: 2 });
    e(i < 4 ? 'CMP-BRS-API' : 'CMP-BRS-DB', 'RUNS_ON', s);
    if (present.has(`RACK-${rack}`)) e(s, 'INSTALLED_IN', `RACK-${rack}`);
    else pending.push({ server: s, rack, reason: `rack ${rack} is not in the graph yet` });
  });
  return { nodes: N, edges: E, pending };
}
