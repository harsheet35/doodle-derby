const $ = (id) => document.getElementById(id),
  canvas = $("view"),
  ctx = canvas.getContext("2d");
const ink = "#20221e",
  blue = "#4248ee";
let W,
  H,
  points = [],
  edges = [],
  historyStack = [],
  preset = -1,
  stroke = [],
  worker,
  result,
  play,
  startTime,
  paused = false,
  model;
let line, dot, text, creature, raceFrame;
let daily = null;
const limit = () => (daily ? 12 : 24);
function setup() {
  $("title").textContent = daily ? "Daily evolution" : "Draw. Evolve. Race!";
  $("sub").textContent = daily
    ? $("course").selectedOptions[0].text + " · " + daily.day + " · Resets at 00:00 UTC"
    : "Sketch a creature and watch it teach itself to run.";
  $("daily").hidden = !!onlineRival;
  $("daily").setAttribute("aria-pressed", !!daily);
  $("ticketTitle").textContent = daily ? "Back to playground" : "Daily challenge";
  $("rules").textContent = daily
    ? $("course").selectedOptions[0].text + " · 12 joints · 30 gens"
    : $("course").options[courses.indexOf(challenge().course)].text + " · 12 joints · 30 gens";
  $("next").hidden = !!(daily || onlineRival);
  $("saved").hidden = !racers.length || !!onlineRival;
  for (const b of document.querySelectorAll("[data-track]")) {
    b.disabled = !!(daily || onlineRival);
    b.setAttribute("aria-pressed", b.dataset.track === $("course").value);
  }
  showRecord();
  document.dispatchEvent(new Event("trackchange"));
}
let original;
function chooseDaily(day) {
  if (day) {
    original = {
      points: points.slice(),
      edges: edges.slice(),
      preset,
      historyStack,
      name: $("name").value,
      course: $("course").value,
      rival: $("rival").value,
    };
    historyStack = [];
    $("course").value = day.course;
    $("rival").value = "";
  } else if (original) {
    ({ points, edges, preset, historyStack } = original);
    $("name").value = original.name;
    $("course").value = original.course;
    $("rival").value = original.rival;
  }
  daily = day;
  if (points.length > limit()) sample(0);
  setup();
  draw();
}
$("daily").onclick = () => chooseDaily(daily ? null : challenge());
for (const b of document.querySelectorAll("[data-track]"))
  b.onclick = () => {
    $("course").value = b.dataset.track;
    setup();
  };
function resize() {
  if (canvas.clientWidth === W) return;
  W = canvas.clientWidth;
  H = Math.round(
    W < 650
      ? Math.min(385, Math.max(230, Math.min(innerHeight - 421, innerHeight * 0.405)))
      : Math.min(440, Math.max(288, innerHeight * 0.48)),
  );
  const d = devicePixelRatio || 1;
  canvas.width = W * d;
  canvas.height = H * d;
  canvas.style.height = H + "px";
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ({ line, dot, text, creature, raceFrame } = painter(ctx, W, H));
  if (!worker) draw();
  else if (play) {
    fit(play, W, H);
    raceFrame(play, Math.max(0, (paused ? pausedAt : performance.now()) - startTime));
  }
}
function anatomy() {
  const degree = points.map((_, i) => edges.filter((e) => e.includes(i)).length);
  const tips = degree.flatMap((v, i) => (v === 1 ? [i] : []));
  const loop = points.length > 2 && degree.every((d) => d === 2);
  const kind = preset >= 0 ? preset : loop ? 2 : tips.length >= 3 ? 0 : points.length >= 4 ? 1 : 3;
  const center = points.reduce((x, q) => x + q.x, 0) / points.length;
  const shoulders =
    kind === 0
      ? preset === 0
        ? [1, 5]
        : tips
            .sort((a, b) => points[a].x - points[b].x)
            .filter((_, i) => i === 0 || i === tips.length - 1)
      : [];
  const head =
    kind === 0
      ? points.reduce(
          (best, q, i) =>
            Math.abs(q.x - center) + q.y < Math.abs(points[best].x - center) + points[best].y
              ? i
              : best,
          0,
        )
      : kind === 1 && tips.length
        ? tips.reduce((a, b) => (points[a].x > points[b].x ? a : b))
        : headIndex(points);
  let ring = [];
  if (kind === 2) {
    if (preset === 2) ring = Array.from({ length: 10 }, (_, i) => i);
    else {
      let current = 0;
      while (!ring.includes(current)) {
        ring.push(current);
        const next = edges.find((e) => e.includes(current) && e.some((i) => !ring.includes(i)));
        if (!next) break;
        current = next.find((i) => i !== current);
      }
    }
  }
  return { head, kind, ring, shoulders };
}
function headIndex(p) {
  return p.reduce((b, q, i) => (q.x - q.y * 1.25 > p[b].x - p[b].y * 1.25 ? i : b), 0);
}
let look = 0.25,
  zoom = 1;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
