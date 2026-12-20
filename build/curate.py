"""深度整理（本機）：把 App 裡新增的案件整理成和 c1／c4 一樣的完整版（速覽、歷審索引、基本事實、各審級 IRAC、關係板、時間軸、官方照片）。
雲端沒有語言模型，所以由她的 Mac 執行（launchd：~/Library/LaunchAgents/tw.elaine.cases-curate.plist → build/curate_local.sh → 本檔 run）。

  python3 build/curate.py run            找出「沒有深度整理」或「整理後又有新裁判」的使用者案件 → 叫 Claude Code（headless）整理 → 驗證 → 加密 → 推上網站
  python3 build/curate.py check <id>     驗證 data_src/<id>_story.json：結構、每句引句逐字對上原文（Claude 整理時自己也會跑）
  python3 build/curate.py photo <url> <slug>   下載官方照片、裁成 256×256 → docs/img/people/<slug>.jpg
  python3 build/curate.py ly <姓名>      查立法院開放資料的立法委員官方照片網址

快速版（自動摘錄）仍由雲端 first.yml 先產生；這裡做好後會取代它。所有引句都要逐字出現在裁判原文，否則退回重修。"""
import os, re, sys, json, glob, time, fcntl, shutil, subprocess, urllib.request, urllib.parse, datetime, unicodedata
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'build'))
WORK = os.path.join(ROOT, '_private', 'curate'); os.makedirs(WORK, exist_ok=True)
STATE = os.path.join(WORK, 'state.json')
LOG = os.path.expanduser('~/Library/Logs/cases-curate.log')
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'

def log(*a):
    s = time.strftime('%F %T ') + ' '.join(str(x) for x in a)
    print(s, flush=True)

def sh(cmd, check=True, timeout=900, **kw):
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=timeout, **kw)
    if check and r.returncode: raise RuntimeError(f'{cmd[:3]} 失敗：{(r.stderr or r.stdout)[-800:]}')
    return r

# ── GAS ──
def gas(body):
    u, t = os.environ.get('GAS_URL'), os.environ.get('GAS_TOKEN')
    if not u: return {}
    body = dict(body, t=t)
    for k in range(3):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u, data=json.dumps(body, ensure_ascii=False).encode(), headers={'Content-Type': 'text/plain'}), timeout=60).read())
        except Exception as e:
            if k == 2: log('GAS 失敗', e); return {}
            time.sleep(4)
def prog(i, st, msg): gas({'a': 'prog', 'id': i, 'st': st, 'msg': msg}); log(i, st, msg)

# ── 原文 ──
def load_docs(case):
    """與 parse.build 相同的切法（含截掉頁尾），回傳 [{jid, court, no, date, kind, lv, text}]"""
    import parse
    d = os.path.join(ROOT, 'raw', case); docs = []; seen = set()
    for f in sorted(glob.glob(os.path.join(d, '*.json'))):
        if os.path.basename(f).startswith('_'): continue
        x = json.load(open(f))
        if not isinstance(x, dict): continue
        t = x.get('text') or ''
        if os.path.basename(f).startswith('cl_'):      # 美國 CourtListener 文件：代號和 parse.py 一致；沒有公開全文的不列
            t = t or x.get('snip') or ''
            if len(t) < 80: continue
            sig = (x.get('date'), x.get('doc') or x.get('url'))      # 同一份文件出現在兩個案卷：只算一次（和 parse.py 同樣取第一個）
            if sig in seen: continue
            seen.add(sig); docs.append({'jid': os.path.basename(f)[:-5], 'court': x.get('court', ''), 'no': f"第 {x['doc']} 號文件" if x.get('doc') else '案卷紀錄', 'date': (x.get('date') or '').replace('-', '.'), 'd8': (x.get('date') or '').replace('-', ''), 'kind': (x.get('desc') or '')[:60], 'lv': 1, 'text': t}); continue
        for stop in ('提供自107年6月15日起之檢方書類', '非本院主管法規請至'):
            k = t.find(stop)
            if k > 0: t = t[:k]
        jid = x.get('jid') or os.path.basename(f)[:-5]; p = jid.split(',')   # 手動放入的美國文件（起訴書等）沒有 jid 欄，用檔名
        if len(p) >= 5 and p[4].isdigit():
            t80 = re.sub(r'\s+', '', t[:120]); kind = '判決' if '判決' in t80 else '裁定' if '裁定' in t80 else ''
            docs.append({'jid': jid, 'court': parse.COURT.get(p[0][:3]) or parse.court_of(t, p[0]), 'no': f'{p[1]}年度{p[2]}字第{p[3]}號', 'date': parse.roc(p[4]), 'd8': p[4], 'kind': kind, 'lv': parse.LEVEL(p[0]), 'text': t})
        else:   # 美國：CourtListener／起訴書等
            docs.append({'jid': jid, 'court': x.get('court', ''), 'no': x.get('doc', ''), 'date': str(x.get('date') or ''), 'd8': str(x.get('date') or '').replace('-', ''), 'kind': '', 'lv': 1, 'text': t})
    docs.sort(key=lambda z: (z['d8'], z['lv']))
    return docs

def story_path(case): return os.path.join(ROOT, 'data_src', f'{case}_story.json')

