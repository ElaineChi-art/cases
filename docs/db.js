/* 在我追蹤的案件裡搜尋。資料來自 build/db.py 正規化後的資料表（db.enc）：
   載入時把常用欄位建成查表（當事人、法條、案號），查詢不必逐筆掃描；裁判全文另外按需載入後逐字比對。
   一個輸入框可以打：人名、法條（證交法174、刑法第336條）、案號（112商訴19）、任何字詞。 */
'use strict';
const DB = (() => {
  let R = null, P = null;
  const N = s => String(s || '').normalize('NFKC').replace(/臺/g, '台').replace(/\s+/g, '').toLowerCase();
  /* 中文查英文原文用的對照（美國案的起訴書、新聞稿是英文）：只放法律與本案常見詞的標準譯法 */
  const ZH_EN = { 洗錢: ['money laundering'], 詐欺: ['fraud'], 詐騙: ['fraud', 'scam'], 電信詐欺: ['wire fraud'], 共謀: ['conspiracy'], 起訴書: ['indictment'], 走私: ['smuggl'], 轉運: ['divert', 'transship'],
    出口管制: ['export control'], 沒收: ['forfeiture'], 比特幣: ['bitcoin'], 加密貨幣: ['cryptocurrency'], 伺服器: ['server'], 晶片: ['chip', 'gpu'], 認罪: ['pleaded guilty', 'plead guilty'], 逮捕: ['arrest'],
    交保: ['bail', 'bond'], 人口販運: ['trafficking'], 強迫勞動: ['forced labor'], 柬埔寨: ['cambodia'], 中國: ['china', 'prc'], 新加坡: ['singapore'], 馬來西亞: ['malaysia'], 臺灣: ['taiwan'], 台灣: ['taiwan'],
    輝達: ['nvidia'], 美超微: ['super micro', 'supermicro'], 太子集團: ['prince group', 'prince holding'], 司法部: ['department of justice'], 檢察官: ['prosecutor'] };
  const LAWAB = { 證交法: '證券交易法', 刑訴: '刑事訴訟法', 刑訴法: '刑事訴訟法', 民訴: '民事訴訟法', 民訴法: '民事訴訟法', 營秘法: '營業秘密法', 洗防法: '洗錢防制法', 洗錢法: '洗錢防制法',
    貪污條例: '貪污治罪條例', 貪汙治罪條例: '貪污治罪條例', 國安法: '國家安全法', 都計法: '都市計畫法', 行訴: '行政訴訟法', 行訴法: '行政訴訟法', 行程法: '行政程序法', 投保法: '證券投資人及期貨交易人保護法',
    政治獻金法: '政治獻金法', 公司法: '公司法', 銀行法: '銀行法', 會計師法: '會計師法', 刑法: '刑法', 民法: '民法', 憲法: '憲法' };
  const tab = t => R.T[t].rows.map(r => Object.fromEntries(R.T[t].cols.map((c, i) => [c, r[i]])));
  async function ready() {
    if (P) return P;
    return P = (async () => {
      R = await load('db');
      const X = {}; for (const t in R.T) X[t] = tab(t);
      const by = (L, k) => { const m = new Map(); for (const r of L) { const v = r[k]; m.has(v) ? m.get(v).push(r) : m.set(v, [r]) } return m };
      X.caseById = new Map(X.case.map(c => [c.id, c])); X.docByKey = new Map(X.document.map(d => [d.key, d])); X.docketById = new Map(X.docket.map(d => [d.id, d]));
      X.partyById = new Map(X.party.map(p => [p.id, p])); X.dpByParty = by(X.doc_party, 'party_id'); X.dsByStat = by(X.doc_statute, 'statute_id');
      X.cdByDocket = by(X.case_docket, 'docket_id'); X.aliasByParty = by(X.party_alias, 'party_id'); X.cpByParty = by(X.case_party || [], 'party_id');
      X.laws = [...new Set(X.statute.map(s => s.law))].sort((a, b) => b.length - a.length);
      return X;
    })().catch(e => { P = null; throw e });
  }
  const caseName = (X, id) => { const c = (typeof CASES !== 'undefined' && CASES.find(x => x.id === id)) || X.caseById.get(id); return c ? (c.t || c.title) : id };
  /* 當事人：名字或簡稱包含查詢字（兩字以上），依涉及案件數排序 */
  function people(X, q) {
    const n = N(q); if (n.length < 2) return [];
    const hit = new Map();
    for (const p of X.party) if (N(p.name).includes(n)) hit.set(p.id, p.name);
    for (const a of X.party_alias) if (N(a.alias).includes(n)) hit.set(a.party_id, X.partyById.get(a.party_id).name);
    return [...hit.keys()].map(id => {
      const L = X.dpByParty.get(id) || [], cs = new Map();
      for (const r of L) { const d = X.docByKey.get(r.doc); if (!d) continue; const o = cs.get(d.case_id) || { id: d.case_id, roles: new Set(), n: 0, last: '', story: '' }; if (r.role) o.roles.add(r.role); o.n++; if ((d.d8 || '') > o.last) o.last = d.d8 || ''; cs.set(d.case_id, o) }
      for (const r of X.cpByParty.get(id) || []) { const o = cs.get(r.case_id) || { id: r.case_id, roles: new Set(), n: 0, last: '', story: '' }; o.story = o.story || `${r.src}：${r.role || '有提到'}`; cs.set(r.case_id, o) }
      return { id, name: X.partyById.get(id).name, alias: (X.aliasByParty.get(id) || []).map(a => a.alias), kind: X.partyById.get(id).kind, cases: [...cs.values()].sort((a, b) => b.last.localeCompare(a.last)) };
    }).filter(p => p.cases.length).sort((a, b) => (N(b.name) === n || b.alias.some(x => N(x) === n)) - (N(a.name) === n || a.alias.some(x => N(x) === n)) || b.cases.length - a.cases.length || a.name.length - b.name.length).slice(0, 12);
  }
  /* 案件：案名、整理版標題、別名 */
  function cases(X, q) {
    const n = N(q); if (n.length < 2) return [];
    const ids = new Set(); for (const a of X.case_alias || []) if (N(a.alias).includes(n)) ids.add(a.case_id);
    for (const c of (typeof CASES !== 'undefined' ? CASES : [])) if (N(c.t).includes(n)) ids.add(c.id);
    return [...ids];
  }
  /* 法條：「證交法174」「刑法第336條之1」「證券交易法 第 171 條」 */
  function statute(X, q) {
    const t = N(q).replace(/第/g, '').replace(/條$/, ''); let law = null, rest = '';
    for (const k of Object.keys(LAWAB).sort((a, b) => b.length - a.length)) if (t.startsWith(k)) { law = LAWAB[k]; rest = t.slice(k.length); break }
    if (!law) for (const l of X.laws) if (t.startsWith(N(l))) { law = l; rest = t.slice(N(l).length); break }
    if (!law) return null;
    const m = rest.match(/^(\d+)(?:條)?(?:之(\d+))?/); const art = m ? m[1] + (m[2] ? '之' + m[2] : '') : '';
    const S = X.statute.filter(s => s.law === law && (!art || s.art === art || (!m[2] && s.art.startsWith(m[1] + '之'))));
    const out = new Map();
    for (const s of S) for (const r of X.dsByStat.get(s.id) || []) { const d = X.docByKey.get(r.doc); if (!d) continue; const o = out.get(d.case_id) || { id: d.case_id, n: 0, docs: [] }; o.n += r.n; o.docs.push({ ...d, n: r.n, art: s.art }); out.set(d.case_id, o) }
    return { law, art, cases: [...out.values()].sort((a, b) => b.n - a.n).map(o => ({ ...o, docs: o.docs.sort((a, b) => b.n - a.n) })) };
  }
  /* 案號：年度＋號數相同，字別相同或差一字 */
  function docket(X, q) {
    const m = N(q).match(/(\d{2,3})年?度?([一-鿿()（）]{1,10}?)字?第?(\d{1,6})號?/); if (!m) return [];
    return X.docket.filter(d => d.year === m[1] && String(+d.no) === String(+m[3]) && (d.word === m[2] || (d.word.length === m[2].length && [...d.word].filter((c, i) => c !== m[2][i]).length <= 1)))
      .flatMap(d => (X.cdByDocket.get(d.id) || []).map(cd => ({ id: cd.case_id, label: d.label, pub: d.public, exact: d.word === m[2] })));
  }
  /* 全文：所有追蹤案件的裁判全文（去空白、全半形統一後比對），每份最多 3 段前後文 */
  const NX = new Map();
  function norm(tx) {   // 去掉空白後的字串＋對回原文位置的對照表（每份只算一次）
    let o = NX.get(tx); if (o) return o;
    const ix = new Int32Array(tx.length); let s = '', k = 0;
    for (let i = 0; i < tx.length; i++) { const c = tx[i]; if (/\s/.test(c)) continue; const n = c.normalize('NFKC').toLowerCase(); s += n.length === 1 ? (n === '臺' ? '台' : n) : c.toLowerCase().length === 1 ? c.toLowerCase() : c; ix[k++] = i }
    NX.set(tx, o = { s, ix }); return o;
  }
  function terms(X, q) {   // 查詢字＋英文寫法（同一人的英文名／中英對照詞）
    const n = N(q), T = [{ k: n, via: '' }]; if (n.length < 2) return T;
    for (const p of X.party) if (N(p.name) === n || (X.aliasByParty.get(p.id) || []).some(a => N(a.alias) === n)) for (const a of X.aliasByParty.get(p.id) || []) if (!/[一-鿿]/.test(a.alias) && N(a.alias).length >= 4) T.push({ k: N(a.alias), via: a.alias, only: a.case_id });   // 英文名只在這個人自己的案件裡找
    for (const [zh, en] of Object.entries(ZH_EN)) if (n === N(zh) || (n.length >= 2 && n.includes(N(zh)) && n.length <= zh.length + 1)) for (const e of en) T.push({ k: N(e), via: e });
    return T.filter((x, i) => T.findIndex(y => y.k === x.k) === i);
  }
  function storyStrings(S) { const out = []; (function walk(v, path) { if (typeof v === 'string') { if (v.length >= 4 && !/^(https?:|data\/|img\/)/.test(v)) out.push(v) } else if (Array.isArray(v)) v.forEach(x => walk(x)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!/^(photos|src|url|img|q|aka_src)$/.test(k)) walk(x) })(S); return out }
  const words = q => { const W = String(q || '').normalize('NFKC').split(/[\s,，、；;]+/).filter(w => N(w).length >= 2); return W.length ? W : [String(q || '')] };
  async function storyHits(X, q, only) {   // 中文的案情整理（美國案也是中文寫的）；多個詞時每個詞都要出現
    const WS = words(q).map(N); if (WS.join('').length < 2) return [];
    const R = [];
    for (const c of X.case) { if (only && only !== c.id) continue; let d; try { d = await getCase(c.id) } catch (e) { continue }
      const hits = []; let cnt = 0; const SS = [...new Set(storyStrings(d.story || {}))];
      if (WS.length > 1 && !WS.every(w => SS.some(s => norm(s).s.includes(w)))) continue;
      for (const n of WS) for (const s of SS) { const o = norm(s); let i = o.s.indexOf(n); while (i >= 0) { cnt++; if (hits.length < 3) { const a = o.ix[i], b = o.ix[i + n.length - 1] + 1; hits.push({ pre: s.slice(Math.max(0, a - 30), a), hit: s.slice(a, b), post: s.slice(b, b + 40) }) } i = o.s.indexOf(n, i + n.length) } }
      if (cnt) R.push({ id: c.id, cnt, hits }) }
    return R.sort((a, b) => b.cnt - a.cnt);
  }
  async function fulltext(X, q, only) {
    const n = N(q); if (n.length < 2) return { n: 0, L: [] };
    const out = []; let total = 0; const WS = words(q), TW = WS.map(w => terms(X, w)), TS = TW.flat();
    const CS = X.case.filter(c => !only || only === c.id), TX = await Promise.all(CS.map(c => getText(c.id).catch(() => null)));
    for (const [ci, c] of CS.entries()) {
      const T = TX[ci]; if (!T) continue;
      for (const [jid, tx] of Object.entries(T)) {
        const o = norm(tx); let cnt = 0, via = ''; const hits = [];
        if (TW.length > 1 && !TW.every(G => G.some(tm => (!tm.only || tm.only === c.id) && o.s.includes(tm.k)))) continue;   // 每個詞都要在這份裁判出現
        const cap = Math.max(1, Math.floor(3 / TW.length));
        const TO = TW.length > 1 ? TW.map(G => [G, G.reduce((s, tm) => s + count(o.s, tm.k), 0)]).sort((a, b) => a[1] - b[1]).flatMap(x => x[0]) : TS;   // 罕見的詞先給前後文
        for (const tm of TO) { if (tm.only && tm.only !== c.id) continue; const k = tm.k; let i = o.s.indexOf(k), c0 = cnt, mine = 0;
          while (i >= 0) { cnt++; if (hits.length < 3 && (TW.length === 1 || mine++ < cap)) { const a = o.ix[i], b = o.ix[i + k.length - 1] + 1; hits.push({ pos: a, ql: b - a, pre: tx.slice(Math.max(0, a - 40), a).replace(/\s+/g, ' '), hit: tx.slice(a, b), post: tx.slice(b, b + 50).replace(/\s+/g, ' ') }) } i = o.s.indexOf(k, i + k.length) }
          if (cnt > c0 && tm.via && !via) via = tm.via }
        if (!cnt) continue; total += cnt;
        const d = X.docByKey.get(c.sys === 'us' ? c.id + '/' + jid : jid) || {};
        out.push({ id: c.id, jid, cnt, hits, via, d8: d.d8 || '', kind: d.kind || '', label: (X.docketById.get(d.docket_id) || {}).label || jid });
      }
    }
    return { n: total, L: out.sort((a, b) => b.cnt - a.cnt || b.d8.localeCompare(a.d8)), terms: TS.filter(x => x.via).map(x => x.via), story: await storyHits(X, q, only) };
  }
  /* ── 案件排序（多個詞）──《機器學習聖經》17-3、17-4 的 TF-IDF 檢索；多詞要每個詞都在同一件案件出現；
     原文沒有逐字出現的詞（換個說法，如「走私到中國」）改用兩字一組比對，至少六成片段出現才算（本文分析） */
  const CORP = new Map();
  async function corpus(X, c) {   // 一件案件可搜的所有文字：中文整理、裁判全文、案由與當事人
    if (CORP.has(c.id)) return CORP.get(c.id);
    let d = null, T = null; try { d = await getCase(c.id) } catch (e) { } try { T = await getText(c.id) } catch (e) { }
    const parts = [...storyStrings((d || {}).story || {}), ...((d || {}).docs || []).map(x => `${x.court} ${x.no} ${x.kind} ${x.cause || ''} ${x.main || ''}`), ...Object.values(T || {}), c.title || '', caseName(X, c.id)];
    const s = parts.map(x => norm(String(x)).s).join('\u0001'); CORP.set(c.id, s); return s;
  }
  const count = (s, k) => { if (!k) return 0; let n = 0, i = s.indexOf(k); while (i >= 0 && n < 5000) { n++; i = s.indexOf(k, i + k.length) } return n };
  const bigr = k => { const a = []; for (let i = 0; i + 2 <= k.length; i++) a.push(k.slice(i, i + 2)); return a };
  async function rank(X, q) {
    const WS = String(q || '').normalize('NFKC').split(/[\s,，、；;]+/).filter(w => N(w).length >= 2);
    if (!WS.length) return [];
    const CS = X.case, C2 = await Promise.all(CS.map(c => corpus(X, c)));
    const per = WS.map(w => {   // 每個詞：每件案件的分數（0＝沒找到）
      const n = N(w), TS = terms(X, w);
      const structured = new Set([...cases(X, w), ...docket(X, w).map(d => d.id), ...((statute(X, w) || {}).cases || []).map(c => c.id), ...people(X, w).flatMap(p => p.cases.map(c => c.id))]);
      let tf = CS.map((c, i) => TS.reduce((s, tm) => s + (tm.only && tm.only !== c.id ? 0 : count(C2[i], tm.k)), 0));
      let fuzzy = false;
      if (!tf.some(x => x) && !structured.size && /[一-鿿]/.test(n) && n.length >= 4) {   // 換個說法：兩字一組
        const B = bigr(n); fuzzy = true;
        tf = CS.map((c, i) => { const hit = B.filter(b => C2[i].includes(b) || (ZH_EN[b] || []).some(e => C2[i].includes(N(e)))).length; return hit / B.length >= 0.6 ? hit : 0 });
      }
      const df = CS.filter((c, i) => tf[i] || structured.has(c.id)).length;
      const idf = Math.log(1 + CS.length / Math.max(1, df));
      return CS.map((c, i) => { const s = (tf[i] ? 1 + Math.log(tf[i]) : 0) * idf * (fuzzy ? 0.5 : 1) + (structured.has(c.id) ? 3 * idf : 0); return s });
    });
    const R = CS.map((c, i) => ({ id: c.id, hit: per.filter(s => s[i] > 0).length, s: per.reduce((a, s) => a + s[i], 0) }));
    const need = WS.length;
    const full = R.filter(r => r.hit === need).sort((a, b) => b.s - a.s);
    return full.map(r => r.id);   // 每個詞都要找到（「蘋果 三星 專利」不能因為「專利」就列出台積電案）
  }
  const warm = () => ready().then(X => Promise.all(X.case.map(c => getText(c.id).catch(() => null)))).catch(() => null);   // 打開搜尋頁就先在背景載入全文
  return { ready, warm, people, cases, statute, docket, fulltext, caseName, N, terms, rank };
})();

