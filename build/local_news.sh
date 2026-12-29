#!/bin/bash
# 法務部／各檢察署新聞稿只開放臺灣境內連線，GitHub 雲端連不到。
# 這支由她的 Mac 每天執行（launchd：~/Library/LaunchAgents/tw.elaine.cases-news.plist）：
# 抓所有台灣案件（含 App 裡新增的）的官方新聞稿 → 加密推上 GitHub → 叫雲端重整一次。
set -u
cd "$(dirname "$0")/.." || exit 1
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin
LOG=_private/local_news.log; exec >>"$LOG" 2>&1
echo "== $(date '+%F %T')"
for i in $(seq 1 20); do curl -sfI -m 10 https://github.com >/dev/null && break; sleep 15; done   # 剛睡醒時網路可能還沒好
git checkout -- docs/data data_src 2>/dev/null
git pull -q --rebase --autostash -X theirs || { git rebase --abort 2>/dev/null; echo 'pull 失敗'; exit 1; }
python3 build/enc.py --dec >/dev/null || exit 1
export GAS_URL="$(cat _private/gas/.url)" GAS_TOKEN="$(cat _private/gas/.token)"
python3 build/gas_merge.py
for id in $(python3 -c "import json;print(' '.join(c['id'] for c in json.load(open('data_src/cases.json')) if c.get('type')!='us'))"); do
  timeout 900 python3 build/fetch_news.py "$id"
done
# 庭期表也只開放臺灣境內連線：先整理出各案件的歷審案號，再查庭期
python3 build/parse.py >/dev/null 2>&1; timeout 300 python3 build/hearing.py run
python3 build/db.py >/dev/null 2>&1
python3 build/enc.py >/dev/null
# 只提交新聞稿；cases/index 等設定還原成版本庫裡的（App 新增的案件只存在 GAS）
git checkout -- data_src/cases.json.enc data_src/cases.json.enc.sha data_src/index.json.enc data_src/index.json.enc.sha 2>/dev/null
git add data_src/*_news.json.enc data_src/*_news.json.enc.sha 2>/dev/null
git add docs/data/hearings.enc docs/data/hearings.enc.sha docs/data/db.enc docs/data/db.enc.sha 2>/dev/null; git add docs/pub 2>/dev/null || true
git checkout -- docs/data 2>/dev/null
if git diff --cached --quiet; then echo '新聞稿沒有變化'; exit 0; fi
git commit -q -m "官方新聞稿（本機抓取）$(date +%F)" && for i in 1 2 3; do git pull -q --rebase --autostash -X theirs && git push -q && break; sleep $((i*10)); done
python3 - <<'EOF'
import json, os, urllib.request
u, t = os.environ['GAS_URL'], os.environ['GAS_TOKEN']
print(urllib.request.urlopen(urllib.request.Request(u, data=json.dumps({'a': 'refresh', 't': t}).encode(), headers={'Content-Type': 'text/plain'}), timeout=60).read().decode()[:200])
EOF
