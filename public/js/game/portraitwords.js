// The role is information, not decoration. Use ordinary words on a short dark
// strip, with a separate initial for an authored weight. Never infer from art.
import { roles, symbols } from './tacticalsymbols.js';

const names = {
  recon: 'Recon', tracked: 'Tracked', wheeled: 'Wheeled', hover: 'Hover', landTransport: 'Ground lift',
  airlift: 'Airlift', transport: 'Space lift', fighterBomber: 'Fighter-bomber', capital: 'Capital ship',
  station: 'Station', turret: 'Emplacement', defense: 'Fort', production: 'Production', economy: 'Economy',
  carrier: 'Carrier', ship: 'Ship', unit: 'Unit'
};
// A tiny counter can show a broad role; don't invent initials for forty-six roles.
// Detailed cards, the legend and the accessible name keep the precise class.
const compact = {
  infantry: 'Troops', commando: 'Troops', engineer: 'Troops', airDefense: 'Air guard', artillery: 'Guns',
  landTransport: 'Lift', transport: 'Lift', aircraft: 'Air', airspeeder: 'Air', interceptor: 'Fighter',
  fighterBomber: 'Bomber', super: 'Capital', battlecruiser: 'Cruiser', freighter: 'Cargo',
  structure: 'Site', turret: 'Gun site', production: 'Site', economy: 'Site', regiment: 'Group',
  squadron: 'Group', company: 'Group'
};
const weights = ['', 'L', 'M', 'H', 'SH'];
export const compactWordWidth = 38;
export function portraitWords(key, narrow = false) {
  const {role,grade} = symbols[key];
  return { word: ((narrow && compact[role]) || names[role] || roles[role][0]).toUpperCase(), weight: weights[grade] };
}
export function wordStamp(doc,key,narrow) {
  const {word,weight} = portraitWords(key,narrow);
  const cv=doc.createElement('canvas'), g=cv.getContext('2d');
  // Immediate system face: game startup must not cache fallback glyph metrics
  // while a webfont is still loading. Supersample for projected/atlas portraits.
  const font='bold 12px "Arial Narrow", "Liberation Sans Narrow", Arial, sans-serif', scale=4, h=16;
  g.font=font;
  const tab=weight ? Math.ceil(g.measureText(weight).width)+5 : 0;
  const width=tab+Math.ceil(g.measureText(word).width)+8;
  cv.width=width*scale;cv.height=h*scale;g.scale(scale,scale);g.font=font;
  g.fillStyle='#101d26';g.beginPath();g.moveTo(0,4);g.lineTo(4,0);g.lineTo(width,0);g.lineTo(width,h);g.lineTo(0,h);g.fill();
  if(weight){g.fillStyle='#f5cf84';g.beginPath();g.moveTo(0,4);g.lineTo(4,0);g.lineTo(tab,0);g.lineTo(tab,h);g.lineTo(0,h);g.fill();
    g.textAlign='center';g.fillStyle='#101d26';g.fillText(weight,tab/2,12.5);}
  g.fillStyle='#fff7e5';g.textAlign='left';g.fillText(word,tab+4,12.5);return cv;
}