/* ── 畫面：在我的案件裡搜尋 ── */
const ftHTML = (X, q, only, ft, quiet) => { const sec = (t, n, body) => `<div class="panel"><div class="ph">${t}<span class="r" style="color:var(--ink3);font-weight:600">${n}</span></div>${body}</div>`; let h = '';
  if (ft.story && ft.story.length) h += sec('案情整理（中文）', `${ft.story.length} 件`, ft.story.map(r => `<div class="fft"><div class="ffh"><b>${esc(DB.caseName(X, r.id))}</b><small>整理版提到 ${r.cnt} 次</small></div>${r.hits.map(x => `<button class="fhit" data-fcase="${esc(r.id)}">…${esc(x.pre)}<mark>${esc(x.hit)}</mark>${esc(x.post)}…</button>`).join('')}</div>`).join(''));
  if (ft.L.length || (!quiet && !(ft.story && ft.story.length))) h += sec('全文', ft.n ? `${ft.n} 處、${ft.L.length} 份` : '沒有找到', ft.L.length ? (ft.terms && ft.terms.length ? `<div class="small muted" style="margin-bottom:6px">美國案原文是英文，也用「${esc([...new Set(ft.terms)].slice(0, 4).join('」「'))}」找。</div>` : '') + ft.L.slice(0, 30).map(r => `<div class="fft"><div class="ffh"><b>${esc(r.label)} ${esc(r.kind)}</b><small>${esc(d8s(r.d8))}・${esc(DB.caseName(X, r.id))}・${r.cnt} 處${r.via ? `・以英文「${esc(r.via)}」找到` : ''}</small></div>${r.hits.map(x => `<button class="fhit" data-fread="${esc(r.id)}|${esc(r.jid)}|${x.pos}|${x.ql}">…${esc(x.pre)}<mark>${esc(x.hit)}</mark>${esc(x.post)}…</button>`).join('')}${r.cnt > 3 ? `<button class="lnk fmore" data-fdoc="${esc(r.id)}|${esc(r.jid)}|${esc(q)}">這份還有 ${r.cnt - 3} 處，在原文裡逐一看</button>` : ''}</div>`).join('') + (ft.L.length > 30 ? `<div class="small muted">只列前 30 份，請加更多字縮小範圍。</div>` : '') : `<div class="small muted">${only ? '這件案件' : '追蹤中的裁判全文'}沒有「${esc(q)}」。可以試試較短的詞，或換個說法。</div>`);
  return h };
