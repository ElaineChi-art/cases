"""把 raw/<案件>/*.json（每份裁判全文）整理成 App 用的案件檔：審級、時間軸、主文、當事人、引用法條。
全部是規則抽取（只搬原文），不做推論。深度關係圖另外來自 data_src/<案件>_main.json，每筆都要通過逐字引句檢查。"""
import re, json, os, re, glob, sys, datetime, hashlib
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COURT = {'TPS': '最高法院', 'TPH': '臺灣高等法院', 'TPD': '臺灣臺北地方法院', 'TPB': '臺北高等行政法院', 'TPA': '最高行政法院',
         'TCH': '臺灣高等法院臺中分院', 'KSH': '臺灣高等法院高雄分院', 'SLD': '臺灣士林地方法院', 'PCD': '臺灣新北地方法院', 'TCD': '臺灣臺中地方法院', 'KSD': '臺灣高雄地方法院'}
LEVEL = lambda code: 3 if code.startswith('TPS') or code.startswith('TPA') else 2 if code[2] == 'H' or code.startswith('TPB') else 1
LV = {1: '一審・地方法院', 2: '二審・高等法院', 3: '三審・最高法院'}
CN = '〇零一二三四五六七八九十百'
def roc(d):  # 20260326 → 115.03.26
    return f'{int(d[:4]) - 1911}.{d[4:6]}.{d[6:]}'
def sec(t, a, bs):
    i = t.find(a)
    if i < 0: return ''
    j = min([x for x in (t.find(b, i + len(a)) for b in bs) if x > 0] or [len(t)])
    return t[i + len(a):j].strip()
ROLE = r'(上\s*訴\s*人\s*即\s*被\s*告|抗\s*告\s*人\s*即\s*被\s*告|聲\s*請\s*人\s*即\s*被\s*告|再\s*抗\s*告\s*人|公\s*訴\s*人|上\s*訴\s*人|抗\s*告\s*人|聲\s*請\s*人|自\s*訴\s*人|被\s*告|選任辯護人|指定辯護人|辯\s*護\s*人|參\s*與\s*人\s*即\s*第三人|代\s*表\s*人)'
def parties(head):
    """抬頭 → [{role, name, lawyers:[]}]；辯護人掛在前一位被告底下"""
    head = re.split(r'上列|上開|上揭', head)[0]
    head = re.sub(r'（即\s*被\s*告）|\(即被告\)', '', head)
    parts = re.split(ROLE, head); out = []
    for i in range(1, len(parts) - 1, 2):
        role = re.sub(r'\s+', '', parts[i]); names = [n.strip() for n in re.split(r'\s{2,}|\n', parts[i + 1]) if n.strip()]
        for n in names:
            if '辯護人' in role:
                if out: out[-1].setdefault('lawyers', []).append(n)
            elif role == '代表人':
                if out: out[-1]['rep'] = n
            else:
                out.append({'role': role, 'name': n})
    return out
LAWS = r'(刑事訴訟法|中華民國刑法|刑法|貪污治罪條例|洗錢防制法|商業會計法|政治獻金法|證券交易法|公司法|民法|都市計畫法)'
def statutes(t):
    c = {}
    for m in re.finditer(LAWS + r'第(\d+)條(?:之(\d+))?', t):
        k = f"{'刑法' if m.group(1) == '中華民國刑法' else m.group(1)} §{m.group(2)}{'-' + m.group(3) if m.group(3) else ''}"
        c[k] = c.get(k, 0) + 1
    return sorted(c.items(), key=lambda x: -x[1])[:12]
