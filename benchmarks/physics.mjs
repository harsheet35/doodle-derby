import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { courses, generations, ground, evolve } from "../generated-engine.mjs";
import fixtures from "./frozen.json" with { type: "json" };
import { verify } from "../verify.js";
import houses from "../generated-house.json" with { type: "json" };

assert(
  readFileSync(new URL("../generated-engine.mjs", import.meta.url), "utf8").startsWith(
    readFileSync(new URL("../engine.js", import.meta.url), "utf8"),
  ),
  "Run node build.mjs after editing engine.js",
);
const median = (values) => {
  const a = values.slice().sort((a, b) => a - b);
  return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2;
};
function simulate(body, genes) {
  const trial = generations({ ...body, replay: genes }).next().value;
  assert.equal(trial.frames.length, 106);
  assert(Number.isFinite(trial.score));
  for (const frame of trial.frames)
    for (const p of frame) {
      assert(Number.isFinite(p.x) && Number.isFinite(p.y));
      assert(p.y <= ground(body.course, p.x) + 1e-8, "ground penetration");
    }
  const mean = (f) => f.reduce((s, p) => s + p.x, 0) / f.length;
  assert.equal(mean(trial.frames[105]) - mean(trial.frames[15]), trial.score);
  return trial;
}
function flipGenes(g) {
  const rev = [g[0]];
  for (let i = g.length - 2; i > 0; i -= 2) rev.push(g[i], g[i + 1]);
  return rev;
}
const reversed = (edges) =>
  edges
    .slice()
    .reverse()
    .map(([a, b]) => [b, a]);
assert.equal(fixtures.length, 12);
const report = [];
for (const [physics, resolution] of [
  [1, 1],
  [1, 2],
  [2, 1],
])
  for (const course of courses) {
    const deltas = [],
      ratios = [],
      swaps = [];
    let worst;
    for (const { name, points, edges, runs } of fixtures) {
      assert.equal(runs.length, 5);
      for (const { seed, genes, score } of runs) {
        const body = { course, points, edges, physics, resolution };
        const base = simulate(body, genes);
        if (physics === 1 && resolution === 1 && course === "meadow")
          assert(Math.abs(base.score / 130 - score) < 1e-9, "v1 score changed");
        const reverse = simulate({ ...body, edges: reversed(edges) }, flipGenes(genes));
        if (physics === 2) assert.deepEqual(base, reverse, name + " edge order");
        const high = simulate({ ...body, resolution: resolution * 2 }, genes);
        const delta = Math.abs(base.score - high.score) / 130;
        const relative = delta / Math.max(1e-9, Math.abs(base.score / 130));
        deltas.push(delta);
        ratios.push(relative);
        swaps.push(Math.abs(base.score - reverse.score) / 130);
        if (!worst || delta > worst.delta) worst = { name, seed, delta };
      }
    }
    report.push({
      physics,
      hz: (physics === 1 ? 120 : 240) * resolution,
      course,
      n: deltas.length,
      orderMax: Math.max(...swaps),
      medianDelta: median(deltas),
      medianRatio: median(ratios),
      over10: ratios.filter((r) => r > 0.1).length,
      worst,
    });
  }
for (const { points, edges } of fixtures) {
  const base = evolve({ points, edges }, 17, 3);
  const rev = evolve({ points, edges: reversed(edges) }, 17, 3);
  assert.deepEqual(rev.genes, flipGenes(base.genes));
  assert.deepEqual(rev.best, base.best);
  assert.deepEqual(simulate({ points, edges, course: "meadow" }, base.genes), base.best);
}
for (const racer of Object.values(houses)) {
  assert.equal(verify(racer).score, racer.score);
  const { physics, ...body } = racer.body;
  if (physics === 1) assert.equal(verify({ ...racer, body }).score, racer.score);
  assert.equal(verify({ ...racer, body: { ...body, physics: 3 } }), undefined);
}
for (const course of courses) {
  const points = [
    { x: 0, y: 0 },
    ...Array.from({ length: 23 }, (_, i) => ({
      x: 65 * Math.cos((2 * Math.PI * i) / 23),
      y: 65 * Math.sin((2 * Math.PI * i) / 23),
    })),
  ];
  const edges = points.slice(1).map((_, i) => [0, i + 1]);
  const genes = Array.from({ length: 47 }, (_, i) => (i % 2 ? 100 : -100));
  const trial = simulate({ course, points, edges }, genes);
  assert(Math.abs(trial.score) < 30 * 130);
}
const still = simulate(
  {
    points: [
      { x: -65, y: 0 },
      { x: 65, y: 0 },
    ],
    edges: [[0, 1]],
    course: "meadow",
  },
  [0, 0, 0],
);
assert.equal(still.score, 0);
assert.equal(still.work, 0);
for (const row of report.filter((r) => r.physics === 2)) {
  const old = report.find((r) => r.physics === 1 && r.hz === 120 && r.course === row.course);
  assert(
    row.medianDelta < old.medianDelta && row.over10 < old.over10,
    "resolution regression on " + row.course,
  );
}
const meadow = report.find((r) => r.physics === 2 && r.course === "meadow");
assert(meadow.medianDelta < 0.06 && meadow.over10 <= 15, "Meadow resolution regression");
console.log(JSON.stringify(report, null, 2));
