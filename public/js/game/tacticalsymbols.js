// Game-specific map notation, NOT a MIL-STD-2525 symbol encoder. Frame is neutral;
// function is the central sign and optional *game weight*, not echelon, is the lower rail.
// Every mark uses the same 32 × 20 optical field. No actor, vehicle or equipment art.
const land = 'Ground', air = 'Aviation & small craft', fleet = 'Fleet', fixed = 'Installations', other = 'Command & other';
const oval = 'M9 4H23A6 6 0 0 1 23 16H9A6 6 0 0 1 9 4Z';
const ring = 'M23 10A7 7 0 1 1 9 10A7 7 0 1 1 23 10Z';
const dot = 'M19 10A3 3 0 1 1 13 10A3 3 0 1 1 19 10Z';
// Label, section, previous broad class, center strokes, optional solid mark, number of weight grades.
export const roles = {
  infantry: ['Infantry',land,'infantry','M3 2 29 18M3 18 29 2','',3],
  commando: ['Commando',land,'infantry','M3 2 25 16M3 16 25 2M29 2V18'],
  droid: ['Droid',land,'unit','M8 3H24V17H8ZM12 10H20'],
  recon: ['Reconnaissance',land,'unit','M3 17 27 3H16'],
  engineer: ['Engineer',land,'infantry','M4 15V4H28V15M12 4V11M20 4V11'],
  vehicle: ['Vehicle',land,'vehicle',oval,'',4],
  tracked: ['Tracked vehicle',land,'vehicle',oval+'M3 10H29','',4],
  wheeled: ['Wheeled vehicle',land,'vehicle','M3 6H29M8 13V19M24 13V19','',4],
  hover: ['Hover vehicle',land,'vehicle','M3 6Q16 20 29 6M7 19H25','',4],
  tank: ['Tank',land,'vehicle',oval,dot,4],
  walker: ['Walker',land,'walker',oval+'M16 4V16','',4],
  speeder: ['Speeder',land,'vehicle','M4 16H19L28 4H13Z','',3],
  skiff: ['Skiff',land,'vehicle','M5 5H28L21 15H5','',3],
  landTransport: ['Ground transport',land,'vehicle','M2 6H26M6 14H30M21 2 27 6 21 10','',3],
  artillery: ['Artillery',land,'artillery','','M22 10A6 6 0 1 1 10 10A6 6 0 1 1 22 10Z',3],
  airDefense: ['Air defense',land,'artillery','M3 15Q16 -5 29 15',dot],
  aircraft: ['Aircraft',air,'aircraft','M3 15 16 5 29 15'],
  airspeeder: ['Airspeeder',air,'aircraft','M2 12 15 3H29L16 12Z','M5 17H22V20H5Z',3],
  gunship: ['Gunship',air,'aircraft','M2 11 16 1 30 11M2 19 16 9 30 19','',3],
  airlift: ['Air transport',air,'aircraft','M3 13 16 3 29 13M5 18H27','',3],
  fighter: ['Fighter',air,'fighter','M3 5 16 16 29 5','',3],
  interceptor: ['Interceptor',air,'fighter','M3 2 16 11 29 2M3 10 16 19 29 10','',3],
  bomber: ['Bomber',air,'bomber','','M2 2H30L16 19Z',3],
  fighterBomber: ['Fighter-bomber',air,'fighter','M3 7 16 18 29 7M9 3H23','',3],
  gunboat: ['Gunboat',fleet,'corvette','M4 17 15 3M17 15H29','',0],
  transport: ['Space transport',fleet,'transport','M4 4 16 16 28 4M6 19H26','',3],
  freighter: ['Freighter',fleet,'transport','M4 3H28V17H4ZM12 3V17M20 3V17'],
  corvette: ['Corvette',fleet,'corvette','M10 17 22 3'],
  frigate: ['Frigate',fleet,'frigate','M5 17 17 3M15 17 27 3'],
  cruiser: ['Cruiser',fleet,'frigate','M2 17 13 3M11 17 22 3M20 17 31 3'],
  battlecruiser: ['Battlecruiser',fleet,'capital','M3 5H29M3 16H29M11 16 21 5'],
  capital: ['Capital ship',fleet,'capital','M3 5H29M3 15H29'],
  super: ['Supercapital',fleet,'super','M3 3H29M3 10H29M3 17H29'],
  carrier: ['Fleet carrier',fleet,'capital','M3 4H29M3 15H29M10 4V15M22 4V15'],
  station: ['Space station',fixed,'station',ring+'M2 10H9M23 10H30'],
  structure: ['Building',fixed,'structure','M7 3H25V17H7Z'],
  turret: ['Emplacement',fixed,'structure','M7 3H25V17H7Z',dot],
  defense: ['Fortification',fixed,'structure','M3 17V4H11V10H21V4H29V17'],
  production: ['Production site',fixed,'structure','M4 16V5H28V16ZM10 16V9M16 16V9M22 16V9'],
  economy: ['Economic site',fixed,'structure','M7 3H25V17H7ZM8 13 24 6'],
  hero: ['Hero',other,'hero','','M16 0 19 6 28 10 19 13 16 20 13 13 4 10 13 7Z'],
  company: ['Company',other,'company','M5 3V17M16 3V17M27 3V17'],
  regiment: ['Regiment',other,'company','M4 4H28M6 9V18M16 9V18M26 9V18'],
  squadron: ['Squadron',other,'squadron','','M16 1 21 6 16 11 11 6ZM6 10 11 15 6 20 1 15ZM26 10 31 15 26 20 21 15Z'],
  ship: ['Ship · unspecified class',other,'ship','M3 10 16 2 29 10 16 18Z'],
  unit: ['Unit · unspecified class',other,'unit','M3 8V3H10M22 3H29V8M29 12V17H22M10 17H3V12']
};
export const grades = ['', 'Light', 'Medium', 'Heavy', 'Super-heavy'];
export const symbols = Object.fromEntries(Object.entries(roles).flatMap(([role,[label,,,,,max=0]]) =>
  Array.from({length:max+1}, (_,grade) => [grade ? `${role}:${grade}` : role, {role,grade,label: grade ? `${grades[grade]} ${label.toLowerCase()}` : label}])));
export function tacticalStamp(doc,key) {
  const {role,grade} = symbols[key], [, , ,lines,solid] = roles[role], cv=doc.createElement('canvas');
  cv.width=cv.height=144;
  const g=cv.getContext('2d');g.scale(3,3);
  // Crop corners stay clear so the mod artwork is not covered by a solid square.
  g.fillStyle='#0b1824';g.fillRect(1,4,46,40);
  g.strokeStyle='#b8cbd0';g.lineWidth=2;g.strokeRect(2.5,5.5,43,37);
  g.save();g.translate(6,grade ? 8 : 12);g.scale(1.125,1.125);
  g.strokeStyle=g.fillStyle='#fcf5df';g.lineCap='butt';g.lineJoin='round';g.lineWidth=3;
  if(lines)g.stroke(new Path2D(lines));if(solid)g.fill(new Path2D(solid));g.restore();
  if(grade){
    g.fillStyle='#43525b';g.fillRect(6,31,36,1);
    g.fillStyle='#ffce80';for(let i=0;i<grade;i++)g.fillRect(24-(grade*10-4)/2+i*10,34,6,6);
  }
  return cv;
}
