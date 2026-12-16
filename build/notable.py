"""知名案件索引（App 打字就立刻出現的那一層）。每天由 Actions 更新，來源全部公開：
  台灣：中文維基百科的案件條目（分類）→ 條目引用的判決字號 → 到司法院裁判書系統核對、讀抬頭當事人、併歷審清單。
        條目沒寫字號的：用條目裡的人名去查裁判書，抬頭當事人必須也出現在條目裡才收。
  美國：英文維基百科「YYYY in United States case law」等條目 → CourtListener 案卷（案名相符才收）；美國司法部新聞稿標題當別名。
  中英對照：維基百科跨語言連結。照片：只收維基共享資源上授權允許再利用、且是條目本身連到的那個人。
輸出 docs/data/notable.json（加密後發布）。用法：python3 build/notable.py harvest|tw|us|meta|out|all [--daily]"""
import sys, os, re, json, time, html, urllib.request, urllib.parse, urllib.error, concurrent.futures as cf, datetime
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(ROOT, 'build'))
import engine as E
ST = os.environ.get('NOTABLE_STATE') or os.path.join(ROOT, 'raw', '_notable.json'); os.makedirs(os.path.dirname(ST), exist_ok=True)
S = json.load(open(ST)) if os.path.exists(ST) else {}
for k in ('cats', 'pages', 'tw', 'us', 'uspages', 'ext', 'img', 'vt', 'ct', 'cl'): S.setdefault(k, {})
def save(): json.dump(S, open(ST + '.tmp', 'w'), ensure_ascii=False); os.replace(ST + '.tmp', ST)
_last = [0]
def api(host, **p):
    """維基百科 API：不具名客戶端上限每分鐘 10 次，所以每 6.5 秒一次、一次帶多個條目"""
    p.update(format='json', formatversion=2)
    for k in range(8):
        time.sleep(max(0, _last[0] + 6.5 - time.time())); _last[0] = time.time()
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(f'https://{host}/w/api.php', data=urllib.parse.urlencode(p).encode(), headers=E.BOT), timeout=60).read())
        except urllib.error.HTTPError as e:
            if e.code not in (429, 503): raise
            time.sleep(int(e.headers.get('Retry-After') or 20) + 3)
        except OSError: time.sleep(10)
    raise RuntimeError('維基百科暫時無法使用')
ZH, EN = 'zh.wikipedia.org', 'en.wikipedia.org'
Y = datetime.date.today().year
TCAT = ['臺灣司法醜聞', '臺灣政治醜聞', '臺灣貪污犯', '台灣經濟犯', '中華民國貪污罪案', '臺灣金融罪案', '台灣冤案', '台灣被推翻的判決', '臺灣殺人案', '台灣謀殺案', '台灣死刑案件', '臺灣兒童謀殺案', '臺灣兒童性虐待案件', '台灣無期徒刑案件', '台灣罪案',
        '台灣隨機殺人事件', '最高法院檢察署特別偵查組案件', '臺灣偽造文書犯', '臺灣性騷擾罪犯', '台灣謀殺犯', '柯文哲五大弊案', '台灣媒體爭議', '台灣戰後未破謀殺案']
def content(host, titles, store):
    for i in range(0, len(titles), 40):
        cont = {}
        while True:
            r = api(host, action='query', titles='|'.join(titles[i:i + 40]), redirects=1, prop='revisions|redirects|pageimages|pageprops|langlinks|info', rvprop='content', rvslots='main', rdlimit='max', piprop='name', pilicense='free', pilimit='max', ppprop='wikibase_item', lllang='en' if host == ZH else 'zh', lllimit='max', **cont)
            for p in r['query'].get('pages', []):
                o = store.setdefault(p['title'], {}); o['at'] = time.time()
                if p.get('revisions'): o['w'] = p['revisions'][0]['slots']['main']['content']
                if p.get('redirects'): o['r'] = [x['title'] for x in p['redirects']]
                if p.get('pageimage'): o['img'] = p['pageimage']
                if p.get('langlinks'): o['ll'] = p['langlinks'][0]['title']
            cont = r.get('continue')
            if not cont: break
        save(); print('條目', min(i + 40, len(titles)), '/', len(titles), flush=True)
