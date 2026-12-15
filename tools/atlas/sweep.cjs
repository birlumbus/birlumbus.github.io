// Sweep a fixed sequence. Timings include local reads and decoding, not network or drawing.
const fs = require('node:fs'),
  assert = require('node:assert/strict'),
  crypto = require('node:crypto');
const dir = 'public/world-generator/atlas/';
let result;
const worker = { postMessage: (value) => (result = value) };
const src = fs.readFileSync(dir + 'terrain.js', 'utf8');
const sources = new Function('self', 'fetch', src + ';return SOURCES;')(
  worker,
  async (path) => new Response(fs.readFileSync(dir + path)),
);
const runs = [],
  recent = [],
  hashes = new Set();
const range = (items) => [Math.min(...items), Math.max(...items)];
(async () => {
  for (let i = 0; i < Number(process.argv[2] || 36); i++) {
    const t = performance.now();
    await worker.onmessage({ data: { seed: String((391817 + i * 31337) >>> 0), avoid: recent } });
    const ms = Math.round(performance.now() - t);
    const { seed, id, land, plates, rgba, overlay, ids, elevation, error } = result;
    assert(!error, error);
    assert(!recent.slice(0, Math.min(3, sources.length - 1)).includes(id));
    recent.unshift(id);
    recent.length = Math.min(3, recent.length);
    const hash = crypto.createHash('sha256').update(elevation).digest('hex');
    assert(!hashes.has(hash));
    hashes.add(hash);
    assert(land > 0.1 && land < 0.6 && plates > 4 && plates <= 30);
    let lo = Infinity,
      hi = -Infinity,
      seam = 0,
      local = 0,
      edges = 0;
    for (let j = 0; j < 1024; j++) {
      const p = j * 2048;
      seam += Math.abs(elevation[p] - elevation[p + 2047]);
      for (let n = p; n < p + 2048; n++) {
        if (n > p) local += Math.abs(elevation[n] - elevation[n - 1]);
        lo = Math.min(lo, elevation[n]);
        hi = Math.max(hi, elevation[n]);
        if (overlay[n * 4] === 255 && overlay[n * 4 + 1] === 229) edges++;
        assert(rgba[n * 4 + 3] === 255 && overlay[n * 4 + 3] === 255 && ids[n] < plates);
      }
    }
    assert(edges > 1000 && lo < -3000 && hi > 2000);
    const seamRatio = (seam * 2047) / local;
    runs.push({ seed, id, plates, ms, land, lo, hi, seamRatio });
    if (process.env.PREVIEW && i < 12) fs.writeFileSync('../test-' + i + '.i16', elevation);
    if (process.env.PREVIEW && i < 12) fs.writeFileSync('../sweep-' + i + '.rgba', rgba);
  }
  const times = runs.map((r) => r.ms).sort((a, b) => a - b);
  console.log({
    count: runs.length,
    sources: [...new Set(runs.map((r) => r.id))],
    ms: range(times),
    median: times[Math.floor(times.length / 2)],
    land: range(runs.map((r) => r.land)),
    seamRatio: range(runs.map((r) => r.seamRatio)),
    elevation: [Math.min(...runs.map((r) => r.lo)), Math.max(...runs.map((r) => r.hi))],
  });
  assert.equal(new Set(runs.map((r) => r.id)).size, sources.length);
  if (process.env.PREVIEW) fs.writeFileSync('../sweep.json', JSON.stringify(runs, null, 2));
})();
