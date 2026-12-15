// Exercise the actual renderer and UI handlers with a memory canvas and local worker.
const fs = require('node:fs'),
  vm = require('node:vm'),
  assert = require('node:assert/strict');
const dir = 'public/world-generator/atlas/';
const els = {},
  frames = new Map();
let frameId = 0,
  broken = false;
let pending,
  drawn,
  flatCalls = 0;
const context = {
  createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
  putImageData: (p) => {
    if (p.data.length === 2048 * 1024 * 4) return;
    drawn = p.data;
  },
  drawImage() {
    flatCalls++;
  },
  save() {},
  restore() {},
  clearRect() {},
  clip() {},
  beginPath() {},
  rect() {},
};
const element = () => ({
  style: {},
  setPointerCapture() {},
  getContext: () => context,
  clientWidth: 640,
  clientHeight: 640,
  setAttribute() {},
});
const select = (s) => (els[s] ??= element());
class Worker {
  constructor(path) {
    const self = { postMessage: (data) => this.onmessage({ data }) };
    this.self = self;
    new Function('self', 'fetch', fs.readFileSync(dir + path, 'utf8'))(self, async (path) =>
      broken ? new Response(null, { status: 404 }) : new Response(fs.readFileSync(dir + path)),
    );
  }
  terminate() {}
  postMessage(data) {
    pending = this.self.onmessage({ data });
  }
}
const scope = {
  document: { querySelector: select, createElement: element },
  devicePixelRatio: 1,
  DecompressionStream,
  location: {
    hash: '',
    search: '',
    protocol: 'https:',
    href: 'https://example.org/world-generator/atlas/',
  },
  requestAnimationFrame: (f) => {
    frames.set(++frameId, f);
    return frameId;
  },
  cancelAnimationFrame(id) {
    frames.delete(id);
  },
  history: {
    entries: [''],
    replaceState(a, b, url) {
      this.entries[this.entries.length - 1] = url;
    },
    pushState(a, b, url) {
      this.entries.push(url);
    },
  },
  crypto,
  navigator: {
    clipboard: {
      async writeText(text) {
        scope.saved = text;
      },
    },
  },
  setTimeout,
  clearTimeout,
  Worker,
  URLSearchParams,
  ResizeObserver: class {
    observe() {}
  },
  ImageData: class {
    constructor(data) {
      this.data = data;
    }
  },
};
vm.runInNewContext(fs.readFileSync(dir + 'atlas.js', 'utf8'), scope);
function render(name) {
  for (const f of frames.values()) f();
  frames.clear();
  assert.equal(drawn.length, (name === 'zoom' ? 550 : 640) ** 2 * 4);
  if (process.env.RENDER) fs.writeFileSync('../' + name + '.rgba', drawn);
  return drawn;
}
(async () => {
  await pending;
  const a = render('globe').slice();
  assert.equal(select('#seed').value, '0');
  select('#plates').onclick();
  assert.notDeepEqual(render('plates'), a);
  select('#map').onclick();
  render('map');
  assert.equal(flatCalls, 3);
  select('#globe').onclick();
  select('#plates').onclick();
  select('#plus').onclick();
  assert.notDeepEqual(render('zoom'), a);
  select('#home').onclick();
  assert.deepEqual(render('reset'), a);
  const canvas = select('canvas');
  const press = (x, y, id = 1) => ({
    clientX: x,
    clientY: y,
    offsetX: x,
    offsetY: y,
    pointerId: id,
  });
  canvas.onpointerdown(press(320, 320));
  canvas.onpointerup(press(320, 320));
  assert.match(select('#probe').textContent, /0.0°N 0.0°E.+Plate [0-9]+/);
  assert(!select('#probe').hidden);
  canvas.onpointerdown(press(1, 1));
  canvas.onpointerup(press(1, 1));
  assert(select('#probe').hidden);
  canvas.onpointerdown(press(270, 240));
  canvas.onpointermove(press(320, 320));
  canvas.onpointerup(press(320, 320));
  assert.notEqual(scope.encodeView().split(',')[3], '0.000000');
  assert(select('#probe').hidden);
  select('#map').onclick();
  assert.equal(scope.coordinate(1, 1), undefined);
  scope.inspect(320, 320);
  assert.match(select('#probe').textContent, /0.0°N 0.0°E/);
  canvas.onpointerdown(press(210, 320));
  canvas.onpointerdown(press(430, 320, 2));
  canvas.onpointermove(press(540, 320, 2));
  canvas.onpointerup(press(540, 320, 2));
  canvas.onpointerup(press(210, 320));
  assert.equal(Number(scope.encodeView().split(',')[5]), 1.5);
  select('#plates').onclick();
  await select('#share').onclick();
  assert.match(scope.saved, /#0,map,1,/);
  const saved = scope.saved.split('#')[1];
  select('#globe').onclick();
  scope.restoreView(saved.split(',').slice(1));
  assert.equal(scope.encodeView(), saved);
  select('#home').onclick();
  select('#globe').onclick();
  select('#plates').onclick();
  const previous = select('#origin').textContent;
  select('#random').onclick();
  await pending;
  assert.notEqual(previous, select('#origin').textContent);
  assert.notDeepEqual(render('random'), a);
  assert.equal(scope.history.entries.length, 2);
  assert.match(scope.history.entries[0], /^#0,globe,0,/);
  scope.location.hash = scope.history.entries[0];
  scope.onhashchange();
  await pending;
  assert.equal(scope.history.entries.length, 2);
  assert.equal(select('#seed').value, '0');
  assert.deepEqual(render('back'), a);
  select('#seed').value = '0';
  select('footer form').onsubmit({ preventDefault() {} });
  await pending;
  assert.deepEqual(render('again'), a);
  select('#seed').value = '18446744073709551616';
  select('footer form').onsubmit({ preventDefault() {} });
  assert.match(select('#notice').textContent, /whole number/);
  // An unreadable snapshot must leave the last globe intact and allow retry.
  broken = true;
  select('#random').onclick();
  await pending;
  assert.match(select('#notice').textContent, /Could not load/);
  assert.equal(select('#random').disabled, false);
  scope.draw();
  assert.deepEqual(render('after-failure'), a);
  broken = false;
  scope.load('0');
  await pending;
  assert.equal(select('#notice').textContent, '');
  assert.deepEqual(render('after-retry'), a);

  // Check view centre, map gutters, extreme aspect ratios and the poles.
  for (const [w, h] of [
    [320, 420],
    [390, 590],
    [760, 260],
    [1280, 710],
    [1920, 1080],
  ]) {
    canvas.clientWidth = w;
    canvas.clientHeight = h;
    scope.view(true);
    assert.equal(scope.coordinate(0, 0), undefined);
    assert(Math.abs(scope.coordinate(w / 2, h / 2)[0]) < 1e-8);
    scope.view(false);
    assert.equal(scope.coordinate(0, 0), undefined);
    scope.drag(1e6, 1e6);
    const [, lat] = scope.coordinate(w / 2, h / 2);
    assert(Math.abs(lat - Math.PI / 2) < 1e-7);
    scope.magnify(1000);
    assert.equal(Number(scope.encodeView().split(',')[5]), 6);
    scope.magnify(0.001);
    assert.equal(Number(scope.encodeView().split(',')[5]), 1);
    scope.reset();
  }
  console.log('View, recovery and coordinate tests passed');
})();