const d8s = s => s && s.length === 8 ? `${+s.slice(0, 4) - 1911}.${s.slice(4, 6)}.${s.slice(6)}` : '';
V.find = async ({ q = '', only = '' }) => {
  const X = await DB.ready(); const head = topbar('在我的案件裡搜尋') + `<form class="fbox" id="ff" role="search"><input id="fq" type="search" enterkeyhint="search" value="${esc(q)}" placeholder="人名、法條、案號或任何字詞" autocomplete="off"><button>搜尋</button></form>`;
  if (!q.trim()) return head + `<div class="fhelp"><p>在你追蹤的 ${X.case.length} 件案件、${X.document.length} 份裁判與文件裡找。</p><ul><li><b>人名或公司</b>：列出這個人出現在哪些案件、擔任什麼角色。</li><li><b>法條</b>：例如「證交法174」「刑法第336條」，列出哪些裁判引用、引用幾次。</li><li><b>案號</b>：例如「113金訴51」，字別打錯一個字也找得到。</li><li><b>任何字詞</b>：在所有裁判全文裡找，點結果直接跳到原文那一段。</li></ul></div>`;
  const multi = q.trim().split(/[\s,，、；;]+/).filter(w => w.length >= 2).length > 1, ppl = multi ? [] : DB.people(X, q), st = multi ? null : DB.statute(X, q), dk = multi ? [] : DB.docket(X, q), cs = multi ? [] : DB.cases(X, q), rk = multi ? await DB.rank(X, q) : [];
  let h = head;
  if (only) h += `<div class="fonly">只看：${esc(DB.caseName(X, only))}<button data-fonly="">看全部案件</button></div>`;
  const sec = (t, n, body) => `<div class="panel"><div class="ph">${t}<span class="r" style="color:var(--ink3);font-weight:600">${n}</span></div>${body}</div>`;
  if (multi) h += sec('最相關的案件', rk.length ? `${rk.length} 件` : '沒有', rk.length ? rk.slice(0, 5).map((id, i) => `<button class="frow" data-fcase="${esc(id)}"><b>${i + 1}. ${esc(DB.caseName(X, id))}</b></button>`).join('') + '<div class="small muted" style="margin-top:6px">每個詞都要出現在同一件案件；依罕見程度與出現次數排序。</div>' : `<div class="small muted">沒有一件案件同時有這幾個詞。可以少打一個詞再試。</div>`);
  if (cs.length) h += sec('案件', `${cs.length} 件`, cs.map(id => `<button class="frow" data-fcase="${esc(id)}"><b>${esc(DB.caseName(X, id))}</b></button>`).join(''));
  if (dk.length) h += sec('案號', `${dk.length} 筆`, dk.map(x => `<button class="frow" data-fcase="${esc(x.id)}"><b>${esc(x.label)}</b><small>${esc(DB.caseName(X, x.id))}${x.pub ? '' : '・尚未公開裁判'}${x.exact ? '' : '・字別和你打的差一個字'}</small></button>`).join(''));
  if (st) h += sec(`${esc(st.law)}${st.art ? '第' + esc(st.art) + '條' : ''}`, st.cases.length ? `${st.cases.length} 件案件引用` : '沒有引用', st.cases.length ? st.cases.map(c => `<div class="fst"><button class="frow" data-fcase="${esc(c.id)}"><b>${esc(DB.caseName(X, c.id))}</b><small>${c.docs.length} 份裁判，共引用 ${c.n} 次</small></button>${c.docs.slice(0, 4).map(d => `<button class="fdoc" data-fdoc="${esc(c.id)}|${esc(d.jid)}|${esc(st.law + '第' + (st.art || d.art.split('之')[0]) + '條')}"><span>${esc(d8s(d.d8))}</span>${esc((X.docketById.get(d.docket_id) || {}).label || '')} ${esc(d.kind || '')}${st.art ? '' : `（第${esc(d.art)}條）`}<em>${d.n} 次</em></button>`).join('')}</div>`).join('') : '<div class="small muted">追蹤中的裁判沒有引用這一條。</div>');
  if (ppl.length) h += sec('當事人', `${ppl.length} 位`, ppl.map(p => `<div class="fp"><div class="fpn"><b>${esc(p.name)}</b>${p.alias.length ? `<small>也寫作 ${esc(p.alias.join('、'))}</small>` : ''}<small>${p.cases.some(c => c.n) ? esc(p.kind) + '・' : ''}出現在 ${p.cases.length} 件案件</small></div>${p.cases.map(c => `<button class="frow" data-fcase="${esc(c.id)}" data-fwho="${esc(p.name)}"><b>${esc(DB.caseName(X, c.id))}</b><small>${c.n ? `${esc([...c.roles].join('、') || '角色未載')}・${c.n} 份裁判・最近 ${esc(d8s(c.last))}` : esc(c.story)}</small></button>`).join('')}</div>`).join(''));
  h += `<div id="ftx"${st || dk.length || ppl.length || cs.length || rk.length ? ' data-quiet="1"' : ''}><div class="panel"><div class="ph">全文<span class="r" style="color:var(--ink3);font-weight:600">搜尋中…</span></div><div class="small muted">正在所有裁判全文裡找「${esc(q)}」</div></div></div>`;
  return h + `<div class="src">只搜尋你追蹤中的案件。當事人與角色取自裁判抬頭；法條是程式從裁判全文抓出「法律名稱＋第幾條」，包含「同法第幾條」。</div>`;
};
A.find = async ({ q, only }) => {
  const bind = () => {
  const f = $('#ff'), i = $('#fq'); if (f) f.onsubmit = e => { e.preventDefault(); const v = i.value.trim(); cur()[1].q = v; i.blur(); render() };
  if (i && !q) setTimeout(() => i.focus(), 50);
  $$('[data-fcase]').forEach(b => b.onclick = () => go('case', { id: b.dataset.fcase, tab: 'sum' }));
  $$('[data-fread]').forEach(b => b.onclick = () => { const [id, jid, pos, ql] = b.dataset.fread.split('|'); go('read', { id, jid, pos: +pos, ql: +ql }) });
  $$('[data-fdoc]').forEach(b => b.onclick = () => { const [id, jid, q2] = b.dataset.fdoc.split('|'); go('read', { id, jid, q: q2 }) });
  $$('[data-fonly]').forEach(b => b.onclick = () => { cur()[1].only = b.dataset.fonly; render() }); };
  bind();
  if (!q || !q.trim()) { DB.warm(); return }
  const box = $('#ftx'), X = await DB.ready(), ft = await DB.fulltext(X, q, only);
  if (box && box.isConnected && cur()[1].q === q) { box.innerHTML = ftHTML(X, q, only, ft, box.dataset.quiet); bind() }
};
