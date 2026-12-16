"""錯字容錯：同音、近音、形近。讀音與倉頡碼來自 Unicode Unihan（build/hanzi.txt）。只產生候選，是否成立一律由司法院查得到、抬頭對得上來決定。"""
import os, re
F = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hanzi.txt'); D = {}; BY = {}
for l in open(F, encoding='utf-8'):
    if l[0] == '#' or len(l) < 4: continue
    py, cj, lv = l[1:].rstrip('\n').split(','); D[l[0]] = (py[:-1], py[-1], cj, lv)
NEAR = [(r'^zh', 'z'), (r'^ch', 'c'), (r'^sh', 's'), (r'^l(?=[^v])', 'n'), (r'^r', 'l'), (r'^hu(?=[ao])', 'f'), (r'ng$', 'n')]
def loose(p):
    for a, b in NEAR: p = re.sub(a, b, p)
    return p
for c, v in D.items():
    if v[3] == '1': BY.setdefault(loose(v[0]), []).append(c)
def lev(a, b):
    if abs(len(a) - len(b)) > 1: return 9
    r = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        q = [i]
        for j, y in enumerate(b, 1): q.append(min(r[j] + 1, q[-1] + 1, r[j - 1] + (x != y)))
        r = q
    return r[-1]
def near(a, b):
    """兩個字有多像：0 相同、1 同音同調、2 同音、3 近音、4 形近、9 不像"""
    if a == b: return 0
    if a not in D or b not in D: return 9
    x, y = D[a], D[b]
    if x[0] == y[0]: return 1 if x[1] == y[1] else 2
    if loose(x[0]) == loose(y[0]): return 3
    if min(len(x[2]), len(y[2])) >= 3 and lev(x[2], y[2]) <= 1: return 4
    return 9
def dist(a, b):
    """同長度、最多錯一個字（四字以上可錯兩個）才算；回傳 0 表示相同、9 不算"""
    if len(a) != len(b): return 9
    d = [near(x, y) for x, y in zip(a, b)]; w = [x for x in d if x]
    return 9 if any(x == 9 for x in w) or len(w) > (2 if len(a) >= 4 else 1) else (max(w) + len(w) - 1 if w else 0)
def names(n, surnames, cap=44):
    """江明男 → 江明南、江銘男…（一次只換一個字；姓只換成別的姓）"""
    out = []
    for i, c in enumerate(n):
        if c not in D: continue
        for x in BY.get(loose(D[c][0]), []) + [k for k, v in D.items() if v[3] == '1' and near(c, k) == 4]:
            if x == c or (i == 0 and x not in surnames): continue
            out.append((near(c, x) + (2 if i == 0 else 0), n[:i] + x + n[i + 1:]))
    return [w for _, w in sorted(dict.fromkeys(out), key=lambda t: t[0])][:cap]
# 司法院常用字別（同一個字別打錯一個字時的候選）
WORDS = '''訴 上 上訴 上易 易 簡 簡上 審訴 審易 審簡 原訴 原易 原上訴 金訴 金上訴 金簡 金簡上 金 金上 重訴 重上 重金 金重訴 金上重訴 重上更一 上更一 上更二 重上更二 重上更三 侵訴 侵上訴 侵重訴 侵上重訴 交訴 交易 交簡 交上訴 交上易 選訴 選上訴 選 重選 矚訴 矚重訴 矚上訴 矚上重訴 矚易 國審訴 國審重訴 國審上訴 國審上重訴 軍訴 軍重訴 少連訴 毒訴
 台上 台抗 台非 台再 台聲 台簡上 台職上 抗 聲 聲再 聲判 聲自 再 再易 再審 自 自更一 附民 重附民 審附民 審金訴 審重訴 審金易 審交訴 審侵訴 緝 訴緝 易緝 金訴緝 全 全事聲 裁全 補 重訴更一 訴更一 訴更二 勞訴 重勞訴 勞上 勞上易 勞簡 勞簡上 勞專調 建 建上 重建上 建簡上 家繼訴 重家繼訴 家財訴 家上 重家上 婚 家親聲 監宣 消 消上 消簡 消小上 小 小上 國 國上 重國 重國上 公 公上 海商 保險 保險上 保險簡上 保險小上 證 智 智上 智簡 票 票簡
 商訴 商上 商全 商調 商非 商抗 商聲 商全更一 商全更二 民專訴 民專上 民專上更一 民商訴 民商上 民商上易 民著訴 民著上 民著上易 民營訴 民營上 民公訴 民公上 民他訴 民專抗 民暫 民聲 民全 刑智上訴 刑智上易 刑智上重訴 刑智抗 刑營訴 刑營上訴 刑國營訴 行專訴 行商訴 行著訴 行公訴 重附民上 附民上
 停 交 交上 簡更一 訴聲 地訴 年訴 稅簡 巡交 原 上字 判 裁 抗更一 聲更一 懲 澄 職 法'''.split()
def words(w):
    """傷訴 → [(1,'商訴'), (2,'上訴')…]"""
    o = [(dist(w, x), x) for x in WORDS if x != w]; return sorted(x for x in o if x[0] < 9)
if __name__ == '__main__':
    import sys; print(words(sys.argv[1])); print(names(sys.argv[2], set('江姜蔣'))) if len(sys.argv) > 2 else None
