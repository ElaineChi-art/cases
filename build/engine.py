"""案件搜尋引擎（台灣）：把「隨便打的一句話」變成「哪一個案件」。Mac 常駐程式、GitHub Actions 備援、每日案件索引共用。
原則：① 依「誰是當事人」找，不依「全文有提到」；② 一個案件＝一個結果（用司法院歷審清單把各審級、更審、相關裁定併成一組）；
      ③ 排序看：抬頭當事人是否就是查的人 ＞ 裁判篇幅與審級（大案判決書長、裁判多）＞ 日期；④ 查不到就說查不到。
單獨測試：python3 build/engine.py 高虹安助理費"""
import re, html, json, sys, os, time, math, threading, urllib.request, urllib.parse, http.cookiejar, concurrent.futures as cf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import parse, fuzzy, unicodedata
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
BOT = {'User-Agent': 'case-tracker/1.0 (personal legal research)'}
FJ = 'https://judgment.judicial.gov.tw/FJUD/'
txt = lambda h: re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', h or ''))).strip()
sq = lambda s: re.sub(r'[\s　\xa0]+', '', s or '')
norm = lambda s: sq(s).replace('臺', '台').lower()
key = lambda jid: ','.join(jid.split(',')[:4])
d8 = lambda jid: (jid.split(',') + [''] * 6)[4]
COURTS = dict(parse.COURT)

# ── 司法院裁判書系統（對法院伺服器有禮貌：同時最多 5 個連線，查詢結果快取 15 分鐘） ──
_gate = threading.BoundedSemaphore(6)
TR = []   # 計時（除錯用）
import http.client, socket, ssl, gzip
_ga = socket.getaddrinfo; _dns = {}
def _gai(h, *a, **k):      # 網域查詢結果記 10 分鐘（家用網路偶爾一次查詢要 5 秒）
    c = _dns.get((h, a)); now = time.time()
    if c and now - c[0] < 600: return c[1]
    try: r = _ga(h, *a, **k)
    except OSError:
        if c: return c[1]
        raise
    _dns[(h, a)] = (now, r); return r
socket.getaddrinfo = _gai
class Conn:
    """保持連線的小型連線池：同一台法院主機重複使用連線，省掉每次握手；不帶 cookie（伺服器對同一個 session 會排隊處理）"""
    H = 'judgment.judicial.gov.tw'
    def __init__(s): s.q = []; s.l = threading.Lock(); s.ctx = ssl.create_default_context()
    def req(s, u, data=None, stop=None, timeout=12):
        path = u[len('https://' + s.H):] if u.startswith('https://') else u
        with s.l: c = s.q.pop() if s.q else None
        old = c is not None; c = c or http.client.HTTPSConnection(s.H, timeout=timeout, context=s.ctx)
        hd = {'User-Agent': UA, 'Accept-Encoding': 'gzip' if not stop else 'identity'}
        if data is not None: hd['Content-Type'] = 'application/x-www-form-urlencoded'
        try: c.request('POST' if data is not None else 'GET', path, body=data, headers=hd); r = c.getresponse()
        except Exception:
            c.close()
            if old: return s.req(u, data, stop, timeout)
            raise
        if r.status in (301, 302) and r.getheader('Location'):
            r.read(); loc = urllib.parse.urljoin('https://' + s.H + path, r.getheader('Location'))
            with s.l: s.q.append(c)
            return s.req(loc, None, stop, timeout)
        if stop:
            buf = b''
            while True:
                b = r.read(65536); buf += b
                if not b or stop(buf): break
            c.close(); return buf
        b = r.read()
        if r.getheader('Content-Encoding') == 'gzip': b = gzip.decompress(b)
        with s.l: s.q.append(c) if len(s.q) < 8 else c.close()
        if r.status >= 500: raise OSError('HTTP %d' % r.status)
        return b
