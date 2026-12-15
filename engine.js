function ground(course, x) {
  if (course === "meadow" || x < 70) return 0;
  if (course === "hills") return -30 * Math.sin(((x - 70) * Math.PI) / 175) ** 2;
  const d = Math.abs(((x - 70) % 106) - 24);
  return -Math.min(17, Math.max(0, (24 - d) * 1.25));
}
function* generations({
  points,
  edges,
  seed = 17,
  course = "meadow",
  replay,
  physics = 2,
  resolution = 1,
  gravity = 760,
  friction = 0.92,
  shove = 0,
  damage = -1,
  offset = 0,
  terrainScale = 1,
  randomSearch = false,
  reflex = false,
  policy,
}) {
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  if (!Number.isInteger(resolution) || resolution < 1 || resolution > 16)
    throw new RangeError("Invalid resolution");
  const legacy = physics === 1;
  const floor = (x) => ground(course, x + offset) * terrainScale;
  const n = points.length,
    mean = (p) => p.reduce((s, q) => s + q.x, 0) / n;
  const cx = mean(points),
    cy = points.reduce((s, q) => s + q.y, 0) / n;
  const rest = points.map((q) => ({ x: q.x - cx, y: q.y - cy }));
  const bottom = Math.max(...points.map((p) => p.y));
  const links = edges.map(([a, b], index) => [
    legacy ? a : Math.min(a, b),
    legacy ? b : Math.max(a, b),
    Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y),
    index,
  ]);
  // Accumulate impulses in a fixed order, preserving the two genes attached to each edge.
  if (!legacy) links.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  // High-degree hubs need smaller steps to keep the spring solver stable.
  const degree = Math.max(...points.map((_, i) => edges.filter((e) => e.includes(i)).length));
  const steps = resolution * (legacy ? (degree > 8 ? 3 : 1) : Math.max(2, Math.ceil(degree / 6)));
  const du = new Float64Array(n),
    dv = new Float64Array(n);
  const drag = Math.pow(0.998, 1 / steps);
  const dim = links.length * 2 + 1 + (reflex ? 3 : 0);
  function trial(g, record = false) {
    const p = points.map(({ x, y }) => ({ x: x - cx, y: y - bottom, u: 0, v: 0 }));
    const frames = [],
      dt = 1 / (120 * steps);
    const actions = policy ? new Float64Array(links.length) : null;
    let start = mean(p),
      work = 0,
      flight = 0;
    if (record && !legacy) frames.push(p.map(({ x, y }) => ({ x, y })));
    // Three seconds of scored movement after a passive settling period.
    for (let t = -60 * steps + (legacy ? 0 : 1); t <= 360 * steps; t++) {
      const phase = t * dt * (8 + 4 * Math.tanh(g[0]));
      const s = Math.sin(phase),
        c = Math.cos(phase),
        ramp = Math.min(1, Math.max(0, t / (30 * steps)));
      // Hold network outputs between control ticks, independent of solver resolution.
      if (policy && t >= 0 && t % (4 * steps) === 0) policy(g, p, links, floor, s, c, actions);
      if (!legacy) {
        du.fill(0);
        dv.fill(0);
        if (shove && t === 120 * steps) for (const q of p) q.u += shove;
      }
      for (let i = 0; i < links.length; i++) {
        const [a, b, len, index] = links[i],
          gene = replay ? index : i,
          A = p[a],
          B = p[b];
        const dx = B.x - A.x,
          dy = B.y - A.y,
          d = Math.hypot(dx, dy) || 0.001;
        let activation = actions ? actions[i] : g[2 * gene + 1] * s + g[2 * gene + 2] * c;
        if (reflex) {
          const contact = A.y >= floor(A.x) - 0.5 || B.y >= floor(B.x) - 0.5;
          activation +=
            g[dim - 3] * Number(contact) +
            g[dim - 2] * Math.tanh((A.v + B.v) / 360) +
            g[dim - 1] * Math.tanh(3 * (d / len - 1));
        }
        const target = len * (1 + (index === damage ? 0 : 0.26) * ramp * Math.tanh(activation));
        const speedDot = (B.u - A.u) * dx + (B.v - A.v) * dy;
        const force = ((650 * (d - target) + (16 * speedDot) / d) * dt) / d;
        if (!legacy) {
          du[a] += dx * force;
          dv[a] += dy * force;
          du[b] -= dx * force;
          dv[b] -= dy * force;
          if (record && t > 0) work += Math.max(0, (650 * (target - len) * speedDot) / d) * dt;
          continue;
        }
        A.u += dx * force;
        A.v += dy * force;
        B.u -= dx * force;
        B.v -= dy * force;
      }
      // Soft shape matching stabilizes limbs while leaving translation and rotation free.
      let mx = 0,
        my = 0,
        cross = 0,
        dot = 0;
      for (let i = 0; i < n; i++) {
        const q = p[i],
          a = rest[i];
        mx += q.x;
        my += q.y;
        cross += a.x * q.y - a.y * q.x;
        dot += a.x * q.x + a.y * q.y;
      }
      const norm = Math.hypot(cross, dot) || 1;
      let touching = false;
      const sin = cross / norm,
        cos = dot / norm;
      for (let i = 0; i < n; i++) {
        const q = p[i],
          a = rest[i];
        if (!legacy) {
          q.u += du[i];
          q.v += dv[i];
        }
        q.u += (mx / n + cos * a.x - sin * a.y - q.x) * 110 * dt;
        q.v += (my / n + sin * a.x + cos * a.y - q.y) * 110 * dt;
        q.v += gravity * dt;
        q.u *= drag;
        q.v *= drag;
        const y0 = q.y,
          x0 = q.x;
        q.y += q.v * dt;
        q.x += q.u * dt;
        const y = floor(q.x);
        if (q.y >= y) {
          touching = true;
          const penetration = q.y - y;
          q.y = y;
          // Resolve contact in the local tangent and normal of the course.
          const slope = course === "meadow" ? 0 : (floor(q.x + 0.25) - floor(q.x - 0.25)) * 2;
          const normal = q.v - slope * q.u;
          if (normal > 0) {
            const tangent = q.u + slope * q.v;
            q.u =
              (Math.sign(tangent) * Math.max(0, Math.abs(tangent) - friction * normal)) /
              (1 + slope * slope);
            q.v = slope * q.u;
            if (!legacy && penetration > 0) {
              // Approximate the fraction of the step spent sliding after impact.
              const gap = Math.max(0, floor(x0) - y0);
              const restTime = penetration / (penetration + gap);
              q.x += (q.u * dt - (q.x - x0)) * restTime;
              q.y = floor(q.x);
            }
          }
        }
      }
      if (t > 0 && !touching) flight++;
      if (t === 0) start = mean(p);
      if (record && t % (4 * steps) === 0) frames.push(p.map(({ x, y }) => ({ x, y })));
    }
    return { score: mean(p) - start, frames, work: work / n, airtime: flight / (360 * steps) };
  }
  if (replay) {
    yield trial(replay, true);
    return;
  }
  // Search in canonical order. Replays and saved controllers use the drawing's edge order.
  function externalGenes(g) {
    if (legacy) return g;
    const genes = g.slice();
    for (let i = 0; i < links.length; i++) {
      const j = links[i][3];
      genes[2 * j + 1] = g[2 * i + 1];
      genes[2 * j + 2] = g[2 * i + 2];
    }
    return genes;
  }
  let elite = [],
    first;
  for (let gen = 1; true; gen++) {
    const pool = elite.slice();
    for (let i = 0; i < 24; i++) {
      const parent = elite[i % 4],
        sigma = i % 3 === 0 ? 0.18 : 0.65;
      const g = Array.from({ length: dim }, (_, j) =>
        !randomSearch && parent && i < 22
          ? parent.g[j] + (rand() + rand() - 1) * sigma * 2
          : rand() * 2 - 1,
      );
      pool.push({ g, score: trial(g).score });
    }
    elite = pool.sort((a, b) => b.score - a.score).slice(0, 4);
    const best = trial(elite[0].g, true);
    if (!first) first = best;
    yield { gen, best, first, genes: externalGenes(elite[0].g) };
  }
}

