/* 案件追蹤：核心（資料、路由、首頁、新增追蹤、案件頁：總覽／時間軸／動態／卷宗、閱讀器）
   關係板在 board.js、地圖在 geomap.js。所有內容只搬原文；推論一律標示（本文分析）。 */
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = { get(k, d) { try { const v = localStorage.getItem('ca_' + k); return v == null ? d : JSON.parse(v) } catch (e) { return d } }, set(k, v) { try { localStorage.setItem('ca_' + k, JSON.stringify(v)) } catch (e) { } } };
/* 司法院用的特殊字（主文項次）一般字型顯示成方框：項次換回一、二、三，其餘標明缺字 */
const CN12 = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
const clean = t => String(t ?? '').replace(/[\uf6a5-\uf6b0]/g, c => CN12[0xf6b0 - c.charCodeAt(0)] + '、').replace(/[\ue000-\uf8ff]/g, '');
const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), 2200) };
const cssv = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const IC = {
  search: '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m15.5 15.5 5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  back: '<svg viewBox="0 0 10 17"><path d="M8.5 1.5 1.5 8.5l7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  theme: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  sync: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 0 1-14.3 4.9M4 12A8 8 0 0 1 18.3 7.1M18.5 3v4.4h-4.4M5.5 21v-4.4h4.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

/* ── 加密資料 ── */
(() => { const m = location.hash.match(/k=([A-Za-z0-9_-]{40,})/); if (m) { LS.set('k', m[1]); history.replaceState(null, '', location.pathname) } })();
const kbytes = k => Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - k.length % 4) % 4)), c => c.charCodeAt(0));
async function load(name) {
  const k = LS.get('k', null);
  if (!k) { const r = await fetch('pub/' + name + '.json', { cache: 'no-cache' }); if (r.ok) return r.json(); throw new Error('LOCK') }   // 訪客版：只有公開案件
  let b; const r = await fetch('data/' + name + '.enc', { cache: 'no-cache' });
  if (r.ok) b = new Uint8Array(await r.arrayBuffer());
  else { if (!/^u[0-9a-f]{8}/.test(name)) throw new Error('找不到資料 ' + name); const j = await gas('bget', { k: name }); if (!j.d) throw new Error('還在整理，請稍候'); b = Uint8Array.from(atob(j.d), c => c.charCodeAt(0)) }   // 剛加入、網站還沒發布：先用她的 GAS 暫存的加密檔
  const key = await crypto.subtle.importKey('raw', kbytes(k), 'AES-GCM', false, ['decrypt']); let pt;
  try { pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: new TextEncoder().encode('cases') }, key, b.slice(12)) } catch (e) { LS.set('k', null); throw new Error('LOCK') }
  return JSON.parse(await new Response(new Blob([pt]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
}
/* 她自己的雲端（Google Apps Script）：憑證由鑰匙在手機上算出，不寫在網頁裡 */
const GAS = 'https://script.google.com/macros/s/AKfycbxFHG-L4r0NOBb-F5YppiGBvi_8CU12SbP8AN6rsVunarxgXW5_ZWaYfE_c4Ymb1kGggA/exec';
async function gasTok() { const k = LS.get('k', null); if (!k) throw new Error('LOCK');
  const key = await crypto.subtle.importKey('raw', kbytes(k), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('cases-gas')));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 32) }
async function gas(a, q = {}) { const body = JSON.stringify(Object.assign({ a, t: await gasTok() }, q)); let r;
  try { r = await fetch(GAS, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body, cache: 'no-store' }) } catch (e) { throw new Error('連不上雲端，請確認網路後再試') }
  if (!r.ok) throw new Error('雲端回應 ' + r.status); const j = await r.json(); if (!j.ok) throw new Error(j.err || '雲端錯誤'); return j }
/* 錯誤回報：App 出錯時記到她自己的雲端（同一次開啟最多 5 則、同一訊息只報一次），每週信件會列出 */
const APPV = '46', ERRS = new Set();
function report(m, w) { try { m = String(m || '').slice(0, 400); if (!m || m === 'LOCK' || /^連不上雲端/.test(m) || ERRS.has(m) || ERRS.size >= 5 || !LS.get('k', null)) return; ERRS.add(m);
  gas('err', { m, w: w || (cur() || [''])[0], v: APPV, ua: navigator.userAgent }).catch(() => { }) } catch (e) { } }
window.addEventListener('error', e => report(`${e.message || ''} @${String(e.filename || '').split('/').pop()}:${e.lineno || ''}`));
window.addEventListener('unhandledrejection', e => report('Promise：' + ((e.reason && e.reason.message) || e.reason)));
document.addEventListener('click', async e => { const b = e.target.closest('[data-unlock],[data-ulk]'); if (!b || !window.KeyUnlock) return; e.preventDefault(); const k = await KeyUnlock.ask('案件追蹤'); if (k) { LS.set('k', k); location.reload() } });
const C = {}, T = {}; let CASES = []; const GUEST = !LS.get('k', null);
const getCase = async n => C[n] || (C[n] = await load(n));
const applyNames = () => { const N = LS.get('names', {}); CASES.forEach(c => { if (N[c.id]) c.t = N[c.id] }) };
const getText = async n => T[n] || (T[n] = await load(n + '_text'));

/* ── 路由 ── */
let STACK = [['home']];
const V = {}, A = {};
function go(v, a) { STACK.push([v, a]); render() }
function back() { STACK.pop(); if (!STACK.length) STACK = [['home']]; render() }
const cur = () => STACK[STACK.length - 1];
function topbar(title, extra = '') { return `<div class="top"><div class="bar">${STACK.length > 1 ? `<button class="back" id="bk">${IC.back}返回</button>` : ''}<div class="ttl">${esc(title)}</div>${extra}</div></div>` }
async function render() {
  const [v, a] = cur(); closeSheet();
  try { $('#app').innerHTML = await V[v](a) }
  catch (e) { console.warn(e); report(e.message, v); $('#app').innerHTML = e.message === 'LOCK' ? `<div class="hero"><div><div class="eyebrow">Case Intelligence</div><h1>案件追蹤</h1></div></div><div class="empty" style="padding-top:50px">資料有加密。第一次使用請輸入解鎖碼。<br><button class="btn pri" data-unlock style="margin-top:16px">輸入解鎖碼</button></div>` : topbar('案件追蹤') + `<div class="empty">載入失敗：${esc(e.message)}</div>` }
  const b = $('#bk'); if (b) b.onclick = back; window.scrollTo(0, 0);
  if (A[v] && !$('#app [data-unlock]')) try { await A[v](a) } catch (e) { console.warn(e); report(e.message, v); toast(e.message) }
}
function sheet(h) { const s = $('#sheet'); s.innerHTML = `<div class="grab"></div><button class="x" id="shx" aria-label="關閉">×</button>` + h; s.scrollTop = 0; s.classList.add('on'); $('#scrim').classList.add('on'); $('#shx').onclick = closeSheet }
function closeSheet() { const s = $('#sheet'); if (s) s.classList.remove('on'); const m = $('#scrim'); if (m) m.classList.remove('on') }
document.addEventListener('click', e => { if (e.target.id === 'scrim') closeSheet() });

