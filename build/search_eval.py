"""搜尋評測：62 個真實會打的查詢（台灣名案暱稱／當事人／事件說法／錯字、民事、美國案中英文、案號、冷門普通案件、應該查不到的）。
標準答案不是引擎自己產生的：台灣案號取自維基百科條目引用的判決字號、法院新聞稿，或直接從裁判書抽樣；美國案取自法院案號。
H＝保留題（調整引擎時不看）。 用法：python3 build/search_eval.py engine|old|app  → 存 _private/eval_<mode>.json"""
import sys, os, re, json, time, statistics as S
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(ROOT, 'build'))
tw = lambda *k: ('tw', list(k)); us = lambda rx, ct: ('us', rx, ct); NONE = ('none',)
LIAW = us(r'liaw', 'New York'); CHEN = us(r'(chen|zhi|prince|127,?271)', 'E.D. New York')
T = [('112傷訴19', tw('IPCV,112,商訴,19')), ('112年商訴19', tw('IPCV,112,商訴,19')), ('江明男', tw('TPDM,111,金重訴,17')), ('110金32 江明南', tw('TPDV,110,金,32')),
 
 ('京華城案', tw('TPDM,113,金訴,51')), ('柯文哲', tw('TPDM,113,金訴,51')), ('柯P 京華城', tw('TPDM,113,金訴,51')), ('京花城弊案', tw('TPDM,113,金訴,51')),
 ('高虹安助理費', tw('TPDM,112,矚重訴,1')), ('鄭捷', tw('PCDM,103,矚重訴,1', 'TPHM,104,矚上重訴,6')), ('太魯閣號出軌', tw('HLDM,110,原矚訴,1')), ('顏寬恒', tw('TCDM,112,訴,853')),
 ('黃子佼 性影像', tw('TPDM,113,矚易,1')), ('台積電2奈米洩密', tw('IPCM,114,刑國營訴,1')), ('大立光 先進光 營業秘密', tw('IPCV,102,民營訴,6')), ('國務機要費', tw('TPDM,97,金矚重訴,1', 'TPHM,98,矚上重訴,60', 'TPHM,99,矚上重更(一),3')),
 ('林益世索賄', tw('TPDM,101,金訴,47', 'TPHM,102,金上重訴,21')), ('88會館', tw('PCDM,112,金重訴,4')), ('im.B 詐騙', tw('TPDM,112,金重訴,42')), ('鄭再由 刺警', tw('CYDM,108,重訴,6')),
 ('小玉換臉', tw('PCDM,111,審訴,356', 'TPHM,111,上訴,3787')), ('剴剴案', tw('TPDM,113,國審訴,1', 'TPHM,114,國審上重訴,4')), ('台積電兩奈米', tw('IPCM,114,刑國營訴,1')), ('李承翰 警察', tw('CYDM,108,重訴,6')),
 ('SOGO案 李恆隆', tw('TPHM,99,金上重更(一),4', 'TPHM,93,金上重訴,6')), ('魏應充 黑心油', tw('IPCM,105,刑智上易,38', 'TCHM,106,上訴,714', 'CHDM,104,訴,314')),   # 劣質油品有三件平行刑案，都算對
 ('113年度金訴字第51號', tw('TPDM,113,金訴,51')), ('臺北地院112年度矚重訴字第1號', tw('TPDM,112,矚重訴,1')), ('102民營訴6', tw('IPCV,102,民營訴,6')), ('沈伯洋告傅崐萁', tw('TPDV,114,訴,4942')),
 ('致茂電子 固緯電子', tw('IPCV,114,民公訴,11')), ('精繪科技 莿桐鄉公所', tw('TCBA,115,訴,57')), ('高虹安', tw('TPDM,112,矚重訴,1')),
 ('輝達走私', LIAW), ('陳志 太子集團', CHEN), ('SBF', us(r'^(united states|u\.?s\.?a?).*bankman', 'S.D. New York')), ('孟晚舟', us(r'(huawei|meng)', 'E.D. New York')), ('Google 反壟斷', us(r'united states.*google', '(Columbia|E.D. Virginia)')),
 ('蘋果 Epic Games', us(r'epic games.*apple', '(California|Ninth|Supreme)')), ('幣安 趙長鵬', us(r'(zhao|binance)', '(Washington|Columbia)')), ('Mangione', us(r'united states.*mangione', 'New York')), ('馬斯克告OpenAI', us(r'musk.*(openai|altman)', 'California')),
 ('Supermicro Nvidia smuggling', LIAW), ('Chen Zhi Prince Group', CHEN), ('聯電 美光 營業秘密 美國', us(r'united microelectronics', 'California')), ('Bankman-Fried', us(r'^(united states|u\.?s\.?a?).*bankman', 'S.D. New York')), ('US v Google search', us(r'united states.*google', '(Columbia|E.D. Virginia)')),
 ('李白告杜甫侵權', NONE), ('asdkjhqwe', NONE), ('199年度火訴字第99999號', NONE),
 ('王大明告外星人', NONE)]   # 原為保留題，截圖時看到答錯才修規則，所以改列調整組
