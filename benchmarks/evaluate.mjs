import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { controller, parameters } from "./graph.mjs";
import { generations, courses } from "../generated-engine.mjs";
import model from "./model.json" with { type: "json" };
const bodies = readFileSync(new URL("bodies.jsonl", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
const test = bodies.filter((b) => b.split === "test");
assert.equal(test.length, 64);
assert.equal(new Set(bodies.map((b) => JSON.stringify([b.points, b.edges]))).size, bodies.length);
assert.equal(model.weights.length, parameters);
assert.equal(model.physics, 2);
const replay = (body, g, course, messages = true) =>
  generations({ ...body, course, policy: controller(messages), replay: g }).next().value.score /
  130;
const report = [];
for (const b of test) {
  for (const course of courses) {
    const full = replay(b, model.weights, course),
      withoutMessages = replay(b, model.weights, course, false);
    const baseline = generations({ ...b, course, seed: 17 }).next().value.best.score / 130;
    const reversed = replay(
      {
        ...b,
        edges: b.edges
          .slice()
          .reverse()
          .map(([a, b]) => [b, a]),
      },
      model.weights,
      course,
    );
    assert.equal(full, reversed);
    assert(Number.isFinite(full));
    report.push({ name: b.name, family: b.family, course, full, withoutMessages, baseline });
  }
}

const summary = {};
for (const name of ["full", "withoutMessages", "baseline"]) {
  const scores = report.map((r) => r[name]);
  summary[name] = {
    mean: scores.reduce((s, x) => s + x, 0) / scores.length,
    forward: scores.filter((x) => x > 0).length,
  };
}
summary.wins = report.filter((r) => r.full > r.baseline).length;
console.error(summary);
console.log(JSON.stringify({ summary, report }));
