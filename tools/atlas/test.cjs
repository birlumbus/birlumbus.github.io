const fs = require('node:fs'),
  vm = require('node:vm'),
  assert = require('node:assert/strict'),
  crypto = require('node:crypto');
const dir = 'public/world-generator/atlas/';
global.self = global;
global.fetch = async (name) => new Response(fs.readFileSync(dir + name));
vm.runInThisContext(fs.readFileSync(dir + 'terrain.js', 'utf8'));
let result;
global.postMessage = (r) => (result = r);
(async () => {
  let hashes = new Set(),
    bases = new Set();
  for (const seed of ['42', '0', '1', '2', '12345', '78889', '18446744073709551615', '42']) {
    const start = performance.now();
    await onmessage({ data: seed });
    assert(!result.error, result.error);
    const { land, id, plates, rgba, overlay } = result;
    const digest = crypto.createHash('sha256').update(rgba).update(overlay).digest('hex');
    console.log(
      seed,
      id,
      plates,
      land.toFixed(3),
      Math.round(performance.now() - start),
      digest.slice(0, 9),
    );
    assert(land > 0.08 && land < 0.65 && plates >= 15);
    assert.notDeepEqual(rgba, overlay);
    if (hashes.size === 7) assert(hashes.has(digest));
    else assert(!hashes.has(digest));
    hashes.add(digest);
    bases.add(id);
    if (process.env.RENDER) fs.writeFileSync('../' + seed + '.raw', rgba);
  }
  assert(bases.size >= 3);
})();