H = [
 ('小燈泡', tw('SLDM,105,重訴,9', 'TPHM,106,上重訴,14')), ('一銀盜領', tw('TPDM,105,訴,426', 'TPHM,106,上訴,593')), ('朱學恒強吻鍾沛君', tw('TPDM,112,侵訴,103')), ('張彥文', tw('TPDM,103,侵重訴,1', 'TPHM,105,侵上重訴,1')),
 ('炎亞倫 耀樂', tw('SLDM,112,訴,543', 'TPHM,113,上訴,4516')), ('洪仲丘', tw('TYDM,102,軍重訴,3')), ('鍾文智', tw('TPDM,104,金重訴,16')), ('RCA 工殤', tw('TPDV,95,重訴更一,4')), ('學甲槍擊', tw('TNDM,112,矚訴,1')),
 ('金地環保 瀚霖營造', tw('KSDV,111,建,76')), ('北車刺警', tw('TPDM,110,訴,509')), ('吹牛老爹', us(r'united states.*combs', 'S.D. New York')), ('郭文貴', us(r'united states.*(kwok|guo)', 'S.D. New York')),
 ('Elizabeth Holmes Theranos', us(r'(united states.*(holmes|balwani)|holmes)', '(N.D. California|Ninth)')), ('孫雯 霍楚', us(r'united states.*sun', 'E.D. New York')),  # 第二批保留題（暱稱／縮寫／中文譯名／兩個對象）：規則改完後才加，答案取自維基百科引用字號與美國法院案號
 ('媽媽嘴 謝依涵', tw('SLDM,102,矚重訴,1')), ('台開案 趙建銘', tw('TPSM,110,台上,1342')), ('城中城大火', tw('TPSM,112,台上,4689')), ('矮子古茲曼', us(r'united states.*(guzman|zambada|beltran)', 'E.D. New York')), ('權道亨 Terra', us(r'united states.*kwon', 'S.D. New York')),
 ('馬多夫', us(r'(united states.*madoff|madoff)', 'S.D. New York')), ('Shkreli', us(r'united states.*shkreli', 'E.D. New York')), ('紐約時報 OpenAI', us(r'(new york times).*(microsoft|openai)', 'S.D. New York')), ('SEC 馬斯克', us(r'(securities and exchange|s\.?e\.?c).*(musk|tesla)', '(S.D. New York|Columbia)')), ('Assange', us(r'(united states.*assange)', '(Virginia|Mariana)')), ('陳小華控告月球旅行社', NONE), ('林大海 量子詐騙火星幣', NONE)]
CH = os.path.join(ROOT, '_private', 'eval_chain.json')
def chains():
    out = json.load(open(CH)) if os.path.exists(CH) else {}
    if all(q in out for q, e in T + H if e[0] == 'tw'): return out
    import engine
    for q, e in T + H:
        if e[0] != 'tw' or q in out: continue
        ks = set(e[1])
        for k in e[1]:
            for j in (k + f',{int(k.split(",")[1]) + 1911}0101,1',):
                try: ks |= {engine.key(h['jid']) for h in engine.J.history(j) if h['jid']}
                except Exception as x: print(q, x)
        out[q] = sorted(ks); print(q, len(ks))
    json.dump(out, open(CH, 'w'), ensure_ascii=False); return out
