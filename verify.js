import { generations, courses, evolve, challenge } from "./generated-engine.mjs";

export function verify(data) {
  const { body, gen } = data;
  let genes = data.genes;
  if (!body) return;
  const { points, edges, course, name, kind, ring, shoulders, head } = body;
  if (
    !courses.includes(course) ||
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 16 ||
    !/^[\p{L}\p{M}\p{N} ._'-]+$/u.test(name)
  )
    return;
  if (
    !Array.isArray(points) ||
    points.length < 2 ||
    points.length > 24 ||
    !Array.isArray(edges) ||
    edges.length < points.length - 1 ||
    edges.length > 48
  )
    return;
  if (
    !Number.isSafeInteger(gen) ||
    gen < 1 ||
    !Array.isArray(genes) ||
    genes.length !== 2 * edges.length + 1 ||
    !genes.every((v) => Number.isFinite(v) && Math.abs(v) <= 100)
  )
    return;
  const valid = (i) => Number.isInteger(i) && i >= 0 && i < points.length;
  if (
    !valid(head) ||
    ![0, 1, 2, 3].includes(kind) ||
    !Array.isArray(ring) ||
    !Array.isArray(shoulders) ||
    !ring.every(valid) ||
    !shoulders.every(valid)
  )
    return;
  if (kind === 0 ? shoulders.length !== 2 : shoulders.length !== 0) return;
  if (kind === 2 ? ring.length < 3 || new Set(ring).size !== ring.length : ring.length !== 0)
    return;
  if (
    !points.every(
      (p) =>
        p &&
        Number.isFinite(p.x) &&
        Number.isFinite(p.y) &&
        Math.max(Math.abs(p.x), Math.abs(p.y)) < 10000,
    )
  )
    return;
  const span = (k) => Math.max(...points.map((p) => p[k])) - Math.min(...points.map((p) => p[k]));
  if (Math.abs(Math.max(span("x"), span("y")) - 130) > 1e-5) return;
  const graph = points.map(() => new Set());
  for (const pair of edges) {
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(valid)) return;
    const [a, b] = pair;
    if (graph[a].has(b) || Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y) < 1)
      return;
    graph[a].add(b);
    graph[b].add(a);
  }
  const seen = new Set([0]);
  for (const a of seen) for (const b of graph[a]) seen.add(b);
  if (seen.size !== points.length) return;
  const { physics = 1 } = body;
  if (physics !== 1 && physics !== 2) return;
  const clean = {
    physics,
    points: points.map(({ x, y }) => ({ x, y })),
    edges,
    course,
    name: name.trim(),
    kind,
    ring,
    shoulders,
    head,
  };
  if (body.day !== undefined) {
    const today = challenge();
    if (body.day !== today.day || course !== today.course || gen !== 30 || points.length > 12)
      return;
    clean.day = today.day;
    // Regenerate the daily champion. A generation label alone cannot prove a training budget.
    genes = evolve(clean, today.seed, 30).genes;
  }
  const score = generations({ ...clean, replay: genes }).next().value.score / 130;
  if (!Number.isFinite(score) || Math.abs(score) > 30) return;
  return { body: clean, genes, gen, score };
}