# ── 版面與用字（每件案件一致、一般人看得懂） ──
SKIPK = {'q', 'rq', 'jid', 'jids', 'src', 'url', 'lic', 'credit', 'id', 'node', 'from', 'to', 'kind', 'geo', 'curated', 'photos', 'figs', 'legend', 'aka', 'aka_src'}
STK = ['最新進度', '是否上訴', '誰上訴', '接下來']; STK_US = ['最新進度', '被告狀況', '是否上訴', '接下來']
def style(st, us=False):
    P = []
    def walk(o, p=''):
        if isinstance(o, dict):
            for k, v in o.items():
                if k not in SKIPK: yield from walk(v, f'{p}.{k}')
        elif isinstance(o, list):
            for i, v in enumerate(o): yield from walk(v, f'{p}[{i}]')
        elif isinstance(o, str): yield p.lstrip('.'), o
    for p, t in walk(st):
        z = re.sub(r'(U\.\s?S\.\s?C\.|C\.\s?F\.\s?R\.|Fed\. R\.[^§]*)\s*§+', '', t) if us else t
        m = re.search(r'[→←↑↓⇒➜＝＋①-⑳❶-❿Ⅰ-Ⅻ§‰～／|｜●◆■★※\ue000-\uf8ff]', z)
        if m: P.append(f'{p}：有符號「{m.group()}」，改寫成句子（…{z[max(0, m.start() - 10):m.start() + 12]}…）')
    Q = st.get('quick') or {}
    lim = lambda t, n, w: P.append(f'{w}：{len(t)} 字，最多 {n} 字，分成短句、刪掉細節') if len(t or '') > n else None
    lim(Q.get('one'), 125, 'quick.one'); lim(Q.get('now'), 40, 'quick.now')
    ks = [x.get('k') for x in Q.get('st') or []]; want = STK_US if us else STK
    if ks != want: P.append(f'quick.st 要剛好四行，依序是 {want}')
    for x in Q.get('st') or []: lim(x.get('v'), 75, f'quick.st「{x.get("k")}」')
    if len(Q.get('keys') or []) > 6: P.append('quick.keys 最多 6 個')
    for i, k in enumerate(Q.get('keys') or []):
        lim(k.get('v'), 18, f'quick.keys[{i}].v（只放一個數字、日期或結果；補充放 d）'); lim(k.get('k'), 20, f'quick.keys[{i}].k'); lim(k.get('d'), 28, f'quick.keys[{i}].d')
    for p in Q.get('people') or []:
        if re.search(r'代理人[^人]{1,4}律師|律師、', p.get('role') or ''): P.append(f'quick.people（{p.get("name")}）：律師與代理人放 counsel，不要放 role')
        if p.get('result') and not us and not re.match(r'^(([一二三]|更[一二三四]|上訴|再|兩)審|一、二審|抗告|尚無|還沒有|\d{2,3}\.\d\d\.\d\d)', p['result']): P.append(f'quick.people（{p.get("name")}）.result 開頭要寫審級，例：「一審：…。二審：…。」')
    S = st.get('sections') or []
    if not 5 <= len(S) <= 9: P.append('sections 要 5–8 節，依時間先後敘述')
    for i, s in enumerate(S):
        if not s.get('intro'): P.append(f'sections[{i}]「{s.get("h")}」缺 intro（引言）')
        for j, x in enumerate(s.get('items') or []):
            if not re.match(r'^（[一二三四五六七八九十]+）', x.get('h') or ''): P.append(f'sections[{i}].items[{j}].h 要以（一）（二）…開頭')
            lim(x.get('p'), 260, f'sections[{i}].items[{j}].p')
    for l in (st.get('chart') or {}).get('links') or []: lim(l.get('t'), 22, f'chart.links {l.get("from")}到{l.get("to")} 的 t')
    return P

