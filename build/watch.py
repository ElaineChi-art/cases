"""所有自動更新產品的健康檢查：每 6 小時看一次各 repo 的排程工作，連續失敗或太久沒成功就寄信給她（只寄她自己）。
同一個問題只在剛發生的那 6 小時內寄一次，不會一直寄。"""
import os, json, time, urllib.request, datetime
T = os.environ.get('GH_TOKEN', '')
W = [  # repo, workflow 檔名, 產品名, 多久沒成功算異常（小時）
    ('podcasts', 'build.yml', '英中 Podcast', 30, 'publish'),
    ('semisight', 'pages.yml', 'SemiSight 半導體情報（每日法規／製造重跑）', 30),
    ('semisight', 'patents.yml', 'SemiSight 專利資料（每週）', 24 * 8),   # 這個工作每小時收件，沒事做也算成功 → 要看「發布」那一步
    ('cases', 'update.yml', '案件追蹤每日更新', 30),
    ('cases', 'curate.yml', '案件追蹤深度整理', 0),
    ('ElaineChi-art.github.io', 'npr.yml', 'NPR 新聞英語', 30),
    ('ElaineChi-art.github.io', 'jobs.yml', '實習雷達', 30),
    ('sky', 'update-data.yml', '星空羅盤', 14),
    ('research-radar', 'daily.yml', '研究雷達', 30),
    ('chainwatch', 'update.yml', '鏈上監控台', 30),
    ('exam-radar', 'daily.yml', '申論實務雷達', 30),
    ('factors', 'update.yml', '市場因子', 80),
    ('twdata', 'update.yml', '台股資料平台', 80),
    ('taiwan-stock-dashboard', 'daily.yml', '台股儀表板', 80),
]
def get(u):
    r = urllib.request.Request(u, headers={'Accept': 'application/vnd.github+json', **({'Authorization': 'Bearer ' + T} if T else {})})
    return json.loads(urllib.request.urlopen(r, timeout=30).read())
ts = lambda s: datetime.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
now = time.time(); bad = []
for repo, wf, name, hrs, *job in W:
    try: runs = [x for x in get(f'https://api.github.com/repos/ElaineChi-art/{repo}/actions/workflows/{wf}/runs?per_page=' + ('40' if job else '10'))['workflow_runs'] if x['status'] == 'completed' and x['conclusion'] in ('success', 'failure', 'timed_out')]
    except Exception as e: print(name, '讀不到', e); continue
    if not runs: continue
    if job:   # 只算真的跑到指定步驟的那幾次
        R = []
        for x in runs:
            j = [y for y in get(x['jobs_url'])['jobs'] if y['name'] == job[0]]
            if j and j[0]['conclusion'] in ('success', 'failure'): x = dict(x, conclusion=j[0]['conclusion']); R.append(x)
        runs = R or runs[:1]
    last = runs[0]; okr = [x for x in runs if x['conclusion'] == 'success']
    two = len(runs) > 1 and runs[0]['conclusion'] != 'success' and runs[1]['conclusion'] != 'success'
    new = now - ts(last['updated_at']) < 6.2 * 3600
    stale = hrs and (not okr or now - ts(okr[0]['updated_at']) > hrs * 3600)
    st = '正常' if last['conclusion'] == 'success' else '失敗'
    print(f'{name}：最近一次{st}', '（連續失敗）' if two else '', '（太久沒成功）' if stale else '')
    if (two and new) or (stale and new and last['conclusion'] != 'success'):
        since = okr[0]['updated_at'][:16].replace('T', ' ') + ' UTC' if okr else '近 10 次都沒有'
        bad.append(f'<li><b>{name}</b>：連續失敗，最後一次成功是 {since}。<a href="{last["html_url"]}">看紀錄</a></li>')
if bad and os.environ.get('ALARM_URL'):
    body = '<p>下面的自動更新出問題了，Claude 下次開工會先修：</p><ul>' + ''.join(bad) + '</ul>'
    b = json.dumps({'a': 'mail', 'k': os.environ['ALARM_KEY'], 'subj': f'⚠️ {len(bad)} 個產品自動更新失敗', 'html': body, 'text': body}).encode()
    print(urllib.request.urlopen(urllib.request.Request(os.environ['ALARM_URL'], data=b, headers={'Content-Type': 'text/plain'}), timeout=60).read()[:100])
