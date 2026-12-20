"""雲端深度整理的語言模型：Google Gemini API（免費額度，金鑰在 GitHub secret GEMINI_API_KEY）。
不需要她的 Mac、不用 Claude 額度。curate.py 在設了 GEMINI_API_KEY 時改叫這裡。

一次把「整理規則＋範例＋全部裁判全文」送進去（Gemini 可讀百萬 token），要它直接回 story.json；
檢查不通過時把現有 JSON 與問題清單送回去修，最多 4 輪（書 p.453：失敗重試有上限）。
案件太大時先「每份裁判各自摘要重點與可引的原文」（map），再整併（reduce）（書 p.513、p.562）。"""
import os, re, json, time, urllib.request, urllib.error

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = 'https://generativelanguage.googleapis.com/v1beta'
KEY = lambda: os.environ['GEMINI_API_KEY']
BIG = 700_000          # 全文超過這麼多字就先 map 再 reduce
PREFER = [r'gemini-[\d.]+-pro(?!.*(tts|image|vision|embed|audio|live))', r'gemini-[\d.]+-flash(?!-lite)(?!.*(tts|image|vision|embed|audio|live))', r'gemini-[\d.]+-flash-lite']

def log(*a): print(time.strftime('%F %T'), '[gemini]', *a, flush=True)

ORDER = ['gemini-4-hydrogen', 'gemini-4-helium', 'gemini-helium', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-flash-latest', 'gemini-3.5-flash', 'gemini-3.5-flash-lite']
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

BAD = set()   # 這次執行中已經用完額度的模型
def gen(parts, sys_text, json_out=True, max_out=65536):
    body = {'systemInstruction': {'parts': [{'text': sys_text}]},
            'contents': [{'role': 'user', 'parts': [{'text': p} for p in parts]}],
            'generationConfig': {'temperature': 0.2, 'maxOutputTokens': max_out, **({'responseMimeType': 'application/json'} if json_out else {})}}
    last = None
    for m in [x for x in models() if x not in BAD]:
        for k in range(3):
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
                msg = e.read()[:400].decode(errors='ignore'); last = f'{m} HTTP {e.code} {msg}'; log(last)
                if e.code == 429:
                    if re.search(r'PerDay|per day|daily', msg, re.I) or k == 2: BAD.add(m); break
                    time.sleep(min(90, 20 * (k + 1))); continue
                if e.code in (500, 502, 503, 504):
                    if k: break          # 忙線就換下一個模型，不空等
                    time.sleep(5); continue
                BAD.add(m); break
            except Exception as e:
                last = f'{m} {e!r}'[:300]; log(last)
                if 'MAX_TOKENS' in str(e) or '輸出超過' in str(e): BAD.add(m); break
                time.sleep(10)
    raise RuntimeError('所有免費模型都失敗：' + str(last))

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
    """map：每份裁判各自整理成重點與可引用的原文句，讓 reduce 階段不用讀全文"""
    out = []
    for z in docs:
        txt, m = gen([f"以下是一份裁判全文。請為之後的案件整理，抽出：主文、當事人與代理人、每個爭點（兩造主張、法院判斷與理由、依據條文）、重要事實與日期、金額、上訴情形。每一點都附上原文中連續逐字的引句（10–60 字）。輸出 JSON：{{\"jid\",\"court\",\"no\",\"kind\",\"date\",\"main\",\"people\":[],\"points\":[{{\"topic\",\"text\",\"q\"}}]}}。\n\n" + doc_block(z)],
                     '你是嚴謹的台灣法律研究助理。只依原文，不捏造；引句必須逐字。', max_out=32768)
        out.append(parse_json(txt))
    return out

def run(case, meta, docs, old, problems, prompt_text, sp=None):
    """產生或修正 data_src/{case}_story.json（測試時可指定 sp 另存）；回傳使用的模型名稱"""
    sp = sp or os.path.join(ROOT, 'data_src', f'{case}_story.json')
    us = meta.get('type') == 'us'
    total = sum(len(z['text']) for z in docs)
    if problems and os.path.exists(sp):
        cur = open(sp, encoding='utf-8').read()
        parts = [prompt_text, '## 你上一輪寫的 story.json\n' + cur,
                 '## 檢查程式發現的問題（全部修正，其餘內容保留）\n' + '\n'.join('- ' + p for p in problems[:80]),
                 '## 裁判全文（引句只能從這裡逐字複製）\n' + ''.join(doc_block(z) for z in docs)]
    else:
        parts = [prompt_text, '## 格式範例（只學格式與寫法，內容一個字都不能搬）\n' + example(us)]
        if old and os.path.exists(sp): parts.append('## 這個案件現有的 story.json（保留仍正確的內容，加入新裁判）\n' + open(sp, encoding='utf-8').read())
        if total > BIG:
            log(case, f'全文 {total} 字，先逐份摘要（map）')
            parts.append('## 各份裁判的重點摘要（由同一程式逐份抽出，引句皆為原文）\n' + json.dumps(digest(case, docs, prompt_text), ensure_ascii=False))
            parts.append('## 主要裁判全文（引句優先從這裡複製）\n' + ''.join(doc_block(z) for z in sorted(docs, key=lambda z: -len(z['text']))[:3]))
        else:
            parts.append('## 裁判全文\n' + ''.join(doc_block(z) for z in docs))
    txt, m = gen(parts, SYS)
    st = parse_json(txt)
    st.setdefault('photos', {})
    json.dump(st, open(sp, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return m
