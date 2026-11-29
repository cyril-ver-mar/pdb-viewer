import re, json, glob, collections
from html import unescape
SRC='/workspace/book-src'
CH={1:(36,47),2:(63,76),3:(98,109),4:(152,163),5:(198,205)}
def load_pages():
    pages={}
    for f in glob.glob(SRC+'/bbox_*.html'):
        start=int(re.search(r'bbox_(\d+)',f)[1])
        s=open(f,encoding='utf-8').read()
        for i,pm in enumerate(re.finditer(r'<page width="([\d.]+)" height="([\d.]+)">(.*?)</page>',s,re.S)):
            lines=[]
            for m in re.finditer(r'<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</line>',pm[3],re.S):
                x0,y0,x1,y1=map(float,m.groups()[:4])
                ws=[(float(a),float(b),unescape(c)) for a,b,c in re.findall(r'<word xMin="([\d.]+)" yMin="[\d.]+" xMax="([\d.]+)" yMax="[\d.]+">([^<]*)</word>',m[5])]
                t=''
                for k,(a,b,c) in enumerate(ws):
                    if k and a-ws[k-1][1] > 0.9: t+=' '
                    t+=c
                t=t.strip()
                if t: lines.append(dict(x0=x0,y0=y0,x1=x1,y1=y1,t=t,ws=ws))
            # индексы/степени отдельными строками: вклеить в соседнюю строку текста
            tiny=[l for l in lines if l['y1']-l['y0']<=8.2 and len(l['t'])<=4]
            for tl in tiny:
                cy=(tl['y0']+tl['y1'])/2
                hosts=[h for h in lines if h is not tl and h['y1']-h['y0']>9 and h['x0']-1<=tl['x0']<=h['x1']+2.5 and h['y0']-5<=cy<=h['y1']+3]
                if not hosts: continue
                h=min(hosts,key=lambda h:abs((h['y0']+h['y1'])/2-cy))
                h['ws']=sorted(h['ws']+tl['ws']); h['x1']=max(h['x1'],tl['x1'])
                t=''
                for k,(a,b,c) in enumerate(h['ws']):
                    if k and a-h['ws'][k-1][1] > 0.9: t+=' '
                    t+=c
                h['t']=t.strip(); tl['dead']=True
            lines=[l for l in lines if not l.get('dead')]
            pages[start+i]=lines
    return pages
CYR=re.compile(r'[А-Яа-яЁё]{3,}')
GARB=re.compile(r'[!"#$%&]')
MARK=re.compile(r'^(\d+\.\s|[а-еa-e]\)\s|[а-е]\.\s|Подсказка|Вариант|yy)')
HEAD={'Задачи','Тест','Ответы','Контрольные вопросы и задания','Список использованной литературы'}
def classify(lines):
    longs=[l for l in lines if len(l['t'])>40]
    L=min((round(l['x0']) for l in longs),key=lambda v:v) if longs else 37
    L=collections.Counter(round(l['x0']) for l in longs).most_common(1)[0][0] if longs else 37
    L=min(L, min(round(l['x0']) for l in longs)) if longs else L
    R=max((l['x1'] for l in longs),default=L+360)
    W=R-L
    out=[]
    for l in lines:
        t=l['t']
        if re.fullmatch(r'\d{1,3}',t) and (l['y0']>600 or l['y0']<60): continue
        if t.startswith('Гл а в а'): continue
        if (l['y1']-l['y0'])>20: continue  # повернутый текст (колонтитул сбоку, подпись оси)
        w=l['x1']-l['x0']
        garb=len(GARB.findall(t))>=2 and not re.search(r'«|»',t[:3])
        if (l['y1']-l['y0'])<=9.0 and len(t)>=12 and l['y0']>480: continue  # сноска
        alone=not any(o is not l and len(o['t'])>3 and min(o['y1'],l['y1'])-max(o['y0'],l['y0'])>0.5*(l['y1']-l['y0']) for o in lines)
        prose=(w>=0.5*W) or (t in HEAD and alone) or (MARK.match(t) and l['x0']<=L+30 and alone) or (l['x0']<=L+30 and CYR.search(t) and alone)
        start=bool(re.match(r'^\d{1,2}\.\s',t)) and L+8<l['x0']<L+30
        opt=re.match(r'^[а-е]\)\s',t) and all(re.match(r'^[а-е]\)\s',o['t']) for o in lines if o is not l and len(o['t'])>3 and min(o['y1'],l['y1'])-max(o['y0'],l['y0'])>0.5*(l['y1']-l['y0']))
        if opt: prose=True
        if garb or (l['y1']-l['y0'])>20: prose=False
        l['start']=start and not prose
        if '\uf083' in t: t=t.replace('\uf083','⇄'); l['t']=t
        out.append(dict(l,prose=bool(prose)))
    return out,L,R
