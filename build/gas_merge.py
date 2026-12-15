"""把使用者在 App 裡新增的追蹤（存在她自己的 Google Apps Script）併進本次執行的設定。
只在雲端執行當下合併，不寫回加密的 data_src。需要環境變數 GAS_URL、GAS_TOKEN。"""
import json, os, urllib.request, urllib.parse
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
u, t = os.environ.get('GAS_URL'), os.environ.get('GAS_TOKEN')
if not u or not t: print('沒有設定 GAS，略過'); raise SystemExit
try:
    js = json.loads(urllib.request.urlopen(urllib.request.Request(u, data=json.dumps({'a': 'list', 't': t}).encode(), headers={'Content-Type': 'text/plain'}), timeout=60).read())
except Exception as e: print('讀不到追蹤清單：', e); raise SystemExit
if not js.get('ok'): print('GAS 錯誤', js); raise SystemExit
cp, ip = os.path.join(ROOT, 'data_src', 'cases.json'), os.path.join(ROOT, 'data_src', 'index.json')
cases, index = json.load(open(cp)), json.load(open(ip)); have = {c['id'] for c in cases}
names = js.get('names') or {}
for e in index:   # App 裡改過的名稱
    if names.get(e['id']): e['t'] = names[e['id']]
for c in js['cases']:
    if c['id'] in have:
        for e in index:
            if e['id'] == c['id'] and not names.get(c['id']): e['t'] = c['name']
        continue
    if c.get('type') == 'tw':   # 台灣：主裁判字號 → 每天抓歷審全部裁判；新聞關鍵字＝新增時填的關鍵字
        cases.append({'id': c['id'], 'type': 'tw', 'user': 1, 'main': c['main'], 'news_q': c.get('kw') or []})
        index.append({'id': c['id'], 't': names.get(c['id']) or c['name'], 'd': (c.get('court') or '') + ' ' + (c.get('no') or '') + '・你新增的追蹤（' + c['at'][:10] + ' 起）', 'type': 'tw', 'user': 1})
        continue
    cases.append({'id': c['id'], 'type': 'us', 'user': 1, 'kw': c.get('kw') or [], 'dockets': c['dockets'], 'cl': []})
    index.append({'id': c['id'], 't': names.get(c['id']) or c['name'], 'd': '美國聯邦法院・你新增的追蹤（' + c['at'][:10] + ' 起）', 'type': 'us', 'user': 1})
json.dump(cases, open(cp, 'w'), ensure_ascii=False); json.dump(index, open(ip, 'w'), ensure_ascii=False)
print('使用者追蹤', len(js['cases']), '件')
