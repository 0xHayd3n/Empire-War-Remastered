// Filled counterpart to the precision set. The default ink is always a solid
// face; openings (ports, visors, slats) are cut out, never outlined in white.
import { precisionRoles, roleMask, satinStamp, chamfer } from './precisionroles.js';
import { symbols } from './tacticalsymbols.js';
const face = (g,d) => g.fill(new Path2D(d));
const disc = (g,x,y,r) => {g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();};
const rect = (g,x,y,w,h,r=0) => {g.beginPath();g.roundRect(x,y,w,h,r);g.fill();};
function pair(g,left){left();g.save();g.translate(24,0);g.scale(-1,1);left();g.restore();}
function carve(g,fn){g.save();g.globalCompositeOperation='destination-out';fn();g.restore();}
function burst(g,x,y,n,outer,inner){const p=new Path2D();for(let i=0;i<2*n;i++){const a=Math.PI*(i/n-.5),r=i%2?inner:outer;const px=x+r*Math.cos(a),py=y+r*Math.sin(a);if(i)p.lineTo(px,py);else p.moveTo(px,py);}p.closePath();g.fill(p);}
function shield(g){face(g,'M12 1.2Q16 3.3 20.5 3.7V9.2Q20.5 14.3 12 19Q3.5 14.3 3.5 9.2V3.7Q8 3.3 12 1.2Z');}
function pennant(g){face(g,'M4 2H20V4.4H18.8V13.4L12 18.8 5.2 13.4V4.4H4Z');}
function hull(g,bars){pennant(g);carve(g,()=>{for(let i=0;i<bars;i++)rect(g,8.2,6+i*3.15,7.6,1.65,.45);});}
function crown(g){face(g,'M1.7 4.3 7 8.6 12 1.7 17 8.6 22.3 4.3 19.4 14.1H4.6Z');}
// These are the actual two slanted vanes from the preceding fighter-bomber
// (same quadrilateral, enlarged as a pair). No fuselage, sight or center tile.
function fighterWings(g){pair(g,()=>{g.save();g.translate(.75,4.8);g.scale(1.32,1.84);g.translate(-1,-3.5);face(g,'M1 3.5 7.5 6 5.8 9.3 2.7 8Z');g.restore();});}
// Identical sealed pod on all three: chamfered corners, packing strap and latch.
// Domain marks sit OUTSIDE the pod, not inside it in place of the cargo sign.
function pod(g){face(g,'M7.6 4.5H16.4L18.2 6.3V13.3L16.4 15.1H7.6L5.8 13.3V6.3Z');carve(g,()=>{rect(g,10.8,4.4,2.4,4.1);rect(g,9.9,11.7,4.2,1.4,.35);});}
function wingsHigh(g){pair(g,()=>face(g,'M1.2 3.3 10 5.4V13.8L5.6 11.8 4.3 9.1 7.4 10 3.4 7.3Z'));}
export const solidRoles = {
  infantry:precisionRoles.infantry, commando:precisionRoles.commando,
  droid(g){face(g,'M4 10A8 8 0 0 1 20 10V11.2H4Z');face(g,'M4.7 12.8H19.3V16.4L17.6 18H6.4L4.7 16.4Z');carve(g,()=>{disc(g,12,7.7,2.3);pair(g,()=>rect(g,7.2,14.3,2.5,1.7,.3));});},
  recon(g){face(g,'M.8 10Q12 -5 23.2 10Q12 25 .8 10Z');carve(g,()=>disc(g,12,10,4.2));disc(g,12,10,2.05);},engineer:precisionRoles.engineer,
  vehicle(g){face(g,'M8 2H16L19 5.5V13.7L16 17H8L5 13.7V5.5Z');pair(g,()=>{rect(g,2.5,4.6,3.7,4.2,.85);rect(g,2.5,11.8,3.7,4.2,.85);});carve(g,()=>{face(g,'M8.1 5.3H15.9L16.6 8.6H7.4Z');rect(g,9.2,13.3,5.6,1.5,.3);});},
  tracked(g){pair(g,()=>{rect(g,2.6,2,5.9,16,2);carve(g,()=>{for(const y of [5.1,9.3,13.5])rect(g,2.4,y,3.7,1.45);});});rect(g,8,7.5,8,5,1);},
  wheeled(g){disc(g,12,10,8.7);carve(g,()=>{g.save();g.translate(12,10);for(let i=0;i<3;i++){face(g,'M-3.9 -4.6Q0 -7.3 3.9 -4.6L1.5 -2.2H-1.5Z');g.rotate(2*Math.PI/3);}g.restore();});},
  hover(g){for(const [y,w] of [[2,10],[7.7,8.5],[13.4,7]])face(g,`M${12-w} ${y}Q12 ${y+4.7} ${12+w} ${y}L${12+w-1} ${y+3.2}Q12 ${y+7.6} ${12-w+1} ${y+3.2}Z`);},
  tank(g){shield(g);carve(g,()=>face(g,'M8.1 6.1 12 7.5 15.9 6.1 15.9 8.2 12 10.1 8.1 8.2Z'));},
  walker(g){rect(g,5.2,1.9,13.6,4.4,1.2);pair(g,()=>{face(g,'M5.7 5.2H9.7L7.8 10.6 9.2 13.4 7.6 16.5H2.5L5.4 12.8 3.9 10.2Z');rect(g,1.3,15.4,8.1,3,1);});},
  speeder:precisionRoles.speeder,
  skiff(g){face(g,'M1.4 5.2H22.6L17.3 12.7H6.7Z');face(g,'M4.2 15Q8.1 12.8 12 15Q15.9 12.8 19.8 15V17.7Q15.9 15.6 12 17.7Q8.1 15.6 4.2 17.7Z');},
  landTransport(g){pod(g);rect(g,3.8,16.8,16.4,2.2,.9);},
  artillery(g){disc(g,12,10,7.6);pair(g,()=>rect(g,1.2,8.9,4,2.2,.5));rect(g,10.9,1,2.2,18,.5);carve(g,()=>disc(g,12,10,4.4));disc(g,12,10,1.8);},
  airDefense(g){shield(g);carve(g,()=>face(g,'M6.9 10.2 12 5.3 17.1 10.2 15.4 12 12 8.8 8.6 12Z'));},
  aircraft(g){wingsHigh(g);face(g,'M9.6 12 12 13.7 14.4 12 12 18Z');},airspeeder:precisionRoles.airspeeder,
  gunship(g){wingsHigh(g);rect(g,10.1,7.8,3.8,9.2,.8);rect(g,10.6,2.3,2.8,3.1,.5);},
  airlift(g){pod(g);pair(g,()=>face(g,'M.5 3.2 5.2 4.7 4.5 8.4 2.1 7.2Z'));},
  fighter:fighterWings,
  interceptor(g){pair(g,()=>face(g,'M.7 1.7 9.7 7.9 7 9.1 10 16.5 4.2 12.6 5.5 10.5 2.7 9Z'));face(g,'M12 4.9 14.1 10.6 12 16.8 9.9 10.6Z');},
  bomber:precisionRoles.bomber,
  fighterBomber(g){fighterWings(g);burst(g,12,12.1,6,5.8,2.7);},
  gunboat(g){pennant(g);carve(g,()=>{rect(g,8.4,8.1,7.2,2.1);rect(g,10.95,5.5,2.1,7.3);});},
  transport(g){pod(g);pair(g,()=>{face(g,'M3.6 5.4 1.1 8V12.6L3.6 15.2V12.5L2.8 11.4V9.2L3.6 8.1Z');});},
  freighter(g){for(const [x,y] of [[8,1.2],[2.9,10.8],[13.1,10.8]]){rect(g,x,y,8,7.5,.8);carve(g,()=>rect(g,x+3,y,2,2.7));}},
  corvette(g){hull(g,1);},frigate(g){hull(g,2);},cruiser(g){hull(g,3);},
  battlecruiser(g){pennant(g);carve(g,()=>face(g,'M12 4.9 15.4 9.3 12 13.7 8.6 9.3Z'));},
  capital(g){crown(g);rect(g,4.7,16.1,14.6,2.4,.6);},
  super(g){crown(g);carve(g,()=>face(g,'M12 5.4 14.4 8.9 12 12.4 9.6 8.9Z'));rect(g,3.4,15.5,17.2,1.9,.4);rect(g,6.5,18.4,11,1.4,.35);},
  carrier(g){face(g,'M6.2 2.2H17.8L22.5 12.2H1.5Z');face(g,'M2 13.6H22L18.7 17.8H5.3Z');carve(g,()=>{pair(g,()=>face(g,'M7.2 9.8 8.7 5 10.3 9.8 8.7 9Z'));rect(g,8.2,15.1,7.6,3.2,.5);});},
  station(g){face(g,'M7.7 6.6 12 4.1 16.3 6.6V13.4L12 15.9 7.7 13.4Z');rect(g,10.7,1,2.6,18,.45);rect(g,8.8,1,6.4,2,.45);rect(g,8.8,17,6.4,2,.45);rect(g,2,8.8,20,2.4,.4);pair(g,()=>{rect(g,.7,5.9,4.7,8.2,.4);carve(g,()=>rect(g,2.45,5.8,1.2,8.5));});carve(g,()=>face(g,'M9.9 8.8 12 7.6 14.1 8.8V11.2L12 12.4 9.9 11.2Z'));},
  structure(g){face(g,'M.9 9.3 12 1 23.1 9.3H20V18.6H4V9.3Z');carve(g,()=>rect(g,9.8,12,4.4,7,.65));},
  turret(g){face(g,'M4.1 13.4V11.2A7.9 7.9 0 1 1 19.9 11.2V13.4Z');rect(g,10.9,1,2.2,4);rect(g,2.5,15.3,19,3.1,.65);carve(g,()=>rect(g,7.6,9,8.8,1.8,.5));},
  defense(g){face(g,'M3.2 2.7H7.5V6.5H9.8V2.7H14.2V6.5H16.5V2.7H20.8V17.9H3.2Z');carve(g,()=>face(g,'M9 18.5V13A3 3 0 0 1 15 13V18.5Z'));},
  production(g){face(g,'M2.4 18V8.5L8 5.2V8.3L12 6.3 16 8.3V5.2L21.6 8.5V18Z');pair(g,()=>rect(g,4.6,1.8,2.8,5.5,.4));carve(g,()=>{for(const x of [5.6,10.6,15.6])rect(g,x,11.5,2.8,2.9,.35);});},
  economy(g){g.beginPath();g.ellipse(12,4.7,8.6,3.1,0,0,Math.PI*2);g.fill();for(const y of [7.2,12.6])face(g,`M3.4 ${y}Q12 ${y+4.7} 20.6 ${y}V${y+3.2}Q12 ${y+8} 3.4 ${y+3.2}Z`);},
  hero:precisionRoles.hero,
  company(g){pair(g,()=>{disc(g,6.7,5.8,3.1);face(g,'M1.7 17.4V15.6A5 5 0 0 1 11.7 15.6V17.4Z');});},
  regiment(g){disc(g,12,4.4,2.8);pair(g,()=>disc(g,4.9,7,2.2));face(g,'M7 17.4V14A5 5 0 0 1 17 14V17.4Z');pair(g,()=>face(g,'M.8 17V15A4 4 0 0 1 6.8 11.5Q5.3 13.8 5.5 17Z'));},
  squadron:precisionRoles.squadron,
  ship(g){disc(g,12,4.4,2.9);rect(g,10.6,5,2.8,11,.5);rect(g,7.5,7.5,9,2,.5);face(g,'M2 10.4 6.8 12 5.3 13.5Q12 18.4 18.7 13.5L17.2 12 22 10.4 21.4 15.1Q12 23 2.6 15.1Z');carve(g,()=>disc(g,12,4.2,1.15));},
  unit(g){face(g,'M8.6 2H15.4L20 6.6V13.4L15.4 18H8.6L4 13.4V6.6Z');carve(g,()=>{rect(g,10.8,5.5,2.4,5.4,.6);disc(g,12,13.9,1.3);});}
};
export const solidMask=(doc,role,scale=8)=>roleMask(doc,role,scale,solidRoles);
const cache=new WeakMap();
export const solidStamp=(doc,key)=>satinStamp(doc,key,solidRoles,cache);
// Clear plate: the face is left fully transparent, so the portrait shows through
// and a crisp white ring carries the silhouette. Fit the painted glyph, not
// the authoring canvas (which includes different margins for each role).
const CLEAR_RING=1.5,CLEAR_CLIP=2.9,CLEAR_PLATE_CLIP=3.3;
const weightedRoles=new Set(Object.values(symbols).filter(s=>s.grade).map(s=>s.role));
function clearBase(doc,role,roles){
  const cv=doc.createElement('canvas');cv.width=cv.height=256;const g=cv.getContext('2d',{willReadFrequently:true});g.scale(8,8);
  g.fillStyle='#fff';chamfer(g,0,CLEAR_PLATE_CLIP);
  g.globalCompositeOperation='destination-out';chamfer(g,CLEAR_RING,CLEAR_CLIP);
  g.globalCompositeOperation='source-over';
  const ink=roleMask(doc,role,8,roles), {width:w,height:h}=ink;
  const rgba=ink.getContext('2d').getImageData(0,0,w,h).data;
  let l=w,r=-1,t=h,b=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(rgba[(y*w+x)*4+3]){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
  if(r>=l){const iw=r-l+1,ih=b-t+1,bottom=weightedRoles.has(role)?23.5:29,
    k=Math.min(26/iw,(bottom-3)/ih),dw=iw*k,dh=ih*k;
    g.drawImage(ink,l,t,iw,ih,16-dw/2,(3+bottom-dh)/2,dw,dh);}
  return cv;
}
// Same count, size and positions as the satin dots, in plain white.
function whiteDots(g,x){g.fillStyle='#fff';g.beginPath();g.arc(x,27,2.15,0,Math.PI*2);g.fill();}
const clearCache=new WeakMap();
export const solidClearStamp=(doc,key)=>satinStamp(doc,key,solidRoles,clearCache,clearBase,whiteDots);
