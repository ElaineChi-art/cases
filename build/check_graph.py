"""檢查 data_src/<case>_main.json：每個 q 都是 raw/<case>/*.json 某份文件 text 的子字串（空白壓縮後比對），
邊的兩端與 events.who、nodes.org 都是存在的節點 id。用法：python3 build/check_graph.py c3"""
import json, os, re, sys, glob
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
case = sys.argv[1] if len(sys.argv) > 1 else 'c3'
flat = lambda s: re.sub(r'\s+', ' ', s or '').strip()
texts = {os.path.basename(f): flat(json.load(open(f)).get('text', '')) for f in glob.glob(os.path.join(ROOT, 'raw', case, '*.json')) if not f.endswith('_index.json')}
g = json.load(open(os.path.join(ROOT, 'data_src', f'{case}_main.json')))
ind = os.path.join(ROOT, 'data_src', f'{case}_indictment.json')
mt = json.load(open(ind))['text'] if os.path.exists(ind) else ''
items = [(k, it) for k in ('nodes', 'edges', 'events', 'counts') for it in g.get(k, [])]
items += [('brief.amounts', it) for it in g.get('brief', {}).get('amounts', [])] + [('brief.issues', it) for it in g.get('brief', {}).get('issues', [])]
fail = []; by_doc = {}; in_ind = 0
for k, it in items:
    q = flat(it.get('q'))
    hit = [n for n, t in texts.items() if q and q in t]
    if not hit: fail.append((k, it.get('id') or it.get('rel') or it.get('text') or it.get('name') or it.get('label'), it.get('q')))
    for n in hit[:1]: by_doc[n] = by_doc.get(n, 0) + 1
    if k in ('nodes', 'edges', 'events', 'counts') and it.get('q') and it['q'] in mt: in_ind += 1
ids = {n['id'] for n in g['nodes']}
dangling = [(e['from'], e['to']) for e in g['edges'] if e['from'] not in ids or e['to'] not in ids]
dangling += [('event', w) for v in g['events'] for w in v.get('who', []) if w not in ids]
dangling += [('org', n['id'], n['org']) for n in g['nodes'] if n.get('org') and n['org'] not in ids]
dangling += [('count', d) for c in g['counts'] for d in c.get('defendants', []) if d not in ids]
print(f"{case}: nodes {len(g['nodes'])} edges {len(g['edges'])} events {len(g['events'])} counts {len(g['counts'])} amounts {len(g.get('brief',{}).get('amounts',[]))} issues {len(g.get('brief',{}).get('issues',[]))}")
print('q 出處分布', by_doc)
print('q 找不到出處', len(fail)); [print('  ', f) for f in fail]
print('斷掉的節點參照', len(dangling), dangling)
if mt: print(f'可直接在 {case}_indictment.json 起訴書全文中找到的 q（parse.py build_us 目前只認這些）：{in_ind}/{len(items) - len(g.get("brief",{}).get("amounts",[])) - len(g.get("brief",{}).get("issues",[]))}')
sys.exit(1 if fail or dangling else 0)
