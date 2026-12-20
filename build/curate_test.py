"""離線測雲端整理：python3 build/curate_test.py <案件代號> → 產生到 _private/curate/test/<id>_story.json，跑 check 與計分，不動正式檔"""
import os, sys, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import curate, curate_gemini
case = sys.argv[1]
OUT = os.path.join(curate.ROOT, '_private', 'curate', 'test'); os.makedirs(OUT, exist_ok=True)
sp = os.path.join(OUT, f'{case}_story.json')
curate.story_path = lambda c: sp if c == case else os.path.join(curate.ROOT, 'data_src', f'{c}_story.json')
cs = {c['id']: c for c in json.load(open(os.path.join(curate.ROOT, 'data_src', 'cases.json')))}
c = cs[case]; docs = curate.load_docs(case)
meta = {'name': c.get('name', ''), 'main': c.get('main', ''), 'type': c.get('type')}
t0 = time.time(); problems = []; R = []
for attempt in range(4):
    m = curate_gemini.run(case, meta, docs, False, problems, curate.prompt(case, meta, docs, False, problems), sp=sp)
    problems = curate.check(case, quiet=True)
    R.append((attempt + 1, m, len(problems), round(time.time() - t0)))
    print('第', attempt + 1, '輪', m, '問題', len(problems), problems[:5], f'{time.time() - t0:.0f} 秒', flush=True)
    if not problems: break
print('結果', json.dumps(R, ensure_ascii=False), '全文字數', sum(len(z['text']) for z in docs), '份數', len(docs))