def members(host, c):
    try: return [x['title'] for x in api(host, action='query', list='categorymembers', cmtitle='Category:' + c, cmlimit=500, cmtype='page')['query']['categorymembers'] if ':' not in x['title'] or host == EN]
    except KeyError: return []
def harvest(daily):
    ys = range(Y, Y - 2 if daily else 1994, -1)
    cats = [f'{y}年{s}' for y in ys for s in ('台灣罪案', '台灣案件')] + (TCAT[:6] if daily else TCAT)
    for c in cats: S['cats'][c] = members(ZH, c); print(c, len(S['cats'][c]), flush=True)
    T = {t for m in S['cats'].values() for t in m if ':' not in t}
    recent = {t for c, m in S['cats'].items() if str(Y) in c or str(Y - 1) in c for t in m}
    content(ZH, sorted(t for t in T if t not in S['pages'] or (daily and t in recent)), S['pages'])
# ── 台灣 ──
NO = re.compile(r'(\d{2,3})\s*年度?\s*([一-鿿]{1,6}(?:[（(][一-鿿][)）])?[一-鿿]?)\s*字\s*第\s*(\d{1,6})\s*號')
CT = re.compile(r'(最高行政法院|最高法院|智慧財產及商業法院|智慧財產法院|臺北高等行政法院|台北高等行政法院|[臺台]中高等行政法院|高雄高等行政法院|[臺台]灣高等法院(?:[臺台]中|[臺台]南|高雄|花蓮)?(?:分院)?|[臺台]灣[一-鿿]{2}地方法院|[一-鿿]{2}地方法院|[臺台]北地院|[一-鿿]{2}地院)')
def plain(w):
    w = re.sub(r'<!--.*?-->', '', w, flags=re.S); w = re.sub(r'\[\[(?:[^|\]]*\|)?([^\]]*)\]\]', r'\1', w); return re.sub(r"'''?|<[^>]+>", '', w)
def cited(w):
    """條目引用的判決字號（附前面最近的法院名）"""
    t = plain(w); out = {}
    for m in NO.finditer(t):
        c = CT.findall(t[max(0, m.start() - 24):m.start()])
        k = (m.group(1), m.group(2).replace('（', '(').replace('）', ')'), m.group(3)); out.setdefault(k, {'c': '', 'n': 0}); out[k]['n'] += 1
        if c and not out[k]['c']: out[k]['c'] = c[-1]
    return out
def same_court(c, title):
    a = E.norm(c).replace('地院', '地方法院').replace('台灣', ''); b = E.norm(title).replace('台灣', ''); return a[:4] in b or (a in b)
def from_card(c, how):
    return {'how': how, 'p': c['p'][:12], 'np': c['np'], 'y': c['y'], 'st': c['st'], 'main': c['main'], 'court': c['court'], 'no': c['no'], 'cause': c['cause'], 'dk': c['dk'], 'nd': c['nd'], 'plain': c['t']}
def arts(t, w):
    """條目內文提到的人（用來核對抬頭當事人）"""
    x = E.norm(plain(w)); return lambda n: len(n) >= 2 and '○' not in n and x.count(E.norm(n)) >= 2
