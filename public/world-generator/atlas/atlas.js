const $ = (s) => document.querySelector(s);
const canvas = $('canvas'),
  ctx = canvas.getContext('2d'),
  seed = $('#seed'),
  notice = $('#notice');
const PI = Math.PI,
  clamp = (n, a, b) => Math.max(a, Math.min(b, n));
let frameBuffer,
  world,
  worker,
  busy = false,
  flat = false,
  plates = false,
  yaw = 0,
  tilt = 0,
  zoom = 1,
  frame,
  timer,
  current;
let cancelPending;
const pointers = new Map(),
  recent = [];
function reset() {
  clearProbe();
  yaw = flat ? 0 : (world?.opening ?? 0);
  tilt = 0;
  zoom = 1;
  draw();
}
function draw(fast = false) {
  cancelAnimationFrame(frame);
  clearTimeout(timer);
  if (fast) timer = setTimeout(() => draw(), 140);
  frame = requestAnimationFrame(() => {
    if (!world) return;
    const ratio = Math.min(
      devicePixelRatio,
      (fast ? 550 : 1450) / Math.max(1, Math.min(canvas.clientWidth, canvas.clientHeight)),
    );
    const w = Math.max(1, Math.round(canvas.clientWidth * ratio)),
      h = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const texture = plates ? world.overlay : world.rgba;
    if (flat) {
      const width = Math.min(w * 0.95, h * 1.94) * zoom,
        height = width / 2;
      const offset = clamp(
        (tilt / PI) * height,
        -Math.max(0, (height - h) / 2),
        Math.max(0, (height - h) / 2),
      );
      const x = (w - width) / 2 - (yaw / (2 * PI)) * width,
        y = (h - height) / 2 + offset;
      ctx.clearRect(0, 0, w, h);
      const source = mapImage();
      ctx.save();
      ctx.beginPath();
      ctx.rect((w - width) / 2, 0, width, h);
      ctx.clip();
      for (let k = -1; k <= 1; k++) ctx.drawImage(source, x + k * width, y, width + 0.4, height);
      ctx.restore();
      return;
    }
    const radius = 0.475 * Math.min(w, h) * zoom,
      ct = Math.cos(tilt),
      st = Math.sin(tilt);
    // Reuse the frame while the pointer moves, including on high-DPI screens.
    if (!frameBuffer || frameBuffer.width !== w || frameBuffer.height !== h) {
      frameBuffer = ctx.createImageData(w, h);
    } else {
      frameBuffer.data.fill(0);
    }
    const pixels = frameBuffer,
      out = pixels.data;
    for (let j = 0; j < h; j++) {
      const y = (h / 2 - j - 0.5) / radius;
      if (Math.abs(y) >= 1) continue;
      const half = Math.sqrt(1 - y * y) * radius;
      const end = Math.min(w, Math.ceil(w / 2 + half - 0.5));
      for (let i = Math.max(0, Math.ceil(w / 2 - half - 0.5)); i < end; i++) {
        const x = (i + 0.5 - w / 2) / radius,
          z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
        const u = (Math.atan2(x, z * ct - y * st) + yaw) * (1024 / PI) + 1023.5;
        const v = clamp(511.5 - Math.asin(clamp(z * st + y * ct, -1, 1)) * (1024 / PI), 0, 1023);
        const a = Math.floor(u),
          b = v | 0,
          dx = u - a,
          dy = v - b;
        const l = (a & 2047) * 4,
          r = ((a + 1) & 2047) * 4,
          t = b * 8192,
          d = Math.min(b + 1, 1023) * 8192;
        const light = 0.78 + 0.27 * z - 0.17 * x + 0.12 * y,
          air = 1 - z,
          glow = air * air * air * air;
        const dest = (j * w + i) * 4;
        for (let c = 0; c < 3; c++) {
          const top = texture[t + l + c] * (1 - dx) + texture[t + r + c] * dx;
          const bot = texture[d + l + c] * (1 - dx) + texture[d + r + c] * dx;
          out[dest + c] = (top * (1 - dy) + bot * dy) * light + glow * (65 + 42 * c);
        }
        out[dest + 3] = Math.min(255, z * z * radius * 130);
      }
    }
    ctx.putImageData(pixels, 0, 0);
  });
}
// Allocate only the selected flat-map image, when it is actually used.
function mapImage() {
  if (world.map && world.layer === plates) return world.map;
  const rgba = plates ? world.overlay : world.rgba;
  const map = document.createElement('canvas');
  map.width = 2048;
  map.height = 1024;
  map.getContext('2d').putImageData(new ImageData(rgba, 2048, 1024), 0, 0);
  world.layer = plates;
  world.map = map;
  return map;
}
function load(value, params = [], random = false, navigating = false) {
  if (busy) return;
  if (typeof DecompressionStream === 'undefined' || typeof Worker === 'undefined') {
    notice.textContent =
      'This generator needs a browser with web workers and gzip support. Try a current version of Chrome, Safari or Firefox.';
    return;
  }
  if (!/^\d{1,20}$/.test(value) || BigInt(value) > 18446744073709551615n) {
    notice.textContent = 'Enter a whole number from 0 to 18446744073709551615.';
    return;
  }
  value = BigInt(value).toString();
  clearTimeout(messageTimer);
  clearProbe();
  busy = true;
  seed.disabled = $('#go').disabled = $('#random').disabled = true;
  notice.textContent = 'Building terrain…';
  const slow = setTimeout(() => {
    notice.textContent = 'Still loading the terrain. Each new snapshot is about 2 MB.';
  }, 2500);
  const limit = setTimeout(fail, 45000);
  cancelPending = () => {
    done();
    worker?.terminate();
    worker = null;
  };
  function done() {
    cancelPending = null;
    clearTimeout(limit);
    clearTimeout(slow);
    busy = false;
    seed.disabled = $('#go').disabled = $('#random').disabled = false;
  }
  function fail() {
    done();
    worker?.terminate();
    worker = null;
    notice.textContent = 'Could not load terrain. Retry with the arrow or choose New world.';
  }
  try {
    worker ??= new Worker('terrain.js');
    worker.onerror = fail;
    worker.onmessageerror = fail;
    worker.onmessage = ({ data }) => {
      if (data.error) {
        fail();
        return;
      }
      if (!data.rgba || !data.overlay || !data.elevation || !data.ids) {
        fail();
        return;
      }
      const push = !navigating && !!world && data.seed !== current;
      if (push) {
        // Preserve the last viewpoint so browser Back recovers a favorite.
        try {
          history.replaceState(null, '', '#' + encodeView());
        } catch {}
      }
      world = data;
      seed.value = current = data.seed;
      recent.unshift(data.id);
      recent.length = Math.min(recent.length, 3);
      $('#stats').textContent =
        (100 * world.land).toFixed(1) + '% land  ·  ' + world.plates + ' plates';
      $('#origin').textContent = 'Source simulation ' + data.id + '  ·  180 million years';
      $('#save').disabled = $('#share').disabled = false;
      notice.textContent = '';
      done();
      reset();
      if (params.length === 5) restoreView(params);
      try {
        if (push) history.pushState(null, '', '#' + encodeView());
        else history.replaceState(null, '', '#' + (params.length === 5 ? encodeView() : current));
      } catch {}
    };
    worker.postMessage(random ? { seed: value, avoid: [...recent] } : value);
  } catch {
    fail();
  }
}
function view(map) {
  flat = map;
  $('#globe').setAttribute('aria-pressed', !map);
  $('#map').setAttribute('aria-pressed', map);
  $('#hint').textContent = map
    ? 'Drag to pan · Click to inspect'
    : 'Drag to rotate · Click to inspect';
  reset();
}
$('#globe').onclick = () => view(false);
$('#map').onclick = () => view(true);
$('#plates').onclick = () => {
  $('#plates').setAttribute('aria-pressed', (plates = !plates));
  draw();
};
$('#info').onclick = () => $('dialog').showModal();
$('footer form').onsubmit = (e) => {
  e.preventDefault();
  load(seed.value.trim());
};
$('#random').onclick = () => load(String(crypto.getRandomValues(new Uint32Array(1))[0]), [], true);
// Hit-testing uses the same pixel centres and camera as the display.
function coordinate(px, py) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (flat) {
    const width = Math.min(w * 0.95, h * 1.94) * zoom,
      height = width / 2;
    const shift = Math.max(0, (height - h) / 2);
    const x = (px - w / 2) / width,
      y = (py - h / 2 - clamp((tilt / PI) * height, -shift, shift)) / height;
    if (Math.abs(x) > 0.5 || Math.abs(y) > 0.5) return;
    return [x * 2 * PI + yaw, -y * PI];
  }
  const radius = 0.475 * Math.min(w, h) * zoom,
    x = (px - w / 2) / radius,
    y = (h / 2 - py) / radius;
  if (x * x + y * y > 1) return;
  const z = Math.sqrt(1 - x * x - y * y),
    ct = Math.cos(tilt),
    st = Math.sin(tilt);
  return [Math.atan2(x, z * ct - y * st) + yaw, Math.asin(clamp(y * ct + z * st, -1, 1))];
}
const probe = $('#probe'),
  pin = $('#pin');
