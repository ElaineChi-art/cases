"""案件資料庫：把各案件檔正規化成關聯式資料表（第三正規化），跑完整性檢查，輸出給 App 查詢用的 docs/data/db.json（加密後發布）。
資料表與設計理由見 _private/db/DESIGN.md。用法：python3 build/db.py [check]
  - 先跑 parse.py（docs/data/<案件>.json 要在）
  - check：只檢查、印出問題，不輸出"""
import os, re, sys, json, ast, glob, sqlite3, unicodedata
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); D = os.path.join(ROOT, 'docs', 'data')
sys.path.insert(0, os.path.join(ROOT, 'build'))
from hearing import CRT, crt_of

SCHEMA = '''
PRAGMA foreign_keys = ON;
CREATE TABLE court   (code TEXT PRIMARY KEY, name TEXT NOT NULL, sys TEXT NOT NULL);
CREATE TABLE matter  (id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE "case"  (id TEXT PRIMARY KEY, matter_id TEXT NOT NULL REFERENCES matter(id), sys TEXT NOT NULL, title TEXT NOT NULL, main_jid TEXT);
CREATE TABLE docket  (id TEXT PRIMARY KEY, court_code TEXT NOT NULL REFERENCES court(code), year TEXT, word TEXT, no TEXT, label TEXT NOT NULL, public INTEGER NOT NULL);
CREATE TABLE case_docket (case_id TEXT NOT NULL REFERENCES "case"(id), docket_id TEXT NOT NULL REFERENCES docket(id), PRIMARY KEY (case_id, docket_id));
CREATE TABLE document (key TEXT PRIMARY KEY, jid TEXT NOT NULL, case_id TEXT NOT NULL REFERENCES "case"(id), docket_id TEXT NOT NULL REFERENCES docket(id), kind TEXT, d8 TEXT, cause TEXT, url TEXT, len INTEGER);
CREATE TABLE party   (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, kind TEXT NOT NULL);
CREATE TABLE party_alias (alias TEXT NOT NULL, party_id INTEGER NOT NULL REFERENCES party(id), case_id TEXT NOT NULL REFERENCES "case"(id), PRIMARY KEY (alias, case_id));
CREATE TABLE case_party (case_id TEXT NOT NULL REFERENCES "case"(id), party_id INTEGER NOT NULL REFERENCES party(id), role TEXT NOT NULL, src TEXT NOT NULL, PRIMARY KEY (case_id, party_id));
CREATE TABLE case_alias (case_id TEXT NOT NULL REFERENCES "case"(id), alias TEXT NOT NULL, PRIMARY KEY (case_id, alias));
CREATE TABLE doc_party (doc TEXT NOT NULL REFERENCES document(key), party_id INTEGER NOT NULL REFERENCES party(id), role TEXT NOT NULL, PRIMARY KEY (doc, party_id, role));
CREATE TABLE statute (id INTEGER PRIMARY KEY, law TEXT NOT NULL, art TEXT NOT NULL, UNIQUE (law, art));
CREATE TABLE doc_statute (doc TEXT NOT NULL REFERENCES document(key), statute_id INTEGER NOT NULL REFERENCES statute(id), n INTEGER NOT NULL, PRIMARY KEY (doc, statute_id));
CREATE TABLE hearing (id INTEGER PRIMARY KEY, docket_id TEXT NOT NULL REFERENCES docket(id), d8 TEXT NOT NULL, t TEXT, room TEXT, kind TEXT);
CREATE TABLE news    (id INTEGER PRIMARY KEY, case_id TEXT NOT NULL REFERENCES "case"(id), d8 TEXT, src TEXT, title TEXT NOT NULL, url TEXT);
CREATE INDEX ix_doc_docket ON document(docket_id); CREATE INDEX ix_dp_party ON doc_party(party_id); CREATE INDEX ix_ds_stat ON doc_statute(statute_id);
CREATE INDEX ix_docket_no ON docket(year, word, no); CREATE INDEX ix_hear_docket ON hearing(docket_id);
'''
CASE_ALIAS = {'c2': ['輝達走私', 'Nvidia smuggling', 'Supermicro', '美超微']}   # 舊版 search.js 寫死的別名，原樣搬過來
NFKC = lambda s: unicodedata.normalize('NFKC', s or '')
LAWS = sorted({l.strip() for l in open(os.path.join(ROOT, 'build', 'lawnames.txt')) if l.strip()} | {'刑法', '憲法', '民法'}, key=len, reverse=True)
ART = re.compile(r'第\s*(\d+)\s*條(?:\s*之\s*(\d+))?')
CN = {'零': 0, '〇': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9}
def cnum(s):
    """一百七十四 → 174（裁判主文常用國字）"""
    if s.isdigit(): return int(s)
    n = 0; cur = 0
    for ch in s:
        if ch in CN: cur = CN[ch]
        elif ch == '十': n += (cur or 1) * 10; cur = 0
        elif ch == '百': n += (cur or 1) * 100; cur = 0
        elif ch == '千': n += (cur or 1) * 1000; cur = 0
    return n + cur
