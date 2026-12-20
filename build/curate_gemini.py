"""雲端深度整理的語言模型：Google Gemini API（免費額度，金鑰在 GitHub secret GEMINI_API_KEY）。
不需要她的 Mac、不用 Claude 額度。curate.py 在設了 GEMINI_API_KEY 時改叫這裡。

一次把「整理規則＋範例＋全部裁判全文」送進去（Gemini 可讀百萬 token），要它直接回 story.json；
檢查不通過時把現有 JSON 與問題清單送回去修，最多 4 輪（書 p.453：失敗重試有上限）。
案件太大時先「每份裁判各自摘要重點與可引的原文」（map），再整併（reduce）（書 p.513、p.562）。"""
import os, re, json, time, urllib.request, urllib.error

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = 'https://generativelanguage.googleapis.com/v1beta'
KEY = lambda: os.environ['GEMINI_API_KEY']
BIG = 70_000           # 全文超過這麼多字就先 map 再 reduce（免費層每分鐘輸入有上限）
PREFER = [r'gemini-[\d.]+-pro(?!.*(tts|image|vision|embed|audio|live))', r'gemini-[\d.]+-flash(?!-lite)(?!.*(tts|image|vision|embed|audio|live))', r'gemini-[\d.]+-flash-lite']

def log(*a): print(time.strftime('%F %T'), '[gemini]', *a, flush=True)

ORDER = ['gemini-4-helium', 'gemini-helium', 'gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-flash-latest', 'gemini-3.5-flash', 'gemini-3.5-flash-lite']
_M = []
def models():
    """免費額度能用、品質由高到低（2026-12-21 實測：Pro 系列免費額度為 0）。清單外的新 Flash 版本自動排在後面"""
    if _M: return _M
    try:
        d = json.loads(urllib.request.urlopen(f'{API}/models?pageSize=200&key={KEY()}', timeout=60).read())
        have = [m['name'].split('/')[-1] for m in d.get('models', []) if 'generateContent' in m.get('supportedGenerationMethods', [])]
    except Exception: have = ORDER
    env = [x for x in os.environ.get('GEMINI_MODELS', '').split(',') if x]
    _M.extend([m for m in (env or ORDER) if m in have] + [m for m in have if re.fullmatch(r'gemini-[\d.]+-flash', m) and m not in ORDER and not env])
    return _M

BAD = set()   # 這次執行中已經用完今日額度的模型
import threading
TPM = 200_000                 # 每個模型每分鐘輸入 token（免費層上限之內）
USE = {}; LK = threading.Lock()
est = lambda s: int(len(s) * 0.78) + 600     # 中文約每字 0.75 token（實測 15 萬字＝11.3 萬 token）
def take(n):
    """挑一個這一分鐘還有額度的模型（品質高的優先）；都滿了就等"""
    while True:
        with LK:
            now = time.time(); best = None
            for m in [x for x in models() if x not in BAD]:
                w = [(s, k) for s, k in USE.get(m, []) if now - s < 62]; USE[m] = w
                if sum(k for _, k in w) + n <= TPM or not w:
                    best = m; w.append((now, n)); break
            if best: return best
            if not [x for x in models() if x not in BAD]: return None
        time.sleep(3)

