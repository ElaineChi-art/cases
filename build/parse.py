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
# 當事人抬頭：字與字之間常夾全形／不換行空白（「被　上訴　人」「共　同　訴訟代理人」），名字也常和下一個身分黏在一起（「黃帝穎律師複代理人」）
PARTY_ROLES = ['再審聲請人', '聲明異議人', '被付懲戒人', '附帶上訴人', '再審原告', '再審被告', '反訴原告', '反訴被告', '追加原告', '追加被告', '再抗告人', '被上訴人', '被抗告人',
               '受判決人', '受處分人', '受裁定人', '移送機關', '上訴人', '抗告人', '聲請人', '相對人', '參加人', '自訴人', '公訴人', '債權人', '債務人', '異議人', '受刑人',
               '移送人', '參與人', '第三人', '告訴人', '原告', '被告']
AUX_ROLES = ['共同訴訟代理人', '共同訴訟代理', '訴訟代理人', '自訴代理人', '告訴代理人', '選任辯護人', '指定辯護人', '法定代理人', '共同代理人', '複代理人', '辯護人', '代理人', '代表人', '輔佐人', '共同']
_sp = lambda w: r'[\s　\xa0]*'.join(map(re.escape, w))
_PR = '|'.join(_sp(r) for r in PARTY_ROLES)
ROLE_TOK = re.compile(r'((?:%s)(?:[\s　\xa0]*[即兼][\s　\xa0]*(?:%s))*|%s)' % (_PR, _PR, '|'.join(_sp(r) for r in AUX_ROLES)))
NOT_NAME = re.compile(r'^(男|女|住|設|居|送達|身分證|國籍|上列|民國|即$|原審$|\d|[0０○]+$)|生$')
def parties(head):
    """抬頭 → [{role, name, lawyers:[], lr:'訴訟代理人'|'辯護人', rep}]；代理人／辯護人／法定代理人掛在前面的當事人底下（「共同」掛整組）"""
    head = re.split(r'上[\s　\xa0]*列|上開當事人|上揭', head)[0]
    head = re.sub(r'[（(]即[\s　\xa0]*被[\s　\xa0]*告[)）]', '', head)
    head = re.sub(r'上[\s　\xa0]*([一二三四五六七八九十\d]+)[\s　\xa0]*人[\s　\xa0]*(?:共[\s　\xa0]*同)?', lambda m: ' ' if m.group(1) in ('一', '1') else ' 共同 ', head)
    head = re.sub(r'^.*?(?:判[\s　\xa0]*決|裁[\s　\xa0]*定)[^\n]*?第[\s　\xa0]*\d+[\s　\xa0]*號', '', head, count=1, flags=re.S)  # 去掉「XX法院民事判決114年度訴字第1號」
    parts = ROLE_TOK.split(head); out = []; block = []; tgt = []; seen = set(); grp = False
    for i in range(1, len(parts), 2):
        role = re.sub(r'[\s　\xa0]+', '', parts[i])
        toks = [x for x in re.split(r'[\s　\xa0]+', parts[i + 1] if i + 1 < len(parts) else '') if x]
        names = []; toks2 = []
        for x in toks:   # 「莊　正律師」：單字和下一段接回去
            if toks2 and len(toks2[-1]) == 1 and not NOT_NAME.search(toks2[-1]) and x != '律師': toks2[-1] += x
            else: toks2.append(x)
        for x in toks2:
            if x == '律師' and names: names[-1] += '律師'; continue
            x = re.sub(r'^[\ue000-\uf8ff⒈-⒛）)、，,。：:]+|[\ue000-\uf8ff（(、，,。：:]+$', '', x)   # 排版符號、編號、括號黏在名字前後（「）吳光訓」「⒉吳光訓」）
            if len(x) < 2 or re.fullmatch(r'上[一二三四五六七八九十\d]+|義務', x): continue
            x = re.split(r'[0０]{4,}|(?:男|女)?(?:民國|住|設|身分證)', x)[0] if not re.match(r'^(民國|住|設|身分證)', x) else ''
            if x and not NOT_NAME.search(x) and len(x) <= 40: names.append(x)
        if role in AUX_ROLES:
            if role.startswith('共同'): tgt = block[:] or tgt; grp = True
            if not tgt: continue
            if '代表' in role or '法定' in role:
                if names: tgt[-1]['rep'] = '、'.join(([tgt[-1]['rep']] if tgt[-1].get('rep') else []) + names)
                continue
            if role == '共同' and not names: continue
            for p in (tgt if grp else tgt[-1:]):
                L = p.setdefault('lawyers', [])
                L += [n for n in names if n not in L]
                if role != '共同': p.setdefault('lr', '辯護人' if '辯護' in role else role.replace('共同', '') if '代理' in role else role)
        else:
            block = []; grp = False
            for n in names:
                if (role, n) in seen: continue
                seen.add((role, n)); p = {'role': role, 'name': n}; out.append(p); block.append(p)
            tgt = block[-1:] if block else tgt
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

