"""每週一封信：只寄給她自己，而且只在有事時才寄（《矽谷思維》：推播要對我有用、一週最多一次、不需要時絕不打擾）。

內容：
  1. 上次寄信之後新出現的裁判與官方新聞稿（依案件分組，附主文前段與原文連結）
  2. 未來 14 天的庭期
  3. App 這一週回報的錯誤（有才列）
沒有任何一項就不寄。

寄信走她的「雲端鬧鐘」Apps Script（已授權寄信給部署者本人，不能指定其他收件人）。
已寄過的清單存在 data_src/digest_sent.json（由 enc.py 加密後提交）。

用法：python3 build/digest.py [--dry]   （--dry 只印出內容不寄）
需要環境變數：ALARM_URL、ALARM_KEY（寄信）；GAS_URL、GAS_TOKEN（讀改名與錯誤紀錄，可省略）。
"""
import os, sys, json, html, datetime, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = 'https://elainechi-art.github.io/cases/'
TW = datetime.timezone(datetime.timedelta(hours=8))
TODAY = datetime.datetime.now(TW).date()
DRY = '--dry' in sys.argv
WK = '一二三四五六日'


def rd(p, d=None):
    try: return json.load(open(os.path.join(ROOT, p)))
    except Exception: return d


def post(url, body, timeout=60):
    r = urllib.request.urlopen(urllib.request.Request(url, data=json.dumps(body).encode(), headers={'Content-Type': 'text/plain'}), timeout=timeout)
    return json.load(r)


def gas(a, **q):
    u, t = os.environ.get('GAS_URL'), os.environ.get('GAS_TOKEN')
    if not (u and t): return {}
    try: return post(u, dict(a=a, t=t, **q))
    except Exception as e: print('GAS', a, '失敗：', e); return {}


def d8date(s):
    try: return datetime.date(int(s[:4]), int(s[4:6]), int(s[6:8]))
    except Exception: return None


