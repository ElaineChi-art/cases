"""美國案件：每天掃美國司法部新聞稿 API 最新幾百則，挑出提到本案被告的；再加上起訴書全文。
用法：python3 build/fetch_us.py c2
設定在 data_src/cases.json（加密存放）：{"id":"c2","type":"us","kw":[...],"seed":[...]}
存到 raw/<id>/pr_<hash>.json；起訴書放 raw/<id>/doc_indictment.json（第一次由本機建立）。"""
import json, os, re, sys, time, hashlib, html, urllib.request
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = 'https://www.justice.gov/api/v1/press_releases.json'
def get(u):
    for k in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=90).read().decode('utf-8', 'replace')
        except Exception:
            if k == 3: raise
            time.sleep(6 * (k + 1))
def clean(h): return re.sub(r'\n{3,}', '\n\n', html.unescape(re.sub(r'<[^>]+>', '\n', re.sub(r'</p>|<br\s*/?>', '\n', h or '')))).strip()
def save(d, r):
    f = os.path.join(d, 'pr_' + hashlib.sha1(r['url'].encode()).hexdigest()[:10] + '.json')
    new = not os.path.exists(f)
    json.dump({'url': r['url'], 'title': html.unescape(r.get('title', '')), 'date': int(r.get('date') or 0), 'text': clean(r.get('body', '')),
               'component': [c.get('name') for c in (r.get('component') or []) if isinstance(c, dict)]}, open(f, 'w'), ensure_ascii=False)
    return new
if __name__ == '__main__':
    cid = sys.argv[1]; cfg = next(c for c in json.load(open(os.path.join(ROOT, 'data_src', 'cases.json'))) if c['id'] == cid)
    d = os.path.join(ROOT, 'raw', cid); os.makedirs(d, exist_ok=True)
    kw = [k.lower() for k in cfg['kw']]; new = 0; seen = 0
    for page in range(int(cfg.get('pages', 6))):
        js = json.loads(get(f'{API}?pagesize=50&page={page}&sort=date&direction=DESC'))
        for r in js.get('results', []):
            seen += 1; blob = (r.get('title', '') + ' ' + (r.get('body') or '')).lower()
            if any(k in blob for k in kw): new += save(d, r)
        time.sleep(1)
    for u in cfg.get('seed', []):   # 已知的新聞稿（第一次建檔用）：從 API 依網址比對
        if any(json.load(open(os.path.join(d, f))).get('url') == u for f in os.listdir(d) if f.startswith('pr_')): continue
        slug = u.rstrip('/').split('/')[-1]
        for page in range(40):
            js = json.loads(get(f'{API}?pagesize=50&page={page}&sort=date&direction=DESC'))
            hit = [r for r in js.get('results', []) if r.get('url', '').rstrip('/').endswith(slug)]
            if hit: new += save(d, hit[0]); break
            time.sleep(.6)
    json.dump({'checked': time.strftime('%Y-%m-%d %H:%M'), 'scanned': seen}, open(os.path.join(d, '_index.json'), 'w'))
    print(cid, '掃描新聞稿', seen, '新增', new)
