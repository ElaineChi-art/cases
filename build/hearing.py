"""司法院公開庭期表與主文公告：依案號查未來庭期。來源 https://csdi3.judicial.gov.tw/judbp/wkw/WHD1A03.htm（只提供尚未開庭的庭期，以開庭通知為準）。
python3 build/hearing.py IPC V 112 商訴 19"""
import re, sys, json, time, urllib.request, urllib.parse, http.cookiejar
B = 'https://csdi3.judicial.gov.tw/judbp/wkw/WHD1A03'
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
class Court:
    def __init__(s):
        s.o = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())); s.o.addheaders = [('User-Agent', UA)]; s.csrf = None
    def post(s, u, d, ajax=False):
        h = {'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'Referer': B + '/V2.htm'}
        if ajax: h['X-Requested-With'] = 'XMLHttpRequest'
        return s.o.open(urllib.request.Request(u, data=urllib.parse.urlencode(d).encode(), headers=h), timeout=40).read().decode('utf-8', 'replace')
    def start(s):
        t = s.o.open(B + '.htm', timeout=40).read().decode('utf-8', 'replace'); s.csrf = re.search(r"name='_csrf' value='([^']+)'", t).group(1)
        for v in ('/V1.htm', '/V2.htm'): s.post(B + v, {'_csrf': s.csrf})
    def query(s, crt, sys_, yy='', word='', no='', start='', end='', page=1):
        for k in range(3):
            try:
                if not s.csrf: s.start()
                r = s.post(B + '/QUERY.htm', {'_csrf': s.csrf, 'crtid': crt, 'sys': sys_, 'crmyy': yy, 'crmid': word, 'crmno': str(no).zfill(6) if no else '', 'startdt': start, 'enddt': end, 'dpt': '', 'dunm': '', 'pj': '', 'pageNum': page, 'pageSize': 100}, True)
                return json.loads(r)
            except Exception:
                s.csrf = None
                if k == 2: raise
                time.sleep(3)
CRT = {'最高法院': 'TPS', '最高行政法院': 'TPA', '臺灣高等法院臺中分院': 'TCH', '臺灣高等法院臺南分院': 'TNH', '臺灣高等法院高雄分院': 'KSH', '臺灣高等法院花蓮分院': 'HLH', '福建高等法院金門分院': 'KMH', '臺灣高等法院': 'TPH',
       '臺北高等行政法院': 'TPB', '臺中高等行政法院': 'TCB', '高雄高等行政法院': 'KSB', '智慧財產及商業法院': 'IPC', '智慧財產法院': 'IPC', '臺北': 'TPD', '新北': 'PCD', '士林': 'SLD', '桃園': 'TYD', '新竹': 'SCD', '苗栗': 'MLD', '臺中': 'TCD',
       '彰化': 'CHD', '南投': 'NTD', '雲林': 'ULD', '嘉義': 'CYD', '臺南': 'TND', '高雄': 'KSD', '橋頭': 'CTD', '屏東': 'PTD', '臺東': 'TTD', '花蓮': 'HLD', '宜蘭': 'ILD', '基隆': 'KLD', '澎湖': 'PHD', '金門': 'KMD', '連江': 'LCD'}
def crt_of(name):
    for k in sorted(CRT, key=len, reverse=True):
        if (len(k) > 2 and name.startswith(k)) or (len(k) == 2 and name.startswith(('臺灣' + k + '地方', '福建' + k + '地方'))): return CRT[k]
def dockets(d):
    """案件檔 → [(法院代碼, 類別, 年, 字, 號, 法院名)]：公開裁判與歷審清單上尚未公開的案號都查，新的在前"""
    m = (d.get('main') or '')[3:4]; sysc = {'M': 'H', 'A': 'A'}.get(m, 'V'); out = {}
    for x in d.get('docs') or []:
        n = re.match(r'(\d+)年度(.+?)字第(\d+)號', x.get('no') or ''); c = crt_of(x.get('court') or '')
        if n and c: out[(c, n[1], n[2], n[3])] = max(x.get('d8') or '', out.get((c, n[1], n[2], n[3]), ''))
    for h in d.get('hidden') or []:
        n = re.match(r'(\S+?法院\S*)\s+(?:\S+庭\s+)?(\d+)\s*年度\s*(\S+)\s*字第\s*(\d+)\s*號', h); c = n and crt_of(n[1])
        if n and c: out.setdefault((c, n[2], n[3], n[4]), '99999999')      # 還沒有公開裁判＝多半正在審
    ks = sorted(out, key=lambda k: out[k], reverse=True)
    ks = [k for k in ks if not re.search('聲|科控|偵|全', k[2])] + [k for k in ks if re.search('聲|科控', k[2])][:4]
    return [(c, sysc, y, w, n) for c, y, w, n in ks[:18]]
def run():
    import os, glob, socket
    # 司法院庭期表不接受國外連線（GitHub 雲端連不上）：先試一次，連不上就立刻結束，不可拖住每日更新
    try: socket.create_connection(('csdi3.judicial.gov.tw', 443), 8).close(); urllib.request.urlopen(B + '.htm', timeout=15).read(200)
    except Exception as e: print('庭期表連不上，保留上次結果', repr(e)[:80]); return
    ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); D = os.path.join(ROOT, 'docs', 'data'); C = Court(); out = {}; err = 0
    nm = {v: k for k, v in CRT.items() if len(k) > 2}; nm.update({v: f'臺灣{k}地方法院' for k, v in CRT.items() if len(k) == 2})
    old = {}
    try:      # 上次結果（已加密的那份）：這次沒有整理到的案件照舊保留
        import gzip, base64
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        k = os.environ.get('MM_KEY') or open(os.path.expanduser('~/Library/Kaoshi/cases-key.txt')).read().strip(); b = open(D + '/hearings.enc', 'rb').read()
        old = json.loads(gzip.decompress(AESGCM(base64.urlsafe_b64decode(k + '=' * (-len(k) % 4))).decrypt(b[:12], b[12:], b'cases')))
    except Exception: pass
    out.update(old.get('L') or {})
    act = {c['id'] for c in json.load(open(os.path.join(ROOT, 'data_src', 'cases.json')))}      # 只查追蹤清單裡的案件，已取消追蹤的不要留下孤兒庭期
    for i in list(out):
        if i not in act: out.pop(i)
    for f in sorted(glob.glob(D + '/*.json')):
        i = os.path.basename(f)[:-5]
        if i not in act: continue
        if i in ('index', 'notable', 'hearings') or i.endswith('_text'): continue
        d = json.load(open(f))
        if d.get('type') == 'us' or not re.match(r'^[A-Z]{4},', d.get('main') or ''): continue
        L = []; ok = 0; q = dockets(d)
        for k in q:
            try: r = C.query(*k); ok += 1
            except Exception: err += 1; continue
            for x in r.get('data') or []:
                L.append({'d8': str(int(x['dudt'][:-4]) + 1911) + x['dudt'][-4:], 't': x['dutm'], 'court': nm.get(k[0], ''), 'no': f'{k[2]}年度{k[3]}字第{k[4]}號', 'room': x['dunm'], 'div': x['dpt'], 'kind': x['dukd'], 'cause': x['rsn']})
            time.sleep(.25)
        if q and not ok: continue      # 法院系統沒回應：保留上次結果（out 已含舊資料），沒有舊資料就不寫，免得把「沒查到」說成「沒有庭期」
        out[i] = {'h': sorted(L, key=lambda x: x['d8'] + x['t']), 'n': ok, 'of': len(q), 'at': time.strftime('%Y-%m-%d %H:%M')}
    json.dump({'L': out}, open(D + '/hearings.json', 'w'), ensure_ascii=False); print('庭期', len(out), '件，未回應', err)
if __name__ == '__main__':
    if sys.argv[1:] == ['run']: run(); sys.exit()
    print(json.dumps(Court().query(*sys.argv[1:]), ensure_ascii=False)[:3000])
