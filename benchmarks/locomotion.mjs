import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { availableParallelism } from "node:os";
import assert from "node:assert/strict";
import { generations, evolve } from "../generated-engine.mjs";
import fixtures from "./frozen.json" with { type: "json" };

const conditions = {
  meadow: {},
  hills: { course: "hills" },
  hurdles: { course: "blocks" },
  shiftedHills: { course: "hills", terrainScale: 1.2, offset: 12 },
  ice: { friction: 0.28 },
  heavy: { gravity: 1140 },
  push: { shove: -180 },
  passiveEdge: { damage: 0 },
};
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
function measure(body, genes, environment) {
  const trial = generations({ ...body, ...environment, replay: genes }).next().value;
  const distance = trial.score / 130;
  assert(Number.isFinite(distance) && Number.isFinite(trial.work));
  const center = (i) => mean(trial.frames[i].map((p) => p.x)) / 130;
  return {
    distance,
    finalSecond: center(105) - center(75),
    work: trial.work,
    airtime: trial.airtime,
  };
}
function run({ points, edges, name }, seed) {
  const body = { points, edges };
  const result = { name, seed };
  for (const mode of ["random", "rhythm", "reflex"]) {
    const settings = { ...body, reflex: mode === "reflex", randomSearch: mode === "random" };
    const { first, best, genes } = evolve(settings, seed, 30);
    const tests = Object.fromEntries(
      Object.entries(conditions).map(([key, params]) => [key, measure(settings, genes, params)]),
    );
    assert.equal(tests.meadow.distance, best.score / 130);
    assert(best.score >= first.score);
    result[mode] = { initial: first.score / 130, tests };
  }
  return result;
}
if (isMainThread) {
  const jobs = fixtures.flatMap((fixture, i) => fixture.runs.map(({ seed }) => [i, seed]));
  const count = Math.min(4, availableParallelism());
  const chunks = await Promise.all(
    Array.from(
      { length: count },
      (_, k) =>
        new Promise((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url), {
            workerData: jobs.filter((_, j) => j % count === k),
          });
          worker.on("message", resolve);
          worker.on("error", reject);
          worker.on("exit", (code) => {
            if (code) reject(Error("Worker exit " + code));
          });
        }),
    ),
  );
  const rows = chunks.flat().sort((a, b) => a.name.localeCompare(b.name) || a.seed - b.seed);
  assert.equal(rows.length, 60);
  const summary = {};
  for (const mode of ["random", "rhythm", "reflex"]) {
    const trials = rows.map((row) => row[mode].tests);
    const work = mean(trials.map((t) => t.meadow.work));
    const distances = Object.fromEntries(
      Object.keys(conditions).map((k) => [k, mean(trials.map((t) => t[k].distance))]),
    );
    summary[mode] = {
      initial: mean(rows.map((r) => r[mode].initial)),
      ...distances,
      worst: mean(trials.map((t) => Math.min(...Object.values(t).map((q) => q.distance)))),
      speed: distances.meadow / 3,
      airtime: mean(trials.map((t) => t.meadow.airtime)),
      lengthsPer100kWork: (distances.meadow * 100000) / work,
      afterPush: mean(trials.map((t) => t.push.finalSecond - t.meadow.finalSecond)),
      failures: trials.filter((t) => Object.values(t).some((q) => q.distance <= 0)).length,
    };
  }
  for (const mode of ["random", "reflex"]) {
    summary[mode].winsVsRhythm = rows.filter(
      (row) =>
        mean(Object.values(row[mode].tests).map((q) => q.distance)) >
        mean(Object.values(row.rhythm.tests).map((q) => q.distance)),
    ).length;
  }
  console.error(JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ conditions, summary, rows }));
} else parentPort.postMessage(workerData.map(([i, seed]) => run(fixtures[i], seed)));