NET = Conn()
class Jud:
    def __init__(s): s.form = None; s.at = 0; s.lock = threading.Lock(); s.cache = {}
    def get(s, u, data=None, tries=3, timeout=8):
        for k in range(tries):
            try:
                with _gate: return NET.req(u, data, timeout=timeout if k < tries - 1 else 25).decode('utf-8', 'replace')
            except Exception:
                if k == tries - 1: raise
    def ready(s):
        with s.lock:
            if s.form and time.time() - s.at < 600: return
            p = s.get(FJ + 'default_AD.aspx')
            s.form = {k: html.unescape(v) for k, v in re.findall(r'<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"', p)}; s.at = time.time()
    def search(s, kw='', no=None, sys_='', pages=3):
        """回傳 {total, items:[{jid,title,date,cause,kb,snip}]}；kw 支援 &（且）、+（或）"""
        ck = (kw, json.dumps(no), sys_, pages); c = s.cache.get(ck)
        if c and time.time() - c[0] < 900: return c[1]
        s.ready(); f = dict(s.form); f.update(no or {'jud_kw': kw[:900]})
        if sys_: f['jud_sys'] = sys_
        f['ctl00$cp_content$btnQry'] = '送出查詢'
        p = s.get(FJ + 'default_AD.aspx', urllib.parse.urlencode(f).encode())
        m = re.search(r'qryresultlst\.aspx\?[^"\']+', p); total = int((re.search(r'badge">(\d+)', p) or [0, 0])[1]); items = []
        if m:
            base = FJ + html.unescape(m.group(0)); n = min(pages, (total + 19) // 20) or 1
            urls = [base + (f'&page={i}' if i > 1 else '') for i in range(1, n + 1)]
            if total > pages * 20: urls.append(base + '&sort=LG')     # 結果太多：再加一頁「審級高到低」
            with cf.ThreadPoolExecutor(4) as ex: L = list(ex.map(lambda u: s._list(u), urls))
            seen = set()
            for x in [x for l in L for x in l]:
                if x['jid'] not in seen: seen.add(x['jid']); items.append(x)
        r = {'total': total, 'items': items}; s.cache[ck] = (time.time(), r)
        return r
    def _list(s, u):
        try: h = s.get(u)
        except Exception: return []
        out = []
        for row in re.split(r'<a id="hlTitle"', h)[1:]:
            m = re.match(r'[^>]*href="([^"]+)"[^>]*>(.*?)</a>(?:（(\d+)K）)?\s*</td>\s*<td[^>]*>(.*?)</td>\s*<td[^>]*>(.*?)</td>', row, re.S)
            if not m: continue
            jid = urllib.parse.unquote((re.search(r'id=([^&]+)', html.unescape(m.group(1))) or [0, ''])[1])
            if len(jid.split(',')) < 6: continue
            sn = re.search(r'<span class="tdCut">(.*?)</span>\s*</td>', row, re.S)
            out.append({'jid': jid, 'title': txt(m.group(2)), 'kb': int(m.group(3) or 0), 'date': txt(m.group(4)), 'cause': txt(m.group(5)), 'snip': txt(sn.group(1)) if sn else ''})
        return out
    def history(s, jid):
        """歷審清單：同一案件全部審級（含未公開者）。"""
        ck = 'h' + key(jid); c = s.cache.get(ck)
        if c and time.time() - c[0] < 900: return c[1]
        s.ready(); p = jid.split(','); q = '`'.join(p[:4]) + '`' + ','.join(p[1:])
        r = json.loads(s.get('https://judgment.judicial.gov.tw/controls/GetJudHistory.ashx?jid=' + urllib.parse.quote(q, safe='`')))
        out = []
        for c in r.get('list') or []:
            m = re.search(r'id=([^&]+)', c.get('href') or ''); out.append({'desc': txt(c['desc']), 'jid': urllib.parse.unquote(m.group(1)) if m else None, 'red': c.get('red', 0)})
        s.cache[ck] = (time.time(), out); return out
    def head(s, jid):
        """只讀裁判開頭（當事人欄）：邊下載邊看，讀到「主文」就停（大案一份可達 2MB）"""
        ck = 't' + jid; c = s.cache.get(ck)
        if c: return c[1]
        s.ready(); h = ''
        for u, marks in (('printData.aspx?id=', (b'class="htmlcontent_print"',)), ('data.aspx?ty=JD&id=', (b'class="htmlcontent"', b'class="text-pre'))):
            find = lambda b: next((k for k in (b.find(m) for m in marks) if k >= 0), -1)
            pos = [-1]
            def stop(b):
                if pos[0] < 0: pos[0] = find(b)
                return pos[0] >= 0 and len(b) - pos[0] > 45000
            with _gate: buf = NET.req(FJ + u + urllib.parse.quote(jid), stop=stop, timeout=15)
            i = find(buf)
            h = buf[max(0, i - 5):].decode('utf-8', 'ignore') if i >= 0 else ''
            if 'minZoom' not in h and len(re.sub(r'<[^>]+>|\s', '', h)) > 60: break
            h = ''
        h = re.sub(r'<[^>]*$', '', h); t = html.unescape(re.sub(r'<[^>]+>', '', re.sub(r'<br\s*/?>|</div>|</p>', '\n', h)))
        t = re.sub(r'^[^>]*>', '', t)[:6000]; m = re.search(r'(法院|分院|法庭)[^\n，。]{0,12}(判決|裁定|決定書)[^\n，。]{0,30}\n', t); t = t[m.start():] if m else t; s.cache[ck] = (time.time(), t); return t
J = Jud()

# ── 當事人與名稱 ──
PL = ('原告', '上訴人', '再審原告', '聲請人', '自訴人', '抗告人', '附帶上訴人', '反訴原告', '債權人')
DF = ('被告', '被上訴人', '再審被告', '相對人', '被抗告人', '受刑人', '反訴被告', '債務人', '受判決人')
GOVT = re.compile(r'(檢察署|檢察官|法院)')
JUNK = re.compile(r'\d{2}|送達|不明|處所|^(選任|指定|以上|人|開|日|右|前|同|該|其|此|之|被告|原告|上訴人|姓名|年籍|住|男|女|民國)$|^(以上|日數位|開公司|人內線|右列|前列|上列|同上)|報告|所附|收盤|勘驗|犯罪|辯.人|辯護|指定送達|詳卷|號$|事實|理由|判決|裁定')
def okname(n): return not JUNK.search(n) and (len(n) <= 8 or bool(re.search(r'公司|會|處|局|部|所|院|校|行|店|廠|社|團|府|大學|銀行|中心|合作|基金|[·．・A-Za-z]|即', n)))
def parties(text):
    out = []; raw = []
    for p in parse.parties(re.split(r'主[\s　\xa0]*文', text[:6000])[0][:4000]):      # 外國人名被空白切開的（TEE TIONG HONG）接回來
        if raw and raw[-1]['role'] == p['role'] and re.match(r"^[A-Za-z.'-]+$", p['name']) and re.match(r"^[A-Za-z.' -]+$", raw[-1]['name']): raw[-1] = dict(p, name=raw[-1]['name'] + ' ' + p['name'])
        else: raw.append(dict(p))
    for p in raw:
        p = dict(p, name=re.sub(r'^[\s⒈-⒛①-⑳㈠-㈩0-9]+[.、]?', '', p['name']))      # 「⒈黃文烈」的編號不是名字
        n = re.sub(r'[（(].*$', '', p['name'].strip() if re.match(r"^[A-Za-z.' -]+$", p['name']) else sq(p['name']))
        if 2 <= len(n) <= 40 and not GOVT.search(n) and not re.search(r'[，。；：！？「」＞<>="]|^(兼|即|上|共|等|並|均|亦|僅)|律師', n) and okname(n) and not any(o['name'] == n for o in out): out.append({'role': p['role'], 'name': n})
    return out
def short_cause(c):
    c = re.sub(r'^(違反|請求|聲請)', '', sq(c)); c = re.sub(r'(等|事件|等罪)$', '', c); return c[:14]
CORP = re.compile(r'(股份有限公司|有限公司|股份有限|財團法人|社團法人)')
def plain_name(P, cause, crim):
    s = lambda n: re.sub(r'^英屬[一-鿿]{2,6}群島商', '', CORP.sub('', n).replace('證券投資人及期貨交易人保護中心', '投保中心'))[:16]
    def isd(r):      # 「上訴人即被告」看後面；「原告即反訴被告」看前面
        m = re.search(r'即[^即兼]*?(原告|被告|自訴人)', r) if re.match(r'(附帶|被)?(上訴|再抗告|抗告|聲請)', r) else None; k = m.group(1) if m else re.split(r'[即兼]', r)[0]
        return bool(re.search(r'被告|被上訴人|相對人|被抗告人|受刑人|受判決人|債務人', k))
    df = [p['name'] for p in P if isd(p['role'])]; pl = [p['name'] for p in P if not isd(p['role']) and any(r in p['role'] for r in PL)]; se = [p['name'] for p in P if '自訴人' in p['role']]
    if crim:
        a = df or [n for n in pl if n not in se] or pl
        if se and df: return f'{s(se[0])}自訴{s(df[0])}{short_cause(cause)}案'
        return f"{s(a[0])}{f'等{len(a)}人' if len(a) > 1 else ''}{short_cause(cause)}案" if a else short_cause(cause) + '案'
    if pl and df:      # 只有「上訴人／被上訴人」看不出誰是原告，就不寫「告」
        o = any(re.search('原告|聲請人|債權人', p['role']) for p in P if p['name'] == pl[0]) or any('被告' in p['role'] for p in P if p['name'] == df[0])
        return f"{s(pl[0])}{'告' if o else '與'}{s(df[0])}{short_cause(cause)}案"
    return f'{s((pl or df)[0])}{short_cause(cause)}案' if pl or df else short_cause(cause) + '案'
def lv(jid): return parse.LEVEL(jid.split(',')[0])
def no_of(k): p = k.split(','); return f'{p[1]}年度{p[2]}字第{p[3]}號'
def court_of(title): return re.sub(r'\s*\d+\s*年度.*$', '', title).replace(' ', '')
BIG = re.compile(r'(矚|金重|重訴|囑|國營|國貿|選|軍|商訴|營訴|專訴)')
MINOR = re.compile(r'^(聲|抗|台抗|偵聲|聲羈|審裁|補|司|救|促|全$|全字|附民|重附民|審附民|聲再|台聲|執|科控|刑補|訴訟參與|國審強處|金附民|原附民|侵附民|簡附民|重簡附民|限出)')
def weight(items):
    """一個案號的份量：最大篇幅、份數、是否有判決、字別（矚重訴、金重訴…）"""
    kb = max([x['kb'] for x in items] or [0]); w = math.log2(1 + kb) + min(3, math.log2(len(items) + 1))
    j = key(items[0]['jid']).split(',')
    if any('判決' in x['title'] for x in items): w += 2
    elif not MINOR.match(j[2]): w += 2      # 本案還在審、只有裁定公開
    if BIG.search(j[2]): w += 2
    if MINOR.match(j[2]): w -= 4
    return w

def within(f, xs, sec, dflt):
    """平行執行，sec 秒內沒回來的用預設值（背景仍會做完並進快取）"""
    ex = cf.ThreadPoolExecutor(max(1, min(8, len(xs)))); fs = [ex.submit(f, x) for x in xs]; end = time.time() + sec; out = []
    for x in fs:
        try: out.append(x.result(max(.02, end - time.time())))
        except Exception: out.append(dflt)
    ex.shutdown(wait=False); return out
# ── 併案：歷審清單 ──
def cluster(items, top=8, jud=None, boost=None):
    """items（裁判清單）→ 案件清單。同一歷審清單上的案號併成一組。"""
    jud = jud or J; by = {}
    for x in items: by.setdefault(key(x['jid']), []).append(x)
    rank = sorted(by.items(), key=lambda kv: -(weight(kv[1]) + (boost(kv[1]) if boost else 0)))
    def his(kv):
        try: return jud.history(max(kv[1], key=lambda x: ('判決' in x['title'], d8(x['jid'])))['jid'])
        except Exception: return []
    # 篇幅明顯較小、又不是同一群人的案號不必查歷審
    cand = [kv for i, kv in enumerate(rank[:top + 2]) if i < 3 or weight(kv[1]) > weight(rank[0][1]) - 9]
    H = within(his, cand, 5, [])
    out = []
    for (k, its), h in zip(cand, H):
        ks = {k} | {key(x['jid']) for x in h if x['jid']}
        c = next((c for c in out if c['ks'] & ks), None)
        if c: c['ks'] |= ks; c['w'] = max(c['w'], weight(its) + (boost(its) if boost else 0)); c['items'] += its; c['his'] += [x for x in h if x['desc'] not in {y['desc'] for y in c['his']}]
        else: out.append({'ks': ks, 'w': weight(its) + (boost(its) if boost else 0), 'items': list(its), 'his': list(h)})
    for c in out:
        c['w'] += min(3, math.log2(1 + len(c['ks'])) * .8)
        if all(MINOR.match(k.split(',')[2]) for k in c['ks']): c['w'] -= 6      # 只有本票、支付命令、聲請這類小裁定
    return sorted(out, key=lambda c: -c['w'])[:top]
DN = re.compile(r'^(.*?)\s*(\d{2,3})\s*年度\s*(.*?)\s*字第\s*(\d+)\s*號(.*?)\((\d+)\.(\d+)\.(\d+)\)')
def tier(ct, w):
    """審級名稱看法院也看字別：智財法院、高等行政法院、地院合議庭都可能是一審或二審"""
    if ct.startswith('最高行政'): return '最高行政法院'
    if ct.startswith('最高'): return '三審'
    if '高等行政' in ct or '智慧財產' in ct: return '二審' if '上' in w else '一審'
    if '高等法院' in ct: return '二審'
    return '二審' if re.search(r'簡上|上易', w) else '一審'
def same(w, n):
    """查的名字和抬頭當事人是不是同一個：自然人要完全相同（容許「即某某商行」），公司可只打簡稱"""
    a, b = norm(w).replace('恆', '恒'), norm(n).replace('恆', '恒')
    if a == b or re.match(re.escape(a) + r'(即|兼|（|\()', b): return True
    org = len(b) >= 5 or re.search(r'[a-z]', b)
    return bool(org and (a in b or (len(CORP.sub('', b)) >= 4 and CORP.sub('', b) in a)))
def card(c, jud=None, want=(), quick=False):
    """案件 → 結果卡。抬頭讀最有代表性的一份判決（優先一審、最近）。"""
    jud = jud or J; J_ = []
    for h in c['his']:
        m = DN.match(h['desc'])
        if m: J_.append({'court': m.group(1).replace(' ', ''), 'no': f'{m.group(2)}年度{m.group(3)}字第{m.group(4)}號', 'w': m.group(3), 'judg': '判決' in m.group(5), 'd': f'{int(m.group(6)) + 1911}{m.group(7)}{m.group(8)}', 'jid': h['jid']})
    for x in c['items']:
        p = x['jid'].split(',')
        if not any(y['jid'] == x['jid'] for y in J_): J_.append({'court': court_of(x['title']), 'no': no_of(x['jid']), 'w': p[2], 'judg': '判決' in x['title'], 'd': p[4], 'jid': x['jid']})
    pub = [x for x in J_ if x['jid']]; jd = [x for x in pub if x['judg'] and not MINOR.match(x['w'])] or [x for x in pub if x['judg']] or pub
    if not jd: return None
    kb = {x['jid']: x['kb'] for x in c['items']}; mx = max(kb.values() or [0])
    rep = max(jd, key=lambda x: (x['jid'] in kb and kb[x['jid']] >= mx * .5, -lv(x['jid']), x['d']))
    cause = next((x['cause'] for x in c['items'] if x['jid'] == rep['jid']), '') or max(c['items'], key=lambda x: x['kb'])['cause']
    P = []
    try: P = parties(jud.head(rep['jid'] if not quick or kb.get(rep['jid'], 0) < 250 else min(c['items'], key=lambda x: x['kb'])['jid']))
    except Exception as e: print('抬頭', rep['jid'], e, file=sys.stderr)
    if not P:
        for x in sorted(c['items'], key=lambda x: x['kb'])[:2]:
            try: P = parties(jud.head(x['jid']))
            except Exception: pass
            if P: break
    # 查的人不在代表裁判的抬頭、或只有裁定時：再看同案號其他裁判的抬頭，把當事人補齊
    def lack(): return (want and not any(same(w, p['name']) for w in want for p in P)) or not any(x['judg'] for x in pub)
    for x in sorted([x for x in c['items'] if x['jid'] != rep['jid'] and key(x['jid']) in c['ks']], key=lambda x: (not any(norm(w) in norm(x.get('snip', '')) for w in want), -x['kb']))[:3]:
        if not lack(): break
        try:
            Q = parties(jud.head(x['jid'])); a, b = (Q, P) if len(Q) > len(P) else (P, Q); P = a + [p for p in b if not any(o['name'] == p['name'] for o in a)]
        except Exception: pass
    crim = rep['jid'].split(',')[0][3:4] == 'M'
    top = max((x for x in J_ if x['judg'] and not MINOR.match(x['w'])), key=lambda x: (x['d']), default=None)
    ds = {}
    for x in J_:
        k = x['court'] + x['no']; o = ds.setdefault(k, {'c': x['court'], 'n': x['no'], 'k': key(x['jid']) if x['jid'] else '', 'n_': 0, 'd': ''}); o['n_'] += 1; o['d'] = max(o['d'], x['d']); o['k'] = o['k'] or (key(x['jid']) if x['jid'] else '')
    hi = [x for x in J_ if not x['jid'] and re.match(r'^(上|台上|重上|矚上|金上|原上|更)', x['w'])]
    newest = max(J_, key=lambda x: x['d'])
    st = ''
    if top: st = f"{tier(top['court'], top['w'])}已判決（{int(top['d'][:4]) - 1911}.{top['d'][4:6]}.{top['d'][6:]}）"
    elif newest: st = f"最近裁定（{int(newest['d'][:4]) - 1911}.{newest['d'][4:6]}.{newest['d'][6:]}）"
    names = [p['name'] for p in P]
    hit = [w for w in want if any(same(w, n) for n in names)]
    yr = min(x['d'] for x in J_)[:4] + (('–' + max(x['d'] for x in J_)[:4]) if max(x['d'] for x in J_)[:4] != min(x['d'] for x in J_)[:4] else '')
    return {'type': 'tw', 't': plain_name(P, cause, crim), 'd': '', 'cause': sq(cause), 'tier': tier(rep['court'], rep['w']), 'p': P[:12] + [p for p in P[12:] if any(same(w, p['name']) for w in want)][:3], 'al': [p['name'] for p in P][:60], 'np': len(P), 'y': yr, 'st': st, 'main': rep['jid'], 'court': rep['court'], 'no': rep['no'],
            'dk': sorted(ds.values(), key=lambda o: o['d']), 'nd': len(J_), 'hit': hit, 'w': round(c['w'] + (6 if hit else -2 if want else 0), 1), 'src': '司法院裁判書系統'}

def merge(cs):
    """只有法院歷審清單把案號串在一起、或同一天同一份判決合併審理的，才算同一件。當事人重疊的其他訴訟分開列。"""
    out = []
    for c in cs:
        A = {p['name'] for p in c['p']}; o = None
        for x in out:
            B = {p['name'] for p in x['p']}
            if {d['k'] for d in c['dk']} & {d['k'] for d in x['dk']} - {''} or (c['main'][:4] == x['main'][:4] and d8(c['main']) == d8(x['main']) and len(A & B) >= 2 and c['cause'] == x['cause']): o = x; break
        if o:
            have = {d['c'] + d['n'] for d in o['dk']}; o['dk'] = sorted(o['dk'] + [d for d in c['dk'] if d['c'] + d['n'] not in have], key=lambda d: d['d']); o.setdefault('rel', []).append(c['main'])
        else: out.append(c)
    return out

FREQ = re.compile(r'(投資人及期貨|銀行|保險|國稅局|勞工保險局|檢察|監理|財政部|資產管理|公路局)')
def sib(cs, q_names=()):
    """同一事件的不同訴訟：當事人有重疊（不算查的那個人、不算常當原告的機構）→ 註明是另一件，不合併"""
    for i, c in enumerate(cs):
        for o in cs[:i]:
            k = [n for n in c.get('al', []) if n in o.get('al', []) and not FREQ.search(n) and n not in q_names]
            if k: c['sib'] = {'no': o['no'], 'court': o['court'], 'who': [CORP.sub('', x)[:14] for x in k[:3]], 'n': len(k)}; break
    return cs

# ── 查詢理解 ──
def parse_no(q, rest=False):
    """112年度商訴字第19號、112商訴19、112年商訴19、112-商訴-19，後面還可以再打人名。"""
    t = unicodedata.normalize('NFKC', q).replace('臺', '台'); t = re.sub(r'[\s\-_/．.,，]+', '', sq(t))
    m = None
    for x in re.finditer(r'(?<!\d)(\d{2,3})年?度?((?:[一-鿿]|\([一二三四五六七八九十]+\)){1,14}?)(字?)第?(\d{1,6})(號?)(?!\d)', t):
        w = re.sub(r'.*(法院|分院|庭|地院|高院)', '', x.group(2)).lstrip('年度'); end = x.end() == len(t)
        if 70 <= int(x.group(1)) <= 199 and w and (x.group(3) or end or w in fuzzy.WORDS or fuzzy.words(w)): m = (x, w); break
    if not m: return (None, '') if rest else None
    x, w = m; d = {'jud_year': x.group(1), 'jud_case': w, 'jud_no': x.group(4)}
    return (d, re.sub(r'^.*(法院|分院|地院|高院)$', '', t[:x.start()]) + t[x.end():]) if rest else d
SUR = set('王李張劉陳楊黃趙吳周徐孫馬朱胡郭何高林羅鄭梁謝宋唐許韓馮鄧曹彭曾肖田董袁潘蔣蔡余杜葉程蘇魏呂丁任沈姚盧姜崔鍾譚陸汪范金石廖賈夏韋付方白鄒孟熊秦邱江尹薛閻段雷侯龍史陶黎賀顧毛郝龔邵萬錢嚴覃武戴莫孔向湯柯應賴洪莊翁涂詹簡連游紀童倪伍阮施紀溫卓柳殷辜駱巫官古甘岳傅藍裴牛辛俞牟祝符歐'.replace('肖', '').replace('付', ''))
SURW = SUR | set('顏尤易常喬廉聶塗凃練利冉饒焦解車佘沙鞠闕鄔粘巴衛樊路華鮑湛苗單霍翟房裘繆甯寧成戚邢閔計季麥祁梅盛刁邰宗宣卜蒲鄞鄺水桑桂柴滕耿匡文仇甄宓於畢商明胥婁危鈕幸司滿隋晏瞿宮井蒙尚詩燕景包左步舒慕但力哈朴申冷初')
COMP = ('歐陽', '司馬', '諸葛', '上官', '司徒', '張簡', '范姜')
STOP = re.compile(r'(案件?|事件|案子|判決書?|判刑|起訴|官司|訴訟|最新|進度|一審|二審|三審|更一審|宣判|涉貪|被告|原告|涉嫌|疑似)$')
def core(q):
    q = re.sub(r'[「」『』《》〈〉“”"\'’!！?？。，,、:：;；]', ' ', q).strip()
    while True:
        r = STOP.sub('', q).strip()
        if r == q or len(r) < 2: return q
        q = r
ROLE_OR = ('被告', '上訴人', '原告', '聲請人', '抗告人', '自訴人', '相對人', '受刑人')
def role_kw(n, extra=''): return '+'.join(r + n + ('&' + extra if extra else '') for r in ROLE_OR)
TOPIC = re.compile(r'^(營業秘密|商業機密|詐騙|詐欺|貪污|貪瀆|洩密|槍擊|助理費|警察|性影像|索賄|收賄|論文|強制性交|性侵|強吻|殺人|命案|分屍|虐童|吸金|洗錢|內線交易|掏空|刺警|爆炸|出軌|車禍|酒駕|遺囑|離婚|繼承|侵權|專利|商標|著作權|反壟斷|走私|閃兵|黑心油|假球|刑事|民事|行政|美國|弊案|損害賠償|工殤|污染|抄襲|侵權行為|誹謗|妨害名譽)+$')
def name_cands(tok):
    """「高虹安助理費」→ [('高虹安','助理費'), ('高虹','安助理費')…]；公司或外文整段當名稱"""
    out = []
    if re.match(r'^[一-鿿·．]{2,}$', tok):
        if tok[:2] in COMP: out.append((tok[:4], tok[4:])); out.append((tok[:3], tok[3:]))
        elif tok[0] in SURW: out += [(tok[:n], tok[n:]) for n in ((2,) if len(tok) == 2 else (3, 2))]
    if not out or len(tok) > 4: out.append((tok, ''))
    return list(dict.fromkeys(out))

# ── 新聞：把「事件說法」對到人名 ──
_nc = {}
def news(q, fetch=None):
    c = _nc.get(q)
    if c and time.time() - c[0] < 1800: return c[1]
    u = 'https://news.google.com/rss/search?' + urllib.parse.urlencode({'q': q, 'hl': 'zh-TW', 'gl': 'TW', 'ceid': 'TW:zh-Hant'})
    s = ''
    for u in (u, 'https://www.bing.com/news/search?' + urllib.parse.urlencode({'q': q, 'format': 'rss', 'setlang': 'zh-tw', 'cc': 'tw'})):
        try: s = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=6).read().decode('utf-8', 'replace'); break
        except Exception as e: print('新聞', e, file=sys.stderr)
    L = [{'t': re.sub(r'\s+-\s+[^-]+$', '', txt(txt(m.group(1)))), 'u': txt(m.group(2)), 'd': txt(m.group(3))} for m in re.finditer(r'<item>\s*<title>(.*?)</title>\s*<link>(.*?)</link>.*?<pubDate>(.*?)</pubDate>', s, re.S)][:80]
    _nc[q] = (time.time(), L); return L