def gen(parts, sys_text, json_out=True, max_out=65536):
    body = {'systemInstruction': {'parts': [{'text': sys_text}]},
            'contents': [{'role': 'user', 'parts': [{'text': p} for p in parts]}],
            'generationConfig': {'temperature': 0.2, 'maxOutputTokens': max_out, **({'responseMimeType': 'application/json'} if json_out else {})}}
    n = est(sys_text + ''.join(parts)); last = None
    for k in range(12):
        m = take(n)
        if not m: break
        t0 = time.time()
        try:
            r = urllib.request.Request(f'{API}/models/{m}:generateContent?key={KEY()}', data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'})
            d = json.loads(urllib.request.urlopen(r, timeout=900).read())
            c = d['candidates'][0]
            txt = ''.join(p.get('text', '') for p in c['content']['parts'] if not p.get('thought'))
            u = d.get('usageMetadata', {})
            log(m, f'{time.time() - t0:.0f} 秒', '輸入', u.get('promptTokenCount'), '輸出', u.get('candidatesTokenCount'), c.get('finishReason'))
            if c.get('finishReason') == 'MAX_TOKENS': raise RuntimeError('輸出超過上限')
            return txt, m
        except urllib.error.HTTPError as e:
            raw = e.read().decode(errors='ignore'); msg = re.sub(r'\s+', ' ', raw)[:300]; last = f'{m} HTTP {e.code} {msg}'; log(last)
            if e.code == 429:
                if re.search(r'PerDay|per day|daily', raw, re.I): BAD.add(m)
                else:
                    with LK: USE.setdefault(m, []).append((time.time(), TPM))   # 這一分鐘先別再用它
                continue
            if e.code in (500, 502, 503, 504):
                with LK: USE.setdefault(m, []).append((time.time(), TPM))
                continue
            BAD.add(m)
        except Exception as e:
            last = f'{m} {e!r}'[:300]; log(last)
            if '輸出超過' in str(e): BAD.add(m)
            time.sleep(3)
    raise RuntimeError('免費模型這次都沒有額度：' + str(last))

def parse_json(txt):
    txt = txt.strip()
    txt = re.sub(r'^```(?:json)?\s*|\s*```$', '', txt)
    try: return json.loads(txt)
    except Exception:
        a, b = txt.find('{'), txt.rfind('}')
        return json.loads(txt[a:b + 1])

def example(us):
    """範例只給格式：美國案用輝達案，台灣案用台積電案"""
    f = 'c2' if us else 'c4'
    try: return open(os.path.join(ROOT, 'data_src', f'{f}_story.json'), encoding='utf-8').read()
    except Exception: return ''

def doc_block(z):
    return f"=== 裁判 {z['jid']}｜{z['court']} {z['no']} {z['kind']}｜{z['date']} ===\n{z['text']}\n"

SYS = """你是嚴謹的台灣法律研究助理。你沒有任何工具、不能執行指令、不能讀檔或上網：規則、範例與全部裁判全文都已經附在使用者訊息中。
直接輸出一個完整的 JSON 物件（story.json 的內容），不要輸出任何說明文字。
規則中提到「執行 python3 build/curate.py …」「用 Read／Grep／WebFetch」的步驟一律略過；photos 一律給 {}；chart.boxes 不必放照片。
所有 q、rq 引句必須從附上的裁判全文逐字複製（連續 10–60 字），一字不差，否則會被退回。"""

def digest(case, docs, rules):
    """map：裁判併成每批約 6 萬字，同時分給不同模型抽出重點與可引用的原文句（書 p.513、p.562：切小塊平行算再合併）"""
    from concurrent.futures import ThreadPoolExecutor
    log(case, f'全文 {sum(len(z["text"]) for z in docs)} 字，先分批摘要（map）')
    batches, cur, n = [], [], 0
    for z in sorted(docs, key=lambda z: z['date']):
        if cur and n + len(z['text']) > 60000: batches.append(cur); cur, n = [], 0
        cur.append(z); n += len(z['text'])
    if cur: batches.append(cur)
    ask = ('以下是同一案件的幾份裁判全文。請逐份整理（每份一筆），抽出：主文、當事人與代理人、每個爭點（兩造主張、法院判斷與理由、依據條文）、'
           '重要事實與日期、金額、上訴情形、和前審不同之處。每一點都附上原文中連續逐字的引句（10–60 字，一字不差）。'
           '輸出 JSON：{"docs":[{"jid","court","no","kind","date","main","people":[],"points":[{"topic","text","q"}]}]}。\n\n')
    def one(B):
        txt, m = gen([ask + ''.join(doc_block(z) for z in B)], '你是嚴謹的台灣法律研究助理。只依原文，不捏造；引句必須逐字。', max_out=32768)
        return parse_json(txt).get('docs', [])
    with ThreadPoolExecutor(max_workers=min(6, len(batches))) as ex:
        R = list(ex.map(one, batches))
    log(case, f'map：{len(docs)} 份裁判分 {len(batches)} 批讀完')
    return [d for r in R for d in r]

# 拆成四份同時寫（每份輸出變少 → 總時間約剩四分之一）；檢查不過只重寫出問題的那一份
PARTS = [
    ('速覽與人物', ['title', 'quick', 'facts', 'crossborder']),
    ('各審 IRAC', ['instances']),
    ('各關與案情', ['stages', 'sections']),
    ('關係板與時間軸', ['chart', 'timeline']),
]
def part_of(problem):
    k = re.match(r'[a-z]+', problem or '')
    k = k.group(0) if k else ''
    for i, (_, keys) in enumerate(PARTS):
        if k in keys: return i
    return None

def ex_part(ex, keys):
    try: d = json.loads(ex)
    except Exception: return ex
    out = {}
    for k in keys:
        if k not in d: continue
        v = d[k]
        out[k] = v[:3] if isinstance(v, list) and k in ('instances', 'sections', 'stages') else v
    return json.dumps(out, ensure_ascii=False)

def run(case, meta, docs, old, problems, prompt_text, sp=None):
    """產生或修正 data_src/{case}_story.json（測試時可指定 sp 另存）；回傳使用的模型名稱"""
    from concurrent.futures import ThreadPoolExecutor
    sp = sp or os.path.join(ROOT, 'data_src', f'{case}_story.json')
    us = meta.get('type') == 'us'
    total = sum(len(z['text']) for z in docs)
    if total > BIG:
        cf = os.path.join(ROOT, '_private', 'curate', f'{case}_digest.json'); sig = sorted(z['jid'] for z in docs)
        try: dg = json.load(open(cf)); dg = dg['d'] if dg.get('sig') == sig else None
        except Exception: dg = None
        if dg is None:     # 同一批裁判只摘要一次；修正輪直接沿用
            dg = digest(case, docs, prompt_text); os.makedirs(os.path.dirname(cf), exist_ok=True); json.dump({'sig': sig, 'd': dg}, open(cf, 'w'), ensure_ascii=False)
        src = ['## 各份裁判的重點摘要（由同一程式逐份抽出，引句皆為原文）\n' + json.dumps(dg, ensure_ascii=False),
               '## 最新兩份裁判全文（引句優先從這裡或上面摘要的 q 複製）\n' + ''.join(doc_block(z)[:40000] for z in sorted(docs, key=lambda z: z['date'])[-2:])]
    else:
        src = ['## 裁判全文（引句只能從這裡逐字複製）\n' + ''.join(doc_block(z) for z in docs)]
    cur = json.load(open(sp, encoding='utf-8')) if os.path.exists(sp) and (problems or old) else {}
    ex = example(us)
    if problems and cur:
        todo = sorted({part_of(p) for p in problems} - {None}) or [0]
    else: todo = list(range(len(PARTS)))
    def one(i):
        name, keys = PARTS[i]
        mine = [p for p in problems if part_of(p) == i] if problems else []
        ask = [prompt_text,
               f'## 這一次只寫「{name}」：輸出一個 JSON 物件，只含這些最上層欄位：{"、".join(keys)}（crossborder 只有跨國案件才需要）。其他欄位會由另一個同事同時寫，你不要寫。',
               '## 格式範例（只學格式與寫法，內容一個字都不能搬）\n' + ex_part(ex, keys)]
        if cur: ask.append('## 你上一輪寫的這部分（保留正確的內容）\n' + json.dumps({k: cur[k] for k in keys if k in cur}, ensure_ascii=False))
        if mine: ask.append('## 檢查程式發現的問題（全部修正）\n' + '\n'.join('- ' + p for p in mine[:60]))
        if i != 0 and cur.get('quick'): ask.append('## 已定稿的速覽與人物（稱呼、人名、結果要一致）\n' + json.dumps({'quick': cur['quick']}, ensure_ascii=False))
        txt, m = gen(ask + src, SYS)
        d = parse_json(txt)
        return {k: d[k] for k in keys if k in d}, m
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=len(todo)) as ex_:
        res = list(ex_.map(one, todo))
    st = dict(cur)
    for d, _ in res: st.update(d)
    st.setdefault('photos', {})
    n = snap_quotes(st, docs); assign_stages(st); fix_style(st)
    if n: log(case, f'自動把 {n} 句引句對齊原文')
    json.dump(st, open(sp, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    log(case, f'{len(todo)} 份同時寫完，{time.time() - t0:.0f} 秒')
    return res[0][1]

# ── 交件前自動修正（不用再叫模型重寫，省一輪時間） ──
import unicodedata, difflib
def _sq(t): return re.sub(r'\s+', '', unicodedata.normalize('NFKC', t or ''))
def snap_quotes(st, docs):
    """引句和原文只差幾個字（標點、漏字）：換成原文中真正那一段。差太多的留給檢查程式退回。"""
    flat = [_sq(z['text']) for z in docs]; fixed = 0
    def snap(q):
        qn = _sq(q)
        if len(qn) < 8 or any(qn in f for f in flat): return None
        best = (0, None)
        for f in flat:
            for i in list(range(0, max(1, len(qn) - 8), 4)):
                a = qn[i:i + 8]; p = f.find(a)
                while p != -1:
                    s = max(0, p - i); seg = f[s:s + len(qn)]
                    r = difflib.SequenceMatcher(None, qn, seg).ratio()
                    if r > best[0]: best = (r, seg)
                    p = f.find(a, p + 1)
                    if best[0] > .97: break
                if best[0] > .97: break
        return best[1] if best[0] >= .8 else None
    def walk(o):
        nonlocal fixed
        if isinstance(o, dict):
            for k, v in o.items():
                if k in ('q', 'rq') and isinstance(v, str):
                    s = snap(v)
                    if s: o[k] = s; fixed += 1
                else: walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
    walk(st); return fixed

def assign_stages(st):
    """每個審級（instances）剛好歸到一關（stages）：依名稱對應，對不到就依日期歸到最近的前一關"""
    S, I = st.get('stages') or [], st.get('instances') or []
    if not S or not I: return
    dn = lambda d: tuple(int(x) for x in re.findall(r'\d+', d or '')[:3]) or (0,)
    own = {}
    for i, x in enumerate(I):
        lv = (x.get('lv') or '') + (x.get('title') or '')
        hit = [j for j, s in enumerate(S) if s.get('k') and (s['k'] in lv or lv[:2] in s['k'])]
        if not hit:
            past = [j for j, s in enumerate(S) if s.get('s') != 'next' and dn(s.get('date')) <= dn(x.get('date'))]
            hit = past[-1:] or [max(j for j, s in enumerate(S) if s.get('s') != 'next') if any(s.get('s') != 'next' for s in S) else 0]
        own[i] = hit[0]
    for j, s in enumerate(S): s['ins'] = [i for i in range(len(I)) if own[i] == j]

def fix_style(st):
    """檢查程式會擋的符號，能機械改寫的直接改（引句 q、rq 不動）"""
    R = [(r'(\d+(?:\.\d+)?)\s*‰', r'千分之\1'), (r'(\d+(?:\.\d+)?)\s*％', r'百分之\1'), (r'(\d)\s*[～~]\s*(\d)', r'\1至\2'), (r'[～~]', '至'),
         (r'\s*[→⇒➜]\s*', '，接著'), (r'\s*←\s*', '，來自'), (r'＝', '即'), (r'＋', '加'), (r'／', '、'), (r'[|｜]', '、'), (r'[●◆■★※]\s*', ''),
         (r'[①-⑳]', lambda m: f'（{ord(m.group()) - 0x245F}）'), (r'[\ue000-\uf8ff]', '')]
    n = 0
    def walk(o):
        nonlocal n
        if isinstance(o, dict):
            for k, v in o.items():
                if k in ('q', 'rq', 'src', 'url', 'lic', 'credit'): continue
                if isinstance(v, str):
                    w = v
                    for a, b in R: w = re.sub(a, b, w)
                    if w != v: o[k] = w; n += 1
                else: walk(v)
        elif isinstance(o, list):
            for i, v in enumerate(o):
                if isinstance(v, str):
                    w = v
                    for a, b in R: w = re.sub(a, b, w)
                    if w != v: o[i] = w; n += 1
                else: walk(v)
    walk(st); return n
