import json,re
p='/workspace/pdb-viewer-live/structures/_book/book.json'
b=json.load(open(p))
# главы 1–3: буква из пояснения автора (вручную по тексту ответа); главы 4–5: «а, г.»
MAN={'1x1':'в','1x2':'г','1x3':'а','1x4':'а','1x5':'а','1x6':'в','1x7':'г','1x8':'г','1x9':'б','1x10':'а',
 '2x1':'б','2x2':'в','2x3':'а','2x4':'б','2x5':'г','2x6':'а','2x7':'а','2x8':'б','2x9':'г','2x10':'в',
 '3x1':'б','3x2':'а','3x3':'в','3x4':'а','3x5':'г','3x6':'в','3x7':'г','3x8':'г','3x9':'в','3x10':'б'}
n=0
for c in b['chapters']:
  for s in c['tests']:
    letters=[o['k'] for o in s.get('options',[])]
    if not letters: s['choices']=['а','б','в','г']; letters=s['choices']
    k=(s.get('key') or {}).get('text','').strip()
    m=re.fullmatch(r'([а-д](?:\s*,\s*[а-д])*)\.?',k)
    cor=[x.strip() for x in m[1].split(',')] if m else ([MAN[s['id']]] if s['id'] in MAN else None)
    if cor:
      assert all(x in letters for x in cor),(s['id'],cor,letters)
      s['correct']=cor; n+=1
    # порядок ключей: correct/choices после options
open(p,'w',encoding='utf-8').write(json.dumps(b,ensure_ascii=False,indent=1)+'\n')
print('correct',n,'of',sum(len(c['tests']) for c in b['chapters']))