# ── 自動摘錄（沒有人工整理的案件）：全部是原文節錄＋欄位模板，不做推論、不用語言模型 ──
WS = r'[\s　\xa0]'
def _ilv(jid, lv):
    p = jid.split(','); zi = p[2] if len(p) > 2 else ''
    if lv == 3: return 3
    if '抗' in zi: return 4
    if p[0][3:4] == 'A': return 2 if '上' in zi else 1
    return 2 if (lv == 2 or '上' in zi) else 1
ILV = {1: '一審', 2: '二審', 3: '三審', 4: '抗告審'}
def _sents(t, a, b):
    """t[a:b] 依句號切句 → [(起, 迄)]（迄含句號）"""
    out = []; i = a
    for m in re.finditer('[。？]', t[a:b]):
        e = a + m.end(); out.append((i, e)); i = e
    if b - i > 8: out.append((i, b))
    return out
def _trim(t, a, e):
    """去掉句首空白、項次（㈠、（一）、1.、一、）"""
    while a < e:
        m = re.match(r'(?:%s+|[：:︰，、]|[㈠-㈩]|[（(][一二三四五六七八九十\d]{1,3}[)）]|[一二三四五六七八九十]{1,3}、|[壹貳參肆伍陸柒捌玖拾]{1,2}、|\d{1,2}[\.、．])' % WS, t[a:e])
        if not m or not m.end(): break
        a += m.end()
    while e > a and re.match(WS, t[e - 1]): e -= 1
    return a, e
def _ok(t, a, e):
    a, e = _trim(t, a, e); x = t[a:e]
    return len(x) >= 8 and bool(re.match(r'[一-鿿「『（(A-Za-z0-9]', x))
