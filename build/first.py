"""新增追蹤的「快速第一次整理」：只處理 App 剛加入、還沒有資料的案件，邊做邊把進度回報給 GAS（App 畫面即時顯示）。
由 GAS 在使用者按「開始追蹤」時立即叫醒（first.yml）。輸出要處理的案件代號到 GITHUB_OUTPUT。"""
import json, os, sys, time, subprocess, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
U, TK = os.environ['GAS_URL'], os.environ['GAS_TOKEN']
def gas(body):
    body['t'] = TK
    for k in range(3):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(U, data=json.dumps(body, ensure_ascii=False).encode(), headers={'Content-Type': 'text/plain'}), timeout=60).read())
        except Exception as e:
            if k == 2: print('GAS 失敗', e); return {}
            time.sleep(3)
def prog(i, st, msg): gas({'a': 'prog', 'id': i, 'st': st, 'msg': msg}); print(i, st, msg)
mode = sys.argv[1] if len(sys.argv) > 1 else 'fetch'
if mode == 'fetch':
    R = gas({'a': 'list'}); L = R.get('cases', []); P = R.get('prog') or {}
    L = [c for c in L if not (P.get(c['id'], {}).get('st') in ('run', 'got', 'ready', 'pub') and time.time() * 1000 - P[c['id']].get('at', 0) < 240e3)]   # 4 分鐘內有進度＝Mac 正在做
    todo = [c for c in L if not os.path.exists(os.path.join(ROOT, 'docs', 'data', c['id'] + '.enc'))]
    if not todo: print('沒有待整理的新案件')
    for c in todo:
        prog(c['id'], 'run', '雲端已開始，正在向法院系統抓這個案件的全部裁判')
        if c.get('type') == 'tw':
            r = subprocess.run(['python3', 'build/fetch_tw.py', c['id'], c['main']], capture_output=True, text=True, cwd=ROOT); print(r.stdout[-600:], r.stderr[-600:])
            import re
            m = re.search(r'歷審 (\d+) 可下載 (\d+)', r.stdout)
            prog(c['id'], 'got', f'抓到 {m.group(2)} 份公開裁判（歷審共 {m.group(1)} 筆）' if m else '裁判抓取完成')
        else:
            r = subprocess.run(['python3', 'build/fetch_cl.py', c['id']], capture_output=True, text=True, cwd=ROOT); print(r.stdout[-600:], r.stderr[-600:])
            prog(c['id'], 'got', '法院文件抓取完成')
        prog(c['id'], 'build', '整理成總覽、關係板、時間軸，並加密')
    open(os.environ.get('GITHUB_OUTPUT', '/dev/null'), 'a').write('ids=' + ' '.join(c['id'] for c in todo) + '\n')
elif mode == 'pushed':
    for i in sys.argv[2:]: prog(i, 'pub', '已存回網站，正在發布（約 30–60 秒）')
elif mode == 'fail':
    for i in sys.argv[2:]: prog(i, 'err', '這次整理失敗，雲端會在下一次自動重試；也可以按「重新整理」')
