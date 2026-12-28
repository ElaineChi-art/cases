"""官方動態：只收官方新聞稿（司法院、法務部、臺灣高等檢察署、各地方檢察署），依案件關鍵字比對「標題」。
美國案件的司法部新聞稿由 fetch_us.py 收集（pr_*.json），parse.py 一併放進動態。
用法：python3 build/fetch_news.py <案件代號>；設定在 data_src/cases.json 的 news_q（關鍵字清單）。
結果合併存 data_src/<案件>_news.json（加密後提交，以網址去重，舊的保留）。
法務部／各檢察署網站只開放臺灣境內連線（GitHub 與 Google 主機都連不到）：雲端執行時第一次連不上就整批略過，
改由她的 Mac 每天跑 build/local_news.sh 抓取並推上來。"""
import re, os, sys, json, html, time, urllib.request, urllib.parse, urllib.error
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# 法院代碼 → 同轄地方檢察署網域（法務部各署網站同一套系統）
PROS = {'TPD': 'tpc', 'PCD': 'pcc', 'SLD': 'slc', 'TYD': 'tyc', 'SCD': 'scc', 'MLD': 'mlc', 'TCD': 'tcc', 'CHD': 'chc', 'NTD': 'ntc', 'ULD': 'ulc', 'CYD': 'cyc',
        'TND': 'tnc', 'KSD': 'ksc', 'CTD': 'ctc', 'PTD': 'ptc', 'TTD': 'ttc', 'HLD': 'hlc', 'ILD': 'ilc', 'KLD': 'klc', 'PHD': 'phc', 'KMD': 'kmc', 'LCD': 'lcc'}
PNAME = {'tpc': '臺北地檢署', 'pcc': '新北地檢署', 'slc': '士林地檢署', 'tyc': '桃園地檢署', 'scc': '新竹地檢署', 'mlc': '苗栗地檢署', 'tcc': '臺中地檢署', 'chc': '彰化地檢署', 'ntc': '南投地檢署',
         'ulc': '雲林地檢署', 'cyc': '嘉義地檢署', 'tnc': '臺南地檢署', 'ksc': '高雄地檢署', 'ctc': '橋頭地檢署', 'ptc': '屏東地檢署', 'ttc': '臺東地檢署', 'hlc': '花蓮地檢署', 'ilc': '宜蘭地檢署',
         'klc': '基隆地檢署', 'phc': '澎湖地檢署', 'kmc': '金門地檢署', 'lcc': '連江地檢署', 'tph': '臺灣高等檢察署', 'tps': '最高檢察署', 'www': '法務部'}
DEAD = set()
MOJ_FLAG = '/tmp/cases_moj_dead'
if os.path.exists(MOJ_FLAG): DEAD.add('moj')
def get(u, data=None):
    host = urllib.parse.urlparse(u).hostname or ''
    if host.endswith('moj.gov.tw') and 'moj' in DEAD: raise OSError('法務部網站本次連不上，略過')
    for k in range(3):
        try:
            r = urllib.request.urlopen(urllib.request.Request(u, data=data, headers={'User-Agent': UA}), timeout=20)
            return r.geturl(), r.read().decode('utf-8', 'replace')
        except Exception as e:
            if host.endswith('moj.gov.tw') and isinstance(getattr(e, 'reason', e), OSError) and not isinstance(e, urllib.error.HTTPError):
                DEAD.add('moj')
                try: open(MOJ_FLAG, 'w').write('1')
                except OSError: pass
                raise
            if k == 2: raise
            time.sleep(3)
def ad(y, m, d): return f'{int(y) + 1911}.{int(m):02d}.{int(d):02d}'
_lp = {}
def moj_list(host):
    """找出該署網站「新聞稿」列表網址（各署節點編號不同，從首頁連結找）"""
    if host in _lp: return _lp[host]
    u0, s = get('https://www.moj.gov.tw/' if host == 'www' else f'https://www.{host}.moj.gov.tw/')
    m = re.search(r'href="([^"]+)"[^>]*title="新聞稿"', s)
    lp = None
    if m:
        u = urllib.parse.urljoin(u0, html.unescape(m.group(1)))
        u, _ = get(u)
        lp = re.sub(r'(Lpsimplelist|\?.*)$', '', u)
        if not lp.endswith('/'): lp += '/'
    _lp[host] = lp; return lp