def resolve_tw(t):
    o = S['pages'][t]; w = o.get('w', ''); cs = cited(w); said = arts(t, w); person = bool(re.search(r'\{\{\s*(?:Infobox|信息框)[\s_]*(?:person|人物|政治人物|officeholder|罪犯|criminal|藝人|艺人)|出生日期|birth_date|\|\s*出生', w, re.I)) and not re.search(r'[案件]$', t)
    best = None
    for (y, wd, n), v in sorted(cs.items(), key=lambda kv: (-('聲' not in kv[0][1] and '抗' not in kv[0][1]), -bool(kv[1]['c']), -kv[1]['n']))[:4]:
        its = E.J.search(no={'jud_year': y, 'jud_case': wd, 'jud_no': n}, pages=1)['items']
        if v['c']: its = [x for x in its if same_court(v['c'], x['title'])]
        for cl in E.cluster(its, top=1 if v['c'] else 3):
            c = E.card(cl)
            if not c: continue
            hit = [p['name'] for p in c['p'] if said(p['name'])]
            if not hit and not v['c']: continue         # 沒寫法院又對不上人：不收
            if person and not any(E.norm(t.split(' ')[0]) in E.norm(p['name']) for p in c['p']): continue
            s = c['w'] + 3 * len(hit)
            if not best or s > best[0]: best = (s, c, hit)
        if best and best[2] and v['c']: break
    if best: return dict(from_card(best[1], 'cited'), hit=best[2])
    # 條目沒寫字號：用條目名／轉址裡的人名查，抬頭當事人要出現在條目裡，而且案發年份不能晚於裁判太多
    yrs = [int(x) for x in re.findall(r'(19\d\d|20\d\d)年', w)]; y0 = min([y for y in yrs if y > 1990] or [0])
    if yrs and max(yrs) < 1997: return None
    nm = [x for x in [t] + (o.get('r') or []) if re.match(r'^[一-鿿]{2,4}$', re.sub(r'\s*\(.*\)$', '', x)) and x[0] in E.SURW and not re.search(r'[案件]$', x)]
    inf = re.findall(r'\|\s*(?:被告|凶手|兇手|疑犯|嫌犯|犯人|主嫌|perpetrators?|accused|convicted|被定罪[^=\n]{0,4}|嫌疑人)\s*=\s*([^\n]+)', plain(w))
    for x in inf: nm += [n for n in re.findall(r'[一-鿿]{2,4}', x) if n[0] in E.SURW and len(n) in (3, 2)][:3]
    if not person: nm += [n for n, _ in E.people_in([s for s in re.split(r'[。\n]', plain(w)) if re.search(r'被告|判|起訴|涉嫌|兇手|主嫌', s)][:60], 4)]
    nm = list(dict.fromkeys(re.sub(r'\s*\(.*\)$', '', n) for n in nm))[:4]; pool = {}; by = {}
    for n in nm:
        for x in E.J.search(E.role_kw(n), pages=2)['items']: pool[x['jid']] = x; by.setdefault(E.key(x['jid']), set()).add(n)
    if not pool: return None
    for cl in E.cluster(list(pool.values()), top=3, boost=lambda g: 2 * len(by[E.key(g[0]['jid'])])):
        c = E.card(cl, want=nm)
        if not c or not c['hit'] or c['main'].split(',')[0][3:4] != 'M': continue     # 沒有字號佐證時只收刑事案（民事容易是無關糾紛）
        yy = int(c['y'][:4]); cause = re.sub(r'(違反|條例|法|等|案|罪)', '', c['cause'])[:2]
        if y0 and yy < y0 - 1: continue
        if c['w'] < 12: continue
        hit = [p['name'] for p in c['p'] if said(p['name'])]
        if hit and (cause in plain(w) or len(hit) >= 2): return dict(from_card(c, 'name'), hit=hit)
def tw(daily):
    todo = [t for t, o in S['pages'].items() if o.get('w') and (t not in S['tw'] or (S['tw'][t] is None and daily and any(str(y) in c for c, m in S['cats'].items() if t in m for y in (Y, Y - 1))))]
    SK = re.compile(r'(選舉|運動|遊行|列表|爭議$|亂象|現象|白色恐怖|匪諜|工作委員會|共諜|二二八|影業|電視台?$|新聞台$)'); todo = [t for t in todo if not SK.search(t)]
    todo.sort(key=lambda t: -bool(cited(S['pages'][t]['w'])) - bool(re.search(r'(201\d|202\d)年', S['pages'][t]['w'][:3000])))
    # 近兩年仍在審理的：每天重查歷審
    if daily: todo += [t for t, r in S['tw'].items() if r and r['y'][-4:] >= str(Y - 1) and time.time() - r.get('at', 0) > 3 * 86400][:60]
    print('待核對', len(todo), flush=True); n = 0
    def one(t):
        try: r = resolve_tw(t)
        except Exception as e: print('略過', t, repr(e)[:100]); return
        if r: r['at'] = time.time()
        if r or not S['tw'].get(t): S['tw'][t] = r
        return r
    with cf.ThreadPoolExecutor(4) as ex:
        for t, r in zip(todo, ex.map(one, todo)):
            n += 1
            if r: print(n, t, '→', r['court'], r['no'], r['how'], r.get('hit', [])[:3], flush=True)
            if n % 20 == 0: save()
    save(); print('台灣可用', sum(bool(x) for x in S['tw'].values()))