/* ── 共用：故事線（關係板、地圖、時間軸同一套顏色） ── */
const SL = {
  main: { t: '案情主線', v: '--s-main' }, money: { t: '金流', v: '--s-money' },
  ctrl: { t: '指揮控制', v: '--s-ctrl' }, proc: { t: '起訴／判決', v: '--s-proc' },
};
function storyOf(t) {
  t = t || '';
  if (/起訴|偵查|偵辦|搜索|扣押|羈押|判決|判處|通緝|逮捕|沒收|查扣|indict|charge|arrest|forfeit|seiz/i.test(t)) return 'proc';
  if (/萬|億|元|美元|\$|匯|款|捐|支付|資金|轉帳|洗錢|提領|支票|賄|比特幣|BTC|USDT|薪資|報酬|授權費|現金|金流|錢包/.test(t)) return 'money';
  if (/掌控|控制|持股|成立|擁有|執行長|所有人|任職|指示|交辦|指揮|指定|要求|命令|僱|董事|負責人|管理|央求/.test(t)) return 'ctrl';
  return 'main';
}
const slColor = k => cssv(SL[k] ? SL[k].v : '--s-other');
const isUS = d => d.type === 'us';
const CIRC = n => n >= 1 && n <= 20 ? String.fromCharCode(0x2460 + n - 1) : `(${n})`;
const short = (s, n = 9) => { s = s || ''; const i = s.indexOf('（'); if (i > 0) s = s.slice(0, i); return s.length > n ? s.slice(0, n - 1) + '…' : s };
const cleanName = s => (s || '').replace(/^被告\s*/, '');
const initial = s => { s = cleanName(s).replace(/[（(].*$/, '').trim(); const m = s.match(/[一-鿿]/); return m ? m[0] : (s[0] || '?').toUpperCase() };

/* 人物索引：圖上的框、關係人、被告表用同一份（照片、顏色、是否被告） */
function people(d) {
  if (d._pp) return d._pp;
  const S = d.story || {}, ch = S.chart || { boxes: [] }, ph = { ...(d.photos || {}), ...(S.photos || {}) }, nodes = (d.graph && d.graph.nodes) || [];
  const by = {};
  const add = (keys, info) => keys.filter(Boolean).forEach(k => { k = cleanName(k).replace(/[（(].*$/, '').trim(); if (k && !by[k]) by[k] = info });
  for (const b of ch.boxes) { const info = { box: b, node: b.node, def: !!b.def, photo: ph[b.node] || null, name: cleanName(b.lines[0]) }; add([b.node, b.lines[0]], info) }
  for (const n of nodes) { const k = cleanName(n.label || n.id).replace(/[（(].*$/, '').trim(); if (!by[k]) add([n.id, n.label], { node: n.id, def: n.group === '被告', photo: ph[n.id] || null, name: n.label }) }
  for (const k in d.photos || {}) if (!by[k]) add([k], { node: k, def: true, photo: d.photos[k], name: k });
  return (d._pp = { by, find(nm) { nm = cleanName(nm || '').replace(/[（(].*$/, '').trim(); return by[nm] || Object.values(by).find(x => x.name && (nm.startsWith(cleanName(x.name).replace(/[（(].*$/, '')) || cleanName(x.name).startsWith(nm))) || null } });
}
function avatar(d, name, size = 34) {
  const p = people(d).find(name), ph = p && p.photo;
  const bg = p && p.def ? 'var(--s-proc)' : '#3a4656';
  return ph ? `<span class="av" style="width:${size}px;height:${size}px;background-image:url('${esc(ph.src)}');box-shadow:0 0 0 2px ${p.def ? 'var(--s-proc)' : 'var(--line2)'}"></span>`
    : `<span class="av" style="width:${size}px;height:${size}px;background:${bg};font-size:${Math.round(size * .42)}px">${esc(initial(name))}</span>`;
}
const photoCredit = ph => ph ? `<div class="credit">照片：${esc(ph.credit)}${ph.url ? `・<a href="${esc(ph.url)}" target="_blank" rel="noopener">出處</a>` : ''}${ph.lic ? `<br>授權依據：${esc(ph.lic)}` : ''}</div>` : '';

/* ── 審級狀態 ── */
const isCrim = d => /^...M/.test(d.main || '');   // 字別代碼第 4 碼：M 刑事、V 民事、A 行政
function status(d) {
  const all = d.docs || [], own = isUS(d) ? all : all.filter(x => !/年度(聲|抗|台抗|台聲|偵|科控|侵抗|國審抗|金抗)/.test(x.no || '')), docs = own.length ? own : all, adm = !isUS(d) && /^(TPB|TCB|KSB|TPA)/.test(d.main || '') && !all.some(x => x.lv === 1), com = /^IPC.,[^,]*,商/.test(d.main || ''), lv = n => docs.filter(x => x.lv === (adm ? n + 1 : n)), J = n => lv(n).some(x => x.kind === '判決' || x.kind === '陪審團裁決');
  if (isUS(d)) {
    const ind = docs.some(x => /起訴書/.test(x.kind)), jd = docs.some(x => /^(判決|陪審團裁決)$/.test(x.kind));
    const sen = docs.some(x => x.kind === '量刑相關');
    const label = jd ? '已有判決／裁決' : sen ? '有被告進入量刑程序' : ind ? '已起訴・審理中' : '審理中';
    return { label, c: jd ? '--acc' : '--s-main', rail: [['調查', 'd'], ['起訴', ind || sen ? 'd' : 'c'], ['地區法院', jd ? 'd' : ind || sen ? 'c' : ''], ['上訴', '']] };
  }
  if (/,[^,]*全[^,]*,/.test(d.main || '')) { const z = all.filter(x => /全/.test(x.no || '')).sort((a, b) => a.d8 < b.d8 ? 1 : -1)[0] || all[all.length - 1] || {}; return { label: '已有裁定', c: '--acc', rail: [['聲請', 'd'], ['裁定', 'd'], ['抗告', all.some(x => /抗/.test(x.no || '')) ? 'd' : '']] } }   // 保全程序沒有一二三審
  let label, at;
  const last = n => lv(n).filter(x => x.kind === '判決').sort((a, b) => b.d8 > a.d8 ? 1 : -1)[0], s3 = last(3), re2 = s3 && /撤銷[^。]*發[回交]/.test(s3.main || '') ? last(2) : null;
  if (s3 && re2 !== null && re2 && re2.d8 > s3.d8) { label = '更審已判決'; at = 2 } else if (s3 && re2 !== null) { label = '三審發回更審'; at = 2 }
  else if (J(3)) { label = '三審已判決'; at = 3 } else if (lv(3).length) { label = '三審審理中'; at = 3 }
  else if (J(2)) { label = '二審已判決'; at = 2 } else if (lv(2).length) { label = '二審審理中'; at = 2 }
  else if (J(1)) { label = '一審已判決'; at = 1 } else { label = '一審審理中'; at = 1 }
  // 歷審清單已列上級審案號、但裁判尚未公開（例如剛上訴）：視為上級審審理中
  const hid = d.hidden || [];
  if (at === 1 && J(1) && hid.some(h => /高等(行政)?法院.*年度\s*[^\s抗聲]{0,4}上/.test(h))) { label = '二審審理中'; at = 2 }
  else if (at === 2 && J(2) && hid.some(h => /最高(行政)?法院.*年度\s*(台\s*)?上/.test(h))) { label = '三審審理中'; at = 3 }
  const st = n => n < at ? 'd' : n === at ? (J(n) ? 'd' : 'c') : '';
  if (adm && at === 2) label = label.replace('二審', '上訴審');
  const civ = !isCrim(d), off = civ ? 1 : 2;
  const rail = (civ ? [['起訴', 'd']] : [['偵查', 'd'], ['起訴', 'd']]).concat(adm ? [['一審', st(1)], ['上訴審', st(2)]] : com ? [['一審', st(1)], ['三審', st(3)]] : [['一審', st(1)], ['二審', st(2)], ['三審', st(3)]]);
  if (J(at) && at < 3 && rail[at + off]) rail[at + off] = [rail[at + off][0], ''];
  return { label, c: /已判決/.test(label) ? '--acc' : '--s-main', rail };
}
const railHTML = s => `<div class="rail" style="--st:var(${s.c})">${s.rail.map(([t, k], i) => `${i ? `<i class="${k ? 'd' : ''}"></i>` : ''}<span class="${k}"><b>${t}</b></span>`).join('')}</div>`;
const unseen = (d, id) => { const seen = LS.get('seen_' + id, null), sn = LS.get('seenN_' + id, null); if (!seen) return 0; return d.docs.filter(x => !seen.includes(x.jid)).length + (sn ? (d.news || []).filter(x => !sn.includes(x.url)).length : 0) };

/* ── 首頁 ── */
V.home = async () => {
  CASES = await load('index'); applyNames(); let h = '', i = 0, lastChk = '';
  await Promise.all(CASES.map(c => getCase(c.id).catch(() => null)));
  for (const g of LINES.groups()) {
    g.cases.forEach(c => { const k = C[c.id].checked || ''; if (k > lastChk) lastChk = k });
    if (g.cases.length > 1) { h += LINES.homeCard(g); continue }
    const c = g.cases[0], d = C[c.id], s = status(d), n = unseen(d, c.id), L = (d.auto && d.auto.latest) || d.docs[d.docs.length - 1];
    const no = (c.d || '').split('・')[0];
    h += `<button class="case" data-case="${esc(c.id)}" style="--st:var(${s.c})"><div class="r1"><span class="flag">${isUS(d) ? 'US' : 'TW'}</span><span class="stt">${esc(s.label)}</span>${n ? `<span class="nw">${n} 新</span>` : ''}</div>
      <div class="t">${esc(c.t)}</div><div class="no">${esc(no)}</div>${railHTML(s)}
      ${L ? `<div class="last"><b>${esc(L.date)}</b><span>${esc(L.court)} ${esc(L.kind)}${L.cause ? '・' + esc(short(L.cause, 16)) : ''}</span></div>` : ''}</button>`; i++;
  }
  const NW = [];   // 自上次打開以來的新裁判／新聞稿（每案依自己的「已看過」清單）
  for (const c of CASES) { const d = C[c.id]; if (!d) continue; const seen = LS.get('seen_' + c.id, null), sn = LS.get('seenN_' + c.id, null);
    if (seen) for (const x of d.docs) if (!seen.includes(x.jid)) NW.push({ id: c.id, t: c.t, d8: x.d8 || '', date: x.date, what: `${x.court} ${x.kind}`, sub: x.cause || '', jid: x.jid });
    if (sn) for (const x of d.news || []) if (!sn.includes(x.url)) NW.push({ id: c.id, t: c.t, d8: (x.date || '').replace(/\D/g, ''), date: x.date, what: x.src || '新聞稿', sub: x.title || '', news: 1 }) }
  NW.sort((a, b) => b.d8.localeCompare(a.d8));
  const nCase = new Set(NW.map(x => x.id)).size, nh = await LINES.nextHear();
  const brief = GUEST ? '追蹤台美重大刑事與營業秘密案件：自動抓取各審裁判、起訴書與官方新聞稿，整理成關係圖、金流、時序與爭點。' : (NW.length ? `自上次打開以來，${nCase} 件案件有 ${NW.length} 則新進展。` : '自上次打開以來沒有新裁判或新聞稿。') + (nh ? `下一場庭期${nh}。` : '');
  const newPanel = NW.length ? `<div class="sech"><h2>新進展</h2><small>${NW.length} 則</small></div><div class="panel nwp">${NW.slice(0, 5).map(x => `<button class="nwi" data-nw="${esc(x.id)}"><span class="mono">${esc(x.date || '')}</span><b>${esc(x.t)}</b><span>${esc(x.what)}${x.sub ? '・' + esc(short(x.sub, 24)) : ''}</span></button>`).join('')}${NW.length > 5 ? `<div class="small muted" style="margin-top:6px">另外 ${NW.length - 5} 則在各案件的「動態」裡，案件卡上有標示。</div>` : ''}</div>` : '';
  return `<div class="hero"><div><div class="eyebrow">Case Intelligence Board</div><h1>案件追蹤</h1><div class="sub">${esc(brief)}</div></div><button class="ico" id="thm" aria-label="切換主題">${IC.theme}</button></div>
    ${newPanel}${await LINES.homeHear()}
    <button class="fbar" id="fbar">${IC.search}<span>在我的案件裡搜尋：人名、法條、案號、字詞</span></button>
    <div class="sech"><h2>追蹤中的案件</h2><small>${CASES.length} 件</small></div><div class="cases">${h}</div>
    <div id="usr"></div>
    ${GUEST ? `<div class="foot" style="text-align:left">訪客版：顯示 4 件公開案件（資料皆來自公開裁判書、起訴書與官方新聞稿）。<button class="lnk" data-ulk>擁有者解鎖</button></div>` : `<button class="addc" id="addc"><span class="plus">＋</span><span><b>追蹤新案件</b><small>打人名、案名或新聞說法就找得到</small></span></button>`}
    <div class="foot">雲端最後檢查：<span class="mono">${esc(lastChk || '—')}</span>　<button class="lnk" id="refresh">立即更新</button><br>資料來源：司法院裁判書系統、法務部與各檢察署新聞稿、司法院新聞稿、美國司法部新聞稿、CourtListener（RECAP）。</div>`;
};
A.home = () => {
  $$('[data-case]').forEach(b => b.onclick = () => go('case', { id: b.dataset.case, tab: 'sum' }));
  $$('[data-nw]').forEach(b => b.onclick = () => go('case', { id: b.dataset.nw, tab: 'news' }));
  LINES.bindLines(''); if ($('#addc')) $('#addc').onclick = () => go('add', {}); $('#fbar').onclick = () => go('find', {}); if (window.CS || typeof CS !== 'undefined') setTimeout(() => CS.index(), 300);
  $('#thm').onclick = () => { const t = document.documentElement.dataset.theme === 'paper' ? 'dark' : 'paper'; LS.set('theme', t); if (t === 'paper') document.documentElement.dataset.theme = 'paper'; else delete document.documentElement.dataset.theme; toast(t === 'paper' ? '紙本白板' : '深色石板') };
  if (GUEST) { $('#refresh').style.display = 'none'; return }
  $('#refresh').onclick = async () => { try { const j = await gas('refresh'); toast(/204|recent/.test(j.kick || '') ? '已叫醒雲端，約 2–4 分鐘後重新整理' : '雲端回應：' + (j.kick || '')) } catch (e) { toast(e.message) } };
  gas('list').then(j => {
    const oldN = JSON.stringify(LS.get('names', {})); LS.set('names', j.names || {});
    if (JSON.stringify(j.names || {}) !== oldN) { applyNames(); CASES.forEach(c => { const el = document.querySelector(`[data-case="${c.id}"] .t`); if (el) el.textContent = c.t }) }
    const built = new Set(CASES.map(c => c.id)), pend = j.cases.filter(c => !built.has(c.id)), P = j.prog || {};
    CASES.forEach(c => { const pg = P[c.id] || {}, el = document.querySelector(`[data-case="${c.id}"] .r1`); if (el && /^(cur|cerr)$/.test(pg.st) && !el.querySelector('.cu')) el.insertAdjacentHTML('beforeend', `<span class="nw cu">${pg.st === 'cur' ? '深度整理中' : '深度整理重試中'}</span>`) });
    if (!pend.length) return;
    $('#usr').innerHTML = `<div class="sech"><h2>雲端整理中</h2><small>${pend.length} 件</small></div><div class="cases">${pend.map(c => { const pg = P[c.id] || {}; return `<button class="case" data-live="${esc(c.id)}" style="--st:var(--s-proc)"><div class="r1"><span class="flag">${c.type === 'tw' ? 'TW' : 'US'}</span><span class="stt">${pg.st === 'err' ? '整理失敗' : '整理中'}</span></div><div class="t">${esc((j.names || {})[c.id] || c.name)}</div><div class="no">${esc(c.type === 'tw' ? (c.court || '') + ' ' + (c.no || '') : c.dockets.length + ' 個案卷')}</div><div class="last"><span>${esc(pg.msg || '等待雲端開始')}</span></div></button>` }).join('')}</div>`;
    $$('[data-live]').forEach(b => b.onclick = async () => { const c = j.cases.find(x => x.id === b.dataset.live); if (STIX[(P[c.id] || {}).st] === 3) try { await getCase(c.id); CASES = CASES.filter(x => x.id !== c.id).concat(pendEntry(c)); return go('case', { id: c.id, tab: 'sum' }) } catch (e) { } go('prep', { c }) });
  }).catch(() => { });
};

/* ── 新增追蹤：見 search.js ── */
/* ── 新增後：即時整理進度 ── */
const STEPS = [['q', '加入追蹤'], ['run', '抓一審到三審的裁判'], ['got', '整理當事人、主文、時間軸'], ['ready', '可以看了']];
const STIX = { q: 0, run: 1, got: 2, build: 2, ready: 3, pub: 3, cur: 3, cdone: 3, cerr: 3, done: 3 };
V.prep = async ({ c }) => topbar(c.name) + `<div class="panel prep" style="margin-top:12px"><h2 class="pn">${esc(c.name)}</h2><div class="small muted" id="pe">準備中</div>
  <ol class="steps" id="ps">${STEPS.map(([k, t]) => `<li data-s="${k}"><i></i><span>${c.type === 'us' && k === 'run' ? '抓法院案卷與文件' : t}</span><small></small></li>`).join('')}</ol><div class="small muted mono" id="pt">0:00</div></div>
  <p class="pnote">先看自動整理版。人物、各審級爭點與關係板接著整理，完成後案件頁會通知你。</p>
  <div style="padding:10px 14px"><button class="btn" id="stop" style="width:100%;color:var(--red)">停止追蹤</button></div>`;
A.prep = async ({ c, t0, mac }) => {
  t0 = t0 || new Date(c.at).getTime(); const me = cur(); let st = 'q', kicked = !mac, last = '';
  $('#stop').onclick = async () => { if (!confirm('停止追蹤「' + c.name + '」？')) return; try { await gas('del', { id: c.id }); toast('已停止'); STACK = [['home']]; render() } catch (e) { toast(e.message) } };
  const paint = (k, msg) => { const i = STIX[k] ?? 0; $$('#ps li').forEach((li, j) => { li.className = j < i || i === 3 ? 'ok' : j === i ? 'on' : '' }); if (msg && cur() === me) $('#pe').textContent = msg };
  const tick = setInterval(() => { if (cur() !== me) return clearInterval(tick); const s = Math.round((Date.now() - t0) / 1000), el = $('#pt'); if (el) el.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') }, 1000);
  paint('q', mac ? '馬上開始' : '排入雲端，約 2 分鐘');
  while (cur() === me) {
    try {
      const j = await gas('list'), pg = (j.prog || {})[c.id] || {}; if (cur() !== me) return; if (pg.st) { st = pg.st; paint(st === 'err' ? 'run' : st, pg.msg) }
      if (st === 'err' && last !== 'err') { $('#pe').innerHTML = `<b style="color:var(--red)">${esc(pg.msg)}</b> <button class="lnk" id="rt">再試一次</button>`; $('#rt').onclick = async () => { await gas('kickfirst'); t0 = Date.now(); st = 'q'; paint('q', '已重新叫醒雲端') } } last = st;
      if (!kicked && st === 'q' && Date.now() - t0 > 15e3) { kicked = true; gas('kickfirst').catch(() => { }); paint('q', '整理中，約 2 分鐘') }
      if (STIX[st] === 3 || Date.now() - t0 > 100e3) {
        delete C[c.id]; let ok = null; try { ok = await getCase(c.id) } catch (e) { }
        if (ok) { paint('ready', '完成'); clearInterval(tick); await new Promise(r => setTimeout(r, 350)); if (cur() !== me) return; CASES = CASES.filter(x => x.id !== c.id).concat(pendEntry(c)); STACK = [['home'], ['case', { id: c.id, tab: 'sum' }]]; render(); return }
      }
    } catch (e) { }
    await new Promise(ok => setTimeout(ok, 1500));
  }
};
const pendEntry = c => ({ id: c.id, t: c.name, d: c.type === 'tw' ? (c.court || '') + ' ' + (c.no || '') + '・你新增的追蹤' : '美國聯邦法院・你新增的追蹤', type: c.type, user: 1 });
V.live = async ({ c }) => topbar(c.name) + `<div class="panel" style="margin-top:12px"><div class="small muted">${c.dockets.length} 個案卷・${esc(new Date(c.at).toLocaleDateString('sv'))} 起追蹤。下面是法院即時公開的文件清單；雲端每天會抓全文，整理成完整案卷。</div></div><div id="lv"><div class="empty">讀取案卷中…</div></div><div style="padding:0 14px"><button class="btn" id="stop" style="width:100%;color:var(--red)">停止追蹤</button></div>`;
A.live = async ({ c }) => {
  $('#stop').onclick = async () => { if (!confirm('停止追蹤「' + c.name + '」？')) return; try { await gas('del', { id: c.id }); toast('已停止'); STACK = [['home']]; render() } catch (e) { toast(e.message) } };
  const parts = await Promise.all(c.dockets.map(async d => { try { const j = await gas('docket', { id: d }); const es = j.entries || [];
    return `<div class="panel"><div class="ph">${esc((es[0] || {}).court || '案卷 ' + d)}</div><div style="font-weight:800;margin-bottom:4px">${esc((es[0] || {}).title || '')}</div><div class="feed">${es.map(e => `<a class="it" href="${esc(e.url)}" target="_blank" rel="noopener"><span class="d">${esc(e.date)}</span><span class="t">${e.doc ? '文件 ' + esc(e.doc) : '案卷紀錄'}</span><span class="ex2">${esc((e.snip || '全文尚未公開（法院只列了目錄）').slice(0, 200))}</span></a>`).join('') || '<div class="empty">近期沒有新文件</div>'}</div></div>` }
    catch (e) { return `<div class="empty">案卷 ${esc(d)}：${esc(e.message)}</div>` } }));
  const el = $('#lv'); if (el) el.innerHTML = parts.join('') + '<div class="src">來源：CourtListener（Free Law Project）公開 RSS。</div>';
};

/* ── 案件頁 ── */
const TAB = {}, TABA = {};
const TABS = [['sum', '總覽'], ['ins', '各審級'], ['board', '關係板'], ['map', '地圖'], ['time', '時間軸'], ['news', '動態'], ['docs', '卷宗']];
V.case = async ({ id, tab }) => {
  if (!CASES.length) { CASES = await load('index'); applyNames() }
  if (typeof CS !== 'undefined') CS.sleepEnd(); const d = await getCase(id), c = CASES.find(x => x.id === id) || { t: id };
  const tabs = TABS.filter(([k]) => k !== 'map' || (window.MAPOK && MAPOK(d)));
  if (!tabs.some(x => x[0] === tab)) tab = 'sum';
  const sn = LS.get('seenN_' + id, null), seen = LS.get('seen_' + id, null);
  const nNew = (seen ? d.docs.filter(x => !seen.includes(x.jid)).length : 0) + (sn ? (d.news || []).filter(x => !sn.includes(x.url)).length : 0);
  return `<div class="top"><div class="bar"><button class="back" id="bk">${IC.back}案件</button><button class="ttl ren" id="ren" aria-label="改名">${esc(c.t)}<span class="pen">✎</span></button></div>
    <div class="tabs" id="tabs">${tabs.map(([k, t]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${t}${k === 'news' && nNew ? `<span class="n">${nNew}</span>` : ''}</button>`).join('')}</div></div>
    <div id="tc">${await TAB[tab](d, id, c)}</div>`;
};
A.case = async ({ id, tab }) => {
  const rn = $('#ren'); if (rn) rn.onclick = () => { const c = CASES.find(x => x.id === id) || { t: id };
    sheet(`<h3>案件名稱</h3><input class="inp" id="rnv" value="${esc(c.t)}" maxlength="60"><div class="small muted" style="margin-top:8px">改名會同步到雲端，所有裝置都會看到新名稱。</div><div style="display:flex;gap:10px;margin-top:14px"><button class="btn pri" id="rns" style="flex:1">儲存</button></div>`);
    $('#rns').onclick = async () => { const v = $('#rnv').value.trim(); if (!v) return; const b = $('#rns'); b.disabled = true; b.textContent = '儲存中…';
      try { const j = await gas('ren', { id, name: v }); LS.set('names', j.names || {}); c.t = v; closeSheet(); render(); toast('已改名') } catch (e) { toast(e.message); b.disabled = false; b.textContent = '儲存' } } };
  $$('#tabs button').forEach(b => b.onclick = () => { const st = cur()[1]; cur()[1] = { id, tab: b.dataset.tab }; render() });
  const on = $('#tabs button.on'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' });
  const tb = $('#tabs'); if (tb) { const f = () => tb.classList.toggle('end', tb.scrollLeft + tb.clientWidth >= tb.scrollWidth - 4); f(); tb.onscroll = f }
  const t = $('#tabs button.on') ? $('#tabs button.on').dataset.tab : tab;
  if (TABA[t]) await TABA[t](id);
  const d = C[id]; if (t === 'news' || t === 'docs') { LS.set('seen_' + id, d.docs.map(x => x.jid)); LS.set('seenN_' + id, (d.news || []).map(x => x.url)) }
  else { if (!LS.get('seen_' + id, null)) LS.set('seen_' + id, d.docs.map(x => x.jid)); if (!LS.get('seenN_' + id, null)) LS.set('seenN_' + id, (d.news || []).map(x => x.url)) }
};
const switchTab = (id, tab, extra = {}) => { cur()[1] = Object.assign({ id, tab }, extra); render() };

/* 原文連結 */
const REG = [];
const ref = it => { REG.push(it); return `<button class="ref" data-rf="${REG.length - 1}">原文</button>` };
const refQ = (o, k) => o[k] && o[k + 'jid'] ? ref({ q: o[k], jid: o[k + 'jid'], pos: o[k + 'pos'] }) : '';
function openQ(id, it) { closeSheet(); go('read', { id, jid: it.jid || C[id].main, pos: it.pos >= 0 ? it.pos : null, ql: (it.q || '').length, q: it.pos >= 0 ? '' : (it.q || '') }) }
document.addEventListener('click', e => { const b = e.target.closest('[data-rf]'); if (!b) return; e.stopPropagation(); const id = (cur()[1] || {}).id; if (id) openQ(id, REG[+b.dataset.rf]) }, true);
const LVC = lv => /一審|第一審/.test(lv) ? 'l1' : /二審|第二審|上訴/.test(lv) ? 'l2' : /三審|第三審|最高/.test(lv) ? 'l3' : /起訴|追加|替代/.test(lv) ? 'lc' : 'lp';
const strip = (t, w) => esc((t || '').replace(new RegExp('^' + w + '[:：]\\s*'), ''));
const srcTag = s => `<b class="${/法院|司法院/.test(s) && !/檢察/.test(s) ? 'court' : 'gov'}">${esc(s)}</b>`;

/* ── 總覽 ── */
TAB.sum = async (d, id, c) => {
  REG.length = 0; const SG = LINES.stages(d)[cur()[1].sg] ? cur()[1].sg : -1;
  const S = d.story || {}, Q = S.quick, I = S.instances || [], F = S.facts || [], au = d.auto || {}, s = status(d), us = isUS(d);
  const L = au.latest, J = au.judg, main = d.docs.find(x => x.jid === d.main) || d.docs[0] || {};
  let h = `<div class="panel" style="margin-top:14px;--st:var(${s.c})"><div class="ph">現況<span class="r mono" style="color:var(--ink3);font-weight:500">${esc((d.checked || '').slice(0, 16))} 檢查</span></div>
    <div class="now"><span class="dot"></span><div style="flex:1;min-width:0"><div class="st">${esc(s.label)}</div>
    ${L ? `<div class="d">最新文件：<span class="mono">${esc(L.date)}</span>　${esc(L.court)} ${esc(L.no)} ${esc(L.kind)}${L.cause ? '（' + esc(us && L.cause.length > 70 ? L.cause.split(/\. |\(/)[0].slice(0, 90) : L.cause) + '）' : ''}</div>` : ''}</div></div>
    ${LINES.stages(d).length ? `<div class="small muted" style="margin:14px 0 0">點線上的每一關，看那一關的內容</div>${LINES.line(d, s.c, SG)}` : railHTML(s) + '<div style="height:14px"></div>'}
    ${SG >= 0 ? `<button class="lnk" data-sg="-1" style="margin:2px 0 4px">回到全案現況</button>${LINES.stage(d, SG)}` : ''}<div${SG >= 0 ? ' hidden' : ''}>
    ${J && J.ex && !(Q && Q.st) ? `<div class="small muted" style="margin-top:4px">${us ? '' : '最近一份判決主文摘錄'}（${esc(J.court)} ${esc(J.date)}）</div><div class="ex">${esc(clean(J.ex))}${J.ex.length >= 220 ? '…' : ''} <button class="ref" data-doc="${esc(J.jid)}">全文</button></div>` : ''}
    ${Q && (Q.st || []).length ? `<dl class="st4">${Q.st.map(x => `<dt>${esc(x.k)}</dt><dd>${esc(x.v)}</dd>`).join('')}</dl><div class="credit">${au.asof ? `依 ${esc(us ? au.asof.slice(0, 4) : String(+au.asof.slice(0, 4) - 1911))}.${esc(au.asof.slice(4, 6))}.${esc(au.asof.slice(6))} 以前的${us ? '文件' : '裁判'}整理` : ''}${refQ(Q, 'q')}</div>` : Q && Q.now ? `<div class="small muted" style="margin-top:12px">整理摘要時的現況${au.asof ? `（依 ${esc(us ? au.asof.slice(0, 4) : String(+au.asof.slice(0, 4) - 1911))}.${esc(au.asof.slice(4, 6))}.${esc(au.asof.slice(6))} 以前的${us ? '文件' : '裁判'}）` : ''}</div><div style="font-size:14.5px;line-height:1.7;margin-top:4px">${esc(Q.now)}${refQ(Q, 'q')}</div>` : ''}
    ${J && J.ex && Q && Q.st ? `<details class="jex"><summary>看最近一份${us ? '文件' : '判決的主文'}（${esc(J.court)} ${esc(J.date)}）</summary><div class="ex">${esc(clean(J.ex))}${J.ex.length >= 220 ? '…' : ''} <button class="ref" data-doc="${esc(J.jid)}">全文</button></div></details>` : ''}
    ${(au.newer || []).length ? `<button class="lnk" data-tabgo="news" style="margin-top:10px">之後又有 ${au.newer.length} 份新裁判或文件，點這裡看</button>` : ''}</div></div>`;
  h += await LINES.caseHear(id, (c || {}).t || '');
  if (Q) {
    h += `<div class="panel"><div class="ph">案情速覽</div><div class="lead">${esc(Q.one || '')}</div>
      ${(Q.keys || []).length ? `<div class="keys">${Q.keys.map(k => { REG.push(k); return `<button data-rf="${REG.length - 1}"><span class="k">${esc(k.k)}</span><span class="v">${esc(k.v)}</span>${k.d ? `<span class="k">${esc(k.d)}</span>` : ''}</button>` }).join('')}</div>` : ''}</div>`;
    if ((Q.people || []).length) {
      const G = []; Q.people.forEach(p => { const k = p.role + '|' + p.result, g = G.find(x => x.k === k); g ? g.l.push(p) : G.push({ k, l: [p] }) });   // 處境完全相同的人合併成一列
      const R = G.flatMap(g => g.l.length >= 3 ? [g.l] : g.l.map(p => [p])), lines = t => esc(t || '').replace(/；/g, '<br>').replace(/。(?=(二審|三審|上訴審|再審|更[一二三]審|刑事)：)/g, '。<br>');
      h += `<div class="panel" id="ppl"><div class="ph">${us ? '被告與關係人' : '當事人與各審結果'}<span class="r">點名字看原文</span></div><div class="pl">${R.map((l, i) => {
        const more = i >= 6 ? ' more' : '', p = l[0], ix = l.map(x => REG.push(x) - 1);
        return l.length > 1 ? `<div class="pr grp${more}"><span class="av" style="width:40px;height:40px;background:#3a4656;font-size:15px">${l.length}人</span><span class="pt"><span class="nms">${l.map((x, j) => `<button data-rf="${ix[j]}">${esc(short(x.name, 14))}</button>`).join('')}</span><small>${esc(p.role || '')}</small><span class="rs">${lines(p.result)}</span></span></div>`
          : `<button class="pr${more}" data-rf="${ix[0]}">${avatar(d, p.name, 40)}<span class="pt"><b>${esc(short(p.name, 14))}</b><small>${esc(p.role || '')}</small>${p.counsel ? `<small>${esc(p.counsel)}</small>` : ''}${p.result ? `<span class="rs">${lines(p.result)}</span>` : ''}</span></button>` }).join('')}</div>${S.aka_src ? `<div class="credit">${esc(S.aka_src)}</div>` : ''}${R.length > 6 ? `<button class="lnk" id="pplm" style="margin-top:8px">顯示全部 ${Q.people.length} 位</button>` : ''}</div>`;
    }
  } else {
    // 尚無人工摘要（App 內新增的案件）：自動摘錄＝欄位組成的一句話＋逐字原文節錄（每段都能按「原文」對照）
    const A = d.autosum, ps = main.parties || [];
    const pq = s => esc(String(s || '').replace(/[\s　\xa0]+/g, ' '));
    const qi = it => { REG.push(it); return `<span class="aq">${it.pre ? '…' : ''}${pq(it.q)}${it.cut ? '…' : ''}<button class="ref" data-rf="${REG.length - 1}">原文</button></span>` };
    if (c && c.user) h += `<div class="panel" id="curst"><div class="ph">深度整理</div><div class="small muted">讀取進度中…</div></div>`;
    if (A) h += `<div class="panel"><div class="ph">案情速覽<span class="r" style="color:var(--ink3);font-weight:600">自動</span></div><div class="autotag">${esc(A.label)}</div><div class="lead">${esc(A.one)}</div><div class="credit" style="margin-top:4px">這句由裁判的當事人、案由、法院、日期與主文首句欄位組成。</div>
      ${(A.keys || []).length ? `<div class="keys">${A.keys.map(k => { REG.push(k); return `<button data-rf="${REG.length - 1}"><span class="v">${esc(k.v)}</span><span class="k">${esc(k.k)}</span></button>` }).join('')}</div>` : ''}</div>`;
    if (ps.length) h += `<div class="panel" id="ppl"><div class="ph">當事人<span class="r" style="color:var(--ink3);font-weight:600">${esc(main.court || '')} ${esc(main.kind || '')}抬頭</span></div><table class="ppl">${ps.slice(0, 30).map((p, i) => `<tr${i >= 8 ? ' class="more"' : ''}><td class="n">${esc(p.name)}<small>${esc(p.role)}</small></td><td class="muted">${p.rep ? '代表人／法定代理人：' + esc(p.rep) + (p.lawyers ? '<br>' : '') : ''}${p.lawyers ? esc(p.lr || (/被告/.test(p.role) && A && A.crim ? '辯護人' : '代理人')) + '：' + esc(p.lawyers.join('、')) : ''}</td></tr>`).join('')}</table>${ps.length > 8 ? `<button class="lnk" id="pplm" style="margin-top:8px">顯示全部 ${ps.length} 位</button>` : ''}</div>`;
    if (A && (A.instances || []).length) {
      const I2 = A.instances.slice().reverse();
      h += `<div class="panel"><div class="ph">各審重點<span class="r" style="color:var(--ink3);font-weight:600">原文節錄</span></div>${I2.map((x, i) => `<details class="ains ${LVC(x.lv)}"${i ? '' : ' open'}><summary><span class="lv ${LVC(x.lv)}">${esc(x.lv)}</span><span class="t">${esc(x.court)} ${esc(x.kind)}</span><span class="d mono">${esc(x.date)}</span></summary>
        <div class="no">${esc(x.no)} <button class="ref" data-doc="${esc(x.jid)}">全文</button></div>
        ${(x.parts || []).map(pt => `<div class="ap${pt.k === '主文' ? ' m' : ''}"><b>${esc(pt.k)}</b>${pt.items.map(qi).join('')}</div>`).join('')}</details>`).join('')}
        <div class="credit">${esc(A.label)}：程式依段落標題（如「原告主張」「被告則以」「本院之判斷」）與結論用語挑出句子，逐字照搬，長句只留頭尾；可能漏掉重點，請以全文為準。</div></div>`;
    } else if (main.main) h += `<div class="panel"><div class="ph">${esc(main.kind || '裁判')}主文<span class="r mono" style="color:var(--ink3)">${esc(main.date)}</span></div><div class="ex" style="margin-top:0;white-space:pre-wrap">${esc(clean(main.main.slice(0, 900)))}${main.main.length > 900 ? '…' : ''}</div><button class="lnk" data-doc="${esc(main.jid)}" style="margin-top:8px">讀全文</button></div>`;
  }
  const nw = (au.newer || []).slice(0, 4);
  if (nw.length) h += `<div class="panel"><div class="ph">摘要之後的新進展<span class="r" data-tabgo="news">看全部</span></div><div class="feed">${nw.map(z => `<button class="it" data-doc="${esc(z.jid)}"><span class="d">${esc(z.date)}</span><span class="t">${esc(z.court)} ${esc(z.kind)}</span><span class="s">${esc(z.no)}${z.cause ? '・' + esc(z.cause) : ''}</span>${z.ex ? `<span class="ex2">${esc(clean(z.ex))}</span>` : ''}</button>`).join('')}</div><div class="credit">自動摘錄裁判主文原文；尚未納入人工整理的案情摘要。</div></div>`;
  const nz = (d.news || []).slice(0, 3);
  if (nz.length) h += `<div class="panel"><div class="ph">官方動態<span class="r" data-tabgo="news">全部 ${d.news.length} 則</span></div><div class="feed">${nz.map(x => `<a class="it" href="${esc(x.url)}" target="_blank" rel="noopener"><span class="d">${esc(x.date)}</span><span class="t">${esc(x.title)}</span><span class="s">${srcTag(x.src)}</span></a>`).join('')}</div></div>`;
  if (I.length) h += `<div class="panel"><div class="ph">${us ? '程序索引' : '歷審索引'}<span class="r">點一列看那一審</span></div><div class="idx">${I.map((x, i) => `<button data-ins="${i}"><span class="dt">${esc(x.date || '')}</span><span class="hd"><span class="lv ${LVC(x.lv)}">${esc(x.lv)}</span>${esc((x.head || x.title).replace(/^[^：]{1,12}：/, m => /[審裁程起沒制]/.test(m) ? '' : m))}</span></button>`).join('')}</div></div>`;
  if (F.length) h += `<details class="more" open><summary>一、基本事實</summary><div class="body doc">${F.map(f => `<h4>${esc(f.h)}</h4><p>${esc(f.p)}${ref(f)}</p>`).join('')}</div></details>`;
  if ((S.figs || []).length) h += `<details class="more"><summary>證據圖表（${S.figs.length} 張，取自${esc(S.figs[0].doc || '')}）</summary><div class="body">${figStrip(d)}<div class="credit">美國聯邦政府文件，依 17 U.S.C. §105 屬公共領域。</div></div></details>`;
  if ((S.sections || []).length) h += `<details class="more"><summary>完整案情敘述</summary><div class="body doc"><div style="font-weight:800;font-size:16px;margin:10px 0 2px">${esc(S.title || '')}</div>${S.sections.map(sx => `<div class="h2">${esc(sx.h)}</div>${sx.intro ? `<p>${esc(sx.intro)}</p>` : ''}${(sx.items || []).map(it => `${it.h ? `<h4>${esc(it.h)}</h4>` : ''}<p>${esc(it.p)}${ref(it)}</p>`).join('')}`).join('')}</div></details>`;
  if (c && c.user) h += `<div style="padding:4px 14px 0"><button class="btn" id="untrack" style="width:100%;color:var(--red)">停止追蹤這個案件</button></div>`;
  return h + `<div class="src">${us ? '起訴內容為檢方指控，判決確定前推定無罪。' : ''}每段都附「原文」按鈕，引句經程式逐字比對${us ? '起訴書與法院文件' : '裁判'}才收錄；「最新文件」「新進展」為每日自動摘錄原文，不含推論。</div>`;
};
TABA.sum = id => {
  const sl = $('.stl-in'), so = sl && (sl.querySelector('.on') || sl.querySelector('.c')); if (so) sl.scrollLeft = so.offsetLeft - sl.clientWidth / 2 + so.offsetWidth / 2;
  $$('#tc [data-sg]').forEach(b => b.onclick = () => { const y = scrollY, far = b.closest('.sgf'); cur()[1].sg = +b.dataset.sg; render().then(() => { const el = $('.stl'); window.scrollTo(0, far && el ? Math.max(0, el.getBoundingClientRect().top + scrollY - 120) : y) }) });
  const cs = $('#curst');
  if (cs) {
    const me = cur(), t = setInterval(() => { if (cur() !== me || !document.body.contains(cs)) return clearInterval(t); poll() }, 20000);
    const poll = () => gas('list').then(j => {
      const pg = (j.prog || {})[id] || {}, ago = pg.at ? Math.max(0, Math.round((Date.now() - pg.at) / 60000)) : 0;
      let b;
      if (pg.st === 'cur') b = `<div style="font-weight:700">${esc(pg.msg)}</div><div class="prog"><i></i></div><div class="small muted" style="margin-top:6px">已進行 ${ago} 分鐘。正在逐字閱讀全部裁判，整理成案情速覽、人物、各審級爭點、關係板與時間軸。完成後這裡會出現「載入完整版」。</div>`;
      else if (pg.st === 'cdone') { clearInterval(t); b = `<div style="font-weight:700">深度整理完成</div><button class="btn pri" id="curre" style="margin-top:8px;width:100%">載入完整版</button>`; }
      else if (pg.st === 'cerr') b = `<div style="font-weight:700;color:var(--red)">${esc(pg.msg)}</div>`;
      else b = `<div style="font-weight:700">排隊等待深度整理</div><div class="small muted" style="margin-top:4px">輪到時會自動開始。下面先顯示自動摘錄。</div>`;
      cs.innerHTML = `<div class="ph">深度整理</div>${b}`;
      const r = $('#curre'); if (r) r.onclick = () => location.reload();
    }).catch(() => { });
    poll();
  }
  $$('#tc [data-doc]').forEach(b => b.onclick = () => go('read', { id, jid: b.dataset.doc }));
  $$('#tc [data-tabgo]').forEach(b => b.onclick = () => switchTab(id, b.dataset.tabgo));
  const m = $('#pplm'); if (m) m.onclick = () => { const p = $('#ppl'); p.classList.toggle('open'); m.textContent = p.classList.contains('open') ? '收合' : `顯示全部` };
  $$('[data-ins]').forEach(b => b.onclick = () => switchTab(id, 'ins', { ins: +b.dataset.ins }));
  const u = $('#untrack'); if (u) u.onclick = async () => { if (!confirm('停止追蹤？明天起雲端不再更新，案件會從清單移除。')) return; try { await gas('del', { id }); toast('已停止追蹤') } catch (e) { toast(e.message) } };
};

/* 證據圖（美國起訴書附圖） */
function figStrip(d, n) { const F = ((d.story || {}).figs || []).filter(f => n == null || f.n === n); return F.length ? `<div class="fstrip">${F.map(f => `<button data-fig="${esc(f.id)}"><img src="${f.thumb}" alt="" loading="lazy"><span>第${f.page}頁</span></button>`).join('')}</div>` : '' }
function figView(id, f) {
  const o = document.createElement('div'); o.className = 'figv';
  o.innerHTML = `<div class="fvtop"><b>${esc(f.doc || '證據圖')}・第${f.page}頁</b><button data-fx>完成</button></div><div class="fvimg"><img src="${f.src}" alt=""></div><div class="fvcap">${esc(f.zh)}<div class="quote" style="color:#cbd5e1">${esc(f.q)}</div><button class="lnk" data-fq>在原文中打開</button></div>`;
  document.body.appendChild(o); const im = o.querySelector('img'), box = o.querySelector('.fvimg');
  d3.select(box).call(d3.zoom().scaleExtent([1, 6]).on('zoom', e => im.style.transform = `translate(${e.transform.x}px,${e.transform.y}px) scale(${e.transform.k})`));
  o.querySelector('[data-fx]').onclick = () => o.remove(); o.querySelector('[data-fq]').onclick = () => { o.remove(); openQ(id, f) };
}
document.addEventListener('click', ev => { const b = ev.target.closest('[data-fig]'); if (!b) return; const id = (cur()[1] || {}).id, d = C[id]; if (!d) return; const f = ((d.story || {}).figs || []).find(x => x.id === b.dataset.fig); if (f) figView(id, f) });

/* ── 時間軸 ── */
TAB.time = async (d, id) => {
  const S = d.story || {}, tl = S.timeline || [], au = d.auto || {};
  window.__tl = []; let k = 0;
  const item = (it, cls = '', col = '') => { window.__tl.push(it); return `<button class="it ${cls}" data-ti="${k++}" ${col ? `style="--c:${col}"` : ''}><span class="d">${esc(it.d)}</span><span class="ln"></span><span class="tx">${esc(it.text)}</span></button>` };
  let h = `<div class="tl">`;
  if (tl.length) h += tl.map(p => `<div class="ph2">${esc(p.t)}</div>${p.items.map(it => item(it, '', slColor(storyOf(it.text)))).join('')}`).join('');
  const nw = (au.newer || []).slice().reverse();
  const docsAsTl = (list, title, note) => list.length ? `<div class="ph2">${title}${note ? ` <small>${note}</small>` : ''}</div>` + list.map(z => item({ d: z.date, text: `${z.court} ${z.no} ${z.kind}${z.cause ? '（' + z.cause + '）' : ''}`, jid: z.jid, doc: 1 }, 'auto')).join('') : '';
  if (tl.length) h += docsAsTl(nw, '摘要之後的新進展', '每日自動加入');
  else { const ds = d.docs.slice().sort((a, b) => a.d8.localeCompare(b.d8)); for (const lv of [1, 2, 3]) h += docsAsTl(ds.filter(z => z.lv === lv), isUS(d) ? ['', '地區法院／司法部', '上訴法院', '最高法院'][lv] : ['', '一審', '二審', '三審'][lv]) }
  h += '</div>';
  if (!k) return '<div class="empty">還沒有可排列的時間點</div>';
  return `<div class="flt" style="padding-bottom:0"><span class="small muted">點時間點看原文引句。圓點顏色＝故事線：</span></div><div class="flt wrap" style="padding-top:6px">${Object.entries(SL).map(([k2, v]) => `<span class="chip"><i style="width:8px;height:8px;border-radius:50%;background:var(${v.v})"></i>${v.t}</span>`).join('')}<span class="chip"><i style="width:8px;height:8px;border-radius:50%;background:var(--acc)"></i>自動新增</span></div>` + h + `<div class="src">日期依${isUS(d) ? '起訴書、法院文件與司法部新聞稿' : '判決'}原文；人工整理的每項都已逐字比對原文。</div>`;
};
TABA.time = id => $$('[data-ti]').forEach(b => b.onclick = () => { const it = window.__tl[+b.dataset.ti]; if (it.doc) return go('read', { id, jid: it.jid });
  REG.push(it); sheet(`<div class="eyebrow">${esc(it.d)}</div><h3 style="margin-top:6px">${esc(it.text)}</h3><div class="quote">${esc(it.q)}</div><button class="lnk" data-rf="${REG.length - 1}">在原文中打開</button>`) });

/* ── 動態：官方新聞稿＋法院新文件，新到舊 ── */
TAB.news = async (d, id) => {
  const f = LS.get('nf', 'all'), sn = LS.get('seenN_' + id, null), seen = LS.get('seen_' + id, null);
  const N = (d.news || []).map(x => ({ t: 'pr', d8: x.date.replace(/\./g, ''), date: x.date, title: x.title, src: x.src, url: x.url, nw: sn && !sn.includes(x.url) }));
  const D = d.docs.filter(z => z.kind !== '新聞稿').map(z => ({ t: 'doc', d8: z.d8, date: z.date, title: `${z.court} ${z.kind}`, src: z.court, no: z.no, cause: z.cause, ex: (z.main || '').replace(/\s+/g, ' ').slice(0, 160), jid: z.jid, nw: seen && !seen.includes(z.jid) }));
  const all = [...N, ...D].filter(x => f === 'all' || x.t === f).sort((a, b) => b.d8.localeCompare(a.d8));
  return `<div class="flt">${[['all', '全部'], ['pr', `官方新聞稿 ${N.length}`], ['doc', `法院文件 ${D.length}`]].map(([k, t]) => `<button data-f="${k}" class="${f === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    <div class="panel"><div class="feed">${all.slice(0, 120).map(x => x.t === 'pr' ? `<a class="it" href="${esc(x.url)}" target="_blank" rel="noopener"><span class="d">${esc(x.date)}</span><span class="t">${x.nw ? '<span class="nwb">NEW</span> ' : ''}${esc(x.title)}</span><span class="s">${srcTag(x.src)}<span>新聞稿・開啟官方原頁</span></span></a>`
      : `<button class="it" data-doc="${esc(x.jid)}"><span class="d">${esc(x.date)}</span><span class="t">${x.nw ? '<span class="nwb">NEW</span> ' : ''}${esc(x.title)}</span><span class="s"><b class="court">${isUS(d) ? '法院' : '裁判'}</b><span class="mono">${esc(x.no)}</span>${x.cause ? `<span>${esc(short(x.cause, 18))}</span>` : ''}</span>${x.ex ? `<span class="ex2">${esc(clean(x.ex))}</span>` : ''}</button>`).join('') || '<div class="empty">目前沒有</div>'}</div></div>
    <div class="src">官方新聞稿只收${isUS(d) ? '美國司法部（含各聯邦檢察署）' : '司法院、法務部、臺灣高等檢察署與各地方檢察署'}，依案件關鍵字比對標題、以網址去重；不收媒體報導。${isUS(d) ? '' : '各法院網站有防爬機制，法院新聞稿暫未收錄。'}</div>`;
};
TABA.news = id => { $$('.flt button').forEach(b => b.onclick = () => { LS.set('nf', b.dataset.f); render() }); $$('#tc [data-doc]').forEach(b => b.onclick = () => go('read', { id, jid: b.dataset.doc })) };

/* ── 卷宗 ── */
TAB.docs = async (d) => {
  const seen = LS.get('seen_' + d.case, []);
  const name = isUS(d) ? ['', '地區法院・起訴書、法院文件與司法部新聞稿', '上訴法院', '最高法院'] : ['', '一審', '二審', '三審'];
  const by = [1, 2, 3].map(lv => [lv, d.docs.filter(x => x.lv === lv).slice().sort((a, b) => b.d8.localeCompare(a.d8))]).filter(x => x[1].length);
  return by.map(([lv, ds]) => `<div class="sech"><h2>${name[lv]}</h2><small>${ds.length} 份</small></div><div class="panel" style="padding-top:2px;padding-bottom:2px"><div class="feed">${ds.map(z => `<button class="it" data-doc="${esc(z.jid)}"><span class="d">${esc(z.date)}</span><span class="t">${esc(z.kind)}　<span class="mono" style="font-weight:500;font-size:12.5px;color:var(--ink2)">${esc(z.no)}</span></span><span class="s"><span>${esc(z.court)}${z.cause ? '・' + esc(short(z.cause, 16)) : ''}</span></span></button>`).join('')}</div></div>`).join('')
    + (d.hidden && d.hidden.length ? `<div class="sech"><h2>未公開全文</h2><small>${d.hidden.length} 份</small></div><div class="panel small muted" style="line-height:1.8">${d.hidden.map(esc).join('<br>')}</div>` : '')
    + `<div class="src">來源：${isUS(d) ? '起訴書、美國司法部新聞稿、CourtListener（RECAP）' : '司法院裁判書系統（歷審清單）'}。最後檢查：${esc(d.checked || '')}</div>`;
};
TABA.docs = id => $$('#tc [data-doc]').forEach(b => b.onclick = () => go('read', { id, jid: b.dataset.doc }));

/* ── 閱讀器 ── */
V.read = async ({ id, jid }) => {
  const d = await getCase(id), z = d.docs.find(x => x.jid === jid) || {}, tx = (await getText(id))[jid] || '';
  const marks = [['主　文', '主文'], ['事　實', '事實'], ['犯罪事實', '犯罪事實'], ['理　由', '理由'], ['據上論斷', '據上論斷'], ['附表', '附表']].map(([k, t]) => [t, tx.indexOf(k)]).filter(x => x[1] >= 0);
  return topbar(z.no || '原文') + `<div style="padding:12px 16px 0"><div class="eyebrow">${esc(z.court || '')}</div><div style="font-weight:800;font-size:17px;margin-top:4px;line-height:1.45">${esc(z.no || '')} ${esc(z.kind || '')}</div><div class="small muted mono">${esc(z.date || '')}${z.cause ? '・' + esc(z.cause) : ''}</div></div>
    <div class="rsearch"><input id="q" placeholder="在這份裡搜尋（人名、金額、條號）" enterkeyhint="search"><small id="qn"></small><button id="qp">上一個</button><button id="qx">下一個</button></div>
    <div class="rtoc">${marks.map(([t, i]) => `<button data-at="${i}">${t}</button>`).join('')}<a class="lnk" style="margin-left:auto" href="${esc(z.url || '#')}" target="_blank" rel="noopener">${isUS(d) ? '原始文件' : '司法院原頁'}</a></div>
    <div class="reader" id="rd">${tx ? '' : '（這份文件沒有可顯示的全文，請按右上角開啟原始文件）'}</div>`;
};
A.read = async ({ id, jid, pos, ql, q }) => {
  const tx = (await getText(id))[jid] || ''; if (!tx) return; const NX = [...tx].map(c => { const n = c.normalize('NFKC'); return n.length === 1 ? n : c }).join(''); const rd = $('#rd');
  const fx = h => h.replace(/[\uf6a5-\uf6b0]/g, c => CN12[0xf6b0 - c.charCodeAt(0)] + '、').replace(/[\ue000-\uf8ff]/g, '〔缺字〕');
  const paint = (q, cu) => {
    let h = '';
    if (pos != null && pos >= 0 && !q && ql) h = esc(tx.slice(0, pos)) + '<mark class="cur" id="hit">' + esc(tx.slice(pos, pos + ql)) + '</mark>' + esc(tx.slice(pos + ql));
    else if (q) { q = q.normalize('NFKC'); let i = 0, n = 0, k; while ((k = NX.indexOf(q, i)) >= 0) { h += esc(tx.slice(i, k)) + `<mark ${n === cu ? 'class="cur" id="hit"' : ''}>${esc(tx.slice(k, k + q.length))}</mark>`; i = k + q.length; n++ } h += esc(tx.slice(i)); rd.innerHTML = fx(h); $('#qn').textContent = n ? `${cu + 1}/${n}` : '找不到'; return n }
    else h = esc(tx);
    rd.innerHTML = fx(h); return 0;
  };
  if (q && (pos == null || pos < 0)) { // 引句被原文的換行或空白切開：去掉空白後整句比對，再換算回原文位置
    const ix = [], sk = /[\s\u3000]/; let ns = ''; for (let i = 0; i < NX.length; i++) if (!sk.test(NX[i])) { ix.push(i); ns += NX[i] }
    const qs = q.normalize('NFKC').replace(/[\s\u3000]/g, ''), k = qs ? ns.indexOf(qs) : -1; if (k >= 0) { pos = ix[k]; ql = ix[k + qs.length - 1] + 1 - pos }
  }
  let cu = 0, tot = 0; const run = () => { tot = paint($('#q').value.trim(), cu); const h = $('#hit'); if (h) h.scrollIntoView({ block: 'center' }) };
  if (q && (pos == null || pos < 0)) { // 引句與原文只差空白／全半形：用引句前段搜尋定位
    const qq = q.normalize('NFKC').replace(/\s+/g, ' ').trim(); let k = 18; while (k > 6 && NX.indexOf(qq.slice(0, k)) < 0) k -= 3; $('#q').value = qq.slice(0, k); setTimeout(run, 60);
  } else { paint(); const hit = $('#hit'); if (hit) setTimeout(() => hit.scrollIntoView({ block: 'center' }), 60) }
  $('#q').oninput = () => { cu = 0; pos = null; run() }; $('#qx').onclick = () => { if (tot) { cu = (cu + 1) % tot; run() } }; $('#qp').onclick = () => { if (tot) { cu = (cu - 1 + tot) % tot; run() } };
  $$('[data-at]').forEach(b => b.onclick = () => { pos = null; $('#q').value = ''; paint(); const at = +b.dataset.at; const r = document.createRange(); let acc = 0, node = null, off = 0; const w = document.createTreeWalker(rd, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const t = w.currentNode; if (acc + t.length >= at) { node = t; off = at - acc; break } acc += t.length } if (node) { r.setStart(node, off); window.scrollTo({ top: window.scrollY + r.getBoundingClientRect().top - 120 }) } });
};
