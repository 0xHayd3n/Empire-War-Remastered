// Technical icon masters. The live painter and sheet use this same geometry.
// 24 × 20 optical field; x=12 is the centerline. One stroke, shared radii,
// mechanical repetition for spokes, teeth, points and bilateral components.
import { symbols } from './tacticalsymbols.js';
const W = 1.9, C = 12, TAU = Math.PI * 2;
const path = (g,d,fill=false) => g[fill ? 'fill' : 'stroke'](new Path2D(d));
const solid = (g,d) => path(g,d,true);
const circle=(g,x,y,r,fill=false)=>{g.beginPath();g.arc(x,y,r,0,TAU);g[fill?'fill':'stroke']();};
const round=(g,x,y,w,h,r,fill=false)=>{g.beginPath();g.roundRect(x,y,w,h,r);g[fill?'fill':'stroke']();};
const pair=(g,fn)=>{fn(g);g.save();g.translate(24,0);g.scale(-1,1);fn(g);g.restore();};
const cut=(g,fn)=>{g.save();g.globalCompositeOperation='destination-out';fn(g);g.restore();};
const radial=(g,n,fn)=>{g.save();g.translate(C,10);for(let i=0;i<n;i++){fn(g);g.rotate(TAU/n);}g.restore();};
function rosette(g,tips,inner,outer){const p=new Path2D();for(let i=0;i<tips*2;i++){const a=i*Math.PI/tips-Math.PI/2,r=i%2?inner:outer;const x=C+r*Math.cos(a),y=10+r*Math.sin(a);if(i)p.lineTo(x,y);else p.moveTo(x,y);}p.closePath();g.fill(p);}
function shield(g){path(g,'M12 1.5Q16.5 4 20 4V9Q20 14 12 18.5Q4 14 4 9V4Q7.5 4 12 1.5Z');}
function crate(g){path(g,'M3 5.5 12 1.5 21 5.5V14.5L12 18.5 3 14.5ZM3 5.5 12 9.5 21 5.5M12 9.5V18.5');}
function wing(g){solid(g,'M1.3 3.6 10.6 6.7V14.2L6.5 12.5 4.8 9.5 7.4 10.1 4 7.5Z');}
function banner(g,tiers){path(g,'M4 2H20M5.5 2V13.5L12 18.5 18.5 13.5V2');for(let i=0;i<tiers;i++){const y=6.4+i*3.2;path(g,`M9 ${y}H15`);}}
function crown(g){path(g,'M2 5 7.5 9 12 2.5 16.5 9 22 5 19 14H5ZM5.5 17.5H18.5');}
function gear(g){const p=new Path2D();for(let i=0;i<8;i++)for(const [j,[a,r]] of [[-.5,6.7],[-.28,6.7],[-.22,9],[.22,9],[.28,6.7]].entries()){const angle=(i+a)*TAU/8, x=C+Math.sin(angle)*r, y=10-Math.cos(angle)*r;i===0&&j===0?p.moveTo(x,y):p.lineTo(x,y);}p.closePath();g.fill(p);cut(g,()=>circle(g,12,10,3.5,true));}
export const precisionRoles={
  infantry(g){pair(g,()=>{g.save();g.translate(7.3,10);g.rotate(-.18);solid(g,'M-3 -4.5Q-3.4 -8.4 -.4 -8.4Q2.7 -8.4 3 -5L2.5 -1.7Q1.2 .3 2.1 2.2H-2.3L-2.9 -.8Z');round(g,-2.3,4.1,4.6,3.5,1.2,true);g.restore();});},
  commando(g){solid(g,'M2 4Q12 .5 22 4L20 13 15.5 16.5 12 13.5 8.5 16.5 4 13Z');cut(g,()=>pair(g,()=>solid(g,'M5 6.5 10.5 8V11L5.8 9.6Z')));},
  droid(g){round(g,3,5.5,18,12,3);path(g,'M12 5V1.8');pair(g,()=>circle(g,8,11.5,1.7,true));},
  recon(g){path(g,'M1.8 10Q12 -3.4 22.2 10Q12 23.4 1.8 10Z');circle(g,12,10,3.1,true);},
  engineer:gear,
  vehicle(g){round(g,2,4.5,20,11,5.5);},
  tracked(g){round(g,2,3.8,20,12.4,5.4);for(const x of [7,12,17])circle(g,x,10,1.7,true);},
  wheeled(g){circle(g,12,10,8.3);radial(g,3,()=>path(g,'M0 0V-7.6'));circle(g,12,10,2,true);},
  hover(g){for(const [y,w] of [[3.6,9.5],[9.1,8],[14.6,6.5]])path(g,`M${12-w} ${y}Q12 ${y+5} ${12+w} ${y}`);},
  tank(g){shield(g);solid(g,'M12 5.5 16.5 7V9Q16.5 12.2 12 14.7Q7.5 12.2 7.5 9V7Z');},
  walker(g){pair(g,()=>{path(g,'M7 1.7V8.5L4.5 12.5V15');circle(g,7,5.3,2.4,true);round(g,1.7,14.5,8,3,1,true);});},
  speeder(g){solid(g,'M12 1 21 11.5 16.5 11.5 16.5 16 12 11 7.5 16 7.5 11.5 3 11.5Z');},
  skiff(g){path(g,'M2 6H22L17.5 12H6.5ZM5.5 16Q8.8 14 12 16Q15.2 14 18.5 16');},
  landTransport:crate,
  artillery(g){circle(g,12,10,6.8);circle(g,12,10,1.7,true);radial(g,4,()=>path(g,'M0 -5V-8.8'));},
  airDefense(g){shield(g);path(g,'M8.5 11 12 7.5 15.5 11');},
  aircraft(g){pair(g,()=>wing(g));solid(g,'M9.5 11 12 13 14.5 11 12 17Z');},
  airspeeder(g){pair(g,()=>solid(g,'M1.5 5 10.3 2 7.5 8.5H10.5L4.7 17.8 5.7 11H2.8L5.8 6.8Z'));},
  gunship(g){pair(g,()=>wing(g));round(g,10,8,4,9,1,true);path(g,'M12 3V5');},
  airlift(g){pair(g,()=>solid(g,'M1 3 9 5V8.5L4 7Z'));round(g,6,10,12,8,1);path(g,'M12 10V13');},
  fighter(g){circle(g,12,10,4.5);path(g,'M12 3.5V6M12 14V16.5');pair(g,()=>path(g,'M1.8 5.5 5 10H7'));},
  interceptor(g){for(const y of [2.8,9.2])path(g,`M3 ${y+6.9} 12 ${y} 21 ${y+6.9}`);},
  bomber(g){rosette(g,8,4.1,9);},
  fighterBomber(g){rosette(g,6,3.4,6.8);pair(g,()=>solid(g,'M1 3.5 7.5 6 5.8 9.3 2.7 8Z'));},
  gunboat(g){path(g,'M4.5 3H19.5V12.5L12 18 4.5 12.5ZM8.7 9.5H15.3M12 6.2V12.8');},
  transport(g){round(g,4.5,7,15,11,1);path(g,'M12 12.5V1.5M8.7 4.8 12 1.5 15.3 4.8');},
  freighter(g){for(const [x,y] of [[8.25,1.5],[3.5,11],[13,11]])round(g,x,y,7.5,6.5,.6);},
  corvette(g){banner(g,1);},frigate(g){banner(g,2);},cruiser(g){banner(g,3);},
  battlecruiser(g){path(g,'M4 2H20M5.5 2V13.5L12 18.5 18.5 13.5V2');solid(g,'M12 5 15.3 9.2 12 13.4 8.7 9.2Z');},
  capital:crown,
  super(g){solid(g,'M2 4.5 7.4 8 12 1.5 16.6 8 22 4.5 19.5 13.8H4.5Z');cut(g,()=>solid(g,'M12 6.3 14.3 9.4 12 12.5 9.7 9.4Z'));path(g,'M5 17.5H19');},
  carrier(g){round(g,8,2,8,7.5,.7);path(g,'M2.8 8.5V17.5H21.2V8.5M12 10V13');},
  station(g){circle(g,12,10,6.8);g.beginPath();g.ellipse(12,10,10.2,3.1,0,0,TAU);g.stroke();},
  structure(g){path(g,'M2 9.2 12 1.7 22 9.2M4.8 8V17.8H19.2V8M9.6 17.5V12H14.4V17.5');},
  turret(g){path(g,'M3 17.5H21M5 13.8V11C5 3 19 3 19 11V13.8ZM12 1.8V5');},
  defense(g){path(g,'M3.5 3H7.6V6.8H10V3H14V6.8H16.4V3H20.5V17.5H3.5ZM9.5 17V13A2.5 2.5 0 0 1 14.5 13V17');},
  production(g){path(g,'M2.5 17.5V8.5L8 5.4V8.5L12 6.4 16 8.5V5.4L21.5 8.5V17.5Z');pair(g,()=>round(g,4.5,1.7,3,5.8,.4,true));for(const x of [6,10.8,15.6])round(g,x,11.3,2.4,3,.3,true);},
  economy(g){g.beginPath();g.ellipse(12,4.8,8.7,3,0,0,TAU);g.stroke();for(const y of [5.1,10.1])path(g,`M3.3 ${y}V${y+3.8}C3.3 ${y+8} 20.7 ${y+8} 20.7 ${y+3.8}V${y}`);},
  hero(g){rosette(g,5,4.25,9.7);},
  company(g){pair(g,()=>{circle(g,7,5.7,3,true);path(g,'M2.1 16Q2.1 11 7 11Q11.9 11 11.9 16');});},
  regiment(g){circle(g,12,4.4,2.7,true);pair(g,()=>circle(g,4.8,7.4,2.2,true));path(g,'M6.7 16Q6.7 9.5 12 9.5Q17.3 9.5 17.3 16');pair(g,()=>path(g,'M1.8 16Q1.8 11.5 4.8 11.5'));},
  squadron(g){for(const [x,y] of [[12,.5],[5.5,9],[18.5,9]])solid(g,`M${x} ${y}l4.7 7.2h-9.4Z`);},
  ship(g){circle(g,12,4,2.2);path(g,'M12 6V17.8M8.8 8.5H15.2M3.4 12.2Q5.5 17.4 12 17.8Q18.5 17.4 20.6 12.2');},
  unit(g){pair(g,()=>path(g,'M9 3H4V7M4 13V17H9'));circle(g,12,10,2.2,true);}
};
export const precisionMask=(doc,role,scale=8)=>roleMask(doc,role,scale,precisionRoles);
export function roleMask(doc,role,scale,roles){
  const cv=doc.createElement('canvas');cv.width=32*scale;cv.height=24*scale;
  const g=cv.getContext('2d',{willReadFrequently:true});g.scale(scale,scale);g.translate(4,3);g.fillStyle=g.strokeStyle='#fff';g.lineWidth=W;g.lineCap=g.lineJoin='round';roles[role](g);return cv;
}
const cache=new WeakMap();
function colors(g,y1,y2,stops){const v=g.createLinearGradient(0,y1,0,y2);for(const [at,c] of stops)v.addColorStop(at,c);return v;}
export function chamfer(g,inset,clip){const a=inset,b=32-a,k=clip;g.beginPath();g.moveTo(a+k,a);g.lineTo(b-k,a);g.lineTo(b,a+k);g.lineTo(b,b-k);g.lineTo(b-k,b);g.lineTo(a+k,b);g.lineTo(a,b-k);g.lineTo(a,a+k);g.closePath();g.fill();}
function base(doc,role,roles){
  const cv=doc.createElement('canvas');cv.width=cv.height=256;const g=cv.getContext('2d',{willReadFrequently:true});g.scale(8,8);
  g.fillStyle=colors(g,0,32,[[0,'#a1b0b4'],[.14,'#5a6b74'],[.6,'#364851'],[1,'#7a8a91']]);chamfer(g,0,3.3);
  g.fillStyle=colors(g,0,32,[[0,'#263a45'],[.62,'#142731'],[1,'#0f1e28']]);chamfer(g,1,2.7);
  // Satin inlay: a tight lower edge and one tonal sweep, not a plastic extrusion.
  const face=roleMask(doc,role,8,roles),i=face.getContext('2d');i.globalCompositeOperation='source-in';i.fillStyle='#0b1419';i.fillRect(0,0,256,192);g.drawImage(face,0,.30,32,24);
  i.fillStyle=colors(i,0,184,[[0,'#fff7dd'],[.4,'#f3eee0'],[.64,'#e4e6e1'],[1,'#c5d2d4']]);i.fillRect(0,0,256,192);g.drawImage(face,0,0,32,24);return cv;
}
export const precisionStamp=(doc,key)=>satinStamp(doc,key,precisionRoles,cache);
// Weight dots are drawn on the shared stamp so every set keeps their positions.
function goldDots(g,x){g.fillStyle='#091319';circle(g,x,27,2.5,true);g.fillStyle=colors(g,24.7,29.3,[[0,'#ffe3a0'],[.55,'#f9c773'],[1,'#d69545']]);circle(g,x,27,2.15,true);}
export function satinStamp(doc,key,roles,bases,plate=base,dot=goldDots){const {role,grade}=symbols[key];let byRole=bases.get(doc);if(!byRole)bases.set(doc,byRole=new Map());if(!byRole.has(role))byRole.set(role,plate(doc,role,roles));
  const cv=doc.createElement('canvas');cv.width=cv.height=256;const g=cv.getContext('2d',{willReadFrequently:true});g.drawImage(byRole.get(role),0,0);g.scale(8,8);
  for(let i=0;i<grade;i++)dot(g,16+7*(i-(grade-1)/2));return cv;
}