NOTN = set('高院 高檢 高雄 高等 高中 高鐵 高層 高官 高額 金額 金管 金融 金流 方法 方面 萬元 萬人 白天 石油 連續 連署 連署人 江西 黃金 周刊 周年 馬上 夏天 溫泉 古蹟 官員 官司 官方 游泳 施工 施壓 施暴 任內 任何 任職 余額 段時間 毛利 田地 武器 龍頭 向法院 應該 藍白 藍營 白營 簡易 簡訊 童工 鍾情 包養 安全 法官 紀錄 湯姆 殷實 沈默 詹姆 林口 林業 洪水 萬華 萬安 程序 溫度 雷射 陸客 陸生 陸配 陸企 陸委會 汪洋 張貼 嚴重 嚴懲 嚴辦 陳情 陳述 陳屍 陳年 何時 何人 唐獎 花蓮 辛苦 古董 向北院 孔廟 葉片 王牌 王朝 石化 金門 金控 金主 金重 金雞 金曲 武漢 梁柱 連環 連任 連帶 官邸 牛排 藍圖 藍委 白委 白領 白金 毛孩 童裝 許多 許可 許願 羅馬 錢包 錢莊 萬獲 萬交保 萬賠 溫哥華 汪汪 侯爵 史上 史無 施打 包庇 應賠 應召 應訊 應負 應徵 應賠償 游擊 湯品 莊園 賴帳 段子 顧問 顧客 譚雅 龍蝦 龍潭 程式 杜絕 杜拜 任期 任用 任意 夏令 秦皇 秦始皇 江湖 方向 方式 方案 溫馨'.split())
def people_in(titles, top=6):
    """從新聞標題找反覆出現的人名：姓氏開頭的 3 字（或 2 字）片段，在多則標題出現，且左右不固定接同一個字"""
    n = {}; T = [t for t in titles if t]
    for t in set(T):
        for seg in re.findall(r'[一-鿿]+', t):
            for i in range(len(seg)):
                if seg[i] not in SUR: continue
                for k in (3, 2):
                    w = seg[i:i + k]
                    if len(w) == k: n.setdefault(w, {}).setdefault(t, (seg[i - 1:i] if i else '', seg[i + k:i + k + 1]))
    out = []; N = max(1, len(set(T)))
    for w, d in n.items():
        c = len(d)
        if c < 2 or w in NOTN or w[:2] in NOTN or re.search(r'[案元年月日審院檢署判訴罪刑稱說涉遭被將與及和的之在是億萬獲認控赴批爆曝談赴]$', w): continue
        R = [v[1] for v in d.values() if v[1]]; L = [v[0] for v in d.values() if v[0]]
        if len(w) == 2:
            if any(x[:2] == w and len(x) == 3 and len(n[x]) >= c * .45 for x in n): continue
            if c < 4: continue
        elif R and max(R.count(x) for x in set(R)) > .8 * c and c >= 4: continue   # 永遠接同一個字：是更長詞的一部分
        if len(w) == 3 and L and max(L.count(x) for x in set(L)) > .9 * c and c >= 5: continue
        out.append((w, c / N))
    return sorted(out, key=lambda x: -x[1])[:top]