def ok(card, e, ch):
    if e[0] == 'tw': return card.get('type') == 'tw' and bool(set(card['keys']) & set(ch))
    if e[0] == 'us': return card.get('type') == 'us' and bool(any(re.search(e[1], x, re.I) for x in [card['t_us']] + card['t_us'].split(' ; ')) and re.search(e[2], card['court'], re.I))
def report(name, R):
    for g in ('T', 'H'):
        X = [r for r in R if r['g'] == g]; n = len(X)
        if not n: continue
        pc = lambda a, p: sorted(a)[min(len(a) - 1, int(len(a) * p))] if a else None
        f = [r['first'] for r in X if r.get('first') is not None]; l = [r['ms'] for r in X]
        print(f"{name} {'調整組' if g == 'T' else '保留組'} n={n} top1={sum(r['top1'] for r in X)}/{n}={sum(r['top1'] for r in X) / n:.0%} top3={sum(r['top3'] for r in X)}/{n}={sum(r['top3'] for r in X) / n:.0%} 首批 p50={pc(f, .5)} p95={pc(f, .95)} 完成 p50={pc(l, .5)} p95={pc(l, .95)} ms")
        print('   未中：', [r['q'] for r in X if not r['top1']])
    json.dump(R, open(os.path.join(ROOT, '_private', f'eval_{name}.json'), 'w'), ensure_ascii=False, indent=1)
def run(name, fn, groups='TH'):
    C = chains(); R = []
    for g, L in (('T', T), ('H', H)):
        if g not in groups: continue
        for q, e in L:
            t = time.time()
            try: cards, first = fn(q, e)
            except Exception as x: print(q, 'ERR', x); cards, first = [], None
            ms = int((time.time() - t) * 1000); hit = [bool(ok(c, e, C.get(q, []))) for c in cards[:3]]
            strong = [c for c in cards if not c.get('weak')]
            r = {'g': g, 'q': q, 'top1': (not strong) if e == NONE else bool(hit[:1] and hit[0]), 'top3': (not strong) if e == NONE else any(hit), 'first': first, 'ms': ms, 'got': [c.get('label') for c in cards[:3]]}
            R.append(r); print(('✓' if r['top1'] else '△' if r['top3'] else '✗'), g, q, first, ms, r['got'], flush=True)
    report(name, R)
def f_old(q, e):
    """舊版：台灣分頁預設「刑事」全文檢索；美國分頁 CourtListener 依日期。（給舊版最有利的條件：自動選對分頁）"""
    if e[0] == 'us':
        j = gas('search', q=q); G = sorted(j.get('dockets', []), key=lambda g: g['last'], reverse=True)
        return [{'type': 'us', 't_us': g['title'], 'court': g['court'], 'label': g['title']} for g in G], None
    sys.path.insert(0, os.environ['OLD']); import old_tw_search as o
    o.name_all = lambda *a: None; r = o.search(q, 'M')
    return [{'type': 'tw', 'keys': [g['key']], 'label': g['court'] + g['no'] + g['cause']} for g in r['groups']], None
def f_engine(q, e):
    import engine; t = time.time(); F = []
    r = engine.resolve(q, emit=lambda p: F.append(int((time.time() - t) * 1000)))
    return [dict(c, keys=[d['k'] for d in c['dk'] if d['k']], label=c['t'], t_us=c['t']) for c in r['cards']], F[0] if F else None
def gas(a, **p):
    import urllib.request; d = os.path.join(ROOT, '_private', 'gas'); p.update(a=a, t=open(d + '/.token').read().strip())
    return json.loads(urllib.request.urlopen(urllib.request.Request(open(d + '/.url').read().strip(), data=json.dumps(p).encode(), headers={'Content-Type': 'text/plain'}), timeout=90).read())
if __name__ == '__main__':
    m = sys.argv[1]
    if m == 'report': report(sys.argv[2], json.load(open(os.path.join(ROOT, '_private', f'eval_{sys.argv[2]}.json'))))
    elif m == 'app': import search_eval_app as a; a.main(run)
    else: run(m, {'old': f_old, 'engine': f_engine}[m], sys.argv[2] if len(sys.argv) > 2 else 'TH')