# ── 美國 ──
def cl_feed(q, order='score desc'):
    import fetch_cl as F
    s = F.get('https://www.courtlistener.com/feed/search/?' + urllib.parse.urlencode({'type': 'r', 'q': q, 'order_by': order}), 2); time.sleep(1.2); by = {}
    for e in re.findall(r'<entry>(.*?)</entry>', s, re.S):
        m = re.search(r'/docket/(\d+)/', re.search(r'<link href="([^"]+)"', e).group(1))
        if not m: continue
        d = re.search(r'<published>(.*?)</published>', e); d = d.group(1)[:10] if d else ''
        o = by.setdefault(m.group(1), {'k': m.group(1), 't': F.txt(re.search(r'<title>(.*?)</title>', e, re.S).group(1)), 'c': F.txt((re.search(r'<name>(.*?)</name>', e, re.S) or [0, ''])[1]), 'd': d, 'n_': 0}); o['n_'] += 1; o['d'] = max(o['d'], d)
    return list(by.values())
W = lambda s: {x for x in re.findall(r'[a-z0-9]{2,}', (s or '').lower()) if x not in ('inc', 'llc', 'corp', 'co', 'ltd', 'the', 'of', 'et', 'al', 'us', 'united', 'states', 'america', 'and', 'in', 're', 'prosecution', 'indictment', 'against', 'federal', 'case', 'trial', 'company', 'corporation', 'lp')}
def harvest_us(daily):
    cats = [f'{y} in United States case law' for y in range(Y, Y - 2 if daily else 2016, -1)] + ([] if daily else ['United States antitrust case law', 'Legal cases related to cryptocurrency', 'United States District Court for the Southern District of New York cases', 'United States District Court for the Eastern District of New York cases', 'United States District Court for the Northern District of California cases', 'United States District Court for the District of Columbia cases', 'Artificial intelligence and copyright law', 'Apple Inc. litigation', 'Google litigation', 'Cryptocurrency scams', 'American people convicted of fraud'])
    T = []
    for c in cats: m = members(EN, c); print(c, len(m), flush=True); T += m
    T = sorted({t for t in T if re.search(r' v\. |prosecution|indictment|litigation|trial|case|scandal', t, re.I) and not re.search(r'^(List|Category|Template)', t)})
    print('美國條目', len(T)); content(EN, [t for t in T if t not in S['uspages']], S['uspages'])
THING = re.compile(r'\b(i?phones?|cellphone|cellular|devices?|premises|accounts?|e-?mail|information associated|search (of|warrant)|real property|vehicle|parcel|contents of|located at|currency|funds|assets|computer|residence|lexus|one|two|three|four|approximately|more or less)\b|@|\$[\d,]|\d{3}-\d{4}', re.I)
def okd(name, d):
    """案卷真的是條目講的那件：不是搜索票、扣押物、破產案，案名也不能多出一大串不相干的字"""
    w, t = W(name), W(d['t'])
    if THING.search(d['t']) and not THING.search(name): return False
    if 'Bankr' in d['c'] and not re.match(r'in re', name, re.I): return False
    if ' v. ' in name and not re.search(r' v\.? ', d['t']): return False
    return w <= t and len(t - w) <= max(4, 2 * len(w))