ART_CN = re.compile(r'第([0-9一二三四五六七八九十百千〇零]+)條(?:之([0-9一二三四五六七八九十]+))?')
LAWRX = re.compile('(' + '|'.join(re.escape(x) for x in LAWS) + r')(?:（[^）]{0,20}）)?(?:\d+年\d+月\d+日修正(?:公布|施行)?(?:前|後)?之?)?')

def statutes(text):
    """找出「法律名稱＋第N條（之M）」，同一句後面接連的「第X條、第Y條」也算同一部法律。回傳 {(法律, 條): 次數}"""
    out = {}; t = re.sub(r'\s+', '', NFKC(text)); last = None
    hits = sorted([(m.start(), m.end(), m[1]) for m in LAWRX.finditer(t)] + [(m.start(), m.end(), None) for m in re.finditer(r'同(?:法|條例)', t)])
    for s, e, law in hits:
        if law is None:
            if not last: continue
            law = last      # 「同法第X條」指前面最近提到的那部法律
        law = {'中華民國刑法': '刑法', '中華民國憲法': '憲法'}.get(law, law); last = law; i = e; k = 0
        while k < 6:
            a = ART_CN.match(t, i)
            if not a: break
            art = str(cnum(a[1])) + (('之' + str(cnum(a[2]))) if a[2] else '')
            out[(law, art)] = out.get((law, art), 0) + 1; k += 1
            i = a.end(); r = re.match(r'(?:第[0-9一二三四五六七八九十]+項)?(?:第[0-9一二三四五六七八九十]+款)?(?:前段|後段|但書)?[、及與或暨,，]', t[i:])
            if not r: break
            i += r.end()
    return out

def parse_list(v):
    if isinstance(v, list): return v
    if not v: return []
    try: return json.loads(v)
    except Exception:
        try: return ast.literal_eval(v)
        except Exception: return []

def kind_of(name):
    if re.search(r'(公司|銀行|基金會|中心|協會|事務所|集團|商$|Inc|LLC|Ltd|Corp)', name): return '法人'
    if re.search(r'(委員會|部$|署$|局$|法院|檢察|政府|公所|United States|美國)', name): return '機關'
    return '自然人'

