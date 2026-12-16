"""美國法院文件（任何案件通用）：CourtListener 公開 RSS 搜尋，不需金鑰。
做法：① 用案件關鍵字（cfg['cl'] 或 cfg['kw']）搜尋 RECAP 文件 → 文件內容同時出現 ≥ need 個關鍵字的，記下它的案卷（docket）
      ② 每個案卷再用 docket_id 搜尋最新 20 份文件 → 抓文件頁的全文（CourtListener 已 OCR 的純文字）與 PDF 連結
用法：python3 build/fetch_cl.py <案件代號>；存 raw/<案件>/cl_<案卷>_<編號>.json，已抓過的跳過。"""
import json, os, re, sys, time, html, hashlib, urllib.request, urllib.parse
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FEED = 'https://www.courtlistener.com/feed/search/?type=r&order_by=dateFiled%20desc&q='
def get(u, tries=4):
    for k in range(tries):
        try: return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=60).read().decode('utf-8', 'replace')
        except Exception as e:
            if k == tries - 1: raise
            time.sleep(5 * (k + 1))
def txt(h): return re.sub(r'[ \t]+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', html.unescape(h or '')))).strip()
def feed(q):
    s = get(FEED + urllib.parse.quote(q)); out = []
    for e in re.findall(r'<entry>(.*?)</entry>', s, re.S):
        link = re.search(r'<link href="([^"]+)"', e).group(1)
        m = re.search(r'/docket/(\d+)/(?:(\d+)/)?', link)
        out.append({'title': txt(re.search(r'<title>(.*?)</title>', e, re.S).group(1)), 'url': link, 'date': re.search(r'<published>(.*?)</published>', e).group(1)[:10],
                    'court': txt((re.search(r'<name>(.*?)</name>', e, re.S) or [None, ''])[1]), 'docket': m.group(1) if m else '', 'doc': (m.group(2) if m and m.group(2) else ''),
                    'snip': txt((re.search(r'<summary[^>]*>(.*?)</summary>', e, re.S) or [None, ''])[1]).replace('Original document', '').strip()})
    return out
def page(url):
    s = get(url)
    if len(s) < 2000: raise RuntimeError('網站暫時擋下（回傳空白），下次再試')
    pre = re.search(r'id="opinion-content".*?<pre[^>]*>(.*?)</pre>', s, re.S)
    pdf = re.search(r'https://storage\.courtlistener\.com/recap/[^"?\s]+\.pdf', s)
    desc = re.search(r'<meta name="description" content="([^"]*)"', s)
    return {'text': html.unescape(re.sub(r'<[^>]+>', '', pre.group(1))).strip() if pre else '', 'pdf': pdf.group(0) if pdf else '', 'desc': html.unescape(desc.group(1)) if desc else ''}
ST = {'Alabama':'al','Alaska':'ak','Arizona':'az','Arkansas':'ar','California':'ca','Colorado':'co','Connecticut':'ct','Delaware':'de','Florida':'fl','Georgia':'ga','Hawaii':'hi','Idaho':'id','Illinois':'il','Indiana':'in','Iowa':'ia','Kansas':'ks','Kentucky':'ky','Louisiana':'la','Maine':'me','Maryland':'md','Massachusetts':'ma','Michigan':'mi','Minnesota':'mn','Mississippi':'ms','Missouri':'mo','Montana':'mt','Nebraska':'ne','Nevada':'nv','New Hampshire':'nh','New Jersey':'nj','New Mexico':'nm','New York':'ny','North Carolina':'nc','North Dakota':'nd','Ohio':'oh','Oklahoma':'ok','Oregon':'or','Pennsylvania':'pa','Rhode Island':'ri','South Carolina':'sc','South Dakota':'sd','Tennessee':'tn','Texas':'tx','Utah':'ut','Vermont':'vt','Virginia':'va','Washington':'wa','West Virginia':'wv','Wisconsin':'wi','Wyoming':'wy','District of Columbia':'dc','Columbia':'dc','Puerto Rico':'pr'}
def court_code(c):
    m = re.search(r'\b([NSEWCM])\.D\. ([A-Z][A-Za-z ]+)', c)
    if m and m.group(2).strip() in ST: return ST[m.group(2).strip()] + m.group(1).lower() + 'd'
    m = re.search(r'\bD\. ([A-Z][A-Za-z ]+)', c)
    if m and m.group(1).strip() in ST: return ST[m.group(1).strip()] + 'd'
    return None
