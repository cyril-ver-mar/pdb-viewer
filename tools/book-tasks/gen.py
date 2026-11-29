import json, re, os, shutil
from PIL import Image
REPO='/workspace/pdb-viewer-live'; T='/workspace/book-src/tasks'
raw=json.load(open(T+'/raw2.json'))
bp=REPO+'/structures/_book/book.json'
book=json.load(open(bp))
TITLE={'t':'Задача','x':'Тестовое задание','q':'Вопрос'}
KEY={'t':'tasks','x':'tests','q':'questions'}
OPT=re.compile(r'^([а-е])\)\s*(.*)$')
report=[]
def put_img(ch,iid,srcname,dst,crop=None):
    d=f'{REPO}/structures/_book/files/ch{ch}/{iid}'; os.makedirs(d,exist_ok=True)
    im=Image.open(f'{T}/img/{srcname}')
    if crop: im=im.crop(crop(im))
    im.save(f'{d}/{dst}',optimize=True)
    return {'src':f'structures/_book/files/ch{ch}/{iid}/{dst}','w':im.width,'h':im.height}
for chs,data in raw.items():
    ch=int(chs); chap=next(c for c in book['chapters'] if c['n']==ch)
    old={t['id']:t for t in chap.get('tasks',[])}
    for s in 'txq':
        ans={a['n']:a for a in data['ans'].get(s,[])}
        out=[]
        for it in data['secs'][s]:
            iid=f'{ch}{s}{it["n"]}'
            paras=list(it['paras']); imgs=[dict(i) for i in it['imgs']]
            if iid=='1t2':
                assert paras[1].endswith('соотношения-'); paras[1]=paras[1][:-1]+'ми 1 : 1 (HG) и 1 : 2 (HG2).'
                imgs=[i for i in imgs if i['file']!='1t2-2.png']
            if iid=='1x3': paras[0]=paras[0].replace('SO42:','SO42–:')
            stem=[]; opts=[]; hint=[]; pos=[]  # pos[k]=number of stem paras before para k
            for k,p in enumerate(paras):
                pos.append(len(stem))
                if hint or p.startswith('Подсказка'): hint.append(re.sub(r'^Подсказка:\s*','',p)); continue
                m=OPT.match(p) if s=='x' else None
                if m: opts.append({'k':m[1],'t':re.sub(r'[;.?]$','',m[2].strip())}); continue
                stem.append(p)
            pos.append(len(stem))
            opts.sort(key=lambda o:'абвгде'.index(o['k']))
            slot={'id':iid,'title':f'{TITLE[s]} {ch}.{it["n"]}','caption':'','text':''}
            ims=[]; at={}
            for j,i in enumerate(imgs):
                crop=(lambda im:(520,0,im.width,im.height)) if iid=='1x2' else None
                ims.append(put_img(ch,iid,i['file'],f'fig-{j+1}.png',crop))
                at.setdefault(pos[min(i.get('after',len(paras)),len(paras))],[]).append(f'[[img{j+1}]]')
            lines=[]
            if iid=='1x2':
                slot['charts']=[{'type':'isotherm','H0':1.0,'Ks':[1e3,1e4,1e5,1e6],'xMax':4}]
            for k in range(len(stem)+1):
                if iid=='1x2' and k==1: lines.append('[[chart1]]')
                lines+=at.get(k,[])
                if k<len(stem): lines.append(stem[k])
            slot['text']='\n'.join(lines)
            if opts: slot['options']=opts
            if hint: slot['hint']='\n'.join(hint)
            if ims: slot['imgs']=ims
            a=ans.get(it['n'])
            if a:
                key={'text':'\n'.join(a['paras'])}
                kim=[put_img(ch,iid,i['file'],f'ans-{j+1}.png') for j,i in enumerate(a['imgs'])]
                if kim: key['imgs']=kim
                slot['key']=key
            else: report.append(f'нет ответа в учебнике: {iid}')
            slot['cond']={'items':[]}; slot['ans']={'items':[]}
            out.append(slot)
        if s=='t' and ch==4:
            demo=dict(old['4t1']); demo['id']='4t4'; demo['title']='Демо-задача (можно удалить)'
            out.append(demo)
        chap[KEY[s]]=out
    # порядок ключей главы
    for k in ['materials','tasks','tests','questions']: chap[k]=chap.pop(k)
open(bp,'w',encoding='utf-8').write(json.dumps(book,ensure_ascii=False,indent=1)+'\n')
for c in book['chapters']: print(c['n'],{k:len(c[k]) for k in ['materials','tasks','tests','questions']}, 'imgs',sum(len(x.get('imgs',[])) for k in KEY.values() for x in c[k]),'keys',sum(1 for k in KEY.values() for x in c[k] if x.get('key')))
print('\n'.join(report))
