// Presentation-side timing only. Release still goes through the native move
// route; an already-claimed drag or a modifier never becomes a held move.
export const movePaceAt = ms => (ms >= 2000 ? '50%' : ms >= 1000 ? '75%' : 'default');
export const movePaceText = pace => (pace === 'default' ? 'Normal speed' : `${pace} of slowest ship`);
export const stationaryMove = (press, x, y) => Math.hypot(x - press.x, y - press.y) <= 5;
