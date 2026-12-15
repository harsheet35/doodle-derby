import { generations, normalized } from "../generated-engine.mjs";
import { controller, generator } from "./graph.mjs";
import model from "./model.json" with { type: "json" };
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const rand = generator(741),
  pick = (n) => Math.floor(rand() * n),
  noise = () => rand() + rand() - 1;
const root = {
  points: [
    { x: -65, y: 0 },
    { x: 0, y: -84 },
    { x: 65, y: 0 },
  ],
  edges: [
    [0, 1],
    [1, 2],
  ],
  weights: model.weights,
};
function mutate(parent) {
  const points = parent.points.map((p) => ({ ...p }));
  let edges = parent.edges;
  const leaf = points
    .map((_, i) => i)
    .filter((i) => edges.filter((e) => e.includes(i)).length === 1);
  const r = rand();
  let change;
  if (points.length < 12 && r < 0.24) {
    const a = pick(points.length),
      p = points[a],
      phi = rand() * 2 * Math.PI,
      len = 35 + 60 * rand();
    edges = [...edges, [a, points.length]];
    points.push({ x: p.x + Math.cos(phi) * len, y: p.y + Math.sin(phi) * len });
    change = "Added limb";
  } else if (leaf.length && points.length > 3 && r < 0.38) {
    const i = leaf[pick(leaf.length)];
    points.splice(i, 1);
    edges = edges.filter((e) => !e.includes(i)).map((e) => e.map((j) => (j > i ? j - 1 : j)));
    change = "Removed limb";
  } else if (r < 0.76) {
    const p = points[pick(points.length)];
    p.x += noise() * 47;
    p.y += noise() * 47;
    change = "Moved joint";
  } else change = "Retuned controller";
  const weights = parent.weights.map((w) => w + (rand() < 0.18 ? noise() * 0.42 : 0));
  return { points: normalized(points), edges, weights, change, parent: parent.id };
}
const archive = new Map(),
  history = [];
for (let i = 0; i < 1800; i++) {
  const candidate =
    i === 0
      ? { ...root, change: "Founder" }
      : mutate(history[Array.from(archive.values())[pick(archive.size)]]);
  const { points, edges, weights } = candidate;
  if (edges.some(([a, b]) => Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y) < 8))
    continue;
  const trial = generations({ points, edges, policy: controller(), replay: weights }).next().value;
  const bin = Math.min(4, Math.floor(trial.airtime * 5)),
    key = points.length + "-" + bin;
  const score = trial.score / 130;
  assert(Number.isFinite(score));
  if (archive.has(key) && history[archive.get(key)].score >= score) continue;
  const id = history.length;
  history.push({ ...candidate, id, bin, score, airtime: trial.airtime });
  archive.set(key, id);
}
const elite = [...archive.values()].sort((a, b) => history[b].score - history[a].score);
const keep = new Set();
for (let id of elite)
  while (id !== undefined && !keep.has(id)) {
    keep.add(id);
    id = history[id].parent;
  }
const nodes = Object.fromEntries([...keep].map((id) => [id, history[id]]));
writeFileSync(new URL("archive.json", import.meta.url), JSON.stringify({ elite, nodes }) + "\n");
console.log({
  cells: elite.length,
  kept: keep.size,
  founder: history[0].score,
  leader: history[elite[0]].score,
});