# ── 驗證 ──
def check(case, quiet=False):
    """回傳問題清單（空＝通過）。引句逐字比對用和 parse.attach_story 一樣的規則（容許空白與全半形差異）。"""
    P = []
    sp = story_path(case)
    if not os.path.exists(sp): return ['沒有 data_src/%s_story.json' % case]
    try: st = json.load(open(sp, encoding='utf-8'))
    except Exception as e: return [f'JSON 格式錯誤：{e}']
    docs = load_docs(case)
    if not docs: return ['raw/%s 沒有任何裁判原文' % case]
    by = {z['jid']: z['text'] for z in docs}
    sq = lambda t: re.sub(r'\s+', '', unicodedata.normalize('NFKC', t))
    flat = {j: sq(t) for j, t in by.items()}
    def hit(q, only=None):
        js = only or list(by)
        for j in js:
            if q in by[j]: return j
        for j in js:
            if sq(q) and sq(q) in flat[j]: return j
    def qchk(o, where, k='q', only=None, need=True):
        q = o.get(k) or ''
        if not q:
            if need: P.append(f'{where}：缺少引句 {k}')
            return
        if len(sq(q)) < 6: P.append(f'{where}：引句太短（至少 6 字）「{q}」')
        j = hit(q, only)
        if not j:
            other = hit(q) if only else None
            P.append(f'{where}：引句對不上{"該審級裁判（在其他裁判找到：" + other + "）" if other else "任何裁判原文"}「{q[:60]}」')
    for k in ('title', 'quick', 'facts', 'instances', 'sections', 'chart', 'timeline'):
        if not st.get(k): P.append(f'缺少 {k}')
    Q = st.get('quick') or {}
    for k in ('one', 'now'):
        if not Q.get(k): P.append(f'quick.{k} 缺少')
    qchk(Q, 'quick.q')
    if len(Q.get('keys') or []) < 3: P.append('quick.keys 至少 3 個關鍵數字／事實')
    for i, k in enumerate(Q.get('keys') or []):
        if not (k.get('k') and k.get('v')): P.append(f'quick.keys[{i}] 要有 k 與 v')
        qchk(k, f'quick.keys[{i}]')
    if not Q.get('people'): P.append('quick.people 缺少')
    for i, p in enumerate(Q.get('people') or []):
        if not (p.get('name') and p.get('role')): P.append(f'quick.people[{i}] 要有 name、role')
        qchk(p, f'quick.people[{i}]（{p.get("name")}）')
    if len(st.get('facts') or []) < 3: P.append('facts 至少 3 段')
    for i, f in enumerate(st.get('facts') or []): qchk(f, f'facts[{i}]')
    for si, s in enumerate(st.get('sections') or []):
        for ii, it in enumerate(s.get('items') or []): qchk(it, f'sections[{si}].items[{ii}]')
    pub_j = [z['jid'] for z in docs if z['kind'] == '判決'] or [z['jid'] for z in docs]
    covered = set()
    for n, ins in enumerate(st.get('instances') or []):
        js = [j for j in ins.get('jids') or [] if j]
        bad = [j for j in js if j not in by]
        if bad: P.append(f'instances[{n}].jids 有不存在的裁判：{bad}')
        js = [j for j in js if j in by]; covered.update(js)
        for k in ('lv', 'head', 'title'):
            if not ins.get(k): P.append(f'instances[{n}].{k} 缺少')
        if js and not ins.get('irac'): P.append(f'instances[{n}] 有公開裁判但沒有 irac')
        for r, ir in enumerate(ins.get('irac') or []):
            for k in ('g', 'i', 'w', 'c', 'why'):
                if not ir.get(k): P.append(f'instances[{n}].irac[{r}].{k} 缺少')
            for wi, w in enumerate(ir.get('why') or []):
                if not (w.get('h') and w.get('t')): P.append(f'instances[{n}].irac[{r}].why[{wi}] 要有 h、t')
                qchk(w, f'instances[{n}].irac[{r}].why[{wi}]', only=js or None)
            for k, m in (('i2' if ir.get('i2') else 'i', 42), ('c2' if ir.get('c2') else 'c', 60), ('w', 8), ('g', 14)):
                if len(ir.get(k) or '') > m: P.append(f'instances[{n}].irac[{r}].{k}：{len(ir[k])} 字，最多 {m} 字')
            qchk(ir, f'instances[{n}].irac[{r}]', only=js or None)   # 每個審級只能引自己的裁判
        if ins.get('rq'): qchk(ins, f'instances[{n}].rq', 'rq', only=js or None)
    miss = [j for j in pub_j if j not in covered]
    if miss: P.append(f'這些公開判決沒有放進任何 instances.jids：{miss}')
    G = st.get('stages') or []
    if len(G) < 2: P.append('stages 至少 2 關（直線上的每一個點）')
    for gi, g in enumerate(G):
        if not (g.get('k') and g.get('res')) or g.get('s') not in ('done', 'now', 'next'): P.append(f'stages[{gi}] 要有 k、res，s 只能是 done／now／next')
        if not g.get('items'): P.append(f'stages[{gi}]（{g.get("k")}）沒有 items')
        for ii, it in enumerate(g.get('items') or []):
            if not (it.get('h') and it.get('p')): P.append(f'stages[{gi}].items[{ii}] 要有 h、p')
            if it.get('q'): qchk(it, f'stages[{gi}].items[{ii}]')
            elif not re.search('未載|未公開|無從|尚無|還沒|沒有公開|查無|本文分析', it.get('p') or ''): P.append(f'stages[{gi}].items[{ii}]：沒有引句，p 要寫明公開裁判未載')
        if g.get('s') == 'done' and re.match('二審|三審|上訴審|更', g.get('k') or '') and not any('哪裡不同' in (it.get('h') or '') for it in g.get('items') or []): P.append(f'stages[{gi}]（{g["k"]}）缺「跟前一審哪裡不同」')
    if sum(g.get('s') == 'now' for g in G) > 1: P.append('stages 的 now 最多一個')
    used = sorted(n for g in G for n in g.get('ins') or [])
    if G and used != list(range(len(st.get('instances') or []))): P.append(f'每個 instances 要剛好歸到一關，現在是 {used}')
    ch = st.get('chart') or {}
    ids = {b.get('id') for b in ch.get('boxes') or []}
    if len(ids) < 3: P.append('chart.boxes 至少 3 個')
    for b in ch.get('boxes') or []:
        if not isinstance(b.get('lane'), int) or not (0 <= b['lane'] < len(ch.get('lanes') or [])): P.append(f'chart.boxes {b.get("id")} 的 lane 不在 lanes 範圍')
        if not b.get('lines'): P.append(f'chart.boxes {b.get("id")} 缺 lines')
        if b.get('parent') and b['parent'] not in ids: P.append(f'chart.boxes {b.get("id")} 的 parent 不存在')
        if b.get('geo') and not st.get('crossborder'): P.append(f'chart.boxes {b.get("id")} 有 geo：只有跨國案件才可填（並在最上層加 "crossborder": true）')
    ns = set()
    for l in ch.get('links') or []:
        if l.get('from') not in ids or l.get('to') not in ids: P.append(f'chart.links {l.get("from")}→{l.get("to")} 指到不存在的 box')
        if l.get('n'): ns.add(l['n'])
    if len(ns) < 3: P.append('chart.links 至少 3 條有編號 n 的步驟（依時間先後）')
    notes = {x.get('n') for x in ch.get('notes') or []}
    if ns - notes: P.append(f'chart.notes 缺少這些步驟的說明：{sorted(ns - notes)}')
    if sorted(ns) != list(range(1, len(ns) + 1)): P.append(f'chart.links 的 n 要從 1 連續編號：{sorted(ns)}')
    for x in ch.get('notes') or []: qchk(x, f'chart.notes[n={x.get("n")}]')
    for pi, p in enumerate(st.get('timeline') or []):
        for ii, it in enumerate(p.get('items') or []):
            if not (it.get('d') and it.get('text')): P.append(f'timeline[{pi}].items[{ii}] 要有 d、text')
            qchk(it, f'timeline[{pi}].items[{ii}]')
    for k, ph in (st.get('photos') or {}).items():
        if not (ph.get('src') and ph.get('credit') and ph.get('url') and ph.get('lic')): P.append(f'photos[{k}] 要有 src、credit、url、lic（授權依據）')
        elif not os.path.exists(os.path.join(ROOT, 'docs', ph['src'])): P.append(f'photos[{k}] 圖檔不存在：docs/{ph["src"]}')
        if k not in {b.get('node') for b in ch.get('boxes') or []}: P.append(f'photos[{k}] 的 key 要等於某個 chart.boxes 的 node')
    P += style(st, us=not any(re.match(r'^[A-Z]{3,4}[MVAPH]?,', j) for j in by))
    if not quiet:
        print('通過 ✅' if not P else f'未通過：{len(P)} 項'); [print(' -', x) for x in P[:80]]
    return P

# ── 照片 ──
def photo(url, slug):
    from PIL import Image
    import io
    if not re.match(r'^[a-z0-9-]{2,60}$', slug): raise SystemExit('slug 只能小寫英數與 -')
    b = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=60).read()
    im = Image.open(io.BytesIO(b)).convert('RGB'); w, h = im.size
    if h > w: s = int(w * 0.86); x = (w - s) // 2; y = int(h * 0.04)   # 直式證件照：取上方臉部
    else: s = int(h * 0.9); x = (w - s) // 2; y = (h - s) // 2
    out = os.path.join(ROOT, 'docs', 'img', 'people', slug + '.jpg'); os.makedirs(os.path.dirname(out), exist_ok=True)
    im.crop((x, y, x + s, y + s)).resize((256, 256), Image.LANCZOS).save(out, quality=86)
    print('已存', out, '→ story.photos 的 src 請填', 'img/people/' + slug + '.jpg', '；請用 Read 打開這張圖確認是本人正臉')

