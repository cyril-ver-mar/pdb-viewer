/* «Акты внедрения»: один белок и его комплексы с лигандами (complex.html?c=trpv1&l=amg-9810).
   Настройка — structures/_vnedrenie/<c>/complex.json; файлы лежат рядом. Пустое поле file → ищем base + расширения.
   Координаты и заряды из файлов не меняются; перекрывающиеся атомы не удаляются. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const Q = new URLSearchParams(location.search);
  const BODY = document.body;
  // короткая страница (trpv1.html) задаёт материал в <body data-complex>; иначе ?c=
  const FIXED = BODY.getAttribute('data-complex') || '';
  const CID = (FIXED || Q.get('c') || 'trpv1').replace(/[^a-z0-9_-]/gi, '') || 'trpv1';
  // ссылка для учеников: <body data-student> (trpv1.html) или &s=1 — без выхода в каталог, раздел и на страницу учителя
  const STUDENT = BODY.hasAttribute('data-student') || Q.get('s') === '1';
  if (STUDENT) {
    document.documentElement.classList.add('cx-student');
    BODY.setAttribute('data-ui-noback', '');
    // до сборки шапки (ui.js собирает её по DOMContentLoaded): убрать ссылки наружу из «⋯ Ещё» и шапки
    document.querySelectorAll('a[data-ui-more], header.top nav, details[data-fold="cx-files"]').forEach(el => el.remove());
  }
  const DIR = 'structures/_vnedrenie/' + CID + '/';
  const FMT = { pdb: 'pdb', ent: 'pdb', cif: 'cif', mmcif: 'cif', mae: 'mae', sdf: 'sdf', mol: 'sdf', mol2: 'mol2', xyz: 'xyz', pdbqt: 'pdbqt' };
  const EXT_PROT = ['pdb', 'cif', 'mae'];
  const EXT_LIG = ['sdf', 'mol2', 'mae', 'pdb', 'mol', 'cif'];
  const AA = ['ALA', 'ARG', 'ASN', 'ASP', 'CYS', 'GLN', 'GLU', 'GLY', 'HIS', 'ILE', 'LEU', 'LYS', 'MET', 'PHE', 'PRO', 'SER', 'THR', 'TRP', 'TYR', 'VAL',
    'HID', 'HIE', 'HIP', 'HSD', 'HSE', 'HSP', 'CYX', 'ASH', 'GLH', 'LYN', 'SEC', 'MSE', 'ACE', 'NME', 'NMA'];
  const WAT = ['HOH', 'WAT', 'H2O', 'SOL', 'TIP3', 'T3P', 'SPC', 'DOD'];
  const AAS = new Set(AA), WATS = new Set(WAT);
  const CARBON = { greenCarbon: '#16a34a', magentaCarbon: '#c026d3', orangeCarbon: '#ea580c', cyanCarbon: '#0891b2', yellowCarbon: '#ca8a04', purpleCarbon: '#7c3aed' };
  const DEF = { pocket: true, labels: true, surf: false, color: 'chain', dist: '5', spin: false };

  let CFG = null, viewer = null, cur = 'protein';
  const files = {};       // id → {name, text, fmt} | null
  let protModel = null, ligModel = null, view = null;
  const st = Object.assign({}, DEF);

  function err(msg) { const e = $('cxErr'); e.hidden = !msg; e.textContent = msg || ''; }
  function bg() { return getComputedStyle(document.documentElement).getPropertyValue('--ui-surface').trim() || '#ffffff'; }
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function extOf(n) { const m = /\.([a-z0-9]+)$/i.exec(n || ''); return m ? m[1].toLowerCase() : ''; }
  function candidates(slot, exts) { return slot.file ? [slot.file] : exts.map(e => slot.base + '.' + e); }
  function expect(slot, exts) { return slot.file ? slot.file : slot.base + '.' + exts[0] + ' (или ' + exts.slice(1).map(e => '.' + e).join(', ') + ')'; }

  async function fetchOne(name) {
    try {
      const r = await fetch(DIR + name, { cache: 'no-cache' });
      if (!r.ok) return null;
      const text = await r.text();
      if (!text.trim() || /^\s*<!doctype html/i.test(text)) return null;
      return { name, text, fmt: FMT[extOf(name)] || 'pdb' };
    } catch (e) { return null; }
  }
  async function fetchFirst(names) {
    const got = await Promise.all(names.map(fetchOne));
    return got.find(Boolean) || null;
  }

  function addModel(f) {
    if (f.fmt === 'mae') {
      if (!window.PVMae) throw new Error('Не подключён assets/mae.js');
      const sc = PVMae.to3Dmol(f.text);
      const m = viewer.addModel(); m.addAtoms(sc.atoms); return m;
    }
    return viewer.addModel(f.text, f.fmt, { keepH: true, assignBonds: true });
  }
  const atomsOf = m => (m ? m.selectedAtoms({}) : []);
  const protCount = m => atomsOf(m).filter(a => AAS.has(String(a.resn).toUpperCase())).length;

  // ---------- сцена ----------
  function sels() {
    const lig = cur !== 'protein' ? CFG.ligands.find(l => l.id === cur) : null;
    if (!view) return null;
    const pm = view.complex ? ligModel : protModel;
    const prot = pm ? { model: pm, resn: AA } : null;
    let ligSel = null;
    if (ligModel) {
      const idx = atomsOf(ligModel).filter(a => !view.complex || (!AAS.has(String(a.resn).toUpperCase()) && !WATS.has(String(a.resn).toUpperCase()))).map(a => a.index);
      if (idx.length) ligSel = { model: ligModel, index: idx };
    }
    // карман считаем сами: within у 3Dmol не работает между разными моделями (белок и лиганд — отдельные файлы)
    let pocket = null;
    if (prot && ligSel) {
      const key = cur + '|' + st.dist + '|' + (view.complex ? 1 : 0);
      if (!view.pk || view.pk.key !== key) view.pk = { key, idx: pocketIdx(pm, viewer.selectedAtoms(ligSel), +st.dist) };
      if (view.pk.idx.length) pocket = { model: pm, index: view.pk.idx };
    }
    return { lig, pm, prot, ligSel, pocket };
  }
  function pocketIdx(pm, lig, d) {
    const d2 = d * d, res = new Map(), hit = new Set();
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (const b of lig) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); z0 = Math.min(z0, b.z); x1 = Math.max(x1, b.x); y1 = Math.max(y1, b.y); z1 = Math.max(z1, b.z); }
    for (const a of atomsOf(pm)) {
      if (!AAS.has(String(a.resn).toUpperCase())) continue;
      const k = (a.chain || '') + '|' + a.resi + '|' + (a.icode || '');
      if (!res.has(k)) res.set(k, []);
      res.get(k).push(a.index);
      if (hit.has(k) || a.x < x0 - d || a.x > x1 + d || a.y < y0 - d || a.y > y1 + d || a.z < z0 - d || a.z > z1 + d) continue;
      for (const b of lig) { const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z; if (dx * dx + dy * dy + dz * dz <= d2) { hit.add(k); break; } }
    }
    // неполярные водороды кармана (H у углерода) не рисуем — меньше «ежа» на экране; полярные H остаются
    const byIdx = new Map(atomsOf(pm).map(a => [a.index, a]));
    const out = [];
    for (const k of hit) for (const i of res.get(k)) {
      const a = byIdx.get(i);
      if (a && String(a.elem).toUpperCase() === 'H' && (a.bonds || []).some(j => { const b = byIdx.get(j); return b && String(b.elem).toUpperCase() === 'C'; })) continue;
      out.push(i);
    }
    return out;
  }
  function cartoon() {
    if (st.color === 'spectrum') return { cartoon: { color: 'spectrum' } };
    if (st.color === 'ss') return { cartoon: { colorscheme: 'ssJmol' } };
    if (st.color === 'grey') return { cartoon: { color: '#b8c2d0' } };
    return { cartoon: { colorscheme: 'chain' } };
  }
  function draw() {
    if (!viewer || !view) return;
    const S = sels();
    viewer.removeAllLabels(); viewer.removeAllSurfaces();
    viewer.setStyle({}, {});
    if (S.pm) {
      const cs = cartoon(); if (S.ligSel) cs.cartoon.opacity = 0.75; // лиганд в кармане не прячется за лентой
      viewer.setStyle({ model: S.pm, resn: AA }, cs);
      // прочие группы белкового файла (кофакторы, исходный лиганд) — тонкие серые палочки, вода скрыта
      // липиды и прочие группы белкового файла: без водородов у углерода, чтобы не заслоняли карман
      const pa = atomsOf(S.pm), isCH = a => String(a.elem).toUpperCase() === 'H' && (a.bonds || []).some(j => { const b = pa[j]; return b && String(b.elem).toUpperCase() === 'C'; });
      const het = pa.filter(a => !AAS.has(String(a.resn).toUpperCase()) && !WATS.has(String(a.resn).toUpperCase()) && !isCH(a)).map(a => a.index);
      if (het.length && !(view.complex)) viewer.setStyle({ model: S.pm, index: het }, { stick: { radius: 0.1, colorscheme: 'grayCarbon' } });
      if (S.pm === protModel && protCount(protModel) < 30) viewer.setStyle({ model: protModel }, { stick: { radius: 0.15 } }); // не белок — палочки
    }
    if (S.ligSel) {
      const c = (S.lig && S.lig.carbon) || 'greenCarbon';
      viewer.setStyle(S.ligSel, { stick: { radius: 0.2, colorscheme: c }, sphere: { scale: 0.25, colorscheme: c } });
    }
    if (S.pocket && st.pocket) {
      viewer.addStyle(S.pocket, { stick: { radius: 0.13, colorscheme: 'grayCarbon' } });
      if (st.labels) viewer.addResLabels(S.pocket, { font: 'sans-serif', fontSize: innerWidth < 600 ? 10 : 12, fontColor: '#111827', showBackground: true, backgroundColor: '#ffffff', backgroundOpacity: 0.8, borderThickness: 0, inFront: true, alignment: 'center' });
      if (st.surf) viewer.addSurface($3Dmol.SurfaceType.VDW, { opacity: 0.45, color: '#93c5fd' }, S.pocket, S.pocket);
    }
    viewer.render();
    syncTools(S);
    info(S);
  }
  function focus() {
    const S = sels(); if (!S) return;
    if (S.ligSel) {
      viewer.zoomTo(S.ligSel); if (S.pm) viewer.zoom(0.55);
    } else viewer.zoomTo();
    viewer.render();
  }
  function whole() { viewer.zoomTo(); viewer.render(); }

  async function show(id) {
    cur = CFG.ligands.some(l => l.id === id) ? id : 'protein';
    const q = new URLSearchParams(location.search); if (!FIXED) q.set('c', CID); if (cur === 'protein') q.delete('l'); else q.set('l', cur);
    const qs = q.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
    [...$('cxSwitch').children].forEach(b => b.classList.toggle('on', b.dataset.id === cur));
    [...$('cxSwitch').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.id === cur ? 'true' : 'false'));
    const lig = cur === 'protein' ? null : CFG.ligands.find(l => l.id === cur);
    const lf = lig ? files[lig.id] : null;
    const pf = files.protein;
    err('');
    if (ligModel) { viewer.removeModel(ligModel); ligModel = null; }
    if (!pf && !lf) {
      view = null;
      if (protModel) { viewer.removeModel(protModel); protModel = null; }
      viewer.clear(); viewer.render();
      placeholder(lig);
      $('cxBadge').textContent = '';
      syncTools(null); info(null);
      return;
    }
    $('cxPh').hidden = true;
    try {
      if (pf && !protModel) protModel = addModel(pf);
      if (lf) ligModel = addModel(lf);
    } catch (e) { console.warn(e); err('Не удалось прочитать файл: ' + e.message); }
    const complex = !!(ligModel && protCount(ligModel) > 100);
    view = { complex };
    if (protModel) viewer.setStyle({ model: protModel }, {});
    $('cxBadge').textContent = lig ? (lf ? lig.title + (pf || complex ? ' · комплекс с белком' : ' · без белка') : lig.title + ': файл ещё не загружен') : (CFG.protein.title || 'Белок');
    draw();
    if (lig && lf) focus(); else whole();
  }
  function placeholder(lig) {
    const ph = $('cxPh'); ph.hidden = false;
    const need = ['<code>' + esc(expect(CFG.protein, EXT_PROT)) + '</code> — белок'];
    if (lig) need.push('<code>' + esc(expect(lig, EXT_LIG)) + '</code> — ' + esc(lig.title));
    else need.push('лиганды: ' + CFG.ligands.map(l => '<code>' + esc(l.file || l.base + '.sdf') + '</code>').join(', '));
    $('cxPhT').textContent = 'Файлы ещё не загружены';
    $('cxPhP').innerHTML = 'Как только файлы появятся в папке <code>' + esc(DIR) + '</code>, здесь откроется модель.<br>' + need.join('<br>');
  }
  function syncTools(S) {
    const hasLig = !!(S && S.ligSel), hasPocket = !!(S && S.pocket);
    $('bPocket').disabled = !hasPocket; $('bLabels').disabled = !hasPocket || !st.pocket; $('bSurf').disabled = !hasPocket || !st.pocket;
    $('bFocus').disabled = !hasLig; $('bWhole').disabled = !S; $('bSpin').disabled = !S; $('bReset').disabled = !S;
    $('bPocket').setAttribute('aria-pressed', String(st.pocket)); $('bLabels').setAttribute('aria-pressed', String(st.labels));
    $('bSurf').setAttribute('aria-pressed', String(st.surf)); $('bSpin').setAttribute('aria-pressed', String(st.spin));
    $('cxColor').value = st.color; $('cxDist').value = st.dist;
  }
  function formula(atoms) {
    const n = {}; atoms.forEach(a => { const e = String(a.elem || '').replace(/^(.)(.*)$/, (m, x, y) => x.toUpperCase() + y.toLowerCase()); n[e] = (n[e] || 0) + 1; });
    const keys = Object.keys(n).sort((a, b) => (a === 'C' ? -2 : a === 'H' ? -1 : 0) - (b === 'C' ? -2 : b === 'H' ? -1 : 0) || a.localeCompare(b));
    return keys.map(k => k + (n[k] > 1 ? '<sub>' + n[k] + '</sub>' : '')).join('');
  }
  function info(S) {
    const box = $('cxInfo');
    const lig = cur === 'protein' ? null : CFG.ligands.find(l => l.id === cur);
    let h = '<h3>' + esc(lig ? lig.title : (CFG.protein.title || 'Белок')) + '</h3>';
    if (!S) { h += '<p class="res">Файлы ещё не загружены — модель появится автоматически, когда их положат в папку раздела.</p>' + (CFG.desc ? '<p class="res cx-desc2">' + esc(CFG.desc) + '</p>' : ''); box.innerHTML = h; return; }
    if (lig && !files[lig.id]) h += '<p class="res">Файл лиганда ещё не загружен — показан только белок.</p>';
    if (S.ligSel) {
      const la = viewer.selectedAtoms(S.ligSel);
      const heavy = la.filter(a => String(a.elem).toUpperCase() !== 'H').length;
      h += '<p>Формула (по атомам файла): <b>' + formula(la) + '</b> · тяжёлых атомов: ' + heavy + (la.length === heavy ? ' · в файле нет водородов' : '') + '</p>';
    }
    if (S.pocket) {
      const seen = new Map();
      viewer.selectedAtoms(S.pocket).forEach(a => { const k = (a.chain || '') + ':' + a.resn + a.resi; if (!seen.has(k)) seen.set(k, { c: a.chain || '', t: String(a.resn).charAt(0) + String(a.resn).slice(1).toLowerCase() + a.resi, r: +a.resi }); });
      const list = [...seen.values()].sort((a, b) => a.c.localeCompare(b.c) || a.r - b.r);
      const chains = new Set(list.map(x => x.c)).size;
      h += '<p>Остатки кармана (≤ ' + st.dist + ' Å от лиганда): <b>' + list.length + '</b></p>';
      if (list.length) h += '<p class="res">' + list.map(x => (chains > 1 && x.c ? x.c + ':' : '') + x.t).join(', ') + '</p>';
    }
    if (S.pm) {
      const pa = atomsOf(S.pm);
      const ch = new Set(pa.filter(a => AAS.has(String(a.resn).toUpperCase())).map(a => a.chain)).size;
      h += '<p class="res">Белок: ' + pa.length + ' атомов' + (ch ? ', цепей: ' + ch : '') + (view.complex ? ' (из файла комплекса)' : '') + '.</p>';
    }
    if (!S.pm && S.ligSel) h += '<p class="res">Файла белка пока нет — лиганд показан отдельно.</p>';
    if (CFG.desc) h += '<p class="res cx-desc2">' + esc(CFG.desc) + '</p>';
    box.innerHTML = h;
  }
  function fileList() {
    if (!$('cxFiles')) return; // у ученика блока «Файлы» нет
    const rows = [{ t: CFG.protein.title || 'Белок', slot: CFG.protein, f: files.protein, ex: EXT_PROT }]
      .concat(CFG.ligands.map(l => ({ t: l.title, slot: l, f: files[l.id], ex: EXT_LIG })));
    $('cxFiles').innerHTML = rows.map(r => '<li><span class="st ' + (r.f ? 'ok">✓' : 'no">—') + '</span><b>' + esc(r.t) + '</b> ' +
      (r.f ? '<code>' + esc(r.f.name) + '</code>' : '<span class="no">ожидается <code>' + esc(expect(r.slot, r.ex)) + '</code></span>') + '</li>').join('');
    $('cxFilesNote').innerHTML = 'Папка: <code>' + esc(DIR) + '</code>. Лиганды — в координатах белка (из докинга или кристалла). Файл лиганда может быть и целым комплексом: белок возьмётся из него.';
  }
  function switcher() {
    const box = $('cxSwitch'); box.innerHTML = '';
    const mk = (id, t, color, miss) => {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.id = id;
      if (miss) b.classList.add('miss');
      b.innerHTML = '<span class="dot" style="--c:' + color + '"></span><span></span>';
      b.lastChild.textContent = t; b.onclick = () => show(id); box.appendChild(b);
    };
    mk('protein', CFG.protein.title || 'Белок', '#94a3b8', !files.protein);
    CFG.ligands.forEach(l => mk(l.id, l.title, CARBON[l.carbon] || '#16a34a', !files[l.id]));
  }

  // ---------- управление ----------
  function wire() {
    $('bPocket').onclick = () => { st.pocket = !st.pocket; draw(); };
    $('bLabels').onclick = () => { st.labels = !st.labels; draw(); };
    $('bSurf').onclick = () => { st.surf = !st.surf; draw(); };
    $('bFocus').onclick = focus;
    $('bWhole').onclick = whole;
    $('bSpin').onclick = () => { st.spin = !st.spin; viewer.spin(st.spin ? 'y' : false, 0.6); syncTools(sels()); };
    $('bReset').onclick = () => { Object.assign(st, DEF); viewer.spin(false); draw(); if (sels() && sels().ligSel) focus(); else whole(); };
    $('cxColor').onchange = e => { st.color = e.target.value; draw(); };
    $('cxDist').onchange = e => { st.dist = e.target.value; draw(); };
    window.addEventListener('ui-theme', () => { if (viewer) { viewer.setBackgroundColor(bg()); viewer.render(); } });
    window.addEventListener('resize', () => { if (viewer) { viewer.resize(); viewer.render(); } });
  }
  function studentBar() {
    // «Разделы» и «←» убраны; в «⋯» остаётся только тема
    document.querySelectorAll('.ui-bar .ui-sec-btn, .ui-bar a.ui-back, .ui-bar .ui-orig a').forEach(el => el.remove());
    const t = document.querySelector('.ui-bar .ui-title'); if (t && CFG) t.textContent = CFG.short || CFG.title;
  }
  function backLink() {
    if (STUDENT) return studentBar();
    const a = document.querySelector('.ui-bar a.ui-back');
    if (!a) return;
    a.href = 'vnedrenie.html'; a.setAttribute('aria-label', '← Акты внедрения');
    const l = a.querySelector('.ui-lbl'); if (l) l.textContent = 'Акты внедрения';
  }

  async function start() {
    backLink();
    try {
      const r = await fetch(DIR + 'complex.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error('нет ' + DIR + 'complex.json');
      CFG = await r.json();
    } catch (e) { err('Не найден материал «' + CID + '»: ' + e.message); $('cxTitle').textContent = 'Материал не найден'; return; }
    $('cxTitle').textContent = CFG.title + (CFG.short ? ' (' + CFG.short + ')' : '');
    $('cxDesc').textContent = CFG.desc || '';
    document.title = STUDENT ? CFG.title + (CFG.short ? ' (' + CFG.short + ')' : '') : CFG.title + ' — Акты внедрения';
    if (STUDENT) studentBar();
    viewer = $3Dmol.createViewer($('cxViewer'), (window.gl3dConfig || Object)({ backgroundColor: bg(), antialias: true }));
    wire();
    $('cxBadge').textContent = 'Загрузка…';
    const jobs = [fetchFirst(candidates(CFG.protein, EXT_PROT)).then(f => { files.protein = f; })]
      .concat(CFG.ligands.map(l => fetchFirst(candidates(l, EXT_LIG)).then(f => { files[l.id] = f; })));
    await Promise.all(jobs);
    switcher(); fileList();
    window.cxViewer = { student: STUDENT, viewer, files, state: st, cfg: CFG, show, sels: () => sels(), get cur() { return cur; }, get complex() { return !!(view && view.complex); } };
    await show(Q.get('l') || 'protein');
    document.documentElement.classList.add('cx-ready');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
