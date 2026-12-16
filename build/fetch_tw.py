"""抓台灣案件的每一審級、每一份裁判（司法院裁判書系統公開網頁）。
用法：python3 build/fetch_tw.py <案件代號> <主裁判 jid>
做法：從主判決的「歷審清單」取得全部裁判 → 逐份下載全文存 raw/<案件>/<jid>.json（已抓過的跳過；內容變動會覆蓋）。
"""
import re, sys, os, json, html, time, urllib.request, urllib.parse
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"
B = 'https://judgment.judicial.gov.tw/FJUD/'
HTMLD = None
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def get(u, tries=4):
    for k in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=90).read().decode('utf-8', 'replace')
        except Exception as e:
            if k == tries - 1: raise
            time.sleep(5 * (k + 1))
def history(jid):
    """data.aspx 背後的 GetJudHistory.ashx：回傳每一審級、每一份裁判（含未公開者，href 為空）"""
    p = jid.split(',')   # TPDM,113,金訴,51,20260326,16
    q = '`'.join(p[:4]) + '`' + ','.join(p[1:])
    r = json.loads(get('https://judgment.judicial.gov.tw/controls/GetJudHistory.ashx?jid=' + urllib.parse.quote(q, safe='`')))
    out = []
    for c in r.get('list', []):
        m = re.search(r'id=([^&]+)', c.get('href') or '')
        out.append({'desc': c['desc'], 'jid': urllib.parse.unquote(m.group(1)) if m else None, 'red': c.get('red', 0)})
    return out
def text_of(page):
    i = page.find('<div class="htmlcontent">')
    if i < 0: i = page.find("<div class='htmlcontent'>")
    body = page[i:] if i >= 0 else ''
    for stop in ('<div id="jud_bottom"', '<script', '<div class="col-td">'):
        e = body.find(stop, 30)
        if e > 0: body = body[:e]
    t = html.unescape(re.sub(r'<br\s*/?>', '\n', body)); t = re.sub(r'<[^>]+>', '', t)
    t = re.sub(r'[ \t]+\n', '\n', t); t = re.sub(r'\n{3,}', '\n\n', t)
    return t.strip()
def fetch(jid):
    page = get(B + 'data.aspx?ty=JD&id=' + urllib.parse.quote(jid))
    HTMLD and open(os.path.join(HTMLD, jid.replace(',', '_') + '.html'), 'w').write(page)
    title = re.search(r'<title>([^<]*)</title>', page); title = html.unescape(title.group(1)).strip() if title else ''
    cause = re.search(r'裁判案由[^<]*</div>\s*<div[^>]*>([^<]+)<', page)
    att = [(html.unescape(n), B + html.unescape(u)) for u, n in re.findall(r'href="(GetFile\.ashx\?[^"]+)"[^>]*>([^<]+)</a>', page)]
    return {'jid': jid, 'title': title, 'cause': cause.group(1).strip() if cause else '', 'text': text_of(page), 'att': att,
            'url': B + 'data.aspx?ty=JD&id=' + urllib.parse.quote(jid), 'got': time.strftime('%Y-%m-%d')}
if __name__ == '__main__':
    case, main = sys.argv[1], sys.argv[2]
    d = os.path.join(ROOT, 'raw', case); os.makedirs(d, exist_ok=True)
    HTMLD = os.path.join(d, 'html'); os.makedirs(HTMLD, exist_ok=True)
    his = history(main)
    if not any(h['jid'] == main for h in his): his.append({'desc': '本案主判決', 'jid': main, 'red': 1})
    # 上級審的歷審清單有時比主判決的新（例如上訴後才出現的裁定）：再用最高審級最新一份判決查一次，合併
    lv = lambda j: 3 if j.startswith(('TPS', 'TPA')) else 2 if j[2] == 'H' else 1
    top = sorted([h['jid'] for h in his if h['jid'] and lv(h['jid']) > lv(main)], key=lambda j: (lv(j), j.split(',')[4]))
    if top:
        try:
            seen = {h['jid'] or h['desc'] for h in his}
            his += [h for h in history(top[-1]) if (h['jid'] or h['desc']) not in seen]
        except Exception as e: print('上級審歷審清單暫時讀不到', e)
    json.dump({'case': case, 'main': main, 'his': his, 'checked': time.strftime('%Y-%m-%d %H:%M')}, open(os.path.join(d, '_index.json'), 'w'), ensure_ascii=False, indent=1)
    new = 0; ids = [h['jid'] for h in his if h['jid']]
    def one(j):
        f = os.path.join(d, j.replace(',', '_') + '.json')
        if os.path.exists(f): return 0
        try: json.dump(fetch(j), open(f, 'w'), ensure_ascii=False); time.sleep(.6); return 1
        except Exception as e: print('失敗', j, e); return 0
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(3) as ex: new = sum(ex.map(one, ids))
    print(case, '歷審', len(his), '可下載', len(ids), '新抓', new)
