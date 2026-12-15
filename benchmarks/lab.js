const compare = $("compare"),
  screen = $("trials"),
  slider = $("scrub");
const baseline = document.createElement("select");
baseline.id = "baseline";
baseline.setAttribute("aria-label", "Comparison");
for (const [id, title] of [
  ["search", "Best of 24 random controllers"],
  ["ablation", "Disable neighbor messages"],
  ["order", "Legacy spring order"],
  ["fixed", "V2 spring order"],
  ["rate", "V2 time step"],
])
  baseline.add(new Option(title, id));
$("daily").after(baseline);
function title() {
  $("title").textContent = "Locomotion lab";
  $("sub").textContent = "Draw a body and test a shared neural controller on it.";
  $("go").textContent = "Run comparison";
}
document.addEventListener("trackchange", title);
title();
const triangle = document.createElement("button");
triangle.textContent = "Nacho";
document.querySelector("#draw .group").append(triangle);
triangle.onclick = () => {
  remember();
  preset = -1;
  points = nacho.points.slice();
  edges = nacho.edges.slice();
  $("name").value = "Nacho";
  draw();
};
triangle.click();
baseline.value = "order";
let drawFrame,
  handle,
  start,
  paused = false;
const distance = (r) => (r.score / 130).toFixed(3);
function show(first, best, top, bottom, topLabel, bottomLabel, description, course = "meadow") {
  cancelAnimationFrame(handle);
  $("description").textContent = description;
  $("summary").textContent =
    topLabel +
    " · " +
    distance(first) +
    "    /    " +
    bottomLabel +
    " · " +
    distance(best) +
    " body lengths";
  compare.showModal();
  const w = screen.clientWidth,
    h = Math.min(420, Math.max(310, innerHeight * 0.46));
  screen.width = w * 2;
  screen.height = h * 2;
  const ctx = screen.getContext("2d");
  ctx.scale(2, 2);
  const heat = { first, best, top, bottom, topLabel, bottomLabel, course, gen: 1, duel: true };
  fit(heat, w, h);
  const draw = painter(ctx, w, h).raceFrame;
  drawFrame = (age) => {
    slider.value = age * 0.03;
    draw(heat, age);
  };
  $("again").click();
}
function frame(t) {
  const age = Math.max(0, Math.min(3500, t - start));
  drawFrame(age);
  if (age < 3500) handle = requestAnimationFrame(frame);
  else {
    paused = true;
    $("playback").textContent = "Play";
  }
}
function playFrom(age) {
  cancelAnimationFrame(handle);
  paused = false;
  start = performance.now() - age;
  $("playback").textContent = "Pause";
  handle = requestAnimationFrame(frame);
}
$("again").onclick = () => playFrom(0);
$("closeLab").onclick = () => compare.close();
compare.onclose = () => cancelAnimationFrame(handle);
$("playback").onclick = () => {
  if (paused) return playFrom(+slider.value === 105 ? 0 : +slider.value / 0.03);
  paused = true;
  cancelAnimationFrame(handle);
  $("playback").textContent = "Play";
};
slider.oninput = () => {
  if (!paused) $("playback").click();
  drawFrame(+slider.value / 0.03);
};
const trial = (b, replay, options = {}) => generations({ ...b, replay, ...options }).next().value;
const brain = (body, w = weights, messages = true) =>
  trial(body, w, { policy: controller(messages) });
$("go").onclick = () => {
  const body = { points: normalized(points), edges, course: $("course").value, ...anatomy() };
  const mode = baseline.value;
  if (mode === "search" || mode === "ablation") {
    const ablate = mode === "ablation";
    const first = ablate ? brain(body, weights, false) : generations(body).next().value.best;
    show(
      first,
      brain(body),
      body,
      body,
      ablate ? "No messages" : "Best of 24",
      "Shared brain",
      ablate
        ? "The same weights run twice. The upper lane receives no neighbor messages."
        : "The top lane tries 24 random rhythms for this body. The shared controller in the lower lane gets one attempt.",
      body.course,
    );
  } else {
    const physics = mode === "order" ? 1 : 2;
    const original =
      body.course === "meadow" &&
      JSON.stringify(points) === JSON.stringify(nacho.points) &&
      JSON.stringify(edges) === JSON.stringify(nacho.edges);
    const genes = original ? nacho.runs[0].genes : evolve({ ...body, physics: 1 }, 17, 30).genes;
    const best = trial(body, genes, { physics });
    let altered;
    if (mode === "rate") altered = trial(body, genes, { resolution: 2 });
    else {
      const flipped = [genes[0]];
      for (let i = genes.length - 2; i > 0; i -= 2) flipped.push(genes[i], genes[i + 1]);
      altered = trial(body, flipped, { physics, edges: body.edges.slice().reverse() });
    }
    const rate = mode === "rate";
    show(
      best,
      altered,
      body,
      body,
      rate ? "Standard" : "Original",
      rate ? "Double rate" : "Reversed",
      rate
        ? "Same muscles and body. The lower lane integrates twice as often."
        : "Reverse the springs and keep their muscle weights attached. Both lanes use the same generation 30 controller trained in v1.",
      body.course,
    );
  }
};
const { nodes, elite } = archive;
function anatomyFor(node) {
  const tips = node.points
    .map((_, i) => i)
    .filter((i) => node.edges.filter((e) => e.includes(i)).length === 1);
  return {
    ...node,
    kind: tips.length > 2 ? 0 : 1,
    head: tips.at(-1),
    ring: [],
    shoulders: [tips[0], tips[1]],
  };
}
function lineage(id, race) {
  let ids = [];
  for (let j = id; j !== undefined; j = nodes[j].parent) ids.unshift(j);
  $("family").replaceChildren();
  $("lineage").textContent = "Ancestry · " + ids.length + " designs";
  for (const button of $("map").querySelectorAll("button"))
    button.setAttribute("aria-pressed", +button.dataset.id === id);
  for (const [index, j] of ids.entries()) {
    const b = document.createElement("button"),
      node = nodes[j];
    b.textContent = index + 1 + ". " + node.change + " ";
    const score = document.createElement("span");
    score.textContent = node.score.toFixed(2);
    b.append(score);
    b.onclick = () => {
      for (const item of $("family").children) item.setAttribute("aria-pressed", item === b);
      const top = anatomyFor(nodes[0]),
        bottom = anatomyFor(node);
      show(
        brain(top, top.weights),
        brain(bottom, node.weights),
        top,
        bottom,
        "Founder",
        "Design " + (index + 1),
        bottom.points.length +
          " joints · " +
          Math.round(100 * node.airtime) +
          "% airborne. Scores come from the meadow track.",
      );
    };
    $("family").append(b);
  }
  if (race) $("family").lastChild.click();
}
function cell(text, tag = "span") {
  const element = document.createElement(tag);
  element.textContent = text;
  $("map").append(element);
  return element;
}
for (const t of ["Pts", "0%", "20%", "40%", "60%", "80%"]) cell(t);
for (let n = 3; n <= 12; n++) {
  cell(n);
  for (let j = 0; j < 5; j++) {
    const id = elite.find((i) => nodes[i].points.length === n && nodes[i].bin === j);
    if (id === undefined) {
      cell("·");
      continue;
    }
    const b = cell(nodes[id].score.toFixed(2), "button");
    b.dataset.id = id;
    b.setAttribute(
      "aria-label",
      n +
        " joints, " +
        Math.round(nodes[id].airtime * 100) +
        "% airborne, " +
        b.textContent +
        " lengths",
    );
    b.onclick = () => lineage(id, true);
  }
}
lineage(elite[0], false);