def kin(n, items, cs, top=3):
    """同一事件的其他訴訟（例：刑事之外的投資人求償、商業法院）：裁判裡這個人和主要案件的好幾位當事人一起出現。只是找出來分開列，不合併。"""
    cs = [c for c in cs if c['hit']]
    if not cs: return []
    A = {norm(x) for c in cs[:2] for x in c['al'] if 2 < len(x) < 12 and not FREQ.search(x)} - {norm(n)}; have = {d['k'] for c in cs for d in c['dk']}; by = {}
    if len(A) < 3: return []
    for x in items:
        k = key(x['jid'])
        if k not in have and sum(a in norm(x['snip']) for a in A) >= 3: by.setdefault(k, []).append(x)
    G = sorted((x for g in by.values() if not MINOR.match(key(g[0]['jid']).split(',')[2]) for x in g), key=lambda x: -x['kb'])
    if not G: return []
    L = [c for c in within(lambda c: card(c, want=[n]), cluster(G, top=5), 7, None) if c and c['hit']]
    return [c for c in merge(cs + L) if not any(c is o for o in cs)][:top]

def probe(n):
    V = fuzzy.names(n, SURW, 60); by = {}
    if not V: return {}, {}
    with cf.ThreadPoolExecutor(2) as ex: RS = list(ex.map(lambda a: J.search('+'.join(a[0] + v for v in V), pages=a[1])['items'], (('被告', 3), ('', 2))))
    for x in [x for r in RS for x in r]:
        sn = norm(x['snip'])
        for v in V:
            if norm(v) in sn: by.setdefault(v, {}).setdefault(key(x['jid']), []).append(x)
    return by, {v: max(weight(g) for g in G.values()) + min(3, math.log2(1 + len(G))) - 1.5 * fuzzy.dist(n, v) for v, G in by.items()}
