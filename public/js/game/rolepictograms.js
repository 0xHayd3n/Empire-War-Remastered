// Familiar role pictures, not lettering, realistic equipment silhouettes or faction marks.
// All paths live in the same 24 × 20 field. The center never changes with weight.
import { symbols } from './tacticalsymbols.js';

const shield = 'M3 2Q8 3 12 0Q16 3 21 2V9Q20 15 12 20Q4 15 3 9Z';
const bolt = 'M13 0 5 12H11L9 20 21 7H14L18 0Z';
const box = 'M2 5 12 1 22 5V15L12 20 2 15Z';
const flag = 'M4 19V2M5 3Q10 0 14 3T22 3L19 11Q15 13 12 10T5 10';
// [solid areas, stroked areas, cutouts]. Cutouts are painted in panel ink;
// new silhouettes must retain their negative spaces at ordinary portrait size.
export const pictures = {
  infantry: ['M5 0Q8 -1 9 3L10 8Q10 11 5 11Q2 11 2 8L2 4Q2 1 5 0ZM4 13H10V16Q7 19 4 16ZM17 4Q20 3 21 7L22 11Q22 14 17 15Q14 15 14 12L14 8Q14 5 17 4ZM16 17 22 16 22 19Q19 22 16 20Z'],
  commando: ['M1 4Q12 0 23 4L21 15 16 17 12 13 8 17 3 15Z','','M4 7 10 8 9 11 5 10ZM14 8 20 7 19 10 15 11Z'],
  droid: ['M3 5H21L23 8V16L20 19H4L1 16V8ZM10 0H14V5H10Z','','M5 9H10V13H5ZM14 9H19V13H14Z'],
  recon: ['M0 10Q12 -7 24 10Q12 27 0 10Z','','M7 10A5 5 0 1 0 17 10A5 5 0 1 0 7 10ZM10 10A2 2 0 1 0 14 10A2 2 0 1 0 10 10Z'],
  engineer: ['M9 0H15L16 3 19 2 22 5 21 8 24 9V13L20 14 20 17 17 19 14 17 13 20H9L8 17 5 18 2 15 3 12 0 11V7L4 6 4 3 7 2 9 4Z','','M8 10A4 4 0 1 0 16 10A4 4 0 1 0 8 10Z'],
  vehicle: ['M0 10A12 8 0 1 0 24 10A12 8 0 1 0 0 10Z','','M4 10A8 4.5 0 1 0 20 10A8 4.5 0 1 0 4 10Z'],
  tracked: ['M5 1H19L23 5V15L19 19H5L1 15V5Z','','M7 5H17L19 7V13L17 15H7L5 13V7ZM6 0H9V3H6ZM15 0H18V3H15ZM6 17H9V20H6ZM15 17H18V20H15Z'],
  wheeled: ['M2 10A10 10 0 1 0 22 10A10 10 0 1 0 2 10Z','','M5.5 9Q6 4 10.5 3.5V8.5L8.5 10ZM13.5 3.5Q18 4 18.5 9L15.5 10 13.5 8.5ZM7 13 10 11.5H14L17 13Q12 20 7 13Z'],
  hover: ['', 'M2 3Q12 11 22 3M2 9Q12 17 22 9M5 16Q12 21 19 16'],
  tank: [shield,'','M11 4 6 6V9Q7 13 11 16Z'],
  walker: ['M2 4H7V10L10 12V15H0V11H3ZM14 0H19V6L23 9V12H12V8H15Z','M1 18H10M14 15H23'],
  speeder: [bolt],
  skiff: ['M1 10H23L18 16H7Z','M3 19Q7 17 11 19T20 19'],
  landTransport: [box, '', 'M3 5 12 8 21 5 20 8 13 11V17H11V11L4 8Z'],
  artillery: ['', 'M12 3A7 7 0 1 0 12.01 3ZM12 0V6M12 14V20M0 10H8M16 10H24'],
  airDefense: [shield,'','M5 11 12 5 19 11 17 13 12 9 7 13Z'],
  aircraft: ['M1 4Q12 8 23 0Q21 6 15 9H21Q18 13 11 14H16Q12 18 5 19L1 16Z'],
  airspeeder: [bolt,'M1 4H7M0 9H5'],
  gunship: ['M0 4 8 6 12 10 16 6 24 4 22 10 16 12 12 17 8 12 2 10ZM10 1H14V6H10Z'],
  airlift: ['M0 2 6 4 10 9 4 7ZM24 2 18 4 14 9 20 7ZM6 10H18V20H6Z','','M11 10H13V14H11Z'],
  fighter: ['M0 4 6 6 9 11 3 9ZM24 4 18 6 15 11 21 9Z','M12 5A5.5 5.5 0 1 0 12.01 5ZM12 2V7M12 14V18'],
  interceptor: ['', 'M2 2 10 10 2 18M12 2 20 10 12 18'],
  bomber: ['M12 2 14 8 20 4 18 10 24 11 17 14 19 19 13 16 9 20 8 15 1 17 5 12 0 9 7 8 6 3 10 7Z'],
  fighterBomber: ['M0 1 9 4 13 9 6 8ZM15 7 18 11 23 9 21 14 24 17 18 17 16 20 13 17 7 18 10 14 7 11 13 12Z'],
  gunboat: ['M2 1H6V18H2ZM7 2H21L17 6 21 10H7Z','M11 16H22M16.5 12V20'],
  transport: ['M1 1H16V14H1ZM15 13H19V10L24 15 19 20V17H9V14H15Z','','M7 1H10V6H7Z'],
  freighter: ['M7 0H17V8H7ZM0 10H10V19H0ZM14 10H24V19H14Z','','M11 0H13V4H11ZM4 10H6V14H4ZM18 10H20V14H18Z'],
  corvette: ['',flag],
  frigate: ['M2 1H5V19H2ZM7 2H23L18 7 23 11H7Z','M8 16H20'],
  cruiser: ['M2 1H5V19H2ZM7 1H23L19 5 23 9H7ZM7 12H20L16 16 20 19H7Z'],
  battlecruiser: ['M2 1H5V19H2ZM7 1H23L21 12 15 16 8 12Z','','M14 3H17L15 7H18L12 12 14 8H12Z'],
  capital: ['M1 2 7 8 12 1 17 8 23 2 20 15H4ZM4 17H20V20H4Z'],
  super: ['M0 3 6 8 12 0 18 8 24 3 21 13H3ZM2 15H22V18H2ZM7 19H17V21H7Z','','M10 9 12 6 14 9 12 12Z'],
  carrier: ['M1 8H5V14H19V8H23V18H1ZM7 1H17V8H7Z','M12 7V12'],
  station: ['','M5 10A7 7 0 1 0 19 10A7 7 0 1 0 5 10ZM1 16Q-1 10 10 6T23 4Q25 9 13 14T1 16Z'],
  structure: ['M0 9 12 0 24 9H21V19H3V9Z','','M10 12H14V20H10Z'],
  turret: ['M1 17H23V20H1ZM3 15V11Q4 4 12 4T21 11V15Z','M12 1V6','M6 10H18V12H6Z'],
  defense: ['M1 2H6V6H9V2H15V6H18V2H23V19H1Z','','M9 19V14Q12 9 15 14V19Z'],
  production: ['M1 19V6H5V1H9V9L15 5V10L23 5V19Z','','M5 13H9V16H5ZM14 13H18V16H14Z'],
  economy: ['M2 5Q2 0 12 0T22 5Q22 9 12 9T2 5ZM2 9Q11 14 22 9V12Q14 18 2 12ZM2 15Q12 20 22 15V18Q12 23 2 18Z'],
  hero: ['M12 0 15 7 23 7 17 12 19 20 12 16 5 20 7 12 1 7 9 7Z'],
  company: ['M4 5A4 4 0 1 0 12 5A4 4 0 1 0 4 5ZM15 7A3 3 0 1 0 21 7A3 3 0 1 0 15 7ZM0 18Q0 11 8 11T16 18ZM16 12Q23 11 24 18H19Q19 15 16 12Z'],
  regiment: ['M6 1H21V10H18V4H6ZM3 6H16V15H13V9H3ZM0 11H11V20H0Z'],
  squadron: ['M12 0 17 7H7ZM5 10 10 17H0ZM19 10 24 17H14Z'],
  ship: ['','M12 3A2.4 2.4 0 1 0 12.01 3ZM12 7V18M3 10Q3 17 12 18Q21 17 21 10M1 12 3 9 6 11M18 11 21 9 23 12'],
  unit: ['','M8 6Q8 1 13 1Q20 1 19 7Q19 10 15 11Q12 12 12 14M12 17V19']
};
export function roleDotStamp(doc,key) {
  const {role,grade}=symbols[key], [fill,stroke,cut]=pictures[role];
  const cv=doc.createElement('canvas');cv.width=cv.height=128;
  const g=cv.getContext('2d');g.scale(4,4);
  const ink='#0a1721', ivory='#fff4dc';
  g.fillStyle='#697c83';g.fill(new Path2D('M0 5 5 0H32V27L27 32H0Z'));
  g.fillStyle=ink;g.fill(new Path2D('M1.5 5.5 5.5 1.5H30.5V26.5L26.5 30.5H1.5Z'));
  g.save();g.translate(4,3);g.fillStyle=g.strokeStyle=ivory;g.lineWidth=2.5;g.lineJoin='round';g.lineCap='round';
  if(fill)g.fill(new Path2D(fill));if(stroke)g.stroke(new Path2D(stroke));
  if(cut){g.fillStyle=ink;g.fill(new Path2D(cut),'evenodd');}g.restore();
  // Same position and diameter at every weight; zero is genuinely blank.
  g.fillStyle='#ffcb72';for(let i=0;i<grade;i++){g.beginPath();g.arc(5.5+7*i,27,2.25,0,2*Math.PI);g.fill();}
  return cv;
}
