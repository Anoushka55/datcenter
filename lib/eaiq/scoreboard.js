// lib/eaiq/scoreboard.js — the demo's progress meter: how many of the graph's 36 acceptance
// questions the data loaded so far can answer.
//
// public/eaiq/question_inputs.json (eaiq-kg/pack.py) lists, for each question, the node types
// and links its query and engine read, taken from the question source. A question counts as
// answerable when every one of those types has at least one node in the graph and every link
// at least one instance. That is a necessary condition, not proof the answer is right: it says
// the data the question needs is present. Platform-produced types (Fact, Answer) are not counted.

/** The node types and link names present in one or more graphs ({ nodes: Map, edges: [] }). */
export function presentIn(...graphs) {
  const labels = new Set(); const rels = new Set();
  for (const g of graphs) if (g) { for (const n of g.nodes.values()) labels.add(n.type); for (const e of g.edges) rels.add(e[1]); }
  return { labels, rels };
}

export function score(questions, present) {
  const per = questions.map((q) => {
    const need = [...q.labels.map((l) => ['type', l]), ...q.relationships.map((r) => ['link', r])];
    const missing = need.filter(([k, v]) => !(k === 'type' ? present.labels : present.rels).has(v));
    // a question that reads only the platform's own answers and facts (Q29, Q34) has nothing to
    // run on until some source is connected, so an empty graph answers nothing
    const answerable = missing.length === 0 && (need.length > 0 || present.labels.size > 0);
    return { id: q.id, title: q.title, answerable, needs: need.length, has: need.length - missing.length, missing: missing.map(([k, v]) => `${v}`) };
  });
  const needs = per.reduce((s, q) => s + q.needs, 0); const has = per.reduce((s, q) => s + q.has, 0);
  const blockers = {};
  for (const q of per) for (const m of q.missing) blockers[m] = (blockers[m] ?? 0) + 1;
  return { total: per.length, answerable: per.filter((q) => q.answerable).length, inputs_pct: needs ? Math.round((100 * has) / needs) : 0,
    questions: per, blockers: Object.entries(blockers).sort(([, a], [, b]) => b - a).map(([input, questions]) => ({ input, questions })) };
}
