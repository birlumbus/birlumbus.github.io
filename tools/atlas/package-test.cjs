// Verify the final offline document and built static assets in isolated JS workers.
// This covers serialization, compression, structured cloning and transferable buffers.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { Worker } = require('node:worker_threads');
const { once } = require('node:events');
const dir = path.resolve(process.argv[2] || 'public/world-generator/atlas');
const html = fs.readFileSync(process.argv[3], 'utf8');
const script = html.match(/<script>([\s\S]+)<\/script>/)[1];
new vm.Script(script);
const embedded = JSON.parse(script.split('new Blob([')[1].split("],{type:'text/javascript'}")[0]);
const web = fs.readFileSync(path.join(dir, 'terrain.js'), 'utf8');
assert(embedded.endsWith(web));
assert(!/<script [^>]*src=|<link [^>]*stylesheet/.test(html));
assert(fs.readFileSync(path.join(dir, 'index.html'), 'utf8').includes('src="atlas.js"'));
const sources = JSON.parse(web.match(/const SOURCES\s*=\s*(\[[^\]]+\])/)[1]);
const harness = `
const {parentPort}=require("node:worker_threads");
global.self=global;
global.postMessage=(value,buffers)=>parentPort.postMessage(value,buffers);
global.fetch=async name=>{
  if(self.inlineData)throw Error("Offline worker made a network request");
  return new Response(require("node:fs").readFileSync(require("node:path").resolve(${JSON.stringify(dir)}, name)));
};
parentPort.on("message",data=>self.onmessage({data}));
`;
async function run(source) {
  const worker = new Worker(harness + source, { eval: true });
  const results = [],
    seen = new Set();
  try {
    const choose = new Function('self', web + ';return choose;')({});
    const seeds = [];
    for (let i = 0; i < 1000 && seeds.length < sources.length; i++) {
      let id = choose(String(i)).id;
      if (!seen.has(id)) {
        seen.add(id);
        seeds.push(String(i));
      }
    }
    assert.equal(seeds.length, sources.length);
    for (const seed of [...seeds, seeds[0]]) {
      const start = performance.now();
      worker.postMessage(seed);
      const [r] = await once(worker, 'message');
      assert(!r.error, r.error);
      assert.equal(r.seed, seed);
      assert.equal(r.id, choose(seed).id);
      const hash = crypto.createHash('sha256');
      for (const key of ['rgba', 'overlay', 'elevation', 'ids']) {
        assert.equal(r[key].length, 2048 * 1024 * (key === 'rgba' || key === 'overlay' ? 4 : 1));
        hash.update(r[key]);
      }
      const ms = Math.round(performance.now() - start);
      console.log('seed', seed, 'snapshot', r.id, ms, 'ms');
      results.push(hash.digest('hex'));
    }
    assert.equal(results[0], results.at(-1));
    return results;
  } finally {
    await worker.terminate();
  }
}
(async () => {
  const site = await run(web);
  const local = await run(embedded);
  assert.deepEqual(site, local);
  console.log('Identical site and standalone outputs for every snapshot');
})();
