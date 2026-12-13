"""把 raw/<案件>/*.json（每份裁判全文）整理成 App 用的案件檔：審級、時間軸、主文、當事人、引用法條。
全部是規則抽取（只搬原文），不做推論。深度關係圖另外來自 data_src/<案件>_main.json，每筆都要通過逐字引句檢查。"""
import json, os, re, glob, sys, datetime, hashlib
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
    out = {'case': case, 'main': idx['main'], 'checked': idx.get('checked'), 'built': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
           'docs': docs, 'hidden': hidden}
    src = os.path.join(ROOT, 'data_src', f'{case}_main.json')
    if os.path.exists(src):
        g = json.load(open(src)); mt = next((z['text'] for z in docs if z['jid'] == idx['main']), '')
        ok = lambda q: bool(q) and q in mt
        bad = []
        for k in ('nodes', 'edges', 'events', 'counts'):
            keep = []
            for it in g.get(k, []):
                if ok(it.get('q', '')): it['pos'] = mt.find(it['q']); keep.append(it)
                else: bad.append((k, it.get('q', '')[:40]))
            g[k] = keep
        ids = {n['id'] for n in g['nodes']}
        g['edges'] = [e for e in g['edges'] if e['from'] in ids and e['to'] in ids]
        out['graph'] = g; out['graph_dropped'] = len(bad)
        if bad: print('引句對不上、已剔除：', len(bad), bad[:5])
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
    ind = os.path.join(ROOT, 'data_src', f'{case}_indictment.json')
    if os.path.exists(ind):
        t = json.load(open(ind))['text']
        docs.append({'jid': 'indictment', 'court': '紐約南區聯邦地區法院（SDNY）', 'lv': 1, 'no': 'S2 26 Cr. 100 (ER)', 'kind': '起訴書（取代起訴書）',
                     'date': fmt(first) if first else '', 'd8': fmt(first).replace('.', '') if first else '', 'cause': 'Superseding Indictment',
                     'main': '起訴罪名見關係圖「罪名」；此為起訴書（指控），尚未經法院認定。', 'parties': [], 'laws': [], 'url': 'https://www.justice.gov/sites/default/files/2026-12/shao_indictment.pdf', 'att': [], 'text': t})
    for p in prs:
        docs.append({'jid': 'pr_' + hashlib.sha1(p['url'].encode()).hexdigest()[:10], 'court': '美國司法部' + ('（紐約南區檢察署）' if 'usao-sdny' in p['url'] else '（總部新聞稿）'),
                     'lv': 1, 'no': p['title'], 'kind': '新聞稿', 'date': fmt(p['date']), 'd8': fmt(p['date']).replace('.', ''), 'cause': '',
                     'main': p['text'][:400], 'parties': [], 'laws': [], 'url': p['url'], 'att': [], 'text': p['text']})
    docs.sort(key=lambda z: (z['d8'], z['kind'] != '起訴書（取代起訴書）'))
    out = {'case': case, 'type': 'us', 'main': 'indictment', 'checked': idx.get('checked'), 'built': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'), 'docs': docs, 'hidden': []}
    src = os.path.join(ROOT, 'data_src', f'{case}_main.json')
    if os.path.exists(src):
        g = json.load(open(src)); mt = docs[0]['text'] if docs and docs[0]['jid'] == 'indictment' else ''
        bad = 0
        for k in ('nodes', 'edges', 'events', 'counts'):
            keep = []
            for it in g.get(k, []):
                if it.get('q') and it['q'] in mt: it['pos'] = mt.find(it['q']); keep.append(it)
                else: bad += 1
            g[k] = keep
        ids = {n['id'] for n in g['nodes']}; g['edges'] = [e for e in g['edges'] if e['from'] in ids and e['to'] in ids]
        out['graph'] = g; out['graph_dropped'] = bad
    texts = {z['jid']: z.pop('text') for z in docs}
    json.dump(out, open(os.path.join(ROOT, 'docs', 'data', f'{case}.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    json.dump(texts, open(os.path.join(ROOT, 'docs', 'data', f'{case}_text.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    print(case, '文件', len(docs), '圖', len(out.get('graph', {}).get('edges', [])) if 'graph' in out else '-')

if __name__ == '__main__':
    CFG = {c['id']: c for c in json.load(open(os.path.join(ROOT, 'data_src', 'cases.json')))}
    for c in (sys.argv[1:] or [os.path.basename(x) for x in glob.glob(os.path.join(ROOT, 'raw', '*'))]):
        (build_us if CFG.get(c, {}).get('type') == 'us' else build)(c)
    import shutil; shutil.copy(os.path.join(ROOT, 'data_src', 'index.json'), os.path.join(ROOT, 'docs', 'data', 'index.json'))
