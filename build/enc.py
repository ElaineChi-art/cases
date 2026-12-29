"""加密：docs/data/*.json → *.enc（App 讀）；data_src/*.json → data_src/*.json.enc（給 Actions 重建用）。
內容沒變就不重寫（避免每天產生無意義的提交）。python3 build/enc.py --dec 反向解開 data_src。"""
import os, glob, gzip, base64, hashlib, hmac, sys
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
k = os.environ.get('MM_KEY') or open(os.path.expanduser('~/Library/Kaoshi/cases-key.txt')).read().strip()
key = base64.urlsafe_b64decode(k + '=' * (-len(k) % 4)); A = AESGCM(key)
if '--dec-docs' in sys.argv:   # 週報用：解開各案與庭期（不含全文與大型清單）
    for f in glob.glob(os.path.join(ROOT, 'docs', 'data', '*.enc')):
        n = os.path.basename(f)
        if n.endswith('_text.enc') or n in ('notable.enc',): continue
        b = open(f, 'rb').read(); open(f[:-4] + '.json', 'wb').write(gzip.decompress(A.decrypt(b[:12], b[12:], b'cases')))
    sys.exit()
if '--dec' in sys.argv:
    for f in glob.glob(os.path.join(ROOT, 'data_src', '*.json.enc')):
        b = open(f, 'rb').read(); open(f[:-4], 'wb').write(gzip.decompress(A.decrypt(b[:12], b[12:], b'cases'))); print('解開', os.path.basename(f))
    sys.exit()
pairs = [(f, f[:-5] + '.enc') for f in glob.glob(os.path.join(ROOT, 'docs', 'data', '*.json'))] + [(f, f + '.enc') for f in glob.glob(os.path.join(ROOT, 'data_src', '*.json'))]
for src, dst in pairs:
    raw = open(src, 'rb').read(); h = hmac.new(key, raw, hashlib.sha256).hexdigest(); hf = dst + ".sha"  # 帶鑰匙的指紋
    if os.path.exists(dst) and os.path.exists(hf) and open(hf).read() == h: continue
    z = gzip.compress(raw, 9, mtime=0); iv = os.urandom(12)
    open(dst, 'wb').write(iv + A.encrypt(iv, z, b'cases')); open(hf, 'w').write(h); print('加密', os.path.basename(src), len(z) // 1024, 'KB')
# 訪客版（只有公開案件 c1–c4）跟著加密檔一起更新
try:
    import runpy; runpy.run_path(os.path.join(ROOT, 'build', 'pub.py'), run_name='pub')
except Exception as e:
    print('訪客版更新失敗：', e)
