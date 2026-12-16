"""用真的 App 頁面（Chromium）跑評測：打字→按搜尋→量第一張卡出現、法院核對完成的時間。網址用環境變數 APP（預設正式站）"""
import os, json, time
from playwright.sync_api import sync_playwright
def main(run):
    K = open(os.path.expanduser('~/Library/Kaoshi/cases-key.txt')).read().strip(); url = os.environ.get('APP', 'https://elainechi-art.github.io/cases/')
    with sync_playwright() as p:
        b = p.chromium.launch(); cx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2); cx.add_init_script("localStorage.setItem('ca_k'," + json.dumps(json.dumps(K)) + ")")
        pg = cx.new_page(); pg.on('pageerror', lambda e: print('JSERR', e)); pg.goto(url); pg.wait_for_selector('.case', timeout=40000); pg.click('#addc'); pg.wait_for_selector('#sq'); pg.wait_for_timeout(4000)
        def fn(q, e):
            pg.fill('#sq', ''); pg.wait_for_timeout(400); pg.evaluate("window.__cs=null"); pg.fill('#sq', q); pg.press('#sq', 'Enter')
            r = pg.evaluate("""async()=>{const t=performance.now();let f=null;while(performance.now()-t<75000){const s=window.__cs;if(s&&s.L&&s.L.length&&f==null)f=Math.round(performance.now()-s.t0);if(s&&s.deep&&!s.busy&&performance.now()-t>300){return{f,ms:Math.round(performance.now()-s.t0),L:s.L}}await new Promise(r=>setTimeout(r,40))}return{f,ms:75000,L:(window.__cs||{}).L||[]}}""")
            cs = []
            for c in r['L']:
                if c['type'] == 'tw': cs.append(dict(type='tw', keys=[d[2] for d in c['dk'] if d[2]] + ([','.join(c['main'].split(',')[:4])] if c.get('main') else []), label=c['t'] + '｜' + c.get('no', '') + f"｜{c['s']:.0f}{c.get('via')}", weak=c.get('weak')))
                else: cs.append(dict(type='us', t_us=' ; '.join([c.get('en') or ''] + c.get('a', []) + [d[1] for d in c['dk']] + [p[1] for p in c['p']]), court=c['court'] + ' ' + ' '.join(d[0] for d in c['dk']) + (' E.D. New York S.D. New York' if c.get('mine') else ''), label=c['t'] + '｜' + c['court'][-24:] + f"｜{c['s']:.0f}{c.get('via')}", weak=c.get('weak')))
            return cs, r['f']
        only = os.environ.get('ONLY')
        if only:
            import sys; S = sys.modules['__main__']; S.T[:] = [x for x in S.T if x[0] in only.split('|')]
        run(os.environ.get('NAME', 'app'), fn, os.environ.get('G', 'T')); b.close()