def verify(g, docs, main):
    """每筆整理結果的引句 q 必須逐字出現在某份原始文件（先找 src 指定的文件、再找主文件、再找其他）；找不到就剔除。
    通過者記下 jid 與 pos，App 的「原文」按鈕會打開那份文件的那個位置。"""
    by = {z['jid']: z['text'] for z in docs}
    order = [main] + [z['jid'] for z in docs if z['jid'] != main]
    import unicodedata
    sq = lambda t: re.sub(r'\s+', ' ', unicodedata.normalize('NFKC', t))
    bad = []
    for k in ('nodes', 'edges', 'events', 'counts'):
        keep = []
        for it in g.get(k, []):
            q = it.get('q', '')
            hit = None
            if q:
                src = it.get('src') or it.get('jid')
                cand = ([src] if src in by else []) + order
                for j in cand:
                    if q in by[j]: hit = (j, by[j].find(q)); break
                if not hit:
                    for j in cand:
                        t = sq(by[j]); qq = sq(q)
                        if qq in t: hit = (j, -1); break
            if hit: it['jid'], it['pos'] = hit; keep.append(it)
            else: bad.append((k, q[:40]))
        g[k] = keep
    b = g.get('brief') or {}
    for k in ('amounts', 'issues'):
        keep = []
        for it in b.get(k, []):
            q = it.get('q', ''); hit = None
            for j in order:
                if q and q in by[j]: hit = (j, by[j].find(q)); break
            if not hit and q:
                for j in order:
                    if sq(q) in sq(by[j]): hit = (j, -1); break
            if hit or not q: it['jid'], it['pos'] = hit or (None, -1); keep.append(it)
            else: bad.append(('brief.' + k, q[:40]))
        if k in b: b[k] = keep
    if bad: print('引句對不上、已剔除：', len(bad), bad[:5])
    return bad

