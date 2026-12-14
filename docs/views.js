/* 案件追蹤：專業檢視（依 UNODC《Criminal Intelligence Manual for Analysts》製圖文法）
   人＝圓形、組織＝方框（成員框在裡面）、金流必有箭頭並標金額日期、實線＝法院認定／文件明載、虛線＝檢方主張（未經法院認定）。
   版面不用力導向，改用 ELK 分層佈局（固定、不會飄），每條線、每個人都能點開看原文引句。 */
(function () {
  const ROLE = { '被告': '#d32f2f', '共犯（未起訴或另案）': '#ef6c00', '被害人': '#1565c0', '證人': '#6d6d72', '機關': '#5e35b1', '公司': '#2e7d32', '基金會': '#00838f', '其他': '#78909c' };
  const KIND = { bribe: ['賄賂', '#d32f2f'], benefit: ['圖利', '#ef6c00'], money: ['金流', '#2e7d32'], launder: ['洗錢', '#2e7d32'], command: ['指揮／交辦', '#1565c0'], control: ['控制／持股', '#6a1b9a'], position: ['職務', '#8e8e93'], employ: ['任職', '#8e8e93'], family: ['親屬', '#c2185b'], cooperate: ['共謀／合作', '#b8860b'], export: ['出口／轉運', '#00838f'], leak: ['洩漏／取得秘密', '#ad1457'], victim: ['被害', '#1565c0'], other: ['其他', '#78909c'] };
  const MONEY = new Set(['money', 'bribe', 'launder']);
  const MEMBER = ['position', 'employ', 'control'];
  const css = `
  .vw{margin:0 12px 10px;background:var(--card);border-radius:14px;overflow:hidden;position:relative}
  .vw svg{display:block;width:100%;touch-action:none}
  .vw .hint{position:absolute;right:10px;top:8px;font-size:11.5px;color:var(--lab2);background:color-mix(in srgb,var(--card) 85%,transparent);padding:3px 8px;border-radius:999px}
  .vleg{display:flex;flex-wrap:wrap;gap:4px 12px;margin:0 16px 8px;font-size:12px;color:var(--lab2);align-items:center}.vleg i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:4px;vertical-align:-1px}
  .vleg s{display:inline-block;width:22px;border-top:2px solid var(--lab2);margin-right:4px;vertical-align:3px;text-decoration:none}.vleg s.d{border-top-style:dashed}
  .chips{display:flex;gap:6px;flex-wrap:wrap;margin:0 16px 8px}.chips button{font-size:13px;font-weight:700;padding:6px 11px;border-radius:999px;background:var(--fill);color:var(--lab2)}.chips button.on{background:var(--lab);color:var(--card)}
  .brf{margin:0 16px 12px;background:var(--card);border-radius:14px;padding:14px 16px}
  .brf .one{font-size:17px;font-weight:700;line-height:1.55}
  .brf h3{font-size:13px;color:var(--lab2);margin:0 0 8px;font-weight:700;letter-spacing:.3px}
  .amt{display:grid;grid-template-columns:1fr auto;gap:2px 10px;padding:9px 0;border-top:.5px solid var(--sep)}.amt:first-of-type{border-top:0}.amt b{font-size:16px;font-weight:800;text-align:right;white-space:nowrap}.amt span{font-size:14px}.amt button{grid-column:1/3;text-align:left}
  .who{display:grid;grid-template-columns:34px 1fr;gap:4px 10px;padding:10px 0;border-top:.5px solid var(--sep)}.who:first-of-type{border-top:0}
  .who .av{width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:15px}
  .who .nm{font-weight:800;font-size:16px}.who .rl{font-size:13px;color:var(--lab2);line-height:1.5}.who .vd{grid-column:2;font-size:13.5px;line-height:1.6}.who .vd div{padding:2px 0}
  .iss{padding:9px 0;border-top:.5px solid var(--sep);font-size:14.5px;line-height:1.6}.iss:first-of-type{border-top:0}
  .tl{position:relative;padding-left:18px}.tl:before{content:'';position:absolute;left:5px;top:6px;bottom:6px;border-left:2px solid var(--sep)}
  .tl div{position:relative;padding:5px 0;font-size:14px;line-height:1.55}.tl div:before{content:'';position:absolute;left:-17px;top:11px;width:9px;height:9px;border-radius:50%;background:var(--acc)}.tl small{color:var(--lab2);font-weight:700;margin-right:6px}
  .em{overflow:auto;max-height:72svh;margin:0 12px 10px;background:var(--card);border-radius:14px}
  .em table{border-collapse:separate;border-spacing:0;width:100%}
  .em th{position:sticky;top:0;background:var(--card);z-index:2;font-size:11px;font-weight:700;padding:8px 0 6px;writing-mode:vertical-rl;text-orientation:upright;letter-spacing:-1px;height:64px;vertical-align:bottom;border-bottom:.5px solid var(--sep)}
  .em th.dt,.em th.tx{writing-mode:horizontal-tb;text-align:left;padding-left:8px;font-size:12px}
  .em td{border-bottom:.5px solid var(--sep);padding:0;vertical-align:middle}
  .em td.dt{font-size:11.5px;color:var(--lab2);white-space:nowrap;padding:6px 4px 6px 8px;font-weight:700}
  .em td.tx{font-size:13.5px;line-height:1.5;padding:6px 10px 6px 6px}
  .em td.ln{width:22px;min-width:22px;position:relative;height:34px}
  .em td.ln:before{content:'';position:absolute;left:50%;top:0;bottom:0;border-left:2px solid color-mix(in srgb,var(--c) 30%,transparent)}
  .em td.ln.on:after{content:'';position:absolute;left:50%;top:50%;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;background:var(--c);box-shadow:0 0 0 2px var(--card)}
  .em td.ln.br{background:linear-gradient(var(--sep),var(--sep)) center/100% 2px no-repeat}
  .em tr{cursor:pointer}.em tr:active td{background:var(--fill)}
  .mapw{margin:0 12px 10px;background:var(--card);border-radius:14px;overflow:hidden}
  .sheet .kv{font-size:13px;color:var(--lab2);margin:2px 0 8px}.sheet .tag{display:inline-block;font-size:11.5px;font-weight:800;padding:2px 8px;border-radius:999px;margin-right:6px;color:#fff}
  .sheet .rels button{display:block;width:100%;text-align:left;padding:8px 0;border-top:.5px solid var(--sep);font-size:14px}
  `;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const lib = {};
  const loadJS = u => lib[u] || (lib[u] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = no; document.head.appendChild(s) }));
  const ELK_URL = 'https://cdn.jsdelivr.net/npm/elkjs@0.9.3/lib/elk.bundled.js';
  const short = (s, n = 9) => { s = s || ''; const i = s.indexOf('（'); if (i > 0) s = s.slice(0, i); return s.length > n ? s.slice(0, n - 1) + '…' : s };
  const isUS = d => d.type === 'us';
  const statusOf = (d, e) => e.status || (isUS(d) ? '檢方主張' : '法院認定');
  const dashed = s => /主張|未認定|推測|OFAC|指控/.test(s || '');
  function enrich(d) {
    if (d._en) return d._en;
    const g = d.graph, N = new Map(g.nodes.map(n => [n.id, n]));
    const org = {};
    for (const n of g.nodes) if (n.org && N.has(n.org)) org[n.id] = n.org;
    for (const k of MEMBER) for (const e of g.edges) if (e.kind === k && !org[e.from] && N.has(e.to) && ['org', 'gov'].includes(N.get(e.to).type) && N.get(e.from).type !== 'org' && N.get(e.from).type !== 'gov') org[e.from] = e.to;
    const title = {}; for (const e of g.edges) if (e.kind === 'position' && org[e.from] === e.to && !title[e.from]) title[e.from] = e.rel;
    const key = new Set(g.nodes.filter(n => n.group === '被告' || String(n.group).startsWith('共犯')).map(n => n.id));
    return (d._en = { N, org, title, key });
  }
  function roleColor(n) { return ROLE[n.group] || (n.type === 'gov' ? ROLE['機關'] : n.type === 'org' ? ROLE['公司'] : ROLE['其他']) }
  const ICON = {
    person: 'M0-7a5 5 0 1 0 0.01 0zM-9 9c0-6 4-8 9-8s9 2 9 8z',
    org: 'M-8 9V-6l8-4 8 4V9zM-4-2h3v3h-3zM1-2h3v3H1zM-4 4h3v3h-3zM1 4h3v3H1z',
    gov: 'M-9 9h18M-8 7h16M-6 6V-2M-2 6V-2M2 6V-2M6 6V-2M-9-3L0-9 9-3z',
    account: 'M-9-4L0-9 9-4zM-7-3v8M-2.5-3v8M2.5-3v8M7-3v8M-9 7h18',
    wallet: 'M-9-5h15a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H-9zM3 0h6v3H3z',
    place: 'M0 9C-6 2-7-1-7-3a7 7 0 0 1 14 0c0 2-1 5-7 12zM0-6a3 3 0 1 0 .01 0z',
    thing: 'M-6-9h8l5 5V9H-6zM2-9v5h5',
    other: 'M-7-7h14v14h-14z',
  };
  const icon = t => ICON[t] || ICON[t === 'land' ? 'place' : t === 'doc' ? 'thing' : 'other'];

  /* ---------- 共用：點節點／點線 ---------- */
  function openSrc(id, it) { const d = C[id]; closeSheet(); go('read', { id, jid: it.jid || d.main, pos: it.pos >= 0 ? it.pos : 0 }) }
  function nodeCard(id, nid) {
    const d = C[id], g = d.graph, en = enrich(d), n = en.N.get(nid); if (!n) return;
    const rel = g.edges.filter(e => e.from === nid || e.to === nid);
    const cnt = (g.counts || []).filter(c => (c.defendants || []).includes(nid));
    window.__vc = { id, list: [n, ...rel, ...cnt] };
    sheet(`<h3>${esc(n.label || n.id)}</h3>
      <div class="kv"><span class="tag" style="background:${roleColor(n)}">${esc(n.group || n.type)}</span>${en.org[nid] ? '所屬：' + esc(short(en.N.get(en.org[nid]).label, 20)) : ''}${en.title[nid] ? '・' + esc(en.title[nid]) : ''}${n.country ? '・' + esc(n.country) : ''}</div>
      ${n.role ? `<p style="font-size:14.5px;line-height:1.6">${esc(n.role)}</p>` : ''}
      ${n.q ? `<div class="quote">${esc(n.q)}</div><button class="lnk" data-vs="0">看原文 ›</button>` : ''}
      ${cnt.length ? `<h4 style="margin:14px 0 4px;font-size:13px;color:var(--lab2)">${isUS(d) ? '起訴罪名' : '判決結果'}</h4>${cnt.map((c, i) => `<div style="font-size:14px;padding:4px 0">${esc(c.crime)}${c.sentence ? '：' + esc(c.sentence) : ''} <button class="lnk" data-vs="${1 + rel.length + i}">原文 ›</button></div>`).join('')}` : ''}
      ${rel.length ? `<h4 style="margin:14px 0 4px;font-size:13px;color:var(--lab2)">關係 ${rel.length} 條（點開看引句）</h4><div class="rels">${rel.map((e, i) => { const o = en.N.get(e.from === nid ? e.to : e.from); return `<button data-ve="${i + 1}"><b style="color:${(KIND[e.kind] || KIND.other)[1]}">${e.from === nid ? '→' : '←'} ${esc(e.rel)}</b>　${esc(short(o ? o.label : '', 14))}${e.amount ? '・' + esc(e.amount) : ''}${dashed(statusOf(d, e)) ? '<small style="color:var(--lab2)">（' + esc(statusOf(d, e)) + '）</small>' : ''}</button>` }).join('')}</div>` : ''}`);
  }
  window.__nodeCard = nodeCard;
  function edgeCard(id, e) {
    const d = C[id], en = enrich(d), a = en.N.get(e.from), b = en.N.get(e.to); window.__vc = { id, list: [e] };
    sheet(`<h3>${esc(short(a && a.label, 16))} → ${esc(short(b && b.label, 16))}</h3>
      <div class="kv"><span class="tag" style="background:${(KIND[e.kind] || KIND.other)[1]}">${esc((KIND[e.kind] || KIND.other)[0])}</span>${esc(e.rel)}${e.amount ? '・<b>' + esc(e.amount) + '</b>' : ''}${e.date ? '・' + esc(e.date) : ''}</div>
      <div class="kv">${dashed(statusOf(d, e)) ? '虛線：' : '實線：'}${esc(statusOf(d, e))}${e.law ? '・' + esc(e.law) : ''}</div>
      <div class="quote">${esc(e.q)}</div>${e.zh ? `<div style="font-size:14px;line-height:1.7;color:var(--lab2)">中譯：${esc(e.zh)}</div>` : ''}<button class="lnk" data-vs="0">在原文中打開 ›</button>`);
  }
  document.addEventListener('click', ev => {
    const t = ev.target.closest('[data-vs],[data-ve]'); if (!t || !window.__vc) return; const { id, list } = window.__vc;
    if (t.dataset.vs != null) openSrc(id, list[+t.dataset.vs]); else edgeCard(id, list[+t.dataset.ve]);
  });

  /* ---------- 版面：ELK ---------- */
  async function elkLayout(graph) { await loadJS(ELK_URL); const elk = new ELK(); return elk.layout(graph) }
  function textW(s, fs) { let w = 0; for (const ch of s) w += ch.charCodeAt(0) > 255 ? fs : fs * 0.56; return w }
  function drawSVG(wrap, L, nodesById, edges, opt) {
    const W = wrap.clientWidth || 360, GW = L.width + 20, GH = L.height + 20;
    const k0 = Math.max(opt.minK || 0, Math.min(1, W / GW)), H = Math.min(Math.max(GH * k0, 260), innerHeight * 0.72);
    const svg = d3.select(wrap).append('svg').attr('height', H).attr('viewBox', [0, 0, W, H]);
    const defs = svg.append('defs');
    for (const [k, [, c]] of Object.entries(KIND)) defs.append('marker').attr('id', 'a-' + k).attr('viewBox', '0 0 10 10').attr('refX', 9).attr('refY', 5).attr('markerUnits', 'userSpaceOnUse').attr('markerWidth', 10).attr('markerHeight', 10).attr('orient', 'auto-start-reverse').append('path').attr('d', 'M0 0L10 5L0 10z').attr('fill', c);
    const root = svg.append('g');
    const zoom = d3.zoom().scaleExtent([0.15, 4]).on('zoom', e => root.attr('transform', e.transform)); svg.call(zoom);
    zoom.transform(svg, d3.zoomIdentity.translate(GW * k0 < W ? (W - GW * k0) / 2 + 10 * k0 : 6, 10 * k0).scale(k0));
    const abs = {}; (function walk(n, x, y) { for (const c of n.children || []) { abs[c.id] = [x + c.x, y + c.y]; walk(c, x + c.x, y + c.y) } })(L, 0, 0);
    // 組織框
    const boxes = []; (function walk(n) { for (const c of n.children || []) { if (c.children && c.children.length) boxes.push(c); walk(c) } })(L);
    for (const b of boxes) { const [x, y] = abs[b.id]; const n = nodesById.get(b.id) || {}; const c = roleColor(n);
      const gb = root.append('g').attr('transform', `translate(${x},${y})`).style('cursor', 'pointer').on('click', () => opt.node(b.id));
      gb.append('rect').attr('width', b.width).attr('height', b.height).attr('rx', 10).attr('fill', `color-mix(in srgb, ${c} 6%, transparent)`).attr('stroke', c).attr('stroke-width', 1.4);
      gb.append('rect').attr('width', b.width).attr('height', 26).attr('rx', 10).attr('fill', c).attr('opacity', .92);
      gb.append('path').attr('d', icon(n.type)).attr('transform', 'translate(14,13) scale(.75)').attr('fill', 'none').attr('stroke', '#fff').attr('stroke-width', 1.6);
      gb.append('text').attr('x', 26).attr('y', 17.5).attr('fill', '#fff').attr('font-size', 12.5).attr('font-weight', 800).text(short(n.label || b.id, Math.floor((b.width - 34) / 12.5)));
    }
    // 線
    const eg = root.append('g');
    for (const e of L.edges || []) {
      const src = edges.get(e.id); if (!src || !e.sections) continue; const [ox, oy] = e.container && abs[e.container] ? abs[e.container] : [0, 0];
      const [lab, col] = KIND[src.kind] || KIND.other;
      for (const s of e.sections) {
        const pts = [s.startPoint, ...(s.bendPoints || []), s.endPoint].map(p => [p.x + ox, p.y + oy]);
        const path = d3.line().curve(d3.curveLinear)(pts);
        eg.append('path').attr('d', path).attr('fill', 'none').attr('stroke', col).attr('stroke-width', opt.width ? opt.width(src) : 1.8).attr('stroke-dasharray', dashed(opt.status(src)) ? '6 4' : null).attr('marker-end', `url(#a-${src.kind in KIND ? src.kind : 'other'})`).attr('opacity', .9);
        eg.append('path').attr('d', path).attr('fill', 'none').attr('stroke', 'transparent').attr('stroke-width', 16).style('cursor', 'pointer').on('click', () => opt.edge(src));
      }
      for (const lb of e.labels || []) { const x = lb.x + ox, y = lb.y + oy;
        const gl = eg.append('g').attr('transform', `translate(${x},${y})`).style('cursor', 'pointer').on('click', () => opt.edge(src));
        gl.append('rect').attr('width', lb.width).attr('height', lb.height).attr('rx', 4).attr('fill', 'var(--card)').attr('stroke', col).attr('stroke-width', .8);
        gl.append('text').attr('x', 4).attr('y', lb.height - 5).attr('font-size', 10.5).attr('font-weight', 700).attr('fill', col).text(lb.text);
      }
    }
    // 節點
    for (const [id, [x, y]] of Object.entries(abs)) {
      const ln = (function f(n) { for (const c of n.children || []) { if (c.id === id) return c; const r = f(c); if (r) return r } })(L);
      if (!ln || (ln.children && ln.children.length)) continue;
      const n = nodesById.get(id) || { id, label: id }; const c = roleColor(n);
      const g = root.append('g').attr('transform', `translate(${x},${y})`).style('cursor', 'pointer').on('click', () => opt.node(id));
      if (n.type === 'person') {
        g.append('circle').attr('cx', ln.width / 2).attr('cy', 17).attr('r', 16).attr('fill', c);
        g.append('path').attr('d', ICON.person).attr('transform', `translate(${ln.width / 2},18) scale(.95)`).attr('fill', '#fff');
        if (opt.final && opt.final.has(id)) g.append('circle').attr('cx', ln.width / 2).attr('cy', 17).attr('r', 19.5).attr('fill', 'none').attr('stroke', c).attr('stroke-width', 2);
        g.append('text').attr('x', ln.width / 2).attr('y', 47).attr('text-anchor', 'middle').attr('font-size', 12.5).attr('font-weight', 800).attr('fill', 'var(--lab)').text(short(n.label || id, 8));
        const sub = opt.sub ? opt.sub(id) : ''; if (sub) g.append('text').attr('x', ln.width / 2).attr('y', 60).attr('text-anchor', 'middle').attr('font-size', 10).attr('fill', 'var(--lab2)').text(short(sub, 10));
      } else {
        g.append('rect').attr('width', ln.width).attr('height', ln.height).attr('rx', n.type === 'gov' ? 2 : 8).attr('fill', 'var(--card)').attr('stroke', c).attr('stroke-width', opt.final && opt.final.has(id) ? 3 : 1.5).attr('stroke-dasharray', n.type === 'account' || n.type === 'wallet' ? '3 2' : null);
        g.append('path').attr('d', icon(n.type)).attr('transform', `translate(15,${ln.height / 2}) scale(.8)`).attr('fill', 'none').attr('stroke', c).attr('stroke-width', 1.6);
        g.append('text').attr('x', 28).attr('y', ln.height / 2 + 4.5).attr('font-size', 12).attr('font-weight', 700).attr('fill', 'var(--lab)').text(short(n.label || id, 14));
      }
    }
    return svg;
  }
  function elkNode(n, sub) {
    if (n.type === 'person') { const w = Math.max(76, textW(short(n.label, 8), 12.5) + 12); return { id: n.id, width: w, height: sub ? 64 : 52 } }
    const t = short(n.label, 14); return { id: n.id, width: Math.max(96, textW(t, 12) + 40), height: 34 };
  }
  const OPTS = (dir) => ({ 'elk.algorithm': 'layered', 'elk.direction': dir, 'elk.hierarchyHandling': 'INCLUDE_CHILDREN', 'elk.edgeRouting': 'ORTHOGONAL',
    'elk.layered.spacing.nodeNodeBetweenLayers': '46', 'elk.spacing.nodeNode': '22', 'elk.spacing.edgeNode': '14', 'elk.spacing.edgeEdge': '8', 'elk.spacing.edgeLabel': '3',
    'elk.edgeLabels.inline': 'false', 'elk.layered.edgeLabels.sideSelection': 'SMART_DOWN', 'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX', 'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES' });
  const elabel = (e, money) => { const t = money && e.amount ? (e.amount.length > 14 ? e.amount.slice(0, 13) + '…' : e.amount) : short(e.rel, 9); return [{ text: t, width: textW(t, 10.5) + 8, height: 16 }] };

  /* ---------- 關係圖：以人為中心的放射圖（UNODC：一張圖不超過 12 個節點，點人換中心） ---------- */
  const PRI = ['bribe', 'leak', 'launder', 'money', 'benefit', 'command', 'cooperate', 'export', 'control', 'victim', 'family', 'other', 'position', 'employ'];
  function degree(g) { const c = {}; g.edges.forEach(e => { c[e.from] = (c[e.from] || 0) + 1; c[e.to] = (c[e.to] || 0) + 1 }); return c }
  TAB.graph = async (d) => {
    if (!d.graph) return '<div class="empty">關係圖整理中</div>';
    const g = d.graph, en = enrich(d), deg = degree(g);
    const keys = [...en.key].filter(k => en.N.has(k)).sort((a, b) => (deg[b] || 0) - (deg[a] || 0));
    const top = keys.slice(0, 12);
    return `<div class="sub" style="padding-top:2px">依檢調製圖慣例：一次看一個人和他的直接關係。人＝圓形、公司與機關＝方框，實線＝${isUS(d) ? '文件明載' : '法院認定'}、虛線＝${isUS(d) ? '檢方指控' : '主張未經認定'}，箭頭是方向。<b>點旁邊的人＝換他當中心</b>，點中心的人看他的資料。</div>
    <div class="chips" id="vfc" style="flex-wrap:nowrap;overflow-x:auto;padding-bottom:4px">${top.map(k => `<button data-f="${esc(k)}" style="white-space:nowrap">${esc(short(en.N.get(k).label, 6))}</button>`).join('')}</div>
    <div class="vw" id="vw"></div>
    <div class="vleg" id="vk"></div>
    <div class="brf" id="vrl"></div>
    <div class="src">每條關係的引句都已逐字比對原文。點任一列看原文。</div>`;
  };
  TABA.graph = (id) => {
    const d = C[id]; if (!d.graph) return; const g = d.graph, en = enrich(d), deg = degree(g);
    const st = STACK[STACK.length - 1][1];
    const keys = [...en.key].filter(k => en.N.has(k)).sort((a, b) => (deg[b] || 0) - (deg[a] || 0));
    let F = st.focus && en.N.has(st.focus) ? st.focus : keys[0] || g.nodes[0].id;
    const draw = () => {
      st.focus = F;
      $$('#vfc button').forEach(b => { b.classList.toggle('on', b.dataset.f === F); b.onclick = () => { F = b.dataset.f; draw() } });
      const on = $('#vfc button.on'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' });
      // 依對象合併：同一對人只畫一條線
      const by = new Map();
      for (const e of g.edges) { if (e.from !== F && e.to !== F) continue; const o = e.from === F ? e.to : e.from; if (!en.N.has(o) || o === F) continue; (by.get(o) || by.set(o, []).get(o)).push(e) }
      let nb = [...by.entries()].map(([o, es]) => { es.sort((a, b) => PRI.indexOf(a.kind) - PRI.indexOf(b.kind)); return { o, es, k: es[0].kind } });
      nb.sort((a, b) => PRI.indexOf(a.k) - PRI.indexOf(b.k) || (deg[b.o] || 0) - (deg[a.o] || 0));
      const more = nb.length > 12 ? nb.length - 12 : 0; const shown = nb.slice(0, 12);
      shown.sort((a, b) => PRI.indexOf(a.k) - PRI.indexOf(b.k));
      const wrap = $('#vw'); wrap.innerHTML = '';
      const W = wrap.clientWidth || 360, n = shown.length;
      const rx = Math.min(W / 2 - 52, 150), ry = n > 6 ? Math.min(rx * 1.45, 210) : rx;
      const H = 2 * ry + 130, cx = W / 2, cy = ry + 62;
      const svg = d3.select(wrap).append('svg').attr('viewBox', [0, 0, W, H]).attr('height', H);
      const defs = svg.append('defs');
      for (const [k, [, c]] of Object.entries(KIND)) defs.append('marker').attr('id', 'r-' + k).attr('viewBox', '0 0 10 10').attr('refX', 10).attr('refY', 5).attr('markerWidth', 7).attr('markerHeight', 7).attr('orient', 'auto-start-reverse').append('path').attr('d', 'M0 0L10 5L0 10z').attr('fill', c);
      const P = {}; P[F] = [cx, cy];
      shown.forEach((x, i) => { const t = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(n, 1); P[x.o] = [cx + rx * Math.cos(t), cy + ry * Math.sin(t)] });
      const R = nid => (en.N.get(nid).type === 'person' ? 21 : 19);
      // 旁人之間的重要關係（淡線）
      const sideK = new Set(['bribe', 'money', 'launder', 'command', 'leak', 'cooperate']);
      for (const e of g.edges) if (e.from !== F && e.to !== F && P[e.from] && P[e.to] && sideK.has(e.kind)) {
        const [x1, y1] = P[e.from], [x2, y2] = P[e.to];
        svg.append('path').attr('d', `M${x1},${y1} Q${(x1 + x2) / 2 + (cx - (x1 + x2) / 2) * .35},${(y1 + y2) / 2 + (cy - (y1 + y2) / 2) * .35} ${x2},${y2}`).attr('fill', 'none').attr('stroke', (KIND[e.kind] || KIND.other)[1]).attr('stroke-width', 1).attr('opacity', .28).attr('stroke-dasharray', dashed(statusOf(d, e)) ? '4 3' : null);
      }
      // 中心到旁人的線
      for (const x of shown) {
        const e = x.es[0], [, col] = KIND[e.kind] || KIND.other; const [x2, y2] = P[x.o];
        const dx = x2 - cx, dy = y2 - cy, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
        const a = [cx + ux * (R(F) + 3), cy + uy * (R(F) + 3)], b = [x2 - ux * (R(x.o) + 4), y2 - uy * (R(x.o) + 4)];
        const out = x.es.some(z => z.from === F), inn = x.es.some(z => z.to === F);
        svg.append('line').attr('x1', a[0]).attr('y1', a[1]).attr('x2', b[0]).attr('y2', b[1]).attr('stroke', col).attr('stroke-width', x.es.length > 1 ? 2.6 : 1.8)
          .attr('stroke-dasharray', x.es.every(z => dashed(statusOf(d, z))) ? '6 4' : null).attr('marker-end', out ? `url(#r-${e.kind in KIND ? e.kind : 'other'})` : null).attr('marker-start', inn ? `url(#r-${e.kind in KIND ? e.kind : 'other'})` : null);
        svg.append('line').attr('x1', a[0]).attr('y1', a[1]).attr('x2', b[0]).attr('y2', b[1]).attr('stroke', 'transparent').attr('stroke-width', 18).style('cursor', 'pointer').on('click', () => relSheet(x));
      }
      const node = (nid, center) => {
        const nd = en.N.get(nid), c = roleColor(nd), [x, y] = P[nid], r = R(nid);
        const gg = svg.append('g').attr('transform', `translate(${x},${y})`).style('cursor', 'pointer').on('click', () => { if (center) nodeCard(id, nid); else { F = nid; draw() } });
        if (center) gg.append('circle').attr('r', r + 7).attr('fill', 'none').attr('stroke', c).attr('stroke-width', 2).attr('opacity', .35);
        if (nd.type === 'person') { gg.append('circle').attr('r', r).attr('fill', c); gg.append('path').attr('d', ICON.person).attr('transform', 'translate(0,1) scale(1.15)').attr('fill', '#fff') }
        else { gg.append('rect').attr('x', -r - 3).attr('y', -r + 2).attr('width', 2 * r + 6).attr('height', 2 * r - 4).attr('rx', nd.type === 'gov' ? 3 : 8).attr('fill', 'var(--card)').attr('stroke', c).attr('stroke-width', 2).attr('stroke-dasharray', nd.type === 'account' || nd.type === 'wallet' ? '3 2' : null);
          gg.append('path').attr('d', icon(nd.type)).attr('fill', 'none').attr('stroke', c).attr('stroke-width', 1.7).attr('transform', 'scale(1.05)') }
        const sub = en.title[nid] || (nd.group && !/其他/.test(nd.group) ? nd.group.replace('（未起訴或另案）', '') : '');
        const ty = r + 15;
        gg.append('text').attr('y', ty).attr('text-anchor', 'middle').attr('font-size', center ? 15 : 12.5).attr('font-weight', 800).attr('fill', 'var(--lab)').attr('paint-order', 'stroke').attr('stroke', 'var(--card)').attr('stroke-width', 4).text(short(nd.label, center ? 12 : 7));
        if (sub) gg.append('text').attr('y', ty + 13).attr('text-anchor', 'middle').attr('font-size', 10.5).attr('fill', 'var(--lab2)').attr('paint-order', 'stroke').attr('stroke', 'var(--card)').attr('stroke-width', 4).text(short(sub, 9));
        if (!center) { const x0 = shown.find(z => z.o === nid), e = x0.es[0], col = (KIND[e.kind] || KIND.other)[1];
          const t = (e.amount && MONEY.has(e.kind) ? short(e.amount, 9) : short(e.rel, 7)) + (x0.es.length > 1 ? ` +${x0.es.length - 1}` : '');
          const yy = y > cy ? ty + (sub ? 27 : 14) : -r - 9;
          gg.append('text').attr('y', yy).attr('text-anchor', 'middle').attr('font-size', 10.5).attr('font-weight', 800).attr('fill', col).attr('paint-order', 'stroke').attr('stroke', 'var(--card)').attr('stroke-width', 4).text(t) }
      };
      shown.forEach(x => node(x.o, false)); node(F, true);
      if (more) svg.append('text').attr('x', W - 10).attr('y', H - 8).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', 'var(--lab2)').text(`另有 ${more} 個關係人列在下方`);
      const ks = [...new Set(nb.map(x => x.k))];
      $('#vk').innerHTML = ['被告', '共犯（未起訴或另案）', '機關', '公司'].map(k => `<span><i style="background:${ROLE[k]}"></i>${k.replace('（未起訴或另案）', '')}</span>`).join('') + ks.map(k => `<span><s style="border-color:${(KIND[k] || KIND.other)[1]}"></s>${(KIND[k] || KIND.other)[0]}</span>`).join('') + `<span><s class="d"></s>未經認定</span>`;
      const nd = en.N.get(F);
      $('#vrl').innerHTML = `<h3>${esc(short(nd.label, 14))}的 ${nb.length} 個關係人（依重要性）</h3>` + nb.map((x, i) => { const o = en.N.get(x.o);
        return `<button class="iss" data-rl="${i}" style="display:block;width:100%;text-align:left"><b style="color:${(KIND[x.k] || KIND.other)[1]}">${esc((KIND[x.k] || KIND.other)[0])}</b>　${x.es.some(z => z.from === F) ? '→' : '←'} <b>${esc(short(o.label, 14))}</b>${x.es[0].amount ? '・' + esc(x.es[0].amount) : ''}<div style="font-size:13px;color:var(--lab2)">${esc(x.es.map(z => z.rel).filter((v, j, a) => a.indexOf(v) === j).slice(0, 4).join('、'))}${x.es.every(z => dashed(statusOf(d, z))) ? '（' + esc(statusOf(d, x.es[0])) + '）' : ''}</div></button>` }).join('');
      $$('#vrl [data-rl]').forEach(b => b.onclick = () => relSheet(nb[+b.dataset.rl]));
    };
    const relSheet = x => { if (x.es.length === 1) return edgeCard(id, x.es[0]); window.__vc = { id, list: [null, ...x.es] };
      const o = en.N.get(x.o); sheet(`<h3>${esc(short(en.N.get(F).label, 12))} ↔ ${esc(short(o.label, 12))}</h3><div class="kv">${x.es.length} 項關係，點開看原文引句</div><div class="rels">${x.es.map((e, i) => `<button data-ve="${i + 1}"><b style="color:${(KIND[e.kind] || KIND.other)[1]}">${e.from === F ? '→' : '←'} ${esc(e.rel)}</b>${e.amount ? '・' + esc(e.amount) : ''}${e.date ? '・' + esc(e.date) : ''}</button>`).join('')}</div><button class="lnk" data-refocus="${esc(x.o)}">以「${esc(short(o.label, 8))}」為中心 ›</button>`);
      const b = $('#sheet [data-refocus]'); if (b) b.onclick = () => { closeSheet(); F = x.o; draw() } };
    draw();
  };

  /* ---------- 金流圖 ---------- */
  function amountVal(s) {
    if (!s) return 0; const t = String(s).replace(/,/g, '');
    let m = t.match(/([\d.]+)\s*億/), v = 0; if (m) v += +m[1] * 1e8;
    m = t.match(/(?:億)?([\d.]+)\s*萬/); if (m) v += +m[1] * 1e4;
    if (!v) { m = t.match(/\$?\s*([\d.]+)\s*(billion|million|thousand)?/i); if (m) v = +m[1] * ({ billion: 1e9, million: 1e6, thousand: 1e3 }[(m[2] || '').toLowerCase()] || 1) }
    return v;
  }
  TAB.money = async (d) => `<div class="sub" style="padding-top:2px">只看錢：由左往右是錢流動的方向，線越粗金額越大，框線加粗的是錢最後停留的地方（依 UNODC 流向圖：誰拿到最多）。</div>
    <div class="vw" id="vw"><div class="hint">兩指縮放・拖曳</div></div>
    <div class="vleg"><span><i style="background:${KIND.bribe[1]}"></i>賄賂</span><span><i style="background:${KIND.money[1]}"></i>金流／洗錢</span><span><s></s>${isUS(d) ? '文件明載' : '法院認定'}</span><span><s class="d"></s>主張／指控</span></div><div class="brf" id="mft"></div>`;
  TABA.money = async (id) => {
    const d = C[id], g = d.graph, en = enrich(d);
    const E = g.edges.filter(e => MONEY.has(e.kind)); const wrap = $('#vw');
    if (!E.length) { wrap.innerHTML = '<div class="empty">這個案件的文件沒有明確的金流記載</div>'; return }
    const used = [...new Set(E.flatMap(e => [e.from, e.to]))];
    const out = new Set(E.map(e => e.from)); const final = new Set(used.filter(x => !out.has(x)));
    const vals = E.map(e => amountVal(e.amount)).filter(Boolean); const lo = Math.log10(Math.min(...vals, 1e9)), hi = Math.log10(Math.max(...vals, 1));
    const width = e => { const v = amountVal(e.amount); return v ? 1.5 + 5 * ((Math.log10(v) - lo) / Math.max(1, hi - lo)) : 1.6 };
    const em = new Map(E.map((e, i) => ['e' + i, e]));
    const G = { id: 'root', layoutOptions: Object.assign(OPTS('RIGHT'), { 'elk.layered.spacing.nodeNodeBetweenLayers': '70' }), children: used.map(x => elkNode(en.N.get(x) || { id: x, label: x }, '')), edges: E.map((e, i) => ({ id: 'e' + i, sources: [e.from], targets: [e.to], labels: elabel(e, true) })) };
    let L; try { L = await elkLayout(G) } catch (err) { wrap.insertAdjacentHTML('beforeend', `<div class="empty">版面計算失敗：${esc(err.message)}</div>`); return }
    drawSVG(wrap, L, en.N, em, { node: nid => nodeCard(id, nid), edge: e => edgeCard(id, e), status: e => statusOf(d, e), width, final, minK: .62 });
    const agg = {}; E.forEach(e => { const k = e.from + '>' + e.to; (agg[k] = agg[k] || { e, es: [], v: 0 }).es.push(e); agg[k].v += amountVal(e.amount) });
    const rows = Object.values(agg).sort((a, b) => b.v - a.v); window.__mf = { id, rows };
    $('#mft').innerHTML = `<h3>金流總表（${rows.length} 條，金額由大到小）</h3>` + rows.map((r, i) => `<button class="iss" data-mf="${i}" style="display:block;width:100%;text-align:left"><b style="color:${(KIND[r.e.kind] || KIND.other)[1]}">${esc((KIND[r.e.kind] || KIND.other)[0])}</b>　${esc(short(en.N.get(r.e.from).label, 10))} → ${esc(short(en.N.get(r.e.to).label, 10))}<div style="font-size:14px;font-weight:800">${esc(r.es.map(z => z.amount).filter(Boolean).slice(0, 3).join('、') || '金額未載')}${r.es.length > 1 ? `　<small style="color:var(--lab2)">共 ${r.es.length} 筆</small>` : ''}${dashed(statusOf(d, r.e)) ? `　<small style="color:var(--lab2)">（${esc(statusOf(d, r.e))}）</small>` : ''}</div></button>`).join('');
    $$('#mft [data-mf]').forEach(b => b.onclick = () => { const r = rows[+b.dataset.mf]; if (r.es.length === 1) return edgeCard(id, r.e); window.__vc = { id, list: [null, ...r.es] }; sheet(`<h3>${esc(short(en.N.get(r.e.from).label, 12))} → ${esc(short(en.N.get(r.e.to).label, 12))}</h3><div class="rels">${r.es.map((e, i) => `<button data-ve="${i + 1}"><b>${esc(e.rel)}</b>・${esc(e.amount || '')}${e.date ? '・' + esc(e.date) : ''}</button>`).join('')}</div>`) });
  };

  /* ---------- 時序圖（事件矩陣） ---------- */
  function dkey(s) {
    s = String(s || ''); let m = s.match(/民國\s*(\d{2,3})\s*年(?:\s*(\d{1,2})\s*月)?(?:\s*(\d{1,2})\s*日)?/) || s.match(/^(\d{2,3})年(?:(\d{1,2})月)?/);
    if (m) return (+m[1] + 1911) * 1e4 + (+(m[2] || 0)) * 100 + (+(m[3] || 0));
    m = s.match(/(\d{4})(?:[-./年](\d{1,2}))?(?:[-./月](\d{1,2}))?/); if (m) return +m[1] * 1e4 + (+(m[2] || 0)) * 100 + (+(m[3] || 0));
    return 99999999;
  }
  const dshow = (s) => { const k = dkey(s); if (k === 99999999) return s; const y = Math.floor(k / 1e4), mo = Math.floor(k / 100) % 100; return /民國|^\d{2,3}年/.test(s) ? `${y - 1911}${mo ? '.' + String(mo).padStart(2, '0') : ''}` : `${y}${mo ? '.' + String(mo).padStart(2, '0') : ''}` };
  TAB.time = async (d) => {
    if (!d.graph || !(d.graph.events || []).length) return '<div class="empty">時序整理中</div>';
    const only = LS.get('vtk', true);
    return `<div class="sub" style="padding-top:2px">事件矩陣（i2／UNODC event matrix）：一列一個事件、一欄一個人；同一列有多個點，代表這些人一起參與了這件事。點一列看原文。</div>
      <div class="chips" id="vtk"><button data-v="1" class="${only ? 'on' : ''}">只看被告參與的</button><button data-v="0" class="${only ? '' : 'on'}">全部事件</button></div><div class="em" id="em"></div>
      <div class="src">日期依${isUS(d) ? '起訴書' : '判決'}原文；${isUS(d) ? '' : '民國年以「年.月」表示。'}</div>`;
  };
  TABA.time = (id) => {
    const d = C[id], g = d.graph, en = enrich(d), only = LS.get('vtk', true);
    $$('#vtk button').forEach(b => b.onclick = () => { LS.set('vtk', b.dataset.v === '1'); render() });
    let ev = g.events.map((e, i) => ({ ...e, i, k: dkey(e.date) })); if (only) ev = ev.filter(e => (e.who || []).some(w => en.key.has(w)));
    ev.sort((a, b) => a.k - b.k || a.i - b.i);
    const cnt = {}; ev.forEach(e => (e.who || []).forEach(w => { if (en.N.has(w) && en.N.get(w).type === 'person') cnt[w] = (cnt[w] || 0) + 1 }));
    const cols = Object.keys(cnt).sort((a, b) => (en.key.has(b) - en.key.has(a)) || cnt[b] - cnt[a]).slice(0, 7);
    const col = w => roleColor(en.N.get(w));
    window.__ev = { id, ev };
    $('#em').innerHTML = `<table><thead><tr><th class="dt">時間</th>${cols.map(w => `<th style="color:${col(w)}">${esc(short(en.N.get(w).label, 4))}</th>`).join('')}<th class="tx">事件</th></tr></thead><tbody>${ev.map((e, r) => {
      const on = cols.map(w => (e.who || []).includes(w)); const f = on.indexOf(true), l = on.lastIndexOf(true);
      return `<tr data-er="${r}"><td class="dt">${esc(dshow(e.date))}</td>${cols.map((w, j) => `<td class="ln${on[j] ? ' on' : ''}${f >= 0 && j > f && j < l && !on[j] ? ' br' : ''}" style="--c:${col(w)}"></td>`).join('')}<td class="tx">${esc(e.text)}</td></tr>` }).join('')}</tbody></table>`;
    $$('#em tr[data-er]').forEach(tr => tr.onclick = () => { const e = ev[+tr.dataset.er]; window.__vc = { id, list: [e] };
      sheet(`<h3>${esc(dshow(e.date))}　${esc(e.text)}</h3><div class="kv">${(e.who || []).map(w => en.N.get(w)).filter(Boolean).map(n => `<span class="tag" style="background:${roleColor(n)}">${esc(short(n.label, 8))}</span>`).join('')}</div><div class="quote">${esc(e.q)}</div><button class="lnk" data-vs="0">在原文中打開 ›</button>`) });
  };

  /* ---------- 跨國地圖 ---------- */
  const GEO = { '台灣': [121, 23.7], '臺灣': [121, 23.7], '中國': [112, 33], '香港': [114.17, 22.3], '澳門': [113.54, 22.2], '美國': [-98, 38], '加州': [-119.5, 37], '新加坡': [103.8, 1.35], '馬來西亞': [102, 4], '柬埔寨': [104.9, 12.5], '泰國': [101, 15], '越南': [106, 16], '寮國': [103, 19], '緬甸': [96, 21], '印尼': [113, -1], '菲律賓': [122, 12], '日本': [138, 36], '韓國': [127.8, 36.3], '英國': [-2, 54], '帛琉': [134.5, 7.5], '阿聯': [54, 24], '杜拜': [55.3, 25.2], '開曼群島': [-81.2, 19.3], '英屬維京群島': [-64.6, 18.4], '澳洲': [134, -25], '加拿大': [-106, 56], '德國': [10, 51], '法國': [2, 46], '荷蘭': [5.3, 52.1], '瑞士': [8.2, 46.8], '俄羅斯': [90, 60], '印度': [79, 22], '東南亞': [106, 8] };
  function countryOf(n) {
    if (n.country) return n.country.split(/[、，,／/]/)[0].trim();
    const t = (n.label || '') + ' ' + (n.role || '');
    for (const k of Object.keys(GEO)) if (t.includes(k)) return k === '加州' ? '美國' : k === '臺灣' ? '台灣' : k;
    if (/Singapore/i.test(t)) return '新加坡'; if (/China|PRC/.test(t)) return '中國'; if (/Taiwan/i.test(t)) return '台灣'; if (/Cambodia/i.test(t)) return '柬埔寨'; if (/Japan/i.test(t)) return '日本'; if (/United States|U\.S\./.test(t)) return '美國';
    return null;
  }
  function hasMap(d) { if (!d.graph) return false; const cof = {}; d.graph.nodes.forEach(n => { const c = countryOf(n); if (c && GEO[c]) cof[n.id] = c }); return d.graph.edges.some(e => cof[e.from] && cof[e.to] && cof[e.from] !== cof[e.to]) }
  TAB.map = async (d) => `<div class="sub" style="padding-top:2px">跨國網絡：圓點是各國的人物與公司數，弧線是跨國關係（顏色同關係種類）。點圓點看那國有誰，點弧線看原文。國家依文件記載或人物說明判斷。</div><div class="mapw" id="mapw"></div><div class="vleg" id="vk"></div><div class="brf" id="mpl"></div>`;
  TABA.map = async (id) => {
    const d = C[id], g = d.graph, en = enrich(d), wrap = $('#mapw');
    const cof = {}; g.nodes.forEach(n => { const c = countryOf(n); if (c && GEO[c]) cof[n.id] = c });
    const byC = {}; Object.entries(cof).forEach(([nid, c]) => (byC[c] = byC[c] || []).push(nid));
    const pair = {}; g.edges.forEach(e => { const a = cof[e.from], b = cof[e.to]; if (a && b && a !== b) { const k = a + '→' + b; (pair[k] = pair[k] || []).push(e) } });
    await loadJS('https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js');
    const world = await (await fetch('https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json')).json();
    const land = topojson.feature(world, world.objects.countries);
    const W = wrap.clientWidth || 360, H = Math.round(W * 0.95);
    const pts = Object.keys(byC).map(c => GEO[c]);
    let lons = pts.map(p => p[0]); if (Math.max(...lons) - Math.min(...lons) > 180) lons = lons.map(x => x < 0 ? x + 360 : x);
    const mid = (Math.max(...lons) + Math.min(...lons)) / 2;
    const proj = d3.geoMercator().rotate([-mid, 0]).fitExtent([[60, 60], [W - 60, H - 40]], { type: 'MultiPoint', coordinates: pts });
    const path = d3.geoPath(proj);
    const svg = d3.select(wrap).append('svg').attr('viewBox', [0, 0, W, H]).attr('height', H);
    const root = svg.append('g'); const zoom = d3.zoom().scaleExtent([0.5, 8]).on('zoom', e => root.attr('transform', e.transform)); svg.call(zoom);
    root.append('path').attr('d', path(land)).attr('fill', 'var(--fill2)').attr('stroke', 'var(--card)').attr('stroke-width', .6);
    const defs = svg.append('defs'); for (const [k, [, c]] of Object.entries(KIND)) defs.append('marker').attr('id', 'm-' + k).attr('viewBox', '0 0 10 10').attr('refX', 8).attr('refY', 5).attr('markerWidth', 6).attr('markerHeight', 6).attr('orient', 'auto').append('path').attr('d', 'M0 0L10 5L0 10z').attr('fill', c);
    // 國家圓點：避免擠在一起（力導向只用來推開重疊，細線連回真實位置）
    const B = Object.entries(byC).map(([c, ids]) => { const [x, y] = proj(GEO[c]); return { c, ids, x0: x, y0: y, x, y, r: 9 + Math.min(12, ids.length * 1.2), lw: textW(c, 12) + 6 } });
    const sim = d3.forceSimulation(B).force('x', d3.forceX(b => b.x0).strength(.25)).force('y', d3.forceY(b => b.y0).strength(.25))
      .force('c', d3.forceCollide(b => Math.max(b.r + 4, b.lw / 2 + 2) + 6).strength(1)).stop();
    for (let i = 0; i < 300; i++) sim.tick();
    B.forEach(b => { b.x = Math.max(b.r + 4, Math.min(W - b.r - 4, b.x)); b.y = Math.max(b.r + 18, Math.min(H - b.r - 4, b.y)) });
    const at = {}; B.forEach(b => at[b.c] = [b.x, b.y]);
    const kinds = new Set();
    for (const [k, es] of Object.entries(pair)) { const [a, b] = k.split('→'); const p0 = at[a], p1 = at[b]; const kd = es.map(e => e.kind).sort((x, y) => es.filter(z => z.kind === y).length - es.filter(z => z.kind === x).length)[0]; kinds.add(kd);
      const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2, dx = p1[0] - p0[0], dy = p1[1] - p0[1], bend = 0.18;
      const dpath = `M${p0[0]},${p0[1]} Q${mx - dy * bend},${my + dx * bend} ${p1[0]},${p1[1]}`;
      root.append('path').attr('d', dpath).attr('fill', 'none').attr('stroke', (KIND[kd] || KIND.other)[1]).attr('stroke-width', Math.min(6, 1.4 + es.length * .5)).attr('opacity', .8);
      root.append('path').attr('d', dpath).attr('fill', 'none').attr('stroke', 'transparent').attr('stroke-width', 16).style('cursor', 'pointer').on('click', () => { window.__vc = { id, list: es };
        sheet(`<h3>${esc(a)} → ${esc(b)}</h3><div class="kv">${es.length} 條跨國關係</div><div class="rels">${es.map((e, i) => `<button data-ve="${i}"><b style="color:${(KIND[e.kind] || KIND.other)[1]}">${esc(e.rel)}</b>　${esc(short(en.N.get(e.from).label, 10))} → ${esc(short(en.N.get(e.to).label, 10))}${e.amount ? '・' + esc(e.amount) : ''}</button>`).join('')}</div>`) });
    }
    for (const b of B) { const { c, ids, r } = b; const hasKey = ids.some(i => en.key.has(i));
      if (Math.hypot(b.x - b.x0, b.y - b.y0) > 4) { root.append('line').attr('x1', b.x0).attr('y1', b.y0).attr('x2', b.x).attr('y2', b.y).attr('stroke', 'var(--lab2)').attr('stroke-width', .8); root.append('circle').attr('cx', b.x0).attr('cy', b.y0).attr('r', 2.2).attr('fill', 'var(--lab2)') }
      const gg = root.append('g').attr('transform', `translate(${b.x},${b.y})`).style('cursor', 'pointer').on('click', () => { window.__vc = { id, list: [] };
        sheet(`<h3>${esc(c)}</h3><div class="kv">${ids.length} 個人物／單位</div><div class="rels">${ids.map(i => `<button data-vn="${esc(i)}"><span class="tag" style="background:${roleColor(en.N.get(i))}">${esc(en.N.get(i).group || '')}</span>${esc(en.N.get(i).label)}</button>`).join('')}</div>`);
        $$('#sheet [data-vn]').forEach(x => x.onclick = () => nodeCard(id, x.dataset.vn)) });
      gg.append('circle').attr('r', r).attr('fill', hasKey ? ROLE['被告'] : 'var(--acc)').attr('stroke', 'var(--card)').attr('stroke-width', 2);
      gg.append('text').attr('y', 4).attr('text-anchor', 'middle').attr('font-size', 11).attr('font-weight', 800).attr('fill', '#fff').text(ids.length);
      gg.append('text').attr('y', -r - 4).attr('text-anchor', 'middle').attr('font-size', 12).attr('font-weight', 800).attr('fill', 'var(--lab)').attr('paint-order', 'stroke').attr('stroke', 'var(--card)').attr('stroke-width', 3.5).text(c);
    }
    $('#mpl').innerHTML = '<h3>各國人物</h3>' + B.slice().sort((a, b) => b.ids.length - a.ids.length).map(b => `<div class="iss"><b>${esc(b.c)}</b>（${b.ids.length}）　<span style="color:var(--lab2)">${esc(b.ids.slice(0, 6).map(i => short(en.N.get(i).label, 8)).join('、'))}${b.ids.length > 6 ? '…' : ''}</span></div>`).join('');
    $('#vk').innerHTML = [...kinds].map(k => `<span><i style="background:${(KIND[k] || KIND.other)[1]}"></i>${(KIND[k] || KIND.other)[0]}</span>`).join('') + `<span><i style="background:${ROLE['被告']}"></i>有被告的國家</span>`;
  };

  /* ---------- 總覽（案件摘要） ---------- */
  const oldSum = TAB.sum;
  TAB.sum = async (d, id) => {
    if (!d.graph || !d.graph.nodes.length) return oldSum(d, id);
    const g = d.graph, en = enrich(d), b = g.brief || {};
    const defs = g.nodes.filter(n => n.group === '被告');
    const cnt = n => (g.counts || []).filter(c => (c.defendants || []).includes(n.id));
    window.__vb = { id, list: [] }; const ref = it => { window.__vb.list.push(it); return `<button class="lnk" data-vb="${window.__vb.list.length - 1}">原文 ›</button>` };
    let keyEv = g.events.map((e, i) => ({ ...e, i, k: dkey(e.date) })).filter(e => (e.who || []).some(w => en.key.has(w))).sort((a, c) => a.k - c.k || a.i - c.i);
    if (keyEv.length > 8) { const s = []; for (let i = 0; i < 8; i++) s.push(keyEv[Math.round(i * (keyEv.length - 1) / 7)]); keyEv = s }
    const main = d.docs.find(x => x.jid === d.main) || d.docs[0] || {};
    return `<div class="brf"><div class="one">${esc(b.one || (defs.length ? defs.map(n => short(n.label, 10)).join('、') + ' 等人' : ''))}</div>
        <div style="font-size:13px;color:var(--lab2);margin-top:6px">${esc(main.court || '')} ${esc(main.no || '')}${isUS(d) ? '・起訴內容是檢方指控，判決確定前推定無罪' : ''}</div></div>
      <div class="ladder">${stage(d)}</div>
      ${(b.amounts || []).length ? `<div class="brf"><h3>金額</h3>${b.amounts.map(a => `<div class="amt"><span>${esc(a.label)}</span><b>${esc(a.value)}</b>${a.q ? ref(a) : ''}</div>`).join('')}</div>` : ''}
      <div class="brf"><h3>${isUS(d) ? '被告與起訴罪名' : '被告與判決結果'}（${defs.length} 人）</h3>${defs.map(n => { const cs = cnt(n); return `<div class="who"><div class="av" style="background:${roleColor(n)}">${esc((n.label || '?').slice(0, 1))}</div><div><div class="nm">${esc(short(n.label, 20))}</div><div class="rl">${esc(n.role || '')}</div></div>
          <div class="vd">${cs.map(c => `<div>• ${esc(c.crime)}${c.sentence ? '：<b>' + esc(c.sentence) + '</b>' : ''} ${ref(c)}</div>`).join('') || '<div style="color:var(--lab2)">—</div>'}<button class="lnk" data-who="${esc(n.id)}">在關係圖看他 ›</button></div></div>` }).join('')}</div>
      ${(b.issues || []).length ? `<div class="brf"><h3>${isUS(d) ? '起訴重點' : '爭點與法院見解'}</h3>${b.issues.map(x => `<div class="iss">${esc(x.text)} ${x.q ? ref(x) : ''}</div>`).join('')}</div>` : ''}
      ${keyEv.length ? `<div class="brf"><h3>關鍵時序</h3><div class="tl">${keyEv.map(e => `<div><small>${esc(dshow(e.date))}</small>${esc(e.text)}</div>`).join('')}</div><button class="lnk" data-tabgo="time">看完整事件矩陣 ›</button></div>` : ''}
      ${(b.sources || []).length ? `<div class="brf"><h3>資料來源</h3>${b.sources.map(s => `<div class="iss"><a href="${esc(s.url)}" target="_blank" rel="noopener" style="color:var(--acc)">${esc(s.title)}</a> <small style="color:var(--lab2)">${esc(s.date || '')}</small></div>`).join('')}</div>` : ''}
      <div class="src">所有內容只取自${isUS(d) ? '起訴書、法院文件與官方新聞稿' : '判決與裁定'}原文，每項都可點「原文」核對。不放個人照片：官方文件沒有公開照片，媒體照片有著作權，且涉及個資與無罪推定。最後檢查：${esc(d.checked || '')}</div>`;
  };
  const oldSumA = TABA.sum;
  TABA.sum = id => { oldSumA && oldSumA(id);
    $$('#app [data-vb]').forEach(b => b.onclick = () => openSrc(id, window.__vb.list[+b.dataset.vb]));
    $$('#app [data-tabgo]').forEach(b => b.onclick = () => { STACK[STACK.length - 1][1] = { id, tab: b.dataset.tabgo }; render() }); };

  /* ---------- 分頁 ---------- */
  const base = TABS.slice(); TABS.splice(0, TABS.length, ['sum', '總覽'], ['graph', '關係圖'], ['money', '金流'], ['time', '時序'], ['map', '地圖'], ['docs', '文件']);
  const oldCase = V.case;
  V.case = async (a) => { const d = await getCase(a.id); const keep = TABS.slice(); if (!hasMap(d)) TABS.splice(TABS.findIndex(x => x[0] === 'map'), 1); if (!(d.graph && d.graph.edges.some(e => MONEY.has(e.kind)))) { const i = TABS.findIndex(x => x[0] === 'money'); if (i >= 0) TABS.splice(i, 1) }
    try { return await oldCase(a) } finally { TABS.splice(0, TABS.length, ...keep) } };
})();