def ly(name):
    """立法院開放資料（ly.govapi.tw 轉發立法院資料開放平臺）：依姓名找最近一屆的官方照片"""
    for term in range(11, 4, -1):
        try:
            j = json.loads(urllib.request.urlopen(urllib.request.Request('https://ly.govapi.tw/v2/legislators/%d/%s' % (term, urllib.parse.quote(name)), headers={'User-Agent': UA}), timeout=30).read())
        except Exception: continue
        d = j.get('data') or {}
        if d.get('照片位址'):
            u = re.sub(r'(?<!:)//+', '/', d['照片位址'])
            print(json.dumps({'屆': term, '姓名': d.get('委員姓名'), '黨籍': d.get('黨籍'), '選區': d.get('選區名稱'), '照片': u,
                              'credit': f'立法院全球資訊網（第{term}屆立法委員{d.get("委員姓名")}官方照片）／裁切',
                              'lic': '立法院網站資料開放宣告：網站刊載之資料與素材以無償、非專屬、得再授權方式提供公眾使用，應註明出處（https://www.ly.gov.tw/Pages/List.aspx?nodeid=10772）'}, ensure_ascii=False)); return
    print('查無此立法委員')

# ── 排程主流程 ──
def sstate():
    try: return json.load(open(STATE))
    except Exception: return {}
def save_state(s): json.dump(s, open(STATE, 'w'), ensure_ascii=False, indent=1)

def find_claude():
    c = [shutil.which('claude')] + glob.glob(os.path.expanduser('~/.local/bin/claude')) + glob.glob(os.path.expanduser('~/.claude/local/claude'))
    c += sorted(glob.glob(os.path.expanduser('~/.vscode/extensions/anthropic.claude-code-*/resources/native-binary/claude')), key=lambda p: [int(x) for x in re.findall(r'\d+', p.split('claude-code-')[1].split('-darwin')[0])])[::-1]
    c += sorted(glob.glob(os.path.expanduser('~/Library/Application Support/Claude/claude-code*/*/claude')))[::-1]
    for p in c:
        if p and os.access(p, os.X_OK): return p

