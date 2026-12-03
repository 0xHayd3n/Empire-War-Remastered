// Bake one relief's detailed pixels off the render thread. The message carries copies of the
// authored grid rows and the already-downsampled layer tiles, so nothing here reads a TED buffer,
// the DOM or a renderer. The answer is raw RGBA; the caller owns the canvas.
import { bakeSurface } from './surface-relief-bake.js';
self.onmessage = ({ data }) => {
  try {
    const { pixels } = bakeSurface(data);
    self.postMessage({ pixels }, [pixels.buffer]);
  } catch (err) {
    self.postMessage({ error: String(err?.message || err) });
  }
};