def resolve_us(t):
    o = S['uspages'][t]; w = o.get('w', ''); full = re.search(r"\|\s*(?:name|fullname|full_name|court_case)\s*=\s*([^\n|]+ v\.? [^\n|]+)", plain(w)); name = t if ' v. ' in t else (full.group(1).strip() if full else '')
    if not name:
        m = re.search(r"United States (?:of America )?v\. ([A-Z][\w\-. ']{2,30})", plain(w)); name = 'United States v. ' + m.group(1).strip() if m else ''
    if not name: return None
    name = re.sub(r'\s*\([^)]*\)$|, et al\.?.*', '', name); want = W(name)
    if not want: return None
    ds = [d for d in cl_feed('caseName:(' + re.sub(r'[^\w\s]', ' ', re.sub(r'\bv\b\.?|United States( of America)?|\bet al\b', ' ', name)) + ')')]
    ids = set(re.findall(r'courtlistener\.com/docket/(\d+)', w))
    ds = [d for d in ds if d['k'] in ids or okd(name, d)]
    good = [d for d in ds if d['k'] in ids or (want <= W(d['t']) and ('United States' not in name or d['t'].lower().startswith('united states') or ' v. united states' in d['t'].lower()))]
    if not good: return None
    good.sort(key=lambda d: (d['k'] not in ids, 'Bankr' in d['c'], -d['n_']))
    return {'name': name, 'p': [{'role': '', 'name': x.strip()} for x in good[0]['t'].split(' v. ')][:4], 'dk': good[:6], 'court': good[0]['c'], 'st': '最近文件 ' + max(d['d'] for d in good), 'how': 'link' if good[0]['k'] in ids else 'name'}
def us(daily):
    todo = [t for t, o in S['uspages'].items() if o.get('w') and t not in S['us']]; print('美國待核對', len(todo), flush=True)
    for i, t in enumerate(todo):
        try: S['us'][t] = resolve_us(t)
        except Exception as e: print('略過', t, repr(e)[:80]); continue
        if S['us'][t]: print(i, t, '→', S['us'][t]['dk'][0]['t'], S['us'][t]['court'], flush=True)
        if i % 10 == 0: save()
    save()
# ── 簡介與照片 ──
LIC = re.compile(r'^(cc0|cc[ -]by([ -]sa)?[ -][\d.]+|public domain|pd|attribution|gfdl|ogdl|政府資料開放)', re.I)
def meta(daily):
    # 條目名一律換成台灣用字
    tt = [t for t in [S['uspages'][u].get('ll') for u, r in S['us'].items() if r] + [t for t, r in S['tw'].items() if r] if t and t not in S['vt']]
    for i in range(0, len(tt), 45):
        for p in api(ZH, action='query', titles='|'.join(tt[i:i + 45]), prop='info', inprop='varianttitles')['query']['pages']: S['vt'][p['title']] = (p.get('varianttitles') or {}).get('zh-tw') or p['title']
        save()
    live = [t for t, r in S['tw'].items() if r and t not in S['ext']]
    for i in range(0, len(live), 20):
        r = api(ZH, action='query', titles='|'.join(live[i:i + 20]), prop='extracts', exintro=1, explaintext=1, exsentences=3, exlimit=20, variant='zh-tw', converttitles=1)
        conv = {x['to']: x['from'] for x in r['query'].get('converted', [])}
        for p in r['query']['pages']: S['ext'][conv.get(p['title'], p['title'])] = re.sub(r'\s+', ' ', p.get('extract') or '')[:260]
        save()
    usl = [t for t, r in S['us'].items() if r and t not in S['ext']]
    for i in range(0, len(usl), 20):
        for p in api(EN, action='query', titles='|'.join(usl[i:i + 20]), prop='extracts', exintro=1, explaintext=1, exsentences=2, exlimit=20)['query']['pages']: S['ext'][p['title']] = re.sub(r'\s+', ' ', p.get('extract') or '')[:260]
        save()
    # 人物照片：當事人姓名要正好是條目裡的內部連結（[[姓名]]），再取那個人條目的主圖
    need = {}
    for t, r in S['tw'].items():
        if not r: continue
        L = {re.sub(r'\s*\(.*\)$', '', x): x for x in re.findall(r'\[\[([^|\]#]+)', S['pages'][t]['w'])}; L[re.sub(r'\s*\(.*\)$', '', t)] = t
        for p in r['p'][:8]:
            if p['name'] in L: need.setdefault(L[p['name']], set()).add(t)
    todo = [n for n in need if n not in S['img']]
    print('照片候選', len(todo), flush=True)
    for i in range(0, len(todo), 45):
        r = api(ZH, action='query', titles='|'.join(todo[i:i + 45]), redirects=1, prop='pageimages|pageprops', piprop='name', pilicense='free', pilimit='max', ppprop='wikibase_item')
        back = {x['to']: x['from'] for x in r['query'].get('redirects', [])}; files = {}
        for p in r['query']['pages']:
            n = back.get(p['title'], p['title']); S['img'].setdefault(n, None)
            # 轉址到案件條目（不是本人條目）就不用那張圖
            if p['title'] != n and re.search(r'[案件故]$', p['title']): continue
            if p.get('pageimage') and not re.search(r'(signature|logo|svg|badge|emblem|map)', p['pageimage'], re.I): files['File:' + p['pageimage'].replace('_', ' ')] = n
        fl = list(files)
        for j in range(0, len(fl), 40):
            q = api('commons.wikimedia.org', action='query', titles='|'.join(fl[j:j + 40]), prop='imageinfo', iiprop='url|extmetadata', iiurlwidth=250, iiextmetadatafilter='LicenseShortName|Artist|LicenseUrl')
            for p in q['query']['pages']:
                ii = (p.get('imageinfo') or [None])[0]; n = files.get(p['title'])
                if not ii or not n: continue
                m = {k: E.txt(str(v.get('value', ''))) for k, v in ii['extmetadata'].items()}; lic = m.get('LicenseShortName', '')
                if LIC.search(lic): S['img'][n] = {'src': ii['thumburl'].split('?')[0], 'lic': lic, 'by': m.get('Artist', '')[:60], 'url': ii['descriptionurl']}
        save()
    print('照片', sum(bool(x) for x in S['img'].values()))
