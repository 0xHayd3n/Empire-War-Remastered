// Open river steppe. Retain the authored props and use low groundcover to frame
// compacted crossings, rock shelves and strips of sediment at the real waterline.
import { depositField } from './ground-deposition.js';
import { TERRAIN } from './landtables.js';

const closed = TERRAIN.IMPASSABLE | TERRAIN.OBSTACLE | TERRAIN.WATER;

function distanceToLine(x, y, line) {
  let distance = Infinity;
  for (let j = 1; j < line.length; j++) {
    const [ax, ay] = line[j - 1], [bx, by] = line[j], dx = bx - ax, dy = by - ay;
    const u = Math.max(0, Math.min(1, ((x - ax)*dx + (y - ay)*dy) / (dx*dx + dy*dy || 1)));
    distance = Math.min(distance, Math.hypot(x - ax - u*dx, y - ay - u*dy));
  }
  return distance;
}

// One renderer-only composition. The route and ledge fade to the surrounding map
// before the edge of their scoped window; steep or blocked cells never sell a route.
function approachField(a, x, y, grade, passability, grain, ramp) {
  if (!a) return null;
  const [x0,y0,x1,y1] = a.rect;
  const edge = Math.min(x-x0, y-y0, x1-x, y1-y);
  if (edge <= 0) return null;
  const fade = ramp(0, 90, edge), d = distanceToLine(x,y,a.trail), width = a.halfWidth + (grain-.5)*18;
  const wear = (passability & closed) ? 0 : fade * (1-ramp(width*.65,width+30,d)) * (1-ramp(.36,.84,grade));
  const bank = fade * ramp(width*.75,width+21,d) * (1-ramp(width+135,width+235,d)) * (1-ramp(.68,1.10,grade));
  const ledge = fade * (1-ramp(32,105,distanceToLine(x,y,a.ledge))) * ramp(.22,.72,grade) * (1-.85*wear);
  return {wear,bank,ledge};
}

export function steppeCover(t, c, slots, blur, ramp) {
  const { width:w, height:h, size:n, heights:H, water } = t;
  const hints = list => {
    const ids = new Set(list), out = new Float32Array(w*h);
    for (let y=0; y<h; y++) for (let x=0; x<w; x++) out[y*w+x] = +ids.has(t.layerIndex[y*n+x]);
    return out;
  };
  const worn = blur(hints(c.pathHints), w, h, 3), banks = blur(hints(c.bedHints), w, h, 2),
    stone = blur(hints(c.rockHints), w, h, 3), cover = blur(hints(c.grassHints), w, h, 5);
  const grain = depositField(c.deposition), bytes = new Uint8Array(8*w*h), dominant = new Uint8Array(w*h);
  for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
    const k=y*w+x, i=y*n+x, left=Math.max(0,x-1), right=Math.min(w-1,x+1), down=Math.max(0,y-1), up=Math.min(h-1,y+1);
    const dx=(H[y*n+right]-H[y*n+left])/((right-left)*20), dy=(H[up*n+x]-H[down*n+x])/((up-down)*20), grade=Math.hypot(dx,dy);
    const exposure=grain(20*x,20*y), a=approachField(c.approach,20*x,20*y,grade,t.passability?.[i] || 0,exposure,ramp);
    const shelf=ramp(.19,.78,grade) * (.65+.35*stone[k]);
    const depth=water.level-H[i], shore=1-ramp(0,34,-depth);
    const face=Math.max(shelf*(1-.7*(a?.wear || 0)),.93*(a?.ledge || 0))*(1-.36*shore),
      shoreMix=(1-face)*Math.max(shore*.97, .54*ramp(.18,.85,banks[k]));
    // Expose continuous grit where travel is established; nearby sheltered
    // shoulders keep the darker, blade-rich sward instead of sharing its color.
    const wear=ramp(.25,.81,worn[k]), shelter=ramp(.16,.64,cover[k])*(1-.44*wear),
      baseTread=(.018+.79*wear)*(.81+.17*exposure)*(1-.77*shelter)*(1-.82*(a?.bank || 0)),
      tread=(1-face-shoreMix)*Math.max(baseTread,.96*(a?.wear || 0));
    const sward=1-face-shoreMix-tread;
    const open=ramp(.035,.96, .22+.63*exposure+.19*wear+.12*ramp(.04,.25,grade)-.49*shelter-.66*(a?.bank || 0));
    // Slot 16 is flat. Slot 15 projects along X/Z (good for a Y-facing wall),
    // slot 17 along Y/Z. Do not feed a vertical chart on a near-horizontal shelf.
    const ax=Math.abs(dx)**3, ay=Math.abs(dy)**3, inv=face/(1+ax+ay);
    const weights=[sward*(1-open), sward*open, tread, shoreMix, inv, inv*ay, inv*ax];
    const offset=8*y*w+4*x, at=j=>offset+(j<4?j:4*w+j-4);
    let sum=0, max=0;
    for (let j=0;j<7;j++) { sum+=bytes[at(j)]=Math.round(weights[j]*255); if (weights[j]>weights[max]) max=j; }
    bytes[at(max)]+=255-sum;
    max=0;
    for (let j=1;j<7;j++) if (bytes[at(j)]>bytes[at(max)]) max=j;
    dominant[k]=slots[max];
  }
  return [bytes, dominant];
}

// Second pass over the same drawn weight field. A green surface may only
// survive where the deterministic blade stream actually grew. Ledges, wet
// sediment and worn routes keep their weights; unsupported sward becomes loam.
export function rootSteppeGround(floor, planting, cells) {
  const {width:w,height:h,bytes,dominant,slots}=floor,
    [cx,cy,r,fade]=planting.dirtControl, coverage=new Uint16Array(w*h);
  for(const p of cells){
    const x=Math.round(p.x/20),y=Math.round(p.y/20);
    coverage[y*w+x]++;
  }
  let rooted=0, unrooted=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const k=y*w+x, o=8*y*w+4*x, at=q=>o+(q<4?q:4*w+q-4), d=Math.hypot(x*20-cx,y*20-cy);
    if(d<=r)continue;
    const f=Math.min(1,(d-r)/fade), cover=Math.min(1,coverage[k]/42),
      // A minority of the original substrate adds muted thatch under the
      // stems. The neutral loam reads through sparse or abruptly ended growth.
      u=f*f*(3-2*f)*(1-.33*cover*cover), a=Math.round(bytes[at(0)]*u), b=Math.round(bytes[at(1)]*u);
    bytes[at(0)]-=a; bytes[at(1)]-=b; bytes[at(7)]=a+b;
    let peak=0;
    for(let q=1;q<8;q++)if(bytes[at(q)]>bytes[at(peak)])peak=q;
    dominant[k]=slots[peak];
    if(coverage[k])rooted++;else if(d>=r+fade&&(bytes[at(0)]||bytes[at(1)]))unrooted++;
  }
  return {rooted,unrooted};
}
