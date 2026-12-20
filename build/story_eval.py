"""整理品質評分：自動整理的案件 vs 現有完整版（c1 京華城、c4 台積電；curate.py 的規格就是「整理成和 c1／c4 一樣」）。
每件案件量：各區塊有沒有做、做了多少、引句能不能逐字對上原文、裁判有沒有被整理到、被告有沒有漏、整理後有沒有新裁判沒納入，
再從整理紀錄（~/Library/Logs/cases-curate.log）讀出花了多久、多少錢。
用法：python3 build/story_eval.py   （需要各案的明文 json）"""
import os, re, json, subprocess, glob
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CFG = json.load(open(os.path.join(ROOT, 'data_src', 'cases.json')))
LOG = os.path.expanduser('~/Library/Logs/cases-curate.log')
PY = '/opt/anaconda3/bin/python3' if os.path.exists('/opt/anaconda3/bin/python3') else 'python3'
BASE = {'c1', 'c4'}

def parties(x):
    ps = x.get('parties') or []
    if isinstance(ps, str):
        try: ps = json.loads(ps)
        except Exception: ps = []
    return [p for p in ps if isinstance(p, dict)]

# 整理紀錄：每件最後一次成功的時間與花費
T = {}
if os.path.exists(LOG):
    st = {}
    for ln in open(LOG, errors='ignore'):
        m = re.match(r'(\S+ \S+) (\w+) (cur 深度整理中|Claude 結束： success turns (\d+) cost ([\d.]+)|cdone 深度整理完成（(\d+) 分鐘）)', ln)
        if not m: continue
        i = m[2]
        if m[3].startswith('cur'): st[i] = {'start': m[1]}
        elif m[4]: st.setdefault(i, {}).update(turns=int(m[4]), cost=float(m[5]))
        elif m[6]: st.setdefault(i, {}).update(min=int(m[6]), end=m[1]); T[i] = dict(st[i])

rows = []
for c in CFG:
    cid = c['id']; d = json.load(open(os.path.join(ROOT, 'docs', 'data', cid + '.json'))); us = c.get('type') == 'us'
    S = json.load(open(os.path.join(ROOT, 'data_src', cid + '_story.json'))) if os.path.exists(os.path.join(ROOT, 'data_src', cid + '_story.json')) else {}
    Q = S.get('quick') or {}; inst = S.get('instances') or []
    irac = [z for i in inst for z in (i.get('irac') or [])]
    full = [z for z in irac if all(str(z.get(k) or '').strip() for k in ('i', 'r', 'a', 'c'))]
    docs = [x['jid'] for x in d['docs']]
    cited = {j for i in inst for j in (i.get('jids') or [])}
    judg = [x['jid'] for x in d['docs'] if re.search(r'判決', x.get('kind') or '')]
    cur_j = set((S.get('curated') or {}).get('jids') or []) if cid not in BASE else set(docs)
    new_after = [j for j in docs if cur_j and j not in cur_j]
    names = ' '.join(p.get('name', '') for p in Q.get('people') or [])
    defs = sorted({re.sub(r'^[\ue000-\uf8ff\s⒈-⒛）)、，,]+', '', p['name']) for x in d['docs'] if re.search(r'判決', x.get('kind') or '') for p in parties(x) if re.search(r'被告', p.get('role') or '') and not re.search(r'律師|檢察', p.get('name') or '') and not re.fullmatch(r'上[一二三四五六七八九十\d]+|義務', re.sub(r'^[\ue000-\uf8ff\s⒈-⒛）)、，,]+', '', p['name']))})
    names += ' ' + ' '.join(S.get('title', '') for _ in [0]) + ' ' + json.dumps(Q, ensure_ascii=False)   # 簡稱（康友公司）也算有列
    miss_def = [n for n in defs if n not in names and re.sub(r'^英屬開曼群島商|股份有限公司$|有限公司$', '', n)[:4] not in names and not any(n.startswith(k) for k in re.findall(r'[一-鿿]{2,}', names) if len(k) >= 3)]
    chk = subprocess.run([PY, 'build/curate.py', 'check', cid], cwd=ROOT, capture_output=True, text=True, timeout=300)
    ok = chk.returncode == 0
    rows.append(dict(id=cid, t=c.get('t') or cid, base=cid in BASE, us=us,
        one=bool(Q.get('one')), now=bool(Q.get('now')), keys=len(Q.get('keys') or []), people=len(Q.get('people') or []), people_res=sum(1 for p in Q.get('people') or [] if p.get('result')),
        facts=len(S.get('facts') or []), inst=len(inst), irac=len(irac), irac_full=len(full), sections=len(S.get('sections') or []),
        boxes=len((S.get('chart') or {}).get('boxes') or []), links=len((S.get('chart') or {}).get('links') or []),
        tl=sum(len(g.get('items') or []) for g in S.get('timeline') or []), photos=len(S.get('photos') or {}),
        docs=len(docs), judg=len(judg), judg_cited=sum(1 for j in judg if j in cited), new_after=len(new_after),
        defs=len(defs), miss_def=miss_def, check=ok, check_msg=(chk.stdout + chk.stderr).strip().splitlines()[-1:] if not ok else [],
        time=T.get(cid)))
json.dump(rows, open(os.path.join(ROOT, '_private', 'story_eval.json'), 'w'), ensure_ascii=False, indent=1)
H = ['案件', '速覽', '人物(有結果)', '基本事實', '審級', 'IRAC(四段齊)', '關係板 人/線', '時間軸', '判決被整理', '整理後新裁判', '漏列被告', '引句驗證', '整理時間']
print(' | '.join(H))
for r in rows:
    tm = r['time']; print(' | '.join(str(x) for x in [
        ('★' if r['base'] else '') + r['t'][:14], '✓' if r['one'] and r['now'] else '✗', f"{r['people']}({r['people_res']})", r['facts'], r['inst'], f"{r['irac']}({r['irac_full']})",
        f"{r['boxes']}/{r['links']}", r['tl'], f"{r['judg_cited']}/{r['judg']}", r['new_after'], (','.join(r['miss_def'][:4]) or '無') if not r['us'] else '—', '通過' if r['check'] else '未過 ' + ' '.join(r['check_msg']),
        f"{tm['min']} 分・{tm['turns']} 輪・US${tm['cost']:.1f}" if tm and 'min' in tm else ('人工完整版' if r['base'] else '無紀錄')]))