def lead(x):
    x = re.sub(r'^[^，。]{0,60}?(?:（[^）]*）)?[，,]?\s*(?:是|為|係|指)', '', x, count=1) if re.match(r'^[^，。]{0,60}(是|為|係|指)', x) else x
    return re.split(r'(?<=。)', x)[0][:90]
# ── 重大案件索引：法院用字別標出來的大案（矚、金重訴、商訴、國審重訴、選訴、民營訴、智重訴…），近八年 ──
BIGW = ('矚訴', '矚重訴', '矚易', '矚上訴', '矚上重訴', '矚上易', '金重訴', '金上重訴', '商訴', '國審重訴', '國審訴', '民營訴', '民營上', '智重訴', '選訴', '囑訴', '囑重訴', '國貿', '重訴')
def court(daily, mins=float(os.environ.get('COURT_MIN', 150))):
    """逐年、逐字別列出案號 → 查歷審 → 讀抬頭當事人。每天只補新的；慢慢來（同時 3 件），時間到就存檔，隔天接著做。"""
    t0 = time.time(); R0 = Y - 1911; todo = {}; have = {k for r in S['ct'].values() if r for k in [d['k'] for d in r['dk']]}
    for y in range(R0, R0 - (2 if daily and S['cl'] else 8), -1):
        for w in BIGW:
            if f'{y}{w}' in S['cl'] and y < R0 - 1: L = S['cl'][f'{y}{w}']
            else:
                try: its = E.J.search(no={'jud_year': str(y), 'jud_case': w, 'jud_no': ''}, sys_='M' if w == '重訴' else '', pages=25)['items']
                except Exception as e: print('略過', y, w, repr(e)[:60]); continue
                by = {}
                for x in its:
                    if x['jid'].split(',')[2] == w: by.setdefault(E.key(x['jid']), []).append({a: x[a] for a in ('jid', 'title', 'date', 'cause', 'kb')})
                L = S['cl'][f'{y}{w}'] = {k: g[:6] for k, g in by.items()}; time.sleep(.4)
            for k, g in L.items():
                r = S['ct'].get(k); new = max(E.d8(x['jid']) for x in g)
                if k not in have and (r is None and k not in S['ct'] or r and r.get('d', '') < new) or r and r.get('d', '') < new: todo[k] = g
        save()
    print('重大案件待整理', len(todo), '已有', sum(bool(x) for x in S['ct'].values()), flush=True); n = 0
    def one(k):
        if time.time() - t0 > mins * 60 or k in have: return
        g = [dict(x, snip='') for x in todo[k]]
        try: c = E.card(E.cluster(g, top=1)[0])
        except Exception as e: print('略過', repr(e)[:80]); return
        P = [p for p in (c or {}).get('p', []) if '○' not in p['name'] and not re.search(r'[A-Z]{0,2}\d{5,}|^代號|^[A-Z]男|^[A-Z]女', p['name'])]
        if not P: S['ct'][k] = None; return
        S['ct'][k] = dict(t=c['t'], p=[[p['role'], p['name']] for p in P[:8]], al=[x for x in c['al'] if '○' not in x and x not in [p['name'] for p in P[:8]]][:40], np=c['np'], y=c['y'], st=c['st'], main=c['main'], court=c['court'], no=c['no'], cause=c['cause'], tier=c['tier'], nd=c['nd'], dk=c['dk'][:40], d=max(E.d8(x['jid']) for x in g)); have.update(d['k'] for d in c['dk'])
    with cf.ThreadPoolExecutor(3) as ex:
        for _ in ex.map(one, sorted(todo, key=lambda k: (-int(k.split(',')[1]), k))):
            n += 1
            if n % 50 == 0: save(); print(n, sum(bool(x) for x in S['ct'].values()), round((time.time() - t0) / 60), '分', flush=True)
    save()
