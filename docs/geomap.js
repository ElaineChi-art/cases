/* 案件追蹤：動態地圖（照「案情步驟」依時間播放）
   做法參考調查報導與情資分析常見的「時間軸＋地圖」敘事：一次播一步、弧線由出發國畫到目的國、
   已發生的步驟留下淡色軌跡，最後顯示全案跨國網絡。國家依本案文件所載（chart.boxes[].geo）。 */
(function () {
  const ST = () => window.__story;
  const GEO = { '台灣': [121, 23.7], '中國': [112, 33], '香港': [114.17, 22.3], '美國': [-98, 38], '新加坡': [103.8, 1.35], '馬來西亞': [102, 4], '柬埔寨': [104.9, 12.5], '泰國': [101, 15], '越南': [106, 16], '寮國': [102.5, 19.5], '緬甸': [96, 21], '日本': [138, 36], '韓國': [127.8, 36.3], '英國': [-2, 54], '開曼群島': [-81.2, 19.3], '英屬維京群島': [-64.6, 18.4], '東南亞': [108, 6], '阿聯': [54, 24], '帛琉': [134.5, 7.5] };
  const ISO = { '台灣': 158, '中國': 156, '美國': 840, '日本': 392, '柬埔寨': 116, '寮國': 418, '泰國': 764, '越南': 704, '馬來西亞': 458, '緬甸': 104, '韓國': 410, '英國': 826, '印尼': 360, '菲律賓': 608 };
  const css = `
  .gm{margin:0 12px 10px;background:#eef2f6;border-radius:16px;overflow:hidden;position:relative}
  .gm svg{display:block;width:100%;touch-action:none}
  .gm .cnt{position:absolute;left:12px;top:10px;font-size:12px;font-weight:800;color:#334155;background:rgba(255,255,255,.88);padding:4px 10px;border-radius:999px;box-shadow:0 1px 3px rgba(0,0,0,.1)}
  .gmc{margin:0 12px 10px;background:var(--card);border-radius:16px;padding:12px 14px;box-shadow:0 1px 2px rgba(0,0,0,.04)}
  .gmc .row1{display:flex;align-items:center;gap:10px}
  .gmc .nb{flex:none;display:inline-flex;width:30px;height:30px;border-radius:50%;background:#c62828;color:#fff;font-weight:800;font-size:15px;align-items:center;justify-content:center}
  .gmc .dt{font-size:13px;font-weight:800;color:var(--lab2)}
  .gmc .fl{font-size:15px;font-weight:800;line-height:1.5;margin:8px 0 2px}
  .gmc .fl span{font-weight:700}
  .gmc p{font-size:14.5px;line-height:1.7;margin:4px 0 2px;min-height:3.4em}
  .gmb{display:flex;align-items:center;gap:8px;margin:0 12px 10px}
  .gmb button{flex:none;width:42px;height:42px;border-radius:50%;background:var(--card);font-size:17px;font-weight:800;color:var(--lab);box-shadow:0 1px 3px rgba(0,0,0,.12)}
  .gmb button.pl{width:52px;height:52px;background:#111;color:#fff;font-size:19px}
  .gmb input{flex:1;accent-color:#c62828}
  .gmk{margin:0 12px 12px;background:var(--card);border-radius:16px;padding:6px 14px}
  .gmk h3{font-size:15px;font-weight:800;margin:8px 0 4px}
  .gmk .ct{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;padding:9px 0;border-top:.5px solid var(--sep);align-items:start;width:100%;text-align:left}
  .gmk .ct:first-of-type{border-top:0}
  .gmk .ct b{font-size:15px}
  .gmk .ct .ppl{font-size:13px;color:var(--lab2);line-height:1.55}
  .gmk .ct .sx{grid-column:2;display:flex;flex-wrap:wrap;gap:4px;margin-top:3px}
  .gmk .ct .sx i{font-style:normal;font-size:11px;font-weight:800;color:#fff;border-radius:999px;padding:1px 7px}
  @keyframes gmdash{to{stroke-dashoffset:0}}
  @keyframes gmpulse{0%{r:8;opacity:.9}100%{r:34;opacity:0}}
  .gm .pulse{animation:gmpulse 1.6s ease-out infinite}
  @media (prefers-color-scheme:dark){.gm{background:#1b2430}}
  `;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const lib = {};
  const loadJS = u => lib[u] || (lib[u] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = no; document.head.appendChild(s) }));
  let world = null;
  async function getWorld() {
    if (world) return world;
    await loadJS('https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js');
    const w = await (await fetch('https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json')).json();
    return (world = topojson.feature(w, w.objects.countries));
  }
  const usable = ch => ch && ch.boxes.some(b => b.geo) && ch.links.some(l => l.n);
  function model(d) {
    const ch = d.story.chart, B = Object.fromEntries(ch.boxes.map(b => [b.id, b]));
    const geoOf = id => { let b = B[id]; while (b && !b.geo && b.parent) b = B[b.parent]; return b && b.geo && GEO[b.geo] ? b.geo : null };
    const nm = b => b.lines[0].replace(/^被告\s*/, '');
    const nums = [...new Set(ch.links.filter(l => l.n).map(l => l.n))].sort((a, b) => a - b);
    const steps = nums.map(n => {
      const ls = ch.links.filter(l => l.n === n), note = (ch.notes || []).find(z => z.n === n) || {};
      return { n, note, ls: ls.map(l => ({ l, a: geoOf(l.from), b: geoOf(l.to), fa: nm(B[l.from]), fb: nm(B[l.to]), col: ST().linkColor(l, ch) })) };
    });
    const cs = {}; ch.boxes.forEach(b => { const g = geoOf(b.id); if (!g || ch.boxes.some(x => x.parent === b.id)) return; (cs[g] = cs[g] || { ppl: [], def: false, steps: new Set() }).ppl.push(nm(b)); if (b.def) cs[g].def = true });
    steps.forEach(s => s.ls.forEach(x => { if (x.a) cs[x.a] && cs[x.a].steps.add(s.n); if (x.b) cs[x.b] && cs[x.b].steps.add(s.n) }));
    return { ch, steps, cs };
  }

  const prevMap = TAB.map, prevMapA = TABA.map;
  TAB.map = async (d, id) => {
    if (!(d.story && usable(d.story.chart))) return prevMap(d, id);
    return `<div class="sub" style="padding-top:2px">按 ▶ 依時間播放：每一步從哪國到哪國、做了什麼。拉到最右看全案跨國網絡；點國家看當地關係人。</div>
      <div class="gm" id="gm"><div class="cnt" id="gmn"></div></div>
      <div class="gmb"><button data-g="-1" aria-label="上一步">‹</button><button class="pl" data-gp aria-label="播放">▶</button><button data-g="1" aria-label="下一步">›</button><input type="range" id="gmr" min="0" value="0"></div>
      <div class="gmc" id="gmc"></div>
      <div class="gmk" id="gmk"></div>
      <div class="src">${d.type === 'us' ? '全部內容為起訴書指控，被告在經證明有罪前推定無罪。' : '依判決認定事實繪製。'}每則說明都已逐字比對原文。</div>`;
  };
  TABA.map = async (id) => {
    const d = C[id]; if (!(d.story && usable(d.story.chart))) return prevMapA && prevMapA(id);
    const M = model(d), land = await getWorld(), wrap = $('#gm');
    const used = Object.keys(M.cs), pts = used.map(c => GEO[c]);
    const W = wrap.clientWidth || 360, H = Math.round(W * 0.78);
    let lons = pts.map(p => p[0]); const wrapLon = Math.max(...lons) - Math.min(...lons) > 180;
    if (wrapLon) lons = lons.map(x => x < 0 ? x + 360 : x);
    const mid = (Math.max(...lons) + Math.min(...lons)) / 2;
    const la = pts.map(p => p[1]), lo0 = Math.min(...lons), lo1 = Math.max(...lons), la0 = Math.min(...la), la1 = Math.max(...la);
    const sx = Math.max(45, (lo1 - lo0) * 1.25), sy = Math.max(28, (la1 - la0) * 1.3), cxl = (lo0 + lo1) / 2, cyl = (la0 + la1) / 2;
    const box = [[cxl - sx / 2, cyl - sy / 2], [cxl + sx / 2, cyl + sy / 2], [cxl - sx / 2, cyl + sy / 2], [cxl + sx / 2, cyl - sy / 2]].map(([x, y]) => [x > 180 ? x - 360 : x, Math.max(-75, Math.min(80, y))]);
    const proj = d3.geoNaturalEarth1().rotate([-mid, 0]).fitExtent([[30, 40], [W - 30, H - 20]], { type: 'MultiPoint', coordinates: box });
    const path = d3.geoPath(proj);
    const svg = d3.select(wrap).append('svg').attr('viewBox', [0, 0, W, H]).attr('height', H);
    const root = svg.append('g');
    svg.call(d3.zoom().scaleExtent([0.6, 8]).on('zoom', e => root.attr('transform', e.transform)));
    const isoUsed = new Set(used.map(c => ISO[c]).filter(Boolean));
    root.append('g').selectAll('path').data(land.features).join('path').attr('d', path)
      .attr('fill', f => isoUsed.has(+f.id) ? '#fde2e1' : '#d9dee5').attr('stroke', '#fff').attr('stroke-width', .7);
    // 國家點位（重疊時推開）
    const P = used.map(c => { const [x, y] = proj(GEO[c]); return { c, x0: x, y0: y, x, y } });
    const sim = d3.forceSimulation(P).force('x', d3.forceX(p => p.x0).strength(.3)).force('y', d3.forceY(p => p.y0).strength(.3)).force('c', d3.forceCollide(27)).stop();
    for (let i = 0; i < 200; i++) sim.tick();
    P.forEach(p => { p.x = Math.max(30, Math.min(W - 30, p.x)); p.y = Math.max(40, Math.min(H - 24, p.y)) });
    const at = Object.fromEntries(P.map(p => [p.c, p]));
    const arcD = (a, b, k = 0) => { const p0 = at[a], p1 = at[b], mx = (p0.x + p1.x) / 2, my = (p0.y + p1.y) / 2, dx = p1.x - p0.x, dy = p1.y - p0.y, bend = 0.28 + k * 0.12; return `M${p0.x},${p0.y} Q${mx - dy * bend},${my + dx * bend} ${p1.x},${p1.y}` };
    const defs = svg.append('defs');
    const mk = c => { const idm = 'gm' + c.replace('#', ''); if (!defs.select('#' + idm).node()) defs.append('marker').attr('id', idm).attr('viewBox', '0 0 10 10').attr('refX', 7).attr('refY', 5).attr('markerWidth', 7).attr('markerHeight', 7).attr('orient', 'auto').append('path').attr('d', 'M0 0L10 5L0 10z').attr('fill', c); return `url(#${idm})` };
    const gTrail = root.append('g'), gNow = root.append('g'), gNode = root.append('g'), gFx = root.append('g');
    // 國家圓點
    for (const p of P) { const c = M.cs[p.c];
      if (Math.hypot(p.x - p.x0, p.y - p.y0) > 6) { gNode.append('line').attr('x1', p.x0).attr('y1', p.y0).attr('x2', p.x).attr('y2', p.y).attr('stroke', '#64748b').attr('stroke-width', 1).attr('stroke-dasharray', '2 2'); gNode.append('circle').attr('cx', p.x0).attr('cy', p.y0).attr('r', 3).attr('fill', '#64748b') }
      const g = gNode.append('g').attr('class', 'cn').attr('data-c', p.c).attr('transform', `translate(${p.x},${p.y})`).style('cursor', 'pointer').on('click', () => countrySheet(p.c));
      g.append('circle').attr('r', 15 + Math.min(8, c.ppl.length)).attr('fill', c.def ? '#d32f2f' : '#475569').attr('stroke', '#fff').attr('stroke-width', 2.5);
      g.append('text').attr('y', 4.5).attr('text-anchor', 'middle').attr('font-size', 12.5).attr('font-weight', 800).attr('fill', '#fff').text(c.ppl.length);
      g.append('text').attr('y', -(21 + Math.min(8, c.ppl.length))).attr('text-anchor', 'middle').attr('font-size', 13).attr('font-weight', 800).attr('fill', '#0f172a').attr('paint-order', 'stroke').attr('stroke', '#fff').attr('stroke-width', 4).text(p.c);
    }
    function countrySheet(c) { const x = M.cs[c]; sheet(`<h3>${esc(c)}</h3><div class="kv">${x.ppl.length} 個關係人${x.def ? '・含被告' : ''}</div><p style="font-size:15px;line-height:1.7">${x.ppl.map(esc).join('、')}</p>${x.steps.size ? `<div class="kv">涉及步驟：${[...x.steps].sort((a, b) => a - b).map(n => ST().CIRC(n)).join(' ')}</div>` : ''}`) }
    const T = M.steps.length; let cur = 0, timer = null;
    const rng = $('#gmr'); rng.max = T; // 0..T-1＝各步，T＝全案總覽
    function drawLeg(x, now, k) {
      const g = now ? gNow : gTrail;
      if (x.a && x.b && x.a !== x.b) {
        const dpath = arcD(x.a, x.b, k);
        const p = g.append('path').attr('d', dpath).attr('fill', 'none').attr('stroke', x.col).attr('stroke-width', now ? 4 : 2).attr('opacity', now ? 1 : .35).attr('stroke-linecap', 'round').attr('marker-end', now ? mk(x.col) : null);
        if (x.l.dash) p.attr('stroke-dasharray', now ? '9 6' : '5 4');
        if (now) {
          const L = p.node().getTotalLength();
          if (!x.l.dash) p.attr('stroke-dasharray', `${L} ${L}`).attr('stroke-dashoffset', L).style('animation', 'gmdash 1.1s ease-out forwards');
          const dot = gFx.append('circle').attr('r', 5.5).attr('fill', '#fff').attr('stroke', x.col).attr('stroke-width', 3);
          const run = () => dot.attr('opacity', 1).transition().duration(1700).ease(d3.easeCubicInOut).attrTween('transform', () => t => { const q = p.node().getPointAtLength(t * L); return `translate(${q.x},${q.y})` }).on('end', () => dot.attr('opacity', 0).transition().delay(300).on('end', run));
          run();
        }
      } else { const c = x.a || x.b; if (!c || !now) return; const q = at[c];
        gFx.append('circle').attr('cx', q.x).attr('cy', q.y).attr('fill', 'none').attr('stroke', x.col).attr('stroke-width', 3).attr('class', 'pulse');
        const t = `${c}境內：${x.fa.slice(0, 8)} → ${x.fb.slice(0, 8)}`, tw = [...t].length * 12.5 + 18, ly = q.y + 30 + k * 26;
        const g2 = gFx.append('g').attr('transform', `translate(${Math.max(6, Math.min(W - tw - 6, q.x - tw / 2))},${Math.min(H - 30, ly)})`);
        g2.append('rect').attr('width', tw).attr('height', 22).attr('rx', 11).attr('fill', '#fff').attr('stroke', x.col).attr('stroke-width', 1.5);
        g2.append('text').attr('x', tw / 2).attr('y', 15.5).attr('text-anchor', 'middle').attr('font-size', 12).attr('font-weight', 800).attr('fill', x.col).text(t);
      }
    }
    function show(i) {
      cur = Math.max(0, Math.min(T, i)); rng.value = cur;
      gTrail.selectAll('*').remove(); gNow.selectAll('*').remove(); gFx.selectAll('*').interrupt().remove();
      const lim = cur === T ? T : cur;
      M.steps.slice(0, lim).forEach(s => s.ls.forEach((x, k) => drawLeg(x, false, k)));
      $('#gmn').textContent = cur === T ? `全案跨國網絡・${T} 個步驟` : `第 ${cur + 1} / ${T} 步`;
      const on = cur === T ? null : new Set(M.steps[cur].ls.flatMap(x => [x.a, x.b]).filter(Boolean));
      gNode.selectAll('g.cn').transition().duration(400).attr('opacity', function () { return !on || on.has(this.dataset.c) ? 1 : .35 });
      if (cur === T) {
        const cross = M.steps.flatMap(s => s.ls.filter(x => x.a && x.b && x.a !== x.b));
        $('#gmc').innerHTML = `<div class="row1"><span class="nb" style="background:#111">全</span><span class="dt">全案總覽</span></div><div class="fl">${used.length} 個國家／地區、${cross.length} 條跨國往來</div><p>淡色線是各步驟的軌跡，顏色同關係圖（紅＝賄賂、綠＝金流、藍＝指揮、青＝採購／轉運、桃紅＝洩漏秘密）。點國家圓點看當地有哪些關係人；按 ‹ 回到任一步。</p>`;
        return;
      }
      const s = M.steps[cur];
      s.ls.forEach((x, k) => drawLeg(x, true, k));
      window.__gq = { id, it: s.note };
      const fl = s.ls.map(x => `<div class="fl"><span style="color:${x.col}">${esc(x.fa)}</span>${x.a ? `<small style="color:var(--lab2)">（${esc(x.a)}）</small>` : ''} → <span style="color:${x.col}">${esc(x.fb)}</span>${x.b ? `<small style="color:var(--lab2)">（${esc(x.b)}）</small>` : ''}<div style="font-size:13.5px;color:${x.col}">${esc(x.l.t || '')}${x.l.dash ? '（未經法院認定）' : ''}</div></div>`).join('');
      $('#gmc').innerHTML = `<div class="row1"><span class="nb">${s.n}</span><span class="dt">${esc(s.note.date || '')}</span></div>${fl}<p>${esc(s.note.text || '')}</p>${s.note.q ? '<button class="lnk" data-gq>原文 ›</button>' : ''}`;
      const qb = $('[data-gq]'); if (qb) qb.onclick = () => ST().openQ(id, s.note);
    }
    const stop = () => { clearInterval(timer); timer = null; $('[data-gp]').textContent = '▶' };
    $('[data-gp]').onclick = () => { if (timer) return stop(); if (cur >= T) show(0); $('[data-gp]').textContent = '❚❚'; timer = setInterval(() => { if (!document.body.contains(wrap)) return stop(); if (cur >= T) return stop(); show(cur + 1) }, 3600) };
    $$('[data-g]').forEach(b => b.onclick = () => { stop(); show(cur + +b.dataset.g) });
    rng.oninput = () => { stop(); show(+rng.value) };
    // 國家角色清單
    const LC = ['#c62828', '#2e7d32', '#1565c0', '#6a1b9a', '#00838f', '#ef6c00'];
    $('#gmk').innerHTML = '<h3>各國／地區在本案的角色</h3>' + used.slice().sort((a, b) => M.cs[b].ppl.length - M.cs[a].ppl.length).map(c => { const x = M.cs[c];
      return `<button class="ct" data-gc="${esc(c)}"><b style="color:${x.def ? '#d32f2f' : 'var(--lab)'}">${esc(c)}</b><span class="ppl">${x.ppl.map(esc).join('、')}</span>${x.steps.size ? `<span class="sx">${[...x.steps].sort((a, b) => a - b).map(n => `<i style="background:#475569" data-gs="${n}">${ST().CIRC(n)}</i>`).join('')}</span>` : ''}</button>` }).join('');
    $$('[data-gs]').forEach(e => e.onclick = ev => { ev.stopPropagation(); stop(); show(M.steps.findIndex(s => s.n === +e.dataset.gs)); window.scrollTo({ top: wrap.getBoundingClientRect().top + scrollY - 140, behavior: 'smooth' }) });
    $$('[data-gc]').forEach(e => e.onclick = () => countrySheet(e.dataset.gc));
    show(0);
  };
})();