def build(case):
    d = os.path.join(ROOT, 'raw', case); idx = json.load(open(os.path.join(d, '_index.json')))
    docs = []
    for f in sorted(glob.glob(os.path.join(d, '*.json'))):
        if os.path.basename(f).startswith('_'): continue
        x = json.load(open(f)); t = x['text']
        for stop in ('提供自107年6月15日起之檢方書類', '非本院主管法規請至'):
            k = t.find(stop)
            if k > 0: t = t[:k]
        p = x['jid'].split(',')
        code = p[0]; kind = '判決' if '判決' in t[:80] else '裁定' if '裁定' in t[:80] else ''
        main = re.search(r'主\s*文(.*?)(?:事\s*實|理\s*由|事實及理由)', t[:20000], re.S)
        head = t[:t.find('主　文')] if '主　文' in t else t[:1500]
        docs.append({'jid': x['jid'], 'court': COURT.get(code[:3], code), 'lv': LEVEL(code), 'no': f'{p[1]}年度{p[2]}字第{p[3]}號', 'kind': kind,
                     'date': roc(p[4]), 'd8': p[4], 'cause': x.get('cause', ''), 'main': (main.group(1).strip() if main else '')[:3000],
                     'parties': parties(head), 'laws': statutes(t), 'len': len(t), 'url': x['url'], 'att': x.get('att', []), 'text': t})
    docs.sort(key=lambda z: (z['d8'], z['lv']))
    # 歷審清單上「未公開」的裁判也列出（只有案號日期）
    have = {z['jid'] for z in docs}
    hidden = [h['desc'] for h in idx['his'] if not h.get('jid')]
    out = {'case': case, 'main': idx['main'], 'checked': idx.get('checked') or idx.get('cl_checked'), 'built': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
           'docs': docs, 'hidden': hidden}
    src = os.path.join(ROOT, 'data_src', f'{case}_main.json')
    if os.path.exists(src):
        g = json.load(open(src)); bad = verify(g, docs, idx['main'])
        ids = {n['id'] for n in g['nodes']}
        g['edges'] = [e for e in g['edges'] if e['from'] in ids and e['to'] in ids]
        out['graph'] = g; out['graph_dropped'] = len(bad)
        if bad: print('引句對不上、已剔除：', len(bad), bad[:5])
    attach_story(out, case, docs, idx['main'])
    autofill(out, case)
    os.makedirs(os.path.join(ROOT, 'docs', 'data'), exist_ok=True)
    texts = {z['jid']: z.pop('text') for z in docs}
    json.dump(out, open(os.path.join(ROOT, 'docs', 'data', f'{case}.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    json.dump(texts, open(os.path.join(ROOT, 'docs', 'data', f'{case}_text.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    print(case, '裁判', len(docs), '未公開', len(hidden), '圖', len(out.get('graph', {}).get('edges', [])) if 'graph' in out else '-')
    return out

def build_us(case):
    """美國案件：起訴書＋司法部新聞稿 → 同樣的案件檔格式"""
    d = os.path.join(ROOT, 'raw', case); idx = json.load(open(os.path.join(d, '_index.json')))
    docs = []; prs = [json.load(open(f)) for f in glob.glob(os.path.join(d, 'pr_*.json'))]
    fmt = lambda ts: datetime.datetime.utcfromtimestamp(ts).strftime('%Y.%m.%d')
    first = min([p['date'] for p in prs] or [0])
    cfg = CFG_ALL.get(case, {})
    ind = os.path.join(ROOT, 'data_src', f'{case}_indictment.json')
    if os.path.exists(ind):
        t = json.load(open(ind))['text']
        docs.append({'jid': 'indictment', 'court': cfg.get('court', '紐約南區聯邦地區法院（SDNY）'), 'lv': 1, 'no': cfg.get('no', 'S2 26 Cr. 100 (ER)'), 'kind': cfg.get('ind_kind', '起訴書（取代起訴書）'),
                     'date': cfg.get('ind_date') or (fmt(first) if first else ''), 'd8': (cfg.get('ind_date') or (fmt(first) if first else '')).replace('.', ''), 'cause': cfg.get('ind_cause', 'Superseding Indictment'),
                     'main': '起訴罪名見關係圖「罪名」；此為起訴書（指控），尚未經法院認定。', 'parties': [], 'laws': [], 'url': cfg.get('ind_url', 'https://www.justice.gov/sites/default/files/2026-12/shao_indictment.pdf'), 'att': [], 'text': t})
    xd = os.path.join(ROOT, 'data_src', f'{case}_docs.json')
    if os.path.exists(xd):
        for z in json.load(open(xd)): docs.append(dict({'lv': 1, 'parties': [], 'laws': [], 'att': [], 'cause': ''}, **z))
    for p in prs:
        docs.append({'jid': 'pr_' + hashlib.sha1(p['url'].encode()).hexdigest()[:10], 'court': '美國司法部' + ('（紐約南區檢察署）' if 'usao-sdny' in p['url'] else '（總部新聞稿）'),
                     'lv': 1, 'no': p['title'], 'kind': '新聞稿', 'date': fmt(p['date']), 'd8': fmt(p['date']).replace('.', ''), 'cause': '',
                     'main': p['text'][:400], 'parties': [], 'laws': [], 'url': p['url'], 'att': [], 'text': p['text']})
    # 法院文件（CourtListener，任何案件通用）
    CT = {'S.D. New York': '紐約南區', 'E.D. New York': '紐約東區', 'N.D. California': '北加州', 'C.D. California': '中加州', 'D. Massachusetts': '麻州', 'D. Delaware': '德拉瓦州', 'D. Columbia': '哥倫比亞特區', 'E.D. Virginia': '維吉尼亞東區', 'N.D. Illinois': '伊利諾北區', 'S.D. Florida': '佛州南區'}
    def court_zh(c):
        for k, v in CT.items():
            if k in c: return f'美國{v}聯邦地區法院' + ('' if 'District' in c else '')
        return c or '美國聯邦法院'
    def kind_of(t, desc):
        u = (desc + ' ' + t[:600]).upper()
        for k, v in [('SUPERSEDING INDICTMENT', '取代起訴書'), ('INDICTMENT', '起訴書'), ('JUDGMENT', '判決'), ('VERDICT', '陪審團裁決'), ('PLEA', '認罪相關'), ('SENTENC', '量刑相關'), ('PROTECTIVE ORDER', '保護令'), ('ORDER', '法院命令'), ('MOTION', '聲請'), ('VIA ECF', '書狀／信函'), ('LETTER', '書狀／信函'), ('TRANSCRIPT', '筆錄')]:
            if k in u: return v
        return '法院文件'
    seen = set()
    for f in sorted(glob.glob(os.path.join(d, 'cl_*.json'))):
        c = json.load(open(f)); t = c.get('text') or ''
        sig = (c['date'], c.get('doc') or c['url'])
        if sig in seen: continue
        seen.add(sig)
        no = re.search(r'Case\s+(\S+)\s+Document\s+(\d+)', t or c.get('snip', ''))
        dt = c['date'].replace('-', '.')
        docs.append({'jid': 'cl_' + os.path.basename(f)[3:-5], 'court': court_zh(c.get('court', '')), 'lv': 1, 'no': (f'{no.group(1)} 第 {no.group(2)} 號文件' if no else (f"第 {c['doc']} 號文件" if c.get('doc') else '案卷紀錄')),
                     'kind': kind_of(t or c.get('snip', ''), c.get('desc', '') + ' ' + c.get('snip', '')), 'date': dt, 'd8': dt.replace('.', ''), 'cause': c.get('desc', ''),
                     'main': (t or c.get('snip', ''))[:400] or '法院系統有這筆紀錄，但全文尚未公開到 RECAP 免費資料庫（要在 PACER 付費才能看）。', 'parties': [], 'laws': [],
                     'url': c.get('pdf') or c['url'], 'att': [], 'text': t or c.get('snip', ''), 'src': 'CourtListener（Free Law Project）'})
    docs.sort(key=lambda z: (z['d8'], z['kind'] != '起訴書（取代起訴書）'))
    out = {'case': case, 'type': 'us', 'main': 'indictment', 'checked': idx.get('checked') or idx.get('cl_checked'), 'built': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'), 'docs': docs, 'hidden': []}
    src = os.path.join(ROOT, 'data_src', f'{case}_main.json')
    if os.path.exists(src):
        g = json.load(open(src)); bad = len(verify(g, docs, 'indictment'))
        ids = {n['id'] for n in g['nodes']}; g['edges'] = [e for e in g['edges'] if e['from'] in ids and e['to'] in ids]
        out['graph'] = g; out['graph_dropped'] = bad
    attach_story(out, case, docs, 'indictment')
    autofill(out, case)
    texts = {z['jid']: z.pop('text') for z in docs}
    json.dump(out, open(os.path.join(ROOT, 'docs', 'data', f'{case}.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    json.dump(texts, open(os.path.join(ROOT, 'docs', 'data', f'{case}_text.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    print(case, '文件', len(docs), '圖', len(out.get('graph', {}).get('edges', [])) if 'graph' in out else '-')

def autofill(out, case):
    """每天自動補上的部分（不經人工整理，只搬原文欄位）：
    newer＝人工摘要整理之後才出現的新裁判／文件；latest＝最新一份；news＝官方新聞稿（去重、新到舊）。"""
    docs = out['docs']
    refs = set()
    def walk(o):
        if isinstance(o, dict):
            for k, v in o.items():
                if k.endswith('jid') and isinstance(v, str): refs.add(v)
                else: walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
    walk(out.get('story') or {}); walk(out.get('graph') or {})
    d8 = {z['jid']: z['d8'] for z in docs}
    asof = max([d8[j] for j in refs if j in d8] or [''])
    ex = lambda z: re.sub(r'\s+', ' ', z.get('main') or '')[:220]
    row = lambda z: {'jid': z['jid'], 'date': z['date'], 'd8': z['d8'], 'court': z['court'], 'no': z['no'], 'kind': z['kind'], 'cause': z.get('cause', ''), 'lv': z['lv'], 'ex': ex(z)}
    newer = [row(z) for z in sorted(docs, key=lambda z: z['d8'], reverse=True) if asof and z['d8'] > asof]
    latest = max(docs, key=lambda z: (z['d8'], z['lv'])) if docs else None
    judg = [z for z in docs if z['kind'] == '判決' or z['kind'] in ('陪審團裁決',)]
    lj = max(judg, key=lambda z: (z['lv'], z['d8'])) if judg else None
    out['auto'] = {'asof': asof, 'newer': newer[:30], 'latest': row(latest) if latest else None, 'judg': row(lj) if lj else None}
    news = []
    for nf in (os.path.join(ROOT, 'data_src', case + '_news.json'), os.path.join(ROOT, 'raw', case, '_news.json')):
        if os.path.exists(nf): news += json.load(open(nf, encoding='utf-8')); break
    for z in docs:
        if z.get('kind') == '新聞稿': news.append({'src': '美國司法部', 'title': z['no'], 'date': z['date'], 'url': z['url']})
    seen = set(); uniq = []
    for x in sorted(news, key=lambda x: x['date'], reverse=True):
        k = x['url'].split('?')[0].rstrip('/')
        t = (x['date'], re.sub(r'\W+', '', x['title']).lower())
        if k in seen or t in seen: continue
        seen.add(k); seen.add(t); uniq.append(x)
    out['news'] = uniq[:60]

def attach_story(out, case, docs, main):
    """案件摘要＋檢調式關係圖（data_src/<case>_story.json）：每個帶 q 的項目都要逐字對上原文，對不上的整項剔除。"""
    sp = os.path.join(ROOT, 'data_src', f'{case}_story.json')
    if not os.path.exists(sp): return
    st = json.load(open(sp, encoding='utf-8'))
    import unicodedata
    sq = lambda t: re.sub(r'\s+', '', unicodedata.normalize('NFKC', t))
    by = {z['jid']: z['text'] for z in docs}; order = [main] + [j for j in by if j != main]
    flat = {j: sq(by[j]) for j in order}
    bad = []
    def hit(q):
        for j in order:
            if q in by[j]: return j, by[j].find(q)
        qq = sq(q)
        for j in order:
            if qq in flat[j]: return j, -1
    def fix(lst, where):
        keep = []
        for it in lst:
            h = hit(it.get('q', '')) if it.get('q') else None
            if h: it['jid'], it['pos'] = h; keep.append(it)
            else: bad.append((where, (it.get('q') or '')[:40]))
        return keep
    for s in st.get('sections', []): s['items'] = fix(s.get('items', []), 'sections')
    ch = st.get('chart') or {}
    if ch: ch['notes'] = fix(ch.get('notes', []), 'notes')
    for p in st.get('timeline', []): p['items'] = fix(p.get('items', []), 'timeline')
    def one(o, k, where):
        if o.get(k):
            h = hit(o[k])
            if h: o[k + 'jid'], o[k + 'pos'] = h
            else: bad.append((where, o[k][:40])); o[k] = ''
    qk = st.get('quick') or {}
    if qk:
        one(qk, 'q', 'quick')
        qk['keys'] = fix(qk.get('keys', []), 'keys'); qk['people'] = fix(qk.get('people', []), 'people')
    if st.get('facts'): st['facts'] = fix(st['facts'], 'facts')
    if st.get('figs'): st['figs'] = fix(st['figs'], 'figs')
    for ins in st.get('instances', []):
        ins['irac'] = fix(ins.get('irac', []), 'irac'); one(ins, 'rq', 'result')
    out['story'] = st
    if bad: print(case, '摘要引句對不上、已剔除：', len(bad), bad[:5])

CFG_ALL = {}
if __name__ == '__main__':
    CFG = {c['id']: c for c in json.load(open(os.path.join(ROOT, 'data_src', 'cases.json')))}
    CFG_ALL.update(CFG)
    # 本機抓過、雲端抓不到的原始文件，用加密快照補回（只補缺的，不覆蓋雲端新抓的）
    for c in CFG:
        sp = os.path.join(ROOT, 'data_src', c + '_raw.json')
        if not os.path.exists(sp): continue
        rd = os.path.join(ROOT, 'raw', c); os.makedirs(rd, exist_ok=True); n = 0
        for fn, txt in json.load(open(sp, encoding='utf-8')).items():
            fp = os.path.join(rd, fn)
            if fn == '_index.json' and os.path.exists(fp):
                old = json.load(open(fp, encoding='utf-8')); new = json.loads(txt)
                if isinstance(old, dict) and isinstance(new, dict):
                    for k, v in new.items():
                        if isinstance(v, list) and isinstance(old.get(k), list):
                            seen = {json.dumps(x, sort_keys=True, ensure_ascii=False) for x in old[k]}
                            old[k] += [x for x in v if json.dumps(x, sort_keys=True, ensure_ascii=False) not in seen]
                        else: old.setdefault(k, v)
                    json.dump(old, open(fp, 'w', encoding='utf-8'), ensure_ascii=False); continue
            if not os.path.exists(fp): open(fp, 'w', encoding='utf-8').write(txt); n += 1
        if n: print(c, '從快照補回', n, '份')
    for c in (sys.argv[1:] or [os.path.basename(x) for x in glob.glob(os.path.join(ROOT, 'raw', '*'))]):
        if c not in CFG: print(c, '已不在追蹤清單，略過'); continue
        (build_us if CFG.get(c, {}).get('type') == 'us' else build)(c)
    import shutil; shutil.copy(os.path.join(ROOT, 'data_src', 'index.json'), os.path.join(ROOT, 'docs', 'data', 'index.json'))
