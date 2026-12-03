"""Material bake for bake-role-pictograms.cjs. All measurements are in the 32-unit die.
The shared backing and lens get stored once. Each role tile is a transparent relief.
No game textures or external/generated illustrations are inputs to this bake.
"""
import io
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, shift

out, tile, cols, count = sys.argv[1:]
n, cols, count = int(tile), int(cols), int(count)
s = n / 32
source = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGBA')
atlas = Image.new('RGBA', source.size)
y, x = (np.indices((n, n)) + .5) / s
rng = np.random.default_rng(1482)
clamp = lambda v: np.clip(v, 0, 1)

def layer(rgb, a):
    rgba = np.empty((n,n,4)); rgba[:,:,:3] = np.clip(rgb,0,255); rgba[:,:,3] = 255*clamp(a)
    rgba[rgba[:,:,3] < .5] = 0
    return Image.fromarray(np.rint(rgba).astype(np.uint8),'RGBA')

def put(i, im):
    atlas.paste(im, (i%cols*n, i//cols*n))

def mix(a, b, f):
    f = clamp(f)[:,:,None]; return np.asarray(a)*(1-f) + np.asarray(b)*f

def tilemask(inset):
    # Original two 45° corner clips, offset perpendicular to each edge.
    return np.minimum.reduce([x, y, 32-x, 32-y, (x+y-5)/2**.5, (59-x-y)/2**.5]) - inset

def coverage(distance):
    return clamp(.5+s*distance)

def blur(arr, sigma):
    return gaussian_filter(arr, sigma*s, mode='constant')

def displaced(arr, dx, dy):
    return shift(arr, (dy*s,dx*s), order=1, mode='constant', prefilter=False)

def normals(height):
    gy,gx=np.gradient(height,1/s); length=np.sqrt(gx*gx+gy*gy+1)
    return -gx/length,-gy/length,1/length

def light(height):
    nx,ny,nz=normals(height)
    diff=clamp(-.45*nx-.62*ny+.64*nz)
    spec=clamp(-.25*nx-.36*ny+.899*nz)**19
    return diff,spec

# Milled gunmetal bezel with anisotropic brushing and narrow machined chamfers.
d=tilemask(0); rim_h=.24*np.sin(np.pi*.5*clamp(d/.48)) - .31*clamp((d-1.03)/.42)
dif,sp=light(rim_h)
streak=gaussian_filter(rng.normal(size=(n,n)),(.55,8)); streak/=streak.std()
reflection=np.exp(-((x+.55*y-12)/4.4)**2)+.52*np.exp(-((x+.55*y-34)/3.4)**2)
rim= np.array([39,49,54])+ (dif*80+sp*102+reflection*41+streak*3.8)[:,:,None]*np.array([.95,1,1.02]);
seat=layer(rim,coverage(d));
# Satin blue-black ceramic insert: a soft key light and unobtrusive brushed grain.
d2=tilemask(1.5); fall=clamp(1-np.hypot((x-6)/30,(y-3)/34));
field=mix([12,24,32],[46,66,74],fall*.89)+streak[:,:,None]*1.65
field+=np.exp(-((x*.72+y-14)/5.1)**2)[:,:,None]*np.array([2.9,4.2,4.4]);
field-=np.exp(-np.maximum(d2,0)/.7)[:,:,None]*np.array([9,12,14]);
seat=Image.alpha_composite(seat,layer(field,coverage(d2)))
put(0,seat)

# Amber optical lens, independent of the beveled steel seat. The visible amber
# diameter is the approved 4.5 units; no ghost lenses on an unweighted role.
dx,dy=x-5.5,y-27; r=np.hypot(dx,dy)
socket=layer([7,13,16],coverage(2.65-r));
socket=Image.alpha_composite(socket,layer(mix([62,42,20],[158,112,57],clamp((dx+dy+3)/6)),coverage(2.48-r)))
rad=clamp(r/2.25); glass=mix([255,194,85],[182,93,28],rad**2)
hot=np.exp(-((dx+.7)**2+(dy+.92)**2)/.28); fire=np.exp(-((dx-.45)**2+(dy-.65)**2)/.85)
glass+=hot[:,:,None]*np.array([32,86,158])+fire[:,:,None]*np.array([10,37,28]);
put(1,Image.alpha_composite(socket,layer(glass,coverage(2.25-r))))

for i in range(2,count+2):
    tx,ty=i%cols*n,i//cols*n
    mask=np.asarray(source.crop((tx,ty,tx+n,ty+n)).getchannel('A'))/255.
    inside=mask>=.5
    if not inside.any(): raise ValueError('Empty die '+str(i))
    dist=(distance_transform_edt(inside)-distance_transform_edt(~inside))/s
    # Convex edge including the inside of every original negative-space cut.
    dist=gaussian_filter(dist,1.45); bevel=clamp(dist/.70)
    relief=.49*np.sin(bevel*np.pi/2); diff,spec=light(relief)
    sky=np.exp(-((x*.46+y-10)/4.7)**2); bounce=clamp((y-8)/17)
    ceramic=mix([214,208,192],[251,245,225],sky*.92)
    ceramic+=((diff-.64)*72+spec*20)[:,:,None]
    ceramic+=bounce[:,:,None]*np.array([-5,-3,6])
    # A fine burnished edge catches the same studio light as the surround.
    edge=clamp(1-dist/.55); metal=np.array([106,97,78])+(diff*109+spec*70)[:,:,None]
    ceramic=mix(ceramic,metal,edge*.81)
    sh=displaced(blur(mask,.45),.22,.63)*.77
    relief_tile=layer([3,8,10],sh)
    relief_tile=Image.alpha_composite(relief_tile,layer([112,95,69],displaced(mask,.12,.27)))
    relief_tile=Image.alpha_composite(relief_tile,layer(ceramic,mask))
    put(i,relief_tile)
atlas.save(out,optimize=True)
