import { watcherSocketURL } from './delayed-watch.js';

const status = document.querySelector('#status'),
  canvas = document.querySelector('canvas'),
  g = canvas.getContext('2d');
const params = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
if (location.hash) history.replaceState(null, '', location.pathname);
try {
  const ws = new WebSocket(watcherSocketURL(params));
  const ping = setInterval(() => {
    if (ws.readyState === 1) ws.send('{"t":"ping"}');
  }, 25_000);
  ws.onclose = () => {
    clearInterval(ping);
    status.textContent = 'Spectator connection closed. Ask the host for a current invitation.';
  };
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.t === 'watch-ready') status.textContent = 'Connected · waiting for the first 60-second-old map.';
    if (m.t !== 'watch-frame') return;
    const f = m.frame;
    if (
      !Number.isInteger(f?.time) ||
      !Array.isArray(f.bounds) ||
      f.bounds.length !== 4 ||
      !f.bounds.every(Number.isFinite) ||
      !Array.isArray(f.marks) ||
      f.marks.length > 200
    )
      return;
    const [x0, y0, x1, y1] = f.bounds;
    if (x1 <= x0 || y1 <= y0) return;
    status.textContent = `Match time ${Math.floor(f.time / 60)}:${String(f.time % 60).padStart(2, '0')} · delayed view`;
    g.clearRect(0, 0, canvas.width, canvas.height);
    const s = Math.min((canvas.width - 44) / (x1 - x0), (canvas.height - 44) / (y1 - y0));
    const a = (canvas.width - s * (x1 - x0)) / 2,
      b = (canvas.height - s * (y1 - y0)) / 2;
    g.strokeStyle = '#63839a';
    g.strokeRect(a, b, (x1 - x0) * s, (y1 - y0) * s);
    for (const point of f.marks) {
      if (!Array.isArray(point) || point.length !== 4 || !point.every(Number.isFinite)) continue;
      const [x, y, opponent, kind] = point,
        px = a + (x - x0) * s,
        py = b + (y1 - y) * s,
        r = [3, 5, 8][kind] || 4;
      g.fillStyle = opponent ? '#ffb377' : '#9be6ff';
      g.beginPath();
      if (opponent) {
        g.moveTo(px, py - r);
        g.lineTo(px + r, py);
        g.lineTo(px, py + r);
        g.lineTo(px - r, py);
        g.closePath();
      } else g.arc(px, py, r, 0, 2 * Math.PI);
      g.fill();
    }
  };
  addEventListener(
    'pagehide',
    () => {
      clearInterval(ping);
      ws.close();
    },
    { once: true }
  );
} catch (e) {
  status.textContent = e.message;
}
