// The mounted icon and the control are live immediately. Paint optional badge
// variants and cold captures after the first frame, in short batches. Rebinding
// a tile replaces its pending work; leaving the surface drops detached artwork.
const pending = new Map();
let scheduled = false;
function schedule() {
  if (scheduled || !pending.size) return;
  scheduled = true;
  requestAnimationFrame(() =>
    setTimeout(() => {
      try {
        const until = performance.now() + 4;
        for (const [element, work] of pending) {
          pending.delete(element);
          if (element.isConnected) work();
          if (performance.now() >= until) break;
        }
      } finally {
        scheduled = false;
        schedule();
      }
    }, 0)
  );
}
export function afterSurfacePaint(element, work) {
  pending.set(element, work);
  schedule();
}