def ia_base(title, court):
    """用 Internet Archive 的 RECAP 鏡像，從案名＋法院找出 PACER 案號（找 PDF 位置用；雲端不會被擋）"""
    code = court_code(court); name = re.sub(r'[^A-Za-z ]', ' ', title.split(' v. ')[-1]).strip()
    if not code or not name: return None
    q = urllib.parse.quote(f'collection:usfederalcourts AND title:({name}) AND identifier:gov.uscourts.{code}.*')
    try: js = json.loads(get(f'https://archive.org/advancedsearch.php?q={q}&fl[]=identifier&fl[]=title&rows=50&output=json'))
    except Exception as e: print('IA', e); return None
    hits = [x['identifier'] for x in js['response']['docs'] if x.get('title', '').lower() == title.lower()]
    return hits

if __name__ == '__main__':
    FAST = '--fast' in sys.argv; cid = sys.argv[1]; cfg = next(c for c in json.load(open(os.path.join(ROOT, 'data_src', 'cases.json'))) if c['id'] == cid)
    d = os.path.join(ROOT, 'raw', cid); os.makedirs(d, exist_ok=True)
    kw = [k.lower() for k in cfg.get('kw', [])]; need = int(cfg.get('need', 2 if len(kw) >= 2 else 1))
    dockets = set(cfg.get('dockets', []))
    for q in (cfg['cl'] if 'cl' in cfg else [' OR '.join(f'"{k}"' for k in kw)]):
        for e in feed(q):
            blob = (e['title'] + ' ' + e['snip']).lower()
            if sum(k in blob for k in kw) >= need and e['docket']: dockets.add(e['docket'])
        time.sleep(2)
    ix = os.path.join(d, '_index.json'); J = json.load(open(ix)) if os.path.exists(ix) else {}
    base = J.get('pdfbase', {}); new = 0; blocked = False; tried = {}; idcache = {}
    def pdftext(u):
        import io, pypdf
        try: raw = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=90).read()
        except Exception: return None
        try: return '\n'.join((pg.extract_text() or '') for pg in pypdf.PdfReader(io.BytesIO(raw)).pages).strip()
        except Exception: return ''
    for dk in sorted(dockets):
        for e in feed(f'docket_id:{dk}'):
            key = e['doc'] or hashlib.sha1(e['url'].encode()).hexdigest()[:8]
            f = os.path.join(d, f'cl_{dk}_{key}.json')
            old = json.load(open(f)) if os.path.exists(f) else None
            if old and (old.get('text') or old.get('tries', 0) >= 3): continue
            p = None
            if FAST:   # 先出目錄：只記案卷清單，全文下一輪補
                if not old: json.dump(dict(e, text='', pdf='', desc='', tries=0), open(f, 'w'), ensure_ascii=False); new += 1
                continue
            if not blocked:
                try: p = page(e['url']); time.sleep(8)
                except Exception as ex: print('文件頁暫時抓不到：', ex); blocked = True
            if p and p['pdf']: base[dk] = p['pdf'].rsplit('.', 3)[0]
            if (not p or not p['text']) and e['doc'] and dk not in base and tried.get(dk, 0) < 6:
                tried[dk] = tried.get(dk, 0) + 1
                if dk not in idcache: idcache[dk] = ia_base(e['title'], e['court']) or []
                ids = idcache[dk]
                for ident in ids:  # 同名案件可能不只一件：用這份文件的 PDF 是否存在來確認
                    u = f"https://storage.courtlistener.com/recap/{ident}/{ident}.{e['doc']}.0.pdf"
                    try: urllib.request.urlopen(urllib.request.Request(u, method='HEAD', headers={'User-Agent': UA}), timeout=30); base[dk] = f'https://storage.courtlistener.com/recap/{ident}/{ident}'; break
                    except Exception: pass
            if (not p or not p['text']) and e['doc'] and dk in base:
                u = f"{base[dk]}.{e['doc']}.0.pdf"; t = pdftext(u)
                if t is not None: p = dict(p or {'desc': ''}, pdf=u, text=t)
            rec = dict(e, **(p or {'text': '', 'pdf': '', 'desc': ''}), tries=(old or {}).get('tries', 0) + (0 if p and p.get('text') else 1))
            json.dump(rec, open(f, 'w'), ensure_ascii=False); new += 0 if old else 1
        time.sleep(.5 if FAST else 2)
    J['pdfbase'] = base
    J.update({'cl_checked': time.strftime('%Y-%m-%d %H:%M'), 'dockets': sorted(dockets)}); json.dump(J, open(ix, 'w'))
    print(cid, 'CourtListener 案卷', sorted(dockets), '新文件', new)