def moj_search(host, q):
    lp = moj_list(host)
    if not lp: return []
    u, s = get(lp + '?PageSize=50', urllib.parse.urlencode({'q_Name': q, 'Search': '查詢'}).encode())
    i = s.find('<section class="lp"'); s = s[i:s.find('</section>', i)] if i >= 0 else ''
    out = []
    for a, b in re.findall(r'<tr>(.*?)</tr>|<li>(.*?)</li>', s, re.S):
        blk = a or b; m = re.search(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', blk, re.S)
        if not m: continue
        t = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', m.group(2)))).strip(); t = re.sub(r'^\d+\s+', '', t)
        d = re.search(r'(\d{3})[-.](\d{1,2})[-.](\d{1,2})', blk)
        if not d or q not in t: continue
        t = re.sub(r'^《新聞稿[\d.]+》', '', t).replace('（詳附件新聞稿）', '').strip()
        out.append({'src': PNAME.get(host, host), 'title': t, 'date': ad(*d.groups()), 'url': urllib.parse.urljoin(lp, html.unescape(m.group(1)))})
    return out
def jud_search(q):
    """司法院新聞稿（全文檢索後，再要求標題含關鍵字）"""
    data = urllib.parse.urlencode({'Action': 'Qeury', 'lstoken': '1234567890', 'Q_DMDeptMainID': '', 'TBOXDMPostDateS': '', 'TBOXDMPostDateE': '', 'Q_DMBody': q, 'BtnSubmit': '查詢'}).encode()
    u, s = get('https://www.judicial.gov.tw/tw/lp-1887-1.html', data); out = []
    for m in re.finditer(r'<a href="(/tw/cp-1887-[^"]+)" title="([^"]+)"[^>]*>.*?</a>(.{0,500})', s, re.S):
        t = html.unescape(m.group(2)).strip(); d = re.search(r'(\d{3})-(\d{2})-(\d{2})', m.group(3))
        if d and q in t: out.append({'src': '司法院', 'title': t, 'date': ad(*d.groups()), 'url': 'https://www.judicial.gov.tw' + m.group(1)})
    return out
if __name__ == '__main__':
    cid = sys.argv[1]; cfg = next(c for c in json.load(open(os.path.join(ROOT, 'data_src', 'cases.json'))) if c['id'] == cid)
    qs = [q for q in (cfg.get('news_q') or cfg.get('kw') or []) if len(q) >= 2]
    fp = os.path.join(ROOT, 'data_src', cid + '_news.json'); legacy = os.path.join(ROOT, 'raw', cid, '_news.json')
    old = json.load(open(fp)) if os.path.exists(fp) else (json.load(open(legacy)) if os.path.exists(legacy) else [])
    if not qs or cfg.get('type') == 'us': print(cid, '無台灣官方新聞關鍵字，略過'); sys.exit()
    hosts = ['www', 'tph']
    if cfg.get('main'): h = PROS.get(cfg['main'].split(',')[0][:3]); h and hosts.insert(0, h)
    hosts += [h for h in cfg.get('news_hosts', []) if h not in hosts]
    got = []
    for q in qs:
        for h in hosts:
            try: got += moj_search(h, q)
            except Exception as e: print('略過', h, q, str(e)[:80])
            time.sleep(1)
        try: got += jud_search(q)
        except Exception as e: print('略過 司法院', q, str(e)[:80])
    have = {x['url'] for x in old}; new = [x for x in got if x['url'] not in have and not have.add(x['url'])]
    json.dump(sorted(old + new, key=lambda x: x['date'], reverse=True), open(fp, 'w'), ensure_ascii=False, indent=0)
    print(cid, '官方新聞稿', len(old) + len(new), '新增', len(new))
