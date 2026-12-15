#!/bin/bash
# 深度整理（本機）：每 10 分鐘由 launchd 叫醒（~/Library/LaunchAgents/tw.elaine.cases-curate.plist）。
# 雲端沒有語言模型 → 由她的 Mac 用 Claude Code（headless）把 App 新增的案件整理成和輝達案／京華城案同等的完整版。
# Mac 睡眠時錯過的排程，醒來後 launchd 會補跑一次；同時只會有一個在跑（curate.py 用檔案鎖）。
set -u
cd "$(dirname "$0")/.." || exit 1
export PATH=/opt/homebrew/bin:/usr/local/bin:/opt/anaconda3/bin:/usr/bin:/bin:/usr/sbin:/sbin
export HOME="${HOME:-/Users/elaine}"
LOG="$HOME/Library/Logs/cases-curate.log"
# 日誌超過 5MB 就輪替
[ -f "$LOG" ] && [ "$(stat -f%z "$LOG")" -gt 5000000 ] && mv -f "$LOG" "$LOG.1"
exec >>"$LOG" 2>&1
export GAS_URL="$(cat _private/gas/.url)" GAS_TOKEN="$(cat _private/gas/.token)"
python3 build/curate.py run
