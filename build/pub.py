"""訪客版：把公開案件（c1–c4，皆為公開裁判／起訴書／新聞稿）解開成明文放到 docs/pub/，
讓沒有鑰匙的人也能瀏覽。其他追蹤案件（使用者自行加入的 u*）一律不輸出。
每日更新在 enc.py 之後執行；python3 build/pub.py"""
import os, glob, gzip, json, base64
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
k = os.environ.get('MM_KEY') or open(os.path.expanduser('~/Library/Kaoshi/cases-key.txt')).read().strip()
A = AESGCM(base64.urlsafe_b64decode(k + '=' * (-len(k) % 4)))
PUB = {'c1', 'c2', 'c3', 'c4'}
D, OUT = os.path.join(ROOT, 'docs', 'data'), os.path.join(ROOT, 'docs', 'pub')
os.makedirs(OUT, exist_ok=True)


def dec(n):
    b = open(os.path.join(D, n + '.enc'), 'rb').read()
    return json.loads(gzip.decompress(A.decrypt(b[:12], b[12:], b'cases')))


def put(n, o):
    s = json.dumps(o, ensure_ascii=False, separators=(',', ':'))
    p = os.path.join(OUT, n + '.json')
    if not os.path.exists(p) or open(p, encoding='utf-8').read() != s:
        open(p, 'w', encoding='utf-8').write(s); print('訪客版', n, len(s) // 1024, 'KB')


put('index', [c for c in dec('index') if c['id'] in PUB])
for c in sorted(PUB):
    put(c, dec(c)); put(c + '_text', dec(c + '_text'))
for n in ('notable', 'major'):
    if os.path.exists(os.path.join(D, n + '.enc')): put(n, dec(n))
h = dec('hearings'); h['L'] = {k: v for k, v in h.get('L', {}).items() if k in PUB}; put('hearings', h)

db = dec('db'); T = db['T']
def rows(t): return T[t]['rows']
def col(t, c): return T[t]['cols'].index(c)
def keep(t, f): T[t]['rows'] = [r for r in rows(t) if f(r)]
for t in ('case', 'case_docket', 'document', 'case_party', 'case_alias', 'news', 'party_alias'):
    i = col(t, 'id' if t == 'case' else 'case_id'); keep(t, lambda r, i=i: r[i] in PUB)
dk = {r[col('case_docket', 'docket_id')] for r in rows('case_docket')} | {r[col('document', 'docket_id')] for r in rows('document')}
keep('docket', lambda r: r[0] in dk); keep('hearing', lambda r: r[col('hearing', 'docket_id')] in dk)
docs = {r[0] for r in rows('document')}
keep('doc_party', lambda r: r[0] in docs); keep('doc_statute', lambda r: r[0] in docs)
pid = {r[1] for r in rows('doc_party')} | {r[1] for r in rows('case_party')} | {r[1] for r in rows('party_alias')}
keep('party', lambda r: r[0] in pid)
mid = {r[col('case', 'matter_id')] for r in rows('case')}; keep('matter', lambda r: r[0] in mid)
s = json.dumps(db, ensure_ascii=False)
assert not any(x in s for x in ('康友', '傅崐萁')), '訪客版混入非公開案件'
put('db', db)
for f in glob.glob(os.path.join(OUT, '*.json')):
    n = os.path.basename(f)[:-5]
    if n.split('_')[0] not in PUB | {'index', 'notable', 'major', 'hearings', 'db'}: os.remove(f); print('移除', n)
