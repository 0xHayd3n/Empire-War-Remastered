// Original in-universe notation, not transliterated Aurebesh or faction emblems.
// The center is a cut-metal ligature; cells below are an independent weight field.
import { symbols } from './tacticalsymbols.js';

// Each die is cut in a 32 × 24 field. Repeated radicals give related roles a
// family resemblance. Large negative cuts, not tiny surface details, carry meaning.
export const dies = {
  // Ground personnel: broken uprights and oblique terminals.
  infantry: 'M2 21V8L10 1H15L8 10V17H15L11 23H2ZM18 2H30L25 8H21V18L15 23V8Z',
  commando: 'M1 22 7 7 16 1H23L13 10 8 22ZM13 22 18 12 30 3 27 14 22 14 19 22Z',
  droid: 'M2 5 8 1H16V7H9V16H16V23H6L2 19ZM21 1H28L31 5V18L26 23H21V16H25V8H21Z',
  recon: 'M1 19 10 4H25L19 10H13L7 20ZM12 22 23 12H31L25 19H21L18 22Z',
  engineer: 'M2 2H23L17 8H9V13H14L8 21H2ZM19 13 25 7H31V14H26V22H19Z',
  // A split, canted gate is the common vehicle radical. Mobility changes the closure.
  vehicle: 'M1 16 9 2H27L23 8H13L8 16ZM10 22 14 16H21L27 7H32L24 22Z',
  tracked: 'M1 15 9 2H29L25 8H13L8 15ZM3 22 6 17H30L27 22Z',
  wheeled: 'M1 15 9 2H29L25 8H13L8 15ZM7 18H15L12 23H4ZM21 18H29L26 23H18Z',
  hover: 'M1 5H8Q11 15 27 5L31 3Q26 19 14 16 5 15 1 5ZM9 20Q20 23 30 13L27 21Q17 26 9 22Z',
  tank: 'M1 15 9 2H29L25 8H13L8 15ZM10 18 17 10H29L31 15 24 23H12ZM17 17H22L25 14H20Z',
  walker: 'M1 20V9L9 2H29L25 8H12L8 12V20ZM13 22V14L20 9V19ZM24 22V14L31 9V19Z',
  speeder: 'M1 20 17 2H31L25 8H19L8 20ZM12 23 22 13H29L20 23Z',
  skiff: 'M1 11 9 3H30L24 9H12L8 13ZM4 18H18L25 12H31L21 23H6Z',
  landTransport: 'M1 19 7 6H16L12 12H10L7 19ZM13 21 19 7H25L21 16H30L26 22Z',
  artillery: 'M1 12 12 2H28L22 8H14L9 12 15 16H24L18 22H10ZM18 12 23 8 28 12 23 16Z',
  airDefense: 'M1 21V12L12 2H26L20 8H15L7 15V21ZM13 21V15L21 10H30L25 16H22L18 21Z',
  // Small craft: fan-shaped open contours. Never plan views of airframes.
  aircraft: 'M1 18 7 6 18 1 13 9 9 10 5 18ZM11 21 18 10 30 4 26 12 21 14 17 21Z',
  airspeeder: 'M2 16Q9 0 30 2L24 7Q14 7 9 16ZM8 22Q15 9 28 11L23 16Q18 15 14 22Z',
  gunship: 'M1 20 7 5 15 2V10L10 13 7 21ZM17 3H30V11L22 14V21L16 23V11L23 8H17Z',
  airlift: 'M1 14 11 3H30L25 9H14L9 14ZM3 20H19L25 13H31L23 23H5Z',
  fighter: 'M2 3H11L17 11 12 16ZM14 20 21 9 30 3 28 12 22 21 17 23Z',
  interceptor: 'M2 4H13L10 9H5ZM1 13H9L7 18H3ZM9 22 17 9 31 1 28 10 21 14 16 22Z',
  bomber: 'M1 3H12L20 12 15 21H10L2 13ZM8 8 11 13H15L12 8ZM20 22 24 13H31L28 21Z',
  fighterBomber: 'M1 3H13L18 9 12 16ZM13 21 18 14H28L23 22ZM23 9 27 2H32L29 9Z',
  // Fleet: a channel with cut terminals; larger hull families close the channel.
  gunboat: 'M2 18 11 3H18L11 15H20L16 21H2ZM22 15 28 7H32L29 15Z',
  transport: 'M2 3H13L9 9H7V16H15L10 22H2ZM17 21 23 12V5H30V15L24 21Z',
  freighter: 'M2 3H30L26 9H20V20L14 23V9H9V17L3 21Z',
  corvette: 'M3 20 15 2H25L21 8H18L9 21ZM18 21 22 15H29L25 21Z',
  frigate: 'M1 21 13 2H23L19 8H16L8 21ZM14 21 23 7H31L27 13H25L21 21Z',
  cruiser: 'M1 18V11L11 1H25L20 7H14L8 13V18ZM13 23 16 17H23V10L30 5V19L24 23Z',
  battlecruiser: 'M1 3H10V11L16 16 23 8V2H31V10L17 23 2 15ZM13 2H22L16 10Z',
  capital: 'M2 23V9L12 1H20V7H15L9 12V22ZM15 21V12L22 6H31V15L24 22ZM21 17H24L27 13H23Z',
  super: 'M1 10 12 1H32L26 7H16L11 11V18L4 23ZM14 22V12L20 8H30L26 14H22V22ZM26 22 29 17H32L31 22Z',
  carrier: 'M2 21V7L9 2H31L27 8H10V15H27L22 21ZM14 10H24L20 14H14Z',
  // Installation seals: interrupted orbital arcs and asymmetric inset keys.
  station: 'M15 1V7A6 6 0 1 0 22 15H29A13 12 0 1 1 15 1ZM20 0H30V8H24L20 5Z',
  structure: 'M2 21V8L10 2H28V12L21 18V8H13L9 11V21Z',
  turret: 'M2 21V8L10 2H27L23 8H13L9 11V21ZM15 21V15L23 10H31L26 16H23L20 21Z',
  defense: 'M2 2H9V12L16 17 23 11V2H30V14L16 24 2 15Z',
  production: 'M2 22V9L10 2H30L25 8H13L8 12V22ZM13 22V13H19V18ZM23 22V13H29V18Z',
  economy: 'M2 13 13 2H30L25 8H16L12 12H25L16 22H2L6 16H13L17 13Z',
  // Command marks: split kyber facets, formation nodes and incomplete contacts.
  hero: 'M16 0 16 16 9 22 4 13ZM20 2 28 12 20 22 18 16Z',
  company: 'M1 20V8L7 3V16ZM12 22V8L18 3V18ZM23 20V8L29 3V16Z',
  regiment: 'M1 9 9 2H31L26 8H10L7 11ZM3 23V14H9V18ZM13 23V12H19V18ZM23 23V12H29V18Z',
  squadron: 'M2 7 9 1 15 5 8 12ZM17 7 24 1 30 5 23 12ZM9 18 16 12 22 16 15 23Z',
  ship: 'M1 13 13 2H24L18 8H15L9 13 15 18 10 23ZM21 18 26 11H32L27 18Z',
  unit: 'M2 14V7L9 2H17L13 7H10L7 10V14ZM16 22 20 17H24L27 13V10H32V16L26 22Z'
};
const palettes = {
  // Warm personnel/ground, cool small craft, pale fleet, mint sites, violet command.
  // Optional accent only: full role identity remains in the die at every grade.
  Ground: ['#fff0be','#f4c285','#714729'], 'Aviation & small craft':['#d9fffe','#8fe1f6','#235777'],
  Fleet:['#e4f1ff','#adc6fa','#3f537e'], Installations:['#ddffdf','#a1e3c5','#31635b'],
  'Command & other':['#fee8ff','#dfb8f4','#634875']
};
const plate='M2 12 11 3H39L46 10V35L37 45H9L2 39Z';
export function databankStamp(doc,key,region) {
  const {role,grade}=symbols[key], cv=doc.createElement('canvas');cv.width=cv.height=144;
  const g=cv.getContext('2d');g.scale(3,3);
  const [shine,body,edge]=palettes[region], shape=new Path2D(dies[role]);
  const metal=g.createLinearGradient(0,3,42,45);metal.addColorStop(0,'#8b9ba1');metal.addColorStop(.32,'#324550');metal.addColorStop(.7,'#172b36');metal.addColorStop(1,'#59717e');
  g.fillStyle=metal;g.fill(new Path2D(plate));
  g.fillStyle='#08141d';g.fill(new Path2D('M4 13 12 5H38L44 11V34L36 43H10L4 38Z'));
  g.fillStyle=body;g.fill(new Path2D('M3 12 11 4H19L16 7H12L4 15Z'));
  g.save();g.translate(6.4,grade?7.5:10.2);g.scale(1.10,grade?1.00:1.15);
  g.translate(0,1.55);g.fillStyle=edge;g.fill(shape,'evenodd');g.translate(0,-1.55);
  const enamel=g.createLinearGradient(5,1,22,23);enamel.addColorStop(0,shine);enamel.addColorStop(.53,body);enamel.addColorStop(1,shine);
  g.fillStyle=enamel;g.fill(shape,'evenodd');g.restore();
  if(grade){
    // Count is the signal, not the hue. Four positions stay fixed at every tier.
    for(let i=0;i<4;i++){
      const x=7+i*8.5;g.fillStyle=i<grade?'#ffc674':'#25333c';
      g.fill(new Path2D(`M${x} 39l1-5h6l-1 5Z`));
    }
  }
  return cv;
}