const courses = ["meadow", "hills", "blocks"];
function challenge(now = Date.now()) {
  const seed = Math.floor(now / 86400000);
  return { day: new Date(now).toISOString().slice(0, 10), course: courses[seed % 3], seed };
}
function normalized(points) {
  const span = (k) => Math.max(...points.map((p) => p[k])) - Math.min(...points.map((p) => p[k]));
  const scale = 130 / Math.max(span("x"), span("y"));
  return points.map(({ x, y }) => ({ x: x * scale, y: y * scale }));
}
const presets = [
  [
    [-133, 72],
    [-110, -9],
    [-56, -43],
    [0, -36],
    [56, -43],
    [110, -9],
    [133, 72],
    [-55, 65],
    [55, 65],
    [0, 20],
  ],
  [
    [-140, 25],
    [-90, -15],
    [-40, 22],
    [10, -19],
    [60, 24],
    [110, -20],
    [139, -57],
  ],
  Array.from({ length: 10 }, (_, i) => [
    Math.sin((i * Math.PI) / 5) * (i % 2 ? 45 : 107),
    -Math.cos((i * Math.PI) / 5) * (i % 2 ? 45 : 107),
  ]),
];
const bones = [
  [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
    [4, 5],
    [5, 6],
    [2, 7],
    [4, 8],
    [2, 9],
    [4, 9],
    [3, 9],
  ],
  Array.from({ length: 6 }, (_, i) => [i, i + 1]),
  Array.from({ length: 10 }, (_, i) => [i, (i + 1) % 10]),
];

function evolve(body, seed, count) {
  const stream = generations({ ...body, seed });
  let state;
  for (let i = 0; i < count; i++) state = stream.next().value;
  return state;
}
