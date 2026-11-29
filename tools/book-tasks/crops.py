import json,subprocess,os,glob
from PIL import Image, ImageDraw, ImageStat
DPI=200; S=DPI/72
r=json.load(open('raw.json'))
os.makedirs('pages',exist_ok=True); os.makedirs('img',exist_ok=True)
for f in glob.glob('img/*.png'): os.remove(f)
cache={}
def page(p):
    if p not in cache:
        fn=f'pages/p-{p:03d}.png'
        if not os.path.exists(fn):
            subprocess.run(['pdftoppm','-r',str(DPI),'-png','-singlefile','-f',str(p),'-l',str(p),'/workspace/book-src/zuraev.pdf',fn[:-4]],check=True)
        cache[p]=Image.open(fn).convert('RGB')
    return cache[p]
def content(im):
    g=im.convert('L'); w,h=g.size
    # фон = медиана; доля пикселей, сильно отличающихся
    px=list(g.getdata()); med=sorted(px)[len(px)//2]
    dif=sum(1 for v in px if abs(v-med)>60)
    return dif/len(px), med
def trim(im,med):
    g=im.convert('L').point(lambda v:255 if abs(v-med)>60 else 0)
    bb=g.getbbox()
    if not bb: return im
    x0,y0,x1,y1=bb; pad=12
    return im.crop((max(0,x0-pad),max(0,y0-pad),min(im.width,x1+pad),min(im.height,y1+pad)))
report=[]
for ch,d in r.items():
    for grp,secs in (('q',d['secs']),('a',d['ans'])):
        for s,lst in secs.items():
            for it in lst:
                keep=[]
                for k,b in enumerate(it['imgs']):
                    im=page(b['page']).crop((int(b['x0']*S),int(max(30,b['y0'])*S),int(b['x1']*S),int(min(690,b['y1'])*S)))
                    frac,med=content(im)
                    if frac<0.004 or im.height<20: report.append(('drop',ch,s,it['n'],round(frac,4))); continue
                    im=trim(im,med)
                    name=f"{ch}{s}{it['n']}{'-ans' if grp=='a' else ''}-{len(keep)+1}.png"
                    im.save('img/'+name,optimize=True)
                    keep.append(dict(b,file=name,w=im.width,h=im.height))
                it['imgs']=keep
json.dump(r,open('raw2.json','w',encoding='utf-8'),ensure_ascii=False,indent=1)
print(report)
