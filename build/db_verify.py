"""新資料庫（db.json）和 App 現在顯示的內容逐項對帳：少一筆就列出來。
對的是 App 實際讀的檔（各案 docs/data/<id>.json、庭期 hearings.json），不是資料庫自己。
用法：python3 build/db_verify.py   （先跑 build/db.py）"""
import os, re, json, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); D = os.path.join(ROOT, 'docs', 'data')
t0 = time.time()
T = json.load(open(os.path.join(D, 'db.json')))['T']
rows = lambda t: [dict(zip(T[t]['cols'], r)) for r in T[t]['rows']]
doc = rows('document'); party = {p['id']: p['name'] for p in rows('party')}
dp, cp, al = rows('doc_party'), rows('case_party'), rows('party_alias')
cfg = json.load(open(os.path.join(ROOT, 'data_src', 'cases.json')))
R, bad = [], []
def chk(name, want, got):
    miss = sorted(set(want) - set(got)); R.append((name, len(set(want)), len(set(want) & set(got)), miss[:5]))
    if miss: bad.append(name)
for c in cfg:
    cid = c['id']; d = json.load(open(os.path.join(D, cid + '.json'))); us = c.get('type') == 'us'
    key = lambda j: f'{cid}/{j}' if us else j
    chk(f'{cid} 裁判／文件', [key(x['jid']) for x in d['docs']], [x['key'] for x in doc if x['case_id'] == cid])
    # 裁判抬頭的當事人
    want = []
    for x in d['docs']:
        ps = x.get('parties') or []
        if isinstance(ps, str):
            try: ps = json.loads(ps)
            except Exception: ps = []
        for p in ps:
            if isinstance(p, dict) and p.get('name'): want.append((key(x['jid']), re.sub(r'^[\ue000-\uf8ff\s⒈-⒛）)、，,]+|[\ue000-\uf8ff\s（(、，,]+$', '', p['name'])))
    got = [(r['doc'], party[r['party_id']]) for r in dp]
    chk(f'{cid} 裁判上的當事人', want, got)
    # 整理版人物（App 總覽「當事人與各審結果」列的人）
    S = d.get('story') or {}
    names = [re.sub(r'[（(].*$', '', q.get('name') or '').strip() for q in (S.get('quick') or {}).get('people') or []]
    names = [n for n in names if len(n) >= 2 and not re.search(r'未具名|至共犯', n)]
    linked = {party[r['party_id']] for r in cp if r['case_id'] == cid} | {party[r['party_id']] for r in dp if r['doc'].startswith(cid + '/') or any(x['key'] == r['doc'] and x['case_id'] == cid for x in doc)}
    linked |= {a['alias'] for a in al if a['case_id'] == cid}
    chk(f'{cid} 整理版人物', names, [n for n in names if n in linked or any(n in x for x in linked)])
    chk(f'{cid} 官方新聞稿', [n.get('url') for n in d.get('news') or []], [n['url'] for n in rows('news') if n['case_id'] == cid])
import sys; sys.path.insert(0, os.path.join(ROOT, 'build')); from db import load_hearings
H = load_hearings(D).get('L') or {}
act = {c['id'] for c in cfg}
chk('庭期（追蹤中的案件）', [(h['d8'], h.get('t'), h.get('room')) for cid, r in H.items() if cid in act for h in r.get('h') or []], [(h['d8'], h['t'], h['room']) for h in rows('hearing')])
w = max(len(r[0]) for r in R)
for name, n, ok, miss in R: print(f'{name:<{w}}  {ok}/{n}' + (f'  缺：{miss}' if miss else ''))
print(f'\n{"全部一致" if not bad else "有缺漏：" + "、".join(bad)}（對帳 {time.time() - t0:.2f} 秒）')
