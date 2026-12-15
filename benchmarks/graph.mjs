// A single message-passing layer with shared weights for all joints and edges.
export const parameters = 1 + 4 * 10 + 2 * 6 + 1 + 4;
export function controller(messages = true) {
  let state = [],
    neighbors = [],
    degree = [];
  return (w, points, links, floor, s, c, out) => {
    const n = points.length;
    if (state.length !== 4 * n) {
      state = new Float64Array(4 * n);
      neighbors = new Float64Array(4 * n);
      degree = new Float64Array(n);
    }
    neighbors.fill(0);
    degree.fill(0);
    let center = 0;
    for (const p of points) center += p.x / n;
    for (let j = 0; j < n; j++) {
      const { x, y, u, v } = points[j],
        base = floor(x),
        gap = (base - y) / 130;
      const look = (floor(x + 45) - base) / 45;
      for (let k = 0; k < 4; k++) {
        const a = 1 + 10 * k;
        state[j * 4 + k] = Math.tanh(
          w[a] +
            w[a + 1] * s +
            w[a + 2] * c +
            (w[a + 3] * (x - center)) / 65 +
            w[a + 4] * gap +
            w[a + 5] * Math.tanh(u / 260) +
            w[a + 6] * Math.tanh(v / 260) +
            w[a + 7] * Number(gap < 0.004) +
            w[a + 8] * look +
            w[a + 9] * 2 * s * c,
        );
      }
    }
    if (messages)
      for (const [a, b] of links) {
        degree[a]++;
        degree[b]++;
        for (let k = 0; k < 4; k++) {
          neighbors[a * 4 + k] += state[b * 4 + k];
          neighbors[b * 4 + k] += state[a * 4 + k];
        }
      }
    for (let j = 0; j < links.length; j++) {
      const [a, b, len] = links[j],
        A = points[a],
        B = points[b];
      let drive =
        w[53] +
        w[51] * Math.tanh(3 * (Math.hypot(A.x - B.x, A.y - B.y) / len - 1)) +
        (w[52] * len) / 130;
      for (let k = 0; k < 4; k++) {
        drive +=
          (w[41 + k] * (state[a * 4 + k] + state[b * 4 + k])) / 2 +
          (w[45 + k] *
            (neighbors[a * 4 + k] / (degree[a] || 1) + neighbors[b * 4 + k] / (degree[b] || 1))) /
            2;
      }
      const x = (A.x + B.x - 2 * center) / 130,
        y = (A.y + B.y - floor(A.x) - floor(B.x)) / 260;
      out[j] =
        drive + w[49] * s + w[50] * c + x * (w[54] * s + w[55] * c) + y * (w[56] * s + w[57] * c);
    }
  };
}
export function generator(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
