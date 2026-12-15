import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const folder = process.argv[2];
if (!folder) throw new Error("Supply an output directory");
for (const name of ["model", "dataset"]) mkdirSync(join(folder, name), { recursive: true });
const source = (f) => new URL(f, import.meta.url);
for (const [src, dst] of [
  ["model.json", "model/model.json"],
  ["graph.mjs", "model/graph.mjs"],
  ["../generated-engine.mjs", "model/generated-engine.mjs"],
  ["MODEL.md", "model/README.md"],
  ["DATA.md", "dataset/README.md"],
])
  copyFileSync(source(src), join(folder, dst));
const rows = readFileSync(source("bodies.jsonl"), "utf8").trim().split("\n");
for (const split of ["train", "validation", "test"])
  writeFileSync(
    join(folder, "dataset", split + ".jsonl"),
    rows.filter((row) => JSON.parse(row).split === split).join("\n") + "\n",
  );
