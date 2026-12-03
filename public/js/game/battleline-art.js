// Original 24×24 scenes for the Battle line console. Each illustration has
// three layers: a shaded body or setting, a colored action silhouette, and
// pale keylines. The silhouettes, not just the colors, name the action.
export const battlelineArtViewBox = '0 0 24 24';

export const actionScenes = {
  attack: [
    'M1 18l6-3 4 4-5 4H1z M14 1h6l3 3v6l-3 3h-6l-3-3V4z',
    'M17 2l1.2 3.8L22 7l-3.8 1.2L17 12l-1.2-3.8L12 7l3.8-1.2z M2 14l9-6-7 9z M8 19l5-8-2 10z',
    'M17 5v4m-2-2h4M4 21l3-2M3 14l7-5m0 10 3-6'
  ],
  'attack-move': [
    'M1 18l4 5L21 8l2 2V1h-9l3 3z M1 5l3-3 5 3-5 4z',
    'M4 17l2 3 13-13 2 1V3h-5l2 2z M1 10l4-1-1 5z M8 8l3-3 2 2-5 4z',
    'M5 19 20 4M2 5l2-1 2 1m4 3 1-2'
  ],
  move: ['M1 9h5l6-5 10 8-10 8-6-5H1l4-3z M2 19h6v2H2z M2 3h6v2H2z', 'M6 11l6-4 7 5-7 5-6-4L1 12z', 'M7 12h12m-5-3 5 3-5 3M2 7h5M2 17h5'],
  waypoint: [
    'M12 22l-5-3 6-3 6 3z M12 2h3v16h-3z M15 3h8l-3 4 3 4h-8z',
    'M15 4h6l-2 3 2 3h-6z M2 20h3v2H2z M3 14h3v2H3z M6 10h3v2H6z',
    'M13.5 2v16m-4 1 3.5 2 3.5-2M15 4h5'
  ],
  stop: ['M5 2h14l4 5v10l-4 5H5l-4-5V7z M8 7h8v10H8z', 'M4 7h3v10H4z M17 7h3v10h-3z M10 8h4v8h-4z', 'M5 5h14m-14 14h14M11 10h2v4h-2z'],
  guard: [
    'M1 20l3-4 4-1v-5h8v5l4 1 3 4-5 2H6z M5 13C5 6 7 3 12 2c5 1 7 4 7 11l-2 2H7z',
    'M3 11c1-6 4-9 9-10 5 1 8 4 9 10h-3c-1-4-3-6-6-7-3 1-5 3-6 7z M9 14h6v5H9z',
    'M3 12c1-5 4-9 9-10 5 1 8 5 9 10m-14 7h10M10 15h4'
  ],
  reinforce: [
    'M2 16l5-3h10l5 3v4l-5 3H7l-5-3z M6 3l6-2 6 2-2 7-4 2-4-2z',
    'M1 6h3v5H1z M20 6h3v5h-3z M8 7h8l-4 5z M7 17l5-3 5 3-5 3z',
    'M4 17l3 2h10l3-2M9 4l3-1 3 1m-3 10v5'
  ],
  retreat: ['M2 12l9-7v4h10v6H11v4z', 'M19 4h3v2h-3zM19 18h3v2h-3z', 'M13 12h5'],
  beacon: [
    'M2 20l5-3h10l5 3v2H2z M10 6h4l2 13H8z',
    'M10 5l2-3 2 3v4h-4z M5 5l2 2-2 3-2-1z M19 5l2 4-2 1-2-3z M9 17h6v2H9z',
    'M1 7l3-4m16 0 3 4M11 9h2m-1 4v4m-6 4h12'
  ],
  weapon: ['M1 18l4-5h10l3 4v5H2z M8 13l4-6 5 1-1 5z', 'M12 8l8-7 3 2-10 8z M5 17h10l-2 3H3z', 'M5 17h9M15 8l6-6M19 7l4-2'],
  position: [
    'M1 13l12-6 10 7v4l-12 5-10-6z M9 9l1-5h4l1 5-3 5z',
    'M1 13l12-6 10 7-12 6z M10 2h4l2 3-4 6-4-6z',
    'M2 13l9 6 11-5M12 4v3m-3 8 2 1 3-1'
  ],
  target: [
    'M6 2h12l4 4v12l-4 4H6l-4-4V6z M9 7h6l4 5-4 5H9l-4-5z',
    'M7 3h10l-2 3H9z M7 21l2-3h6l2 3z M12 8l4 4-4 4-4-4z',
    'M7 6 5 8m12-2 2 2M5 16l2 2m12-2-2 2M10 12h4m-2-2v4'
  ],
  hardpoints: [
    'M1 13l7-5 14-5-5 7-2 5-9 6z M15 9l7 8-4 2-7-4z',
    'M2 13l8-3 6-4-5 9-6 4z M13 12h5v4h-5z M18 6h4v3h-4z',
    'M8 17l3-2 3-5m0 2h3v3h-3zm5-6h2v2h-2z'
  ],
  hold: [
    'M1 14l11-5 11 5v4l-11 5-11-5z M6 10l6-8 6 8-6 4z',
    'M3 14l9 4 9-4-9-3z M8 10l4-6 4 6-4 2z',
    'M2 14l10 5 10-5M12 6v4M3 8V5h3m12 0h3v3'
  ],
  escort: [
    'M8 19l4-17 7 17-7 3z M1 16l4-8 3 8-3 3z M17 17l4-7 2 7-2 3z',
    'M10 18l2-11 4 11-4 2z M2 15l3-5 2 5-2 2z M19 16l2-4 1 4-1 1z',
    'M12 8v10M3 15l2-3m15 4 1-2'
  ],
  screen: [
    'M2 13l4-4 4 4-2 3H4z M9 7l3-6 3 6-3 3z M15 13l4-4 4 4-2 3h-4z M7 21l5-9 5 9-5 2z',
    'M1 13C2 6 7 2 12 1c5 1 10 5 11 12l-2 1c-1-5-5-9-9-10-4 1-8 5-9 10z M10 20l2-4 2 4-2 1z',
    'M2 13l4-2 3 2m1-6 2-3 2 3m2 6 3-2 3 2'
  ],
  'hold-fire': [
    'M1 14l5-4h7l4 4v5l-4 3H4z M10 13l4-5 8-3v4l-7 4z',
    'M3 18l4-4h7l1 3-4 3H5z M4 2l16 18-2 2L2 4z',
    'M4 3l15 18M14 9l7-3M5 19h6'
  ],
  'resume-fire': [
    'M1 14l5-4h7l4 4v5l-4 3H4z M10 13l4-5 8-3v4l-7 4z',
    'M3 18l4-4h7l1 3-4 3H5z M17 2l6-1-1 4-3-1-4 2z M20 12l3-1-1 3-5 2z',
    'M5 19h6M14 10l7-3m-3-3 3-2m-2 10 3-1'
  ],
  route: [
    'M1 12l12-7 10 6v5l-11 7-11-6z M3 12l5 3 9-6 4 2-9 7-2 2-7-4z',
    'M3 14l5 3 9-6 3 1-9 7-3 1-5-3z M15 6l3-3 4 3-4 3z',
    'M3 15l5 3 9-6 2 1M18 5v2M4 12l3-2'
  ],
  'edit-waypoints': [
    'M2 4h20v16H2z M6 8h4v4H6z M15 13h4v4h-4z',
    'M3 5h18v3H3z M5 10h5v5H5z M15 13h5v5h-5z',
    'M6 6h2m2 0h2M9 12l4-2 4 4m-10-3v2m10 1v3m-1-1h2'
  ],
  aim: [
    'M1 18l6-5 5 2 5-3 6 6v4H1z M9 3h6l3 4v5H6V7z',
    'M3 18l5-3 4 2 5-2 3 3-7 2z M11 6h2v7h-2z M8 8h8v2H8z',
    'M7 6V4h3m4 0h3v2m-10 5v2h3m4 0h3v-2M11 20h3'
  ],
  pickup: [
    'M2 7l8-6 12 4v6l-8 4-12-4z M5 18l8-3 7 3v3l-8 2-7-2z',
    'M3 7l8-4 10 3-8 4z M8 13l5-3 4 3h-3v4h-3v-4z',
    'M4 8l9 3 7-3M7 19l5 2 6-2M12 13v3'
  ],
  foliage: ['M12 2l6 7h-3.5l5 6H4.5l5-6H6z', 'M11 14h2v7h-2z M2 18h20v2H2z', 'M12 6v6M9 9l3 3 3-3M3 19h18'],
  spread: ['M2 10h5v4H2zM7 11h6v2H7z', 'M13 9.5L21 2v8zM13 14.5L21 22v-8zM13 11h9v2h-9z', 'M16 5l2 2M18 17l2-2'],
  sprint: ['M4 5l8 7-8 7v-5l4-2-4-2zM13 5l8 7-8 7v-5l4-2-4-2z', 'M1 9h4v2H1zM1 13h4v2H1z', 'M5 12h3M14 12h3'],
  defend: ['M12 2l9 3v7c0 6-4.5 9-9 10-4.5-1-9-4-9-10V5z', 'M6 10h3v2h2v-2h2v2h2v-2h3v4H6z', 'M8 17h8'],
  turbo: ['M13 2L4 13h6l-1 9 9-11h-6z', 'M18 3h4v2h-4zM19 7h3v2h-3zM1 11h4v2H1zM2 16h4v2H2z', 'M12.5 5l-3 6h3l-1 5']
};

const palettes = {
  nav: ['#405a70', '#90dbff'],
  movement: ['#355b5b', '#9ce9bd'],
  combat: ['#634654', '#ffab91'],
  communication: ['#605746', '#f4d684']
};
const tones = {
  attack: 'combat',
  'attack-move': 'combat',
  aim: 'combat',
  stop: 'combat',
  'hold-fire': 'combat',
  'resume-fire': 'combat',
  weapon: 'combat',
  move: 'movement',
  waypoint: 'movement',
  route: 'movement',
  'edit-waypoints': 'movement',
  beacon: 'communication',
  reinforce: 'communication',
  pickup: 'communication'
};
export const scenePalette = key => palettes[tones[key] || 'nav'];
