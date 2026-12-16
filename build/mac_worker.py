"""Mac 常駐快手（launchd：tw.elaine.cases-worker，KeepAlive）。Mac 開著時由它代查司法院、整理新案件；Mac 關機或睡眠時由 GitHub Actions 代班。
叫醒方式：App 對一個只有她的鑰匙算得出來的 ntfy 主題送「w」（不含任何查詢內容）→ 這裡回「a」表示在線 → 接著 3 分鐘內對她自己的 GAS 長輪詢取件。
查詢文字、結果一律只走她自己的 GAS。  單次代班（Actions 用）：python3 build/mac_worker.py once"""
import sys, os, re, json, time, hmac, hashlib, base64, threading, traceback, urllib.request, subprocess, concurrent.futures as cf
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(ROOT, 'build'))
import engine as E
def rd(p): return open(os.path.expanduser(p)).read().strip()
U = os.environ.get('GAS_URL') or rd(ROOT + '/_private/gas/.url'); TK = os.environ.get('GAS_TOKEN') or rd(ROOT + '/_private/gas/.token')
def log(*a): print(time.strftime('%F %T'), *a, flush=True)
def gas(a, tries=3, **p):
    p.update(a=a, t=TK); b = json.dumps(p, ensure_ascii=False).encode()
    for k in range(tries):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(U, data=b, headers={'Content-Type': 'text/plain'}), timeout=60).read())
        except Exception as e:
            if k == tries - 1: raise
            time.sleep(1.5 * (k + 1))
def do_q(j):
    """搜尋：有一批就送一批（只送最新那批，不讓舊的蓋掉新的）"""
    t0 = time.time(); st = {'v': None, 'fin': False}; ev = threading.Event(); lk = threading.Lock()
    def sender():
        while True:
            ev.wait(); ev.clear()
            with lk: v, f = st['v'], st['fin']; st['v'] = None
            if v is not None:
                try: gas('jres', rid=j['rid'], r=json.dumps(v, ensure_ascii=False), fin=1 if f else 0)
                except Exception as e: log('回傳失敗', repr(e)[:80])
            if f: return
    th = threading.Thread(target=sender); th.start()
    def put(v, fin=False):
        with lk:
            if st['fin']: return
            st['v'] = v; st['fin'] = fin
        ev.set()
    try: r = E.resolve(j['q'], hints=j.get('hints'), emit=lambda p: put(p))
    except Exception as e: traceback.print_exc(); r = {'cards': [], 'err': '司法院系統這次沒有回應'}
    put(r, True); th.join(30); log('查詢完成', len(r['cards']), '件', round(time.time() - t0, 1), '秒')     # 不把查詢內容寫進記錄檔
BUSY = {}
def handle(jobs, pool):
    for j in jobs:
        if j['rid'] in BUSY: continue
        BUSY[j['rid']] = time.time()
        if j.get('kind') == 'q': pool.submit(do_q, j)
        elif j.get('kind') == 'add': pool.submit(do_add, j)
def do_add(j):
    import ingest
    try: ingest.run(j['c'], gas, log)
    except Exception as e:
        traceback.print_exc(); gas('prog', id=j['c']['id'], st='err', msg='這次沒整理成功，正在由雲端接手'); gas('kickfirst')
def topic():
    k = rd('~/Library/Kaoshi/cases-key.txt'); key = base64.urlsafe_b64decode(k + '=' * (-len(k) % 4))
    return 'cs' + base64.urlsafe_b64encode(hmac.new(key, b'cases-wake', hashlib.sha256).digest()).decode().replace('-', '').replace('_', '')[:30]
def ntfy(tp, m):
    try: urllib.request.urlopen(urllib.request.Request('https://ntfy.sh/' + tp, data=m.encode(), headers={'Cache': 'no', 'Priority': 'min'}), timeout=10).read()
    except Exception as e: log('ntfy', repr(e)[:60])
HOT = [0]
def hot_loop(pool, n):
    while True:
        if time.time() > HOT[0]: time.sleep(.15); continue
        try: handle(gas('jobs', wait=20, tries=1).get('jobs', []), pool)
        except Exception as e: log('取件', repr(e)[:80]); time.sleep(1.5)
def main():
    tp = topic(); pool = cf.ThreadPoolExecutor(4); log('上線')
    for n in (1,): threading.Thread(target=hot_loop, args=(pool, n), daemon=True).start()
    HOT[0] = time.time() + 5      # 上線先看一次有沒有漏接的
    while True:
        try:
            with urllib.request.urlopen(urllib.request.Request(f'https://ntfy.sh/{tp}/json'), timeout=70) as r:   # 每 45 秒有心跳；睡醒斷線會逾時重連
                for line in r:
                    try: m = json.loads(line)
                    except ValueError: continue
                    if m.get('event') == 'message' and m.get('message') == 'w':
                        cold = time.time() > HOT[0]; HOT[0] = time.time() + 180; threading.Thread(target=ntfy, args=(tp, 'a'), daemon=True).start()
                        if cold: threading.Thread(target=lambda: (E.J.ready()), daemon=True).start(); log('被叫醒')
        except Exception as e: log('重連', repr(e)[:60]); time.sleep(2)
def once():
    """GitHub Actions 代班：做完佇列後再等約 2 分鐘接住晚到的，不常駐"""
    sys.stderr = open(os.devnull, 'w')      # 公開的執行紀錄不留任何查詢線索
    pool = cf.ThreadPoolExecutor(4); t0 = time.time(); last = time.time(); threading.Thread(target=E.J.ready, daemon=True).start()
    while time.time() - t0 < 400 and time.time() - last < 120:
        J = gas('jobs', wait=15).get('jobs', [])
        if J: last = time.time()
        for j in J:
            if j.get('kind') == 'add': gas('kickfirst')
        handle([j for j in J if j.get('kind') == 'q'], pool)
    pool.shutdown(wait=True)
if __name__ == '__main__': once() if 'once' in sys.argv else main()