def out_court(known):
    L = []; seen = set(known)
    for k, r in sorted(S['ct'].items(), key=lambda kv: -len((kv[1] or {}).get('dk', []))):
        ks = {k} | {d['k'] for d in r['dk'] if d['k']} if r else set()
        if not r or ks & seen: continue
        seen |= ks; L.append({'type': 'tw', 'id': 'k:' + r['main'], 't': r['t'], **{a: r[a] for a in ('p', 'al', 'np', 'y', 'st', 'main', 'court', 'no', 'cause', 'tier', 'nd')}, 'dk': [[d['c'], d['n'], d['k'], d['n_'], d['d']] for d in r['dk']], 'j': 1})
    f = os.path.join(ROOT, 'docs', 'data', 'major.json'); json.dump({'at': time.strftime('%Y-%m-%d'), 'L': L}, open(f, 'w'), ensure_ascii=False, separators=(',', ':')); print('重大案件索引', len(L), '件', os.path.getsize(f) // 1024, 'KB')
def out():
    L = []; seen = {}
    for t, r in S['tw'].items():
        if not r: continue
        o = S['pages'][t]; img = {}
        L_ = {re.sub(r'\s*\(.*\)$', '', x): x for x in re.findall(r'\[\[([^|\]#]+)', o['w'])}; L_[re.sub(r'\s*\(.*\)$', '', t)] = t
        for p in r['p'][:8]:
            im = S['img'].get(L_.get(p['name'], ''))
            if im: img[p['name']] = im
        iscase = bool(re.search(r'[案件故罪訟]$|事故|醜聞|風波|遺囑|事件', t)); per = re.sub(r'\s*\(.*\)$', '', S['vt'].get(t, t))
        al = [x for x in (o.get('r') or []) if len(x) <= 24][:14]; ext = S['ext'].get(t, '')
        e = {'type': 'tw', 'id': 'w:' + t, 't': re.sub(r'^(19|20)\d\d年(?=.{4})', '', per) if iscase else r['plain'], 'a': al + [per] + ([t] if t != per else []), 'd': lead(ext) if iscase else '', 'p': [[p['role'], p['name']] for p in r['p'][:8]], 'np': r['np'], 'y': r['y'], 'st': r['st'], 'main': r['main'], 'court': r['court'], 'no': r['no'], 'cause': r['cause'], 'dk': [[d['c'], d['n'], d['k'], d['n_'], d['d']] for d in r['dk']][:60], 'nd': r['nd'], 'img': img, 'u': 'https://zh.wikipedia.org/wiki/' + urllib.parse.quote(t.replace(' ', '_')), 'z': len(o['w']) // 1000}
        e['hit'] = (r.get('hit') or [])[:3]
        if not iscase: e['t'] = E.plain_name([p for p in r['p'] if E.okname(p['name'])], r['cause'], r['main'].split(',')[0][3:4] == 'M')
        k = E.key(r['main']); ks = {k} | {d['k'] for d in r['dk'] if d['k']}
        dup = next((x for kk in ks for x in [seen.get(kk)] if x), None)
        if dup:      # 同一案件有多個條目：案件條目優先，其餘變成別名
            a, b = (e, dup) if iscase and not dup['_c'] else (dup, e)
            a['a'] = list(dict.fromkeys(a['a'] + b['a'] + ([b['t']] if b.get('_c', iscase) else [])))[:24]; a['img'] = {**b['img'], **a['img']}; a['z'] = max(a['z'], b['z'])
            if a is e: e['_c'] = iscase; L[L.index(dup)] = e; dup = e
            for kk in ks: seen[kk] = a
            continue
        e['_c'] = iscase; L.append(e)
        for kk in ks: seen[kk] = e
    for t, r in S['us'].items():
        if not r: continue
        o = S['uspages'][t]; zh = S['vt'].get(o.get('ll') or '', o.get('ll') or ''); wid = set(re.findall(r'courtlistener\.com/docket/(\d+)', o.get('w', '')))
        dk_ = [d for d in r['dk'] if d['k'] in wid or okd(r['name'], d)]
        if not dk_: continue
        r = dict(r, dk=dk_, court=dk_[0]['c'], st='最近文件 ' + max(d['d'] for d in dk_), p=[{'role': '', 'name': x.strip()} for x in re.split(r' v\.? ', dk_[0]['t'])][:4])
        L.append({'type': 'us', 'id': 'e:' + t, 't': zh or t, 'a': ([t] if zh else []) + [r['name']] + [x for x in (o.get('r') or []) if len(x) < 60 and not re.match(r'(User|Draft|Wikipedia|Talk):', x)][:10], 'd': S['ext'].get(t, '')[:200], 'p': [['', p['name']] for p in r['p']], 'np': len(r['p']), 'y': '', 'st': r['st'], 'court': r['court'], 'no': '', 'main': '', 'dk': [[d['c'], d['t'], d['k'], d['n_'], d['d']] for d in r['dk']], 'nd': sum(d['n_'] for d in r['dk']), 'img': {}, 'u': 'https://en.wikipedia.org/wiki/' + urllib.parse.quote(t.replace(' ', '_')), 'z': len(o['w']) // 1000})
    for e in L:
        c = e.pop('_c', None)
        if c or (c is None and e['type'] == 'us'): e['c'] = 1      # 條目本身就是案件（不是人物或團體）：App 才能直接認定
        if e['type'] == 'tw': e['p'] = [x for x in e['p'] if E.okname(x[1])]; e['np'] = max(len(e['p']), e['np'] if len(e['p']) >= 8 else 0)
    if S['ct']: out_court({d[2] for e in L if e['type'] == 'tw' for d in e['dk'] if d[2]})
    json.dump({'at': time.strftime('%Y-%m-%d'), 'L': L}, open(os.path.join(ROOT, 'docs', 'data', 'notable.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    print('索引', len(L), '件；台灣', sum(e['type'] == 'tw' for e in L), '美國', sum(e['type'] == 'us' for e in L), '有照片', sum(bool(e['img']) for e in L), os.path.getsize(os.path.join(ROOT, 'docs', 'data', 'notable.json')) // 1024, 'KB')
if __name__ == '__main__':
    d = '--daily' in sys.argv; a = [x for x in sys.argv[1:] if x[0] != '-'] or ['all']
    for s in (['harvest', 'harvest_us', 'us', 'tw', 'meta', 'court', 'out'] if a[0] == 'all' else a): print('==', s, flush=True); {'harvest': harvest, 'tw': tw, 'harvest_us': harvest_us, 'us': us, 'meta': meta, 'court': court}[s](d) if s != 'out' else out()
