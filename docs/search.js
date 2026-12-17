/* 案件搜尋：一個輸入框，什麼都能打。三層結果依序出現、自動合併，一個案件只有一張卡：
   ① 手機上的知名案件索引＋自己追蹤中的案件（立刻） ② 維基百科：暱稱、中英對照、照片（約 1 秒）
   ③ 法院：司法院裁判書（由背景服務代查，沒有回應就由雲端接手）、美國 CourtListener 案卷 */
'use strict';
const CS = (() => {
  const N = s => String(s || '').toLowerCase().replace(/臺/g, '台').replace(/恆/g, '恒').replace(/[兩二]奈米/g, '2奈米').replace(/[\s·．・,，。、「」『』（）()《》〈〉"'“”’\-–—_.!！?？:：/]/g, '');
  const TAIL = /(案件|事件|弊案|官司|訴訟|醜聞|事故|案)$/;
  const bare = s => { let t = N(s), u; while ((u = t.replace(TAIL, '').replace(/^(19|20)\d\d年/, '')) !== t && u.length > 1) t = u; return t };
  const CJK = /[一-鿿]/;
  // 說法不同、意思相同
  const SYN = [['助理費', '貪污', '詐領'], ['強吻', '猥褻', '性騷擾', '強制猥褻'], ['換臉', 'deepfake'], ['工殤', '污染'], ['出軌', '翻車', '過失致死'], ['洩密', '營業秘密', '國家安全', '商業機密'], ['走私', '轉運', '出口管制', 'smuggling', 'export'], ['反壟斷', 'antitrust', '壟斷'], ['盜領', '詐騙', 'atm'], ['刺警', '殺警', '警察', '警員', '員警'], ['貪污', '索賄', '收賄', '圖利'], ['詐騙', '詐欺', '吸金', '洗錢'], ['殺人', '命案', '砍人', '殺害', '分屍', '槍擊', '虐死', '致死'], ['nvidia', '輝達'], ['supermicro', '美超微'], ['兩奈米', '2奈米', '二奈米', '2nm']];
  const TOPIC = /^(營業秘密|商業機密|詐騙|詐欺|貪污|洩密|槍擊|助理費|警察|性影像|索賄|收賄|論文|性侵|強吻|殺人|命案|虐童|吸金|洗錢|內線交易|掏空|刺警|出軌|走私|反壟斷|機密文件|封口費|侵權|專利|抄襲|美國|台灣|刑事|民事|官司|案|antitrust|smuggling|fraud|trial|case|lawsuit|indictment|search|v|vs|us|usa)$/i;
  function toks(q) {
    q = q.trim().replace(/[「」『』《》“”"，。！？、,!?;；]/g, ' ').replace(/([A-Za-z0-9.]{2,})(?=[一-鿿])/g, '$1 ').replace(/([一-鿿])(?=[A-Za-z]{2,})/g, '$1 ');
    const out = []; for (const w of q.split(/\s+/)) { if (!w) continue; if (CJK.test(w)) { const m = w.match(/^(.{2,8}?)(?:告上|控告|告|訴|對)(.{2,})$/); if (m) { out.push(m[1], m[2]); continue } } const w2 = /\s/.test(q) ? w.replace(/^(告上|控告|告|訴)(?=.{2})/, '').replace(/(.{2})(控告|告|訴|對)$/, '$1') : w; if (w2 !== '訴' && w2 !== '告') out.push(w2) }
    return out.map(w => w.length > 2 ? w.replace(TAIL, '') || w : w).filter(w => w.length > 1 || /[A-Za-z0-9]/.test(w));
  }
  const grams = s => { const o = []; for (let i = 0; i < s.length - 1; i++) o.push(s.slice(i, i + 2)); return o };
  const dice = (a, b) => { const A = grams(a), B = grams(b); if (!A.length || !B.length) return 0; const m = new Map(); A.forEach(x => m.set(x, (m.get(x) || 0) + 1)); let k = 0; B.forEach(x => { const c = m.get(x); if (c) { k++; m.set(x, c - 1) } }); return 2 * k / (A.length + B.length) };
  const ed1 = (a, b) => { if (Math.abs(a.length - b.length) > 1 || a === b) return a === b; let i = 0; while (i < a.length && a[i] === b[i]) i++; let j = 0; while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++; return Math.max(a.length, b.length) - i - j <= 1 };
  let IX = null, IXP = null, BIG = 0;      // IX：知名案件；之後再併入近八年重大案件（法院用矚、金重訴、商訴、重訴等字別標出來的）
  /* 112年度商訴字第19號、112商訴19、112年商訴19、１１２商訴１９、112-商訴-19，後面可以再打人名 */
  function dno(q) { const t = q.normalize('NFKC').replace(/[\s\-_/．.,，]+/g, ''), L = [...t.matchAll(/(?:^|[^\d])(\d{2,3})年?度?((?:[一-鿿]|\([一二三四五六七八九十]+\)){1,14}?)(字?)第?(\d{1,6})號?(?!\d)/g)]; for (const m of L) { const w = m[2].replace(/.*(法院|分院|庭|地院|高院)/, '').replace(/^年度/, ''); if (+m[1] >= 70 && w && (m[3] || w.length <= 6)) return { y: m[1], w, n: String(+m[4]) } } return null }
  const dkNo = s => { const m = String(s || '').normalize('NFKC').match(/(\d{2,3})年度?(.+?)字第(\d+)號/); return m ? m[1] + '|' + m[2] + '|' + +m[3] : '' };
  const noHit = (d, ok) => [...MY, ...(IX || [])].map(e => [e, (e.dk || []).map(x => dkNo(x[1])).find(k => { const [y, w, n] = String(k || '').split('|'); return y === d.y && n === d.n && ok(w || '') })]).filter(x => x[1]);
  const byNo = d => { const A = noHit(d, w => w === d.w); if (A.length) return A.map(([e]) => ({ ...e, s: 99, via: 'ix' }));
    // 字別打錯一個字（傷訴、商訴）：年度與號數都相同才算，並標明更正；同時仍到法院核對
    const F = noHit(d, w => w.length > 1 && d.w.length > 1 && ed1(w, d.w)), FM = F.filter(([e]) => e.mine);
    return (FM.length ? FM : F).map(([e, k]) => { const [y, w, n] = k.split('|'); return { ...e, s: e.mine ? 92 : 80, via: 'ix', fix: [{ k: '', from: `${d.y}${d.w}${d.n}`, to: `${y}年度${w}字第${n}號` }] } }) };
  function prep(e) { const f = []; const add = (s, w) => { const n = N(s), b = bare(s); if (b.length > 1) f.push([b, w, n]) };
    add(e.t, 1); (e.a || []).forEach(a => add(a, .97)); (e.p || []).forEach((p, i) => { const nm = p[1].replace(/(股份有限公司|有限公司)$/, ''); add(nm, /被告|^$/.test(p[0]) ? (i < 3 ? .93 : .85) : .74) }); (e.hit || []).forEach(h => add(h, .9)); (e.al || []).forEach(n => add(n.replace(/(股份有限公司|有限公司)$/, ''), .84));
    e._f = f; e._b = N([e.t, (e.a || []).join(' '), e.d, e.cause, (e.p || []).map(p => p[1]).join(' '), (e.al || []).join(' '), e.court].join(' ')); e._z = Math.min(6, Math.log2(1 + (e.z || 0)) * .8 + Math.log2(1 + (e.nd || 0)) * .4); e._k = new Set((e.dk || []).map(d => d[2]).filter(Boolean)); return e }
  async function index() { if (IX) return IX; if (IXP) return IXP;
    return IXP = (async () => { let L = []; try { L = (await load('notable')).L } catch (e) { console.warn('索引', e) } IX = L.map(prep); mine(); load('major').then(m => { const ks = new Set(IX.flatMap(e => [...e._k])); IX = IX.concat(m.L.filter(e => !(e.dk || []).some(d => ks.has(d[2]))).map(prep)); BIG = m.L.length }).catch(() => { }); return IX })() }
  /* 自己追蹤中的案件也要搜得到 */
  let MY = [];
  async function mine() { const out = []; for (const c of CASES) { try { const d = await getCase(c.id), S = d.story || {}, ppl = ((S.quick || {}).people || []).map(p => ['', p.name]).concat(((S.chart || {}).boxes || []).filter(b => b.def).map(b => ['被告', cleanName(b.lines[0])])); const ph = Object.values(S.photos || {})[0];
      const nm = ppl.flatMap(p => { const m = p[1].match(/^([^（(]+)[（(]([^）)]+)/); return m ? [[p[0], m[1]], [p[0], m[2].replace(/[“”"]/g, '')]] : [p] });
      out.push(prep({ type: d.type === 'us' ? 'us' : 'tw', id: 'm:' + c.id, mine: c.id, t: c.t, a: c.id === 'c2' ? ['輝達走私', 'Nvidia smuggling', 'Supermicro', '美超微'] : [], d: (S.quick || {}).one || '', p: nm.slice(0, 14), np: nm.length, y: '', st: status(d).label, court: (c.d || '').split('・')[0], no: '', dk: [...new Map(d.docs.map(x => [x.court + x.no, [x.court, x.no, d.type === 'us' ? '' : x.jid.split(',').slice(0, 4).join(','), 1, x.d8]])).values()], nd: d.docs.length, z: 99, ph })) } catch (e) { } } MY = out; return out }
  const syn = t => { const s = SYN.find(g => g.some(x => t.includes(x))); return s || null };
  function score(q, T, e) {
    const n = bare(q); let s = 0;
    for (const [b, w, full] of e._f) {
      let x = 0;
      if (b === n || full === N(q)) x = 100;
      else if (b.startsWith(n) && n.length >= 2) x = 78 + 16 * n.length / b.length;
      else if (b.includes(n) && n.length >= 2) x = 70 + 18 * n.length / b.length;
      else if (n.includes(b) && b.length >= 2) { const rest = n.replace(b, ''), g = syn(rest), ok = !rest || e._b.includes(rest) || (g && g.some(y => e._b.includes(y))); x = b.length >= 3 || CJK.test(b) ? (ok ? 88 : b.length / n.length >= .5 ? 66 : 44) : 30 }
      else if (e.j) continue;      // 重大案件索引名字很多，只認完全相同；打錯字交給法院查詢那邊用讀音比對
      else if (n.length >= 3 && b.length >= 3 && ed1(n, b)) x = CJK.test(n) && n.length === 3 && b.length === 3 ? 62 : 80;
      else if (n.length >= 4) { const d = dice(n, b); if (d >= (CJK.test(n) ? .5 : .8)) x = 40 + 42 * d }
      if (x * w > s) s = x * w;
    }
    if (T.length > 1) { let c = 0, nm = 0; for (const t of T) { const m = bare(t); if (!m) { c++; continue } if (e._f.some(([b]) => b === m || (m.length >= 2 && b.includes(m)) || (b.length >= 2 && m.includes(b) && b.length / m.length > .6) || (!e.j && m.length >= 3 && b.length >= 3 && ed1(m, b)))) { c++; nm++ } else if (m.length >= 2 && e._b.includes(m)) c += .9; else { const g = syn(m); if (g && g.some(y => e._b.includes(N(y)))) c += .8 } }
      const r = c / T.length; if (nm && r > .99) s = Math.max(s, 92); else if (nm && r >= .85) s = Math.max(s, 88); else if (nm && r >= .5) s = Math.max(s, 46 + 24 * r); else if (r > .99) s = Math.max(s, 74); else if (r >= .84 && e.c && T.length > 1) s = Math.max(s, 80); /* 條目本身就是案件，而且打的每個詞內文都有 */  if (!nm && r < .85) s = Math.min(s, 45); if (e.type === 'us' && r < .8 && s < 92) s = Math.min(s, 43) }      // 美國案：打的每個詞都要對得上
    else if (s < 60 && n.length >= 3 && e._b.includes(n)) s = Math.max(s, 60);
    return s ? s + e._z * (s >= 60 ? 1 : .3) : 0;
  }
  /* 用相近的字找到的，要講明白 */
  function typo(T, e) { const o = []; for (const t of T) { const m = bare(t); if (m.length < 3 || TOPIC.test(t) || e._b.includes(m) || e._f.some(([b]) => b.includes(m) || m.includes(b))) continue; const p = (e.p || []).map(p => p[1]).concat(e.a || [], e.t).find(x => bare(x).length >= 3 && ed1(m, bare(x))); if (p) o.push({ k: '', from: t, to: p }) } return o.length ? o : null }
  function local(q) { const T = toks(q), R = []; for (const e of [...MY, ...(IX || [])]) { const s = score(q, T, e); if (s >= 52) R.push({ ...e, s: s + (e.mine ? 4 : 0), via: 'ix', fix: typo(T, e) }) } const sure = R.some(c => !c.fix && c.s >= 60); return R.filter(c => !sure || !c.fix).sort((a, b) => b.s - a.s).slice(0, 8) } /* 有完全相符的，就不猜錯字 */ 

  /* ── 維基百科（瀏覽器直接問，有 CORS） ── */
  const WC = new Map();
  async function wapi(h, p) { const u = `https://${h}/w/api.php?` + new URLSearchParams({ format: 'json', formatversion: 2, origin: '*', ...p }); if (WC.has(u)) return WC.get(u);
    const c = new AbortController(), t = setTimeout(() => c.abort(), 4500); const pr = fetch(u, { signal: c.signal }).then(r => { if (!r.ok) throw new Error('wiki ' + r.status); return r.json() }).finally(() => clearTimeout(t)); WC.set(u, pr); pr.catch(() => WC.delete(u)); return pr }
  const noPar = s => s.replace(/\s*[（(].*$/, '');
  /* 回傳 {people:[中文人名], en:[英文條目名], cases:[維基案件條目], tok:{輸入→條目}} */
  async function wiki(q) {
    const T = toks(q), zh = CJK.test(q), out = { people: [], en: [], cases: [], tok: [] }, ts = [...new Set([q.trim(), ...(zh ? T.filter(t => !TOPIC.test(t)) : [])])].slice(0, 5);
    const get = async (h, titles) => { const j = await wapi(h, { action: 'query', titles: titles.join('|'), redirects: 1, prop: 'langlinks|pageprops|description', lllang: h[0] === 'z' ? 'en' : 'zh', lllimit: 'max', ppprop: 'disambiguation|wikibase_item', ...(h[0] === 'z' ? { converttitles: 1, variant: 'zh-tw' } : {}) });
      const Q = j.query || {}, mp = new Map(); const fol = t => { for (const L of [Q.normalized, Q.converted, Q.redirects]) for (const r of L || []) if (r.from === t) t = r.to; return t };
      titles.forEach(t => { const p = (Q.pages || []).find(x => x.title === fol(t) && !x.missing && !(x.pageprops && 'disambiguation' in x.pageprops)); if (p) mp.set(t, p) }); return mp };
    const h = zh ? 'zh.wikipedia.org' : 'en.wikipedia.org', sq = q.replace(/(美國|台灣)(案|案件)?/g, ' ').trim() || q;
    const [a, b] = await Promise.allSettled([get(h, ts), wapi(h, { action: 'query', list: 'search', srsearch: sq, srlimit: 6, srprop: 'snippet|redirecttitle', generator: 'search', gsrsearch: sq, gsrlimit: 6, prop: 'langlinks|pageprops', lllang: zh ? 'en' : 'zh', lllimit: 'max', ppprop: 'disambiguation', ...(zh ? { variant: 'zh-tw' } : {}) })]);
    const key = T.filter(k => !TOPIC.test(k)), got = new Set();
    if (a.status === 'fulfilled') for (const [t, p] of a.value) { got.add(t); const en = zh ? (p.langlinks || [])[0]?.title : p.title; out.tok.push({ from: t, title: p.title, en, whole: t === q.trim() && T.length > 1 }); if (en) out.en.push(en); if (zh && /^[一-鿿·]{2,5}$/.test(noPar(p.title)) && !TAIL.test(p.title)) out.people.push(noPar(p.title)) }
    const un = key.filter(t => CJK.test(t) && !got.has(t) && !got.has(q.trim())).slice(0, 2);
    if (un.length) await Promise.allSettled(un.map(async t => { const j = await wapi('www.wikidata.org', { action: 'wbsearchentities', search: t, language: CJK.test(t) ? 'zh' : 'en', uselang: 'en', limit: 6 }); const e = (j.search || []).find(x => x.description && !/(family name|given name|surname|disambiguation|Wikimedia|scientific article|species|village|settlement|genus|song|album|film|episode|street)/i.test(x.description) && /[A-Za-z]/.test(x.label || '')) || (j.search || []).find(x => /^family name/.test(x.description || '') && /^[A-Za-zÀ-ÿ'-]+$/.test(x.label || '')); if (e && (!CJK.test(t) ? N(e.label) !== N(t) : true)) { out.tok.push({ from: t, title: t, en: e.label, whole: false, wd: 1 }); out.en.push(e.label) } }));
    if (b.status === 'fulfilled') { const Q = b.value.query || {}, L = Q.search || [], pg = new Map((Q.pages || []).map(p => [p.title, p])); out.cases = L.map(x => ({ t: x.title, s: x.snippet.replace(/<[^>]+>/g, ''), r: x.redirecttitle || '' }));
      for (const x of L.slice(0, 4)) { const p = pg.get(x.title) || {}, tx = N(x.snippet + x.title), hit = key.length && key.every(k => tx.includes(N(k))), cs = / v\.? |^(Trial|Prosecution|Indictment|Arrest|Extradition)|訴.+案|案$/.test(x.title); if (p.pageprops && 'disambiguation' in p.pageprops) continue; const en = zh ? (p.langlinks || [])[0]?.title : x.title; const inq = !zh && N(noPar(x.title)).length >= 6 && N(q).includes(N(noPar(x.title))); if (inq) { out.en.push(x.title); continue } if (en && hit && (cs || !out.tok.length)) cs ? out.en.unshift(en) : out.en.push(en) } }
    out.en = [...new Set(out.en)].slice(0, 4); out.people = [...new Set(out.people)]; return out }

  /* ── 美國：英文名 → 案卷 ── */
  const SFX = /\b(inc|corp|corporation|company|co|ltd|llc|plc|group|technologies|platforms|the|lp)\b\.?/gi;
  const LEGAL = /\b(inc|corp|corporation|company|co|ltd|llc|plc|the|lp)\b\.?/gi;
  const ORG = /\b(inc|corp|corporation|company|ltd|llc|plc|group|technologies|bank|exchange|holdings|foundation|platform|university|agency)\b|^(google|apple|openai|microsoft|nvidia|binance|huawei|tiktok|meta|amazon|tesla|ftx|coinbase|ripple)/i;
  /* Google 那端偶爾一次要等幾十秒：5 秒沒回就再問一次，先回來的算數 */
  const gasH = (a, p, ms = 5000, max = 25e3) => new Promise((ok, no) => { let n = 1, live = 1; const go1 = () => gas(a, p).then(ok, e => { if (!--live && n > 1) no(e); else if (n === 1) { n++; live++; go1() } }); go1(); setTimeout(() => { if (n === 1) { n++; live++; go1() } }, ms); setTimeout(() => no(new Error('等太久')), max) });
  const THING = /\b(i?phones?|cellphone|cellular|devices?|premises|accounts?|e-?mails?|information associated|search (of|warrant)|real property|vehicle|parcel|contents of|located at|currency|funds|assets|computer|residence|usps|package|one|two|three|four|approximately)\b|@|\$[\d,]|\d{3}-\d{4}|apple id/i;   // 搜索票、扣押物的案卷：不是大家要找的案件
  /* 備援：網際網路檔案館收的同一批聯邦法院案卷（RECAP），手機可直接查，約 1 秒。案卷只有案名，所以用維基條目寫到的法院和年份核對，對不上就不列 */
  const ST2 = { al: 'Alabama', ak: 'Alaska', az: 'Arizona', ar: 'Arkansas', ca: 'California', co: 'Colorado', ct: 'Connecticut', de: 'Delaware', dc: 'District of Columbia', fl: 'Florida', ga: 'Georgia', hi: 'Hawaii', id: 'Idaho', il: 'Illinois', in: 'Indiana', ia: 'Iowa', ks: 'Kansas', ky: 'Kentucky', la: 'Louisiana', me: 'Maine', md: 'Maryland', ma: 'Massachusetts', mi: 'Michigan', mn: 'Minnesota', ms: 'Mississippi', mo: 'Missouri', mt: 'Montana', ne: 'Nebraska', nv: 'Nevada', nh: 'New Hampshire', nj: 'New Jersey', nm: 'New Mexico', ny: 'New York', nc: 'North Carolina', nd: 'North Dakota', oh: 'Ohio', ok: 'Oklahoma', or: 'Oregon', pa: 'Pennsylvania', ri: 'Rhode Island', sc: 'South Carolina', sd: 'South Dakota', tn: 'Tennessee', tx: 'Texas', ut: 'Utah', vt: 'Vermont', va: 'Virginia', wa: 'Washington', wv: 'West Virginia', wi: 'Wisconsin', wy: 'Wyoming', pr: 'Puerto Rico' }, DR = { n: 'Northern', s: 'Southern', e: 'Eastern', w: 'Western', c: 'Central', m: 'Middle' };
  async function iaFind(ent, two) {
    const p = ent.find(t => / v\.? /.test(t)), ppl = ent.filter(t => !/ v\.? /.test(t)), cl = x => x.replace(/\(.*?\)/g, '').replace(SFX, '').replace(/[^\w ]/g, ' ').replace(/\s+/g, ' ').trim(), nm = x => ORG.test(x) ? cl(x) : x.split(' ').pop(); const Q = [];
    if (p) { const [a, b] = p.split(/ v\.? /).map(cl); if (a && b) Q.push({ q: `title:("${a}") AND title:("${b}")`, e: p }) }
    if (two.length === 2) Q.push({ q: `title:("${nm(two[0])}") AND title:("${nm(two[1])}")`, e: two[0], e2: two[1], both: 1 });
    for (const x of ppl.slice(0, 2)) Q.push({ q: `title:("united states v ${nm(x)}")`, e: x });
    const by = new Map(); await Promise.allSettled(Q.slice(0, 3).map(async x => {
      const [r, tx] = await Promise.all([fetch('https://archive.org/advancedsearch.php?' + new URLSearchParams([['q', 'collection:usfederalcourts AND ' + x.q], ...['identifier', 'title', 'court', 'source_url', 'publicdate', 'item_size'].map(f => ['fl[]', f]), ['sort[]', 'item_size desc'], ['rows', 50], ['output', 'json']])).then(r => r.json()), wapi('en.wikipedia.org', { action: 'query', titles: x.e, redirects: 1, prop: 'extracts', explaintext: 1 }).then(j => (j.query.pages[0] || {}).extract || '').catch(() => '')]);
      if (!x.both && !/ v\.? /.test(x.e) && r.response.docs.filter(d => !THING.test(d.title)).length > 3) return;      // 同姓的案件多：只有案名分不出是不是這個人，寧可不列
      for (const d of r.response.docs) { const id = (String(d.source_url || '').match(/docket\/(\d+)\//) || [])[1], t = String(d.title || ''), m = String(d.court || d.identifier.split('.')[2] || '').match(/^([a-z]{2})([nsewcm]?)d$/); if (!id || !m || THING.test(t) || !ST2[m[1]]) continue;
        const ct = m[1] === 'dc' ? 'District of Columbia' : m[2] ? `${DR[m[2]]} District of ${ST2[m[1]]}` : `District of ${ST2[m[1]]}`, inArt = tx.includes(ct), y = String(d.publicdate || '').slice(0, 4), yn = tx.split(y).length - 1, mb = (d.item_size || 0) / 1e6;
        if (!x.both && !inArt) continue; if (x.both && !inArt && mb < 20) continue;
        const s = (inArt ? 14 : 0) + Math.min(12, yn) + Math.min(8, Math.log2(1 + mb)) + (x.both ? 6 : 0) + (p && x.e === p ? 6 : 0), o = { type: 'us', id: 'u:' + id, t, en: t, a: [t], d: '', why: inArt ? '維基百科條目寫到的法院和年份，與這件案卷相符' : '', p: t.split(/ v\.? /).map(x => ['', x]), np: 2, y: '', st: '', court: `District Court, ${m[1] === 'dc' ? 'District of Columbia' : (m[2] ? m[2].toUpperCase() + '.D. ' : 'D. ') + ST2[m[1]]}`, no: '', dk: [['', t, id, 1, y]], nd: 1, sc: s, via: 'ia' }; o.dk[0][0] = o.court; if (!by.has(id) || by.get(id).sc < s) by.set(id, o) } }));
    const L = [...by.values()].sort((a, b) => b.sc - a.sc), top = L[0] ? L[0].sc : 0; return L.filter(o => o.sc >= 16 && o.sc >= top - 5).slice(0, 3).map(o => ({ ...o, s: 50 + Math.min(36, o.sc) })) }
  async function usFind(q, w, part) {
    const zh = CJK.test(q), T = toks(q).filter(t => !TOPIC.test(t)); let ids = [], page = {}, slug = {}; const qs = [], add = (n, x, w) => { if (qs.length < 8 && !qs.some(y => y.q === x)) qs.push({ n, q: x, w }) };
    const last = n => ORG.test(n) ? n.replace(SFX, '').replace(/[,.]/g, '').trim() : n.split(' ').pop(), US = 'caseName:"United States v. ';
    const ent = [...new Set(w.en.map(t => noPar(t).replace(/^(Trial|Prosecution|Indictment|Arrest|Extradition case|Extradition|Killing) of /, '')))].filter(t => !/^(List|History|Criticism|Murder)/.test(t) && t.length < 60).slice(0, 4), caseT = ent.find(t => / v\.? /.test(t)), solo = ent.filter(t => !/ v\.? /.test(t)), anti = /反壟斷|壟斷|antitrust/i.test(q);
    if (caseT) add('case', 'caseName:(' + caseT.replace(/ v\.? /, ' ').replace(SFX, '').replace(/[^\w ]/g, ' ') + ')', 50);
    const picked = [...new Map(w.tok.filter(x => x.en && !x.whole).map(x => [x.en, noPar(x.en)])).values()]; let two = picked.length >= 2 ? picked.slice(0, 2) : [];
    if (two.length < 2 && T.length >= 2 && T.some(t => !CJK.test(t)) && picked.length) { const o = T.find(t => !CJK.test(t) && !N(picked[0]).includes(N(t))); if (o) two = [picked[0], o] }
    if (two.length === 2) { add('both', 'caseName:(' + two.map(last).join(' ') + ')', 46); two.forEach((x, i) => { if (!ORG.test(x) && x.includes(' ')) add('both', 'caseName:(' + last(x) + ') AND "' + two[1 - i] + '"', 40) }) }
    for (const n of solo.slice(0, 3)) { const L = last(n), ws = n.split(' ');
      if (ORG.test(n)) { add(n, 'caseName:(United States ' + L + ')' + (anti ? ' AND antitrust' : ''), anti ? 44 : 34); if (!two.length) add(n, 'caseName:(' + L + ')', 14) }
      else if (ws.length >= 2) { const al = '("' + n + '" OR "' + ws.slice(1).concat(ws[0]).join(' ') + '")'; add(n, US + L + '" AND ' + al, 42); if (ws.length === 2) add(n, US + ws[0] + '" AND ' + al, 42); add(n, 'caseName:(' + L + ') AND "' + n + '"', 24); add(n, US.slice(0, -1) + '" AND ' + al, 28) }
      else add(n, US + L + '"', 32) }
    // 打了兩個對象：「美國訴某人」而且案卷裡出現另一個對象，通常就是大家講的那件
    for (const n of solo.slice(0, 3)) if (!ORG.test(n) && n.includes(' ')) { const o = picked.find(x => x !== n) || T.find(t => !CJK.test(t) && !N(n).includes(N(t))); if (o) qs.unshift({ n, q: US + last(n) + '" AND "' + o + '"', w: 52 }) }
    if (!zh && T.length) { const x = T.join(' ').replace(/[^\w .'-]/g, ' '); if (!qs.length || / v\.? /i.test(q)) add(x, 'caseName:(' + x.replace(/\b(v|vs|us|usa)\b\.?/gi, ' ') + ')', 34); if (T.length === 1 && !solo.length) add(x, US + x + '"', 36); add(x, T.length > 1 ? '"' + x + '"' : x, 8) }
    if (!qs.length) return [];
    // 條目裡引用的法院案卷（最可靠）：順便知道「這個人就是這件案子的當事人」
    const ext = w.en.length ? wapi('en.wikipedia.org', { action: 'query', titles: w.en.slice(0, 2).join('|'), redirects: 1, prop: 'extlinks|pageimages', elquery: 'www.courtlistener.com/docket', elprotocol: 'https', ellimit: 60, piprop: 'name', pilicense: 'free' }).then(j => { for (const p of (j.query || {}).pages || []) for (const l of p.extlinks || []) { const m = l.url.match(/docket\/(\d+)\/(?:[\d/]*)([a-z][a-z0-9-]+)?/); if (m) { page[m[1]] = p; if (m[2]) slug[m[1]] = m[2]; ids.push(m[1]) } } }).catch(() => { }) : null;
    const A = gasH('us', { qs: qs.map(({ q }, i) => ({ n: 'q' + i, q })) }, 4500, 12e3); await ext; ids = [...new Set(ids)];
    let got = 0, ia = null; const spare = () => ia = ia || iaFind(ent.concat(T.filter(t => !CJK.test(t) && t.includes(' '))), two).catch(() => []); const tmr = setTimeout(() => spare().then(L => { if (!got && L.length && part) part(L) }), 3000);
    const rs = await Promise.allSettled([A, ids.length ? gasH('us', { qs: ids.slice(0, 4).map(i => ({ n: 'id', q: 'docket_id:' + i })) }, 4500, 12e3) : Promise.resolve({ G: [] })]);
    got = 1; clearTimeout(tmr); const G = rs.flatMap(r => r.status === 'fulfilled' ? r.value.G || [] : []); 
    if (!G.length && rs[0].status === 'rejected') { // 美國法院資料庫沒回應：維基條目引用的案卷網址本身就有案名，先給這個
      const nice = x => x.split('-').map(y => y === 'v' ? 'v.' : y.length < 3 && y !== 'us' ? y : y[0].toUpperCase() + y.slice(1)).join(' '), L = ids.filter(i => slug[i] && / v\. /.test(nice(slug[i])) && ent.concat(T).some(e => N(slug[i]).includes(N(last(e))))).slice(0, 2);
      if (!L.length) { const I = await spare(); if (I.length) return I; throw new Error('down') }
      return L.map((i, k) => ({ type: 'us', id: 'u:' + i, t: nice(slug[i]), en: nice(slug[i]), a: [nice(slug[i])], d: '', why: '維基百科條目引用的法院案卷；法院資料庫目前沒有回應，細節加入後補上', p: nice(slug[i]).split(' v. ').map(x => ['', x]), np: 2, y: '', st: '', court: '', no: '', dk: [['CourtListener', nice(slug[i]), i, 0, '']], nd: 0, s: 72 - k * 4, via: 'cl' })) }
    const W8 = new Map(qs.map((x, i) => ['q' + i, x])), by = new Map();
    for (const g of G) { const tt = g.t.replace(/,? et al\.?/i, '').trim(), k = N(tt.replace(SFX, '')).replace('unitedstatesofamerica', 'unitedstates') + '|' + g.c.replace(/^.*(Court),? /, ''); const o = by.get(k) || { t_: tt, court: g.c, dk: [], n: 0, last: '', ids: 0, w: 0, qn: 0, by: new Set() }; if (!o.dk.some(d => d[2] === g.k)) o.dk.push([g.c, tt, g.k, g.n, g.d]); o.n += g.n; o.last = o.last > g.d ? o.last : g.d; if (ids.includes(g.k)) { o.ids++; o.pg = page[g.k] } for (const x of g.by || []) { const y = W8.get(x); if (y) { o.w = Math.max(o.w, y.w); o.qn++; o.by.add(y.q) } } by.set(k, o) }
    const want = new Set([...ent, ...two, ...T.filter(t => !CJK.test(t))].join(' ').toLowerCase().replace(SFX, '').match(/[a-z0-9]{2,}/g) || []);
    /* 每個打進來的詞都要對得上：案名裡有它，或案卷內文有完整姓名；對不上的不列 */
    const srch = ent.filter(e => !w.tok.some(x => x.en && noPar(x.en) === e) && !/ v\.? /.test(e) && !T.some(t => N(t) === N(e)));
    const grp = T.map(t => { const r = w.tok.filter(x => x.from === t && x.en).map(x => noPar(x.en)); return r.length ? r : !zh ? [t] : CJK.test(t) ? srch : srch.length && /^[A-Z.]{2,6}$/.test(t) ? srch : [t, ...srch] });
    const inT = (o, e) => { const tt = ' ' + o.t_.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ', l = (ORG.test(e) ? e.replace(LEGAL, '') : last(e)).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); return !!l && tt.includes(' ' + l + ' ') };
    const quoted = (o, e) => (e.includes(' ') || T.length > 1) && [...o.by].some(q => q.includes('"' + e + '"')), match = (o, e) => inT(o, e) || quoted(o, e);
    const sure = (o, e) => quoted(o, e) || !e.includes(' ') || ORG.test(e) && inT(o, e) || e.toLowerCase().split(/[^a-z0-9]+/).filter(x => x.length > 1).every(x => (' ' + o.t_.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ').includes(' ' + x + ' '));   // 只對上姓氏（Precision、Chen…）不夠，要有全名佐證
    const cp = caseT ? caseT.split(/ v\.? /).filter(x => !/^united states/i.test(x)) : [];
    const fits = o => o.ids > 0 || (cp.length && cp.every(x => inT(o, x))) || (grp.length && grp.every(g => g.some(e => match(o, e))) && grp.some(g => g.some(e => match(o, e) && sure(o, e)))) || (!zh && (srch.some(e => match(o, e)) || [...o.by].some(x => x === '"' + T.join(' ') + '"')));
    const titled = o => o.ids > 0 || (cp.length && cp.every(x => inT(o, x))) || ent.concat(T).some(e => inT(o, e)), any = [...by.values()].some(o => fits(o) && titled(o));   // 有案名相符的，就不列只在內文提到的
    const R = [...by.values()].filter(o => fits(o) && (!any || titled(o)) && (!THING.test(o.t_) || o.ids)).map(o => { const tw = (o.t_.toLowerCase().replace(SFX, '').match(/[a-z0-9]{2,}/g) || []).filter(x => !['united', 'states', 'of', 'america'].includes(x)), hit = tw.filter(x => want.has(x)).length, extra = tw.length - hit;
      let s = o.w + (o.ids ? 24 : 0) + Math.min(10, Math.log2(1 + o.n) * 2) + Math.min(10, hit * 4) - Math.min(16, extra * 3) + (/^District Court/.test(o.court) ? 4 : 0) - (/Bankr/i.test(o.court) ? 20 : 0) + (/^united states v/i.test(o.t_) ? 5 : 0); return { ...o, s } }).filter(o => o.s >= 24).sort((a, b) => b.s - a.s).filter((o, i, A) => !A.slice(0, i).some(x => N(x.t_) === N(o.t_) && x.n >= o.n * 5)).slice(0, 4);   // 同名小案卷不列
    const zt = (w.cases.find(x => /案$/.test(x.t) && T.filter(t => CJK.test(t)).every(t => N(x.t + x.s).includes(N(t)))) || {}).t;
    return R.map((o, i) => ({ type: 'us', id: 'u:' + o.dk[0][2], t: o.t_, en: o.t_, a: [o.t_], zt: i ? '' : zt, d: '', why: (() => { const x = w.tok.find(x => CJK.test(x.from) && x.en && match(o, noPar(x.en))); return x ? `${x.from}＝${noPar(x.en)}` + (inT(o, noPar(x.en)) ? '' : '，案卷內文有這個名字') : '' })(), p: o.t_.split(/ v\. /).map(x => ['', x]), np: 2, y: '', st: '最近文件 ' + o.last, court: o.court, no: '', dk: o.dk.sort((a, b) => b[3] - a[3]).slice(0, 8), nd: o.n, s: 34 + Math.min(56, o.s * .85) + (/美國/.test(q) ? 15 : 0), via: 'cl', pg: o.pg, k: o.ids }));
  }
  async function portrait(c) { // 只在「法院案卷就引用在這個人自己的條目裡」時才放
    if (!c.pg || !c.pg.pageimage || /logo|signature|seal|svg/i.test(c.pg.pageimage) || !c.p.some(p => N(p[1]).includes(N(c.pg.title.split(' ').pop())))) return null;
    const j = await wapi('commons.wikimedia.org', { action: 'query', titles: 'File:' + c.pg.pageimage, prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: 250, iiextmetadatafilter: 'LicenseShortName|Artist' }); const i = j.query.pages[0].imageinfo?.[0]; if (!i) return null;
    const L = (i.extmetadata.LicenseShortName || {}).value || ''; if (!/^(cc0|cc[ -]by|public domain|pd)/i.test(L) || /nc|nd/i.test(L.replace(/^cc[ -]by/i, ''))) return null;
    return { name: c.pg.title, src: i.thumburl, lic: L, by: ((i.extmetadata.Artist || {}).value || '').replace(/<[^>]+>/g, '').slice(0, 60), url: i.descriptionurl } }

  /* ── 叫醒背景服務（ntfy 只送一個字母，不含查詢內容） ── */
  let MAC = 0, WK = 0, ES = null, TP = null;
  async function topic() { if (TP) return TP; const k = LS.get('k', null), key = await crypto.subtle.importKey('raw', kbytes(k), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), g = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('cases-wake')));
    return TP = 'cs' + btoa(String.fromCharCode(...g)).replace(/[+/=]/g, '').slice(0, 30) }
  async function wake() { if (Date.now() - WK < 90e3) return; WK = Date.now(); try { const t = await topic();
      if (!ES || ES.readyState === 2) { ES = new EventSource('https://ntfy.sh/' + t + '/sse'); ES.onmessage = e => { try { if (JSON.parse(e.data).message === 'a') MAC = Date.now() } catch (x) { } }; await new Promise(ok => { ES.onopen = ok; setTimeout(ok, 1500) }) }
      fetch('https://ntfy.sh/' + t, { method: 'POST', body: 'w', headers: { Cache: 'no' } }).catch(() => { }) } catch (e) { } }
  const macOn = () => Date.now() - MAC < 170e3;
  /* 一打開搜尋頁就先準備好：背景服務 2 秒沒回應，就先叫醒雲端（約 15 秒開好，閒置 2 分鐘自動結束，不常駐） */
  let CK = 0; const cloud = () => { if (macOn() || Date.now() - CK < 110e3) return false; CK = Date.now(); gas('jkick').catch(() => { CK = 0 }); return true };
  async function warm() { const w = wake(); await Promise.race([w, new Promise(ok => setTimeout(ok, 1500))]); setTimeout(() => cloud(), 2000) }
  /* 查過的結果留在手機：再查立刻出現；超過 6 小時就在背景更新 */
  const mem = (q, v) => { const M = LS.get('sres', {}), k = N(q), o = M[k] || {}; if (!v) return M[k] && Date.now() - M[k].at < 30 * 864e5 ? M[k] : null; M[k] = { ...o, ...v, at: Date.now() }; const ks = Object.keys(M).sort((a, b) => M[b].at - M[a].at); for (const x of ks.slice(40)) delete M[x]; try { LS.set('sres', M) } catch (e) { } };
  const sleepEnd = () => { if (ES) { ES.close(); ES = null } };

  /* ── 法院（司法院） ── */
  const rid = () => [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, '0')).join('');
  async function court(q, hints, alive, on) {
    const r = rid(), t0 = Date.now(); let n = 0, kicked = false; wake(); await gasH('job', { q, hints, rid: r });
    const fb = setTimeout(() => { if (!macOn() && alive()) { kicked = true; cloud(); on({ slow: true }) } }, 2500);
    const fb2 = setTimeout(() => { if (!n && !kicked && alive()) { kicked = true; CK = Date.now(); gas('jkick').catch(() => { }); on({ slow: true }) } }, 9000);   // 背景服務說在線卻沒有結果：雲端一起接手
    try { while (alive() && Date.now() - t0 < (kicked ? 150e3 : 60e3)) { const j = await gas('jget', { rid: r, n, wait: 12 }); if (j.n > n) { n = j.n; clearTimeout(fb); on({ cards: (j.r.cards || []).map(fromCourt), fin: j.fin, err: j.r.err }) } if (j.fin) return } if (alive()) on({ cards: null, fin: true, err: '法院系統這次沒有回應，可以再試一次' }) } finally { clearTimeout(fb); clearTimeout(fb2) } }
  const fromCourt = c => ({ type: 'tw', id: 'j:' + c.main, t: c.t, a: [], d: '', p: c.p.map(p => [p.role, p.name]), np: c.np, y: c.y, st: c.st, main: c.main, court: c.court, no: c.no, cause: c.cause, dk: c.dk.map(d => [d.c, d.n, d.k, d.n_, d.d]), nd: c.nd, hit: c.hit, news: c.news, weak: c.weak, fix: c.fix, sib: c.sib, tier: c.tier, s: c.weak ? 40 : 50 + Math.min(36, c.w * 1.2), via: 'jud' });

  /* 合併：同一案件只留一張，索引（有常用案名、照片）優先 */
  const pw = c => new Set(((c.en || (c.a || []).find(x => / v\.? /.test(x)) || c.t).toLowerCase().replace(LEGAL, ' ').match(/[a-z0-9]{2,}/g) || []).filter(x => !/^(united|states|of|america|petitioner|respondent|appellant|appellee|et|al|in|re)$/.test(x)));
  const keysOf = c => c.type === 'us' ? (c.dk || []).map(d => 'u' + d[2]) : (c.dk || []).map(d => d[2]).filter(Boolean).concat(c.main ? c.main.split(',').slice(0, 4).join(',') : []);
  function merge(L, w) { const out = [], M = new Map();
    for (const c of L) if (c.type === 'tw' && c.via === 'jud') { const ks = new Set(keysOf(c)), e = [...MY, ...(IX || [])].find(x => x.type === 'tw' && [...x._k].some(k => ks.has(k))); if (e) { Object.assign(c, { t: e.t, d: e.d || c.d, img: e.img, ph: e.ph, u: e.u, mine: e.mine, ix: 1 }, e.mine ? { st: e.st, y: '' } : {}) } else if (w) { const df = c.p.filter(p => p[1].length >= 3 && /被告/.test(p[0]) && !/○/.test(p[1])), a = w.cases.find(x => TAIL.test(x.t) && (df.some(p => N(x.t).includes(N(p[1]))) || df.filter(p => N(x.s).includes(N(p[1]))).length >= 2));   // 同名不等於同案：條目標題有被告姓名，或摘要同時出現兩位被告才套用案名
      if (a && (c.hit || []).length) { c.sub = c.t; c.t = noPar(a.t); c.u = 'https://zh.wikipedia.org/wiki/' + encodeURIComponent(a.t) } } }
    for (const c of L.sort((a, b) => b.s - a.s)) { const ks = keysOf(c); let o = ks.map(k => M.get(k)).find(Boolean); if (!o && c.type === 'us') o = out.find(x => x.type === 'us' && (N(x.en || x.a?.[0] || x.t) === N(c.en || c.t) || (x.a || []).some(a => N(a) === N(c.en || c.t))) && x.court === c.court); if (!o && c.type === 'us') { const a = pw(c), app = x => /Circuit|Supreme|Appeals/i.test(x.court); if (a.size) o = out.find(x => x.type === 'us' && (app(x) !== app(c) || app(x)) && (b => b.size && ([...a].every(k => b.has(k)) || [...b].every(k => a.has(k))))(pw(x))); if (o && app(o) && !app(c)) Object.assign(o, { t: o.id[0] === 'e' ? o.t : c.t, en: c.en, court: c.court, a: c.a }); if (o) { o.dk = (o.dk || []).concat((c.dk || []).filter(d => !o.dk.some(x => x[2] === d[2]))); if (c.st > o.st) o.st = c.st } }   // 地院、上訴、最高法院是同一件
      if (!o) o = out.find(x => x.t === c.t && x.type === c.type && (c.type === 'us' || !keysOf(x).length || !ks.length));   // 台灣案件：標題一樣、案號不同，就是不同訴訟
      if (o) { o.s = Math.max(o.s, c.s); if (c.mine) Object.assign(o, { mine: c.mine, t: c.t, st: c.st, y: '' }); if (c.type === 'tw' && c.via === 'jud' && o.via !== 'jud') { o.ok = 1; for (const f of ['main', 'court', 'no', 'cause', 'tier', 'hit', 'sib']) if (c[f] && (f === 'hit' || f === 'sib' || !o[f])) o[f] = c[f]; if (c.fix) o.fix = c.fix; if ((c.p || []).length > (o.p || []).length) { o.p = c.p; o.np = c.np } if (c.nd > (o.nd || 0)) { o.dk = c.dk; o.nd = c.nd; if (!o.mine) { o.st = c.st; o.y = c.y } } } if (!o.news && c.news) o.news = c.news; if (!o.img && c.img) o.img = c.img; if (!o.d && c.d) o.d = c.d; ks.forEach(k => M.set(k, o)) } else { out.push(c); ks.forEach(k => M.set(k, c)) } }
    return out.sort((a, b) => b.s - a.s) }
  return { iaFind, N, toks, index, mine, local, wiki, usFind, portrait, court, wake, warm, mem, macOn, merge, sleepEnd, CJK, TOPIC, keysOf, isNo: q => !!dno(q), byNo: q => { const d = dno(q); return d ? byNo(d) : [] } };
})();

/* ── 畫面 ── */
const EX = ['京華城', '高虹安助理費', '太魯閣號出軌', '國務機要費', 'SBF', '蘋果 Epic Games', '113年度金訴字第51號'];
V.add = async () => topbar('追蹤新案件') + `<div class="sbox"><form id="sf" role="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg><input id="sq" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="人名、案名、新聞說法、案號，中英文都可以" aria-label="搜尋案件"><button type="button" id="sx" aria-label="清除" hidden>×</button></form></div><div id="sb" aria-live="polite"></div><div id="sr"></div>`;
A.add = async (a) => {
  const me = cur(), q = $('#sq'), sr = $('#sr'), sb = $('#sb'), sx = $('#sx'); let seq = 0, P = {}, shown = '';
  const intro = () => { sb.innerHTML = ''; const rec = LS.get('srec', []); sr.innerHTML = `<div class="sintro">${rec.length ? `<h2>最近搜尋</h2><div class="exs">${rec.map(x => `<button data-x="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}<h2>可以這樣找</h2><div class="exs">${EX.map(x => `<button data-x="${esc(x)}">${esc(x)}</button>`).join('')}</div><p>一個案件只會有一個結果。加入後，一審到三審、更審和相關裁定都會自動一起追。</p></div>`; $$('[data-x]', sr).forEach(b => b.onclick = () => { q.value = b.dataset.x; run(true) }) };
  if (!CASES.length) { try { CASES = await load('index'); applyNames() } catch (e) { } }
  CS.index().then(() => { if (cur() === me && q.value.trim().length > 1) run(false) }); CS.mine(); CS.warm(); intro(); if (a && a.q) { q.value = a.q; run(true) } else q.focus({ preventScroll: true });
  const bar = (t, busy) => { sb.innerHTML = t ? `<div class="sbar ${busy ? 'on' : ''}"><i></i><span>${esc(t)}</span></div>` : '' };
  const paint = (id, k) => {
    if (id !== seq || cur() !== me) return; const st = P, mines = c => c.mine && c.s >= 52, many = x => (x.ix || []).filter(mines).length > 1 || (x.tw || []).some(c => c.fix || c.sib || (c.hit || []).length) || CS.isNo(q.value), all = CS.merge([...(st.ix || []), ...(st.us || []), ...(st.tw || [])].map(x => ({ ...x })), st.w);
    const top = all[0] ? all[0].s : 0; let L = all.filter(c => c.s >= Math.max(44, top - 30)); if (top >= 90) L = L.filter((c, i) => !i || c.s >= top - 24); L = L.slice(0, many(st) ? 6 : top >= 84 ? 3 : 4); if (many(st)) for (const c of all) if (L.length < 6 && !c.weak && c.type === 'tw' && (c.sib || (c.hit || []).length && (c.ok || c.via === 'jud')) && !L.includes(c)) L.push(c); if ((st.ix || []).filter(mines).length > 1) for (const c of all) if (L.length < 8 && mines(c) && !L.includes(c)) L.push(c); if (!L.length) L = all.filter(c => c.weak).slice(0, 2);
    const busy = st.run > 0, v = q.value.trim();
    if (st.deep || busy) bar(busy ? (L.length ? (st.slow ? '正在向法院系統查詢，第一次約 20 秒…' : '繼續到法院系統核對…') : st.slow ? '正在向法院系統查詢，第一次約 20 秒…' : '正在找…') : L.length ? (L.length > 1 ? L.some(c => c.sib) ? '同一事件的不同訴訟分開列，一件一張卡' : '最可能是第一個，一件一張卡' : '') : '', busy); else bar('');
    const h = L.map(card).join('') + (!busy && !L.length ? `<div class="empty"><b>找不到這個案件</b><br>${st.err ? esc(st.err) : st.usErr ? '美國法院資料庫（CourtListener）現在沒有回應，所以這次查不到美國案卷，不代表沒有這個案件。請過一會再試。' : st.deep ? '知名案件、司法院裁判書的當事人、美國法院案卷都查過了。可以換當事人全名或案號再試。<br>還在偵查、或依法不公開的案件，法院系統不會有資料。' : '按鍵盤的「搜尋」到法院系統查。'}</div>` : '') + ((!st.deep || st.sure) && L.length && !busy ? `<button class="smore" id="deep">不是這個？到法院系統找「${esc(v)}」</button>` : '');
    if (h !== shown) { const op = new Set($$('.rc details[open]').map(d => d.dataset.id)); sr.innerHTML = h || (busy ? '<div class="skel"><i></i><b></b><b></b></div>' : ''); shown = h; $$('.rc details').forEach(d => { if (op.has(d.dataset.id)) d.open = true }); const dp = $('#deep'); if (dp) dp.onclick = () => run(true, true); L.forEach((c, i) => { const el = $$('.rc')[i]; $('.trk', el).onclick = () => c.mine ? go('case', { id: c.mine, tab: 'sum' }) : add(c, $('.trk', el)) }); window.__cs = Object.assign(window.__cs || {}, { L, at: performance.now(), busy, deep: st.deep }) }
    else if (window.__cs) Object.assign(window.__cs, { busy, deep: st.deep });
  };
  const keep = v => LS.set('srec', [v, ...LS.get('srec', []).filter(x => x !== v)].slice(0, 6));
  async function run(deep, force, auto) {
    const v = q.value.trim(); if (deep && !force && P.deep && P.v === v && (P.run > 0 || !P.err)) { if (!auto) { q.blur(); keep(v) } return } sx.hidden = !v; if (v.length < 2) { seq++; shown = ''; return intro() }
    const id = ++seq, alive = () => id === seq && cur() === me, no = CS.isNo(v); window.__cs = { q: v, t0: performance.now(), L: [], busy: true };
    if (deep && !auto) { q.blur(); keep(v) }
    const old = deep && !force && CS.mem(v), fresh = old && old.tw && Date.now() - old.at < 6 * 36e5; P = { run: 1, deep, v, ix: CS.local(v), us: old && old.us || [], tw: old && old.tw || [] }; paint(id);
    const done = () => { P.run--; paint(id) }, st = P, strong = () => st.ix[0] && st.ix[0].s >= 90 && (st.ix[0].c || st.ix[0].mine && !(st.ix[0].p || []).some(p => CS.N(p[1]) === CS.N(v)));   // 打的是人名、剛好是追蹤中案件的當事人：他可能還有別的訴訟，繼續查
    if (no) { await CS.index(); if (!alive()) return; st.ix = CS.byNo(v); paint(id) }
    if (deep && !force && !no) { await Promise.race([CS.index(), new Promise(ok => setTimeout(ok, 1500))]); if (!alive()) return; st.ix = CS.local(v) }
    if ((!deep && (strong() || no)) || (deep && !force && !no && strong())) { st.sure = strong(); return done() }      // 索引已經很確定：不用再等法院；不對可以按「不是這個」
    st.run++; let wp = no ? Promise.resolve(null) : CS.wiki(v).catch(() => null);
    wp.then(async w => { if (!alive() || !w) return done(); st.w = w;
      // 暱稱 → 本名，再查一次索引（例：某外號 → 維基轉址 → 本人）
      const one = CS.toks(v).length < 2, nm = [...new Set(w.tok.map(x => { const n = x.title.replace(/\s*[（(].*$/, ''); return one || x.whole ? n : v.replace(x.from, ' ' + n + ' ').trim() }).concat(one ? w.people : []))].filter(n => n !== v);      // 只換掉那一個詞，其他打的詞仍然要對得上 for (const n of nm.slice(0, 3)) for (const c of CS.local(n)) if (c.s >= 88 && !st.ix.some(x => x.id === c.id)) st.ix.push({ ...c, s: c.s - 6 }); const rest = CS.toks(v).filter(t => !CS.TOPIC.test(t));
      for (const x of w.cases.slice(0, 3)) for (const c of CS.local(x.t)) if (c.s >= 99 && !st.ix.some(y => y.id === c.id)) { const ok = rest.every(t => CS.N(x.s + x.t + x.r).includes(CS.N(t))); if (ok) st.ix.push({ ...c, s: c.s - 12 }) }
      st.ix.sort((a, b) => b.s - a.s); paint(id);
      if (!(strong() && st.ix[0].type === 'tw') && (w.en.length || !CS.CJK.test(v))) { st.run++; CS.usFind(v, w, L => { if (alive() && !st.us.length) { st.us = L; paint(id) } }).then(async L => { if (!alive()) return; st.us = L; if (L.length && st.deep) CS.mem(v, { us: L.map(c => ({ ...c, pg: undefined })) }); paint(id); for (const c of L.slice(0, 2)) { const p = await CS.portrait(c).catch(() => null); if (p) { c.img = { [p.name]: p }; paint(id) } } }).catch(e => { st.usErr = 1 }).finally(() => alive() && done()) }
      done() });
    if (deep && !fresh) { st.run++; const go1 = async () => { const w = await Promise.race([wp, new Promise(ok => setTimeout(() => ok(null), 900))]); if (!alive()) return;
        const latin = !CS.CJK.test(v); if (latin && w && w.en.length && !st.ix.some(c => c.type === 'tw' && c.s > 80)) return done();
        await CS.court(v, w ? w.people.filter(p => p === v.trim() || !v.includes(p)) : [], alive, r => { if (!alive()) return; if (r.slow) st.slow = true; if (r.cards) { if (r.cards.length || !old) st.tw = r.cards; st.slow = false; if (r.fin && !r.err && r.cards.length) CS.mem(v, { tw: r.cards }) } if (r.err) st.err = r.err; paint(id) }); if (alive()) done() };
      go1().catch(e => { st.err = e.message; alive() && done() }) }
    done();
  }
  let tm; q.oninput = () => { clearTimeout(tm); sx.hidden = !q.value; tm = setTimeout(() => { run(false); if (q.value.trim().length > 2) tm = setTimeout(() => { if (cur() === me && !(((P.ix || [])[0] || {}).s >= 90 && (P.ix[0].c || P.ix[0].mine))) run(true, false, true) }, 900) }, 220) };   // 停下來一秒就自動去法院查，不用按搜尋
  $('#sf').onsubmit = e => { e.preventDefault(); clearTimeout(tm); run(true) }; sx.onclick = () => { q.value = ''; sx.hidden = true; seq++; shown = ''; intro(); q.focus() };
  function card(c) {
    const im = Object.entries(c.img || {}), who = (c.p || []).filter(p => /被告|^$|受判決/.test(p[0])), lead = who.length ? who : c.p || [], pr = im.sort((a, b) => lead.findIndex(p => p[1] === a[0]) - lead.findIndex(p => p[1] === b[0]))[0] || (c.ph ? ['', { src: c.ph.src, by: c.ph.credit, lic: '', url: c.ph.url }] : null);
    const UC = x => { const D = { California: '加州', 'New York': '紐約', Texas: '德州', Washington: '華盛頓州', Virginia: '維吉尼亞', Florida: '佛州', Illinois: '伊利諾', Pennsylvania: '賓州', Georgia: '喬治亞', Michigan: '密西根', Ohio: '俄亥俄', Missouri: '密蘇里', Wisconsin: '威斯康辛', 'North Carolina': '北卡', Massachusetts: '麻州', Delaware: '德拉瓦', 'New Jersey': '紐澤西', Columbia: '哥倫比亞特區', Connecticut: '康乃狄克', Nevada: '內華達', Arizona: '亞利桑那', Colorado: '科羅拉多', Maryland: '馬里蘭', Utah: '猶他', Oregon: '奧勒岡', Hawaii: '夏威夷' }, W = { N: '北', S: '南', E: '東', W: '西', C: '中', M: '中' }; let m; if (/Supreme Court of the United States/.test(x)) return '聯邦最高法院'; if (/Court of Appeals/.test(x)) return (m = x.match(/(\w+) Circuit/)) ? `聯邦${({ First: '第一', Second: '第二', Third: '第三', Fourth: '第四', Fifth: '第五', Sixth: '第六', Seventh: '第七', Eighth: '第八', Ninth: '第九', Tenth: '第十', Eleventh: '第十一', Federal: '' })[m[1]] ?? m[1]}巡迴上訴法院` : '聯邦上訴法院'; m = x.match(/District Court,(?: ([NSEWCM])\.D\.)?(?: ?(?:D\.|District of))? ?(.+)$/); return m ? `${D[m[2].trim()] || m[2].trim()}${m[1] ? W[m[1]] + '區' : ''}聯邦地院` : x };
    const s0 = n => n.replace(/(股份有限公司|有限公司)$/, '').replace(/^英屬[一-鿿]{2,6}群島商/, '').replace(/^(財團法人)?證券投資人及期貨交易人保護中心$/, '投保中心'), civ = c.type === 'tw' && c.main && c.main.split(',')[0][3] !== 'M', pl = (c.p || []).filter(p => /^(原告|上訴人|聲請人|再審原告|自訴人)/.test(p[0])), df = (c.p || []).filter(p => /^(被告|被上訴人|相對人|再審被告)/.test(p[0]));
    const ppl = c.type === 'us' ? [c.en && c.en !== c.t ? c.en : (c.a || []).find(x => / v\. /.test(x) && x !== c.t) || '', c.court ? UC(c.court) : ''].filter(Boolean).join('・') : civ && pl.length && df.length ? `${s0(pl[0][1])} 對 ${s0(df[0][1])}` : lead.slice(0, 3).map(p => s0(p[1])).join('、') + (c.np > 3 ? ` 等 ${c.np} 人` : '');
    const tw = c.type !== 'us', no1 = tw && (c.no ? ((c.court || '').includes(c.no) ? c.court : `${c.court || ''} ${c.no}`) : (d0 => d0 ? `${d0[0]} ${d0[1]}` : '')((c.dk || [])[0])).trim(), kd = tw ? [c.cause, c.tier ? c.tier.replace(/法院$/, '') + '案號' : ''].filter(Boolean).join('・') : '';
    const tk = CS.toks(q.value).map(CS.N), me1 = (c.p || []).filter(p => p[0] && ((c.hit || []).some(h => CS.N(h) === CS.N(p[1])) || tk.some(t => t.length > 1 && CS.N(p[1]) === t))).slice(0, 2).map(p => `${s0(p[1])}在這件是${/被告/.test(p[0]) ? '被告' : /原告/.test(p[0]) ? '原告' : p[0]}`).join('、');
    const fx = (c.fix || []).map(f => `以「${f.to}」搜尋，你輸入的是「${f.from}」`).join('；'), sb1 = c.sib ? `和 ${c.sib.court.replace(/^臺灣/, '')} ${c.sib.no} 是不同訴訟，當事人有重疊（${c.sib.who.join('、')}${c.sib.n > c.sib.who.length ? `等 ${c.sib.n} 位` : ''}）` : '';
    const ini = (lead[0] || ['', c.t])[1], dk = [...(c.dk || [])].sort((a, b) => b[4] > a[4] ? 1 : -1), d = c.d || (c.sub || ''), id = esc(c.id);
    const minor = x => c.type === 'tw' && /年度(聲|抗|台抗|偵|審裁|補|司|救|促|全|附民|重附民|審附民|台聲|執|科控|刑補|國審強處|金附民|原附民|侵附民|簡附民|限出|訴訟參與|撤緩|毒抗|侵聲|訴聲)/.test(x[1]), sm0 = dk.filter(minor), big = sm0.length === dk.length ? dk : dk.filter(x => !minor(x)), sm = sm0.length === dk.length ? [] : sm0, row = x => `<div><b>${esc(c.type === 'us' ? UC(x[0]) : x[0].replace(/^臺灣/, ''))}</b><span>${esc(x[1])}</span></div>`;
    return `<article class="rc${c.mine ? ' mine' : ''}"><div class="rh">${pr ? `<img class="pt" src="${esc(pr[1].src)}" alt="${esc(pr[0])}" loading="lazy" referrerpolicy="no-referrer">` : `<span class="pt ph">${esc(initial(ini))}</span>`}<div class="rt"><h3>${esc(c.t)}</h3><div class="rm"><span>${c.type === 'us' ? '美國' : '台灣'}</span>${c.y ? `<span>${esc(c.y)}</span>` : ''}${c.st ? `<span>${esc(c.st)}</span>` : ''}</div></div></div>${fx ? `<p class="rp" style="color:var(--acc);font-weight:600">${esc(fx)}</p>` : ''}${d ? `<p class="rd">${esc(d)}</p>` : ''}${no1 ? `<p class="rp" style="color:var(--ink);font-weight:600">${esc(no1)}</p>` : ''}${kd || me1 ? `<p class="rp">${esc([kd, me1].filter(Boolean).join('・'))}</p>` : ''}${ppl ? `<p class="rp">${esc(ppl)}</p>` : ''}${c.why ? `<p class="rp">${esc(c.why)}</p>` : ''}${sb1 ? `<p class="rw">${esc(sb1)}</p>` : ''}${c.weak ? '<p class="rw">只在裁判內文提到，不是當事人，可能不是你要的</p>' : ''}
      <div class="ra"><details data-id="${id}"><summary>${c.type === 'us' ? `案卷 ${dk.length}` : `各審案號 ${big.length}${sm.length ? `<em>＋附隨裁定 ${sm.length}</em>` : ''}`}</summary><div class="dkl">${big.slice(0, 40).map(row).join('')}${sm.length ? `<p class="dkh">附隨裁定（羈押、限制出境、參與沒收等，同一案件）</p>${sm.slice(0, 40).map(row).join('')}` : ''}${c.u ? `<a href="${esc(c.u)}" target="_blank" rel="noopener">簡介來源：維基百科（CC BY-SA）</a>` : ''}${(c.news || []).map(n => `<a href="${esc(n.u)}" target="_blank" rel="noopener">新聞：${esc(n.t)}</a>`).join('')}<small>案號來源：${c.type === 'us' ? 'CourtListener（RECAP）' : '司法院裁判書系統的歷審清單，不是用姓名湊的'}</small></div></details><button class="trk" type="button">${c.mine ? '打開' : '追蹤'}</button></div>${pr ? `<a class="cr" href="${esc(pr[1].url || '#')}" target="_blank" rel="noopener">照片：${esc([pr[0], pr[1].by, pr[1].lic].filter(Boolean).join('・'))}</a>` : ''}</article>` }
  async function add(c, b) {
    b.disabled = true; b.textContent = '加入中'; try { CS.wake(); const kws = [...new Set([c.t.replace(/(案件|事件|案)$/, ''), ...(c.p || []).filter(p => /被告|^$/.test(p[0])).slice(0, 2).map(p => p[1].replace(/(股份有限公司|有限公司)$/, ''))])].filter(x => x.length >= 2 && x.length <= 14).slice(0, 4);
      const j = c.type === 'us' ? await gas('add', { name: c.t.slice(0, 60), kw: (c.p || []).map(p => p[1]).filter(x => !/^(united states|u\.?s)/i.test(x)).slice(0, 2).join(','), dockets: c.dk.slice(0, 6).map(d => d[2]).join(','), mac: CS.macOn() ? 1 : 0 })
        : await gas('add', { type: 'tw', main: c.main, name: c.t.slice(0, 60), court: c.court, no: c.no, kw: kws.join(' '), dk: CS.keysOf(c).slice(0, 60).join(';'), mac: CS.macOn() ? 1 : 0 });
      STACK = [['home'], ['prep', { c: j.case, t0: Date.now(), mac: j.kick === 'mac' }]]; render() } catch (e) { toast(e.message); b.disabled = false; b.textContent = '追蹤' } }
};