def eta_min(docs): return (max(2, min(8, 2 + sum(len(z['text']) for z in docs) // 150000)) if os.environ.get('GEMINI_API_KEY') else max(4, min(20, 3 + sum(len(z['text']) for z in docs) // 60000)))   # 實測：小案 3–5 分鐘，32 份裁判的刑事案 13 分鐘

def prompt(case, meta, docs, old, problems):
    lst = '\n'.join(f"- {z['jid']}｜{z['court']} {z['no']} {z['kind']}｜{z['date']}｜{len(z['text'])} 字｜raw/{case}/{z['jid'].replace(',', '_')}.json" for z in docs)
    hidden = meta.get('hidden') or []
    import parse
    cm = '\n'.join(f"    - {n}：圖片 {p['src']}｜credit「{p['credit']}／裁切」｜url {p['url']}｜lic {p['lic']}" for n, p in parse.photos_for([z['jid'] for z in docs]).items()) or '    （這個案件沒有）'
    us = meta.get('type') == 'us'
    extra = '' if not us else '''
## 這是美國聯邦案件（以下規定優先於後面的台灣案件規定）
- 範例改讀 data_src/c2_story.json（美國刑事、輝達轉運案）。原文是英文：q／rq 一律照抄英文原文；其餘用繁體中文，人名第一次出現時附英文原名。
- 日期用西元 yyyy.mm.dd。instances 依程序階段分（起訴、審前聲請、法院命令、審判、量刑、上訴…），每筆 jids 用上面的文件代號；沒有公開全文的文件不要引。
- 檢方與原告的指控要寫成「起訴書指控」「原告主張」，未經法院或陪審團認定的關係線用 dash:true。只有文件上寫的程序進度才能寫；看不出來就寫「依現有文件無從確認」。
- 上訴狀態：文件沒有上訴紀錄就寫「現有文件未見上訴紀錄」。
- 現有文件若沒有起訴書／起訴狀全文，案情只能依各書狀與命令中的轉述整理，並註明是誰的說法。
'''
    return f"""你是台灣法律研究助理，要把一個使用者新增追蹤的案件，整理成和本 App 旗艦案例（c1 京華城案、c4 台積電2奈米案、udda61a9e 沈伯洋訴傅崐萁案）同等品質的「深度整理」。工作目錄是 ~/Projects/cases。

## 案件
- 代號：{case}
- 名稱：{meta.get('name', '')}
- 主裁判：{meta.get('main', '')}
- 類型：{'刑事' if re.match(r'^...M', meta.get('main', '')) else '美國聯邦' if meta.get('type') == 'us' else '民事／行政'}
- 公開裁判（全文是 JSON 檔的 text 欄位）：
{lst}
- 歷審清單上尚未公開全文的裁判：{('；'.join(hidden)) or '無'}

{extra}
## 你要做的事
1. 先讀範例，學格式與寫法：data_src/c2_story.json（輝達案，案情敘述 sections 的標準寫法）、data_src/udda61a9e_story.json（民事、單一判決）、data_src/u8ff47ac6_story.json 的 quick（多被告的寫法）、data_src/c4_story.json（刑事、多被告、多審級裁定）。注意：範例只學格式，內容一個字都不能搬。
2. 完整讀完上面每一份裁判全文（長的分段讀，不可只讀開頭）。超過 6 萬字的判決：先用 Grep 找出段落標題（主文、事實、理由、本院之判斷、爭點、據上論斷、附表）定位，主文、犯罪事實／兩造主張、爭點與法院判斷段落都要逐段讀完；程序性裁定（羈押、具保、限制出境、調解筆錄等）可只讀主文與理由要旨，同性質的合併成一筆 instances。
3. 寫出 data_src/{case}_story.json（UTF-8 JSON），結構與範例相同：
   - title：「<案名>（<法院簡稱><案號>）始末及現階段案件進度」
   - quick：one（案情和最新結果，兩三個短句，125 字內）、now（一句話現況，40 字內，例：「已上訴，二審審理中。」）、st（固定四行，陣列 {{k,v}}，k 依序是 最新進度、是否上訴、誰上訴、接下來；美國案件是 最新進度、被告狀況、是否上訴、接下來；每行 v 75 字內）、q、keys（3–6 個：k＝這是什麼、v＝只放一個數字或日期或結果，18 字內、d＝可省略的一句補充，28 字內）、people（每位當事人：name、role（只寫身分，例「被告。簽證會計師」）、counsel（代理人、辯護人、代表人，沒有就省略）、result（「一審：…。二審：…。」）、q。處境完全相同的多名被告，role 與 result 要寫成一模一樣的字，App 會自動合併成一列）
   - facts：基本事實 3–7 段（h、p、q）
   - instances：歷審索引＋各審級 IRAC。每個審級（或同性質一批裁定）一筆：lv（一審／二審／三審／抗告／羈押裁定／法院程序…）、head（這一審的結果，一句話 35 字內，不要重複審級名稱、不要只寫案號；例「黃文烈改判應執行30年、併科罰金5億元」）、title、date、jids（只放這一筆用到的裁判）、what、irac（每個爭點一筆，{{g,i,w,c,pa,pb,why:[{{h,t,q}}],law:[{{n,t}}],eff,q}}，寫法見下面「爭點寫法」；q 是最能代表結論的一句原文）、result、rq。每個審級的引句只能引自己 jids 裡的裁判。所有公開「判決」都要出現在某筆 instances 的 jids。上級審已繫屬但未公開者，可加一筆 jids 為空、irac 為空、what 說明「尚無公開裁判」。
   - 爭點寫法（標準是美國最高法院判決摘要與英國最高法院新聞摘要：一個問題、一句答案、理由逐點並附出處。第一次看的人只讀問題和答案就懂，律師往下讀有完整理由）：
     - g：上位大題，讓爭點有層次。同一個 instance 內歸成 1–5 個大題，4–12 字，依推理順序命名（先前提、再成立、再誰負責、再賠多少或判多重、最後程序），例「財報有沒有不實」「誰要負責」「賠多少」。爭點只有 1–2 個時可以都給同一個大題。同一大題的用字必須完全相同。
     - i：一個中性的問句，35 字內，寫本案的具體人事物，不用「系爭」，不用法律套話。讀者沒讀過判決也看得懂。
     - w：誰的說法被採，6 字內的短標，例「採原告」「採被告」「一部採原告」「不採被告」「撤銷發回」「維持原判」「准許」「駁回」「法院尚未判斷」。
     - c：一句話答案，45 字內，直接回答 i，先給「是、不是、可以、不可以、要、不要」這類結論，再接最關鍵的原因。
     - pa：原告、檢察官或聲請人怎麼說，{{"who","t"}}，t 60 字內；判決沒有記載就給 null。
     - pb：被告、相對人或另一方怎麼說，{{"who","t"}}，t 60 字內；沒有記載或沒有答辯就給 null。上訴審寫上訴人與對造各自的說法。who 寫出是誰，例「呂祥泰、趙永泰」「檢察官」。
     - why：法院的理由，1–4 點，依推理順序。每點 h 是 4–14 字的小標，直接說出理由本身（例「登記存在就要揭露」，不可寫「法律規定」「法院認定」這種空標題）；t 是 1–2 個完整句子，30–90 字，寫明哪件證據或哪個事實導出什麼；q 是支持這一點的原文，連續逐字 10–60 字。
     - law：用到的依據，1–4 個，n 是條文或判決字號（條文寫「證券交易法第20條之1第1項」），t 是它要求什麼，用白話一句，40 字內。裁判沒寫依據就給 []。
     - eff：這個爭點的結果影響了什麼，一句 45 字內（例「因此三人各賠千分之2，而不是全額」）。看不出來就空字串。
     
     示範（臺北地院康友案的一個爭點，寫到這種清楚程度）：
     {{"g":"財報有沒有不實","i":"抵押到底有沒有生效還有爭議，財報就可以不寫嗎？","w":"不採被告","c":"不可以。抵押登記存在而且沒有塗銷，就應該寫進財報。","pa":{{"who":"投保中心","t":"六安華源公司的設備已經設定抵押，財報卻沒有揭露，誤導投資人。"}},"pb":{{"who":"會計師與事務所","t":"這筆抵押依中國法規不生效力，所以沒有揭露的必要。"}},"why":[{{"h":"登記確實存在","t":"法院當庭勘驗中國企業信用資訊系統的網頁影片，再比對授信協議與抵押合同，認定抵押登記存在。","q":"…"}},{{"h":"有爭議更要說明","t":"財報是提供投資判斷的資訊，不是確認法律關係。效力有爭議時，應該一併寫明，讓投資人自己評估。","q":"…"}}],"law":[{{"n":"國際會計準則第16號第74段","t":"設備拿去擔保債務，財報要揭露。"}}],"eff":"三期財報都被認定不實，賠償責任由此展開。"}}
   - stages：每一關各自的整理。使用者在一條直線上點每一個點（偵查、起訴、一審、二審…），只看那一關，所以每一關都要獨立整理。格式 [{{"k","s","date","court","res","items":[{{"h","p","q"}}],"ins":[索引]}}]
     - k：這一關的名稱，2–6 字，依時間先後。依案件實際走過的程序決定：
       台灣刑事：偵查、起訴、一審、二審、三審、更一審…；民事：起訴、一審、二審、三審；行政：原處分、訴願、一審、上訴審、再審；保全程序：聲請、第一次裁定、抗告或再抗告、更一審、更二審；美國刑事：調查、前案起訴、起訴、地方法院審理、判決、上訴。
       已經走過的、正在進行的都要列；下一關還沒到的最多列一關。
     - s："done"（已結束）、"now"（正在進行）、"next"（還沒到）。now 最多一個。案件已結束就全部 done。
     - date：這一關的日期或期間（台灣民國 yyy.mm.dd，美國西元），不知道就空字串。court：哪個機關或法院與案號。
     - res：這一關的結果，一句話，40 字內。還沒有結果就寫目前狀態。
     - items：2–6 點，每點 h 是 6–16 字的具體小標，p 是 50–170 字的完整句子，q 是原文連續逐字的一段（10–60 字）。每一關寫「只屬於這一關」的事：
       · 偵查／調查：怎麼被發現、查到什麼、誰查、搜索羈押、誰到案或在逃。
       · 起訴：誰告誰、罪名或請求權、主張的事實重點、求什麼。美國案寫清楚各罪名；台灣案從裁判中關於起訴的記載整理。
       · 一審：法院認定什麼、判什麼、主要理由、不採哪些抗辯。
       · 二審、三審、更審：一定要有一點小標為「跟前一審哪裡不同」，寫明改了什麼、為什麼改；完全維持就寫維持的理由。其他點寫這一審自己的判斷，不重複前一審的內容。
       · 審理中的關：目前做了哪些裁定、下一步是什麼。還沒到的關：一點即可，說明何時或什麼條件會到。
     - ins：story.instances 中屬於這一關的索引，沒有就 []。每個 instance 只能歸到一關，而且全部都要歸到。羈押、限制出境等裁定歸到作成當時所在的那一關。
     - 同一件事不可在兩關重複寫。
   - sections：完整案情敘述，寫法一律比照四則標準：美國案件看 data_src/c2_story.json（輝達案）、c3_story.json（太子集團），台灣刑事案看 c1_story.json（京華城案）、c4_story.json（台積電案），民事與行政案用輝達案的敘事寫法。動筆前先整份讀完最接近的一則：
     · 依時間先後把故事從頭講到現在，讀者不看判決也能懂：事件怎麼開始、涉及哪些人、做了什麼、怎麼被發現、怎麼告、各審怎麼判、現在到哪。
     · 5–8 節，每節有 h（「一、…」，寫這個案件的具體內容，例「三、前案起訴：約25億美元伺服器轉運」，可加期間；不可只寫「雙方主張」「主要爭點」這種空標題）、intro（一兩句引言，點出這節重點並承接前一節）、items。第一節「一、事件起源」，第二節「二、當事人與相關人」，最後一節「現階段案件進度」。
     · 每節 1–5 點，每點 h 為「（一）…」加具體小標，p 是連貫的完整敘述，60–200 字，一點只講一件事，寫明日期、誰、做了什麼、金額。人名與公司第一次出現時交代身分，之後用同一稱呼。
     · 主張寫「原告主張」「起訴書指控」，法院認定寫「法院認定」。爭點不要條列法條，寫成「被告辯稱…，法院認為…，因為…」。同一件事不重複講。每個 item 都要有 q。
   - chart：關係板。lanes（2–4 個陣營，如「原告方／被告方／查證資料／法院」或「行賄端／收賄端／…」）、boxes（id、lane（整數索引）、row、可選 x 0.5 表同列右側、lines[0]=名稱（被告寫「被告 某某」，原告寫「原告 某某」）、node＝人名或實體名（照片與人物卡用它對應）、kind：person／org／gov／account／doc／place、被告 def:true；可用 parent 把人放進機構框）、links（from、to、t 短標籤；依時間先後編號 n=1,2,3… 連續；主張而未經法院認定的用 dash:true；沒有編號的線＝身分關係）、notes（每個 n 一則：n、date、text、q）。步驟顏色由文字自動判斷（金流／指揮控制／起訴判決／主線），t 與 text 用具體動詞與金額。
   - timeline：依階段分組 [{{t, items:[{{d, text, q}}]}}]，日期用民國 yyy.mm.dd。
   - photos：見下方照片規則；沒有就給 {{}}。
   - 若案件跨國（例如被告或金流在國外），boxes 可加 geo（國名），並在最上層加 "crossborder": true；國內案件不要加。
4. 每寫完一輪就執行：python3 build/curate.py check {case}
   它會列出所有問題（結構缺漏、引句對不上原文、審級引錯裁判）。全部修到「通過 ✅」才算完成。

## 用字與版面（每件案件都要一樣，檢查程式會擋）
- 讀的人是第一次接觸本案的人。每句只講一件事，用完整句子，不用電報體，不用三個以上分號串成一句。
- 引句以外的文字不可出現箭頭、圈碼數字、加號、斜線、波浪號、條號符號、千分符號。寫成字：「甲匯款給乙」「第8條第2項」「7至9月」「千分之2」。美國法典條號可照慣例寫。
- 當事人一律寫姓名，不用他、她代稱（裁判不一定載明性別）。
- 日期寫 112.04.20；金額寫到萬、億並加千分位逗號（1億5,000萬元）。
- 不同爭點不可重複同一段規則；第二次用到時寫「同前一爭點」，只寫不同的地方。
- 關係板的線最多 20 條左右：同一身分的多人先放進同一個機構框，再從框拉一條線，不要每人各拉一條。t 在 22 字內。

## 引句（q、rq）鐵則
- 必須是裁判原文中「連續、逐字」的一段（10–60 字為宜），直接從原文複製，不可改字、不可省略中間、不可合併兩處。原文的全形空白可以省略，其餘照抄。
- 引句要能支持該段的內容；p、text、i/r/a/c 用你自己的話（繁體中文、法律用語、精簡），但每一句事實都必須來自原文。

## 絕不捏造
- 原文沒有的事實不寫：不補背景、不猜動機、不猜結果。原文沒載的就寫「判決未載」「依現有資料無從確認」。
- 上訴狀態一定要寫清楚（quick.st 與該審級 instance 都要，以下編號只是給你看的，不要寫進內容）：①是否已上訴／已確定（依歷審清單是否出現上級審案號；上級審裁判已公開者引其記載）；②上訴人是誰：裁判有載就引原文；尚未公開時，依上訴利益推論（例如一方全部勝訴即無上訴利益，上訴人應為他方；刑事檢察官亦得上訴，雙方皆可能時寫明兩種可能），並標「（本文分析）」；③上級審案號、目前進度；④若已逾上訴期間且無上級審案號，寫「依歷審清單未見上訴紀錄」，不要直接斷定確定。
- 你自己的觀察或推論一律以「（本文分析）」開頭標示，且要能從原文直接看出（例如兩個日期的先後）。
- 不要用網路搜尋案情內容；案情只能來自上列裁判全文。

## 照片規則（人物卡相框）
- 只用官方來源且授權明確可再利用者：
  · 立法委員：執行 python3 build/curate.py ly <姓名>，會給你照片網址、credit、lic（立法院網站資料開放宣告）。
  · 總統府 Flickr（CC BY 2.0）、各級政府網站且其「網站資料開放宣告」明載無償、得再授權者（例：臺北市政府、臺中市政府）：要用 WebFetch 打開該機關的開放宣告頁確認後才可用，lic 寫明宣告內容與網址。
  · 美國聯邦政府文件／新聞稿照片：說明 17 U.S.C. §105 與照片來源。
  · 維基共享資源：只能用下面「已核對授權」清單裡的（已確認是本人、授權允許再利用），不可自行另找。
{cm}
  · 新聞媒體、維基百科其他圖片、社群網站、私人網站的照片一律不可用。
- 下載：python3 build/curate.py photo <圖片網址> <英文小寫-slug>（例 fu-kun-chi），然後用 Read 打開 docs/img/people/<slug>.jpg 確認是本人正臉、裁切合理。
- photos 的 key 必須等於該人 chart.boxes 的 node；內容 {{src:"img/people/<slug>.jpg", credit, url, lic}}。
- 一般民眾、非公眾人物、找不到授權明確官方照片者：不要放照片（App 會用姓氏字卡）。
{('## 這個案件之前已整理過，現在有新裁判\n現有版本：data_src/' + case + '_story.json。請保留仍正確的內容，加入新裁判（新的 instances、timeline、notes、quick.now／people.result 更新），全部重新檢查。') if old else ''}
{('## 上一輪的檢查問題（請修正）\n' + chr(10).join('- ' + p for p in problems[:60])) if problems else ''}

## 限制
- 只能寫 data_src/{case}_story.json 與 docs/img/people/ 下的照片；不要改其他檔案、不要執行 git、不要讀取或輸出任何金鑰檔（~/Library/Kaoshi、_private/gas）。
- 全部完成、check 通過後，最後一行輸出：CURATED {case}
"""

def run_claude(case, meta, docs, old, problems, timeout_s):
    cl = find_claude()
    if not cl: raise RuntimeError('找不到 claude 執行檔')
    pr = prompt(case, meta, docs, old, problems)
    open(os.path.join(WORK, f'{case}.prompt.txt'), 'w').write(pr)
    tools = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebFetch',
             'Bash(python3 build/curate.py check:*)', 'Bash(python3 build/curate.py photo:*)', 'Bash(python3 build/curate.py ly:*)']
    cmd = [cl, '-p', pr, '--output-format', 'json', '--permission-mode', 'acceptEdits', '--allowedTools', *tools,
           '--disallowedTools', 'Bash(git:*)', 'WebSearch']
    log(case, '啟動 Claude Code：', os.path.basename(os.path.dirname(os.path.dirname(cl))) or cl)
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=timeout_s, stdin=subprocess.DEVNULL)
    open(os.path.join(WORK, f'{case}.claude.json'), 'w').write(r.stdout[-200000:] + '\n--stderr--\n' + r.stderr[-20000:])
    try: j = json.loads(r.stdout); res = j.get('result', ''); log(case, 'Claude 結束：', j.get('subtype'), 'turns', j.get('num_turns'), 'cost', j.get('total_cost_usd'))
    except Exception: res = r.stdout[-500:]; log(case, 'Claude 輸出非 JSON', r.returncode, r.stderr[-300:])
    return res

def git_sync():
    sh(['git', 'checkout', '--', 'docs/data', 'data_src'], check=False)
    r = sh(['git', 'pull', '-q', '--rebase', '--autostash', '-X', 'theirs'], check=False, timeout=180)
    if r.returncode: sh(['git', 'rebase', '--abort'], check=False); raise RuntimeError('git pull 失敗：' + r.stderr[-300:])
    sh(['python3', 'build/enc.py', '--dec'])

def publish(case, st):
    sh(['python3', 'build/parse.py', case])
    if not os.environ.get('CURATE_CLOUD'): sh(['python3', 'build/hearing.py', 'run'], check=False, timeout=240)   # 雲端連不到庭期表（擋國外），不空等
    sh(['python3', 'build/db.py'], check=False, timeout=120)
    sh(['python3', 'build/enc.py'])
    files = ['docs/data/hearings.enc', 'docs/data/hearings.enc.sha', 'docs/data/db.enc', 'docs/data/db.enc.sha', f'data_src/{case}_story.json.enc', f'data_src/{case}_story.json.enc.sha', f'docs/data/{case}.enc', f'docs/data/{case}.enc.sha', f'docs/data/{case}_text.enc', f'docs/data/{case}_text.enc.sha']
    files += ['docs/' + p['src'] for p in (st.get('photos') or {}).values()]
    sh(['git', 'add', '--', *[f for f in files if os.path.exists(os.path.join(ROOT, f))]])
    if sh(['git', 'diff', '--cached', '--quiet'], check=False).returncode == 0: log(case, '沒有變化'); return False
    sh(['git', 'commit', '-q', '-m', f'深度整理：{case}\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>'])
    sh(['git', 'checkout', '--', 'docs/data', 'data_src'], check=False)
    for i in range(4):
        r = sh(['git', 'pull', '-q', '--rebase', '--autostash', '-X', 'theirs'], check=False, timeout=180)
        if r.returncode == 0 and sh(['git', 'push', '-q'], check=False, timeout=180).returncode == 0: return True
        sh(['git', 'rebase', '--abort'], check=False); time.sleep(10 * (i + 1))
    raise RuntimeError('git push 失敗')

def plan(S):
    cases = json.load(open(os.path.join(ROOT, 'data_src', 'cases.json')))
    out = []
    for c in cases:
        if not c.get('user'): continue   # 旗艦案例（c1–c4）人工整理，不動
        i = c['id']
        if not os.path.exists(os.path.join(ROOT, 'docs', 'data', i + '.enc')): continue   # 快速版還沒發布：等雲端先做完
        s = S.setdefault(i, {})
        if time.time() < s.get('next', 0): continue
        # 原文：本機沒有或超過 6 小時沒抓 → 抓一次（新裁判也由此發現）
        if time.time() - s.get('fetched', 0) > 6 * 3600 or not os.path.isdir(os.path.join(ROOT, 'raw', i)):
            if c.get('type') == 'us': sh(['python3', 'build/fetch_cl.py', i], check=False, timeout=1200)
            else: sh(['python3', 'build/fetch_tw.py', i, c['main']], check=False, timeout=1200)
            s['fetched'] = time.time()
        docs = load_docs(i)
        if not docs: continue
        have = [z['jid'] for z in docs]
        sp = story_path(i); old = os.path.exists(sp)
        done = (json.load(open(sp)).get('curated') or {}).get('jids', []) if old else []
        if old and not done: done = have   # 手工整理的版本（沒有標記）：視為已涵蓋現有裁判
        if old and set(have) <= set(done): continue
        if old and c.get('type') == 'us':      # 美國案卷天天有小書狀：累積 5 份、或出現起訴書／判決／裁決／意見書才重整
            nw = [z for z in docs if z['jid'] not in set(done)]
            if len(nw) < 5 and not any(re.search(r'INDICTMENT|JUDGMENT IN A|VERDICT|OPINION (AND|&) ORDER|MEMORANDUM OPINION', z['text'][:900].upper()) for z in nw): continue
        out.append((c, docs, old))
    return out

SIG = os.path.join(WORK, 'last_sig.json')
def quiet_skip():
    """每分鐘被叫醒：遠端沒有新提交、App 的案件清單與進度沒變、沒有到期重試、上次完整檢查不到 6 小時 → 不做事"""
    import hashlib
    try:
        head = sh(['git', 'ls-remote', 'origin', 'HEAD'], check=False, timeout=30).stdout.split()[:1]
        L = gas({'a': 'list'})
        sig = hashlib.md5(json.dumps([head, L.get('cases'), {k: v.get('st') for k, v in (L.get('prog') or {}).items()}], sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    except Exception: return False
    S = sstate(); now = time.time()
    due = any(0 < v.get('next', 0) <= now for v in S.values() if isinstance(v, dict))
    try: last = json.load(open(SIG))
    except Exception: last = {}
    if not due and last.get('sig') == sig and now - last.get('at', 0) < 6 * 3600: return True
    json.dump({'sig': sig, 'at': now}, open(SIG, 'w'))
    return False

def run():
    lk = open(os.path.join(WORK, '.lock'), 'w')
    try: fcntl.flock(lk, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError: log('另一個整理正在執行，略過'); return
    try: urllib.request.urlopen('https://api.github.com', timeout=15)
    except Exception: log('沒有網路，略過'); return
    if quiet_skip(): return
    for _ in range(6):      # 整理期間又加了新案件：做完馬上接著做，不等下一個 10 分鐘
        if not batch(): break

def batch(only=None):
    S = sstate(); me = 'cloud' if os.environ.get('CURATE_CLOUD') else 'mac'
    if only:   # first.yml 剛抓好原文、做好快速版：同一台雲端主機直接接著深度整理，不再重抓、不再排隊
        cs = {c['id']: c for c in json.load(open(os.path.join(ROOT, 'data_src', 'cases.json')))}
        todo = [(cs[i], load_docs(i), os.path.exists(story_path(i))) for i in only if i in cs]
        todo = [x for x in todo if x[1]]
    else:
        git_sync()
        sh(['python3', 'build/gas_merge.py'])
        P = gas({'a': 'list'}).get('prog') or {}      # 雲端和本機不重複做同一件：對方一小時內正在做就讓開
        todo = [x for x in plan(S) if not (P.get(x[0]['id'], {}).get('st') == 'cur' and time.time() * 1000 - P[x[0]['id']].get('at', 0) < 3600e3 and S.get(x[0]['id'], {}).get('mine') != me)]; save_state(S)
    for x in todo: S.setdefault(x[0]['id'], {})['mine'] = me
    if not todo: log('沒有待深度整理的案件'); return False
    names = {c['id']: c.get('name', '') for c in gas({'a': 'list'}).get('cases', [])}
    import threading
    from concurrent.futures import ThreadPoolExecutor
    PUB = threading.Lock(); ACTIVE = [len(todo)]
    def one(x):
        c, docs, old = x
        i = c['id']; s = S.setdefault(i, {}); n = eta_min(docs)
        meta = {'name': names.get(i, ''), 'main': c.get('main', ''), 'type': c.get('type')}
        try: meta['hidden'] = [h['desc'] for h in json.load(open(os.path.join(ROOT, 'raw', i, '_index.json')))['his'] if not h.get('jid')]
        except Exception: pass
        prog(i, 'cur', f'深度整理中（約 {n} 分鐘）：正在逐字閱讀 {len(docs)} 份裁判全文，整理速覽、各審 IRAC、關係板與時間軸')
        sp = story_path(i); backup = open(sp).read() if old else None
        t0 = time.time(); problems = []
        try:
            G = bool(os.environ.get('GEMINI_API_KEY'))
            for attempt in range(4 if G else 3):
                if G:
                    import curate_gemini
                    used = curate_gemini.run(i, meta, docs, old, problems, prompt(i, meta, docs, old, []))
                else: run_claude(i, meta, docs, old, problems, timeout_s=3600)
                problems = check(i, quiet=True)
                log(i, f'第 {attempt + 1} 輪檢查：', '通過' if not problems else f'{len(problems)} 項問題 {problems[:3]}')
                if not problems: break
                old = True   # 下一輪在現有檔案上修
                prog(i, 'cur', f'深度整理中（約 {max(3, n // 2)} 分鐘）：校對引句與結構（第 {attempt + 2} 輪）')
            if problems: raise RuntimeError(f'多輪後仍有 {len(problems)} 項問題：{problems[:3]}')
            st = json.load(open(sp, encoding='utf-8'))
            st['curated'] = {'at': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'), 'by': ('Gemini 雲端（' + used + '）') if G else 'Claude Code（本機）', 'jids': [z['jid'] for z in docs]}
            json.dump(st, open(sp, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
            prog(i, 'cur', '深度整理完成，正在加密並發布（約 1–2 分鐘）')
            with PUB: publish(i, st)
            s.update(fails=0, next=0, ok=time.time())
            prog(i, 'cdone', f'深度整理完成（{round((time.time() - t0) / 60)} 分鐘），重新打開案件即可看到完整版')
        except Exception as e:
            log(i, '失敗：', e)
            if backup is not None: open(sp, 'w').write(backup)
            elif os.path.exists(sp): os.rename(sp, os.path.join(WORK, f'{i}_story.failed.json'))
            f = s.get('fails', 0) + 1; s.update(fails=f, next=time.time() + min(6 * 3600, 600 * 2 ** f), err=str(e)[:300])
            prog(i, 'cerr', f'深度整理這次沒完成，{min(360, 10 * 2 ** f)} 分鐘內自動重試；目前先顯示自動摘錄')
        finally:
            with PUB:
                save_state(S)
                ACTIVE[0] -= 1
                if not ACTIVE[0]: sh(['git', 'checkout', '--', 'docs/data', 'data_src'], check=False)   # 最後一件做完才還原工作區

    with ThreadPoolExecutor(max_workers=min(3, len(todo))) as ex: list(ex.map(one, todo))
    return True

if __name__ == '__main__':
    a = sys.argv[1:] or ['run']
    if a[0] == 'check': sys.exit(1 if check(a[1]) else 0)
    elif a[0] == 'photo': photo(a[1], a[2])
    elif a[0] == 'ly': ly(' '.join(a[1:]))
    elif a[0] == 'run': run()
    elif a[0] == 'one': batch(a[1:])
    else: print(__doc__)
