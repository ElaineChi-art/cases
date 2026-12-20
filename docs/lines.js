/* 訴訟線與各審級：
   ① 同一事件的幾件訴訟（民事、刑事、行政、假扣押）自動歸成一組，一件一條線；
   ② 點一條線，看那一件的每個審級；點一個審級，看那一審的爭點、規則、涵攝、結論；
   ③ 和前一審相同的爭點只寫結論，不重複規則；④ 當事人多的時候，可以只看某一個人。 */
'use strict';
(() => {
  const nrm = s => cleanName(s || '').replace(/[（(].*$/, '').replace(/[\s　·．]/g, '').replace(/^(英屬|開曼群島|英屬開曼群島)商/, '').replace(/(控股)?(股份)?有限公司$/, '');
  const PUB = /保護中心|投保中心|管理委員會|金管會|檢察|法院|^.{0,6}(市|縣)政府|行政院|[^司]部$|署$|局$|銀行$|律師$|United States|證券交易所/i;
  const codeOf = d => (d.main || '').slice(3, 4);
  const TYPE = d => isUS(d) ? '美國' : /,[^,]*全[^,]*,/.test(d.main || '') ? '假扣押' : { M: '刑事', A: '行政', V: '民事', P: '懲戒' }[codeOf(d)] || '訴訟';
  const names = d => d._nm || (d._nm = (() => { const S = d.story || {}, L = [];
    (d.docs || []).forEach(x => (x.parties || []).forEach(p => L.push(p.name))); ((S.quick || {}).people || []).forEach(p => L.push(p.name)); ((S.chart || {}).boxes || []).filter(b => b.def).forEach(b => L.push(b.lines[0]));
    return new Set(L.map(nrm).filter(n => n.length >= 2 && n.length <= 24 && !PUB.test(n))) })());
  const common = (a, b) => { let k = 0; const B = names(b); names(a).forEach(n => { if (B.has(n)) k++ }); return k };
  const prefix = t => { const m = (t || '').match(/^(.{2,14}?案)\s*[：:]/); return m ? m[1] : '' };
  /* 分組：案名有相同的「○○案：」開頭，或至少兩位當事人相同（機關、銀行、投保中心不算） */
  function groups() {
    const L = CASES.filter(c => C[c.id]), par = new Map(L.map(c => [c.id, c.id])), f = i => { while (par.get(i) !== i) i = par.get(i); return i };
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j], pa = prefix(a.t), pb = prefix(b.t);
      if ((pa && pa === pb) || (a.type === b.type && !(pa && pb) && common(C[a.id], C[b.id]) >= 2)) par.set(f(b.id), f(a.id)) }
    const G = new Map(); L.forEach(c => { const r = f(c.id); G.has(r) || G.set(r, []); G.get(r).push(c) }); const O = { 民事: 0, 刑事: 1, 行政: 2, 假扣押: 3 };
    return [...G.values()].map(m => ({ name: m.map(c => prefix(c.t)).find(Boolean) || m[0].t, cases: m.slice().sort((a, b) => (O[TYPE(C[a.id])] ?? 9) - (O[TYPE(C[b.id])] ?? 9)) })) }
  const groupOf = id => groups().find(g => g.cases.some(c => c.id === id)) || { name: '', cases: CASES.filter(c => c.id === id) };
  const mainDoc = d => d.docs.find(x => x.jid === d.main) || d.docs[0] || {};
  const tail = c => { const p = prefix(c.t); return p ? c.t.slice(p.length).replace(/^\s*[：:]\s*/, '') : c.t };
  const row = (c, on) => { const d = C[c.id], m = mainDoc(d), s = status(d);
    return `<button class="ln-row${on ? ' on' : ''}" data-line="${esc(c.id)}"><span class="ln-k k-${TYPE(d)}">${TYPE(d)}</span><span class="ln-t"><b>${esc(tail(c))}</b><small>${esc(m.court || '')} ${esc(m.no || '')}</small></span><span class="ln-s">${on ? '正在看' : esc(s.label)}</span></button>` };

  /* 首頁：同一事件合成一張卡 */
  function homeCard(g) {
    let n = 0; g.cases.forEach(c => n += unseen(C[c.id], c.id));
    return `<div class="case grp" style="--st:var(--s-main)"><div class="r1"><span class="flag">TW</span><span class="stt">${g.cases.length} 件訴訟</span>${n ? `<span class="nw">${n} 新</span>` : ''}</div><div class="t">${esc(g.name)}</div><div class="ln-box">${g.cases.map(c => row(c, false)).join('')}</div></div>` }

  /* 審級資料：有深度整理用整理版，沒有就用自動節錄 */
  function insts(d) {
    const S = d.story || {}; if ((S.instances || []).length) return S.instances.map(x => ({ ...x, cur: 1 }));
    return ((d.autosum || {}).instances || []).map(x => ({ lv: x.lv, date: x.date, head: `${x.court} ${x.kind}`, title: x.no, jid: x.jid, parts: x.parts })) }
  const gram = s => { s = s.replace(/^爭點[：:]/, '').replace(/[^一-鿿A-Za-z0-9]/g, ''); const o = new Set(); for (let i = 0; i < s.length - 1; i++) o.add(s.slice(i, i + 2)); return o };
  const sim = (a, b) => { const A = gram(a), B = gram(b); let k = 0; A.forEach(x => B.has(x) && k++); return 2 * k / ((A.size + B.size) || 1) };
  const seenBefore = (I, n, q) => { for (let i = 0; i < n; i++) for (const r of I[i].irac || []) if (sim(r.i, q) >= .42) return I[i].lv; return '' };
  const who = d => { const P = ((d.story || {}).quick || {}).people || []; return P.length ? P.map(p => short(p.name, 12)) : [...new Set(d.docs.flatMap(x => (x.parties || []).map(p => p.name)))].slice(0, 40) };
  const has = (o, p) => { const k = p.replace(/…$/, ''); return JSON.stringify(o).includes(k) };

  const plain = (R, I, n, us) => R.map(r => { const bf = seenBefore(I, n, r.i);
      return `<details class="irx"><summary><span class="i">${strip(r.i, '爭點')}</span><span class="c">${strip(r.c, '結論')}</span></summary><div class="ir" style="border:0;padding-top:0">${bf ? `<details class="same"><summary>${esc(bf)}也處理過相近的爭點，這裡先看這一審怎麼判斷。點這裡看這一審引用的規則</summary><p>${strip(r.r, '規則')}</p></details>` : `<div class="rw"><b>規則</b><span>${strip(r.r, '規則')}</span></div>`}<div class="rw"><b>${us ? '內容' : '涵攝'}</b><span>${strip(r.a, '涵攝')}</span></div><div class="rw"><b>原文</b><span>「${esc(clean(r.q))}」${ref(r)}</span></div></div></details>` }).join('');


  const WC = w => /不採|駁回|敗/.test(w) ? 'n' : /撤銷|一部|部分|尚未/.test(w) ? 'm' : 'y';
  const side = (o, k) => o && o.t ? `<div class="sd ${k}"><b>${esc(o.who)}</b><p>${esc(o.t)}</p></div>` : '';
  function issues(R, I, n, us) {
    if (!R.some(r => r.why && r.why.length)) return plain(R, I, n, us);
    const G = []; R.forEach(r => { const g = G.find(x => x.g === r.g); g ? g.l.push(r) : G.push({ g: r.g, l: [r] }) });
    let k = 0;
    return G.map((g, gi) => `<div class="isg">${G.length > 1 ? `<div class="isg-h">${CNO[gi] || gi + 1}、${esc(g.g)}</div>` : ''}${g.l.map(r => { k++;
      return `<details class="iss"><summary><span class="no">${k}</span><span class="ist"><span class="q">${esc(strip2(r.i2 || r.i, '爭點'))}</span><span class="an">${r.w ? `<em class="${WC(r.w)}">${esc(r.w)}</em>` : ''}${esc(r.c2 || strip2(r.c, '結論'))}</span></span></summary>
        <div class="isb">${r.pa || r.pb ? `<h5>雙方怎麼說</h5><div class="sds">${side(r.pa, 'a')}${side(r.pb, 'b')}</div>` : ''}
        <h5>${us ? '理由' : '法院的理由'}</h5><ol>${r.why.map(w => `<li><b>${esc(w.h)}</b><p>${esc(w.t)}${w.q && w.qjid ? refQ(w, 'q') : ''}</p></li>`).join('')}</ol>
        ${(r.law || []).length ? `<h5>依據</h5><dl>${r.law.map(l => `<dt>${esc(l.n)}</dt><dd>${esc(l.t)}</dd>`).join('')}</dl>` : ''}
        ${r.eff ? `<div class="eff"><b>這個結論的影響</b>${esc(r.eff)}</div>` : ''}</div></details>` }).join('')}</div>`).join('');
  }
  const CNO = '一二三四五六七八九十';
  /* ── 一條線，點哪一關看哪一關 ── */
  const SC = { done: 'd', now: 'c', next: '' };
  const stages = d => (d.story || {}).stages || [];
  const first = g => ((g.date || '').match(/\d{2,4}\.\d{2}(\.\d{2})?|\d{3,4}年?/) || [])[0] || (g.s === 'next' ? '還沒到' : g.s === 'now' ? '進行中' : '日期未載');
  const line = (d, c, sel) => `<div class="stl" style="--st:var(${c})"><div class="stl-in">${stages(d).map((g, i) => `<button data-sg="${i}" class="${SC[g.s] || ''}${sel === i ? ' on' : ''}" aria-pressed="${sel === i}"><i></i><b>${esc(g.k)}</b><small>${esc(first(g))}</small></button>`).join('')}</div></div>`;
  function stage(d, i) {
    const G = stages(d), g = G[i], S = d.story || {}, I = S.instances || [], us = isUS(d); if (!g) return '';
    const J = [], R = (g.ins || []).filter(n => I[n]), isJ = n => (I[n].jids || []).some(j => /判決/.test((d.docs.find(y => y.jid === j) || {}).kind || '')) ? 0 : 1, W = R.filter(n => (I[n].irac || []).length).sort((x, y) => isJ(x) - isJ(y) || x - y), N = W.reduce((a, n) => a + I[n].irac.length, 0);
    let h = `<div class="sgb"><div class="sgh"><h3>${esc(g.k)}</h3><span>${esc(g.date || '')}</span></div>`;
    if (g.court) h += `<div class="sgc">${esc(g.court)}</div>`;
    if (g.res) h += `<div class="sgr">${esc(g.res)}</div>`;
    h += (g.items || []).map(x => `<div class="sgi${/哪裡不同/.test(x.h) ? ' df' : ''}"><h4>${esc(x.h)}</h4><p>${esc(x.p)}${x.q && x.qjid ? refQ(x, 'q') : ''}</p></div>`).join('');
    if (N) h += `<div class="sgt">這一關的 ${N} 個爭點，點開看理由</div>` + W.map(n => `${W.length > 1 ? `<div class="sgn">${esc(strip2(I[n].head || I[n].title, I[n].lv))}<small>${esc(I[n].date || '')}</small></div>` : ''}${issues(I[n].irac, I, n, us)}`).join('');
    R.forEach(n => (I[n].jids || []).forEach(j => { const z = d.docs.find(y => y.jid === j); if (z && !J.includes(z)) J.push(z) }));
    if (J.length) h += `<details class="sgd"><summary>這一關的${us ? '文件' : '裁判'}全文，共 ${J.length} 份</summary>${J.map(z => `<button class="fulld" data-doc="${esc(z.jid)}">${esc(z.date)}　${esc(z.no)} ${esc(z.kind)}</button>`).join('')}</details>`;
    return h + `<div class="sgf">${i > 0 ? `<button data-sg="${i - 1}">上一關：${esc(G[i - 1].k)}</button>` : '<span></span>'}${i < G.length - 1 ? `<button data-sg="${i + 1}">下一關：${esc(G[i + 1].k)}</button>` : ''}</div></div>`;
  }
  TAB.ins = async (d, id) => {
    for (const c of CASES) if (!C[c.id]) try { await getCase(c.id) } catch (e) { }
    REG.length = 0; const st = cur()[1], g = groupOf(id), I = insts(d), P = who(d), me = P.includes(st.who) ? st.who : '', us = isUS(d);
    let n = st.ins != null && I[st.ins] ? st.ins : -1; if (n < 0) { for (let i = I.length - 1; i >= 0; i--) if ((I[i].irac || I[i].parts || []).length && (!me || has(I[i], me))) { n = i; break } } if (n < 0) n = 0;
    let h = '';
    if (g.cases.length > 1) h += `<div class="panel" style="margin-top:14px"><div class="ph">${esc(g.name)}的 ${g.cases.length} 件訴訟</div><div class="small muted" style="margin-bottom:6px">各自是獨立的案件，不是同一件的上下審。點一件就看那一件。</div><div class="ln-box">${g.cases.map(c => row(c, c.id === id)).join('')}</div></div>`;
    if (!I.length) return h + '<div class="empty">這個案件還沒有可整理的裁判內容</div>';
    h += `<div class="panel"${g.cases.length > 1 ? '' : ' style="margin-top:14px"'}><div class="ph">${us ? '這一件的程序階段' : '這一件的審級'}</div>${P.length > 2 ? `<label class="whol">只看某位當事人<select id="who"><option value="">全部當事人</option>${P.map(p => `<option${p === me ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select></label>` : ''}
      <div class="stp-l">${I.map((x, i) => `<button data-in="${i}" class="${i === n ? 'on' : ''}"><span class="lv ${LVC(x.lv)}">${esc(x.lv)}</span><span class="b"><span class="dt">${esc(x.date || '尚無公開裁判')}</span><b>${esc(strip2(x.head || x.title, x.lv))}</b></span></button>`).join('')}</div></div>`;
    const x = I[n], all = x.irac || [], R = me ? all.filter(r => has(r, me)) : all;
    h += `<div class="panel" id="insb"><div class="ins ${LVC(x.lv)}" style="margin-top:2px"><div class="top2"><span class="lv ${LVC(x.lv)}">${esc(x.lv)}</span>${esc(x.date || '')}</div><div class="hd">${esc(x.head || '')}</div><div class="tt">${esc(x.title || '')}</div>${x.what ? `<div class="what">${esc(x.what)}</div>` : ''}`;
    if (me) { const p = (((d.story || {}).quick || {}).people || []).find(q => short(q.name, 12) === me); if (p) { REG.push(p); h += `<div class="res"><b>${esc(me)}的各審結果</b>${esc(p.result || '裁判未載')}<button class="ref" data-rf="${REG.length - 1}">原文</button></div>` } }
    if (x.result) h += `<div class="res"><b>${us ? '結果' : '主文'}</b>${(L => L.length > 1 ? `<ul>${L.map(y => `<li>${esc(y)}</li>`).join('')}</ul>` : esc(L[0] || ''))(clean(x.result).split('；').map(y => y.replace(/。$/, '') + '。'))}${refQ(x, 'rq')}</div>`;
    if (all.length) h += `<div class="small muted" style="margin:14px 0 2px">${me ? `提到${esc(me)}的爭點有 ${R.length} 個（${us ? '這個階段' : '這一審'}共 ${all.length} 個）` : `${us ? '這個階段' : '這一審'}有 ${all.length} 個爭點`}，點爭點看理由</div>`;
    h += issues(R, I, n, us);
    if (x.parts) h += x.parts.map(pt => `<div class="ap${pt.k === '主文' ? ' m' : ''}"><b>${esc(pt.k)}</b>${pt.items.map(it => { REG.push(it); return `<span class="aq">${esc(clean(it.q))}<button class="ref" data-rf="${REG.length - 1}">原文</button></span>` }).join('')}</div>`).join('') + '<div class="credit">目前是程式節錄的原文，還沒有整理成爭點。</div>';
    const js = (x.jids || (x.jid ? [x.jid] : [])).map(j => d.docs.find(z => z.jid === j)).filter(Boolean);
    if (js.length) h += `<div class="small muted" style="margin-top:14px">${us ? '這個階段的文件全文' : '這一審的裁判全文'}</div>${js.map(z => `<button class="fulld" data-doc="${esc(z.jid)}">${esc(z.date)}　${esc(z.no)} ${esc(z.kind)}</button>`).join('')}`;
    return h + '</div></div>' + `<div class="src">每個結論都附原文。標「本文分析」的是推論，不是裁判記載。</div>`;
  };
  const strip2 = (s, lv) => (s || '').replace(new RegExp('^' + (lv || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^：:]{0,8}[：:]\\s*'), '');
  TABA.ins = id => {
    bindLines(id); const st = cur()[1], re = (o, sel) => { const y = scrollY; Object.assign(cur()[1], o); render().then(() => { const el = sel && $(sel); window.scrollTo(0, el ? el.getBoundingClientRect().top + scrollY - 108 : y) }) };
    $$('[data-in]').forEach(b => b.onclick = () => re({ ins: +b.dataset.in }, '#insb')); const w = $('#who'); if (w) w.onchange = () => re({ who: w.value, ins: null });
    $$('#tc [data-doc]').forEach(b => b.onclick = () => go('read', { id, jid: b.dataset.doc }));
  };
  function bindLines(id) { $$('[data-line]').forEach(b => b.onclick = e => { e.stopPropagation(); const t = b.dataset.line; if (t === id) return; const w = (cur()[1] || {}).who; if (id) { cur()[1] = { id: t, tab: 'ins', who: w }; render() } else go('case', { id: t, tab: 'ins' }) }) }
  /* ── 庭期（司法院公開庭期表） ── */
  let HR = null; const WK = '日一二三四五六';
  const hear = async () => { if (!HR) try { HR = (await load('hearings')).L } catch (e) { HR = {} } return HR };
  const today = () => { const t = new Date(); return t.getFullYear() * 1e4 + (t.getMonth() + 1) * 100 + t.getDate() };
  function slots(id) { // 同一天同一案號開好幾個連線法庭：併成一筆，取最早的時間與法庭
    const m = new Map(); for (const x of ((HR || {})[id] || {}).h || []) { if (+x.d8 < today()) continue; const k = x.d8 + x.no + x.kind; const o = m.get(k); o ? o.more.push(x) : m.set(k, { ...x, id, more: [] }) } return [...m.values()] }
  const when = x => { const y = +x.d8.slice(0, 4), m = +x.d8.slice(4, 6), d = +x.d8.slice(6), n = Math.round((new Date(y, m - 1, d) - new Date(new Date().setHours(0, 0, 0, 0))) / 864e5); return { day: `${y - 1911}年${m}月${d}日`, wd: `週${WK[new Date(y, m - 1, d).getDay()]}`, hm: x.t.slice(0, 2) + ':' + x.t.slice(2), left: n === 0 ? '今天' : n === 1 ? '明天' : `${n} 天後` } };
  const gcal = (x, t) => { const e = new Date(+x.d8.slice(0, 4), +x.d8.slice(4, 6) - 1, +x.d8.slice(6), +x.t.slice(0, 2) + 1, +x.t.slice(2)), p = n => String(n).padStart(2, '0'); return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: `${x.kind}：${t}`, dates: `${x.d8}T${x.t}00/${e.getFullYear()}${p(e.getMonth() + 1)}${p(e.getDate())}T${p(e.getHours())}${p(e.getMinutes())}00`, ctz: 'Asia/Taipei', location: `${x.court} ${x.room}`, details: `${x.no}（${x.div}股）。資料來自司法院公開庭期表，以開庭通知為準。` }) };
  const slot = (x, t, inCase) => { const w = when(x); return `<div class="hr-i"><div class="hr-d"><b>${w.left}</b><span>${w.day}</span><span>${w.wd} ${w.hm}</span></div><div class="hr-t">${inCase ? '' : `<button data-case="${esc(x.id)}">${esc(t)}</button>`}<span>${esc(x.kind)}，${esc(x.court)}${esc(x.room)}，${esc(x.div)}股${x.more.length ? `，同日另有 ${x.more.length} 個連線法庭` : ''}</span><small>${esc(x.no)}</small><a href="${esc(gcal(x, t))}" target="_blank" rel="noopener">加入行事曆</a></div></div>` };
  async function homeHear() { await hear(); const L = CASES.flatMap(c => slots(c.id).slice(0, 1).map(x => [x, c.t])).sort((a, b) => a[0].d8 + a[0].t > b[0].d8 + b[0].t ? 1 : -1).slice(0, 4); return L.length ? `<div class="sech"><h2>接下來的庭期</h2></div><div class="panel hr">${L.map(([x, t]) => slot(x, t)).join('')}</div>` : '' }
  async function caseHear(id, t) { await hear(); const r = HR[id], L = slots(id), d = C[id]; if (!r || isUS(d)) return '';
    const com = /^IPC.,[^,]*,商/.test(d.main || '');
    return `<div class="panel hr"><div class="ph">庭期<span class="r mono" style="color:var(--ink3);font-weight:500">${esc(r.at)} 檢查</span></div>${(L.length > 2 ? L.slice(0, 2).map(x => slot(x, t, 1)).join('') + `<details class="hrm"><summary>還有 ${L.length - 2} 場庭期</summary>${L.slice(2).map(x => slot(x, t, 1)).join('')}</details>` : L.map(x => slot(x, t, 1)).join('')) || `<div class="small muted">${com ? '司法院公開庭期表目前沒有列出商業訴訟的庭期，所以這裡查不到，不代表沒有開庭。請看開庭通知。' : '公開庭期表目前沒有這件的庭期。'}</div>`}${L.length ? '<div class="credit">來自司法院公開庭期表，時間與法庭以開庭通知為準。</div>' : ''}</div>` }
  async function nextHear() { await hear(); const L = CASES.flatMap(c => slots(c.id)).sort((a, b) => a.d8 + a.t > b.d8 + b.t ? 1 : -1); if (!L.length) return ''; const w = when(L[0]), c = CASES.find(x => x.id === L[0].id); return `：${w.left}（${w.day} ${w.wd}），${c ? c.t : ''}` }
  window.LINES = { stages, line, stage, groups, homeCard, bindLines, TYPE, homeHear, caseHear, nextHear };
})();
