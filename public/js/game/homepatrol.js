import { menuMotion } from './menumotion.js';

// The patrol is scenery, not a game or an interaction surface.
export function mountHomePatrol(veil) {
  const frame = document.createElement('div');
  frame.className = 'home-patrol ph-frame';
  frame.innerHTML = `<canvas aria-label="Patrol on Endor" hidden></canvas>
    <span class="ph-callsign" hidden></span>`;
  const canvas = frame.querySelector('canvas'), callsign = frame.querySelector('.ph-callsign'),
    lifecycle = new AbortController();
  let name;
  try { name = localStorage.getItem('swr.mpname')?.trim().slice(0, 32); } catch {}
  callsign.textContent = name || 'Local player';
  veil.prepend(frame);
  let scene, raf = 0, seconds = 26.7, last = 0, lastPaint = 0, frames = 0, inView = true;
  const visible = () => inView && !document.hidden && frame.isConnected && frame.checkVisibility() && !veil.querySelector('.title-drawer[open]');
  function stop() {
    cancelAnimationFrame(raf);
    raf = last = lastPaint = 0;
  }
  function draw() {
    if (!scene || !visible() || !frame.clientWidth || !frame.clientHeight) return;
    try {
      const result = scene.draw(frame.clientWidth, frame.clientHeight, seconds, { still: menuMotion.matches });
      if (canvas.hidden) {
        canvas.hidden = false;
        frame.dataset.ready = 'true';
        frame.dataset.cast = result.actors;
      }
      frame.dataset.patrol = menuMotion.matches ? 'still' : 'patrol';
      frame.dataset.pose = `${result.x.toFixed(1)},${result.y.toFixed(1)},${result.yaw.toFixed(2)}`;
      frame.dataset.facing = result.facing.toFixed(2);
      const [x, y] = result.framing;
      callsign.style.left = `${Math.max(16, Math.min(84, x * 100))}%`;
      callsign.style.top = `max(48px, ${y * 100}%)`;
      callsign.hidden = y < 0 || y >= 1;
      frame.dataset.framing = result.framing.map(n => n.toFixed(2)).join(',');
      frame.dataset.formation = result.states.join(',');
      frame.dataset.beat = result.stopped ? 'scan' : 'walk';
      frame.dataset.frames = ++frames;
    } catch {
      unavailable();
    }
  }
  function tick(now) {
    raf = 0;
    if (!scene || !visible() || menuMotion.matches) return stop();
    if (last) seconds += Math.min((now - last) / 1000, 0.075);
    last = now;
    if (!lastPaint || now - lastPaint >= 31) {
      lastPaint = now;
      draw();
    }
    if (scene) raf = requestAnimationFrame(tick);
  }
  function wake() {
    if (!scene || !visible()) return stop();
    draw();
    if (scene && !menuMotion.matches) { if (!raf) raf = requestAnimationFrame(tick); }
    else stop();
  }
  function release() {
    const old = scene;
    scene = null;
    stop();
    old?.close();
  }
  function unavailable() {
    release();
    canvas.hidden = callsign.hidden = true;
    frame.dataset.ready = 'false';
  }
  canvas.addEventListener('webglcontextlost', () => { if (scene) unavailable(); }, { signal: lifecycle.signal });
  document.addEventListener('visibilitychange', wake, { signal: lifecycle.signal });
  menuMotion.addEventListener('change', wake, { signal: lifecycle.signal });
  const resize = new ResizeObserver(wake), visibility = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; wake(); });
  resize.observe(frame);
  visibility.observe(frame);
  const show = new MutationObserver(wake);
  show.observe(veil, { attributes: true, attributeFilter: ['style', 'data-section'] });
  show.observe(veil.querySelector('.title-drawer'), { attributes: true, attributeFilter: ['open'] });
  return {
    async start() {
      const wanted = () => frame.isConnected && !lifecycle.signal.aborted;
      try {
        const { openPatrolScene } = await import('./homepatrolscene.js');
        if (!wanted()) return;
        const ready = await openPatrolScene(canvas, wanted);
        if (!wanted()) { ready.close(); return; }
        scene = ready;
        wake();
      } catch (e) {
        if (wanted()) { console.warn('Home patrol:', e.message); unavailable(); }
      }
    },
    close() {
      lifecycle.abort();
      resize.disconnect();
      visibility.disconnect();
      show.disconnect();
      release();
    }
  };
}