def main():
    idx = rd('data_src/index.json', []) or []
    names = (gas('list').get('names') or {})
    sent = rd('data_src/digest_sent.json')
    first = not (sent and sent.get('docs'))   # 沒有紀錄（或上次在雲端沒讀到資料）都當第一次
    sent = sent or {'docs': [], 'news': []}
    S_doc, S_news = set(sent['docs']), set(sent['news'])
    cut = TODAY - datetime.timedelta(days=14 if first else 60)
    for a in sys.argv:
        if a.startswith('--days='): cut = TODAY - datetime.timedelta(days=int(a[7:]))   # 測試用   # 第一次只寄最近 14 天；之後最多回溯 60 天，避免資料重整時一次湧出舊裁判

    groups, all_doc, all_news = [], [], []
    for c in idx:
        d = rd(f'docs/data/{c["id"]}.json')
        if not d: continue
        title = names.get(c['id']) or c.get('t') or c['id']
        items = []
        for x in d.get('docs', []):
            k = c['id'] + '/' + x['jid']; all_doc.append(k)
            dt = d8date(x.get('d8', ''))
            if k in S_doc or not dt or dt < cut: continue
            main = ' '.join(str(x.get('main') or '').split())
            items.append({'date': x.get('date', ''), 'd8': x.get('d8', ''), 'what': f"{x.get('court', '')} {x.get('kind', '')}", 'sub': x.get('cause') or '', 'no': x.get('no') or '', 'main': main[:110] + ('…' if len(main) > 110 else ''), 'url': x.get('url') or ''})
        for x in d.get('news', []) or []:
            k = x.get('url') or ''; all_news.append(k)
            dt = d8date(''.join(ch for ch in x.get('date', '') if ch.isdigit()))
            if not k or k in S_news or not dt or dt < cut: continue
            items.append({'date': x.get('date', ''), 'd8': dt.strftime('%Y%m%d'), 'what': x.get('src') or '新聞稿', 'sub': '', 'no': '', 'main': x.get('title') or '', 'url': k})
        if items: groups.append((title, sorted(items, key=lambda z: z['d8'], reverse=True)))

    H = (rd('docs/data/hearings.json', {}) or {}).get('L', {})
    title_of = {c['id']: names.get(c['id']) or c.get('t') or c['id'] for c in idx}
    hs, seen_h = [], set()
    for cid, r in H.items():
        if cid not in title_of: continue
        for x in r.get('h', []):
            dt = d8date(x.get('d8', ''))
            if not dt or not (TODAY <= dt <= TODAY + datetime.timedelta(days=14)): continue
            k = (cid, x['d8'], x.get('no'), x.get('kind'))
            if k in seen_h: continue   # 同一天同案號的連線法庭只列一次
            seen_h.add(k); hs.append((dt, x, title_of[cid]))
    hs.sort(key=lambda z: (z[0], z[1].get('t', '')))

    errs = (gas('errs').get('errs') or [])
    n_new = sum(len(v) for _, v in groups)
    if not n_new and not hs and not errs:
        print('這週沒有新進展、14 天內沒有庭期、App 沒有錯誤：不寄信'); return save(all_doc, all_news, first, S_doc, S_news, sent_now=False)

    # 主旨：先講最重要的
    parts = []
    if n_new: parts.append(f'{len(groups)} 件案件有 {n_new} 則新進展')
    if hs:
        dt, x, t = hs[0]; n = (dt - TODAY).days
        parts.append(f"下一場庭期：{'今天' if n == 0 else '明天' if n == 1 else f'{n} 天後'}（{t}）")
    if errs and not parts: parts.append(f'App 回報 {len(errs)} 則錯誤')
    subj = '案件追蹤週報：' + '；'.join(parts)

    e = html.escape
    B = ['<div style="font-family:-apple-system,\'PingFang TC\',\'Noto Sans TC\',sans-serif;max-width:620px;color:#1d1b17;line-height:1.65">',
         f'<h2 style="font-size:19px;margin:0 0 4px">案件追蹤週報</h2><div style="color:#6e675a;font-size:13px;margin-bottom:16px">{TODAY.year - 1911} 年 {TODAY.month} 月 {TODAY.day} 日・只在有事時寄出，一週最多一封</div>']
    if hs:
        B.append('<h3 style="font-size:16px;margin:18px 0 6px">未來 14 天的庭期</h3>')
        for dt, x, t in hs:
            n = (dt - TODAY).days; left = '今天' if n == 0 else '明天' if n == 1 else f'{n} 天後'
            B.append(f'<div style="padding:8px 0;border-top:1px solid #e4ded1"><b>{left}</b>　{dt.year - 1911}/{dt.month}/{dt.day}（週{WK[dt.weekday()]}）{e(x.get("t", "")[:2])}:{e(x.get("t", "")[2:])}<br><b>{e(t)}</b>・{e(x.get("kind", ""))}<br><span style="color:#5b554a;font-size:14px">{e(x.get("court", ""))}{e(x.get("room", ""))}，{e(x.get("div", ""))}股・{e(x.get("no", ""))}</span></div>')
        B.append('<div style="color:#6e675a;font-size:12px">來自司法院公開庭期表，時間與法庭以開庭通知為準。</div>')
    if groups:
        B.append('<h3 style="font-size:16px;margin:22px 0 6px">新進展</h3>')
        for t, L in groups:
            B.append(f'<div style="margin:12px 0 4px;font-weight:700;font-size:15.5px">{e(t)}（{len(L)} 則）</div>')
            for z in L[:8]:
                link = f' <a href="{e(z["url"])}" style="color:#9a6b00">原文</a>' if z['url'] else ''
                B.append(f'<div style="padding:7px 0 7px 10px;border-left:3px solid #e4ded1;margin:6px 0"><span style="color:#6e675a;font-size:13px">{e(z["date"])}</span>　<b>{e(z["what"])}</b>{("・" + e(z["sub"])) if z["sub"] else ""}{link}' + (f'<br><span style="color:#6e675a;font-size:13px">{e(z["no"])}</span>' if z['no'] else '') + (f'<br><span style="font-size:14px">{e(z["main"])}</span>' if z['main'] else '') + '</div>')
            if len(L) > 8: B.append(f'<div style="color:#6e675a;font-size:13px">另外 {len(L) - 8} 則請到 App 的「動態」看。</div>')
        B.append('<div style="color:#6e675a;font-size:12px">新聞稿與裁判內容摘自原文（主文取前段）；完整內容以原文為準。</div>')
    if errs:
        B.append(f'<h3 style="font-size:16px;margin:22px 0 6px">App 這週回報的錯誤（{len(errs)} 則）</h3><div style="color:#5b554a;font-size:13px">你不用處理，這是給維護用的紀錄。</div>')
        for x in errs[-10:]:
            B.append(f'<div style="font-size:13px;padding:4px 0;border-top:1px solid #e4ded1">{e(x.get("at", "")[:16].replace("T", " "))} UTC・{e(x.get("w", ""))}・{e(x.get("m", ""))}</div>')
    B.append(f'<p style="margin-top:22px"><a href="{APP}" style="background:#e9b949;color:#1d1b17;padding:10px 16px;border-radius:10px;text-decoration:none;font-weight:700">打開案件追蹤</a></p></div>')
    body = ''.join(B)
    text = subj + '\n\n' + '\n'.join(f'{t}：{len(L)} 則' for t, L in groups) + ('\n' if groups else '') + '\n'.join(f'{(dt - TODAY).days} 天後 {t} {x.get("kind", "")}' for dt, x, t in hs) + f'\n\n{APP}'

    if DRY:
        open('/tmp/digest_preview.html' if not os.environ.get('PREVIEW') else os.environ['PREVIEW'], 'w').write(body); print(subj); print(text); return
    u, k = os.environ.get('ALARM_URL'), os.environ.get('ALARM_KEY')
    if not (u and k): print('沒有寄信設定（ALARM_URL / ALARM_KEY），不寄'); return
    r = post(u, {'a': 'mail', 'k': k, 'subj': subj, 'html': body, 'text': text})
    if not r.get('ok') or not r.get('sent'): print('寄信失敗：', r); sys.exit(1)
    print('已寄出：', subj)
    if errs: gas('errs', clear=1)
    save(all_doc, all_news, first, S_doc, S_news, sent_now=True)


def save(all_doc, all_news, first, S_doc, S_news, sent_now):
    if DRY: return
    if not all_doc: return   # 沒讀到任何案件資料：不要存空清單
    if not sent_now and not first: return   # 沒寄信：維持原清單，新東西留到下次有事時一起寄
    json.dump({'docs': sorted(set(all_doc)), 'news': sorted(set(all_news)), 'at': TODAY.isoformat()}, open(os.path.join(ROOT, 'data_src', 'digest_sent.json'), 'w'), ensure_ascii=False)


if __name__ == '__main__':
    main()
