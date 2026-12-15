// Inverse-map a sphere through a sequence of latitude-dependent rotations.
// Each twist preserves area and is invertible, even at the poles. Use the
// same inverse for both physical fields so boundaries stay on their terrain.
const W = 2048,
  H = 1024,
  N = W * H,
  PI = Math.PI;
function randomStream(seed) {
  let n = 2166136261;
  for (const c of seed) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Freeze the order for a release so shared seeds remain reproducible.
const SOURCES = [7, 57721, 10091, 2019, 31415, 7619, 27182];
const cache = new Map();
function choose(seed) {
  const rand = randomStream(seed);
  return { id: SOURCES[Math.floor(rand() * SOURCES.length)], rand };
}
function nextWorld(seed, avoid) {
  // Only a random request may advance to another seed. A typed seed is exact.
  let chosen = choose(seed);
  const recent = avoid.slice(0, Math.min(3, SOURCES.length - 1));
  for (let tries = 0; tries < 100 && recent.includes(chosen.id); tries++) {
    seed = String((Number(seed) + 1) >>> 0);
    chosen = choose(seed);
  }
  return { ...chosen, seed };
}
async function snapshot(id) {
  if (cache.has(id)) {
    const saved = cache.get(id);
    cache.delete(id);
    cache.set(id, saved);
    return saved;
  }
  let response;
  if (self.inlineData)
    response = new Response(Uint8Array.from(atob(self.inlineData[id]), (c) => c.charCodeAt(0)));
  else response = await fetch('./' + id + '.bin');
  if (!response.ok) throw Error('Missing snapshot');
  const raw = await new Response(
    response.body.pipeThrough(new DecompressionStream('gzip')),
  ).arrayBuffer();
  if (raw.byteLength !== 3 * N) throw Error('Damaged snapshot');
  const z = new Int16Array(raw, 0, N),
    plates = new Uint8Array(raw, 2 * N);
  for (let row = 0; row < N; row += W) for (let i = row + 1; i < row + W; i++) z[i] += z[i - 1];
  const data = { z, plates };
  if (cache.size >= 3) cache.delete(cache.keys().next().value);
  cache.set(id, data);
  return data;
}
function generate({ z, plates }, rand) {
  const height = new Float32Array(N),
    ids = new Uint8Array(N);
  const phase = Array.from({ length: 12 }, () => rand() * 2 * PI);
  const sea = rand() * 125 - 65,
    scale = 0.85 + rand() * 0.32;
  const cx = new Float64Array(W),
    sy = new Float64Array(W);
  for (let i = 0; i < W; i++) {
    const l = ((i + 0.5) / H - 1) * PI + phase[0];
    cx[i] = Math.cos(l);
    sy[i] = Math.sin(l);
  }
  // Lookup tables keep the nonlinear shears cheap on phones.
  const rotations = Array.from({ length: 6 }, (_, k) => {
    const table = new Float64Array(65538);
    for (let j = 0; j <= 32768; j++) {
      const v = j / 16384 - 1;
      const angle =
        (k < 2 ? phase[k + 1] : 0) +
        (0.245 / (k + 1)) * Math.sin((k + 1) * 1.65 * v + phase[k + 3]) +
        0.006 * Math.sin(v * 18 + phase[k + 1]);
      table[j * 2] = Math.cos(angle);
      table[j * 2 + 1] = Math.sin(angle);
    }
    return table;
  });
  let land = 0,
    area = 0;
  for (let j = 0; j < H; j++) {
    const lat = (0.5 - (j + 0.5) / H) * PI,
      c = Math.cos(lat),
      s = Math.sin(lat);
    for (let i = 0; i < W; i++) {
      let x = c * cx[i],
        y = c * sy[i],
        a = s;
      for (const t of rotations) {
        const p = 2 * Math.round((a + 1) * 16384);
        const r = x * t[p] - y * t[p + 1];
        x = y * t[p] + x * t[p + 1];
        y = a;
        a = r;
      }
      const u = (Math.atan2(y, x) / PI + 1) * H - 0.5,
        v = Math.max(0, Math.min(H - 1, (0.5 - Math.asin(a) / PI) * H - 0.5));
      const b = Math.floor(u),
        f = u - b,
        g = v - (v | 0),
        l = b & 2047,
        r = (b + 1) & 2047;
      const top = (v | 0) * W,
        bot = Math.min(top + W, N - W);
      const base =
        4 *
        ((1 - g) * (z[top + l] * (1 - f) + z[top + r] * f) +
          g * (z[bot + l] * (1 - f) + z[bot + r] * f));
      // Regional uplift and subsidence change the shoreline and relief.
      const delta =
        150 * Math.sin(6 * x + 3 * y + phase[9]) * Math.sin(5 * a - 4 * y + phase[10]) +
        43 * Math.sin(x * 22 + y * 18 + phase[11]) * Math.sin(a * 28 - x * 9 + phase[4]) -
        sea;
      const detail =
        24 * Math.sin(109 * x + 61 * a + phase[3]) * Math.sin(95 * y - 29 * x + phase[8]);
      const raw = base * (base > 0 ? scale : 1) + delta + detail;
      // Gently deepen submerged rises, leaving the shelf and abyss unchanged.
      // The smooth window has zero slope at both endpoints and stays monotonic
      // when subtracted from elevation.
      const depth = Math.max(0, Math.min(1, (-raw - 500) / 4000));
      const h = raw - 255 * 16 * depth * depth * (1 - depth) * (1 - depth);
      const q = j * W + i;
      ids[q] = plates[Math.round(v) * W + (Math.round(u) & 2047)];
      height[q] = h;
      if (h > 0) land += c;
      area += c;
    }
  }
  return { height, ids, land: land / area };
}
// Approximate land coverage on an orthographic disk. Only reframe when the
// initial view is unusually empty. Never change the planet to suit the camera.
function diskLand(height, center) {
  let landWeight = 0,
    total = 0;
  for (let j = 8; j < H; j += 16) {
    const w = Math.sin((j * PI) / H) ** 2;
    for (let i = -504; i < 512; i += 16) {
      const weight = w * Math.cos((i * PI) / H);
      if (height[j * W + ((center + i) & 2047)] > 0) landWeight += weight;
      total += weight;
    }
  }
  return landWeight / total;
}
function openingLongitude(height) {
  const first = diskLand(height, 1024);
  if (first >= 0.18 && first < 0.58) return 0;
  let distance = Infinity,
    angle = 0;
  for (let i = 0; i < W; i += 128) {
    const error = Math.abs(diskLand(height, i) - 0.34);
    if (error < distance) {
      distance = error;
      angle = (i / H - 1) * PI;
    }
  }
  return angle;
}
const stops = [
  [-9000, 7, 19, 40],
  [-5000, 14, 46, 76],
  [-3000, 25, 76, 109],
  [-1200, 42, 119, 145],
  [-250, 77, 160, 174],
  [0, 147, 206, 200],
  [1, 130, 164, 112],
  [400, 90, 138, 90],
  [1100, 164, 163, 104],
  [2100, 201, 165, 112],
  [3200, 156, 114, 86],
  [4500, 221, 211, 189],
  [5500, 255, 253, 243],
];
function paint({ height: h, ids }) {
  const lut = new Uint8Array(18001 * 3);
  let k = 0;
  for (let i = -9000; i <= 9000; i++) {
    while (k < stops.length - 2 && i > stops[k + 1][0]) k++;
    const l = stops[k],
      r = stops[k + 1],
      f = Math.min(1, (i - l[0]) / (r[0] - l[0]));
    for (let j = 0; j < 3; j++) lut[(i + 9000) * 3 + j] = l[j + 1] * (1 - f) + r[j + 1] * f;
  }
  const rgba = new Uint8ClampedArray(N * 4),
    overlay = new Uint8ClampedArray(N * 4);
  for (let j = 0; j < H; j++) {
    const w = 1 / Math.max(0.24, Math.sin(((j + 0.5) * PI) / H));
    for (let i = 0; i < W; i++) {
      const n = j * W + i,
        l = j * W + ((i - 1) & 2047),
        r = j * W + ((i + 1) & 2047),
        u = Math.max(0, j - 1) * W + i,
        d = Math.min(H - 1, j + 1) * W + i;
      const slope = ((h[r] - h[l]) * w + h[d] - h[u]) / (h[n] > 0 ? 2500 : 4300);
      const shade = 1 + (0.55 * slope) / Math.sqrt(1 + slope * slope);
      const color = Math.max(0, Math.min(18000, Math.round(h[n]) + 9000)) * 3;
      const id = ids[n],
        edge = id !== ids[l] || id !== ids[u] || id !== ids[r] || id !== ids[d];
      for (let m = 0; m < 3; m++) {
        const value = (rgba[n * 4 + m] = lut[color + m] * shade);
        overlay[n * 4 + m] = edge
          ? [255, 229, 154][m]
          : value * 0.54 + 42 + 33 * Math.cos(2.4 * id + 2.094 * m);
      }
      rgba[n * 4 + 3] = overlay[n * 4 + 3] = 255;
    }
  }
  return { rgba, overlay };
}
self.onmessage = async ({ data }) => {
  try {
    const { seed, id, rand } =
      typeof data === 'string' ? nextWorld(data, []) : nextWorld(data.seed, data.avoid);
    const { height, ids, land } = generate(await snapshot(id), rand);
    const { rgba, overlay } = paint({ height, ids });
    const elevation = new Int16Array(N);
    for (let i = 0; i < N; i++) elevation[i] = Math.round(height[i]);
    self.postMessage(
      {
        seed,
        id,
        land,
        opening: openingLongitude(height),
        plates: new Set(ids).size,
        rgba,
        overlay,
        elevation,
        ids,
      },
      [rgba.buffer, overlay.buffer, elevation.buffer, ids.buffer],
    );
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
