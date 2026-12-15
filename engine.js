function ground(course, x) {
  if (course === "meadow" || x < 70) return 0;
  if (course === "hills") return -30 * Math.sin(((x - 70) * Math.PI) / 175) ** 2;
  const d = Math.abs(((x - 70) % 106) - 24);
  return -Math.min(17, Math.max(0, (24 - d) * 1.25));
}
function* generations({ points, edges, seed = 17, course = "meadow", replay }) {
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const n = points.length,
    mean = (p) => p.reduce((s, q) => s + q.x, 0) / n;
  const cx = mean(points),
    cy = points.reduce((s, q) => s + q.y, 0) / n;
  const rest = points.map((q) => ({ x: q.x - cx, y: q.y - cy }));
  const bottom = Math.max(...points.map((p) => p.y));
  const links = edges.map(([a, b]) => [
    a,
    b,
    Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y),
  ]);
  // High-degree hubs need smaller steps to keep the spring solver stable.
  const steps =
    Math.max(...points.map((_, i) => edges.filter((e) => e.includes(i)).length)) > 8 ? 3 : 1;
  const drag = Math.pow(0.998, 1 / steps);
  const dim = links.length * 2 + 1;
  function trial(g, record = false) {
    const p = points.map(({ x, y }) => ({ x: x - cx, y: y - bottom, u: 0, v: 0 }));
    const frames = [],
      dt = 1 / (120 * steps);
    let start = mean(p);
    // Three seconds of scored movement after a passive settling period.
    for (let t = -60 * steps; t <= 360 * steps; t++) {
      const phase = t * dt * (8 + 4 * Math.tanh(g[0]));
      const s = Math.sin(phase),
        c = Math.cos(phase),
        ramp = Math.min(1, Math.max(0, t / (30 * steps)));
      for (let i = 0; i < links.length; i++) {
        const [a, b, len] = links[i],
          A = p[a],
          B = p[b];
        const dx = B.x - A.x,
          dy = B.y - A.y,
          d = Math.hypot(dx, dy) || 0.001;
        const target = len * (1 + 0.26 * ramp * Math.tanh(g[2 * i + 1] * s + g[2 * i + 2] * c));
        const force =
          ((650 * (d - target) + (16 * ((B.u - A.u) * dx + (B.v - A.v) * dy)) / d) * dt) / d;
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
      const sin = cross / norm,
        cos = dot / norm;
      for (let i = 0; i < n; i++) {
        const q = p[i],
          a = rest[i];
        q.u += (mx / n + cos * a.x - sin * a.y - q.x) * 110 * dt;
        q.v += (my / n + sin * a.x + cos * a.y - q.y) * 110 * dt;
        q.v += 760 * dt;
        q.u *= drag;
        q.v *= drag;
        q.y += q.v * dt;
        q.x += q.u * dt;
        const y = ground(course, q.x);
        if (q.y >= y) {
          q.y = y;
          // Resolve contact in the local tangent and normal of the course.
          const slope =
            course === "meadow" ? 0 : (ground(course, q.x + 0.25) - ground(course, q.x - 0.25)) * 2;
          const normal = q.v - slope * q.u;
          if (normal > 0) {
            const tangent = q.u + slope * q.v;
            q.u =
              (Math.sign(tangent) * Math.max(0, Math.abs(tangent) - 0.92 * normal)) /
              (1 + slope * slope);
            q.v = slope * q.u;
          }
        }
      }
      if (t === 0) start = mean(p);
      if (record && t % (4 * steps) === 0) frames.push(p.map(({ x, y }) => ({ x, y })));
    }
    return { score: mean(p) - start, frames };
  }
  if (replay) {
    yield trial(replay, true);
    return;
  }
  let elite = [],
    first;
  for (let gen = 1; true; gen++) {
    const pool = elite.slice();
    for (let i = 0; i < 24; i++) {
      const parent = elite[i % 4],
        sigma = i % 3 === 0 ? 0.18 : 0.65;
      const g = Array.from({ length: dim }, (_, j) =>
        parent && i < 22 ? parent.g[j] + (rand() + rand() - 1) * sigma * 2 : rand() * 2 - 1,
      );
      pool.push({ g, score: trial(g).score });
    }
    elite = pool.sort((a, b) => b.score - a.score).slice(0, 4);
    const best = trial(elite[0].g, true);
    if (!first) first = best;
    yield { gen, best, first, genes: elite[0].g };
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
