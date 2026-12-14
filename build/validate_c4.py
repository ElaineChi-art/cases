import json, re, sys
R='/Users/elaine/Projects/cases/raw/c4/'
docs={}
import glob
for f in glob.glob(R+'*.json'):
    if '/_' in f: continue
    x=json.load(open(f)); docs[x['jid']]=x['text']
MAIN='IPCM,114,刑國營訴,1,20260427,4'
g=json.load(open('/Users/elaine/Projects/cases/data_src/c4_main.json'))
col=lambda s: re.sub(r'\s+','',s)
bad=[]; strict_bad=[]; n=0
def chk(where,it):
    global n
    q=it.get('q',''); src=it.get('src',MAIN); t=docs[src]; n+=1
    if not q or col(q) not in col(t): bad.append((where,src,q[:50]))
    elif q not in t: strict_bad.append((where,q[:50]))
for k in ('nodes','edges','events','counts'):
    for i,it in enumerate(g[k]): chk(f'{k}[{i}]',it)
for k in ('amounts','issues'):
    for i,it in enumerate(g['brief'][k]): chk(f'brief.{k}[{i}]',it)
ids=[x['id'] for x in g['nodes']]; dup={i for i in ids if ids.count(i)>1}
ids=set(ids)
ends=[(i,e['from'],e['to']) for i,e in enumerate(g['edges']) if e['from'] not in ids or e['to'] not in ids]
orgs=[(x['id'],x['org']) for x in g['nodes'] if x.get('org') and x['org'] not in ids]
who=[(i,w) for i,e in enumerate(g['events']) for w in e['who'] if w not in ids]
cdef=[(i,w) for i,c in enumerate(g['counts']) for w in c['defendants'] if w not in ids]
kinds={'position','employ','control','command','money','leak','cooperate','family','victim','other'}
bk=[(i,e['kind']) for i,e in enumerate(g['edges']) if e['kind'] not in kinds]
iso=ids-{e['from'] for e in g['edges']}-{e['to'] for e in g['edges']}
print('checked q',n,'| q不符(空白正規化後)',len(bad),'| 只在空白正規化後才符',len(strict_bad))
for b in bad: print('  BAD',b)
for b in strict_bad: print('  STRICT',b)
print('dup ids',dup,'| edge端點缺',ends,'| org缺',orgs,'| who缺',who,'| defendants缺',cdef,'| kind錯',bk,'| 孤立節點',iso)
print('src非主判決的項目:',sum(1 for k in ('events','counts') for it in g[k] if it.get('src'))+sum(1 for it in g['brief']['issues'] if it.get('src')))
