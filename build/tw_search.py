"""App 裡「追蹤台灣案件」的搜尋：司法院裁判書系統擋 Google 主機，所以由 GitHub Actions 代查。
流程：App → 她的 GAS 排隊（twsearch）→ 雲端鬧鐘叫醒本工作 → 這裡讀佇列（twq）→ 查司法院 → 結果回存 GAS（twres）→ App 輪詢取回。
可輸入案號（113年度金訴字第51號）或關鍵字（當事人、案名，全文檢索）。本機測試：python3 build/tw_search.py --q 京華城"""
import re, html, sys, os, json, time, urllib.request, urllib.parse, http.cookiejar
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
FJ = 'https://judgment.judicial.gov.tw/FJUD/'
def txt(h): return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', h or ''))).strip()
def parse_no(q):
    t = re.sub(r'\s+', '', q).replace('臺', '台')
    m = re.search(r'(\d{2,3})年度?([一-鿿]{1,8}?)字第?(\d{1,6})號?', t)
    return m and {'jud_year': m.group(1), 'jud_case': m.group(2), 'jud_no': m.group(3)}
def search(q, sys_=''):
    cj = http.cookiejar.CookieJar(); op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    def get(u, data=None):
        for k in range(3):
            try: return op.open(urllib.request.Request(u, data=data, headers={'User-Agent': UA}), timeout=60).read().decode('utf-8', 'replace')
            except Exception:
                if k == 2: raise
                time.sleep(3)
    s = get(FJ + 'default_AD.aspx')
    f = dict(re.findall(r'<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"', s)); f = {k: html.unescape(v) for k, v in f.items()}
    no = parse_no(q)
    f.update(no or {'jud_kw': q[:60]})
    if sys_: f['jud_sys'] = sys_
    f['ctl00$cp_content$btnQry'] = '送出查詢'
    s = get(FJ + 'default_AD.aspx', urllib.parse.urlencode(f).encode())
    m = re.search(r'qryresultlst\.aspx\?[^"\']+', s); total = int((re.search(r'badge">(\d+)', s) or [0, 0])[1])
    if not m: return {'total': 0, 'groups': [], 'byNo': bool(no)}
    items = []
    for pg in range(1, 4 if not no else 3):
        s = get(FJ + html.unescape(m.group(0)) + (f'&page={pg}' if pg > 1 else ''))
        rows = re.findall(r'<a id="hlTitle"[^>]*href="([^"]+)"[^>]*>(.*?)</a>.*?<td[^>]*>(.*?)</td>\s*<td[^>]*>(.*?)</td>', s, re.S)
        for h, t, d, c in rows:
            jid = urllib.parse.unquote((re.search(r'id=([^&]+)', html.unescape(h)) or [0, ''])[1])
            items.append({'jid': jid, 'title': txt(t), 'date': txt(d), 'cause': txt(c)})
        if len(rows) < 20 or len(items) >= total: break
        time.sleep(1)
    by = {}
    for x in items:
        p = x['jid'].split(',')
        if len(p) < 6: continue
        k = ','.join(p[:4])
        g = by.setdefault(k, {'key': k, 'court': re.sub(r'\s*\d+\s*年度.*$', '', x['title']), 'no': f'{p[1]}年度{p[2]}字第{p[3]}號', 'sys': p[0][3:], 'cause': x['cause'], 'n': 0, 'last': '', 'main': '', 'judg': '', 'title': x['title']})
        g['n'] += 1; g['last'] = max(g['last'], x['date'])
        if '判決' in x['title'] and (not g['judg'] or p[4] > g['judg'].split(',')[4]): g['judg'] = x['jid']; g['title'] = x['title']
        if not g['main'] or p[4] > g['main'].split(',')[4]: g['main'] = x['jid']
    # 排序：有「判決」的優先（主案），同一案號出現越多次越像主案，再依最新日期
    gs = sorted(by.values(), key=lambda g: (bool(g['judg']), g['n'], g['last']), reverse=True)
    for g in gs: g['main'] = g.pop('judg') or g['main']
    gs = gs[:40]; name_all(gs[:6], '' if no else q)
    return {'total': total, 'groups': gs, 'byNo': bool(no)}
def name_all(gs, kw):
    """前幾個結果各讀一次判決開頭，抓當事人 → 自動取名（有名的案件用維基百科條目名，例如「京華城案」）"""
    import concurrent.futures as cf, casename
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import fetch_tw
    def one(g):
        try:
            t = fetch_tw.text_of(fetch_tw.get(FJ + 'data.aspx?ty=JD&id=' + urllib.parse.quote(g['main']), tries=2))
            r = casename.suggest(t, g['cause'], g['sys'], kw)
            g['sug'] = {k: r[k] for k in ('name', 'famous', 'plain')}
        except Exception as e: print('取名失敗', g['no'], e)
    with cf.ThreadPoolExecutor(6) as ex: list(ex.map(one, gs))
def gas(body):
    u, t = os.environ['GAS_URL'], os.environ['GAS_TOKEN']; body['t'] = t
    return json.loads(urllib.request.urlopen(urllib.request.Request(u, data=json.dumps(body, ensure_ascii=False).encode(), headers={'Content-Type': 'text/plain'}), timeout=60).read())
if __name__ == '__main__':
    if '--q' in sys.argv:
        r = search(sys.argv[sys.argv.index('--q') + 1], 'M'); print(r['total'], json.dumps(r['groups'][:5], ensure_ascii=False, indent=1)); sys.exit()
    done, idle, t0 = set(), 0, time.time()
    while time.time() - t0 < 300 and idle < 12:      # 做完後再等約 2 分鐘，接住剛好晚到的搜尋
        q = gas({'a': 'twq'}).get('queue', [])
        todo = [x for x in q if x['rid'] not in done]
        if not todo: idle += 1; time.sleep(10); continue
        idle = 0
        for x in todo:
            try: r = search(x['q'], x.get('sys', ''))
            except Exception as e: r = {'err': '司法院系統查詢失敗：' + str(e)[:120]}
            print(x['rid'], x['q'], r.get('total'), len(r.get('groups', [])))
            gas({'a': 'twres', 'rid': x['rid'], 'r': json.dumps(r, ensure_ascii=False)}); done.add(x['rid'])
