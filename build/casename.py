"""從判決抓當事人 → 判斷有沒有大家熟知的案名（維基百科條目）→ 產生好認的名稱。"""
import re, json, urllib.request, urllib.parse
ROLES = ['再審原告','再審被告','被上訴人','上訴人','被抗告人','抗告人','原告','被告','聲請人','相對人','自訴人','債權人','債務人','參加人']
SKIP = ['代理人','辯護人','代表人','輔佐人','公訴人','檢察官','律師']
def spaced(w): return r'\s*'.join(map(re.escape, w))
ROLE_RE = re.compile('(' + '|'.join(spaced(r) for r in ROLES) + r')\s+(?:兼[^\s]{0,6}\s+)?([一-鿿A-Za-z][一-鿿A-Za-z0-9·．\.（）()\-]{1,30})')
def parties(text):
    head = text[:3000]
    m = re.search(r'上\s*列|主\s*文', head); head = head[:m.start()] if m else head
    head = re.sub(r'(律師|代理人|辯護人|代表人)', r' \1 ', head)
    out = {}
    for m in ROLE_RE.finditer(head):
        role = re.sub(r'\s', '', m.group(1)); name = m.group(2)
        name = re.split(r'(訴訟代理人|選任辯護人|指定辯護人|法定代理人|複代理人|代表人|輔佐人|男|女|住|設|身分證)', name)[0]
        if len(name) < 2 or any(s in name for s in SKIP) or re.match(r'^(即|兼|上|同|共|等)', name): continue
        L = out.setdefault(role, [])
        if name not in L: L.append(name)
    return out
UA = {'User-Agent': 'case-tracker/1.0 (personal legal research; contact via github ElaineChi-art)'}
def wiki_search(q, n=8, tries=3):
    for k in range(tries):
        try: return _wiki(q, n)
        except Exception:
            if k == tries - 1: raise
            import time; time.sleep(2 * (k + 1))
def _wiki(q, n):
    u = 'https://zh.wikipedia.org/w/api.php?' + urllib.parse.urlencode({'action': 'query', 'list': 'search', 'srsearch': q, 'srlimit': n, 'format': 'json'})
    j = json.loads(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=20).read())
    return [(x['title'], re.sub(r'<[^>]+>', '', x['snippet'])) for x in j.get('query', {}).get('search', [])]
def zh_tw(title):
    try:
        u = 'https://zh.wikipedia.org/w/api.php?' + urllib.parse.urlencode({'action': 'parse', 'page': title, 'prop': 'displaytitle', 'variant': 'zh-tw', 'format': 'json', 'redirects': 1})
        t = json.loads(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=20).read())['parse']['displaytitle']
        return re.sub(r'<[^>]+>', '', t)
    except Exception: return title
CASE_END = re.compile(r'(案|弊案|案件|事件|官司|訴訟|醜聞)$')
def famous(names, extra=''):
    """回傳 (維基案名, 條目名) 或 None。條件：條目名以案/事件結尾，且條目摘要裡出現至少兩位當事人（只有一位當事人時，條目名本身要含他）。"""
    names = [n for n in names if 2 <= len(n) <= 12][:8]
    if not names: return None
    q = ' '.join(names[:3]) + (' ' + extra if extra else '')
    best = None
    for title, snip in wiki_search(q):
        if not CASE_END.search(title): continue
        hit = sum(1 for n in names if n in snip or n in title)
        ok = hit >= 2 or (len(names) == 1 and names[0] in title)
        if ok and (not best or hit > best[0]): best = (hit, title)
    return best and zh_tw(best[1])
def short_cause(c):
    c = re.sub(r'(等|請求|事件)$', '', c or ''); c = re.sub(r'^請求', '', c)
    return c[:12]
def suggest(text, cause, sys_, kw=''):
    P = parties(text)
    plain = None
    pl = P.get('原告') or P.get('上訴人') or P.get('再審原告') or P.get('聲請人') or P.get('自訴人') or P.get('抗告人')
    df = P.get('被告') or P.get('被上訴人') or P.get('再審被告') or P.get('相對人') or P.get('被抗告人')
    crim = sys_ == 'M'
    if crim and df: plain = f"{df[0]}{'等' + str(len(df)) + '人' if len(df) > 1 else ''}{short_cause(cause)}案"
    elif pl and df: plain = f"{pl[0]}告{df[0]}{short_cause(cause)}案"
    elif df or pl: plain = f"{(df or pl)[0]}{short_cause(cause)}案"
    names = (df or []) + (pl or []) if crim else (pl or []) + (df or [])
    names = [n for n in names if not re.search(r'(檢察|法院|政府|部$|署$)', n)]
    fam = None
    try: fam = famous(names)
    except Exception: pass
    kwn = kw[:20] + ('' if not kw or CASE_END.search(kw[:20]) else '案')
    return {'name': fam or plain or kwn, 'famous': fam, 'plain': plain, 'parties': P}