function clearProbe() {
  probe.hidden = pin.hidden = true;
}
function inspect(x, y) {
  clearProbe();
  const point = coordinate(x, y);
  if (!point || !world) return;
  const [ang, lat] = point,
    lon = wrap(ang);
  const i =
    clamp(Math.floor((0.5 - lat / PI) * 1024), 0, 1023) * 2048 +
    (Math.floor((1 + lon / PI) * 1024) & 2047);
  const n = world.elevation[i],
    plate = world.ids[i] + 1;
  const degrees = (a) => Math.abs((a * 180) / PI).toFixed(1) + '°';
  const pos = degrees(lat) + (lat < 0 ? 'S' : 'N') + ' ' + degrees(lon) + (lon < 0 ? 'W' : 'E');
  const terrain =
    n === 0 ? 'Sea level' : Math.abs(n).toLocaleString('en-US') + (n < 0 ? ' m deep' : ' m high');
  probe.textContent = pos + '  ·  ' + terrain + '  ·  Plate ' + plate;
  pin.style.left = x + 'px';
  pin.style.top = y + 'px';
  probe.hidden = pin.hidden = false;
}
function wrap(a) {
  return ((((a + PI) % (2 * PI)) + 2 * PI) % (2 * PI)) - PI;
}
function spinSize() {
  return flat
    ? Math.min(canvas.clientWidth * 0.95, canvas.clientHeight * 1.94) / (2 * PI)
    : Math.min(canvas.clientWidth, canvas.clientHeight) * 0.475;
}
function limitTilt() {
  const max = flat ? Math.max(0, PI / 2 - canvas.clientHeight / (2 * spinSize() * zoom)) : PI / 2;
  tilt = clamp(tilt, -max, max);
}
function magnify(by, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
  clearProbe();
  const before = coordinate(x, y);
  zoom = clamp(zoom * by, 1, 6);
  const after = coordinate(x, y);
  // Preserve the location beneath the pointer when zooming into a feature.
  if (before && after) {
    tilt += before[1] - after[1];
    limitTilt();
    yaw = wrap(yaw + before[0] - coordinate(x, y)[0]);
  }
  limitTilt();
  if (flat && zoom === 1) yaw = 0;
  draw(true);
}
$('#plus').onclick = () => magnify(1.35);
$('#minus').onclick = () => magnify(1 / 1.35);
$('#home').onclick = reset;
canvas.onwheel = (e) => {
  e.preventDefault();
  const multiplier = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
  magnify(Math.exp(-clamp(e.deltaY * multiplier, -160, 160) * 0.002), e.offsetX, e.offsetY);
};
function drag(dx, dy) {
  clearProbe();
  const size = spinSize() * zoom;
  yaw = wrap(yaw - dx / size);
  tilt += dy / size;
  limitTilt();
  draw(true);
}
let tap;
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, e);
  tap = pointers.size === 1 ? e : null;
};
canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
  pointers.delete(e.pointerId);
  tap = null;
};
canvas.onpointerup = (e) => {
  if (tap && Math.hypot(e.clientX - tap.clientX, e.clientY - tap.clientY) < 5)
    inspect(e.offsetX, e.offsetY);
  tap = null;
  pointers.delete(e.pointerId);
};
canvas.onpointermove = (e) => {
  const last = pointers.get(e.pointerId);
  if (!last) return;
  if (tap && Math.hypot(e.clientX - tap.clientX, e.clientY - tap.clientY) < 5) return;
  tap = null;
  if (pointers.size === 2) {
    const other = [...pointers.values()].find((p) => p !== last);
    const dist = (p) => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY);
    magnify(
      dist(e) / Math.max(1, dist(last)),
      (e.offsetX + other.offsetX) / 2,
      (e.offsetY + other.offsetY) / 2,
    );
  } else drag(e.clientX - last.clientX, e.clientY - last.clientY);
  pointers.set(e.pointerId, e);
};
canvas.onkeydown = (e) => {
  const actions = {
    Home: reset,
    '+': () => magnify(1.3),
    '=': () => magnify(1.3),
    '-': () => magnify(0.77),
    ArrowLeft: () => drag(40, 0),
    ArrowRight: () => drag(-40, 0),
    ArrowUp: () => drag(0, 40),
    ArrowDown: () => drag(0, -40),
    Enter: () => inspect(canvas.clientWidth / 2, canvas.clientHeight / 2),
    Escape: clearProbe,
  };
  if (Object.hasOwn(actions, e.key)) {
    e.preventDefault();
    actions[e.key]();
  }
};
let messageTimer;
function flash(text) {
  clearTimeout(messageTimer);
  notice.textContent = text;
  messageTimer = setTimeout(() => {
    if (!busy && notice.textContent === text) notice.textContent = '';
  }, 2600);
}
$('#save').onclick = () => {
  if (!world) return;
  const name = 'world-' + current + (plates ? '-plates' : '') + '.png';
  mapImage().toBlob((blob) => {
    if (!blob) {
      flash('Could not create the map image.');
      return;
    }
    const link = document.createElement('a');
    link.download = name;
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  });
};
const offline = location.protocol === 'file:';
if (offline) {
  $('#share').title = 'Copy seed';
  $('#share').setAttribute('aria-label', 'Copy seed');
}
function encodeView() {
  return [
    current,
    flat ? 'map' : 'globe',
    Number(plates),
    yaw.toFixed(6),
    tilt.toFixed(6),
    zoom.toFixed(4),
  ].join(',');
}
$('#share').onclick = async () => {
  if (!world || busy) return;
  const target = offline ? current : location.href.split('#')[0] + '#' + encodeView();
  try {
    await navigator.clipboard.writeText(target);
    flash(offline ? 'Seed copied' : 'Link copied');
  } catch {
    if (!offline) {
      try {
        history.replaceState(null, '', '#' + encodeView());
        flash('Copy this view from the address bar.');
      } catch {
        flash('Clipboard unavailable.');
      }
    } else {
      seed.value = current;
      seed.select();
      flash('Press ⌘C or Ctrl+C to copy the seed.');
    }
  }
};
function restoreView(params) {
  const [mode, layer, a, b, c] = params;
  const values = [a, b, c].map(Number);
  if (
    !['map', 'globe'].includes(mode) ||
    !['0', '1'].includes(layer) ||
    !values.every(Number.isFinite)
  )
    return;
  view(mode === 'map');
  plates = layer === '1';
  $('#plates').setAttribute('aria-pressed', plates);
  yaw = wrap(values[0]);
  tilt = values[1];
  zoom = clamp(values[2], 1, 6);
  limitTilt();
  draw();
}
new ResizeObserver(() => {
  clearProbe();
  limitTilt();
  draw();
}).observe(canvas);
function fromAddress() {
  if (busy) {
    // A history change while loading takes precedence over the pending result.
    cancelPending?.();
  }
  const [id, ...params] = location.hash.slice(1).split(',');
  const initial = id || new URLSearchParams(location.search).get('seed') || '0';
  load(
    /^\d{1,20}$/.test(initial) && BigInt(initial) <= 18446744073709551615n ? initial : '0',
    params,
    false,
    true,
  );
}
globalThis.onhashchange = fromAddress;
fromAddress();
