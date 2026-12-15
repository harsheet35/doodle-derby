import { readFileSync, writeFileSync } from "node:fs";
import { controller } from "./graph.mjs";
import model from "./model.json" with { type: "json" };
import archive from "./archive.json" with { type: "json" };
import fixtures from "./frozen.json" with { type: "json" };
const read = (path) => readFileSync(path, "utf8");
const lab = read("index.html")
  .replace("<title>Doodle Derby</title>", "<title>Doodle Derby · Locomotion lab</title>")
  .replace(
    '<link rel="stylesheet" href="style.css" />',
    () => "<style>" + read("style.css") + read("benchmarks/lab.css") + "</style>",
  )
  .replace(/<aside>[\s\S]*?<\/aside>/, () => read("benchmarks/lab.html"))
  .replace(
    /<script src="(engine|app).js"><\/script>/g,
    (_, file) => "<script>" + read(file + ".js") + "</script>",
  )
  .replace(
    '<script src="online.js"></script>',
    () =>
      '<script type="module">' +
      controller.toString() +
      "\nconst weights=" +
      JSON.stringify(model.weights) +
      ",nacho=" +
      JSON.stringify(fixtures.find((f) => f.name === "Nacho")) +
      ",archive=" +
      JSON.stringify(archive) +
      ";\n" +
      read("benchmarks/lab.js") +
      "</script>",
  );
writeFileSync(process.argv[2] || "public/lab.html", lab);