def _q(t, jid, a, e, cap=170):
    """原文節錄（長句只取頭尾兩段，都是逐字原文）"""
    a, e = _trim(t, a, e)
    if e - a <= cap: return [{'q': t[a:e], 'jid': jid, 'pos': a}]
    h = t.rfind('，', a + 40, a + cap * 3 // 5); h = h + 1 if h > 0 else a + cap * 3 // 5
    k = t.find('，', e - cap * 2 // 5, e - 20); k = k + 1 if k > 0 else e - cap * 2 // 5
    if k <= h: return [{'q': t[a:h], 'jid': jid, 'pos': a, 'cut': 1}]
    return [{'q': t[a:h], 'jid': jid, 'pos': a, 'cut': 1}, {'q': t[k:e], 'jid': jid, 'pos': k, 'pre': 1}]
CLAIM = re.compile(r'(?<!被)(原告|上訴人|抗告人|再抗告人|聲請人|自訴人|異議人|再審原告)%s*(?:起訴|上訴)?(?:主張|意旨|起訴意旨)(?:要旨)?%s*(?:及(?:訴之)?聲明|及答辯)?%s*(?:略以|略稱|以)?%s*[：:︰]?' % (WS, WS, WS, WS))
CLAIM2 = re.compile(r'(上訴|抗告|再抗告|聲請|公訴|起訴|自訴|聲明異議|再審)(?:意旨|理由)%s*(?:略以|略稱|意略以|[：:︰]|如附件)' % WS)
DEF = re.compile(r'(被告|被上訴人|相對人|被抗告人|再審被告)%s*(?:則以|則抗辯|抗辯|答辯|則辯稱|辯稱|則略以|則謂)%s*(?:略以)?%s*[：:︰]?' % (WS, WS, WS))
DEFM = re.compile(r'(被告|(?<!被)上訴人)[^，。]{0,12}(?:固?坦承|否認|辯稱|供稱)')
ISSUE = re.compile(r'(兩造(?:之)?爭執(?:之)?事項|本件(?:之)?爭點|兩造(?:之)?爭點|爭點(?:厥)?為|爭執要點)%s*(?:為|如下|在於)?%s*[：:︰]?' % (WS, WS))
AGREE = re.compile(r'(兩造(?:不爭執|所不爭執)(?:之)?事項|不爭執事項)%s*(?:[（(][^）)]{0,30}[)）])?%s*[：:︰]?' % (WS, WS))
COURT_M = re.compile(r'((?<=[、\s\u3000\xa0：:︰])(?:本院之判斷|本院判斷|本院得心證之?理由|得心證之?理由|認定犯罪事實所憑之證據及理由|本院之認定)|(?:爭點|爭執)?(?:判斷|論斷|分述|審酌)如下)%s*[：:︰]?' % WS)
COURT_W = re.compile(r'(本院認為|本院查|本院按|經查|經核)')
QUES = re.compile(r'(?:[㈠-㈩]|[（(][一二三四五六七八九十]{1,2}[)）]|[一二三四五六七八九十]{1,2}、)%s*([^。？㈠-㈩]{6,140}？)' % WS)
FACT_M = re.compile(r'犯%s*罪%s*事%s*實(?=%s*(?:[：:︰]|[一壹]、|\n|及理由))' % (WS, WS, WS, WS))
KEY_HEAD = re.compile(r'^(經查|本院認為|本院審酌|是以|從而|據上|準此|綜上|基此|揆諸|據此|故|是|則|惟|然查|又查)')
KEY_IN = re.compile(r'(應可採信|不足採|不可採|難認|尚非|無據|有理由|無理由|自屬|即屬|應予|堪認|足認|可認|洵屬|要難|不能證明|應負|成立|不成立|駁回|撤銷)')
AMT = re.compile(r'(?:新臺幣|美金|美元|人民幣)?%s*(?:[\d,，\.]*\d(?:%s*[億萬千]%s*[\d,，\.]*)*|[零〇壹貳參叁肆伍陸柒捌玖拾佰仟萬億]{2,14})%s*元' % (WS, WS, WS, WS))
PEN = re.compile(r'(處有期徒刑[^，。；]{1,14}|處拘役[^，。；]{1,10}|併?科?罰金新臺幣[^，。；]{1,12}|無期徒刑|死刑|無罪|免訴|公訴不受理|不受理)')
def _end_of_body(t):
    m = re.search(r'中%s*華%s*民%s*國%s*\d{2,3}%s*年' % ((WS,) * 5), t[len(t) // 3:])
    return len(t) // 3 + m.start() if m else len(t)
def _first(rx, t, a, b):
    m = rx.search(t, a, b); return m
def _seg_end(t, a, b, nxt):
    """一段到哪裡為止：下一個標記或上限"""
    return min([x for x in nxt if x > a] + [b])
def autosum(out, docs, main):
    """沒有人工整理（data_src/<案件>_story.json）的台灣案件：產生「自動摘錄」。
    一句話＝只用欄位（當事人、案由、法院、日期、主文首句）組成；其餘每一段都是逐字原文＋位置，可按「原文」對照。"""
    if not docs: return
    md = next((z for z in docs if z['jid'] == main), None) or docs[-1]
    judg = sorted([z for z in docs if z['kind'] == '判決'], key=lambda z: (z['d8'], z['lv']))
    picks = judg[-6:] or [md]
    if md not in picks and md['kind'] != '判決': picks = picks + [md]
    crim = (main.split(',')[0][3:4] == 'M')
    ps = md.get('parties') or []
    isD = lambda r: bool(re.match(r'^(被|相對人|再審被告|追加被告|反訴被告|債務人|受處分人|受刑人|受判決人)', r)) or ('即被告' in r)
    side_p = [p for p in ps if not isD(p['role']) and not re.search(r'參加人|第三人|參與人|公訴人', p['role'])]
    side_d = [p for p in ps if isD(p['role'])]
    names = lambda L: '、'.join(re.sub(r'[（(][^）)]*[)）]', '', p['name']) for p in L[:3]) + (f'等{len(L)}人' if len(L) > 3 else '')
    cause = re.sub(r'^請求', '', md.get('cause') or '')
    last = picks[-1] if judg else md
    lt = next(z['text'] for z in docs if z['jid'] == last['jid'])
    mm = (last.get('main') or '').strip(); mfirst = re.split(r'(?<=。)', mm)[0][:80] if mm else ''
    res = f"{last['court']}{last['date']}{last['kind']}：「{re.sub(WS + '+', '', mfirst)}」" if mfirst else f"{last['court']}{last['date']}{last['kind']}"
    if crim:
        pro = next((p for p in ps if re.search('公訴人|自訴人', p['role'])), None)
        who = (f"{pro['role']}{pro['name'] if '自訴' in pro['role'] else ''}" if pro else '檢察官')
        one = f"{who}對被告{names(side_d) or '（未載）'}{('提起' + ('自訴' if pro and '自訴' in pro['role'] else '公訴')) }（{cause}）；{res}"
        if pro and '公訴' in pro['role']: one = f"被告{names(side_d) or '（未載）'}{cause}案件；{res}"
    elif side_p and side_d:
        r0, r1 = side_p[0]['role'], side_d[0]['role']
        verb = '起訴請求' if r0 == '原告' else '請求' if r0 in ('聲請人', '債權人') else '與'
        one = f"{r0}{names(side_p)}{verb}{r1}{names(side_d)}{cause}" + ('' if verb != '與' else '事件') + f"；{res}"
    elif side_p or side_d:
        L = side_p or side_d; one = f"{L[0]['role']}{names(L)}{cause}事件；{res}"
    else: one = f"{cause}；{res}"
    keys = []
    inst = []; seen_m = set()
    for z in picks:
        sig = (z['d8'], re.sub(r'\s+', '', z.get('main') or '')[:300])
        if sig in seen_m and sig[1]: continue
        seen_m.add(sig)
        t = next(x['text'] for x in docs if x['jid'] == z['jid']); j = z['jid']
        mh = re.search(r'主%s*文' % WS, t[:8000]); b0 = mh.end() if mh else 0
        if not mh:
            ml = re.search(r'上%s*列' % WS, t[:3000]); b0 = t.find('。', ml.end()) + 1 if ml else 0
        E = _end_of_body(t)
        mt = (z.get('main') or '').strip(); mpos = t.find(mt[:40], b0 - 5 if b0 else 0) if mt else -1
        body0 = mpos + len(mt) if mpos >= 0 else b0
        marks = {}
        for k, rx in (('claim', CLAIM), ('claim2', CLAIM2), ('def', DEF), ('issue', ISSUE), ('agree', AGREE), ('court', COURT_M), ('fact', FACT_M)):
            m = rx.search(t, body0, E)
            if k in ('claim', 'def'):   # 先找標題式（後面接冒號／略以）的，找不到才用第一次出現
                for mm in rx.finditer(t, body0, E):
                    if re.search(r'[：:︰]|略以|則以', mm.group(0)): m = mm; break
            while m and k in ('claim', 'claim2', 'def') and re.search('引用|援用', t[m.end():m.end() + 60].split('。')[0]):
                m = rx.search(t, m.end(), E)   # 「…均引用原判決之記載」不是內容
            while m and k == 'issue' and re.match(r'%s*(?:[^。：:︰]{0,6})(?:判斷|論斷|分述|說明)如下' % WS, t[m.end():m.end() + 14]):
                m = rx.search(t, m.end(), E)   # 「就兩造爭點判斷如下」是理由段的開頭，不是爭點清單
            if m: marks[k] = m
        if 'court' not in marks:
            m = COURT_W.search(t, max([x.end() for k, x in marks.items() if k in ('claim', 'claim2', 'def')] + [body0]), E)
            if m: marks['court'] = m
        if 'issue' in marks and 'court' in marks and marks['issue'].start() > marks['court'].start(): del marks['issue']
        if 'claim' not in marks and 'claim2' in marks: marks['claim'] = marks['claim2']
        if 'def' not in marks and crim:
            m = next((x for x in DEFM.finditer(t, body0, E) if re.search('否認|辯稱', x.group(0))), None) or DEFM.search(t, body0, E)
            if m: marks['defm'] = m
        starts = sorted(m.start() for m in marks.values())
        parts = []
        def seg(k, label, cap=170, n=1, prefer=None, a0=None):
            m = marks.get(k)
            if not m: return
            a = m.end() if a0 is None else a0; b = _seg_end(t, a, E, starts)
            ss = [x for x in _sents(t, a, b) if _ok(t, *x)]
            if not ss: return
            pick = ss[:n]
            if prefer:
                extra = [s for s in ss[n:] if re.search(prefer, t[s[0]:s[1]])][:1]
                pick = pick + extra
            items = []
            for s in pick: items += _q(t, j, s[0], s[1], cap)
            if items: parts.append({'k': label, 'items': items[:3]})
        role_of = lambda m, dflt: re.sub(WS + '+', '', m.group(1)) if m and m.group(1) else dflt
        if crim and 'fact' in marks and marks['fact'].start() < (marks['court'].start() if 'court' in marks else E):
            m = marks['fact']; a = m.end(); b = _seg_end(t, a, E, starts)
            ss = [x for x in _sents(t, a, b) if _ok(t, *x)]
            if ss: parts.append({'k': '犯罪事實', 'items': _q(t, j, ss[0][0], ss[0][1], 200)[:2]})
        if 'claim' in marks:
            m = marks['claim']; lab = role_of(m, '') + '主張' if m.re is CLAIM else re.sub(r'%s+|略以|略稱|意略以|[：:︰]|如附件' % WS, '', m.group(0))
            seg('claim', lab, 170, 1, r'爰依|請求|為此|聲明', a0=m.start() if m.group(0).endswith('如附件') else None)
        if 'def' in marks: seg('def', role_of(marks['def'], '被告') + '抗辯', 170, 1)
        elif 'defm' in marks:
            m = marks['defm']; s = _sents(t, m.start(), _seg_end(t, m.start() + 1, E, starts))
            if s: parts.append({'k': '被告辯解', 'items': _q(t, j, s[0][0], s[0][1], 170)[:2]})
        if 'issue' in marks: seg('issue', '爭點', 220, 3)
        else:
            qs = [m for m in QUES.finditer(t, marks['court'].end(), min(E, marks['court'].end() + 6000)) if re.search('有無|是否|可否|應否|得否|如何|為何|何者', m.group(1)) and not re.search('[：:︰【】\\[\\]]', m.group(1))][:4] if 'court' in marks else []
            if qs: parts.append({'k': '爭點', 'items': [{'q': m.group(1), 'jid': j, 'pos': m.start(1)} for m in qs]})
            elif 'agree' in marks: seg('agree', '不爭執事項', 120, 2)
        # 法院判斷：理由段裡的關鍵句（經查／是以／從而…開頭，或含「無據」「應可採信」等結論語）
        ca = marks['court'].end() if 'court' in marks else max([m.end() for m in marks.values()] + [body0])
        ss = _sents(t, ca, E); cand = []
        concl = None
        for i, (a, e) in enumerate(ss):
            a2, e2 = _trim(t, a, e); s = t[a2:e2]
            if len(s) < 18: continue
            if re.match(r'^(綜上所述|綜上)', s) and not re.search(r'判決如主文|裁定如主文', s): concl = (a, e); continue
            if re.search(r'據上論結|據上論斷|判決如主文|裁定如主文', s) or (re.search(r'訴訟費用|假執行|附此敘明|不逐一論|爰依|如主文所示', s) and not KEY_IN.search(s[:60])): continue
            if s.endswith('？') or not re.match(r'^[一-鿿「『（(]', s): continue
            sc = (3 if KEY_HEAD.match(s) else 0) + (2 if KEY_IN.search(s) else 0) - (4 if re.match(r'^[惟然又次再另復]?按', s) else 0) + i / max(1, len(ss))
            if sc >= 2: cand.append((sc, a, e))
        top = sorted(sorted(cand, reverse=True)[:3], key=lambda x: x[1])
        items = []
        for _, a, e in top: items += _q(t, j, a, e, 170)[:2]
        if items: parts.append({'k': '法院判斷', 'items': items[:5]})
        if concl: parts.append({'k': '結論', 'items': _q(t, j, concl[0], concl[1], 170)[:2]})
        if mt and mpos >= 0: parts.append({'k': '主文', 'items': _q(t, j, mpos, mpos + min(len(mt), 400), 400)[:2]})
        il = _ilv(j, z['lv'])
        inst.append({'lv': ILV[il], 'court': z['court'], 'no': z['no'], 'kind': z['kind'], 'date': z['date'], 'jid': j, 'parts': parts})
        # 關鍵數字：聲明／主文裡的金額、刑度（逐字）
        if len(keys) < 4:
            cm = marks.get('claim')
            if cm and not crim:
                sm = re.search(r'聲明%s*[：:]' % WS, t[cm.end():_seg_end(t, cm.end(), E, starts)])
                if sm:
                    a = cm.end() + sm.end(); e = t.find('。', a); e = e + 1 if e > 0 else a + 200
                    for m in AMT.finditer(t, a, e):
                        v = re.sub(WS + '+', '', m.group(0))
                        if re.search('費用|裁判費|擔保', t[max(a, m.start() - 12):m.start()]): continue
                        if len(keys) < 4 and not any(k['v'] == v for k in keys):
                            ls = max(t.rfind('；', a, m.start()) + 1, t.rfind('：', a, m.start()) + 1, a)
                            le = min([x for x in (t.find('；', m.end(), e), t.find('，', m.end(), e)) if x > 0] + [e])
                            keys.append({'v': v, 'k': f"{role_of(cm, '原告')}請求（{ILV[il]}）", 'q': t[ls:le].strip(), 'jid': j, 'pos': ls + (len(t[ls:le]) - len(t[ls:le].lstrip()))}); break
            if mt and mpos >= 0:
                for m in (PEN if crim else AMT).finditer(t, mpos, mpos + len(mt)):
                    v = re.sub(WS + '+', '', m.group(0))
                    if not crim and re.search('費用|裁判費|擔保', t[max(mpos, m.start() - 12):m.start()]): continue
                    if len(keys) < 4 and not any(k['v'] == v for k in keys):
                        ls = max(t.rfind('。', mpos, m.start()) + 1, mpos); le = t.find('。', m.end(), mpos + len(mt)); le = le + 1 if le > 0 else mpos + len(mt)
                        who = max(((t.rfind(p['name'], max(mpos, ls - 80), m.start()), p['name']) for p in (side_d if crim else [])), default=(-1, ''))
                        keys.append({'v': v, 'k': (who[1] + '・' if who[0] >= 0 else '') + f"{ILV[il]}主文", 'q': t[ls:le].strip(), 'jid': j, 'pos': ls + (len(t[ls:le]) - len(t[ls:le].lstrip()))})
                        if crim: continue
                        break
    out['autosum'] = {'one': one, 'keys': keys[:4], 'instances': inst, 'crim': crim,
                      'label': '自動摘錄（原文節錄，未經人工整理）'}

def court_of(t, code):
    """COURT 表沒有的法院：取裁判開頭「XX法院（民事／刑事）判決」的法院名（原文欄位）"""
    h = re.sub(r'\s+', '', t[:80])
    m = re.match(r'(.{2,20}?法院(?:.{2,3}分院)?)(?=民事|刑事|行政|判決|裁定|$)', h)
    return m.group(1) if m else code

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
        code = p[0]; t80 = re.sub(r'\s+', '', t[:120]); kind = '判決' if '判決' in t80 else '裁定' if '裁定' in t80 else ''
        main = (re.search(r'主\s*文(.*?)(?:(?<=。)\s*|\s+)(?:(?:犯\s*罪\s*)?(?:事\s*實|理\s*由)(?=[\s一壹及、]))', t[:20000], re.S) or re.search(r'主\s*文(.*?)(?:事\s*實|理\s*由)', t[:20000], re.S))
        mh = re.search(r'主[\s\u3000\xa0]*文', t[:8000]); head = t[:mh.start()] if mh else t[:1500]
        docs.append({'jid': x['jid'], 'court': COURT.get(code[:3]) or court_of(t, code), 'lv': LEVEL(code), 'no': f'{p[1]}年度{p[2]}字第{p[3]}號', 'kind': kind,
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
    ph = photos_for([z['jid'] for z in docs])
    if ph: out['photos'] = ph
    attach_story(out, case, docs, idx['main'])
    if 'story' not in out: autosum(out, docs, idx['main'])
    autofill(out, case)
    os.makedirs(os.path.join(ROOT, 'docs', 'data'), exist_ok=True)
    texts = {z['jid']: z.pop('text') for z in docs}
    json.dump(out, open(os.path.join(ROOT, 'docs', 'data', f'{case}.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    json.dump(texts, open(os.path.join(ROOT, 'docs', 'data', f'{case}_text.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    print(case, '裁判', len(docs), '未公開', len(hidden), '圖', len(out.get('graph', {}).get('edges', [])) if 'graph' in out else '-')
    return out

_NB = None
def notable():
    """知名案件索引（加密檔），用來取案件當事人的授權照片"""
    global _NB
    if _NB is None:
        _NB = []
        try:
            import base64, gzip
            from cryptography.hazmat.primitives.ciphers.aead import AESGCM
            k = os.environ.get('MM_KEY') or open(os.path.expanduser('~/Library/Kaoshi/cases-key.txt')).read().strip(); b = open(os.path.join(ROOT, 'docs', 'data', 'notable.enc'), 'rb').read()
            _NB = json.loads(gzip.decompress(AESGCM(base64.urlsafe_b64decode(k + '=' * (-len(k) % 4))).decrypt(b[:12], b[12:], b'cases')))['L']
        except Exception as e: print('索引讀不到', repr(e)[:80])
    return _NB
def photos_for(jids):
    """依案號對到索引裡的案件 → {當事人姓名: {src, credit, url, lic}}；只有維基共享資源、授權允許再利用、且條目本身連到的本人"""
    ks = {','.join(j.split(',')[:4]) for j in jids if j}
    for e in notable():
        if e.get('img') and ks & {d[2] for d in e['dk']}:
            return {n: {'src': i['src'], 'credit': f"{i.get('by') or '維基共享資源'}（維基共享資源）", 'url': i['url'], 'lic': i['lic']} for n, i in e['img'].items()}
    return {}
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
        for k, v in [('SUPERSEDING INDICTMENT', '取代起訴書'), ('INDICTMENT', '起訴書'), (r'(?<!FOR )(FINAL |AMENDED |CONSENT |DEFAULT )?JUDGMENT (IN A (CRIMINAL|CIVIL)|AS TO|AGAINST|AND COMMITMENT)|FINAL JUDGMENT', '判決'), (r'JURY VERDICT|VERDICT (FORM|SHEET)', '陪審團裁決'), ('PLEA', '認罪相關'), ('SENTENC', '量刑相關'), ('PROTECTIVE ORDER', '保護令'), ('ORDER', '法院命令'), ('MOTION', '聲請'), ('VIA ECF', '書狀／信函'), ('LETTER', '書狀／信函'), ('TRANSCRIPT', '筆錄')]:
            if (re.search(k, u) and not (v == '判決' and re.search(r'MOTION|MEMORANDUM|LETTER|BRIEF', u))) if '(' in k else k in u: return v      # 「量刑」「判決」只在標題層級才算，避免把書狀當成判決
        return '法院文件'
    seen = set()
    for f in sorted(glob.glob(os.path.join(d, 'cl_*.json'))):
        c = json.load(open(f)); t = c.get('text') or ''
        sig = (c['date'], c.get('doc') or c['url']) if (t or c.get('snip')) or c.get('doc') else (c['date'], c.get('docket') or c['url'].split('#')[0])      # 同一天、沒有公開全文的案卷紀錄只列一筆
        if sig in seen: continue
        seen.add(sig)
        no = re.search(r'Case\s+(\S+)\s+Document\s+(\d+)', t or c.get('snip', ''))
        dt = c['date'].replace('-', '.')
        docs.append({'jid': 'cl_' + os.path.basename(f)[3:-5], 'court': court_zh(c.get('court', '')), 'lv': 1, 'no': (f'{no.group(1)} 第 {no.group(2)} 號文件' if no else (f"第 {c['doc']} 號文件" if c.get('doc') else '案卷紀錄')),
                     'kind': kind_of(t or c.get('snip', ''), c.get('desc', '') + ' ' + c.get('snip', '')), 'date': dt, 'd8': dt.replace('.', ''), 'cause': c.get('desc', ''),
                     'main': (t or c.get('snip', ''))[:400] or '法院系統有這筆紀錄，但全文尚未公開到 RECAP 免費資料庫（要在 PACER 付費才能看）。', 'parties': [], 'laws': [],
                     'url': c.get('pdf') or c['url'], 'att': [], 'text': t or c.get('snip', ''), 'src': 'CourtListener（Free Law Project）'})
    docs.sort(key=lambda z: (z['d8'], z['kind'] != '起訴書（取代起訴書）'))
    mj = 'indictment' if any(z['jid'] == 'indictment' for z in docs) else next((z['jid'] for z in docs if '起訴書' in z['kind'] and z.get('text')), None) or next((z['jid'] for z in docs[::-1] if z.get('text')), docs[0]['jid'] if docs else '')      # 使用者新增的案件不一定有起訴書全文
    out = {'case': case, 'type': 'us', 'main': mj, 'checked': idx.get('checked') or idx.get('cl_checked'), 'built': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'), 'docs': docs, 'hidden': []}
    src = os.path.join(ROOT, 'data_src', f'{case}_main.json')
    if os.path.exists(src):
        g = json.load(open(src)); bad = len(verify(g, docs, mj))
        ids = {n['id'] for n in g['nodes']}; g['edges'] = [e for e in g['edges'] if e['from'] in ids and e['to'] in ids]
        out['graph'] = g; out['graph_dropped'] = bad
    attach_story(out, case, docs, mj)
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
        for r in ins['irac']:
            for w in r.get('why') or []: one(w, 'q', 'why')
    for sg in st.get('stages', []):
        for it in sg.get('items', []): one(it, 'q', 'stages')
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