function paint() {
  const time = reduced.matches ? 0 : performance.now() / 1000;
  ctx.clearRect(0, 0, W, H);
  const screen = (q) => ({ x: W / 2 + q.x * zoom, y: H / 2 + q.y * zoom });
  if (points.length) {
    const base = Math.max(...points.map((q) => q.y));
    if (preset >= 0) {
      ctx.beginPath();
      ctx.ellipse(W / 2, H / 2 + base * zoom + 15, Math.min(148, W * 0.39), 10, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#3436581c";
      ctx.fill();
    }
    creature(
      points.map((q) => ({
        x: screen(q).x,
        y: screen(q).y - Math.min(1, (base - q.y) / 70) * Math.sin(time * 3.6) * 3,
      })),
      blue,
      W < 420 ? 10 : 14,
      time,
      look,
      Infinity,
      "idle",
      { ...anatomy(), edges },
    );
    if (stroke.length) {
      const a = stroke[0],
        near = points.reduce((b, q) => (dist(q, a) < dist(b, a) ? q : b));
      const anchor = screen(near);
      ctx.setLineDash([5, 5]);
      line([[anchor, screen(a)]], ink, 2);
      ctx.setLineDash([]);
      dot(anchor.x, anchor.y, 8, ink);
      dot(anchor.x, anchor.y, 6, "#ddff66");
    }
  } else if (!stroke.length) text("Draw here", W / 2, H / 2, 21, "#85877e", "center");
  if (stroke.length)
    line(
      stroke
        .slice(1)
        .map((q, i) => [stroke[i], q])
        .map((pair) => pair.map(screen)),
      blue,
      14,
    );
}
function draw() {
  zoom = Math.min(
    1,
    ...points.map((q) =>
      Math.min((W / 2 - 22) / (Math.abs(q.x) || 1), (H / 2 - 23) / (Math.abs(q.y) || 1)),
    ),
  );
  paint();
  $("go").disabled = points.length < 2;
  $("undo").disabled = !historyStack.length;
  $("joints").textContent = points.length + " / " + limit() + " joints";
  $("hint").hidden = preset < 0 || !!worker || points.length > presets[preset].length;
  for (const b of document.querySelectorAll("[data-i]"))
    b.setAttribute("aria-pressed", +b.dataset.i === preset);
  $("msg").textContent =
    points.length === limit()
      ? "Joint limit reached."
      : preset >= 0
        ? "Drag to add a limb."
        : points.length
          ? "New strokes attach to the nearest joint."
          : "Drag to draw a line.";
}
function remember() {
  historyStack.push({
    points: points.slice(),
    edges: edges.slice(),
    name: $("name").value,
    preset,
  });
}
function sample(i) {
  $("name").value = ["Pinchy", "Sprout", "Nova"][i];
  preset = i;
  const f = Math.min(1, (W - 68) / 300, (H - 60) / 220);
  points = presets[i].map(([x, y]) => ({ x: x * f, y: y * f }));
  edges = bones[i].slice();
  draw();
}
for (const b of document.querySelectorAll("[data-i]"))
  b.onclick = () => {
    remember();
    sample(+b.dataset.i);
  };
$("undo").onclick = () => {
  $("name").value = historyStack.at(-1).name;
  ({ points, edges, preset } = historyStack.pop());
  draw();
};
function reset() {
  points = [];
  edges = [];
  preset = -1;
}
$("clear").onclick = () => {
  remember();
  reset();
  $("name").value = "Squiggle";
  draw();
};
function pos(e) {
  const box = canvas.getBoundingClientRect();
  return {
    x: (Math.max(22, Math.min(W - 22, e.clientX - box.left)) - W / 2) / zoom,
    y: (Math.max(23, Math.min(H - 23, e.clientY - box.top)) - H / 2) / zoom,
  };
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
canvas.onpointerdown = (e) => {
  if (worker || !e.isPrimary) return;
  canvas.setPointerCapture(e.pointerId);
  stroke = [pos(e)];
};
canvas.onpointermove = (e) => {
  if (worker) return;
  look = Math.tanh(pos(e).x / 100);
  if (!stroke.length || !e.isPrimary) return;
  stroke.push(pos(e));
  paint();
};
canvas.onpointercancel = () => {
  stroke = [];
  draw();
};
canvas.onpointerup = (e) => {
  if (!stroke.length || !e.isPrimary) return;
  stroke.push(pos(e));
  const path = [stroke[0]];
  for (const q of stroke) if (dist(q, path.at(-1)) > 43 / zoom) path.push(q);
  if (dist(stroke.at(-1), path.at(-1)) > 15 / zoom) path.push(stroke.at(-1));
  stroke = [];
  if (path.length < 2 || points.length === limit()) {
    draw();
    return;
  }
  remember();
  let prev = -1;
  for (const q of path) {
    if (points.length >= limit()) break;
    let near = points.length
      ? points.reduce((b, p, i) => (dist(q, p) < dist(q, points[b]) ? i : b), 0)
      : -1;
    if (prev < 0) prev = near;
    if (near < 0 || dist(q, points[near]) > 19 / zoom) {
      near = points.push(q) - 1;
    }
    if (prev >= 0 && near !== prev && !edges.some((e) => e.includes(prev) && e.includes(near)))
      edges.push([prev, near]);
    prev = near;
  }
  if (
    !edges.length ||
    (historyStack.at(-1).points.length === points.length &&
      historyStack.at(-1).edges.length === edges.length)
  )
    $("undo").click();
  draw();
};
function painter(ctx, W, H) {
  const ink = "#20221e",
    blue = "#4248ee";
  function line(pairs, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.beginPath();
    for (const [a, b] of pairs) {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
  }
  function dot(x, y, r, col) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  function text(t, x, y, size = 13, col = ink, align = "left") {
    ctx.fillStyle = col;
    ctx.font = "bold " + size + "px ui-monospace,monospace";
    ctx.textAlign = align;
    ctx.fillText(t, x, y);
  }
  function creature(
    p,
    color,
    r,
    time = 0,
    gaze = 0,
    floor = Infinity,
    mood = "idle",
    racer = null,
  ) {
    const { head: headId, kind, ring, shoulders } = racer;
    const crab = kind === 0,
      worm = kind === 1,
      star = kind === 2;
    const original = color !== blue;
    if (color === blue) color = ["#f85742", "#49bd79", "#ffbc20", blue][kind];

    const dark = original ? "#6b6893" : ["#c92a45", "#117a62", "#f58924", "#4632ba"][kind],
      light = original ? "#e2e0f7" : ["#ff9880", "#b5ed79", "#ffec75", "#9384ff"][kind];
    const rim = Math.max(1.35, r * 0.19),
      tau = Math.PI * 2;
    const wave = Math.sin(time * (star ? 4.6 : worm ? 2.7 : 3.6));
    function oval(x, y, w, h, fill, tilt = 0) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(x, y, w, h, tilt, 0, tau);
      ctx.fill();
    }

    const edges = racer.edges;
    const feet = p.map((q, i) => edges.filter((e) => e.includes(i)).length === 1);
    const at = star
      ? {
          x: ring.reduce((v, i) => v + p[i].x, 0) / ring.length,
          y: ring.reduce((v, i) => v + p[i].y, 0) / ring.length,
        }
      : p[headId];
    const x = Math.max(3 * r, Math.min(W - 3 * r, at.x));
    const y = Math.min(floor - 2.45 * r, Math.max(4 * r, at.y - r * (0.75 + 0.14 * wave)));
    const body = ctx.createLinearGradient(0, y - 2 * r, 0, y + 3.2 * r);
    body.addColorStop(0, light);
    body.addColorStop(0.5, color);
    body.addColorStop(1, dark);
    if (isFinite(floor)) {
      for (const q of p)
        if (q.floor - q.y < r * 2.7) oval(q.x, q.floor + 1, r * 1.65, r * 0.29, "#24352830");
    }
    // Outline the whole silhouette first so the joints read as a continuous skin.
    for (const pad of [rim, 0]) {
      const fill = pad ? ink : body;
      ctx.strokeStyle = fill;
      ctx.lineCap = ctx.lineJoin = "round";
      if (star) {
        ctx.beginPath();
        for (const i of ring) ctx.lineTo(p[i].x, p[i].y);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
      }
      edges.forEach(([a, b], i) => {
        const A = p[a],
          B = p[b],
          bend = Math.sin(i * 3.23 + 1) * r * 0.54;
        ctx.lineWidth = 2 * (r * (feet[a] || feet[b] ? 0.88 : 1.53) + pad);
        ctx.beginPath();
        ctx.moveTo(A.x, A.y);
        ctx.quadraticCurveTo((A.x + B.x) / 2 + bend, (A.y + B.y) / 2 - r * 0.44, B.x, B.y);
        ctx.stroke();
      });
      line([[at, { x, y }]], fill, 2 * (r + pad));
      p.forEach((q, i) => {
        const onGround = q.y >= (q.floor ?? floor) - 1.4 * r;
        const h = feet[i] ? (onGround ? 0.76 : 1.02) : 1.42;
        const w = feet[i] ? (onGround ? 1.65 : 1.24) : 1.66;
        oval(q.x, Math.min(q.y, (q.floor ?? floor) - h * r - rim), w * r + pad, h * r + pad, fill);
      });
    }
    p.forEach((q, i) => {
      if (i === headId) return;
      oval(q.x - r * 0.33, q.y - r * 0.36, r * 0.34, r * 0.18, "#ffffff66", -0.32);
      if (!feet[i]) dot(q.x + r * 0.36, q.y + r * 0.13, r * 0.22, light);
    });
    // Decorative anatomy follows the simulated joints and never adds forces.
    if (crab) {
      for (const d of [-1, 1]) {
        const anchor = p[shoulders[d === -1 ? 0 : 1]];
        ctx.save();
        ctx.translate(anchor.x, Math.min(floor - r * 2, anchor.y));
        ctx.scale(d, 1);
        ctx.rotate(-0.16 + 0.14 * wave);
        line(
          [
            [
              { x: 0, y: 0 },
              { x: 0.5 * r, y: -1.75 * r },
            ],
          ],
          ink,
          r * 0.94,
        );
        line(
          [
            [
              { x: 0, y: 0 },
              { x: 0.5 * r, y: -1.75 * r },
            ],
          ],
          color,
          r * 0.64,
        );
        ctx.translate(0.55 * r, -2.43 * r);
        const gap = 0.36 + 0.12 * wave;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 1.38 * r, -1.3 + gap, -1.3 - gap);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = r * 0.22;
        ctx.strokeStyle = ink;
        ctx.stroke();
        oval(-r * 0.88, -r * 0.35, r * 0.17, r * 0.42, "#ffffff99", 0.46);
        ctx.restore();
      }
    }
    if (worm) {
      for (let i = 0; i < p.length; i++) {
        if (i === headId) continue;
        const q = p[i],
          pulse = Math.sin(time * 4 - i * 0.86);
        const radius = r * (1.68 + 0.14 * pulse);
        const cy = Math.min(q.y, (q.floor ?? floor) - radius - rim);
        dot(q.x, cy, radius + rim, ink);
        dot(q.x, cy, radius, i % 2 ? light : color);
        oval(q.x - r * 0.52, cy - r * 0.84, r * 0.53, r * 0.24, "#ffffff94", -0.44);
        dot(q.x + r * 0.45, cy + r * 0.26, 0.29 * r, "#fff6b0");
      }
    }
    if (star) {
      for (let i = 0; i < ring.length; i += 2) {
        const q = p[ring[i]];
        ctx.save();
        ctx.translate(q.x, Math.min(q.y, floor - r));
        ctx.rotate(0.18 * wave);
        const size = r * (0.68 + 0.19 * Math.sin(time * 4 + i));
        ctx.beginPath();
        for (let j = 0; j < 8; j++) {
          const rad = j % 2 ? size * 0.36 : size;
          ctx.lineTo(rad * Math.cos((j * Math.PI) / 4), rad * Math.sin((j * Math.PI) / 4) * 1.2);
        }
        ctx.closePath();
        ctx.fillStyle = "#fffbc1";
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.save();
    ctx.translate(x, y);
    if (star) ctx.scale(1.52, 1.45 + 0.07 * wave);
    ctx.rotate((star ? 0.13 : 0.06) * wave + 0.09 * gaze);
    if (worm) {
      ctx.save();
      ctx.rotate(0.22 * wave);
      for (const d of [-1, 1]) {
        oval(d * r * 0.68, -r * 2.58, r * 0.71, r * 1.18, ink, d * 0.78);
        oval(d * r * 0.68, -r * 2.58, r * 0.53, r * 1.01, "#bafa76", d * 0.78);
      }
      ctx.restore();
    } else if (!crab && !star) {
      for (const d of [-1, 1]) {
        const tip = { x: d * r * (1.95 + 0.35 * wave), y: -r * (3.17 + 0.22 * d * wave) };
        line([[{ x: d * r, y: -r }, tip]], ink, r * 0.32);
        dot(tip.x, tip.y, r * 0.55, ink);
        dot(tip.x, tip.y, r * 0.4, "#ffe263");
      }
    }
    const skin = ctx.createLinearGradient(0, -2.1 * r, 0, 2.1 * r);
    skin.addColorStop(0, light);
    skin.addColorStop(0.65, color);
    skin.addColorStop(1, dark);
    const width = (crab ? 3.48 : worm ? 2.52 : 2.75) * r;
    const height = r * ((crab ? 1.82 : 2.12) + 0.08 * wave);
    if (!star) {
      oval(0, 0, width + rim, height + rim, ink);
      oval(0, 0, width, height, skin);
      oval(-r * 0.95, -height * 0.76, r * 0.62, r * 0.16, "#ffffff77", -0.27);
    }
    for (const d of [-1, 1]) {
      const sleep = worm ? 0.78 : 1;
      const blink = Math.max(0.07, Math.min(sleep, Math.abs(((time + 0.9) % 3.1) - 1.55) * 10));
      ctx.save();
      ctx.translate(r * d * (crab ? 1.45 : 1.04), -r * (crab ? 1.44 + 0.16 * wave : 0.23));
      ctx.scale(1, star && d > 0 && wave > 0.93 ? 0.14 : blink);
      oval(0, 0, 0.9 * r, 1.07 * r, ink);
      oval(0, 0, 0.77 * r, 0.93 * r, "#fffef4");
      dot(gaze * r * 0.29, 0, 0.5 * r, ink);
      dot(gaze * r * 0.29 - 0.15 * r, -0.19 * r, 0.15 * r, "white");
      ctx.restore();
      if (crab && mood !== "happy")
        line(
          [
            [
              { x: d * r * 0.7, y: -r * 2.14 },
              { x: d * r * 1.8, y: -r * (2.62 + 0.12 * wave) },
            ],
          ],
          ink,
          r * 0.27,
        );
      oval(r * d * (crab ? 2.36 : 1.88), r * 0.68, 0.45 * r, 0.23 * r, "#ff9baa");
    }
    ctx.beginPath();
    ctx.lineWidth = Math.max(1.4, r * 0.23);
    ctx.strokeStyle = ink;
    if (mood === "happy") {
      ctx.arc(0, r * 0.56, r * 0.71, 0.06, Math.PI - 0.06);
    } else if (crab) {
      ctx.moveTo(-0.64 * r, 0.75 * r);
      ctx.quadraticCurveTo(0, (0.48 + 0.24 * wave) * r, 0.64 * r, 0.75 * r);
    } else if (star || mood === "straining" || Math.abs(gaze) > 0.86) {
      oval(0, r * 0.97, r * 0.53, r * (0.49 + 0.13 * wave), ink);
      oval(0, r * 1.15, r * 0.34, r * 0.18, "#fe8d98");
    } else ctx.arc(0, r * 0.65, r * 0.53, 0.13, Math.PI - 0.13);
    if (mood === "happy" || crab || (!star && mood !== "straining" && Math.abs(gaze) <= 0.86))
      ctx.stroke();
    ctx.restore();
  }
  function track(y, phase, lane, play) {
    const top = y - H / 2 + 29;
    const sky = ctx.createLinearGradient(0, top, 0, y);
    sky.addColorStop(
      0,
      play.course === "hills" ? "#e7dafa" : play.course === "blocks" ? "#ffdbb4" : "#d7efff",
    );
    sky.addColorStop(1, "#fffdec");
    ctx.fillStyle = sky;
    ctx.fillRect(0, top, W, H / 2);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, W, H / 2);
    ctx.clip();
    for (let i = 0; i < W / 240 + 1; i++) {
      const x = 128 + i * 245 + lane * 65 - phase * 0.17,
        h = top + 49 + (i % 2) * 22;
      for (const [dx, dy, r] of [
        [-17, 0, 8],
        [-5, -4, 13],
        [10, 0, 9],
        [20, 3, 5],
      ])
        dot(x + dx, h + dy, r, "#ffffffd9");
    }
    for (let layer = 0; layer < 2; layer++) {
      ctx.beginPath();
      ctx.moveTo(-5, y);
      for (let x = -5; x < W + 6; x += 5)
        ctx.lineTo(
          x,
          y -
            (layer ? 14 : 28) -
            (layer ? 10 : 17) * Math.sin(x / (layer ? 72 : 94) + layer * 3 + lane) -
            4 * Math.cos(x / 28),
        );
      ctx.lineTo(W + 5, y);
      ctx.fillStyle =
        play.course === "blocks" ? (layer ? "#e4aa72" : "#f7cb8b") : layer ? "#bee6af" : "#c8e8da";
      ctx.fill();
    }
    for (let x = 15; x < W; x += 49) {
      const h = y - 4 - Math.sin(x) * 4;
      line(
        [
          [
            { x, y: h },
            { x: x - 3, y: h - 4 },
          ],
          [
            { x, y: h },
            { x: x + 2, y: h - 6 },
          ],
        ],
        "#7aac81",
        1.5,
      );
      if (x % 3 === 0) dot(x + 2, h - 7, 2.5, "#fffce2");
    }
    const surface = (x) => y + ground(play.course, (x - play.offset) / play.scale) * play.scale;
    ctx.beginPath();
    ctx.moveTo(0, y + 30);
    for (let x = 0; x <= W; x++) ctx.lineTo(x, surface(x));
    ctx.lineTo(W, y + 30);
    ctx.fillStyle = play.course === "blocks" ? "#ffdfa9" : "#fff7dc";
    ctx.fill();
    ctx.beginPath();
    for (let x = 0; x <= W; x++) ctx.lineTo(x, surface(x) + 2);
    ctx.strokeStyle = play.course === "blocks" ? "#e35c20" : "#9ece44";
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.beginPath();
    for (let x = 0; x <= W; x++) ctx.lineTo(x, surface(x));
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
  function raceFrame(play, elapsed) {
    const phase = Math.min(105, elapsed * 0.03),
      frame = Math.floor(phase),
      mix = phase - frame;
    ctx.clearRect(0, 0, W, H);
    for (let lane = 0; lane < 2; lane++) {
      const trial = lane ? play.best : play.first,
        y = (H / 2) * (lane + 1) - 29,
        color = lane ? blue : "#a2a1be";
      track(y, phase, lane, play);
      const racer = lane ? play.bottom : play.top;
      const a = trial.frames[frame],
        b = trial.frames[Math.min(105, frame + 1)];
      const pose = a.map((q, i) => ({
        x: q.x + (b[i].x - q.x) * mix,
        y: q.y + (b[i].y - q.y) * mix,
      }));
      let label = lane ? play.bottomLabel : play.topLabel;
      if (W < 450 && label.length > 15) label = label.slice(0, 8) + "… " + label.slice(-5);

      text(label, 14, y - H / 2 + 58, W < 500 ? 12 : 14);
      const dash = trial.frames[15].reduce((s, q) => s + q.x, 0) / racer.points.length;
      const score =
        phase < 15 ? 0 : (pose.reduce((s, q) => s + q.x, 0) / racer.points.length - dash) / 130;
      text(
        (Math.abs(score) < 0.005 ? 0 : score).toFixed(2) + " lengths",
        W - 14,
        y - H / 2 + 58,
        W < 500 ? 12 : 14,
        ink,
        "right",
      );
      const px = (x) => play.offset + x * play.scale;
      const origin = dash;
      const marker = px(origin + play.first.score);
      if (lane && (play.duel || play.gen > 1)) {
        ctx.setLineDash([4, 5]);
        line(
          [
            [
              { x: marker, y: y - H / 2 + 70 },
              { x: marker, y },
            ],
          ],
          "#b94a37",
          1.7,
        );
        ctx.setLineDash([]);
        text("Target", marker, y - H / 2 + 67, 10, "#993325", "center");
      }
      for (let i = -1; i < 30; i++) {
        let x = px(origin + i * 130);
        if (x > W) break;
        line(
          [
            [
              { x, y },
              { x, y: y + 5 },
            ],
          ],
          ink,
          1,
        );
        if (i >= 0 && (play.scale > 0.24 || i % 2 === 0))
          text(i, x, y + 18, 10, "#65695f", "center");
      }
      const r = Math.max(3.4, Math.min(8, 11 * play.scale));
      creature(
        pose.map((q) => ({
          x: px(q.x),
          y: y - r - 2 + q.y * play.scale,
          floor: y + ground(play.course, q.x) * play.scale,
        })),
        lane || play.duel ? blue : color,
        r,
        phase / 30,
        Math.tanh((pose[racer.head].x - trial.frames[Math.max(0, frame - 4)][racer.head].x) / 11),
        y + ground(play.course, pose[racer.head].x) * play.scale,
        phase > 15 && lane && score > play.first.score / 130 + 0.005
          ? "happy"
          : phase > 28 && score < 0.08
            ? "straining"
            : "idle",
        racer,
      );
    }
    ctx.fillStyle = "#cdd4bc";
    ctx.fillRect(0, H / 2 - 4, W, 4);
    ctx.fillStyle = "#4844bf";
    ctx.fillRect(0, H / 2 - 4, (W * Math.max(0, phase - 15)) / 90, 4);
    if (
      elapsed >= 3500 &&
      elapsed < 4500 &&
      play.best.score > play.first.score + 0.65 &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      const u = (elapsed - 3500) / 1000;
      ctx.save();
      ctx.globalAlpha = 1 - u;
      for (let i = 0; i < 48; i++) {
        const x = i % 2 ? W : 0;
        ctx.save();
        ctx.translate(
          x + (x ? -1 : 1) * u * (W * 0.65) * (0.2 + ((i * 13) % 31) / 31),
          H * 0.58 - u * (130 + ((i * 37) % 300)) + u * u * 300,
        );
        ctx.rotate(i + u * 10);
        ctx.fillStyle = ["#ff654c", "#4232bd", "#f8c121", "#3aaf6d"][i % 4];
        ctx.fillRect(-3, -5, 6, 10);
        ctx.restore();
      }
      ctx.restore();
    }
  }
  return { line, dot, text, creature, raceFrame };
}
function fit(play, W, H) {
  const all = [...play.first.frames.flat(), ...play.best.frames.flat()];
  const left = Math.min(...all.map((q) => q.x)),
    right = Math.max(...all.map((q) => q.x));
  play.scale = Math.min(
    (W - 56) / (right - left),
    (H / 2 - 89) / Math.max(...all.map((q) => -q.y)),
    1.1,
  );
  play.offset = 28 - left * play.scale;
}
function train({ points, edges, course, day, seed, physics }) {
  let timer,
    active = true;
  onmessage = (e) => {
    clearTimeout(timer);
    active = e.data;
    if (active) next();
  };
  const stream = generations({ points, edges, course, seed, physics });
  function next() {
    if (!active) return;
    const state = stream.next().value;
    postMessage(state);
    if (day && state.gen === 30) {
      close();
      return;
    }
    timer = setTimeout(next, 65);
  }
  next();
}
const recordKey = "derby.records.v1";
let records = {};
try {
  records = JSON.parse(localStorage.getItem(recordKey) || "{}");
} catch {}
function selectedRival() {
  return onlineRival ?? racers.find((r) => r.id === $("rival").value);
}
function activePhysics() {
  const saved = selectedRival();
  return saved ? (saved.body.physics ?? 1) : 2;
}
function recordId() {
  const key = daily?.day ?? $("course").value;
  return activePhysics() === 1 ? key : key + ":v2";
}
function showRecord() {
  const winner = records[recordId()];
  $("record").textContent = winner
    ? "Course record · " + winner.name + " · " + (winner.score / 130).toFixed(2) + " lengths"
    : "";
}
$("course").onchange = showRecord;
const storageKey = "derby.racers.v1";
let racers = [],
  rival,
  firstSteps,
  breakthrough,
  mode = "live",
  pausedAt,
  medal = 0;
try {
  racers = JSON.parse(localStorage.getItem(storageKey) || "[]");
} catch {
  $("note").textContent = "Browser storage is unavailable. Keep an offline replay.";
}
let onlineRival = null;
function roster(selected = "") {
  $("rival").replaceChildren(new Option("My first generation", ""));
  for (const racer of racers)
    $("rival").add(
      new Option(
        racer.name + " · Gen " + racer.gen + (racer.body.physics === 2 ? "" : " · Legacy"),
        racer.id,
      ),
    );
  if (onlineRival) {
    $("rival").add(new Option(onlineRival.name + " · G" + onlineRival.gen, "online"));
    selected = "online";
  }
  $("rival").value = selected;
  $("saved").hidden = !racers.length || !!onlineRival;
  $("status").textContent = racers.length + " saved";
}
roster();
$("rival").onchange = setup;
function setMode(racing) {
  for (const id of ["draw", "tools", "setup", "daily", "hud", "hint"]) $(id).hidden = racing;
  for (const id of ["race", "mode", "exports", "goal"]) $(id).hidden = !racing;
  showRecord();
  $("record").hidden = racing;
  $("pause").hidden = false;
  $("more").open = false;
  if (racing) {
    $("title").textContent = model.name + " · " + model.courseName;
    $("sub").textContent =
      (daily ? "Daily · 30 generations. " : "") +
      (rival
        ? "Race " + rival.name + " over three seconds."
        : "First steps above. Your evolved runner below.");
  } else setup();
  canvas.setAttribute(
    "aria-label",
    racing
      ? "Two lanes compare movement. Distances follow the track."
      : "Draw connected strokes or choose a sample.",
  );
  canvas.style.cursor = racing ? "default" : "crosshair";
  $("result").hidden = true;
  $("note").textContent = "";
  $("go").textContent = racing ? "Watch latest" : "Bring to life ↗";
}
function heat(state) {
  const leap = mode === "jump" && state.before;
  const opponent = leap || mode === "first" ? null : rival;
  const top = opponent?.body ?? model;
  const first = opponent?.trial ?? state.before?.best ?? state.first;
  const topLabel = opponent
    ? top.name + " · G" + opponent.gen
    : leap
      ? "Before · G" + state.before.gen
      : "First · G1";
  const bottomLabel = model.name + " · G" + state.gen;
  return {
    top,
    bottom: model,
    topLabel,
    bottomLabel,
    duel: !!opponent,
    course: model.course,
    first,
    best: state.best,
    gen: state.gen,
    genes: state.genes,
  };
}
function verdict(h) {
  const diff = (h.best.score - h.first.score) / 130;
  if (!h.duel && h.gen === 1) return "First steps!";
  if (Math.abs(diff) < 0.005) return "Photo finish · Draw";
  if (diff < 0) return h.top.name + " wins!";
  return h.duel ? h.bottom.name + " wins!" : "+" + diff.toFixed(2) + " body lengths";
}
function switchHeat(next) {
  if (!daily && mode === "sprint" && next !== "sprint") {
    worker.postMessage(true);
    $("pause").hidden = false;
    $("pause").textContent = "Pause";
  }
  mode = next;
  if (mode === "sprint") {
    worker.postMessage(false);
    $("progress").textContent = "Race day";
    $("pause").hidden = true;
  }
  for (const id of ["live", "first", "jump"]) $(id).setAttribute("aria-pressed", id === mode);
  play = heat(mode === "first" ? firstSteps : mode === "jump" ? breakthrough : result);
  fit(play, W, H);
  startTime = performance.now() + (mode === "sprint" ? 1800 : 0);
  pausedAt = startTime;
  $("result").hidden = true;
  $("msg").textContent = "G" + play.gen + " · Racing " + play.topLabel;
  $("go").textContent = daily
    ? result.gen < 30
      ? "Training…"
      : "Replay final"
    : mode === "sprint"
      ? "Train more"
      : "Race best";
  if (daily) {
    $("go").disabled = result.gen < 30;
    $("pause").hidden = result.gen === 30;
    $("progress").textContent = "Daily · " + result.gen + "/30";
  }
  $("go").disabled = mode === "sprint" || (!!daily && result.gen < 30);
  if (breakthrough) $("jump").textContent = "Leap · G" + breakthrough.gen;

  raceFrame(play, 0);
}
function render(t) {
  if (t - startTime > 4700 && mode === "live") switchHeat(mode);
  if (t < startTime && mode === "sprint") {
    $("result").hidden = false;
    $("result").textContent = ["Go!", "Set…", "Ready…"][
      Math.min(2, Math.floor((startTime - t) / 600))
    ];
    return;
  }
  if (mode === "sprint" && $("go").disabled) $("result").hidden = true;
  const age = Math.max(0, t - startTime);
  if (age < 4600 || $("result").hidden) raceFrame(play, age);
  if (age >= 3500 && $("result").hidden) {
    $("result").textContent = verdict(play);
    $("result").hidden = false;
    if (mode === "sprint") {
      $("go").disabled = false;
      const previous = records[recordId()]?.score ?? 0;
      if (play.best.score > previous) {
        records[recordId()] = { name: model.name, score: play.best.score };
        $("result").textContent += " · Record!";
        try {
          localStorage.setItem(recordKey, JSON.stringify(records));
        } catch {
          $("note").textContent = "Record kept for this session only.";
        }
      }
    }
    $("msg").textContent =
      play.topLabel +
      "  " +
      (play.first.score / 130).toFixed(2) +
      "  •  " +
      play.bottomLabel +
      "  " +
      (play.best.score / 130).toFixed(2) +
      " lengths";
  }
}
function run() {
  if (daily && daily.day !== challenge().day) {
    $("note").textContent = "A new day has started. Reopen the daily challenge.";
    return;
  }
  model = {
    physics: activePhysics(),
    name: $("name").value.trim() || "Squiggle",
    course: $("course").value,
    courseName: $("course").selectedOptions[0].text,
    points: normalized(
      preset >= 0 && points.length === presets[preset].length
        ? presets[preset].map(([x, y]) => ({ x, y }))
        : points,
    ),
    ...(daily || {}),
    edges,
    ...anatomy(),
  };
  const saved = selectedRival();
  rival = saved
    ? {
        ...saved,
        trial: generations({
          ...saved.body,
          physics: saved.body.physics ?? 1,
          course: model.course,
          replay: saved.genes,
        }).next().value,
      }
    : null;
  const url = URL.createObjectURL(
    new Blob(
      [
        ground.toString(),
        "\n",
        generations.toString(),
        "\n onmessage=e=>(" + train.toString() + ")(e.data)",
      ],
      { type: "text/javascript" },
    ),
  );
  const w = (worker = new Worker(url));
  URL.revokeObjectURL(url);
  result = play = firstSteps = breakthrough = null;
  mode = "live";
  medal = 0;
  paused = false;
  setMode(true);
  $("pause").textContent = "Pause";
  $("jump").textContent = "Biggest leap";
  $("progress").textContent = "Starting…";
  $("msg").textContent = "Testing 24 brains…";
  $("score").textContent = "";
  $("go").textContent = "Evolving…";
  $("goal").textContent = "";
  for (const id of [
    "save",
    "keep",
    "go",
    "movie",
    "live",
    "first",
    "jump",
    "pause",
    "rank",
    "host",
    "join",
  ])
    $(id).disabled = true;
  w.onerror = () => {
    $("msg").textContent = "Training stopped. Edit your creature to retry.";
  };
  w.onmessage = (e) => {
    if (worker !== w || paused || mode === "sprint") return;
    const state = e.data;
    if (!firstSteps) firstSteps = state;
    if (result) {
      const gain = state.best.score - result.best.score;
      if (gain > (breakthrough?.gain ?? 0.0001)) {
        breakthrough = { ...state, gain, before: result };
        $("jump").disabled = false;
        if (mode !== "jump") $("jump").textContent = "Leap · G" + state.gen;
        $("jump").title = "Biggest gain: +" + (gain / 130).toFixed(2) + " lengths";
      }
    }
    result = state;
    for (const id of ["rank", "host", "join"]) $(id).disabled = !!daily && state.gen < 30;
    const distance = state.best.score / 130;
    const targets = model.course === "meadow" ? [0.2, 0.6, 1.5] : [0.12, 0.35, 0.75];
    const earned = targets.filter((v) => distance >= v).length;
    if (earned !== medal || state.gen === 1) {
      medal = earned;
      $("goal").dataset.medal = medal;
      $("goal").textContent =
        (medal ? ["", "Bronze", "Silver", "Gold"][medal] + " earned!  " : "") +
        (medal < 3
          ? ["Bronze", "Silver", "Gold"][medal] + " at " + targets[medal] + " lengths"
          : "Course complete");
    }
    $("score").textContent = "Best " + distance.toFixed(2);
    $("progress").textContent = "Training · G" + state.gen;
    if (daily) {
      $("progress").textContent = "Daily · " + state.gen + "/30";
      if (state.gen === 30) {
        switchHeat("sprint");
        return;
      }
    }
    if (!play && state.gen < 6) {
      $("msg").textContent = "Trying " + state.gen * 24 + " controllers…";
      return;
    }
    if (!play) {
      for (const id of ["save", "keep", "go", "movie", "live", "first", "pause"])
        $(id).disabled = false;
      switchHeat("live");
      requestAnimationFrame(function loop(t) {
        if (worker !== w) return;
        if (!paused) render(t);
        requestAnimationFrame(loop);
      });
    }
  };
  w.postMessage(model);
}
for (const id of ["live", "first", "jump"])
  $(id).onclick = () => {
    if (paused) $("pause").click();
    switchHeat(id);
  };
$("go").onclick = () => {
  if (!worker) return run();
  if (daily) {
    if (result.gen === 30) switchHeat("sprint");
    return;
  }
  if (mode === "sprint") return switchHeat("live");
  paused = false;
  $("pause").textContent = "Pause";
  switchHeat("sprint");
};
$("pause").onclick = () => {
  paused = !paused;
  if (paused) pausedAt = performance.now();
  else startTime += performance.now() - pausedAt;
  worker.postMessage(!paused);
  $("progress").textContent = (paused ? "Paused" : "Training") + " · G" + result.gen;
  $("pause").textContent = paused ? "Resume" : "Pause";
};
function edit() {
  worker.terminate();
  worker = null;
  model = null;
  play = null;
  setMode(false);
  draw();
}
$("edit").onclick = edit;
$("keep").onclick = () => {
  const id = crypto.randomUUID();
  const name = prompt("Name your racer", $("name").value)?.trim().slice(0, 16);
  if (!name) return;
  const entry = { id, name, body: { ...model, name }, gen: result.gen, genes: result.genes };
  if (
    racers.some(
      (q) =>
        q.name === entry.name &&
        JSON.stringify(q.body) === JSON.stringify(entry.body) &&
        JSON.stringify(q.genes) === JSON.stringify(entry.genes),
    )
  ) {
    $("note").textContent = "This racer is already in your lineup.";
    return;
  }
  const updated = [entry, ...racers];
  try {
    localStorage.setItem(storageKey, JSON.stringify(updated));
  } catch {
    $("note").textContent = "Couldn’t save locally. Download a replay instead.";
    return;
  }
  racers = updated;
  roster(id);
  $("note").textContent =
    entry.name + " · G" + entry.gen + " saved on this browser. Selected for your next race.";
};
$("next").onclick = () => {
  const next = ($("course").selectedIndex + 1) % 3;
  edit();
  $("course").selectedIndex = next;
  setup();
  sample((preset + 1) % 3);
  $("note").textContent = "Choose your next challenger, then start the race.";
};
function download(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
$("save").onclick = () => {
  const payload = JSON.stringify({ ...play, genes: undefined }).replaceAll("<", "\\u003c");
  const html =
    '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><meta charset="utf-8"><title>Doodle Derby replay</title><body style="margin:5%;font:18px system-ui;background:#f7f6ee"><h1>Doodle Derby</h1><canvas width="' +
    W +
    '" height="' +
    H +
    '" style="width:100%;max-width:1100px"></canvas><p></p><script>' +
    [ground, painter, verdict].join("\n") +
    "\nconst h=" +
    payload +
    ',c=document.querySelector("canvas"),draw=painter(c.getContext("2d"),c.width,c.height).raceFrame;let start;requestAnimationFrame(function loop(t){start??=t;const age=(t-start)%4700;draw(h,age);document.querySelector("p").textContent=h.bottom.courseName+" · "+(age>=3500?verdict(h):h.bottomLabel);requestAnimationFrame(loop)})<\/script></html>';
  download(new Blob([html], { type: "text/html" }), "derby-gen-" + play.gen + ".html");
};
$("movie").onclick = () => {
  const format = ["video/mp4;codecs=avc1.42E01F", "video/webm;codecs=vp9", "video/webm"].find(
    (type) => window.MediaRecorder?.isTypeSupported(type),
  );
  if (!format || !canvas.captureStream) {
    $("note").textContent = "Video recording unavailable. Try Chrome or save a replay.";
    return;
  }
  const featured = { ...play };
  const video = document.createElement("canvas");
  video.width = 1080;
  video.height = 1080;
  const context = video.getContext("2d");
  const stream = video.captureStream(30),
    chunks = [];
  let recorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: format, videoBitsPerSecond: 6000000 });
  } catch {
    stream.getTracks().forEach((t) => t.stop());
    $("note").textContent = "Recorder unavailable. Save an offline replay.";
    return;
  }
  const drawRace = painter(context, 540, 388).raceFrame;
  const solo = painter(context, 270, 388).raceFrame;
  const frames = [
    {
      ...featured,
      first: result.first,
      best: result.first,
      gen: 1,
      top: featured.bottom,
      topLabel: "Original · G1",
      bottomLabel: featured.bottom.name + " · G1",
      duel: false,
    },
    featured,
  ];
  if (breakthrough && breakthrough.gen < featured.gen)
    frames.splice(1, 0, {
      ...featured,
      first: breakthrough.before.best,
      top: featured.bottom,
      topLabel: "Before · G" + breakthrough.before.gen,
      best: breakthrough.best,
      gen: breakthrough.gen,
      bottomLabel: featured.bottom.name + " · G" + breakthrough.gen,
      duel: false,
    });
  if (featured.gen === 1) frames.shift();
  for (const f of frames) {
    fit(f, f.gen === 1 && !f.duel ? 270 : 540, 388);
  }

  const duration = frames.length * 4200;
  $("movie").disabled = true;
  $("next").disabled = $("edit").disabled = true;
  recorder.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  recorder.onstop = () => {
    stream.getTracks().forEach((t) => t.stop());
    $("movie").disabled = false;
    $("next").disabled = $("edit").disabled = false;
    if (!chunks.length) {
      $("note").textContent = "Video failed. Save a replay instead.";
      return;
    }
    download(
      new Blob(chunks, { type: format }),
      "doodle-derby-G" + featured.gen + (format.startsWith("video/mp4") ? ".mp4" : ".webm"),
    );
    $("note").textContent = "Video saved · " + featured.bottom.name + " · G" + featured.gen;
  };
  let start;
  recorder.start();
  requestAnimationFrame(function frame(t) {
    if (recorder.state !== "recording") return;
    start ??= t;
    const elapsed = t - start;
    if (elapsed >= duration) {
      recorder.stop();
      return;
    }
    const i = Math.floor(elapsed / 4200),
      h = frames[i],
      age = elapsed % 4200;
    context.setTransform(2, 0, 0, 2, 0, 0);
    context.fillStyle = "#20221e";
    context.fillRect(0, 0, 540, 540);
    context.fillStyle = "#ddff66";
    context.textAlign = "left";
    context.font = "bold 16px system-ui";
    context.fillText("DOODLE DERBY   /   " + h.bottom.courseName.toUpperCase(), 16, 25);
    context.fillStyle = "white";
    context.font = "900 24px system-ui";
    context.fillText(
      h.bottom.name +
        " · " +
        (h.gen === 1 && !h.duel
          ? "First steps"
          : i === frames.length - 1
            ? "Race day"
            : "Biggest leap"),
      16,
      60,
      505,
    );
    context.save();
    context.translate(0, 78);
    if (i === 0 && h.gen === 1 && !h.duel) {
      context.beginPath();
      context.rect(0, 0, 540, 388);
      context.clip();
      context.scale(2, 2);
      context.translate(0, -194);
    }
    if (i === 0 && h.gen === 1 && !h.duel) solo(h, age);
    else drawRace(h, age);
    context.restore();
    context.fillStyle = "#ddff66";
    context.font = "bold 22px system-ui";
    context.textAlign = "center";
    context.fillText(
      age >= 3500
        ? verdict(h)
        : "Generation " + h.gen + "   /   " + (h.best.score / 130).toFixed(2) + " lengths",
      270,
      510,
      510,
    );
    $("note").textContent =
      "Recording " + Math.floor((elapsed / duration) * 100) + "% · Keep this tab visible.";
    requestAnimationFrame(frame);
  });
};
window.onresize = resize;
setInterval(() => {
  if (!worker && !document.hidden && !reduced.matches && points.length && !stroke.length) paint();
}, 40);
resize();
sample(0);
setup();