def similar(n, got, fp, emit=None):
    """姓名打錯一個字：江明男 → 江明南。把同音、近音、形近的名字一次問法院，哪個名字真的是當事人、案子又大，就用哪個。結果一律標明更正，陸續放進 got。"""
    by, sc = fp.result(10)
    vs = [v for v in sorted(sc, key=lambda v: -sc[v]) if sc[v] >= 6][:2]; vs = vs[:1] if len(vs) > 1 and sc[vs[0]] - sc[vs[1]] > 3 else vs
    def one(v):
        its = {x['jid']: x for g in by[v].values() for x in g}
        with cf.ThreadPoolExecutor(2) as ex:
            for r in ex.map(lambda a: J.search(*a), ((role_kw(v), None, '', 2), (v, None, '', 4))):
                for x in r['items']: its.setdefault(x['jid'], x)
        def f(c):
            c = card(c, want=[v])
            if c and c['hit']:
                c['fix'] = [{'k': '姓名', 'from': n, 'to': v}]; c['sc'] = sc[v]; got.append(c)
                if emit: emit()
        within(f, cluster(list(its.values()), top=5), 8, None)
        for c in kin(v, list(its.values()), sorted([c for c in got if v in c['hit']], key=lambda c: -c['w'])): c['fix'] = [{'k': '姓名', 'from': n, 'to': v}]; c['sc'] = sc[v]; got.append(c)
    within(one, vs, 14, None); return got

