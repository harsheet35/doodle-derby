import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
mkdirSync("public", { recursive: true });
copyFileSync("derby.png", "public/derby.png");
const read = (f) => readFileSync(f, "utf8");
const page = read("index.html")
  .replace(
    '<link rel="stylesheet" href="style.css" />',
    () => "<style>" + read("style.css") + "</style>",
  )
  .replace(
    /<script src="(engine|app|online).js"><\/script>/g,
    (_, f) => "<script>" + read(f + ".js") + "</script>",
  );
writeFileSync("public/index.html", page);
writeFileSync(
  "generated-engine.mjs",
  read("engine.js") +
    "\nexport { ground, generations, courses, challenge, normalized, presets, bones, evolve };\n",
);

// Keep house ghosts reproducible without running their training loop on a page visit.
const { courses, presets, bones, normalized, evolve } = await import("./generated-engine.mjs");
const templates = [
  ["Pinchy", 0, 0, 3, [1, 5]],
  ["Sprout", 1, 1, 6],
  ["Nova", 2, 2, 0],
  ["Pogo", 3, 3, 1],
  ["Skitter", 4, 0, 2, [0, 4]],
];
const shapes = [
  ...presets,
  [
    [-50, 70],
    [0, -60],
    [65, 40],
  ],
  [
    [-80, 60],
    [-56, -5],
    [0, -60],
    [58, 0],
    [80, 60],
    [25, 70],
  ],
];
const skeletons = [
  ...bones,
  [
    [0, 1],
    [1, 2],
  ],
  [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
    [2, 5],
    [1, 3],
  ],
];
const houses = {};
for (const physics of [1, 2])
  for (const course of courses) {
    for (const [name, i, kind, head, shoulders = []] of templates) {
      const points = normalized(shapes[i].map(([x, y]) => ({ x, y })));
      const body = {
        physics,
        points,
        edges: skeletons[i],
        head,
        kind,
        shoulders,
        ring: kind === 2 ? points.map((_, j) => j) : [],
        name,
        course,
      };
      const { genes, gen, best } = evolve(body, 17, 12 + i * 3);
      houses[(physics === 1 ? "house-" : "house-v2-") + course + "-" + i] = {
        body,
        genes,
        gen,
        score: best.score / 130,
      };
    }
  }
writeFileSync("generated-house.json", JSON.stringify(houses));
