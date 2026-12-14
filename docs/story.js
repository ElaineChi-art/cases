/* 案件追蹤：檢調式關係圖（陣營分欄＋依時間編號的箭頭＋圈碼說明）、分階段時間軸、範本式案件摘要。
   資料來自 <case>.json 的 story（data_src/<case>_story.json，每項都有逐字比對過的原文引句）。 */
(function () {
  const CIRC = n => n >= 1 && n <= 20 ? String.fromCharCode(0x2460 + n - 1) : `(${n})`;
  const FONT = '"Songti TC","Noto Serif TC","Source Han Serif TC","PMingLiU",serif';
  const css = `
  .stw{margin:0 12px 6px;background:#fff;border-radius:12px;overflow:auto;-webkit-overflow-scrolling:touch;border:.5px solid var(--sep);position:relative}
  .stw svg{display:block}
  .stbar{display:flex;gap:8px;margin:0 16px 10px;flex-wrap:wrap}
  .stbar button{font-size:13.5px;font-weight:700;padding:7px 12px;border-radius:999px;background:var(--fill);color:var(--lab)}
  .stbar button.pri{background:var(--acc);color:#fff}
  .stnotes{margin:0 16px 12px;background:var(--card);border-radius:14px;padding:6px 14px}
  .stnotes .nt{display:grid;grid-template-columns:28px 1fr;gap:2px 8px;padding:10px 0;border-top:.5px solid var(--sep);text-align:left;width:100%}
  .stnotes .nt:first-child{border-top:0}
  .stnotes .nt b{font-size:20px;line-height:1.2;font-family:${FONT}}
  .stnotes .nt small{color:var(--lab2);font-weight:700;font-size:12.5px}
  .stnotes .nt span{font-size:14.5px;line-height:1.65}
  .stleg{margin:0 16px 10px;font-size:12.5px;color:var(--lab2);line-height:1.6}
  .stfull{position:fixed;inset:0;z-index:60;background:#fff;display:flex;flex-direction:column}
  .stfull .top{display:flex;align-items:center;gap:8px;padding:calc(env(safe-area-inset-top) + 6px) 12px 6px;border-bottom:.5px solid #ddd;color:#000}
  .stfull .top b{flex:1;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
  .stfull .top button{font-size:14px;font-weight:700;padding:7px 12px;border-radius:999px;background:#eee;color:#000}
  .stfull .cv{flex:1;overflow:hidden;touch-action:none}
  .stp-bar{display:flex;align-items:stretch;gap:8px;padding:8px 10px calc(env(safe-area-inset-bottom) + 8px);border-top:.5px solid #ddd;background:#fafafa;color:#000}
  .stp-bar button{flex:none;width:46px;border-radius:12px;background:#c62828;color:#fff;font-size:26px;font-weight:700;line-height:1}
  .stp-bar button:disabled{background:#ddd;color:#999}
  .stp-bar .cap{flex:1;font-size:14px;line-height:1.55;max-height:5.2em;overflow:auto;font-family:${FONT}}
  .stp-bar .cap small{color:#555;font-weight:700}
  .stc{margin:0 16px 12px;background:var(--card);border-radius:14px;padding:12px 14px}
  .stc .hd{display:flex;align-items:baseline;gap:8px;margin-bottom:8px}
  .stc .hd b{display:inline-flex;width:28px;height:28px;border-radius:50%;background:#c62828;color:#fff;font-size:15px;font-weight:800;align-items:center;justify-content:center;line-height:1}
  .stc .hd small{font-size:13px;font-weight:700;color:var(--lab2)}
  .stc .pr{display:grid;grid-template-columns:1fr 74px 1fr;align-items:center;gap:0;margin:6px 0}
  .stc .bx{border:1.2px solid #d5d8de;border-radius:12px;padding:8px 6px 7px;text-align:center;font-size:14px;font-weight:800;line-height:1.35;background:var(--card);box-shadow:0 1px 3px rgba(0,0,0,.07)}
  .stc .bx.def{border:2px solid #d32f2f}
  .stc .bx .av{display:flex;width:34px;height:34px;margin:2px auto 4px;border-radius:50%;align-items:center;justify-content:center}
  .stc .bx .av.sq{border-radius:9px}
  .stc .bx .av svg{width:22px;height:22px}
  .stc .bx small{display:block;font-weight:500;font-size:11.5px;color:var(--lab2);margin-top:2px}
  .stc .bx i{display:block;font-style:normal;font-size:10.5px;font-weight:800;margin-bottom:2px}
  .stc .bx em{display:inline-block;font-style:normal;font-size:10.5px;font-weight:800;color:#fff;background:#d32f2f;border-radius:999px;padding:0 6px;margin-bottom:2px}
  .stc .ar{position:relative;text-align:center;font-size:12px;font-weight:800;color:var(--lc,#c62828);line-height:1.3;padding:0 3px 12px}
  .stc .ar:after{content:'';position:absolute;left:4px;right:10px;bottom:4px;border-top:2.5px solid var(--lc,#c62828)}
  .stc .ar:before{content:'';position:absolute;right:2px;bottom:-1px;border-left:10px solid var(--lc,#c62828);border-top:6px solid transparent;border-bottom:6px solid transparent}
  .stc .ar.dash:after{border-top-style:dashed}
  .stc .ar.both span:before{content:'';position:absolute;left:0;bottom:-1px;border-right:10px solid var(--lc,#c62828);border-top:6px solid transparent;border-bottom:6px solid transparent}
  .stc p{font-size:15px;line-height:1.75;margin:10px 0 4px}
  .stc .acts{display:flex;gap:14px}
  .cast{margin:0 16px 12px;background:var(--card);border-radius:14px;padding:10px 14px}
  .cast h4{font-size:12.5px;color:#fff;margin:10px 0 6px;font-weight:800;display:inline-block;padding:3px 10px;border-radius:999px}
  .cast .cs{display:flex;flex-wrap:wrap;gap:6px}
  .cast .cs button{display:inline-flex;align-items:center;gap:6px;border:1.2px solid #d5d8de;border-radius:999px;padding:3px 10px 3px 3px;font-size:13px;font-weight:800;background:var(--card);color:var(--lab)}
  .cast .cs button.def{border:1.6px solid #d32f2f}
  .cast .cs button span{display:inline-flex;width:22px;height:22px;border-radius:50%;align-items:center;justify-content:center}
  .cast .cs button span svg{width:15px;height:15px}
  .stfull .tip{position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom) + 14px);transform:translateX(-50%);background:rgba(0,0,0,.72);color:#fff;font-size:12.5px;padding:6px 12px;border-radius:999px;pointer-events:none;white-space:nowrap}
  .doc{margin:0 16px 12px;background:var(--card);border-radius:14px;padding:16px 16px 8px}
  .doc .ttl{font-size:18px;font-weight:800;line-height:1.5;text-align:center;font-family:${FONT}}
  .doc .meta{font-size:12.5px;color:var(--lab2);text-align:center;margin:6px 0 2px}
  .doc h2{font-size:17px;font-weight:800;margin:18px 0 6px;font-family:${FONT}}
  .doc .intro{font-size:15px;line-height:1.85;margin:0 0 6px;text-indent:2em}
  .doc h4{font-size:15px;font-weight:800;margin:12px 0 2px;font-family:${FONT}}
  .doc p{font-size:15px;line-height:1.85;margin:0;text-indent:2em}
  .doc .ref{font-size:12px;color:var(--acc);font-weight:700;margin-left:4px;text-indent:0}
  .doc .fig{margin:14px -8px 6px;text-align:center}
  .doc .fig .cap{font-size:13px;font-weight:800;margin:6px 0 2px;font-family:${FONT}}
  .doc .fig .thumb{display:block;width:100%;border:.5px solid var(--sep);border-radius:10px;background:#fff;overflow:hidden}
  .doc .fig .thumb svg{width:100%;height:auto;display:block}
  .doc .fig small{color:var(--lab2);font-size:12px}
  .toc{display:flex;flex-wrap:nowrap;gap:6px;overflow-x:auto;margin:0 16px 10px;padding-bottom:2px;scrollbar-width:none}
  .toc button{flex:none;font-size:13px;font-weight:700;padding:6px 11px;border-radius:999px;background:var(--fill);color:var(--lab)}
  .ptl{margin:0 16px 12px}
  .ptl .ph{background:#e9e9ec;border:1px solid #444;color:#000;font-weight:800;font-size:15px;padding:5px 10px;margin:14px 0 8px;font-family:${FONT}}
  .ptl .it{display:grid;grid-template-columns:92px 18px 1fr;align-items:start;width:100%;text-align:left;min-height:34px}
  .ptl .it .d{font-size:12.5px;text-align:right;padding:3px 4px 0 0;color:var(--lab);font-weight:700;font-variant-numeric:tabular-nums;font-family:${FONT}}
  .ptl .it .ln{position:relative;align-self:stretch}
  .ptl .it .ln:before{content:'';position:absolute;left:8px;top:0;bottom:0;border-left:2.5px solid var(--lab)}
  .ptl .it .ln:after{content:'';position:absolute;left:3.5px;top:7px;width:11.5px;height:11.5px;border-radius:50%;background:var(--lab)}
  .ptl .it:first-of-type .ln:before{top:7px}
  .ptl .it .tx{font-size:14.5px;line-height:1.6;padding:2px 0 10px 4px;font-family:${FONT}}
  .ptl .it:active .tx{background:var(--fill)}
  .seg{background:linear-gradient(var(--fill),var(--fill)),var(--bg);box-shadow:0 -10px 0 8px var(--bg),0 6px 10px -6px rgba(0,0,0,.12)}
  .qk{margin:0 16px 12px;background:var(--card);border-radius:14px;padding:14px 16px 12px}
  .qk .lb{font-size:12px;font-weight:800;color:var(--acc);letter-spacing:.06em}
  .qk .one{font-size:16.5px;line-height:1.7;font-weight:700;margin:4px 0 10px;font-family:${FONT}}
  .qk .now{display:flex;gap:8px;align-items:flex-start;background:var(--fill);border-radius:10px;padding:8px 10px;font-size:14px;line-height:1.6}
  .qk .now b{flex:none;color:#c62828;font-size:12.5px;padding-top:1px}
  .qk .keys{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0 4px}
  .qk .keys button{text-align:left;border:.5px solid var(--sep);border-radius:10px;padding:7px 9px;background:var(--card)}
  .qk .keys .v{display:block;font-size:15px;font-weight:800;line-height:1.35;color:var(--lab);font-family:${FONT}}
  .qk .keys button:last-child:nth-child(odd){grid-column:1/-1}
  .qk tr.more{display:none}.qk.open tr.more{display:table-row}
  .qk .mbtn{display:block;width:100%;text-align:center;font-size:13.5px;font-weight:700;color:var(--acc);padding:9px 0 2px}
  .qk .keys .k{display:block;font-size:11.5px;color:var(--lab2);margin-top:2px}
  .qk table{width:100%;border-collapse:collapse;margin-top:8px;font-size:13.5px;line-height:1.5}
  .qk th{font-size:11.5px;color:var(--lab2);text-align:left;font-weight:700;padding:4px 4px;border-bottom:1px solid var(--lab)}
  .qk td{padding:7px 4px;border-bottom:.5px solid var(--sep);vertical-align:top}
  .qk td.n{font-weight:800;width:34%;font-family:${FONT}}
  .qk td.n small{display:block;font-weight:400;color:var(--lab2);font-size:11.5px;font-family:-apple-system,sans-serif}
  .qk tr{cursor:pointer}
  .idx{margin:0 16px 12px;background:var(--card);border-radius:14px;padding:10px 12px}
  .idx h3,.sh{font-size:17px;font-weight:800;margin:0 0 6px;font-family:${FONT}}
  .sh{margin:18px 16px 8px}
  .idx button{display:grid;grid-template-columns:70px 1fr;gap:8px;width:100%;text-align:left;padding:7px 0;border-top:.5px solid var(--sep);align-items:start}
  .idx button:first-of-type{border-top:0}
  .idx .dt{font-size:12px;font-weight:700;color:var(--lab2);font-variant-numeric:tabular-nums;padding-top:2px}
  .idx .hd{font-size:14px;line-height:1.55;font-weight:700}
  .lv{display:inline-block;font-size:11.5px;font-weight:800;padding:1px 7px;border-radius:5px;margin-right:6px;vertical-align:1px;color:#fff;background:#555}
  .lv.l1{background:#1d4ed8}.lv.l2{background:#7c3aed}.lv.l3{background:#b91c1c}.lv.lc{background:#0f766e}.lv.lp{background:#a16207}
  .fct{margin:0 16px 12px;background:var(--card);border-radius:14px;padding:6px 16px 10px}
  .fct h4{font-size:15px;font-weight:800;margin:10px 0 2px;font-family:${FONT}}
  .fct p{font-size:15px;line-height:1.85;margin:0;text-indent:2em;font-family:${FONT}}
  .fct .ref,.ins .ref,.qk .ref{font-size:12px;color:var(--acc);font-weight:700;margin-left:4px;text-indent:0}
  .ins{margin:0 16px 14px;background:var(--card);border-radius:14px;padding:12px 14px 10px;border-left:4px solid #555}
  .ins.l1{border-left-color:#1d4ed8}.ins.l2{border-left-color:#7c3aed}.ins.l3{border-left-color:#b91c1c}.ins.lc{border-left-color:#0f766e}.ins.lp{border-left-color:#a16207}
  .ins .top{font-size:12.5px;color:var(--lab2);font-weight:700}
  .ins .hd{font-size:16px;font-weight:800;line-height:1.55;margin:6px 0 2px;font-family:${FONT}}
  .ins .tt{font-size:12px;color:var(--lab2);line-height:1.5}
  .ins .what{font-size:14px;line-height:1.6;margin:8px 0 4px;color:var(--lab)}
  .ir{border-top:.5px solid var(--sep);padding:9px 0 6px}
  .ir .i{font-size:15px;font-weight:800;line-height:1.55;font-family:${FONT}}
  .ir .i:before{content:'爭點';font-size:11px;font-weight:800;color:#fff;background:#c62828;border-radius:4px;padding:1px 5px;margin-right:6px;vertical-align:2px;font-family:-apple-system,sans-serif}
  .ir .rw{display:grid;grid-template-columns:38px 1fr;gap:4px;margin-top:5px;font-size:14px;line-height:1.65}
  .ir .rw b{font-size:11.5px;color:var(--lab2);padding-top:2px}
  .ir .rw.c span{font-weight:800}
  .ins .res{background:var(--fill);border-radius:10px;padding:8px 10px;margin-top:6px;font-size:14px;line-height:1.65}
  .ins .res b{color:#c62828;font-size:12px;margin-right:6px}
  details.full{margin:0 0 12px}
  details.full summary{margin:6px 16px 10px;font-size:15px;font-weight:800;color:var(--acc);list-style:none;cursor:pointer}
  details.full summary::-webkit-details-marker{display:none}
  .fstrip{display:flex;gap:8px;overflow-x:auto;padding:6px 0 4px;scrollbar-width:none}
  .fstrip button{flex:none;width:118px;text-align:left;background:#fff;border:1px solid #d5d8de;border-radius:10px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.08)}
  .fstrip img{display:block;width:118px;height:78px;object-fit:cover;object-position:top}
  .fstrip span{display:block;font-size:11px;font-weight:800;color:#475569;padding:3px 7px}
  .figv{position:fixed;inset:0;z-index:300;background:#0b0f14;display:flex;flex-direction:column}
  .figv .fvtop{display:flex;align-items:center;justify-content:space-between;padding:calc(env(safe-area-inset-top) + 10px) 14px 10px;color:#fff;font-size:14px}
  .figv .fvtop button{color:#7fb0ff;font-size:16px;font-weight:700;flex:none;white-space:nowrap;margin-left:10px}
  .figv .fvimg{flex:1;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#fff;touch-action:none}
  .figv .fvimg img{max-width:100%;max-height:100%;transform-origin:0 0}
  .figv .fvcap{background:#11161d;color:#e5e7eb;padding:12px 16px calc(env(safe-area-inset-bottom) + 12px);font-size:14.5px;line-height:1.65;max-height:38vh;overflow:auto}
  .figv .quote{color:#cbd5e1;border-left-color:#475569}
  .qk .aka{font-size:11.5px;color:var(--lab2);line-height:1.55;margin-top:8px}
  @media (prefers-color-scheme:dark){.ptl .ph{background:#2c2c2e;color:#fff;border-color:#888}}
  `;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  /* ---------- 版面計算 ---------- */
  const LW = 300, GAP = 104, RH = 118, PAD = 22, TOP = 72;
  const SANS = '-apple-system,BlinkMacSystemFont,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif';
  const LANEC = ['#c62828', '#6a1b9a', '#1565c0', '#2e7d32', '#00838f', '#ef6c00'];
  const NODEC = { def: '#d32f2f', person: '#78909c', org: '#2e7d32', gov: '#5e35b1', account: '#00838f', wallet: '#00838f', place: '#8d6e63', thing: '#546e7a' };
  const NICON = {
    person: 'M0-7a5 5 0 1 0 0.01 0zM-9 9c0-6 4-8 9-8s9 2 9 8z',
    org: 'M-8 9V-6l8-4 8 4V9zM-4-2h3v3h-3zM1-2h3v3H1zM-4 4h3v3h-3zM1 4h3v3H1z',
    gov: 'M-9 9h18M-8 7h16M-6 6V-2M-2 6V-2M2 6V-2M6 6V-2M-9-3L0-9 9-3z',
    account: 'M-9-4L0-9 9-4zM-7-3v8M-2.5-3v8M2.5-3v8M7-3v8M-9 7h18',
    place: 'M0 9C-6 2-7-1-7-3a7 7 0 0 1 14 0c0 2-1 5-7 12zM0-6a3 3 0 1 0 .01 0z',
    thing: 'M-6-9h8l5 5V9H-6zM2-9v5h5',
    wallet: 'M-9-5h15a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H-9zM3 0h6v3H3z',
  };
  const LKIND = [[/未認定|起訴，/, null], [/賄|行賄|收受/, '#d32f2f'], [/圖利|容積|獎勵/, '#ef6c00'], [/萬|億|元|美元|\$|匯|款|捐|支付|資金|轉帳|洗錢|提領|支票|薪資|授權費|比特幣|挖幣/, '#2e7d32'], [/指示|交辦|指揮|指定|要求|准|核|命|央求|介紹|協調|風控/, '#1565c0'], [/掌控|控制|持股|成立|擁有|執行長|所有人|任職/, '#6a1b9a'], [/洩漏|翻拍|下載|上傳|刪除|電郵|開檔|連線|帳號/, '#ad1457'], [/轉運|出口|運往|下單|採購|禁售/, '#00838f'], [/販運|勞動|詐騙|被害/, '#b71c1c']];
  const linkColor = (l, ch) => { if (l.color) return l.color; const nt = ch && l.n && (ch.notes || []).find(z => z.n === l.n); if (nt && /賄款|賄賂|行賄/.test(nt.text || '') && /萬|億|元|捐|支票|款/.test(l.t || '')) return '#d32f2f'; for (const [re, c] of LKIND) if (c && re.test(l.t || '')) return c; return '#455a64' };
  const nodeColor = b => b.def ? NODEC.def : NODEC[b.kind] || NODEC.person;
  const nodeIcon = b => NICON[b.kind === 'land' ? 'place' : b.kind === 'doc' ? 'thing' : b.kind] || NICON.person;
  const tw = (s, fs) => { let w = 0; for (const ch of s) w += ch.charCodeAt(0) > 255 ? fs : fs * 0.56; return w };
  function wrap(s, fs, maxW) {
    const out = []; let cur = '';
    const toks = s.match(/[A-Za-z0-9.,\-'’“”()（）&\/+$%#:]+|\s+|./gu) || [];
    for (const t of toks) {
      if (tw(cur + t, fs) > maxW && cur.trim()) { out.push(cur.trim()); cur = t.trim() ? t : '' } else cur += t;
    }
    if (cur.trim()) out.push(cur.trim());
    for (let i = 1; i < out.length; i++) while (out[i] && /^[）)」』，、。；：！？]/.test(out[i])) { out[i - 1] += out[i][0]; out[i] = out[i].slice(1) }
    const o = out.filter(Boolean);
    for (let i = 0; i < o.length - 1; i++) while (/[（「『(]$/.test(o[i])) { o[i + 1] = o[i].slice(-1) + o[i + 1]; o[i] = o[i].slice(0, -1) }
    if (o.length > 1 && [...o[o.length - 1]].length === 1 && [...o[o.length - 2]].length > 3 && /[\u3400-\u9fff]$/.test(o[o.length - 2])) { const pv = [...o[o.length - 2]]; o[o.length - 1] = pv.pop() + o[o.length - 1]; o[o.length - 2] = pv.join('') }
    return o;
  }
  function layout(ch) {
    const B = {}, order = [];
    for (const b0 of ch.boxes) {
      const b = Object.assign({}, b0); B[b.id] = b; order.push(b);
      b.x0 = PAD + b.lane * (LW + GAP) + (b.x || 0) * LW; b.w = (b.w || 1) * LW; b.y0 = TOP + (b.row || 0) * RH;
      b.isParent = ch.boxes.some(x => x.parent === b.id);
      b.ln = b.lines.slice(); if (b.def) b.ln[0] = b.ln[0].replace(/^被告\s*/, '');
      b.nar = !b.isParent && b.w < 170; const inner = b.w - (b.isParent ? 20 : b.nar ? 14 : 62); b.tl = [];
      b.ln.forEach((l, i) => { const fs = i === 0 ? 15.5 : 12.5; wrap(l, fs, inner).forEach(t => b.tl.push([t, fs, i === 0])) });
      const th = b.tl.reduce((s, [, fs]) => s + fs * 1.42, 0);
      b.h = Math.max(b.rows ? b.rows * RH - 24 : 58, th + (b.def ? 36 : 22) + (b.nar ? 34 : 0));
      b.th = th;
    }
    for (const p of order.filter(b => b.isParent)) {
      const kids = order.filter(b => b.parent === p.id); const need = p.y0 + p.th + 26;
      const top = Math.min(...kids.map(k => k.y0));
      if (top < need) { const dy = need - top; kids.forEach(k => k.y0 += dy); }
      const bot = Math.max(...kids.map(k => k.y0 + k.h)) + 14; if (p.y0 + p.h < bot) p.h = bot - p.y0;
    }
    // 同一外框內的子框若重疊，往下推；外框長高後，同欄下方的框一起往下推
    for (const p of order.filter(b => b.isParent)) {
      const kids = order.filter(b => b.parent === p.id).sort((a, b) => a.y0 - b.y0);
      kids.forEach((k, i) => { for (const o of kids.slice(0, i)) if (k.x0 < o.x0 + o.w - 2 && o.x0 < k.x0 + k.w - 2 && k.y0 < o.y0 + o.h + 12) k.y0 = o.y0 + o.h + 12 });
      const bot = Math.max(...kids.map(k => k.y0 + k.h)) + 14; if (p.y0 + p.h < bot) p.h = bot - p.y0;
    }
    for (let ln = 0; ln < ch.lanes.length; ln++) {
      const tops = order.filter(b => b.lane === ln && !b.parent).sort((a, b) => a.y0 - b.y0);
      tops.forEach((b, i) => { for (const o of tops.slice(0, i)) if (b.x0 < o.x0 + o.w - 2 && o.x0 < b.x0 + b.w - 2 && b.y0 < o.y0 + o.h + 16) { const dy = o.y0 + o.h + 16 - b.y0; b.y0 += dy; order.filter(k => k.parent === b.id).forEach(k => k.y0 += dy) } });
    }
    for (const b of order) { b.x1 = b.x0 + b.w; b.y1 = b.y0 + b.h; b.cx = (b.x0 + b.x1) / 2; b.cy = (b.y0 + b.y1) / 2 }
    const W = PAD * 2 + ch.lanes.length * LW + (ch.lanes.length - 1) * GAP;
    const H = Math.max(...order.map(b => b.y1)) + 70;
    return { B, order, W, H };
  }
  function clip(b, px, py, qx, qy) { // 從 (px,py) 往 (qx,qy) 的射線與 b 邊框交點
    const dx = qx - px, dy = qy - py; let t = 1;
    if (dx) { const tx = dx > 0 ? (b.x1 - px) / dx : (b.x0 - px) / dx; if (tx > 0) t = Math.min(t, tx) }
    if (dy) { const ty = dy > 0 ? (b.y1 - py) / dy : (b.y0 - py) / dy; if (ty > 0) t = Math.min(t, ty) }
    return [px + dx * t, py + dy * t];
  }
  function route(a, b, k, n, l) {
    const off = (k - (n - 1) / 2) * 16 + (l.off || 0);
    const right = b.x0 >= a.x1 - 1 ? true : a.x0 >= b.x1 - 1 ? false : b.cx > a.cx;
    const down = b.cy > a.cy;
    const ay = l.ay != null ? a.y0 + l.ay * a.h : a.cy + off, by = l.by != null ? b.y0 + l.by * b.h : b.cy + off;
    const ax = l.ax != null ? a.x0 + l.ax * a.w : a.cx + off, bx = l.bx != null ? b.x0 + l.bx * b.w : b.cx + off;
    if (l.path === 'hv') { const sx = right ? a.x1 : a.x0; const tx = bx; return [[sx, ay], [tx, ay], [tx, down ? b.y0 : b.y1]] }
    if (l.path === 'vh') { const sy = down ? a.y1 : a.y0; return [[ax, sy], [ax, by], [right ? b.x0 : b.x1, by]] }
    if (l.path === 'hvh') { const sx = right ? a.x1 : a.x0, tx = right ? b.x0 : b.x1; const mx = l.mx != null ? l.mx : (right ? b.x0 - 16 : b.x1 + 16); return [[sx, ay], [mx, ay], [mx, by], [tx, by]] }
    const ov = [Math.max(a.y0, b.y0), Math.min(a.y1, b.y1)], oh = [Math.max(a.x0, b.x0), Math.min(a.x1, b.x1)];
    const inside = (p, c) => c.x0 <= p.x0 && p.x1 <= c.x1 && c.y0 <= p.y0 && p.y1 <= c.y1;
    if (!inside(a, b) && !inside(b, a)) {
      if (ov[1] - ov[0] > 18 && (a.x1 <= b.x0 || b.x1 <= a.x0)) { const y = l.ay != null ? ay : (ov[0] + ov[1]) / 2 + off; return a.x1 <= b.x0 ? [[a.x1, y], [b.x0, y]] : [[a.x0, y], [b.x1, y]] }
      if (oh[1] - oh[0] > 18 && (a.y1 <= b.y0 || b.y1 <= a.y0)) { const x = l.ax != null ? ax : (oh[0] + oh[1]) / 2 + off; return a.y1 <= b.y0 ? [[x, a.y1], [x, b.y0]] : [[x, a.y0], [x, b.y1]] }
    }
    const px = l.ax != null ? ax : a.cx, py = l.ay != null ? ay : a.cy + off, qx = l.bx != null ? bx : b.cx, qy = l.by != null ? by : b.cy + off;
    return [clip(a, px, py, qx, qy), clip(b, qx, qy, px, py)];
  }
  /* ---------- 畫圖（SVG 字串，可直接存成圖片） ---------- */
  function chartSVG(ch, opt = {}) {
    const { B, order, W, H } = layout(ch);
    const X = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family='${SANS}'>`;
    const HL = opt.hl, RED = '#c62828', d_US = !!opt.us;
    const act = new Set(); if (HL) ch.links.filter(l => l.n === HL).forEach(l => { act.add(l.from); act.add(l.to); [l.from, l.to].forEach(i => { const p = B[i] && B[i].parent; if (p) act.add('P:' + p) }) });
    const cols = [...new Set(ch.links.map(l => linkColor(l, ch)))];
    s += `<defs>${cols.map((c, i) => `<marker id="am${i}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${c}"/></marker>`).join('')}<marker id="ahr" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="15" markerHeight="15" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${RED}"/></marker><filter id="sh" x="-5%" y="-5%" width="110%" height="120%"><feDropShadow dx="0" dy="1.5" stdDeviation="2" flood-color="#000" flood-opacity=".10"/></filter></defs>`;
    const mkOf = c => 'am' + cols.indexOf(c);
    s += `<rect width="${W}" height="${H}" fill="#f6f7f9"/>`;
    ch.lanes.forEach((t, i) => {
      const x0 = PAD + i * (LW + GAP), cx = x0 + LW / 2, c = LANEC[i % LANEC.length];
      s += `<rect x="${x0 - 14}" y="14" width="${LW + 28}" height="${H - 64}" rx="18" fill="${c}" fill-opacity=".045"/>`;
      s += `<rect x="${x0 - 14}" y="14" width="${LW + 28}" height="40" rx="14" fill="${c}"/>`;
      s += `<text x="${cx}" y="40" text-anchor="middle" font-size="17" font-weight="800" fill="#fff" letter-spacing="1">${X(t)}</text>`;
    });
    const drawBox = b => {
      let r = '';
      const on = !HL || act.has(b.id), half = HL && b.isParent && act.has('P:' + b.id);
      r += `<g data-box="${X(b.id)}" style="cursor:pointer" ${on || half ? '' : 'opacity=".22"'}>`;
      const c = nodeColor(b);
      if (b.isParent) {
        const hh = b.th + 18;
        r += `<rect x="${b.x0}" y="${b.y0}" width="${b.w}" height="${b.h}" rx="14" fill="${c}" fill-opacity=".06" stroke="${c}" stroke-width="1.6"/>`;
        r += `<path d="M${b.x0} ${b.y0 + 14}a14 14 0 0 1 14-14h${b.w - 28}a14 14 0 0 1 14 14v${hh - 14}h-${b.w}z" fill="${c}"/>`;
        r += `<path d="${nodeIcon(b)}" transform="translate(${b.x0 + 18},${b.y0 + hh / 2}) scale(.8)" fill="none" stroke="#fff" stroke-width="1.7"/>`;
        let y = b.y0 + 9 + 15.5 * 1.05;
        for (const [t, fs, first] of b.tl) { r += `<text x="${b.cx + 8}" y="${y}" text-anchor="middle" font-size="${fs}" font-weight="${first ? 800 : 500}" fill="#fff" ${first ? '' : 'fill-opacity=".9"'}>${X(t)}</text>`; y += fs * 1.42 }
      } else {
        r += `<rect x="${b.x0}" y="${b.y0}" width="${b.w}" height="${b.h}" rx="12" fill="#fff" stroke="${b.def ? c : '#d5d8de'}" stroke-width="${b.def ? 2 : 1.2}" filter="url(#sh)"/>`;
        const ix = b.nar ? b.cx : b.x0 + 30, iy = b.nar ? b.y0 + 24 : b.cy;
        if (b.kind === 'person' || !b.kind) r += `<circle cx="${ix}" cy="${iy}" r="19" fill="${c}"/>`;
        else r += `<rect x="${ix - 18}" y="${iy - 18}" width="36" height="36" rx="9" fill="${c}"/>`;
        r += `<path d="${nodeIcon(b)}" transform="translate(${ix},${iy}) scale(1.05)" fill="${b.kind === 'person' || !b.kind ? '#fff' : 'none'}" stroke="#fff" stroke-width="${b.kind === 'person' || !b.kind ? 0 : 1.6}"/>`;
        const tx = b.nar ? b.cx : b.x0 + 58 + (b.w - 66) / 2;
        let y = b.cy - b.th / 2 + 13 + (b.def ? 11 : 0) + (b.nar ? 17 : 0);
        if (b.def) r += `<rect x="${tx - 19}" y="${y - 34}" width="38" height="17" rx="8.5" fill="${c}"/><text x="${tx}" y="${y - 21.5}" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">被告</text>`;
        for (const [t, fs, first] of b.tl) { r += `<text x="${tx}" y="${y}" text-anchor="middle" font-size="${fs}" font-weight="${first ? 800 : 400}" fill="${first ? '#111' : '#6b7280'}">${X(t)}</text>`; y += fs * 1.42 }
      }
      if (HL && act.has(b.id)) r += `<rect x="${b.x0 - 5}" y="${b.y0 - 5}" width="${b.w + 10}" height="${b.h + 10}" rx="16" fill="none" stroke="${RED}" stroke-width="4"/>`;
      return r + '</g>';
    };
    // 先畫外框（parent），再畫線，最後畫其他框（線不會被外框蓋住、但會被一般框擋住端點）
    order.filter(b => b.isParent).forEach(b => s += drawBox(b));
    const pairs = {}; ch.links.forEach(l => { const k = [l.from, l.to].sort().join('|'); (pairs[k] = pairs[k] || []).push(l) });
    let labels = ''; const placed = [];
    ch.links.forEach((l, idx) => {
      const a = B[l.from], b = B[l.to]; if (!a || !b) return;
      const grp = pairs[[l.from, l.to].sort().join('|')], k = grp.indexOf(l);
      const P = route(a, b, k, grp.length, l);
      const la = HL && l.n === HL, ld = HL && !la, lc = linkColor(l, ch), mk = la ? 'ahr' : mkOf(lc);
      s += `<path d="M${P.map(p => p.join(',')).join('L')}" fill="none" stroke="${la ? RED : lc}" stroke-width="${la ? 4 : 2.4}" stroke-linejoin="round" ${ld ? 'opacity=".15"' : ''} ${l.dash ? 'stroke-dasharray="8 6"' : ''} marker-end="url(#${mk})" ${l.both ? `marker-start="url(#${mk})"` : ''}/>`;
      l.__c = lc;
      const t = (l.n ? CIRC(l.n) : '') + (l.t || ''); if (!t) return;
      // 標籤放在：指定段 > 最長的水平段 > 最長段
      const segs = P.slice(1).map((q, i) => [P[i], q, Math.hypot(q[0] - P[i][0], q[1] - P[i][1]), Math.abs(q[1] - P[i][1]) < 1]);
      let sg = l.seg != null ? segs[l.seg] : null;
      if (!sg) { const hs = segs.filter(z => z[3] && z[2] > 40).sort((x, y) => y[2] - x[2]); sg = hs[0] || segs.slice().sort((x, y) => y[2] - x[2])[0] }
      const [p, q] = sg;
      const fp = l.lp != null ? l.lp : 0.5;
      const mx = p[0] + (q[0] - p[0]) * fp, my = p[1] + (q[1] - p[1]) * fp;
      const horiz = Math.abs(q[1] - p[1]) < 1, vert = Math.abs(q[0] - p[0]) < 1;
      const sl = Math.abs(q[0] - p[0]);
      const tt = horiz && sl < 56 && l.n ? CIRC(l.n) : t;
      const lines = wrap(tt, 13.5, l.lw || (horiz ? Math.max(60, sl - 14) : 140));
      const lw = Math.max(...lines.map(x => tw(x, 13.5))) + 8, lh = lines.length * 18 + 4;
      const place = (fp2, side) => {
        const x = p[0] + (q[0] - p[0]) * fp2, y = p[1] + (q[1] - p[1]) * fp2;
        let lx = x - lw / 2, ly = y - lh / 2;
        if (horiz) ly = side ? y + 3 : y - lh - 2; else if (vert) lx = side ? x - lw - 6 : x + 6;
        return [lx + (l.dx || 0), ly + (l.dy || 0)];
      };
      const hitN = (x, y) => {
        let c = 0; const r = [x + 3, y + 3, x + lw - 3, y + lh - 3];
        const ov = (a) => !(a[2] <= r[0] || r[2] <= a[0] || a[3] <= r[1] || r[3] <= a[1]);
        for (const b of order) { if (b.isParent) { if (ov([b.x0, b.y0, b.x1, b.y0 + b.th + 20])) c += 3; continue } if (ov([b.x0, b.y0, b.x1, b.y1])) c += 4 }
        for (const z of placed) if (ov(z)) c += 5;
        if (x < 2 || y < 52 || x + lw > W - 2) c += 6;
        return c;
      };
      const cands = [];
      const fps = l.lp != null ? [l.lp] : [fp, 0.35, 0.65, 0.25, 0.75, 0.15, 0.85];
      const pb = l.below != null ? l.below : (grp.length > 1 && k === grp.length - 1);
      const sides = horiz ? (pb ? [true, false] : [false, true]) : vert ? (l.left ? [true, false] : [false, true]) : [false];
      for (const f of fps) for (const sd of sides) cands.push(place(f, sd));
      let best = cands[0], bs = 1e9; for (const c of cands) { const v = hitN(c[0], c[1]); if (v < bs) { bs = v; best = c; if (!v) break } }
      const [lx, ly] = best; placed.push([lx, ly, lx + lw, ly + lh]);
      const la2 = HL && l.n === HL;
      const lcol = la2 ? RED : l.__c;
      labels += `<g data-n="${l.n || ''}" data-li="${idx}" style="cursor:pointer" ${HL && !la2 ? 'opacity=".15"' : ''}><rect x="${lx}" y="${ly}" width="${lw}" height="${lh}" rx="${Math.min(10, lh / 2)}" fill="#fff" stroke="${lcol}" stroke-width="1.3" ${l.dash ? 'stroke-dasharray="4 3"' : ''}/>` +
        lines.map((x, i) => `<text x="${lx + lw / 2}" y="${ly + 16 + i * 18}" text-anchor="middle" font-size="13.5" fill="${lcol}" font-weight="700">${X(x)}</text>`).join('') + '</g>';
    });
    order.filter(b => !b.isParent).forEach(b => s += drawBox(b));
    s += labels;
    { // 圖例（和金流圖同一套顏色）
      const used = [['#d32f2f', '賄賂'], ['#2e7d32', '金流'], ['#ef6c00', '圖利'], ['#1565c0', '指揮／交辦'], ['#6a1b9a', '控制／任職'], ['#ad1457', '洩漏／取得秘密'], ['#00838f', '採購／轉運'], ['#b71c1c', '詐騙／被害'], ['#455a64', '其他']].filter(([c]) => cols.includes(c));
      let x = PAD, y = H - 30;
      s += `<circle cx="${x + 7}" cy="${y - 4}" r="7" fill="${NODEC.def}"/><text x="${x + 19}" y="${y + 1}" font-size="13.5" fill="#374151">被告</text>`; x += 66;
      for (const [c, t] of used) { s += `<line x1="${x}" y1="${y - 4}" x2="${x + 26}" y2="${y - 4}" stroke="${c}" stroke-width="3"/><text x="${x + 32}" y="${y + 1}" font-size="13.5" fill="#374151">${t}</text>`; x += 44 + tw(t, 13.5) }
      s += `<line x1="${x}" y1="${y - 4}" x2="${x + 26}" y2="${y - 4}" stroke="#455a64" stroke-width="2.4" stroke-dasharray="6 4"/><text x="${x + 32}" y="${y + 1}" font-size="13.5" fill="#374151">未經法院認定</text>`;
    }
    return { svg: s + '</svg>', W, H, B };
  }
  /* ---------- 存成圖片 ---------- */
  async function savePNG(ch, name) {
    const { svg, W, H } = chartSVG(ch);
    const img = new Image(); const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url });
    const k = 2, cv = document.createElement('canvas'); cv.width = W * k; cv.height = H * k;
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    const file = new File([blob], name + '.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return } catch (e) { if (e.name === 'AbortError') return } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name + '.png'; document.body.appendChild(a); a.click(); a.remove();
  }
  /* ---------- 互動 ---------- */
  function openQ(id, it) { closeSheet(); go('read', { id, jid: it.jid, pos: it.pos >= 0 ? it.pos : 0 }) }
  function noteSheet(id, ch, n) {
    const x = (ch.notes || []).find(z => z.n === n); if (!x) return;
    const ls = ch.links.filter(l => l.n === n).map(l => { const B = Object.fromEntries(ch.boxes.map(b => [b.id, b])); return `${B[l.from].lines[0]} → ${B[l.to].lines[0]}${l.t ? '：' + l.t : ''}` });
    window.__sq = { id, it: x };
    sheet(`<h3><span style="font-family:${FONT};font-size:24px">${CIRC(n)}</span>　${esc(x.date || '')}</h3><p style="font-size:15.5px;line-height:1.75">${esc(x.text)}</p>
      ${ls.length ? `<div class="kv" style="font-size:13px;color:var(--lab2);line-height:1.6">${ls.map(esc).join('<br>')}</div>` : ''}
      <div class="quote">${esc(x.q)}</div><button class="lnk" data-sq="1">在原文中打開 ›</button>`);
  }
  function boxTap(id, ch, bid) {
    const b = ch.boxes.find(x => x.id === bid); if (!b) return;
    const d = C[id];
    if (b.node && d.graph && d.graph.nodes.some(n => n.id === b.node) && window.__nodeCard) return window.__nodeCard(id, b.node);
    const rel = ch.links.filter(l => l.from === bid || l.to === bid);
    const B = Object.fromEntries(ch.boxes.map(x => [x.id, x]));
    sheet(`<h3>${esc(b.lines[0])}</h3><p style="font-size:14.5px;line-height:1.6">${esc(b.lines.slice(1).join('；'))}</p>${rel.map(l => `<div style="padding:6px 0;border-top:.5px solid var(--sep);font-size:14px">${l.n ? CIRC(l.n) + ' ' : ''}${esc(B[l.from].lines[0])} → ${esc(B[l.to].lines[0])}${l.t ? '：' + esc(l.t) : ''}</div>`).join('')}`);
  }
  document.addEventListener('click', ev => { const t = ev.target.closest('[data-sq]'); if (t && window.__sq) openQ(window.__sq.id, window.__sq.it) });
  function bindChart(root, id, ch) {
    root.querySelectorAll('[data-n]').forEach(g => g.addEventListener('click', ev => { ev.stopPropagation(); const n = +g.dataset.n; if (n) noteSheet(id, ch, n) }));
    root.querySelectorAll('[data-box]').forEach(g => g.addEventListener('click', ev => { ev.stopPropagation(); boxTap(id, ch, g.dataset.box) }));
  }
  function fullscreen(id, ch, title, step) {
    const steps = [...new Set(ch.links.filter(l => l.n).map(l => l.n))].sort((a, b) => a - b);
    let cur = step || 0;
    const f = document.createElement('div'); f.className = 'stfull';
    f.innerHTML = `<div class="top"><b>${esc(title)}</b><button data-rot>轉向</button><button data-png>存圖</button><button data-x>關閉</button></div><div class="cv"></div>
      <div class="stp-bar"><button data-pv>‹</button><div class="cap" data-cap></div><button data-nx>›</button></div>`;
    document.body.appendChild(f);
    const cv = f.querySelector('.cv');
    const vw = cv.clientWidth, vh = cv.clientHeight;
    const NS = 'http://www.w3.org/2000/svg';
    const el = document.createElementNS(NS, 'svg'); el.setAttribute('width', vw); el.setAttribute('height', vh); el.style.display = 'block'; cv.appendChild(el);
    const g = document.createElementNS(NS, 'g'), inner = document.createElementNS(NS, 'g'); g.appendChild(inner); el.appendChild(g);
    let W = 0, H = 0, rot = false, first = true, LB = null, userRot = null;
    const z = d3.zoom().scaleExtent([0.1, 5]).on('zoom', e => g.setAttribute('transform', e.transform));
    d3.select(el).call(z);
    const toScr = (x, y) => rot ? [H - y, x] : [x, y];
    const fitBox = (x0, y0, x1, y1, maxK) => {
      const a = toScr(x0, y0), b = toScr(x1, y1);
      const X0 = Math.min(a[0], b[0]), X1 = Math.max(a[0], b[0]), Y0 = Math.min(a[1], b[1]), Y1 = Math.max(a[1], b[1]);
      const k = Math.min(maxK, vw / (X1 - X0), (vh - 10) / (Y1 - Y0));
      d3.select(el).transition().duration(first ? 0 : 450).call(z.transform, d3.zoomIdentity.translate((vw - (X1 - X0) * k) / 2 - X0 * k, (vh - (Y1 - Y0) * k) / 2 - Y0 * k).scale(k));
    };
    const draw = () => {
      const n = cur ? steps[cur - 1] : 0;
      const out = chartSVG(ch, { hl: n }); W = out.W; H = out.H; LB = out.B;
      rot = userRot != null ? userRot : (!n && vh > vw && W > H * 1.15);
      const tmp = document.createElement('div'); tmp.innerHTML = out.svg; const sv = tmp.firstChild;
      inner.innerHTML = ''; while (sv.childNodes.length) inner.appendChild(sv.childNodes[0]);
      inner.setAttribute('transform', rot ? `translate(${H},0) rotate(90)` : '');
      bindChart(inner, id, ch);
      const cap = f.querySelector('[data-cap]');
      if (!n) { cap.innerHTML = `<b>全案總覽</b>　共 ${steps.length} 步，按 › 從第一步開始一步一步看`; fitBox(0, 0, W, H, 9) }
      else {
        const x = (ch.notes || []).find(z => z.n === n) || {};
        cap.innerHTML = `<b style="color:#c62828;font-size:17px">${CIRC(n)}</b> <small>${esc(x.date || '')}</small>　${esc(x.text || '')}`;
        const ids = new Set(); ch.links.filter(l => l.n === n).forEach(l => { ids.add(l.from); ids.add(l.to) });
        const bs = [...ids].map(i => LB[i]).filter(Boolean);
        const x0 = Math.min(...bs.map(b => b.x0)) - 90, y0 = Math.min(...bs.map(b => b.y0)) - 40, x1 = Math.max(...bs.map(b => b.x1)) + 90, y1 = Math.max(...bs.map(b => b.y1)) + 40;
        fitBox(x0, y0, x1, y1, 1.25);
      }
      f.querySelector('[data-pv]').disabled = cur === 0; f.querySelector('[data-nx]').disabled = cur === steps.length;
      first = false;
    };
    draw();
    f.querySelector('[data-pv]').onclick = () => { if (cur > 0) { cur--; draw() } };
    f.querySelector('[data-nx]').onclick = () => { if (cur < steps.length) { cur++; draw() } };
    f.querySelector('[data-cap]').onclick = () => { const n = cur ? steps[cur - 1] : 0; if (n) noteSheet(id, ch, n) };
    f.querySelector('[data-rot]').onclick = () => { userRot = !rot; first = true; draw() };
    f.querySelector('[data-x]').onclick = () => f.remove();
    f.querySelector('[data-png]').onclick = () => savePNG(ch, title).catch(e => toast('存圖失敗：' + e.message));
    const onPop = () => { f.remove(); removeEventListener('popstate', onPop) }; addEventListener('popstate', onPop);
  }
  function inlineChart(wrapEl, id, ch, k) {
    const { svg, W, H } = chartSVG(ch);
    wrapEl.innerHTML = svg; const el = wrapEl.querySelector('svg');
    const fit = Math.min(1, (wrapEl.clientWidth - 2) / W);
    const kk = k || fit; el.setAttribute('width', W * kk); el.setAttribute('height', H * kk);
    if (kk <= fit + 0.001) { wrapEl.onclick = () => fullscreen(id, ch, ch.title || '關係圖') } else { wrapEl.onclick = null; bindChart(el, id, ch) }
    return { fit, kk };
  }
  function figView(id, f) {
    const o = document.createElement('div'); o.className = 'figv';
    o.innerHTML = `<div class="fvtop"><b>${esc(f.doc || '證據圖')}・第${f.page}頁</b><button data-fx>完成</button></div><div class="fvimg"><img src="${f.src}" alt=""></div><div class="fvcap">${esc(f.zh)}<div class="quote" style="margin:8px 0 4px">${esc(f.q)}</div><button class="lnk" data-fq>在原文中打開 ›</button></div>`;
    document.body.appendChild(o);
    const im = o.querySelector('img'), box = o.querySelector('.fvimg');
    const z = d3.zoom().scaleExtent([1, 6]).on('zoom', e => im.style.transform = `translate(${e.transform.x}px,${e.transform.y}px) scale(${e.transform.k})`); d3.select(box).call(z);
    o.querySelector('[data-fx]').onclick = () => o.remove();
    o.querySelector('[data-fq]').onclick = () => { o.remove(); openQ(id, f) };
  }
  const figStrip = (d, n) => { const F = ((d.story || {}).figs || []).filter(f => n == null || f.n === n); return F.length ? `<div class="fstrip">${F.map(f => `<button data-fig="${esc(f.id)}"><img src="${f.thumb}" alt="" loading="lazy"><span>第${f.page}頁</span></button>`).join('')}</div>` : '' };
  document.addEventListener('click', ev => { const b = ev.target.closest('[data-fig]'); if (!b) return; const cur = STACK[STACK.length - 1][1]; const d = C[cur && cur.id]; if (!d) return; const f = ((d.story || {}).figs || []).find(x => x.id === b.dataset.fig); if (f) figView(cur.id, f) });
  window.__story = { figStrip, figView, chartSVG, inlineChart, fullscreen, savePNG, linkColor, nodeColor, nodeIcon, openQ, CIRC };

  /* ---------- 關係圖分頁 ---------- */
  const prevGraph = TAB.graph, prevGraphA = TABA.graph;
  const short2 = s => (s || '').replace(/^被告\s*/, '');
  const avatar = (b, sm) => { const c = nodeColor(b), per = b.kind === 'person' || !b.kind; return sm ? `<span style="background:${c}"><svg viewBox="-12 -12 24 24"><path d="${nodeIcon(b)}" fill="${per ? '#fff' : 'none'}" stroke="#fff" stroke-width="${per ? 0 : 1.8}"/></svg></span>` : `<span class="av${per ? '' : ' sq'}" style="background:${c}"><svg viewBox="-12 -12 24 24"><path d="${nodeIcon(b)}" fill="${per ? '#fff' : 'none'}" stroke="#fff" stroke-width="${per ? 0 : 1.8}"/></svg></span>` };
  function stepCards(d, ch) {
    const B = Object.fromEntries(ch.boxes.map(b => [b.id, b]));
    const steps = [...new Set(ch.links.filter(l => l.n).map(l => l.n))].sort((a, b) => a - b);
    const bx = b => `<div class="bx${b.def ? ' def' : ''}" data-cb="${esc(b.id)}"><i style="color:${LANEC[b.lane % LANEC.length]}">${esc((ch.lanes[b.lane] || '').replace(/（.*$/, ''))}</i>${avatar(b)}${b.def ? '<em>被告</em><br>' : ''}${esc(b.lines[0].replace(/^被告\s*/, ''))}${b.lines[1] ? `<small>${esc(b.lines[1])}</small>` : ''}</div>`;
    return steps.map(n => { const x = (ch.notes || []).find(z => z.n === n) || {}; const ls = ch.links.filter(l => l.n === n);
      return `<div class="stc"><div class="hd"><b>${n}</b><small>${esc(x.date || '')}</small></div>
        ${ls.map(l => `<div class="pr">${bx(B[l.from])}<div class="ar${l.dash ? ' dash' : ''}${l.both ? ' both' : ''}" style="--lc:${linkColor(l, ch)}"><span>${esc(l.t || '')}</span></div>${bx(B[l.to])}</div>`).join('')}
        <p>${esc(x.text || '')}</p>${figStrip(d, n)}<div class="acts"><button class="lnk" data-sqn="${n}">原文 ›</button><button class="lnk" data-inmap="${n}">在全案圖中看這一步 ›</button></div></div>` }).join('');
  }
  TAB.graph = async (d, id) => {
    const ch = d.story && d.story.chart; if (!ch) return prevGraph(d, id);
    let mode = LS.get('stg2', 'steps');
    const head = `<div class="chips" id="stm" style="margin-top:2px"><button data-m="steps" class="${mode === 'steps' ? 'on' : ''}">案情步驟</button><button data-m="chart" class="${mode === 'chart' ? 'on' : ''}">全案關係圖</button><button data-m="focus" class="${mode === 'focus' ? 'on' : ''}">人物聚焦</button></div>`;
    if (mode === 'focus') return head + await prevGraph(d, id);
    const foot = `<div class="src">${d.type === 'us' ? '全部內容為起訴書指控，被告在經證明有罪前推定無罪。' : '依判決認定事實繪製；虛線為檢方主張而法院未認定或另有說明之關係。'}每則說明都已逐字比對原文。</div>`;
    if (mode === 'steps') {
      const B = ch.boxes; const inStep = new Set(ch.links.filter(l => l.n).flatMap(l => [l.from, l.to]));
      return head + `<div class="sub" style="padding-top:0">照循序圖的讀法：<b>一次只看一步</b>，誰（左）對誰（右）做了什麼（箭頭，顏色同金流圖：紅＝賄賂、綠＝金流、橘＝圖利、藍＝指揮）、什麼時候。紅框是被告，框上的彩色小字是他屬於哪一方。看完全部步驟，再看「全案關係圖」。</div>
        <div class="cast">${ch.lanes.map((t, i) => { const bs = B.filter(b => b.lane === i && inStep.has(b.id)); return bs.length ? `<h4 style="background:${LANEC[i % LANEC.length]}">${esc(t)}</h4><div class="cs">${bs.map(b => `<button class="${b.def ? 'def' : ''}" data-cb="${esc(b.id)}">${avatar(b, 1)}${esc(short2(b.lines[0].replace(/^被告\s*/, '')))}</button>`).join('')}</div>` : '' }).join('')}</div>
        <div class="stbar"><button class="pri" data-play>▶ 在全案圖上一步一步播放</button></div>
        ${stepCards(d, ch)}${foot}`;
    }
    return head + `<div class="sub" style="padding-top:0">一欄一個陣營，紅框是被告，線的顏色同金流圖，<b>圈碼 ①②③ 依時間先後</b>。<b>點圖即全螢幕</b>（直拿手機自動轉橫向），下方 ‹ › 可一步一步看，每一步會放大並以紅色標出。</div>
      <div class="stbar"><button class="pri" data-full>⤢ 全螢幕・逐步看</button><button data-zm="-1">－</button><button data-zm="1">＋</button><button data-png>存成圖片</button></div>
      <div class="stw" id="stw"></div>
      <div class="stleg">${esc(ch.legend || '')}</div>
      <div class="sec"><h2>圈碼說明（依時間先後）</h2></div>
      <div class="stnotes">${(ch.notes || []).map(x => `<button class="nt" data-nt="${x.n}"><b>${CIRC(x.n)}</b><div><small>${esc(x.date || '')}</small><br><span>${esc(x.text)}</span> <span class="lnk" style="font-size:12.5px">原文 ›</span></div></button>`).join('')}</div>${foot}`;
  };
  TABA.graph = (id) => {
    const d = C[id], ch = d.story && d.story.chart;
    $$('#stm button').forEach(b => b.onclick = () => { LS.set('stg2', b.dataset.m); render() });
    if (!ch) return prevGraphA && prevGraphA(id);
    const mode = LS.get('stg2', 'steps');
    if (mode === 'focus') return prevGraphA && prevGraphA(id);
    const title = ch.title || '關係圖';
    if (mode === 'steps') {
      $$('[data-cb]').forEach(b => b.onclick = () => boxTap(id, ch, b.dataset.cb));
      $$('[data-sqn]').forEach(b => b.onclick = () => openQ(id, ch.notes.find(z => z.n === +b.dataset.sqn)));
      const steps = [...new Set(ch.links.filter(l => l.n).map(l => l.n))].sort((a, b) => a - b);
      $$('[data-inmap]').forEach(b => b.onclick = () => fullscreen(id, ch, title, steps.indexOf(+b.dataset.inmap) + 1));
      $('[data-play]').onclick = () => fullscreen(id, ch, title, 1);
      return;
    }
    const wr = $('#stw'); let st = inlineChart(wr, id, ch, LS.get('stk_' + id, 0) || 0);
    $$('[data-zm]').forEach(b => b.onclick = () => { const k = Math.max(st.fit, Math.min(1.4, st.kk * (b.dataset.zm > 0 ? 1.35 : 1 / 1.35))); LS.set('stk_' + id, k); st = inlineChart(wr, id, ch, k) });
    $('[data-full]').onclick = () => fullscreen(id, ch, title);
    $('[data-png]').onclick = () => savePNG(ch, title).catch(e => toast('存圖失敗：' + e.message));
    $$('[data-nt]').forEach(b => b.onclick = () => { const x = ch.notes.find(z => z.n === +b.dataset.nt); openQ(id, x) });
  };

  /* ---------- 時間軸分頁 ---------- */
  const prevTime = TAB.time, prevTimeA = TABA.time;
  TAB.time = async (d, id) => {
    const tl = d.story && d.story.timeline; if (!tl || !tl.length) return prevTime(d, id);
    const mode = LS.get('stt', 'ph');
    const head = `<div class="chips" id="stt" style="margin-top:2px"><button data-m="ph" class="${mode === 'ph' ? 'on' : ''}">全案時間軸</button><button data-m="em" class="${mode === 'em' ? 'on' : ''}">事件矩陣（全部事件）</button></div>`;
    if (mode === 'em') return head + await prevTime(d, id);
    let k = 0; window.__tl = [];
    return head + `<div class="sub" style="padding-top:0">依階段排列，左邊是日期。點任一項看原文引句。</div><div class="ptl">${tl.map(p => `<div class="ph">${esc(p.t)}</div>${p.items.map(it => { window.__tl.push(it); return `<button class="it" data-ti="${k++}"><span class="d">${esc(it.d)}</span><span class="ln"></span><span class="tx">${esc(it.text)}</span></button>` }).join('')}`).join('')}</div>
      <div class="src">日期依${d.type === 'us' ? '起訴書與司法部新聞稿' : '判決'}原文；每項都已逐字比對原文。</div>`;
  };
  TABA.time = (id) => {
    $$('#stt button').forEach(b => b.onclick = () => { LS.set('stt', b.dataset.m); render() });
    const d = C[id]; if (!(d.story && d.story.timeline) || LS.get('stt', 'ph') === 'em') return prevTimeA && prevTimeA(id);
    $$('[data-ti]').forEach(b => b.onclick = () => { const it = window.__tl[+b.dataset.ti]; window.__sq = { id, it };
      sheet(`<h3>${esc(it.d)}</h3><p style="font-size:15.5px;line-height:1.7">${esc(it.text)}</p><div class="quote">${esc(it.q)}</div><button class="lnk" data-sq="1">在原文中打開 ›</button>`) });
  };

  /* ---------- 總覽（範本式案件摘要） ---------- */
  const prevSum = TAB.sum, prevSumA = TABA.sum;
  const LVC = lv => /一審|第一審/.test(lv) ? 'l1' : /二審|第二審|上訴/.test(lv) ? 'l2' : /三審|第三審|最高/.test(lv) ? 'l3' : /起訴|追加|替代/.test(lv) ? 'lc' : 'lp';
  const oldSum = (d, S, ref) => {
    const main = d.docs.find(x => x.jid === d.main) || d.docs[0] || {};
    const f1 = S.fig1_after != null ? S.fig1_after : 1, f2 = S.fig2_after != null ? S.fig2_after : 3;
    const fig = (n, what) => what === 'chart' && S.chart ? `<div class="fig"><div class="cap">圖${n}　${esc(S.chart.title || '涉案人員與實體關係圖')}</div><button class="thumb" data-figc>${chartSVG(S.chart).svg}</button><small>點圖放大（可存成圖片）</small></div>`
      : what === 'tl' && (S.timeline || []).length ? `<div class="fig"><div class="cap">圖${n}　全案時間軸</div><button class="lnk" data-tabgo="time" style="font-size:14px">打開全案時間軸（${S.timeline.reduce((s, p) => s + p.items.length, 0)} 個時間點）›</button></div>` : '';
    return `<div class="doc"><div class="ttl">${esc(S.title || '')}</div><div class="meta">${esc(main.court || '')} ${esc(main.no || '')}${d.type === 'us' ? '・起訴內容為指控，判決確定前推定無罪' : ''}</div>
      ${S.sections.map((s, i) => `<h2 id="sec${i}">${esc(s.h)}</h2>${s.intro ? `<p class="intro">${esc(s.intro)}</p>` : ''}${(s.items || []).map(it => `${it.h ? `<h4>${esc(it.h)}</h4>` : ''}<p>${esc(it.p)}${ref(it)}</p>`).join('')}${i === f1 ? fig('一', 'tl') : ''}${i === f2 ? fig('二', 'chart') : ''}`).join('')}
      </div>`;
  };
  const strip = (t, w) => esc((t || '').replace(new RegExp('^' + w + '[:：]\\s*'), ''));
  TAB.sum = async (d, id) => {
    const S = d.story; if (!S || !(S.sections || []).length) return prevSum(d, id);
    window.__ss = [];
    const reg = it => { window.__ss.push(it); return window.__ss.length - 1 };
    const ref = it => `<button class="ref" data-ss="${reg(it)}">原文›</button>`;
    const refQ = (o, k) => o[k] && o[k + 'jid'] ? ref({ q: o[k], jid: o[k + 'jid'], pos: o[k + 'pos'] }) : '';
    const Q = S.quick, I = S.instances || [], F = S.facts || [];
    if (!Q && !I.length) return `<div class="ladder">${stage(d)}</div>` + oldSum(d, S, ref);
    const us = d.type === 'us';
    let h = '';
    if (Q) h += `<div class="qk"><div class="lb">重點速覽</div><div class="one">${esc(Q.one || '')}</div>
      ${Q.now ? `<div class="now"><b>現況</b><span>${esc(Q.now)}${refQ(Q, 'q')}</span></div>` : ''}
      ${(Q.keys || []).length ? `<div class="keys">${Q.keys.map(k => `<button data-ss="${reg(k)}"><span class="v">${esc(k.v)}</span><span class="k">${esc(k.k)}</span></button>`).join('')}</div>` : ''}
      ${(Q.people || []).length ? `<table><tr><th>${us ? '被告／關係人' : '被告'}</th><th>${us ? '起訴／現況' : '各審結果'}</th></tr>${Q.people.map((p, i) => `<tr data-ss="${reg(p)}"${i >= 5 ? ' class="more"' : ''}><td class="n">${esc(p.name)}<small>${esc(p.role || '')}</small></td><td>${esc(p.result || '')}</td></tr>`).join('')}</table>${S.aka_src ? `<div class="aka">${esc(S.aka_src)}</div>` : ''}${Q.people.length > 5 ? `<button class="mbtn" data-qkm>顯示全部 ${Q.people.length} 位被告 ▾</button>` : ''}` : ''}
      </div>`;
    h += `<div class="ladder">${stage(d)}</div>`;
    if (I.length) h += `<div class="idx"><h3>${us ? '程序索引' : '歷審索引'}</h3>${I.map((x, i) => `<button data-ins="${i}"><span class="dt">${esc(x.date || '')}</span><span class="hd"><span class="lv ${LVC(x.lv)}">${esc(x.lv)}</span>${esc(x.head || x.title)}</span></button>`).join('')}</div>`;
    if (F.length) h += `<div class="sh">一、基本事實</div><div class="fct">${F.map(f => `<h4>${esc(f.h)}</h4><p>${esc(f.p)}${ref(f)}</p>`).join('')}</div>`;
    if (I.length) h += `<div class="sh">二、${us ? '各程序' : '各審級'}（IRAC）</div>` + I.map((x, i) => `<div class="ins ${LVC(x.lv)}" id="ins${i}">
      <div class="top"><span class="lv ${LVC(x.lv)}">${esc(x.lv)}</span>${esc(x.date || '')}</div>
      <div class="hd">${esc(x.head || '')}</div><div class="tt">${esc(x.title || '')}</div>
      ${x.what ? `<div class="what">${esc(x.what)}</div>` : ''}
      ${(x.irac || []).map(r => `<div class="ir"><div class="i">${strip(r.i, '爭點')}</div>
        <div class="rw"><b>規則</b><span>${strip(r.r, '規則')}</span></div>
        <div class="rw"><b>${us ? (/起訴/.test(x.lv) ? '指控' : '內容') : '涵攝'}</b><span>${strip(r.a, '涵攝')}</span></div>
        <div class="rw c"><b>結論</b><span>${strip(r.c, '結論')}${ref(r)}</span></div></div>`).join('')}
      ${x.result ? `<div class="res"><b>${us ? '結果' : '主文'}</b>${esc(x.result)}${refQ(x, 'rq')}</div>` : ''}
      </div>`).join('');
    if ((S.figs || []).length) h += `<div class="sh">${I.length ? '三' : '二'}、證據圖表（${S.figs.length} 張，取自${esc(S.figs[0].doc || '')}）</div><div class="fct" style="padding-top:8px">${figStrip(d)}<p style="text-indent:0;font-size:13.5px;color:var(--lab2)">點圖可放大縮放並看原文說明。美國政府作品，依法可公開使用。</p></div>`;
    h += `<details class="full"><summary>${(S.figs || []).length ? '四' : '三'}、完整案情敘述與圖表（點開）▾</summary>${oldSum(d, S, ref)}</details>`;
    return h + `<div class="src">${us ? '起訴內容為指控，判決確定前推定無罪。' : ''}每一段都附原文引句（按「原文›」核對），引句經程式逐字比對才收錄；各審級只引用該審裁判本身。最後檢查：${esc(d.checked || '')}</div>`;
  };
  TABA.sum = (id) => {
    const d = C[id]; if (!(d.story && (d.story.sections || []).length)) return prevSumA && prevSumA(id);
    $$('[data-ss]').forEach(b => b.onclick = () => openQ(id, window.__ss[+b.dataset.ss]));
    { const mb = $('[data-qkm]'); if (mb) mb.onclick = () => { const q = mb.closest('.qk'); q.classList.toggle('open'); mb.dataset.t = mb.dataset.t || mb.textContent; mb.textContent = q.classList.contains('open') ? '收合 ▴' : mb.dataset.t } }
    $$('[data-ins]').forEach(b => b.onclick = () => { const el = $('#ins' + b.dataset.ins); if (el) window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 150, behavior: 'smooth' }) });
    $$('#app [data-tabgo]').forEach(b => b.onclick = () => { STACK[STACK.length - 1][1] = { id, tab: b.dataset.tabgo }; render() });
    const fc = $('[data-figc]'); if (fc) fc.onclick = () => fullscreen(id, d.story.chart, d.story.chart.title || '關係圖');
  };
})();
