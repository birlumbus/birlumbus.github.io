import kanjiUrl from '../assets/kanji.woff2?url';

// Vertical words from the opening dialogue: world, sun, hero.
const words = [
  { text: '世界', x: 52, y: 145, size: 38, ink: '#477786', phase: 1.8 },
  { text: '太陽', x: 208, y: 61, size: 38, ink: '#477786', phase: 4.1 },
  { text: '勇者', x: 130, y: 85, size: 94, ink: '#193946', phase: 0 },
];

export async function createKanjiPreview(canvas) {
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / 260, canvas.height / 260);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  try {
    const face = new FontFace('ReaderKanji', 'url("' + kanjiUrl + '")');
    document.fonts.add(await face.load());
  } catch {
    // The local Mincho faces can still paint the preview if the font fails.
  }

  let time = 0, last = 0, frame = null;
  let shift = 0, target = 0;

  function draw() {
    ctx.clearRect(0, 0, 260, 260);
    ctx.fillStyle = '#d86b50';
    ctx.beginPath();
    ctx.arc(157 - shift, 54 + 3 * Math.sin(time), 24, 0, Math.PI * 2);
    ctx.fill();

    for (const { text, x, y, size, ink, phase } of words) {
      const dx = 3 * Math.sin(time * 0.7 + phase) + shift * size / 60;
      const dy = 6 * Math.sin(time + phase);
      ctx.font = size + 'px ReaderKanji, "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif';
      ctx.fillStyle = ink;
      for (const [i, glyph] of [...text].entries()) {
        ctx.fillText(glyph, x + dx, y + dy + i * size);
      }
    }
  }

  function tick(now) {
    const elapsed = Math.min(now - last, 60) / 1000;
    last = now;
    time += elapsed * 1.4;
    shift += (target - shift) * (1 - Math.exp(-8 * elapsed));
    draw();
    frame = requestAnimationFrame(tick);
  }

  return {
    draw,
    reveal() { time = shift = target = 0; },
    lookAt(x) { target = 6 * Math.max(-1, Math.min(1, x)); },
    start() {
      if (frame !== null) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    },
    pause() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
    },
  };
}