def build():
    P = []; N = []   # P：完整性問題；N：提醒
    db = sqlite3.connect(':memory:'); db.executescript(SCHEMA); X = db.execute
    CFG = json.load(open(os.path.join(ROOT, 'data_src', 'cases.json')))
    ids = {c['id'] for c in CFG}
    files = {os.path.basename(f)[:-5] for f in glob.glob(D + '/*.json') if not re.search(r'(_text|^index|^notable|^hearings|^db|^major)\.json$', os.path.basename(f))}
    for o in sorted(files - ids): P.append(f'孤兒檔：docs/data/{o}.json 不在追蹤清單（data_src/cases.json），應刪除')
    name_court = {v: k for k, v in CRT.items() if len(k) > 2}; name_court.update({v: f'臺灣{k}地方法院' for k, v in CRT.items() if len(k) == 2})
    def court(code, name, sys_):
        if not X('SELECT 1 FROM court WHERE code=?', (code,)).fetchone(): X('INSERT INTO court VALUES (?,?,?)', (code, name, sys_))
    def docket(did, code, y, w, n, label, pub):
        r = X('SELECT public FROM docket WHERE id=?', (did,)).fetchone()
        if not r: X('INSERT INTO docket VALUES (?,?,?,?,?,?,?)', (did, code, y, w, n, label, pub))
        elif pub and not r[0]: X('UPDATE docket SET public=1 WHERE id=?', (did,))
    pid = {}
    def party(name):
        name = re.sub(r'^[\ue000-\uf8ff\s⒈-⒛）)、，,]+|[\ue000-\uf8ff\s（(、，,]+$', '', name)   # 裁判書排版用的造字項目符號（如 ⒈）黏在名字前面，會讓同一人變兩個
        if name not in pid:
            X('INSERT INTO party (name, kind) VALUES (?,?)', (name, kind_of(name))); pid[name] = X('SELECT last_insert_rowid()').fetchone()[0]
        return pid[name]
    texts = {}
    for c in CFG:
        f = os.path.join(D, c['id'] + '.json')
        if not os.path.exists(f): P.append(f'{c["id"]}：在追蹤清單，但沒有 docs/data/{c["id"]}.json（還沒抓或 parse）'); continue
        d = json.load(open(f)); us = c.get('type') == 'us'; S = d.get('story') or {}
        title = (S.get('title') or c.get('t') or c['id']).replace('始末及現階段案件進度', '')
        mname = title.split('：')[0] if '：' in title else title
        X('INSERT OR IGNORE INTO matter VALUES (?,?)', ('m:' + mname, mname))
        X('INSERT INTO "case" VALUES (?,?,?,?,?)', (c['id'], 'm:' + mname, 'us' if us else 'tw', title, d.get('main')))
        tf = os.path.join(D, c['id'] + '_text.json'); texts[c['id']] = json.load(open(tf)) if os.path.exists(tf) else {}
        for z in d.get('docs') or []:
            if us:
                no = re.sub(r'\s*第\s*\d+\s*號文件.*$', '', z.get('no') or '').strip() or 'US'; code = 'US:' + (z.get('court') or '美國法院')
                court(code, z.get('court') or '美國法院', 'us'); did = code + '|' + no; docket(did, code, '', '', no, f'{z.get("court", "")} {no}', 1)
            else:
                p = z['jid'].split(','); code = p[0]
                court(code, z.get('court') or name_court.get(code[:3], code), code[3:])
                did = ','.join(p[:4]); docket(did, code, p[1], p[2], p[3], f'{z.get("court", "")} {z.get("no", "")}', 1)
            X('INSERT OR IGNORE INTO case_docket VALUES (?,?)', (c['id'], did))
            key = z['jid'] if not us else c['id'] + '/' + z['jid']      # 美國文件代號（indictment、cl_…）只在案件內唯一，加上案件代號才是主鍵
            if X('SELECT 1 FROM document WHERE key=?', (key,)).fetchone(): P.append(f'{c["id"]}：裁判 {z["jid"]} 同時出現在兩件追蹤案件'); continue
            X('INSERT INTO document VALUES (?,?,?,?,?,?,?,?,?)', (key, z['jid'], c['id'], did, z.get('kind'), z.get('d8'), z.get('cause'), z.get('url'), z.get('len')))
            raw = z.get('parties')
            if isinstance(raw, str) and raw.strip(): P.append(f'{c["id"]}：裁判 {z["jid"]} 的當事人欄位是文字字串而不是清單（違反第一正規化），已在這裡轉換')
            for q in parse_list(raw):
                if isinstance(q, dict) and q.get('name'): X('INSERT OR IGNORE INTO doc_party VALUES (?,?,?)', (key, party(q['name']), q.get('role') or ''))
            for (law, art), n in statutes(texts[c['id']].get(z['jid'], '')).items():
                X('INSERT OR IGNORE INTO statute (law, art) VALUES (?,?)', (law, art)); sid = X('SELECT id FROM statute WHERE law=? AND art=?', (law, art)).fetchone()[0]
                X('INSERT INTO doc_statute VALUES (?,?,?)', (key, sid, n))
        for h in d.get('hidden') or []:      # 歷審清單上還沒公開裁判的案號
            m = re.match(r'(\S+?法院\S*)\s+(?:\S+庭\s+)?(\d+)\s*年度\s*(\S+)\s*字第\s*(\d+)\s*號', h); code = m and crt_of(m[1])
            if not code: continue
            code += (d.get('main') or 'xxxV')[3]; court(code, m[1], code[3:]); did = f'{code},{m[2]},{m[3]},{m[4]}'
            docket(did, code, m[2], m[3], m[4], f'{m[1]} {m[2]}年度{m[3]}字第{m[4]}號', 0); X('INSERT OR IGNORE INTO case_docket VALUES (?,?)', (c['id'], did))
        # 整理版的人物簡稱（例「康友公司」）對到裁判上的全名：簡稱是全名的一部分，而且只對到一個人
        names = [r[0] for r in X('SELECT DISTINCT p.name FROM party p JOIN doc_party dp ON dp.party_id=p.id JOIN document d ON d.key=dp.doc JOIN case_docket cd ON cd.docket_id=d.docket_id WHERE cd.case_id=?', (c['id'],))]
        for q in (S.get('quick') or {}).get('people') or []:
            nm = re.sub(r'[（(].*$', '', q.get('name') or '').strip()
            if not nm or nm in names: continue
            core = re.sub(r'(公司|股份有限公司)$', '', nm)
            hit = [x for x in names if core and core in x]
            if len(hit) == 1: X('INSERT OR IGNORE INTO party_alias VALUES (?,?,?)', (nm, pid[hit[0]], c['id']))
        def split_name(s):
            s = (s or '').strip(); m = re.match(r'^([^（(]+)[（(]([^）)]*)[）)]?', s)
            if not m: return s, []
            al = []
            for a in re.split(r'[，,、；;]', m[2]):
                a = re.sub(r'^(又名|亦稱|即|英文名|簡稱)', '', a.strip()).replace('“', '').replace('”', '').replace('"', '').strip()
                if a and not re.search(r'譯|起訴書稱|以下|下稱', a) and len(a) >= 2: al.append(a)
            return m[1].strip(), al
        def en_forms(en):   # 'Yih-Shyan “Wally” Liaw' → 全名、暱稱＋姓
            en = re.sub(r'[（(].*$', '', en).strip(); nick = re.search(r'[“"]([^”"]+)[”"]', en); full = re.sub(r'\s+', ' ', en.replace('“', '').replace('”', '').replace('"', '')).strip()
            out = [full] if full else []
            if nick and full.split(): out.append(nick[1] + ' ' + full.split()[-1])
            if full.split() and len(full.split()[-1]) >= 4: out.append(full.split()[-1])   # 起訴書多半只寫姓（LIAW）；App 只在這個人自己的案件裡用姓去找
            return out
        def add_case_party(name, role, src, al=()):
            name = re.sub(r'^(被告|共犯|原告)', '', name).strip()
            if len(name) < 2 or re.search(r'未具名|至共犯', name): return
            core = re.sub(r'(公司|股份有限公司)$', '', name)
            hit = [x for x in names if x == name] or [x for x in names if core and core in x]
            pidv = pid[hit[0]] if len(hit) == 1 else party(name)
            X('INSERT OR IGNORE INTO case_party VALUES (?,?,?,?)', (c['id'], pidv, (role or '')[:60], src))
            for a in al:
                if a != X('SELECT name FROM party WHERE id=?', (pidv,)).fetchone()[0]: X('INSERT OR IGNORE INTO party_alias VALUES (?,?,?)', (a, pidv, c['id']))
        for q in (S.get('quick') or {}).get('people') or []:
            nm, al = split_name(q.get('name')); add_case_party(nm, re.split(r'[；;]', q.get('role') or '')[0], '案情整理', al)
        for b in (S.get('chart') or {}).get('boxes') or []:
            L = b.get('lines') or []
            if L: nm, al = split_name(L[0]); add_case_party(nm, L[1] if len(L) > 1 else '', '關係圖', al if len(al) == 1 and re.fullmatch(r"[A-Za-z][A-Za-z0-9 .&'-]+", al[0]) else [])   # 關係圖括號多半是說明，只收單一英文名
        for a in S.get('aka') or []:
            if isinstance(a, dict) and a.get('zh'):
                nm, _ = split_name(a['zh']); r = X('SELECT id FROM party WHERE name=?', (nm,)).fetchone()
                if r:
                    for e in en_forms(a.get('en') or ''): X('INSERT OR IGNORE INTO party_alias VALUES (?,?,?)', (e, r[0], c['id']))
        for a in [c.get('t') or '', S.get('title') or ''] + CASE_ALIAS.get(c['id'], []):
            if a: X('INSERT OR IGNORE INTO case_alias VALUES (?,?)', (c['id'], a))
        for n in d.get('news') or []:
            X('INSERT INTO news (case_id, d8, src, title, url) VALUES (?,?,?,?,?)', (c['id'], re.sub(r'\D', '', n.get('date') or '')[:8], n.get('src') or n.get('source'), n.get('title') or '', n.get('url')))
    HJ = load_hearings(D)
    if HJ:
        for cid, r in (HJ.get('L') or {}).items():
            if cid not in ids: P.append(f'庭期：{cid} 已不在追蹤清單，庭期資料是孤兒'); continue
            for h in r.get('h') or []:
                m = re.match(r'(\d+)年度(.+?)字第(\d+)號', h.get('no') or ''); code = crt_of(h.get('court') or '')
                if not (m and code): continue
                row = X("SELECT d.id FROM docket d JOIN case_docket cd ON cd.docket_id=d.id WHERE cd.case_id=? AND d.year=? AND d.word=? AND d.no=? AND substr(d.court_code,1,3)=?", (cid, m[1], m[2], m[3], code)).fetchone()
                if not row: P.append(f'庭期：{cid} 的 {h.get("court")} {h.get("no")} 找不到對應案號'); continue
                X('INSERT INTO hearing (docket_id, d8, t, room, kind) VALUES (?,?,?,?,?)', (row[0], h['d8'], h.get('t'), h.get('room'), h.get('kind')))
    # ── 完整性檢查 ──
    for r in X('PRAGMA foreign_key_check'): P.append(f'外部鍵錯誤：{r}')
    for did, n in X('SELECT docket_id, COUNT(*) FROM case_docket GROUP BY docket_id HAVING COUNT(*)>1'):
        cs = [r[0] for r in X('SELECT case_id FROM case_docket WHERE docket_id=?', (did,))]; P.append(f'同一案號 {did} 出現在 {n} 件追蹤：{cs}（可能是同一案件重複追蹤，或確實是歷審相連，請確認）')
    nm = [r[0] for r in X('SELECT name FROM party WHERE kind="自然人"')]
    for i, a in enumerate(nm):
        for b in nm[i + 1:]:
            if len(a) == len(b) == 3 and sum(x != y for x, y in zip(a, b)) == 1 and a[0] == b[0]: N.append(f'當事人姓名只差一字（多半是不同的人，僅供確認）：{a}／{b}')
    return db, P, texts, N

