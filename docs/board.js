/* 關係板（偵查白板）：人物卡片＋依故事線上色的連線＋依時間編號的步驟。
   版面借鏡 i2 Analyst's Notebook／Maltego 的讀法：實體是卡片、關係是有方向的線、顏色代表線索類型、
   一次只亮一步；手機上採「兩欄卡片＋中央走線通道」，線只走通道、不壓卡片，字永遠是原尺寸。
   資料：story.chart（陣營、框、線、圈碼說明，每則說明都有逐字比對的原文引句）。 */
(function () {
  const ICON = {
    org: 'M-8 9V-6l8-4 8 4V9zM-4-2h3v3h-3zM1-2h3v3H1zM-4 4h3v3h-3zM1 4h3v3H1z',
    gov: 'M-9 9h18M-8 7h16M-6 6V-2M-2 6V-2M2 6V-2M6 6V-2M-9-3L0-9 9-3z',
    account: 'M-9-4L0-9 9-4zM-7-3v8M-2.5-3v8M2.5-3v8M7-3v8M-9 7h18',
    wallet: 'M-9-5h15a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H-9zM3 0h6v3H3z',
    place: 'M0 9C-6 2-7-1-7-3a7 7 0 0 1 14 0c0 2-1 5-7 12zM0-6a3 3 0 1 0 .01 0z',
    thing: 'M-6-9h8l5 5V9H-6zM2-9v5h5',
  };
  const css = `
  .bd-leg{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:12px 14px 4px}
  .bd-leg button{flex:none;display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;padding:6px 11px;border-radius:999px;border:1px solid var(--line2);color:var(--ink2)}
  .bd-leg button i{width:14px;height:3px;border-radius:2px}
  .bd-leg button.on{color:var(--ink);border-color:currentColor;background:var(--panel2)}
  .bd-leg button.off{opacity:.45}
  .bd-key{display:flex;flex-wrap:wrap;gap:4px 14px;padding:4px 16px 10px;font-size:11.5px;color:var(--ink3)}
  .bd-key s{display:inline-block;width:20px;border-top:2px solid var(--ink3);vertical-align:3px;margin-right:5px}.bd-key s.d{border-top-style:dashed}
  .bd-key em{font-style:normal;display:inline-block;width:10px;height:10px;border-radius:3px;border:2px solid var(--s-proc);vertical-align:-1px;margin-right:5px}
  .bd{position:relative;margin:0 0 8px;background:var(--grid) 0 0/18px 18px,var(--bg2);border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
  .bd .lane{position:absolute;left:12px;right:12px;display:flex;align-items:center;gap:8px;font:700 10.5px var(--mono);letter-spacing:.12em;color:var(--ink3)}
  .bd .lane:after{content:'';flex:1;height:1px;background:var(--line2)}
  .bd .grp{position:absolute;border:1px dashed var(--line2);border-radius:14px;background:color-mix(in srgb,var(--panel) 45%,transparent)}
  .bd .grp>b{position:absolute;left:10px;top:6px;right:10px;font-size:12px;font-weight:800;color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:6px;cursor:pointer}
  .bd .grp>b svg{width:14px;height:14px;flex:none}
  .bd .cd{position:absolute;display:flex;gap:9px;align-items:flex-start;padding:9px 9px 8px 10px;background:var(--card);border:1px solid var(--card-b);border-radius:12px;box-shadow:var(--shadow);transition:opacity .25s,transform .25s,box-shadow .25s;cursor:pointer;overflow:hidden}
  .bd .cd.def{border-left:3px solid var(--s-proc)}
  .bd .cd .pa{flex:none;width:36px;height:36px;border-radius:50%;background:#3a4656 center/cover;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:15px}
  .bd .cd .pa.sq{border-radius:9px;background:var(--panel3);color:var(--ink2)}
  .bd .cd .pa svg{width:20px;height:20px}
  .bd .cd.def .pa{box-shadow:0 0 0 2px var(--s-proc)}
  .bd .cd .tx{min-width:0;flex:1}
  .bd .cd .nm{font-size:14px;font-weight:800;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .bd .cd .rl{font-size:11px;color:var(--ink2);line-height:1.4;margin-top:2px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .bd .cd .vd{font-size:10.5px;font-weight:800;color:var(--s-proc);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .bd .cd .dt{position:absolute;right:7px;top:6px;font:800 9px var(--mono);letter-spacing:.06em;color:var(--s-proc)}
  .bd.focus .cd{opacity:.28}.bd.focus .cd.hot{opacity:1;box-shadow:0 0 0 2px var(--acc),var(--shadow);transform:translateY(-1px)}
  .bd.focus .grp{opacity:.5}.bd.focus .grp.hot{opacity:1;border:2px solid var(--acc)}
  .bd>svg{position:absolute;left:0;top:0;pointer-events:none;overflow:visible}
  .bd>svg .hit{pointer-events:stroke;cursor:pointer}
  .bd>svg .bdg{pointer-events:all;cursor:pointer}
  .bd>svg path.ln{transition:opacity .25s,stroke-width .25s}
  .bd>svg .lbl rect{fill:var(--panel)}
  .stepbar{position:sticky;bottom:0;z-index:15;display:flex;align-items:stretch;gap:8px;padding:10px 12px calc(env(safe-area-inset-bottom) + 10px);background:color-mix(in srgb,var(--bg) 88%,transparent);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-top:1px solid var(--line)}
  .stepbar>button.nv{flex:none;width:44px;border-radius:12px;background:var(--panel2);border:1px solid var(--line2);font-size:22px;font-weight:700;color:var(--ink)}
  .stepbar>button.nv.pri{background:var(--acc);color:var(--acc-ink);border-color:transparent}
  .stepbar>button.nv:disabled{opacity:.45}
  .stepbar .cap{flex:1;min-width:0;text-align:left;font-size:13.5px;line-height:1.5;max-height:4.6em;overflow:hidden}
  .stepbar .cap .n{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;border-radius:50%;font:800 12px var(--mono);color:#0a0e13;margin-right:6px;vertical-align:1px}
  .stepbar .cap small{font:600 11px var(--mono);color:var(--ink3)}
  .stepbar .cap .t{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-top:1px}
  .dos{display:flex;gap:14px;align-items:center;margin:4px 0 10px}
  .dos .pa{flex:none;width:72px;height:72px;border-radius:50%;background:#3a4656 center/cover;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:28px}
  .dos .pa.sq{border-radius:16px;background:var(--panel3);color:var(--ink2)}.dos .pa svg{width:34px;height:34px}
  .dos h3{margin:0!important}
  .stp{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;border-radius:50%;font:800 11px var(--mono);color:#0a0e13;margin-right:6px}
  `;
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
  const svgIcon = k => `<svg viewBox="-12 -12 24 24"><path d="${ICON[k === 'land' ? 'place' : k === 'doc' ? 'thing' : k] || ICON.org}" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>`;

  /* ---------- 資料模型 ---------- */
  function model(d) {
    if (d._bm) return d._bm;
    const S = d.story || {}, ch = S.chart, us = isUS(d);
    let M;
    if (ch && ch.boxes && ch.boxes.length) {
      const kids = id => ch.boxes.filter(b => b.parent === id);
      const nodes = ch.boxes.map(b => ({ id: b.id, lane: b.lane, row: b.row || 0, x: b.x || 0, parent: b.parent || null, kind: b.kind || 'person', def: !!b.def,
        name: cleanName(b.lines[0]), sub: b.lines.slice(1).join('；'), lines: b.lines, node: b.node, geo: b.geo, isGroup: kids(b.id).length > 0 }));
      const notes = Object.fromEntries((ch.notes || []).map(n => [n.n, n]));
      const links = ch.links.map((l, i) => ({ i, from: l.from, to: l.to, n: l.n || 0, t: l.t || '', dash: !!l.dash, both: !!l.both, sl: storyOf(l.t || (notes[l.n] || {}).text), note: notes[l.n] }));
      M = { lanes: ch.lanes, nodes, links, notes, title: ch.title || '關係板', curated: true };
    } else M = fallback(d);
    // 判決／起訴結果掛在被告卡片上（起訴／判決故事線）
    const Q = (S.quick || {}).people || [];
    for (const p of Q) { const nm = cleanName(p.name).replace(/[（(].*$/, '').trim(); const n = M.nodes.find(x => x.name.replace(/[（(].*$/, '').trim() === nm || (x.node && cleanName(x.node) === nm)); if (n && p.result) n.verdict = { text: p.result, it: p } }
    M.steps = [...new Set(M.links.filter(l => l.n).map(l => l.n))].sort((a, b) => a - b);
    M.us = us;
    return (d._bm = M);
  }
  function fallback(d) {
    // App 內新增、尚無人工整理的案件：用主裁判抬頭的當事人（原文欄位）排出「當事人板」；律師／代理人只當卡片小字，不當成當事人
    const main = d.docs.find(x => x.jid === d.main) || d.docs.find(x => x.kind === '判決') || d.docs[0] || { parties: [] };
    const ps = (main.parties || []), crim = /^...M/.test(d.main || main.jid || '');
    const isOrg = n => /公司|股份|有限|法人|協會|基金會|銀行|政府|局$|署$|部$|處$|所$|院$|會$|分局|市$|縣$/.test(n);
    const kindOf = n => /政府|局$|署$|部$|分局|市$|縣$|檢察/.test(n) ? 'gov' : isOrg(n) ? 'org' : 'person';
    const subOf = (p, dflt) => [p.lawyers ? (p.lr || dflt) + '：' + p.lawyers.join('、') : '', p.rep ? '代表人 ' + p.rep : ''].filter(Boolean).join('；') || p.role;
    const nodes = [], links = [];
    const J = { id: 'J', lane: 0, row: 0, x: 1, kind: 'gov', name: main.court || '法院', sub: `${main.no || ''} ${main.kind || ''}`, lines: [] };
    if (crim) {
      const defs = ps.filter(p => /被告/.test(p.role)).slice(0, 24), pro = ps.find(p => /公訴人|檢察官|自訴人/.test(p.role) || /檢察署|檢察官/.test(p.name)), others = ps.filter(p => p !== pro && !/被告|公訴人|檢察官|自訴人/.test(p.role)).slice(0, 8);
      nodes.push({ id: 'P', lane: 0, row: 0, kind: 'gov', name: pro ? pro.name : '檢察官', sub: pro ? pro.role : '', lines: [] }, J);
      defs.forEach((p, i) => { nodes.push({ id: 'D' + i, lane: 1, row: i, kind: isOrg(p.name) ? 'org' : 'person', def: true, name: p.name, sub: subOf(p, '辯護人'), lines: [] });
        links.push({ i: links.length, from: 'P', to: 'D' + i, n: 0, t: /自訴/.test(pro && pro.role || '') ? '自訴' : /聲請/.test(pro && pro.role || '') ? '聲請' : '起訴', sl: 'proc' }); links.push({ i: links.length, from: 'J', to: 'D' + i, n: 0, t: main.kind || '裁判', sl: 'proc' }) });
      others.forEach((p, i) => nodes.push({ id: 'O' + i, lane: 2, row: i, kind: kindOf(p.name), name: p.name, sub: p.role + (p.rep ? '・代表人 ' + p.rep : ''), lines: [] }));
      return { lanes: ['檢察官與法院', '被告', '其他當事人'], nodes, links, notes: {}, title: '當事人板', curated: false };
    }
    // 民事／行政：原告方｜被告方｜法院
    const isD = r => /^(被|相對人|再審被告|追加被告|反訴被告|債務人|受處分人)/.test(r);
    const A = ps.filter(p => !isD(p.role) && !/參加人|第三人|參與人/.test(p.role)).slice(0, 12), B = ps.filter(p => isD(p.role)).slice(0, 12), O = ps.filter(p => /參加人|第三人|參與人/.test(p.role)).slice(0, 6);
    const r0 = (A[0] || {}).role || '原告', r1 = (B[0] || {}).role || '被告';
    const verb = /上訴/.test(r0) ? '上訴' : /抗告/.test(r0) ? '抗告' : /聲請|債權/.test(r0) ? '聲請' : /異議/.test(r0) ? '異議' : '起訴請求';
    A.forEach((p, i) => nodes.push({ id: 'A' + i, lane: 0, row: i, kind: kindOf(p.name), name: p.name, sub: subOf(p, '代理人'), lines: [] }));
    B.forEach((p, i) => nodes.push({ id: 'B' + i, lane: 1, row: i, kind: kindOf(p.name), def: false, name: p.name, sub: subOf(p, '代理人'), lines: [] }));
    J.lane = 2; J.x = 0; nodes.push(J);
    O.forEach((p, i) => nodes.push({ id: 'O' + i, lane: 3, row: i, kind: kindOf(p.name), name: p.name, sub: p.role + (p.rep ? '・代表人 ' + p.rep : ''), lines: [] }));
    A.slice(0, 4).forEach((a, i) => B.slice(0, 4).forEach((b, k) => links.push({ i: links.length, from: 'A' + i, to: 'B' + k, n: 0, t: verb + (main.cause ? '（' + main.cause + '）' : ''), sl: 'proc', dash: true })));
    [...A.slice(0, 6).map((_, i) => 'A' + i), ...B.slice(0, 6).map((_, i) => 'B' + i)].forEach(id => links.push({ i: links.length, from: 'J', to: id, n: 0, t: main.kind || '裁判', sl: 'proc' }));
    return { lanes: [r0.replace(/即.*$/, '') + '方', r1.replace(/即.*$/, '') + '方', '法院', '其他'], nodes, links, notes: {}, title: '當事人板', curated: false };
  }
  window.BOARD = { model };

  /* ---------- 版面：兩欄卡片＋中央走線通道 ---------- */
  function layout(M, W) {
    const m = 10, G = Math.max(56, Math.min(96, Math.round(W * .16))), cw = Math.floor((W - 2 * m - G) / 2), CH = 74, gap = 12;
    const colX = [m, m + cw + G], gx = m + cw + G / 2;
    const P = {}, lanesY = [], groups = []; let y = 14;
    const order = (a, b) => (a.row - b.row) || (a.x || 0) - (b.x || 0);
    M.lanes.forEach((t, li) => {
      const top = M.nodes.filter(n => n.lane === li && !n.parent).sort(order);
      if (!top.length) return;
      lanesY.push({ t, y }); y += 26;
      let col = 0;
      const flush = () => { if (col) { y += CH + gap; col = 0 } };
      for (const n of top) {
        if (n.isGroup) {
          flush(); const ks = M.nodes.filter(k => k.parent === n.id).sort(order);
          const g = { n, x: m - 4, y, w: W - 2 * m + 8, h: 0 }; P[n.id] = { x: m, y, w: W - 2 * m, h: 30, grp: 1 };
          let yy = y + 32, c2 = 0;
          ks.forEach(k => { P[k.id] = { x: colX[c2], y: yy, w: cw, h: CH, col: c2 }; c2 ? (c2 = 0, yy += CH + gap) : (c2 = 1) });
          if (c2) yy += CH + gap;
          g.h = yy - y + 2; groups.push(g); y = yy + 10;
        } else { P[n.id] = { x: colX[col], y, w: cw, h: CH, col }; col ? flush() : (col = 1) }
      }
      flush(); y += 6;
    });
    return { P, W, H: y + 10, lanesY, groups, gx, G, cw, CH, colX, m };
  }
  function route(M, L) {
    // 每條線：卡片靠通道那一側 → 水平到軌道 → 垂直 → 水平進目標卡片
    const side = id => { const p = L.P[id]; if (!p) return null; if (p.grp) return { x: L.gx, y: p.y + 26, grp: 1 }; return { x: p.col ? p.x : p.x + p.w, y: p.y + p.h / 2, col: p.col } };
    const R = M.links.map(l => ({ l, a: side(l.from), b: side(l.to) })).filter(r => r.a && r.b);
    // 同一張卡片同一側有多條線：錯開進出點
    const att = {}; R.forEach(r => { (att[r.l.from] = att[r.l.from] || []).push([r, 'a']); (att[r.l.to] = att[r.l.to] || []).push([r, 'b']) });
    for (const [id, arr] of Object.entries(att)) { const p = L.P[id]; if (p.grp) continue; arr.sort((x, y) => (x[1] === 'a' ? x[0].b.y : x[0].a.y) - (y[1] === 'a' ? y[0].b.y : y[0].a.y)); const k = arr.length, step = Math.min(9, (p.h - 18) / Math.max(1, k - 1));
      arr.forEach(([r, w], i) => { r[w + 'y'] = p.y + p.h / 2 + (i - (k - 1) / 2) * step }) }
    R.forEach(r => { r.y0 = r.ay != null ? r.ay : r.a.y; r.y1 = r.by != null ? r.by : r.b.y; r.lo = Math.min(r.y0, r.y1); r.hi = Math.max(r.y0, r.y1) });
    // 軌道分配（區間著色）：重疊的垂直段放不同軌道
    const tracks = []; R.slice().sort((a, b) => a.lo - b.lo || b.hi - a.hi).forEach(r => { let t = tracks.findIndex(e => e < r.lo - 8); if (t < 0) { tracks.push(0); t = tracks.length - 1 } tracks[t] = r.hi; r.t = t });
    const T = tracks.length, sp = Math.min(8, (L.G - 14) / Math.max(1, T - 1)), pos = t => (t % 2 ? -1 : 1) * Math.ceil(t / 2) * sp;
    R.forEach(r => {
      const tx = L.gx + (T > 1 ? pos(r.t) : 0); r.tx = tx;
      const x0 = r.a.grp ? tx : r.a.x, x1 = r.b.grp ? tx : r.b.x, y0 = r.y0, y1 = r.y1, rr = 6;
      if (Math.abs(y0 - y1) < 2 && !r.a.grp && !r.b.grp) { r.d = `M${x0},${y0}H${x1}`; r.mid = [(x0 + x1) / 2, y0]; return }
      const s0 = Math.sign(tx - x0) || 1, s1 = Math.sign(x1 - tx) || 1, sy = Math.sign(y1 - y0) || 1;
      let d = `M${x0},${y0}`;
      if (!r.a.grp) d += `H${tx - s0 * rr}Q${tx},${y0} ${tx},${y0 + sy * rr}`;
      if (!r.b.grp) d += `V${y1 - sy * rr}Q${tx},${y1} ${tx + s1 * rr},${y1}H${x1}`; else d += `V${y1 + (sy > 0 ? -4 : 4)}`;
      r.d = d; r.mid = [tx, (y0 + y1) / 2];
    });
    return R;
  }

  /* ---------- 畫 ---------- */
  TAB.board = async (d, id) => {
    const M = model(d), cnt = {}; M.links.forEach(l => cnt[l.sl] = (cnt[l.sl] || 0) + 1);
    M.nodes.forEach(n => { if (n.verdict) cnt.proc = (cnt.proc || 0) + 0 });
    const hasV = M.nodes.some(n => n.verdict);
    return `<div class="bd-leg" id="bdl"><button data-s="" class="on">全部線索</button>${Object.entries(SL).filter(([k]) => cnt[k] || (k === 'proc' && hasV)).map(([k, v]) => `<button data-s="${k}"><i style="background:var(${v.v})"></i>${v.t}${cnt[k] ? ' ' + cnt[k] : ''}</button>`).join('')}</div>
      <div class="bd-key"><span><s></s>${M.us ? '起訴書明載（指控）' : '法院認定'}</span><span><s class="d"></s>${M.us ? '另有說明' : '主張／未經認定'}</span>${M.nodes.some(n => n.def) ? '<span><em></em>被告</span>' : ''}<span>點卡片看人物檔案・點線或圈碼看原文</span></div>
      <div class="bd" id="bd"></div>
      ${M.steps.length ? `<div class="stepbar" id="sb"><button class="nv" data-g="-1" aria-label="上一步">‹</button><button class="cap" id="sbc"></button><button class="nv pri" data-g="1" aria-label="下一步">›</button></div>` : ''}
      <div class="src">${M.curated ? (M.us ? '全部內容為起訴書指控，被告在經證明有罪前推定無罪。' : '依判決認定事實繪製。') + '每一步的說明都已逐字比對原文；照片只用官方來源且授權明確者，其餘以姓氏字卡代替。' : '尚無人工整理：依主裁判抬頭列出當事人（原文欄位），之後每日自動更新。'}</div>`;
  };
  TABA.board = id => {
    const d = C[id], M = model(d), wrap = $('#bd'); if (!wrap) return;
    const W = wrap.clientWidth || 390, L = layout(M, W), R = route(M, L);
    let html = L.lanesY.map(l => `<div class="lane" style="top:${l.y + 4}px">${esc(l.t)}</div>`).join('');
    html += L.groups.map(g => `<div class="grp" style="left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px" data-n="${esc(g.n.id)}"><b>${svgIcon(g.n.kind)}${esc(g.n.name)}${g.n.def ? ' <span style="color:var(--s-proc)">・被告</span>' : ''}</b></div>`).join('');
    const pp = people(d);
    for (const n of M.nodes) {
      const p = L.P[n.id]; if (!p || p.grp) continue;
      const per = n.kind === 'person', info = n.node ? pp.find(n.node) || pp.find(n.name) : pp.find(n.name), ph = info && info.photo;
      const av = ph ? `<span class="pa" style="background-image:url('${esc(ph.src)}')"></span>` : per ? `<span class="pa" style="background:${n.def ? 'color-mix(in srgb,var(--s-proc) 70%,#222)' : '#3a4656'}">${esc(initial(n.name))}</span>` : `<span class="pa sq">${svgIcon(n.kind)}</span>`;
      html += `<div class="cd${n.def ? ' def' : ''}" data-n="${esc(n.id)}" style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px">${av}<div class="tx"><div class="nm">${esc(short(n.name, 14))}</div>${n.sub ? `<div class="rl"${n.verdict ? ' style="-webkit-line-clamp:1"' : ''}>${esc(n.sub)}</div>` : ''}${n.verdict ? `<div class="vd">${esc(n.verdict.text.split(/[；;。]/)[0])}</div>` : ''}</div>${n.def ? '<span class="dt">被告</span>' : ''}</div>`;
    }
    wrap.style.height = L.H + 'px';
    const mk = Object.keys(SL).map(k => `<marker id="bm-${k}" viewBox="0 0 10 10" refX="8.5" refY="5" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" style="fill:var(${SL[k].v})"/></marker>`).join('');
    let sv = `<svg width="${W}" height="${L.H}" viewBox="0 0 ${W} ${L.H}"><defs>${mk}</defs><g id="bl">`;
    for (const r of R) { const v = `var(${SL[r.l.sl].v})`;
      sv += `<path class="ln" data-li="${r.l.i}" data-s="${r.l.sl}" data-st="${r.l.n}" d="${r.d}" fill="none" style="stroke:${v}" stroke-width="2" ${r.l.dash ? 'stroke-dasharray="6 4"' : ''} marker-end="url(#bm-${r.l.sl})" ${r.l.both ? `marker-start="url(#bm-${r.l.sl})"` : ''}/>`;
      sv += `<path class="hit" data-li="${r.l.i}" d="${r.d}" fill="none" stroke="transparent" stroke-width="16"/>` }
    sv += '</g><g id="bb">';
    // 圈碼：放在垂直段中點，彼此避讓
    const placed = [];
    for (const r of R) { if (!r.l.n) continue; let [x, y] = r.mid; for (let k = 0; k < 8 && placed.some(([px, py]) => Math.hypot(px - x, py - y) < 21); k++) y += (k % 2 ? -1 : 1) * (k + 1) * 11;
      placed.push([x, y]); r.bx = x; r.by2 = y;
      sv += `<g class="bdg" data-li="${r.l.i}" data-st="${r.l.n}" data-s="${r.l.sl}" transform="translate(${x},${y})"><circle r="10" style="fill:var(${SL[r.l.sl].v})" stroke="var(--bg2)" stroke-width="2.5"/><text y="3.8" text-anchor="middle" font-size="10.5" font-weight="800" fill="#0a0e13" font-family="ui-monospace,Menlo,monospace">${r.l.n}</text></g>` }
    sv += '</g><g id="lb"></g></svg>';
    wrap.innerHTML = html + sv;
    // 互動
    let iso = '', step = 0;
    const apply = () => {
      const N = step ? M.steps[step - 1] : 0, hot = new Set();
      $$('#bd path.ln').forEach(p => { const on = (!iso || p.dataset.s === iso) && (!N || +p.dataset.st === N); p.style.opacity = on ? 1 : .1; p.setAttribute('stroke-width', N && on ? 3.4 : 2); if (on && (N || iso)) { const l = M.links[+p.dataset.li]; hot.add(l.from); hot.add(l.to) } });
      $$('#bd .bdg').forEach(g => { const on = (!iso || g.dataset.s === iso) && (!N || +g.dataset.st === N); g.style.opacity = on ? 1 : .15; g.setAttribute('transform', g.getAttribute('transform').replace(/ scale\([^)]*\)/, '') + (N && on ? ' scale(1.25)' : '')) });
      if (iso === 'proc') M.nodes.filter(n => n.verdict).forEach(n => hot.add(n.id));
      wrap.classList.toggle('focus', !!(N || iso));
      $$('#bd .cd,#bd .grp').forEach(c => c.classList.toggle('hot', hot.has(c.dataset.n)));
      $$('#bdl button').forEach(b => b.classList.toggle('on', b.dataset.s === iso));
      // 本步驟的關係文字
      const lb = $('#lb'); lb.innerHTML = '';
      if (N) for (const r of R.filter(r => r.l.n === N && r.l.t)) { const t = r.l.t.length > 14 ? r.l.t.slice(0, 13) + '…' : r.l.t, w = [...t].reduce((s, c) => s + (c.charCodeAt(0) > 255 ? 12 : 7), 0) + 14;
        const x = Math.max(4, Math.min(W - w - 4, (r.bx || r.mid[0]) - w / 2)), y = (r.by2 || r.mid[1]) + 15;
        lb.insertAdjacentHTML('beforeend', `<g class="lbl"><rect x="${x}" y="${y}" width="${w}" height="20" rx="10" style="stroke:var(${SL[r.l.sl].v})" stroke-width="1.2"/><text x="${x + w / 2}" y="${y + 14}" text-anchor="middle" font-size="12" font-weight="700" style="fill:var(${SL[r.l.sl].v})">${esc(t)}</text></g>`) }
      const cap = $('#sbc');
      if (cap) {
        if (!N) cap.innerHTML = `<small>全案 ${M.steps.length} 步</small><div class="t">按 › 從 <b>①</b> 開始，一步一步看誰對誰做了什麼</div>`;
        else { const nt = M.notes[N] || {}, sl = (M.links.find(l => l.n === N) || {}).sl || 'main'; cap.innerHTML = `<span class="n" style="background:var(${SL[sl].v})">${N}</span><small>${esc(nt.date || '')}　${step}/${M.steps.length}</small><div class="t">${esc(nt.text || '')}</div>` }
        $('#sb [data-g="-1"]').disabled = step === 0; $('#sb [data-g="1"]').disabled = step === M.steps.length;
      }
    };
    const focusStep = () => { if (!step) return; const ys = R.filter(r => r.l.n === M.steps[step - 1]).flatMap(r => [r.lo, r.hi]); if (!ys.length) return;
      const top = wrap.getBoundingClientRect().top + scrollY, mid = (Math.min(...ys) + Math.max(...ys)) / 2, vh = innerHeight - 190; window.scrollTo({ top: top + mid - vh / 2 - 40, behavior: 'smooth' }) };
    $$('#bdl button').forEach(b => b.onclick = () => { iso = iso === b.dataset.s ? '' : b.dataset.s; step = 0; apply() });
    $$('#sb [data-g]').forEach(b => b.onclick = () => { step = Math.max(0, Math.min(M.steps.length, step + +b.dataset.g)); iso = ''; apply(); focusStep() });
    const cap = $('#sbc'); if (cap) cap.onclick = () => { if (step) noteSheet(id, M, M.steps[step - 1]); else { step = 1; apply(); focusStep() } };
    $$('#bd .cd,#bd .grp').forEach(c => c.onclick = () => dossier(id, M, c.dataset.n));
    $$('#bd .hit,#bd .bdg').forEach(p => p.addEventListener('click', ev => { ev.stopPropagation(); const l = M.links[+p.dataset.li]; l.n ? noteSheet(id, M, l.n) : linkSheet(id, M, l) }));
    const st = cur()[1]; if (st.step) { step = Math.max(0, M.steps.indexOf(st.step) + 1); delete st.step }
    apply(); if (step) setTimeout(focusStep, 80);
  };

  /* ---------- 抽屜：步驟說明、人物檔案 ---------- */
  const nm = (M, id) => { const n = M.nodes.find(x => x.id === id); return n ? n.name : id };
  function noteSheet(id, M, n) {
    const x = M.notes[n] || {}, ls = M.links.filter(l => l.n === n);
    REG.push(x);
    sheet(`<div class="eyebrow">步驟 ${n}・${esc(x.date || '')}</div><h3 style="margin-top:6px">${ls.map(l => `<span class="stp" style="background:var(${SL[l.sl].v})">${n}</span>${esc(short(nm(M, l.from), 12))} → ${esc(short(nm(M, l.to), 12))}`).join('<br>')}</h3>
      <div class="kv">${ls.map(l => `<span class="tag" style="background:var(${SL[l.sl].v});color:#0a0e13">${SL[l.sl].t}</span>${esc(l.t)}${l.dash ? '（虛線：未經法院認定或另有說明）' : ''}`).join('<br>')}</div>
      <p>${esc(x.text || '')}</p>${x.q ? `<div class="quote">${esc(x.q)}</div><button class="lnk" data-rf="${REG.length - 1}">在原文中打開 ›</button>` : ''}
      ${window.MAPOK && MAPOK(C[id]) ? `<button class="lnk" id="onmap" style="margin-left:16px">在地圖上看這一步 ›</button>` : ''}`);
    const om = $('#onmap'); if (om) om.onclick = () => { closeSheet(); switchTab(id, 'map', { step: n }) };
  }
  function linkSheet(id, M, l) {
    sheet(`<div class="eyebrow">${SL[l.sl].t}</div><h3 style="margin-top:6px">${esc(nm(M, l.from))} → ${esc(nm(M, l.to))}</h3><p>${esc(l.t)}</p><div class="credit">依主裁判抬頭當事人欄位排列；關係內容請讀裁判全文。</div><button class="lnk" id="rd2">讀主裁判全文 ›</button>`);
    $('#rd2').onclick = () => { closeSheet(); go('read', { id, jid: C[id].main }) };
  }
  function dossier(id, M, nid) {
    const d = C[id], n = M.nodes.find(x => x.id === nid); if (!n) return;
    const info = n.node ? people(d).find(n.node) || people(d).find(n.name) : people(d).find(n.name), ph = info && info.photo;
    const av = ph ? `<span class="pa" style="background-image:url('${esc(ph.src)}');${n.def ? 'box-shadow:0 0 0 3px var(--s-proc)' : ''}"></span>` : n.kind === 'person' ? `<span class="pa" style="background:${n.def ? 'color-mix(in srgb,var(--s-proc) 70%,#222)' : '#3a4656'}">${esc(initial(n.name))}</span>` : `<span class="pa sq">${svgIcon(n.kind)}</span>`;
    const rel = M.links.filter(l => l.from === nid || l.to === nid).sort((a, b) => (a.n || 99) - (b.n || 99));
    const g = d.graph, gn = g && n.node && g.nodes.find(x => x.id === n.node);
    const ge = gn ? g.edges.filter(e => e.from === gn.id || e.to === gn.id) : [];
    window.__ge = ge;
    let h = `<div class="dos">${av}<div><div class="eyebrow">${n.def ? '被告' : { person: '人物', org: '公司／組織', gov: '機關', account: '帳戶', wallet: '錢包', thing: '物件', place: '地點' }[n.kind] || '關係人'}</div><h3>${esc(n.name)}</h3></div></div>`;
    if (n.sub) h += `<p style="font-size:14.5px;color:var(--ink2)">${esc(n.sub)}</p>`;
    if (gn && gn.role) { REG.push(gn); h += `<p style="font-size:14.5px;margin-top:8px">${esc(gn.role)}${gn.q ? `<button class="ref" data-rf="${REG.length - 1}">原文</button>` : ''}</p>` }
    if (n.verdict) { REG.push(n.verdict.it); h += `<div class="res" style="margin-top:10px"><b>${M.us ? '起訴／現況' : '各審結果'}</b>${esc(n.verdict.text)}<button class="ref" data-rf="${REG.length - 1}">原文</button></div>` }
    if (rel.length) h += `<div class="eyebrow" style="margin:16px 0 4px">板上的關係（${rel.length}）</div><div class="rels">${rel.map(l => `<button data-bn="${l.n || ''}" data-bl="${l.i}">${l.n ? `<span class="stp" style="background:var(${SL[l.sl].v})">${l.n}</span>` : `<span class="stp" style="background:var(${SL[l.sl].v})">·</span>`}${l.from === nid ? '→ ' + esc(short(nm(M, l.to), 14)) : '← ' + esc(short(nm(M, l.from), 14))}　<span style="color:var(${SL[l.sl].v})">${esc(l.t)}</span></button>`).join('')}</div>`;
    if (ge.length) h += `<div class="eyebrow" style="margin:16px 0 4px">判決／起訴書整理的全部關係（${ge.length}）</div><div class="rels">${ge.slice(0, 30).map((e, i) => { const o = g.nodes.find(x => x.id === (e.from === gn.id ? e.to : e.from)); return `<button data-ge="${i}">${e.from === gn.id ? '→' : '←'} <b>${esc(short(o ? o.label : '', 14))}</b>　<span style="color:var(${SL[storyOf((e.rel || '') + (e.amount || ''))].v})">${esc(e.rel || '')}</span>${e.amount ? '・' + esc(e.amount) : ''}</button>` }).join('')}</div>`;
    h += photoCredit(ph);
    sheet(h);
    $$('#sheet [data-bn]').forEach(b => b.onclick = () => { const l = M.links[+b.dataset.bl]; l.n ? noteSheet(id, M, l.n) : linkSheet(id, M, l) });
    $$('#sheet [data-ge]').forEach(b => b.onclick = () => { const e = window.__ge[+b.dataset.ge]; REG.push(e); const a = g.nodes.find(x => x.id === e.from), z = g.nodes.find(x => x.id === e.to);
      sheet(`<div class="eyebrow">${SL[storyOf((e.rel || '') + (e.amount || ''))].t}</div><h3 style="margin-top:6px">${esc(short(a && a.label, 16))} → ${esc(short(z && z.label, 16))}</h3><div class="kv">${esc(e.rel || '')}${e.amount ? '・<b>' + esc(e.amount) + '</b>' : ''}${e.date ? '・' + esc(e.date) : ''}${e.law ? '<br>' + esc(e.law) : ''}</div><div class="quote">${esc(e.q)}</div>${e.zh ? `<p style="font-size:14px;color:var(--ink2)">中譯：${esc(e.zh)}</p>` : ''}<button class="lnk" data-rf="${REG.length - 1}">在原文中打開 ›</button>`) });
  }
  window.BOARD.noteSheet = noteSheet;
})();
