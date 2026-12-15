import { writeFileSync } from "node:fs";
import { controller, parameters, generator } from "./graph.mjs";
import { generations, courses, normalized } from "../generated-engine.mjs";

const rand = generator(9317),
  pick = (n) => Math.floor(rand() * n),
  noise = () => rand() + rand() - 1;
function body(i, split) {
  const n = 3 + pick(8),
    family = split === "test" ? (i < 32 ? "loop" : "hub") : ["chain", "tree", "loop"][i % 3];
  const points = normalized(
    Array.from({ length: n }, (_, j) => {
      const angle = (2 * Math.PI * j) / n;
      return family === "loop" || family === "hub"
        ? { x: Math.cos(angle) * (0.5 + rand()), y: Math.sin(angle) * (0.5 + rand()) }
        : { x: j / n, y: rand() };
    }),
  );
  const edges = points
    .slice(1)
    .map((_, j) => [family === "hub" ? 0 : family === "tree" ? pick(j + 1) : j, j + 1]);
  if (family === "loop") edges.push([n - 1, 0]);
  return { name: split + i, split, family, points, edges };
}
const make = (n, split) => Array.from({ length: n }, (_, i) => body(i, split));
const train = make(96, "train"),
  valid = make(24, "validation"),
  test = make(64, "test");
const replay = (body, g, course, messages = true) =>
  generations({ ...body, course, policy: controller(messages), replay: g }).next().value.score /
  130;
function fitness(batch, g) {
  let score = 0;
  for (const [b, course] of batch) {
    const value = replay(b, g, course);
    score += Math.asinh(value);
  }
  return score / batch.length;
}
const initial = () => Array.from({ length: parameters }, () => noise() * 1.5);
let elite = [],
  champion,
  history = [];
const validation = valid.flatMap((b) => courses.map((course) => [b, course]));
for (let gen = 0; gen < 120; gen++) {
  const batch = Array.from({ length: 12 }, (_, i) => [
    train[pick(train.length)],
    i < 6 ? "meadow" : courses[1 + pick(2)],
  ]);
  const pool = Array.from({ length: 24 }, (_, i) => {
    const p = elite[i % 4];
    const g =
      !p || i >= 22
        ? initial()
        : i < 4
          ? p.g
          : p.g.map((v) => v + noise() * (i % 3 === 0 ? 0.06 : i % 3 === 1 ? 0.23 : 0.7));
    return { g, score: fitness(batch, g) };
  });
  elite = pool.sort((a, b) => b.score - a.score).slice(0, 4);
  if (gen % 4 === 3) {
    const g = elite[0].g,
      score = fitness(validation, g);
    history.push({ gen: gen + 1, score });
    if (!champion || score > champion.score) champion = { g, score, gen: gen + 1 };
  }
}
const model = { physics: 2, seed: 9317, gen: champion.gen, weights: champion.g };
function output(name, text) {
  writeFileSync(new URL(name, import.meta.url), text + "\n");
}
output("model.json", JSON.stringify(model));
output("bodies.jsonl", [...train, ...valid, ...test].map((b) => JSON.stringify(b)).join("\n"));
console.log(JSON.stringify(history));