def load_hearings(D):
    """庭期：有這次抓的 hearings.json 就用；雲端連不上庭期表時沒有明文檔，改讀上次加密存好的 hearings.enc"""
    f = os.path.join(D, 'hearings.json')
    if os.path.exists(f): return json.load(open(f))
    e = os.path.join(D, 'hearings.enc')
    if not os.path.exists(e): return {}
    import gzip, base64
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    k = os.environ.get('MM_KEY') or open(os.path.expanduser('~/Library/Kaoshi/cases-key.txt')).read().strip(); b = open(e, 'rb').read()
    return json.loads(gzip.decompress(AESGCM(base64.urlsafe_b64decode(k + '=' * (-len(k) % 4))).decrypt(b[:12], b[12:], b'cases')))

def export(db):
    """給 App 的格式：每張表一個陣列（欄位順序寫在 cols），App 載入時建 Map 當索引"""
    out = {'v': 1, 'T': {}}
    for t in ('court', 'matter', 'case', 'docket', 'case_docket', 'document', 'party', 'party_alias', 'doc_party', 'case_party', 'case_alias', 'statute', 'doc_statute', 'hearing', 'news'):
        cur = db.execute(f'SELECT * FROM "{t}"'); out['T'][t] = {'cols': [x[0] for x in cur.description], 'rows': cur.fetchall()}
    json.dump(out, open(os.path.join(D, 'db.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    return out

if __name__ == '__main__':
    db, P, _, N = build()
    for t in ('case', 'docket', 'document', 'party', 'doc_party', 'case_party', 'case_alias', 'statute', 'doc_statute', 'hearing', 'news', 'party_alias'):
        print(t, db.execute(f'SELECT COUNT(*) FROM "{t}"').fetchone()[0], end='｜')
    print(); print('\n'.join(P) or '完整性檢查：沒有問題'); print('\n'.join(N))
    if sys.argv[1:] != ['check']: export(db); print('輸出 docs/data/db.json', os.path.getsize(os.path.join(D, 'db.json')) // 1024, 'KB')
