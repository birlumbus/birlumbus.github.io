// Reproducible sample per source, independent of the New world button's history.
const fs = require('node:fs'),
  assert = require('node:assert/strict'),
  path = require('node:path');
const dir = 'public/world-generator/atlas/';
const dest = process.argv[2];
fs.mkdirSync(dest, { recursive: true });
const src = fs.readFileSync(dir + 'terrain.js', 'utf8');
let data;
const worker = { postMessage: (value) => (data = value) };
const { choose, sources } = new Function(
  'self',
  'fetch',
  src + ';return {choose,sources:SOURCES};',
)(worker, (name) => new Response(fs.readFileSync(dir + name)));
const count = Number(process.argv[3] || 4),
  offset = Number(process.argv[4] || 630017);
const rows = [];
(async () => {
  for (const source of sources) {
    let taken = 0;
    for (let n = 0; n < 1000 && taken < count; n++) {
      const seed = String(offset + n * 571);
      if (choose(seed).id !== source) continue;
      const started = performance.now();
      await worker.onmessage({ data: seed });
      const ms = Math.round(performance.now() - started);
      const { id, rgba, overlay, land, plates, elevation, opening, error } = data;
      assert(!error, error);
      assert.equal(id, source);
      const name = source + '-' + seed;
      rows.push({ name, id, seed, ms, land, plates, opening });
      fs.writeFileSync(path.join(dest, name + '.i16'), elevation);
      if (taken === 0 || process.env.ALL_IMAGES) {
        fs.writeFileSync(path.join(dest, name + '.rgba'), rgba);
        fs.writeFileSync(path.join(dest, name + '.plates'), overlay);
      }
      taken++;
    }
    assert.equal(taken, count);
  }
  fs.writeFileSync(path.join(dest, 'samples.json'), JSON.stringify(rows, null, 2));
  console.log('Sampled', rows.length, 'variations from', sources.length, 'snapshots');
})();