# ── 主流程 ──
def resolve(q, hints=None, emit=None, known=None, limit=6):
    """回傳 {cards:[…], total, byNo, note}。hints：App 在手機上從維基百科先找到的人名；known(card)→ 可補上常用案名。emit(部分結果) 先送。"""
    t0 = time.time(); hints = [h for h in (hints or []) if 2 <= len(h) <= 24][:5]; no, extra_ = parse_no(q, True); q0 = core(q)
    solo = sq(q0) in hints      # 維基百科有這個人的本人條目：打的就是人名，只認抬頭當事人，不走新聞猜測
    hints = [h for h in hints if h != sq(q0)]
    if no:
        ct = re.match(r'^([一-鿿]{2,12}?(?:法院|分院|高分院|地院|高院))', sq(q)); w0 = no['jud_case']; nm = [n for n in re.findall(r'[一-鿿]{2,4}', extra_) if n[0] in SURW]
        def look(w, pages=2):
            it = J.search(no=dict(no, jud_case=w), pages=pages)['items']
            return ([x for x in it if norm(ct.group(1))[:2] in norm(x['title'])] or it) if ct else it
        def cards_of(it, fix=None, top=5):
            with cf.ThreadPoolExecutor(5) as ex0: cs = [c for c in ex0.map(lambda c: card(c, want=nm), cluster(it, top=top)) if c]
            for c in cs:
                if fix: c['fix'] = [fix]
                for n in nm:      # 案號＋人名：抬頭有這個人（或差一個字）排前面
                    if c['hit']: c['w'] += 12; continue
                    z = min([(fuzzy.dist(n, x), x) for x in c['al'] if len(x) == len(n)] or [(9, '')])
                    if z[0] < 9: c['w'] += 10; c['hit'] = [z[1]]; c.setdefault('fix', []).append({'k': '姓名', 'from': n, 'to': z[1]})
            return cs
        it = look(w0); cs = cards_of(it) if it else []
        if nm and any(c['hit'] for c in cs): cs = [c for c in cs if c['hit']]      # 案號和人名都對上，只留那件
        if it and emit: emit({'cards': sorted(cs, key=lambda c: -c['w'])[:5], 'byNo': True, 'part': True})
        if not it or (nm and not any(c['hit'] for c in cs)):      # 這個字別查不到，或案號對、人對不上：試同音、形近的字別，結果一定標明更正
            cand = fuzzy.words(w0)[:6]
            with cf.ThreadPoolExecutor(4) as ex1: got = list(ex1.map(lambda z: (z, look(z[1], 1)), cand))
            for (d, w), x in got:
                if x:
                    for c in cards_of(x, {'k': '字別', 'from': w0, 'to': w}, 3): c['w'] -= 6 * d; cs.append(c)
        if nm and any(c['hit'] for c in cs): cs = [c for c in cs if c['hit']]
        cs.sort(key=lambda c: (-bool(c['hit']), bool(c.get('fix')), -c['w']) if nm else (bool(c.get('fix')), -c['w']))
        return {'cards': sib(cs[:5], nm), 'byNo': True, 'total': len(it), 'ms': int((time.time() - t0) * 1000)}
    toks = []
    for t in re.split(r'\s+', q0):      # 「某甲告某乙」拆成兩個當事人
        m = re.match(r'^([一-鿿]{2,8}?)(?:告上|控告|狀告|提告|告|訴|對)([一-鿿A-Za-z]{2,})$', t)
        if m: toks += [m.group(1), m.group(2)]
        elif len(t) >= 2: toks.append(t)
    toks = toks or [q0]; tails = {}; exh = {}
    ex = cf.ThreadPoolExecutor(10); fn = ex.submit(lambda: news(q0)); jobs = {}; pool = {}; want = {}
    def add(items, w, names):
        for x in items:
            o = pool.setdefault(x['jid'], dict(x, s=0, nm=set())); o['s'] = max(o['s'], w); o['nm'] |= set(names)
    def role(n, extra, w, bon=4):
        r = J.search(role_kw(n), pages=2); it = r['items']
        want[n] = max(want.get(n, 0), w); add(it, w, [n])
        if it and len(n) == 3 and r['total'] < 60: add(J.search(n, pages=4)['items'], w - 1, [n])      # 多名被告排在後面的，身分和名字不相連，要用姓名再查一次（抬頭仍會核對）
        if extra and it:
            r2 = J.search(role_kw(n, extra), pages=1)
            add(r2['items'], w + bon, [n]); exh.setdefault(n, set()).update(key(x['jid']) for x in r2['items'])
        return len(it)
    F = []; names1 = []; TN = {}; both = set()
    nt_ = [t for t in toks if not TOPIC.match(t)] or toks
    for i, t in enumerate(nt_[:3]):
        rest = [x for x in toks if x != t]
        NC = name_cands(t); TN[t] = [n for n, _ in NC[:3]]
        def chain(NC=NC, rest=rest):      # 三字名查得到就不再試兩字名（避免「高虹」這種假名）
            for j, (n, e) in enumerate(NC[:3]):
                names1.append(n)
                if len(e) >= 2 and not TOPIC.match(e): tails[n] = e
                if role(n, e if len(e) >= 2 else (rest[0] if rest else ''), 6 - j): return
                want.pop(n, None)
        F.append(ex.submit(chain))
    for h in hints:
        if h not in names1: F.append(ex.submit(role, h, '', 5.5)); names1.append(h)
    if len(nt_) > 1: F.append(ex.submit(lambda: (lambda it: (both.update(key(x['jid']) for x in it), add(it, 14, [])))(J.search('&'.join(nt_[:3]), pages=2)['items'])))      # 兩個名字同時出現的裁判
    elif len(toks) > 1: F.append(ex.submit(lambda: add(J.search('&'.join(toks[:3]), pages=2)['items'], 8, [])))
    pn = nt_[0] if len(nt_) == 1 and len(toks) == 1 and re.match(r'^[一-鿿]{3}$', nt_[0]) and nt_[0][0] in SURW else None
    fp = ex.submit(probe, pn) if pn and not solo and not hints else None      # 打的是人名：同時試同音、形近的名字，用不用得上再說
    ft = ex.submit(lambda: J.search(q0, pages=3) if len(toks) == 1 else {'total': 0, 'items': []})
    def covers(c, nt=()):
        """打了幾個詞，就要每個詞都對得上這件案子：抬頭當事人、維基對到的本名、兩詞同時出現的裁判，或新聞標題把這個詞和當事人寫在一起"""
        if not c['hit']: return False
        ks = {d['k'] for d in c['dk']}
        if len(nt_) < 2:      # 「王大明外星人」：名字後面多打的字也要對得上，不能只靠同名
            return any(n not in tails or ks & exh.get(n, set()) or norm(tails[n]) in norm(c['t'] + c['cause']) or any(norm(tails[n]) in norm(x['t']) and n in x['t'] for x in nt) for n in c['hit'])
        ns = [p['name'] for p in c['p']]; un = 0
        for t in nt_[:3]:
            if any(same(n, x) for n in TN.get(t, [t]) for x in ns) or norm(t) in norm(c['t'] + c['cause']) or ks & both: continue
            if any(norm(t) in norm(x['t']) and any(len(n) >= 3 and CORP.sub('', n) in x['t'] for n in ns) for x in nt): continue
            un += 1
        return un == 0 or (un == 1 and any(h in c['hit'] for h in hints))
    def settle(fs, sec):
        d = time.time() + sec
        for f in fs:
            try: f.result(max(.05, d - time.time()))
            except Exception as e: print('查詢失敗', repr(e)[:80], file=sys.stderr)
    settle(F, 7)
    def build(final):
        its = list(dict(pool).values())
        if not its: return []
        bo = lambda g: max(x['s'] for x in g) + 6 * (len(set().union(*[x['nm'] for x in g])) - 1)
        cl = cluster(its, top=6, boost=bo)
        W = sorted(want, key=lambda n: -want[n])
        cs = [c for c in within(lambda c: card(c, want=W), cl, 6, None) if c]
        two = len([n for n in names1 if n in want and want[n] >= 5 and len(n) >= 2]) >= 2 and len(nt_) >= 2      # 打了兩個當事人：兩個都在的案件優先
        for c in cs:
            if two: c['w'] = round(c['w'] + (9 if len(c['hit']) >= 2 else -9), 1)
        if nt_ != toks:      # 「李承翰 警察」：同名的人多，裁判裡沒有這個事件詞的往後排
            tw_ = [norm(t) for t in toks if TOPIC.match(t)]; sup = set().union(*exh.values()) if exh else set()
            for c in cs:
                if not ({d['k'] for d in c['dk']} & sup or any(t[:2] in norm(c['t'] + c['cause']) for t in tw_)): c['w'] = round(c['w'] - 10, 1)
        cs.sort(key=lambda c: -c['w'] - 2 * (len(c['hit']) - 1))
        return cs
    # 打的是人名，同名的案子很少或沒有 → 同時看是不是打錯一個字
    done = []; fs_ = None; sg = []; now = [[]]
    def mix():      # 完全同名的在前，更正後的在後；同名的只剩「內文提到」就不列
        sm = merge(sorted(list(sg), key=lambda c: (-round(c['sc']), -c['w']))); ok = [c for c in now[0] if not c.get('weak')] if sm else now[0]
        have = {d['k'] for c in ok for d in c['dk']}; return ok[:2 if sm else limit] + [c for c in sm if not have & {d['k'] for d in c['dk']}][:limit]
    if emit and pool:      # 先出第一批：只讀最像的 3 個案號的抬頭（歷審清單隨後補）
        by = {}
        for x in pool.values(): by.setdefault(key(x['jid']), []).append(x)
        W0 = sorted(want, key=lambda n: -want[n]); g3 = sorted(by.values(), key=lambda g: -(weight(g) + max(x['s'] for x in g)))[:3]
        def pre():
            fs = [ex.submit(card, {'ks': {key(g[0]['jid'])}, 'w': weight(g), 'items': g, 'his': []}, None, W0, True) for g in g3]; got = []; tp0 = time.time()
            for f in cf.as_completed(fs):
                try: c = f.result()
                except Exception: continue
                if c and covers(c) and not done:
                    got.append(c)
                    got.sort(key=lambda c: -c['w']); ded = []      # 還沒查歷審：同一人、同案由先當同一件，免得一閃而過兩張
                    for x in got:
                        if not any(x['cause'] == y['cause'] and set(x['hit']) & set(y['hit']) for y in ded): ded.append(x)
                    if not fs[0].done() and time.time() - tp0 < 2: continue      # 最像的那件還沒讀完就先等一下，免得先跳出不對的
                    emit({'cards': merge(ded), 'part': True})
        th = threading.Thread(target=pre, daemon=True); th.start()
    cards = build(False); good = [c for c in cards if covers(c)]; now[0] = merge(good)[:limit]; done.append(1)
    if pn and not solo and not hints and not any(len(c['dk']) > 2 or c['w'] > 24 for c in good): fs_ = ex.submit(similar, pn, sg, fp, (lambda: emit({'cards': mix(), 'part': True})) if emit else None)
    if good and emit: emit({'cards': merge(good)[:limit], 'part': True})
    # 直接查人名沒有把握 → 看新聞在講誰
    nt = []
    try: nt = fn.result(1 if good and (len(nt_) > 1 or len(toks) == 1) else 6)
    except Exception as e: print('新聞', e, file=sys.stderr)
    qk = [t for t in toks]; rel = [x['t'] for x in nt if any(norm(t) in norm(x['t']) for t in qk)] or [x['t'] for x in nt[:20]]
    ppl = people_in(rel) if len(rel) >= 3 else []
    if pn: ppl = [(n, s) for n, s in ppl if any(pn in x['t'] and n in x['t'] for x in nt)]
    if not good and len(nt_) > 1: good = [c for c in cards if covers(c, nt)]
    new = [(n, s) for n, s in ppl if n not in want and not any(n in w or w in n for w in want if want[w] >= 5 and good)]
    direct = set(names1); tp = [t for t in toks if TOPIC.match(t)] and nt_ != toks      # 「李承翰 警察」：同名的人很多，又有事件線索 → 一併看新聞裡和他一起出現的當事人
    late = good and time.time() - t0 > 5      # 已經有對得上的、又花了一陣子：不再多查
    if not solo and not good or not late and (not solo and new and tp and new[0][1] >= .2) or not late and (not solo and new and len(nt_) < 2 and max(len(c['dk']) for c in good) < 2):
        FF = [ex.submit(role, n, nt_[0] if tp else '', 2 + 10 * s, 12 if tp else 4) for n, s in new[:4]]
        try: r = ft.result(5); add(r['items'], 0, [])
        except Exception: r = {'total': 0}
        settle(FF, 7); cards = build(True)
    # 從新聞猜到的人名：同名的民事、本票案件很多，只有刑事、或同時對上兩個人，或裁判裡真的有這個詞才算
    def fit(c):
        if pn and not set(c['hit']) & direct: return any(pn in x['t'] and any(n in x['t'] for n in c['hit']) for x in nt)      # 打的是完整姓名：新聞裡的別人不能頂替，除非同一則標題把兩個人寫在一起
        return bool(set(c['hit']) & direct) or len(c['hit']) >= 2 or c['main'].split(',')[0][3:4] == 'M' or any(norm(q0) in norm(x.get('snip', '')) for x in pool.values() if key(x['jid']) in {d['k'] for d in c['dk']})
    ok = [c for c in cards if covers(c, nt) and fit(c)]
    if len(nt_) > 1 and any(covers(c) for c in ok): ok = [c for c in ok if covers(c)]      # 有真正對上全部當事人的，就不列只靠新聞連起來的
    # 沒有任何當事人相符：只在「全文提到」而且篇幅集中時當作「可能相關」，否則老實說查不到
    if not ok and not solo and len(nt_) < 2:
        m = [c for c in cards if any(norm(q0) in norm(x.get('snip', '') + x['title']) for x in [pool[k] for k in pool if key(k) in {d['k'] for d in c['dk']}])]
        ok = [dict(c, weak=True) for c in m[:limit]]
    ok = merge(ok)
    if pn and ok and not fs_ and not ok[0].get('weak') and pn in ok[0]['hit']: ok = ok[:limit - 1] + kin(pn, list(dict(pool).values()), ok, 2)
    for c in ok: c['news'] = [x for x in nt if any(p['name'] in x['t'] for p in c['p'])][:2]
    if fs_:
        now[0] = ok
        try: fs_.result(max(1, 26 - (time.time() - t0)))
        except Exception as e: print('相似姓名', repr(e)[:80], file=sys.stderr)
        ok = mix()
    sib(ok, set(want) | {f['to'] for c in ok for f in c.get('fix', [])})
    ex.shutdown(wait=False)
    return {'cards': ok[:limit], 'people': [n for n, _ in ppl], 'ms': int((time.time() - t0) * 1000)}
if __name__ == '__main__':
    for q in sys.argv[1:]:
        r = resolve(q, emit=lambda p, t=time.time(): print('  先出', round(time.time() - t, 1), [c['t'] for c in p['cards']]))
        print(f"【{q}】{r['ms']}ms 新聞人名 {r.get('people')}")
        for c in r['cards']: print('  ', c.get('fix') or '', '另案' + str(c['sib']) if c.get('sib') else '', c['w'], '弱' if c.get('weak') else '', c['t'], '|', c['court'], c['no'], '|', c['y'], c['st'], '|', len(c['dk']), '案號', c['hit'], [p['name'] for p in c['p'][:4]])