def build_stream(pages):
    stream=[]
    for p in sorted(pages):
        ls,L,R=classify(sorted(pages[p],key=lambda l:(round(l['y0']),l['x0'])))
        prose=[l for l in ls if l['prose']]; np_=[l for l in ls if not l['prose']]
        marks=[dict(kind='line',page=p,L=L,**dict(l,t=re.match(r'^(\d{1,2}\.)',l['t'])[1]+' ',y0=l['y0']-0.5,sk=l['y0']-0.5)) for l in np_ if l.get('start')]
        # group nonprose lines between consecutive prose lines
        bounds=[-1e9]+[l['y1'] for l in prose]
        regions=[]
        for l in np_:
            # find prev/next prose
            prev=max([q['y1'] for q in prose if q['y1']<=l['y0']+1],default=None)
            nxt=min([q['y0'] for q in prose if q['y0']>=l['y1']-1],default=None)
            key=(prev,nxt)
            for r in regions:
                if r['key']==key: r['ls'].append(l); break
            else: regions.append(dict(key=key,ls=[l]))
        items=[dict(kind='line',page=p,L=L,sk=l['y0'],**l) for l in prose]+marks
        for r in regions:
            ys0=min(l['y0'] for l in r['ls']); ys1=max(l['y1'] for l in r['ls'])
            if len(r['ls'])<2 and len(''.join(l['t'] for l in r['ls']))<4: continue
            prev,nxt=r['key']
            top=prev+1 if prev is not None else 40; bot=nxt-1 if nxt is not None else 662
            items.append(dict(kind='img',page=p,sk=ys0,y0=top,y1=bot,x0=L-6,x1=R+6,t=' '.join(l['t'] for l in r['ls'])[:200]))
        # пустые промежутки между строками текста — там рисунок без подписей
        covered=[(r['y0'],r['y1']) for r in items if r['kind']=='img']
        ps=sorted(prose,key=lambda l:l['y0'])
        for a_,b_ in zip(ps,ps[1:]):
            if b_['y0']-a_['y1']>26 and not any(c0<b_['y0'] and c1>a_['y1'] for c0,c1 in covered):
                items.append(dict(kind='img',page=p,sk=a_['y1']+0.5,y0=a_['y1']+1,y1=b_['y0']-1,x0=L-6,x1=R+6,t='(gap)'))
        if ps and ps[0]['y0']>95 and not any(c0<ps[0]['y0'] for c0,c1 in covered):
            items.append(dict(kind='img',page=p,sk=0,y0=40,y1=ps[0]['y0']-1,x0=L-6,x1=R+6,t='(gap-top)'))
        items.sort(key=lambda i:(i['sk']))
        stream+=items
    return stream
def joinlines(a,b):
    if not a: return b
    if re.search(r'[А-Яа-яЁёa-z]-$',a) and re.match(r'^[а-яёa-z]',b): return a[:-1]+b
    return a+' '+b
def parse(ch,stream):
    secs={'t':[], 'x':[], 'q':[]}; ans={'t':{}, 'x':{}}
    state=None; last=None; cur=None; expect=1; started=False
    for it in stream:
        if it['kind']=='line':
            t=it['t'].strip()
            if t=='Задачи': state='t'; last='t'; started=True; cur=None; expect=1; continue
            if t=='Тест': state='x'; last='x'; started=True; cur=None; expect=1; continue
            if t=='Контрольные вопросы и задания': state='q'; last='q'; started=True; cur=None; expect=1; continue
            if t=='Ответы' and started: state='a'+last; cur=None; expect=1; continue
            if t=='Список использованной литературы': state=None; cur=None; continue
        if not state: continue
        if it['kind']=='img':
            if cur is not None and cur['imgs'] and cur['imgs'][-1]['page']==it['page'] and it['y0']<=cur['imgs'][-1]['y1']+14:
                g=cur['imgs'][-1]; g['y0']=min(g['y0'],it['y0']); g['y1']=max(g['y1'],it['y1']); g['labels']+=' '+it['t']; continue
            if cur is not None: cur['imgs'].append(dict(page=it['page'],x0=it['x0'],y0=it['y0'],x1=it['x1'],y1=it['y1'],labels=it['t'],after=len(cur['paras'])))
            continue
        t=re.sub(r'^yy\s*','• ',it['t'].strip())
        if t=='yy': continue
        m=re.match(r'^(\d+)\.\s*(.*)$',t)
        indent=it['x0']>it['L']+8
        if m and (int(m[1])==expect or (state.startswith('a') and expect<int(m[1])<=expect+2)) and it['x0']<it['L']+30:
            expect=int(m[1])
            cur=dict(n=expect,paras=[m[2].strip()],imgs=[],pages=[it['page']])
            (secs[state] if state in secs else ans[state[1]].setdefault('_list',[])).append(cur)
            expect+=1; continue
        if cur is None: continue
        if it['page'] not in cur['pages']: cur['pages'].append(it['page'])
        prevp=cur['paras'][-1] if cur['paras'] else ''
        newp = MARK.match(t) or re.match(r'^[а-еa-e]\)',t) or (indent and (not prevp or re.search(r'[.:?!;)»]$',prevp)))
        if newp: cur['paras'].append(t)
        else: cur['paras'][-1]=joinlines(cur['paras'][-1],t)
    return secs,ans
pages=load_pages()
res={}
for ch,(a,b) in CH.items():
    st=build_stream({p:pages[p] for p in range(a,b+1)})
    secs,ans=parse(ch,st)
    res[ch]=dict(secs=secs,ans={k:v.get('_list',[]) for k,v in ans.items()})
json.dump(res,open(SRC+'/tasks/raw.json','w',encoding='utf-8'),ensure_ascii=False,indent=1)
for ch in res:
    print(ch,{k:len(v) for k,v in res[ch]['secs'].items()},{k:len(v) for k,v in res[ch]['ans'].items()}, 'imgs',sum(len(i['imgs']) for v in res[ch]['secs'].values() for i in v))
