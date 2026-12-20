/* 地圖：一打開就停在第 ① 步的實際地點並畫好第一條線，下方同一條步驟列（‹ ›）往下播。
   線的顏色＝關係板的故事線（主線青、金流琥珀、指揮控制紫、起訴判決紅）；國家依本案文件所載（chart.boxes[].geo）。
   3D 地球用 MapLibre＋OpenFreeMap 開源圖磚；不支援 WebGL 時改用平面圖。 */
(function () {
  const GEO = { '台灣': [121, 23.7], '中國': [112, 33], '香港': [114.17, 22.3], '澳門': [113.54, 22.2], '美國': [-98, 38], '新加坡': [103.8, 1.35], '馬來西亞': [102, 4], '柬埔寨': [104.9, 12.5], '泰國': [101, 15], '越南': [106, 16], '寮國': [102.5, 19.5], '緬甸': [96, 21], '日本': [138, 36], '韓國': [127.8, 36.3], '英國': [-2, 54], '開曼群島': [-81.2, 19.3], '英屬維京群島': [-64.6, 18.4], '東南亞': [108, 6], '阿聯': [54, 24], '帛琉': [134.5, 7.5], '印尼': [113, -1], '菲律賓': [122, 12] };
  const ISO = { '台灣': 158, '中國': 156, '美國': 840, '日本': 392, '柬埔寨': 116, '寮國': 418, '泰國': 764, '越南': 704, '馬來西亞': 458, '緬甸': 104, '韓國': 410, '英國': 826, '印尼': 360, '菲律賓': 608, '新加坡': 702, '香港': 344 };
  const css = `
  .gm{position:relative;height:min(62svh,560px);background:var(--bg2);border-top:1px solid var(--line);border-bottom:1px solid var(--line);overflow:hidden}
  .gm .ml{position:absolute;inset:0}
  .gm .gml{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--ink2);font-size:14px;z-index:1}
  .gm .hud{position:absolute;left:10px;top:10px;right:10px;display:flex;gap:8px;align-items:flex-start;pointer-events:none;z-index:3}
  .gm .hud .pill{pointer-events:auto;font:700 11.5px var(--mono);padding:5px 10px;border-radius:999px;background:color-mix(in srgb,var(--panel) 90%,transparent);border:1px solid var(--line2);color:var(--ink);backdrop-filter:blur(8px)}
  .gm .hud .all{margin-left:auto}
  .gm .mk{display:flex;align-items:center;gap:5px;font-size:12px;font-weight:800;color:var(--ink);background:color-mix(in srgb,var(--panel) 92%,transparent);border:1px solid var(--line2);padding:3px 8px 3px 4px;border-radius:999px;white-space:nowrap;cursor:pointer;transition:opacity .35s;box-shadow:0 2px 8px rgba(0,0,0,.25)}
  .gm .mk i{font-style:normal;display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;border-radius:50%;background:var(--panel3);font:800 10.5px var(--mono);color:var(--ink2)}
  .gm .mk.def i{background:var(--s-proc);color:#fff}
  .gm .mk.on{border-color:var(--acc);box-shadow:0 0 0 3px color-mix(in srgb,var(--acc) 30%,transparent)}
  .gm .mk b{font-weight:800}
  .gm .mk.dim{opacity:.55;padding:3px;box-shadow:none}.gm .mk.dim b{display:none}.gm .mk.on{z-index:3}
  .gm .dl{font-size:12px;font-weight:800;padding:4px 10px;border-radius:999px;background:var(--panel);border:1.5px solid;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,.25)}
  .gm .hint{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);font-size:12px;font-weight:700;color:var(--ink);background:color-mix(in srgb,var(--panel) 92%,transparent);border:1px solid var(--line2);padding:6px 12px;border-radius:999px;white-space:nowrap;z-index:3;pointer-events:none;transition:opacity .4s}
  .maplibregl-ctrl-attrib{font-size:9px}
  .gml{margin:12px 14px}
  .gml .ct{display:grid;grid-template-columns:auto 1fr;gap:2px 12px;padding:10px 0;border-top:1px solid var(--line);width:100%;text-align:left}
  .gml .ct:first-of-type{border-top:0}
  .gml .ct b{font-size:14.5px}.gml .ct span{font-size:12.5px;color:var(--ink2);line-height:1.55}
  .gml .ct .sx{grid-column:2;display:flex;gap:4px;flex-wrap:wrap;margin-top:3px}
  .gml .ct .sx i{font-style:normal;font:800 10.5px var(--mono);color:#0a0e13;border-radius:999px;min-width:20px;height:20px;display:inline-flex;align-items:center;justify-content:center;padding:0 4px}
  `;
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
  const lib = {};
  const loadJS = u => lib[u] || (lib[u] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = no; document.head.appendChild(s) }));
  const loadCSS = u => lib[u] || (lib[u] = new Promise(ok => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = u; l.onload = ok; l.onerror = ok; document.head.appendChild(l) }));
  let world = null;
  async function getWorld() { if (world) return world; await loadJS('https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js'); const w = await (await fetch('https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json')).json(); return (world = topojson.feature(w, w.objects.countries)) }

  function geoModel(d) {
    if (d._gm) return d._gm;
    const M = BOARD.model(d), N = Object.fromEntries(M.nodes.map(n => [n.id, n]));
    const geoOf = id => { let n = N[id]; while (n && !n.geo && n.parent) n = N[n.parent]; return n && n.geo && GEO[n.geo] ? n.geo : null };
    const steps = M.steps.map(n => ({ n, note: M.notes[n] || {}, legs: M.links.filter(l => l.n === n).map(l => ({ l, a: geoOf(l.from), b: geoOf(l.to), fa: N[l.from].name, fb: N[l.to].name })) })).filter(s => s.legs.some(x => x.a || x.b));
    const cs = {};
    M.nodes.forEach(n => { const g = geoOf(n.id); if (!g || n.isGroup) return; (cs[g] = cs[g] || { ppl: [], def: false, steps: new Set() }).ppl.push(n.name); if (n.def) cs[g].def = true });
    steps.forEach(s => s.legs.forEach(x => [x.a, x.b].forEach(c => c && cs[c] && cs[c].steps.add(s.n))));
    return (d._gm = { M, steps, cs, used: Object.keys(cs) });
  }
  window.MAPOK = d => { try { const G = geoModel(d); return G.steps.length > 0 && G.used.length > 0 } catch (e) { return false } };

  TAB.map = async (d) => {
    const G = geoModel(d);
    return `<div class="bd-key" style="padding-top:12px">${Object.entries(SL).map(([k, v]) => `<span><s style="border-color:var(${v.v})"></s>${v.t}</span>`).join('')}<span><s class="d"></s>未經認定／另有說明</span></div>
      <div class="gm" id="gm"><div class="gml" id="gml">地圖載入中…</div><div class="hud"><span class="pill" id="gmn"></span><button class="pill all" id="gma">全案網絡</button></div><div class="hint" id="gmh">按「下一步」看下一個事件；拖曳旋轉，兩指縮放</div></div>
      <div class="stepbar" id="gsb"><button class="nv" data-g="-1" >上一步</button><button class="cap" id="gsc"></button><button class="nv pri" data-g="1" >下一步</button></div>
      <div class="panel gml"><div class="ph">各國／地區在本案的角色</div><div id="gml"></div></div>
      <div class="src">${isUS(d) ? '全部內容為起訴書指控，被告在經證明有罪前推定無罪。' : '依判決認定事實繪製。'}國家依本案文件所載；圖磚 © OpenFreeMap、OpenStreetMap 貢獻者。</div>`;
  };
  const hasGL = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch (e) { return false } };
  TABA.map = async id => {
    const d = C[id], G = geoModel(d), wrap = $('#gm'); if (!wrap) return;
    const st = cur()[1]; let idx = 0; if (st.step) { idx = Math.max(0, G.steps.findIndex(s => s.n === st.step)); delete st.step }
    const T = G.steps.length; let mode = 'step';
    const col = l => slColor(l.sl);
    // 國家清單
    $('#gml').innerHTML = G.used.slice().sort((a, b) => G.cs[b].ppl.length - G.cs[a].ppl.length).map(c => { const x = G.cs[c];
      return `<button class="ct" data-gc="${esc(c)}"><b style="${x.def ? 'color:var(--s-proc)' : ''}">${esc(c)}</b><span>${x.ppl.map(esc).join('、')}</span>${x.steps.size ? `<span class="sx">${[...x.steps].sort((a, b) => a - b).map(n => { const s = G.steps.find(z => z.n === n); return `<i data-gs="${n}" style="background:${col(s.legs[0].l)}">${n}</i>` }).join('')}</span>` : ''}</button>` }).join('');
    let R;
    try { if (!hasGL()) throw new Error('no webgl'); R = await gl(d, G, wrap) } catch (e) { console.warn('3D 地圖改用平面圖', e); wrap.querySelectorAll('.ml,canvas').forEach(x => x.remove()); R = await flat(d, G, wrap) }
    const show = i => {
      idx = Math.max(0, Math.min(T - 1, i)); mode = 'step'; const s = G.steps[idx];
      R.step(s, G.steps.slice(0, idx));
      $('#gmn').textContent = `步驟 ${s.n}・${idx + 1}/${T}`; $('#gma').textContent = '全案網絡';
      const l0 = s.legs[0];
      $('#gsc').innerHTML = `<span class="n" style="background:${col(l0.l)}">${s.n}</span><small>${esc(s.note.date || '')}</small><div class="t">${s.legs.map(x => `${esc(short(x.fa, 10))}${x.a ? `（${esc(x.a)}）` : ''}對${esc(short(x.fb, 10))}${x.b ? `（${esc(x.b)}）` : ''}：${esc(x.l.t)}`).join('；')}</div>`;
      $('#gsb [data-g="-1"]').disabled = idx === 0; $('#gsb [data-g="1"]').disabled = idx === T - 1;
    };
    const all = () => { mode = 'all'; R.all(G.steps); $('#gmn').textContent = `全案 ${G.used.length} 個國家／地區`; $('#gma').textContent = '回到步驟'; $('#gsc').innerHTML = `<small>全案網絡</small><div class="t">淡色線是全部步驟的軌跡；點國家看當地關係人，按「下一步」回到單一步驟</div>` };
    $$('#gsb [data-g]').forEach(b => b.onclick = () => { $('#gmh').style.opacity = 0; show(mode === 'all' ? idx : idx + +b.dataset.g) });
    $('#gsc').onclick = () => { if (mode === 'step') BOARD.noteSheet(id, G.M, G.steps[idx].n) };
    $('#gma').onclick = () => mode === 'all' ? show(idx) : all();
    const csheet = c => { const x = G.cs[c]; sheet(`<div class="eyebrow">國家／地區</div><h3 style="margin-top:6px">${esc(c)}</h3><div class="kv">${x.ppl.length} 個關係人${x.def ? '・含被告' : ''}</div><p>${x.ppl.map(esc).join('、')}</p>${x.steps.size ? `<div class="kv" style="margin-top:10px">涉及步驟：${[...x.steps].sort((a, b) => a - b).map(n => `<button class="ref" data-gs2="${n}">${n}</button>`).join(' ')}</div>` : ''}`);
      $$('#sheet [data-gs2]').forEach(b => b.onclick = () => { closeSheet(); show(G.steps.findIndex(s => s.n === +b.dataset.gs2)) }) };
    R.onCountry(csheet);
    $$('#gml [data-gc]').forEach(b => b.onclick = ev => { if (ev.target.dataset.gs) { show(G.steps.findIndex(s => s.n === +ev.target.dataset.gs)); window.scrollTo({ top: wrap.getBoundingClientRect().top + scrollY - 100, behavior: 'smooth' }); return } csheet(b.dataset.gc) });
    show(idx);
  };

  /* ---------- 3D 地球 ---------- */
  const unwrap = cs => { const o = [cs[0].slice()]; for (let i = 1; i < cs.length; i++) { let [x, y] = cs[i]; const px = o[i - 1][0]; while (x - px > 180) x -= 360; while (x - px < -180) x += 360; o.push([x, y]) } return o };
  const arc = (a, b) => { const f = d3.geoInterpolate(a, b); return unwrap(d3.range(0, 1.0001, 1 / 80).map(t => f(t))) };
  const near = (x, c) => { while (x - c > 180) x -= 360; while (x - c < -180) x += 360; return x };
  // 平面圖用：兩端點拉到同一個經度範圍，畫向北微彎的弧線（左右方向清楚）
  const flatArc = (a, b, c) => { const p0 = [near(a[0], c), a[1]], p1 = [near(b[0], c), b[1]], dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy) || 1;
    let nx = -dy / L, ny = dx / L; if (ny < 0) { nx = -nx; ny = -ny }
    const k = L * .18, q = [(p0[0] + p1[0]) / 2 + nx * k, (p0[1] + p1[1]) / 2 + ny * k];
    return d3.range(0, 1.0001, 1 / 60).map(t => [(1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * q[0] + t * t * p1[0], Math.min(84, (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * q[1] + t * t * p1[1])]) };
  const spread = cs => { const P = [...new Set(cs)].map(c => GEO[c]); let m = 0; for (const a of P) for (const b of P) m = Math.max(m, d3.geoDistance(a, b)); return m };
  async function gl(d, G, wrap) {
    const V = '5.6.0';
    await loadCSS(`https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/${V}/maplibre-gl.min.css`);
    await loadJS(`https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/${V}/maplibre-gl.min.js`);
    const land = await getWorld();
    const box = document.createElement('div'); box.className = 'ml'; wrap.prepend(box);
    const paper = document.documentElement.dataset.theme === 'paper';
    const bounds = cs => { const P = [...new Set(cs)].map(c => GEO[c]); const xs = P.map(p => p[0]).sort((a, b) => a - b); let gap = 360 - (xs[xs.length - 1] - xs[0]), cut = null;
      for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] > gap) { gap = xs[i] - xs[i - 1]; cut = xs[i] }
      const b = new maplibregl.LngLatBounds(); P.forEach(([x, y]) => b.extend([cut != null && x >= cut ? x - 360 : x, y])); return b };
    const first = G.steps[0], fc = first.legs.flatMap(x => [x.a, x.b]).filter(Boolean);
    const pad = { top: 80, bottom: 90, left: 60, right: 110 };
    const opts = { container: box, style: `https://tiles.openfreemap.org/styles/${paper ? 'positron' : 'dark'}`, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, touchPitch: false, fadeDuration: 0 };
    Object.assign(opts, { center: GEO[fc[0]], zoom: 1.6 });
    const map = new maplibregl.Map(opts); map.touchZoomRotate.disableRotation();
    await new Promise((ok, no) => { const t = setTimeout(() => no(new Error('timeout')), 15000); map.once('load', () => { clearTimeout(t); const l = document.getElementById('gml'); if (l) l.remove(); ok() }); map.once('error', e => { if (!map.loaded()) { clearTimeout(t); no(e.error || e) } }) });
    let FLAT = false, CX = 0;
    const proj = cs => { const f = spread(cs) > 1.05; if (f !== FLAT || firstProj) { try { map.setProjection({ type: f ? 'mercator' : 'globe' }) } catch (e) { } } FLAT = f; firstProj = false };
    let firstProj = true;
    const ARC = (a, b) => FLAT ? flatArc(GEO[a], GEO[b], CX) : arc(GEO[a], GEO[b]);
    const camFor = cs => { cs = [...new Set(cs)]; const P = cs.map(c => GEO[c]); if (P.length === 1) { const big = { '美國': 2.4, '中國': 2.6 }[cs[0]]; return { center: P[0], zoom: big || 3.4, bearing: 0 } }
      const mid = P.length === 2 ? d3.geoInterpolate(P[0], P[1])(.5) : d3.geoCentroid({ type: 'MultiPoint', coordinates: P });
      const th = Math.max(...P.map(p => d3.geoDistance(mid, p))), W = box.clientWidth || 390;
      if (th < .3 || FLAT) { const c = map.cameraForBounds(bounds(cs), { padding: pad, maxZoom: 3.6 }); if (c) { c.bearing = 0; c.pitch = 0; CX = c.center.lng != null ? c.center.lng : c.center[0]; return c } }
      const z = Math.log2(Math.max(60, (W / 2 - 92) / 1.2) / Math.sin(Math.min(th, 1.4)) * 2 * Math.PI / 512);
      CX = mid[0]; return { center: mid, zoom: Math.max(.6, Math.min(4.2, z)), bearing: 0 } };
    proj(fc); map.jumpTo(camFor(fc));
    for (const l of map.getStyle().layers) if (l.type === 'symbol') map.setLayoutProperty(l.id, 'visibility', 'none');
    const FC = f => ({ type: 'FeatureCollection', features: f });
    map.addSource('hl', { type: 'geojson', data: FC([]) });
    map.addLayer({ id: 'hl', type: 'fill', source: 'hl', paint: { 'fill-color': cssv('--acc'), 'fill-opacity': .14 } });
    map.addLayer({ id: 'hl-l', type: 'line', source: 'hl', paint: { 'line-color': cssv('--acc'), 'line-opacity': .5, 'line-width': 1 } });
    ['trail', 'now', 'dot'].forEach(s => map.addSource(s, { type: 'geojson', data: FC([]) }));
    map.addLayer({ id: 'trail', type: 'line', source: 'trail', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': 2, 'line-opacity': .4 } });
    map.addLayer({ id: 'now-glow', type: 'line', source: 'now', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': 12, 'line-opacity': .22, 'line-blur': 5 } });
    map.addLayer({ id: 'now', type: 'line', source: 'now', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': 3.6 } });
    map.addLayer({ id: 'now-dash', type: 'line', source: 'now', filter: ['==', ['get', 'dash'], true], paint: { 'line-color': cssv('--bg2'), 'line-width': 1.6, 'line-dasharray': [2, 2] } });
    map.addLayer({ id: 'dot', type: 'circle', source: 'dot', paint: { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-color': ['get', 'c'], 'circle-stroke-width': 3 } });
    const MK = {}; let onC = () => { };
    for (const c of G.used) { const x = G.cs[c], el = document.createElement('div'); el.className = 'mk' + (x.def ? ' def' : ''); el.innerHTML = `<i>${x.ppl.length}</i><b>${esc(c)}</b>`; el.onclick = e => { e.stopPropagation(); onC(c) }; MK[c] = el; new maplibregl.Marker({ element: el, anchor: 'left', offset: [-11, 0], opacityWhenCovered: '0' }).setLngLat(GEO[c]).addTo(map) }
    const at = box.querySelector('.maplibregl-ctrl-attrib'); if (at) { at.classList.remove('maplibregl-compact-show'); at.removeAttribute('open') }
    let raf = 0, pops = [];
    const isoF = cs => land.features.filter(f => cs.some(c => ISO[c] === +f.id));
    const camera = cs => { if (!cs.length) return; map.flyTo({ ...camFor(cs), duration: 1300, essential: true }) };
    const animate = legs => { cancelAnimationFrame(raf); const t0 = performance.now(), D = 1100, LOOP = 1900;
      const tick = now => { if (!document.body.contains(box)) return; const t = now - t0, p = Math.min(1, t / D);
        map.getSource('now').setData(FC(legs.map(x => ({ type: 'Feature', properties: { c: x.c, dash: !!x.l.dash }, geometry: { type: 'LineString', coordinates: x.arc.slice(0, Math.max(2, Math.ceil(p * x.arc.length))) } }))));
        const q = ((t - D) % LOOP + LOOP) % LOOP / LOOP;
        map.getSource('dot').setData(FC(t < D ? [] : legs.map(x => ({ type: 'Feature', properties: { c: x.c }, geometry: { type: 'Point', coordinates: x.arc[Math.min(x.arc.length - 1, Math.floor(d3.easeCubicInOut(q) * (x.arc.length - 1)))] } }))));
        raf = requestAnimationFrame(tick) }; raf = requestAnimationFrame(tick) };
    let firstCall = true;
    // 境內標籤不超出畫面：每次鏡頭停下就左右推回框內
    const fitPops = () => { const W = box.clientWidth; pops.forEach(m => { const el = m.getElement(), w = el.offsetWidth, px = (m._pos ? m._pos.x : map.project(m.getLngLat()).x), l = px - w / 2; m.setOffset([Math.min(W - 8 - w, Math.max(8, l)) - l, m._dy]) }) };
    map.on('moveend', fitPops);
    return {
      onCountry(f) { onC = f },
      step(s, prev) {
        cancelAnimationFrame(raf); pops.forEach(p => p.remove()); pops = [];
        const cs = s.legs.flatMap(x => [x.a, x.b]).filter(Boolean);
        const fst = firstCall && s === G.steps[0]; if (!fst && cs.length) { proj(cs); camera(cs) }
        map.getSource('hl').setData(FC(isoF(cs)));
        map.getSource('trail').setData(FC(prev.flatMap(p => p.legs.filter(x => x.a && x.b && x.a !== x.b).map(x => ({ type: 'Feature', properties: { c: slColor(x.l.sl) }, geometry: { type: 'LineString', coordinates: ARC(x.a, x.b) } })))));
        map.getSource('now').setData(FC([])); map.getSource('dot').setData(FC([]));
        for (const c of G.used) { MK[c].classList.toggle('on', cs.includes(c)); MK[c].classList.toggle('dim', !cs.includes(c)) }
        const legs = s.legs.filter(x => x.a && x.b && x.a !== x.b).map(x => ({ ...x, c: slColor(x.l.sl), arc: ARC(x.a, x.b) }));
        if (legs.length) animate(legs);
        const dom = s.legs.filter(x => !(x.a && x.b && x.a !== x.b) && (x.a || x.b));
        dom.forEach((x, k) => { const c = x.a || x.b, el = document.createElement('div'); el.className = 'dl'; el.style.borderColor = el.style.color = slColor(x.l.sl);
          el.textContent = `${c}境內：${short(x.fa, 8)}對${short(x.fb, 8)}`; const m = new maplibregl.Marker({ element: el, anchor: 'top', offset: [0, 16 + k * 30] }).setLngLat(GEO[c]).addTo(map); m._dy = 16 + k * 30; pops.push(m) });
        fitPops();
        firstCall = false;
      },
      all(steps) {
        cancelAnimationFrame(raf); pops.forEach(p => p.remove()); pops = [];
        proj(G.used); camera(G.used);
        map.getSource('now').setData(FC([])); map.getSource('dot').setData(FC([])); map.getSource('hl').setData(FC(isoF(G.used)));
        map.getSource('trail').setData(FC(steps.flatMap(p => p.legs.filter(x => x.a && x.b && x.a !== x.b).map(x => ({ type: 'Feature', properties: { c: slColor(x.l.sl) }, geometry: { type: 'LineString', coordinates: ARC(x.a, x.b) } })))));
        for (const c of G.used) { MK[c].classList.remove('on', 'dim') }
      },
    };
  }

  /* ---------- 平面圖（沒有 WebGL 時） ---------- */
  async function flat(d, G, wrap) {
    const land = await getWorld(); const W = wrap.clientWidth || 390, H = wrap.clientHeight || 480;
    const svg = d3.select(wrap).insert('svg', ':first-child').attr('class', 'ml').attr('viewBox', [0, 0, W, H]).attr('width', W).attr('height', H);
    const g = svg.append('g'), gl = g.append('g'), gt = g.append('g'), gn = g.append('g'), gm = g.append('g');
    let proj, path; let onC = () => { };
    const frame = cs => { const pts = [...new Set(cs)].map(c => GEO[c]); let lons = pts.map(p => p[0]); if (Math.max(...lons) - Math.min(...lons) > 180) lons = lons.map(x => x < 0 ? x + 360 : x);
      const mid = (Math.max(...lons) + Math.min(...lons)) / 2, la = pts.map(p => p[1]), sp = Math.max(28, Math.max(...lons) - Math.min(...lons)), sy = Math.max(18, Math.max(...la) - Math.min(...la));
      const c = [mid > 180 ? mid - 360 : mid, (Math.max(...la) + Math.min(...la)) / 2];
      proj = d3.geoMercator().rotate([-mid, 0]).fitExtent([[40, 60], [W - 40, H - 50]], { type: 'MultiPoint', coordinates: [[c[0] - sp * .7, c[1] - sy * .7], [c[0] + sp * .7, c[1] + sy * .7]] }); path = d3.geoPath(proj);
      gl.selectAll('path').data(land.features).join('path').attr('d', path).attr('fill', 'var(--panel3)').attr('stroke', 'var(--bg2)').attr('stroke-width', .6) };
    const arcD = (a, b) => { const p0 = proj(GEO[a]), p1 = proj(GEO[b]), mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2, dx = p1[0] - p0[0], dy = p1[1] - p0[1]; return `M${p0[0]},${p0[1]} Q${mx - dy * .25},${my + dx * .25} ${p1[0]},${p1[1]}` };
    const nodes = cs => { gn.selectAll('*').remove(); for (const c of G.used) { const [x, y] = proj(GEO[c]); if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue; const on = cs.includes(c);
      const gg = gn.append('g').attr('transform', `translate(${x},${y})`).style('cursor', 'pointer').attr('opacity', on || !cs.length ? 1 : .35).on('click', () => onC(c));
      gg.append('circle').attr('r', 6).attr('fill', G.cs[c].def ? 'var(--s-proc)' : 'var(--ink2)').attr('stroke', on ? 'var(--acc)' : 'var(--bg2)').attr('stroke-width', on ? 3 : 2);
      gg.append('text').attr('x', 10).attr('y', 4).attr('font-size', 12).attr('font-weight', 800).attr('fill', 'var(--ink)').attr('paint-order', 'stroke').attr('stroke', 'var(--bg2)').attr('stroke-width', 3).text(c) } };
    return {
      onCountry(f) { onC = f },
      step(s, prev) { const cs = s.legs.flatMap(x => [x.a, x.b]).filter(Boolean); frame(cs.length > 1 ? cs : [...cs, ...cs]); gt.selectAll('*').remove(); gm.selectAll('*').remove();
        prev.forEach(p => p.legs.filter(x => x.a && x.b && x.a !== x.b).forEach(x => gt.append('path').attr('d', arcD(x.a, x.b)).attr('fill', 'none').attr('stroke', slColor(x.l.sl)).attr('stroke-width', 1.5).attr('opacity', .35)));
        s.legs.forEach((x, k) => { if (x.a && x.b && x.a !== x.b) gm.append('path').attr('d', arcD(x.a, x.b)).attr('fill', 'none').attr('stroke', slColor(x.l.sl)).attr('stroke-width', 3.5).attr('stroke-dasharray', x.l.dash ? '7 5' : null);
          else { const c = x.a || x.b, [px, py] = proj(GEO[c]); gm.append('text').attr('x', px).attr('y', py + 24 + k * 18).attr('text-anchor', 'middle').attr('font-size', 12).attr('font-weight', 800).attr('fill', slColor(x.l.sl)).attr('paint-order', 'stroke').attr('stroke', 'var(--bg2)').attr('stroke-width', 3).text(`${c}境內：${short(x.fa, 8)}對${short(x.fb, 8)}`) } });
        nodes(cs) },
      all(steps) { frame(G.used); gt.selectAll('*').remove(); gm.selectAll('*').remove(); steps.forEach(p => p.legs.filter(x => x.a && x.b && x.a !== x.b).forEach(x => gt.append('path').attr('d', arcD(x.a, x.b)).attr('fill', 'none').attr('stroke', slColor(x.l.sl)).attr('stroke-width', 2).attr('opacity', .7))); nodes([]) },
    };
  }
})();
