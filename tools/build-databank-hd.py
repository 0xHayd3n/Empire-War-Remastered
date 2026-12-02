"""Prepare private high-resolution Databank portraits with BiRefNet foreground/background separation.
Only metadata and target crop rectangles live in the repo. Requires Pillow,
NumPy and onnxruntime. No hand masks, generative fills or online inference.
"""
import argparse,hashlib,json,sys,tempfile,subprocess,urllib.request,urllib.parse
from pathlib import Path
import numpy as np
import onnxruntime as ort
from PIL import Image

HERE=Path(__file__).resolve().parent
MODEL_URL='https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/de15b22ba131738a16dff04aab8bdf8dc32e3ac1/onnx/model.onnx'
MODEL_SHA='5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333'
def download(url,limit):
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Local portrait preparation/1.0'}),timeout=45) as r: return r.read(limit+1)
def checked(data,sha):
    if hashlib.sha256(data).hexdigest()!=sha:raise ValueError('Source/model hash changed; review before use')
    return data
def matte(im,session):
    # Resize only the model input. Apply its probability matte to the untouched
    # native-resolution RGB, so inferred masks cannot smooth faces or costumes.
    arr=np.asarray(im.resize((1024,1024),Image.Resampling.BILINEAR),dtype=np.float32)/255
    arr=(arr-np.array([.485,.456,.406],np.float32))/np.array([.229,.224,.225],np.float32)
    logits=session.run(None,{session.get_inputs()[0].name:np.ascontiguousarray(arr.transpose(2,0,1)[None])})[0][0,0]
    alpha=1/(1+np.exp(-np.clip(logits,-60,60)))
    return Image.fromarray(np.uint8(alpha*255+.5)).resize(im.size,Image.Resampling.BILINEAR)
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out',required=True,type=Path);p.add_argument('--sources',type=Path,help='Offline folder: <slug>.image');p.add_argument('--model',type=Path,help='Offline pinned BiRefNet-lite ONNX file');p.add_argument('--only',nargs='+');a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    weights=checked(a.model.read_bytes() if a.model else download(MODEL_URL,240<<20),MODEL_SHA);opts=ort.SessionOptions();opts.intra_op_num_threads=4;opts.inter_op_num_threads=1;net=ort.InferenceSession(weights,opts,providers=['CPUExecutionProvider']);quality=[]
    for r in json.loads((HERE/'databank-portrait-recipes.json').read_text()):
        name=r['slug'];
        if a.only and name not in a.only:continue
        if set(r)&{'outline','mask','polygon'}:raise ValueError('Manual segmentation is not a supported input')
        url=r['url'];
        if not url.startswith('https://') or urllib.parse.urlparse(url).hostname not in {'lumiere-a.akamaihd.net','lumiere-a.akamaihd.com'} or not r['page'].startswith('https://www.starwars.com/databank/'):raise ValueError('Unapproved source')
        data=checked((a.sources/(name+'.image')).read_bytes() if a.sources else download(url,30<<20),r['sha256'])
        with tempfile.TemporaryDirectory() as td:
            d=Path(td);src=d/'original';src.write_bytes(data)
            with Image.open(src) as original:
                if original.width*original.height>40_000_000:raise ValueError('Oversize source')
                rw,rh=r['refSize'];x0,y0,x1,y1=r['crop'];im=original.crop((round(x0*original.width/rw),round(y0*original.height/rh),round(x1*original.width/rw),round(y1*original.height/rh))).convert('RGB')
            mask=matte(im,net);mask.save(d/'mask.png');im.save(d/'crop.png')
            subprocess.run([sys.executable,str(HERE/'prepare-surface-reference.py'),'--source',str(d/'crop.png'),'--mask',str(d/'mask.png'),'--crop','0','0',str(im.width),str(im.height),'--kind','person','--size','768','--meta',str(d/'meta.json'),'--out',str(a.out/(name+'.png'))],check=True,stdout=subprocess.DEVNULL)
            quality.append({'slug':name,'source':r['page'],'sourceCrop':im.size,'sourceHash':r['sha256'],'matte':'BiRefNet-lite','modelHash':MODEL_SHA,'output':768});print(name,im.size,'BiRefNet -> 768',flush=True)
    (a.out/'quality.json').write_text(json.dumps(quality,indent=2))
if __name__=='__main__':main()
