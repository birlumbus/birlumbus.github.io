// Keep the portfolio's existing icosphere and index order. Rebuild just the
// heights from a low-pass sample of the demo's opening seed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const file = 'src/assets/world-preview.bin';
const dir = 'public/world-generator/atlas/';
const count = 10242;
const target = fs.readFileSync(file);
assert.equal(target.byteLength, 204816);
const old = Buffer.from(target);
const worker = {};
new Function('self', 'fetch', fs.readFileSync(dir + 'terrain.js', 'utf8'))(
  worker,
  async (name) => new Response(fs.readFileSync(dir + name)),
);
worker.postMessage = ({ elevation, error, opening }) => {
  assert(!error, error);
  for (let i = 0; i < count; i++) {
    const x = target.readInt16LE(i * 6),
      y = target.readInt16LE(i * 6 + 2),
      z = target.readInt16LE(i * 6 + 4);
    const lon = Math.atan2(y, x) + opening,
      lat = Math.atan2(z, Math.hypot(x, y));
    const u = Math.round(1023.5 + (lon * 1024) / Math.PI);
    const v = Math.round(511.5 - (lat * 1024) / Math.PI);
    let sum = 0,
      weight = 0;
    for (let dx = -6; dx <= 6; dx += 2)
      for (let dy = -6; dy <= 6; dy += 2) {
        const a = (u + Math.round(dx / Math.max(0.1, Math.cos(lat)))) & 2047;
        const b = Math.max(0, Math.min(1023, v + dy));
        const w = Math.exp(-(dx * dx + dy * dy) / 24);
        sum += elevation[b * 2048 + a] * w;
        weight += w;
      }
    target.writeInt16LE(Math.round(sum / weight), count * 6 + i * 2);
  }
  if (process.argv.includes('--write')) fs.writeFileSync(file, target);
  else assert.deepEqual(target, old, 'Regenerate the homepage globe with --write');
};
worker.onmessage({ data: '0' });
