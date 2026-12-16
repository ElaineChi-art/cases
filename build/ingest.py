"""新增追蹤的極速整理（Mac 常駐程式呼叫）。在獨立的複本 ~/Library/CasesWorker/repo 進行，不碰 ~/Projects/cases 的工作檔。
① 先抓最重要的裁判（判決優先）→ 整理、加密 → 經她自己的 GAS 直接交給 App（不等網站發布）→ 馬上可以看
② 再補齊其餘裁判 → 推上網站 ③ 立刻叫醒深度整理（curate），不等 10 分鐘排程。"""
import os, re, sys, json, time, base64, shutil, subprocess, threading, concurrent.futures as cf
SRC = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); BASE = os.path.expanduser('~/Library/CasesWorker'); REPO = os.path.join(BASE, 'repo')
LK = threading.Lock(); PY = sys.executable
def sh(*a, check=True, timeout=600):
    r = subprocess.run(a, cwd=REPO if os.path.isdir(REPO) else BASE, capture_output=True, text=True, timeout=timeout, env=dict(os.environ, GAS_URL=open(SRC + '/_private/gas/.url').read().strip(), GAS_TOKEN=open(SRC + '/_private/gas/.token').read().strip()))
    if check and r.returncode: raise RuntimeError(f'{a[:3]} {(r.stderr or r.stdout)[-400:]}')
    return r
def sync():
    if not os.path.isdir(REPO): os.makedirs(BASE, exist_ok=True); sh('git', 'clone', '-q', 'https://github.com/ElaineChi-art/cases.git', 'repo')
    sh('git', 'checkout', '-q', '--', '.'); sh('git', 'pull', '-q', '--rebase', '-X', 'theirs', timeout=120); sh(PY, 'build/enc.py', '--dec'); sh(PY, 'build/gas_merge.py')
def deliver(i, gas):
    """加密後的案件檔分段放進 GAS 快取（6 小時），App 直接取用"""
    for nm in (i, i + '_text'):
        f = os.path.join(REPO, 'docs', 'data', nm + '.enc')
        if not os.path.exists(f): continue
        b = base64.b64encode(open(f, 'rb').read()).decode(); ch = [b[k:k + 95000] for k in range(0, len(b), 95000)]
        if len(ch) > 50: continue
        with cf.ThreadPoolExecutor(4) as ex: list(ex.map(lambda x: gas('bput', k=nm, i=x[0], n=len(ch), d=x[1]), list(enumerate(ch))[::-1]))
def build(i): sh(PY, 'build/parse.py', i); sh(PY, 'build/enc.py')
def push(i, msg):
    sh('git', 'add', '--', *[f'docs/data/{x}' for x in (f'{i}.enc', f'{i}.enc.sha', f'{i}_text.enc', f'{i}_text.enc.sha', 'index.enc', 'index.enc.sha') if os.path.exists(os.path.join(REPO, 'docs/data', x))])
    if sh('git', 'diff', '--cached', '--quiet', check=False).returncode == 0: return
    sh('git', 'commit', '-q', '-m', msg); sh('git', 'stash', '-q', check=False)
    for k in range(4):
        if sh('git', 'pull', '-q', '--rebase', '-X', 'theirs', check=False).returncode == 0 and sh('git', 'push', '-q', check=False).returncode == 0: sh('git', 'stash', 'drop', '-q', check=False); return
        time.sleep(3 * (k + 1))
    raise RuntimeError('推送失敗')
def run(c, gas, log):
    import engine as E, fetch_tw as F
    i = c['id']; t0 = time.time(); el = lambda: round(time.time() - t0, 1); prog = lambda st, msg: (gas('prog', id=i, st=st, msg=msg), log(i, el(), st, msg))
    threading.Thread(target=prog, args=('run', '你的 Mac 已接手，正在向法院抓全部審級的裁判'), daemon=True).start()
    with LK:
        ex = cf.ThreadPoolExecutor(5); sy = ex.submit(sync); d = os.path.join(REPO, 'raw', i)
        if c.get('type') == 'tw':
            F.get = lambda u, tries=4: E.J.get(u, tries=3, timeout=45)
            his = E.J.history(c['main']); main = c['main']
            if not any(h['jid'] == main for h in his): his.append({'desc': '本案主判決', 'jid': main, 'red': 1})
            ids = [h['jid'] for h in his if h['jid']]; jd = {h['jid'] for h in his if h['jid'] and '判決' in h['desc']}
            ids.sort(key=lambda j: (j != main, j not in jd, -int(E.d8(j) or 0))); A, B = ids[:10], ids[10:]
            sy.result(120); os.makedirs(d, exist_ok=True); done = [0]
            json.dump({'case': i, 'main': main, 'his': [{k: h[k] for k in ('desc', 'jid', 'red')} for h in his], 'checked': time.strftime('%Y-%m-%d %H:%M')}, open(os.path.join(d, '_index.json'), 'w'), ensure_ascii=False, indent=1)
            def one(j):
                f = os.path.join(d, j.replace(',', '_') + '.json')
                if not os.path.exists(f):
                    x = F.fetch(j)
                    if len(x['text']) < 50: raise RuntimeError('空白 ' + j)
                    json.dump(x, open(f, 'w'), ensure_ascii=False)
                done[0] += 1
            def many(L):
                bad = 0
                with cf.ThreadPoolExecutor(4) as e2:
                    for fu in [e2.submit(one, j) for j in L]:
                        try: fu.result()
                        except Exception as e: bad += 1; log('抓取失敗', repr(e)[:80])
                return bad
            many(A)
            if not done[0]: raise RuntimeError('法院系統沒有回應')
            prog('got', f'最重要的 {done[0]} 份裁判到手（歷審共 {len(his)} 筆），整理中')
        else:
            sy.result(120); os.makedirs(d, exist_ok=True); r = sh(PY, 'build/fetch_cl.py', i, '--fast', timeout=240, check=False); log(r.stdout[-200:]); B = ['us']
            prog('got', '案卷目錄到手，整理中')
        build(i); deliver(i, gas); prog('ready', '可以看了；' + (f'其餘 {len(B)} 份裁判繼續補齊' if B and B != ['us'] else '文件全文繼續補齊' if B else '正在存回網站')); usable = el()
        if not B: push(i, f'新增追蹤：第一次整理 {i}')
        elif B == ['us']:
            push(i, f'新增追蹤：第一次整理 {i}'); sh(PY, 'build/fetch_cl.py', i, timeout=1500, check=False); build(i); deliver(i, gas); sh('git', 'stash', '-q', check=False); sh('git', 'stash', 'pop', '-q', check=False); push(i, f'補齊文件 {i}')
        else:
            many(B); build(i); deliver(i, gas); push(i, f'新增追蹤：第一次整理 {i}')
        # 原文交給深度整理用，並立刻叫醒
        dst = os.path.join(SRC, 'raw', i); shutil.copytree(d, dst, dirs_exist_ok=True)
        prog('pub', f'{("全部 " + str(done[0]) + " 份裁判") if c.get("type") == "tw" else "案卷文件"}已整理完，深度整理馬上開始')
    subprocess.run(['launchctl', 'kickstart', f'gui/{os.getuid()}/tw.elaine.cases-curate'], capture_output=True)
    log(i, '可用', usable, '秒；全部', el(), '秒'); return usable
