/* Редактор учебника (страница без ссылок на неё). Сохраняет structures/_book/book.json и файлы
   структур одним коммитом через GitHub Git Data API с fine-grained токеном учителя.
   Токен: sessionStorage (по умолчанию) или localStorage («Запомнить»); в URL и в файлы не попадает. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const B = window.PVBook;
  const TOK_KEY = 'book-admin-gh-token';
  const DRAFT_KEY = 'book-admin-draft';
  const FILES_DIR = 'structures/_book/files';
  const BRANCH = 'main';
  const STYLES = { '': 'Авто', stick: 'Палочки', ballstick: 'Шарики и палочки', sphere: 'Сферы', line: 'Линии', cartoon: 'Лента (белки)' };
  const ACCEPT = '.pdb,.ent,.sdf,.mol,.mol2,.xyz,.cif,.mmcif,.pqr,.gro,.mae,.maegz';
  // репозиторий: <владелец>.github.io/<репозиторий>/… ; иначе — исходный репозиторий сайта
  const REPO = (function () {
    const m = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname);
    const seg = location.pathname.split('/').filter(Boolean)[0];
    if (m && seg && !/\.html$/.test(seg)) return m[1] + '/' + seg;
    return 'cyril-ver-mar/pdb-viewer';
  })();

  let book = null, baseText = '', baseBook = null;
  let CH = 1, SEC = 'm';
  const open = new Set();
  const pending = new Map(); // путь → { b64, size, name }
  let dirty = false;

  // ---------- мелочи ----------
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e[k] = v;
      else if (k === 'value') e.value = v;
      else if (k === 'checked') e.checked = !!v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : String(k));
    return e;
  }
  function toast(t, ms) { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), ms || 2500); }
  function msg(text, kind) { $('msg').innerHTML = ''; if (text) $('msg').appendChild(h('div', { class: 'note ' + (kind || '') }, text)); }
  const bookText = () => JSON.stringify(book, null, 1) + '\n';
  function siteBase() { return location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, ''); }
  function abs(rel) { return siteBase() + rel; }
  function chapter() { return book.chapters.find(c => c.n === CH) || book.chapters[0]; }
  function list(ch, sec) { const k = B.SECTIONS[sec || SEC].key; ch = ch || chapter(); return (ch[k] = ch[k] || []); }
  function markDirty() {
    dirty = true;
    $('dirty').textContent = '· есть несохранённые изменения' + (pending.size ? ' (новых файлов: ' + pending.size + ')' : '');
    $('bSave').disabled = false;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ base: baseText, book })); } catch (e) { /* переполнено */ }
  }
  function markClean() {
    dirty = false; $('dirty').textContent = ''; $('bSave').disabled = true;
    try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* нет доступа */ }
  }
  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- токен ----------
  function getTok() { try { return sessionStorage.getItem(TOK_KEY) || localStorage.getItem(TOK_KEY) || ''; } catch (e) { return ''; } }
  function putTok(t, remember) {
    try {
      sessionStorage.removeItem(TOK_KEY); localStorage.removeItem(TOK_KEY);
      if (t) (remember ? localStorage : sessionStorage).setItem(TOK_KEY, t);
    } catch (e) { /* приватный режим */ }
    tokState();
  }
  function tokState() {
    let where = '';
    try { where = localStorage.getItem(TOK_KEY) ? 'запомнен на этом устройстве' : sessionStorage.getItem(TOK_KEY) ? 'до закрытия вкладки' : ''; } catch (e) { /* */ }
    $('tokState').textContent = where ? '· токен есть, ' + where : '· токена нет';
  }
  $('repoName').textContent = REPO;
  try { $('tokRemember').checked = !!localStorage.getItem(TOK_KEY); } catch (e) { /* */ }
  if (getTok()) $('tok').value = getTok(); else $('tokBox').open = true;
  tokState();
  $('tok').addEventListener('change', () => putTok($('tok').value.trim(), $('tokRemember').checked));
  $('tokRemember').addEventListener('change', () => putTok($('tok').value.trim(), $('tokRemember').checked));
  $('bTokForget').onclick = () => { $('tok').value = ''; putTok(''); $('tokMsg').textContent = 'Токен удалён из браузера.'; };
  $('bTokCheck').onclick = async () => {
    putTok($('tok').value.trim(), $('tokRemember').checked);
    $('tokMsg').textContent = 'Проверяю…';
    try {
      const r = await gh('GET', '');
      const can = r.permissions ? r.permissions.push : null;
      $('tokMsg').textContent = can === false ? 'Токен видит репозиторий, но без права записи. Нужно Contents: Read and write.' : '✔ Доступ к ' + r.full_name + ' есть, можно сохранять.';
    } catch (e) { $('tokMsg').textContent = '✗ ' + e.message; }
  };

  // ---------- GitHub API ----------
  async function gh(method, path, body, accept) {
    const tok = getTok();
    if (!tok) throw new Error('Нет токена GitHub — вставьте его в блок «Доступ к GitHub».');
    const r = await fetch('https://api.github.com/repos/' + REPO + path, {
      method, cache: 'no-store',
      headers: Object.assign({ Authorization: 'Bearer ' + tok, Accept: accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined
    });
    if (!r.ok) {
      let t = ''; try { t = (await r.json()).message || ''; } catch (e) { /* */ }
      const m = r.status === 401 ? 'Токен не принят (неверный или истёк срок). Создайте новый.'
        : r.status === 403 ? 'Нет прав на запись. Токен должен быть выдан на ' + REPO + ' с Contents: Read and write.' + (t ? ' (' + t + ')' : '')
        : r.status === 404 ? 'Репозиторий или файл не найден для этого токена. Проверьте, что в токене выбран ' + REPO + '.'
        : r.status === 409 || r.status === 422 ? 'GitHub отклонил запись (' + (t || r.status) + '). Возможно, репозиторий только что изменился — попробуйте ещё раз.'
        : 'GitHub ответил ' + r.status + (t ? ': ' + t : '');
      const e = new Error(m); e.status = r.status; throw e;
    }
    if (r.status === 204) return null;
    return accept && accept.includes('raw') ? r.text() : r.json();
  }
  async function remoteBookText(ref) {
    try { return await gh('GET', '/contents/' + encodeURI(B.BOOK_PATH) + '?ref=' + encodeURIComponent(ref || BRANCH), null, 'application/vnd.github.raw+json'); }
    catch (e) { if (e.status === 404) return ''; throw e; }
  }
  function refs(bk) {
    const out = new Set();
    const add = p => { for (const it of (p && p.items) || []) if (it && typeof it.s === 'string' && it.s.startsWith('pdb:' + FILES_DIR + '/')) out.add(it.s.slice(4).replace(/#.*$/, '')); };
    for (const ch of (bk && bk.chapters) || []) {
      for (const s of ch.materials || []) add(s);
      for (const k of ['tasks', 'tests', 'questions']) for (const s of ch[k] || []) { add(s.cond); add(s.ans); }
    }
    return out;
  }
  async function save() {
    if (!getTok()) { $('tokBox').open = true; msg('Чтобы сохранить на GitHub, нужен токен (блок «Доступ к GitHub»). Или «Скачать JSON» и загрузить файл вручную.', 'warn'); return false; }
    $('bSave').disabled = true; msg('Сохраняю на GitHub…');
    try {
      const ref = await gh('GET', '/git/ref/heads/' + BRANCH);
      const head = ref.object.sha;
      const remote = await remoteBookText(head);
      if (remote && baseText && remote !== baseText && remote !== bookText()) {
        if (!confirm('Учебник на GitHub изменился после того, как вы открыли редактор (например, на другом устройстве). Перезаписать его вашей версией?')) { msg('Сохранение отменено. Обновите страницу, чтобы взять свежую версию (ваши правки останутся в черновике).', 'warn'); $('bSave').disabled = false; return false; }
      }
      const commit = await gh('GET', '/git/commits/' + head);
      const now = refs(book);
      const tree = [];
      for (const [path, f] of pending) {
        if (!now.has(path)) continue; // файл добавили и тут же убрали
        const blob = await gh('POST', '/git/blobs', { content: f.b64, encoding: 'base64' });
        tree.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
      }
      const before = refs(baseBook);
      const gone = [...before].filter(p => !now.has(p) && !pending.has(p));
      for (const p of gone) tree.push({ path: p, mode: '100644', type: 'blob', sha: null });
      const text = bookText();
      tree.push({ path: B.BOOK_PATH, mode: '100644', type: 'blob', content: text });
      const t = await gh('POST', '/git/trees', { base_tree: commit.tree.sha, tree });
      const added = tree.length - 1 - gone.length;
      const message = 'Учебник: правки из редактора' + (added ? ', файлов: +' + added : '') + (gone.length ? ', −' + gone.length : '');
      const c = await gh('POST', '/git/commits', { message, tree: t.sha, parents: [head] });
      await gh('PATCH', '/git/refs/heads/' + BRANCH, { sha: c.sha, force: false });
      baseText = text; baseBook = JSON.parse(text); pending.clear(); markClean();
      msg(h('span', {}, '✔ Сохранено (коммит ', h('code', {}, c.sha.slice(0, 7)), '). Через 1–2 минуты GitHub Actions опубликует сайт, после этого ссылки начнут показывать новые рисунки.'), 'ok');
      render();
      return true;
    } catch (e) {
      console.warn(e); msg('Не удалось сохранить: ' + e.message, 'err'); $('bSave').disabled = false; return false;
    }
  }
  $('bSave').onclick = save;

  // ---------- экспорт / импорт ----------
  $('bExport').onclick = () => {
    const a = h('a', { href: URL.createObjectURL(new Blob([bookText()], { type: 'application/json' })), download: 'book.json' });
    document.body.appendChild(a); a.click(); a.remove();
    if (pending.size) msg('В JSON нет новых файлов структур (' + pending.size + '). При ручной загрузке положите их на GitHub по путям: ' + [...pending.keys()].join(', '), 'warn');
  };
  $('fImport').onchange = async () => {
    const f = $('fImport').files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!j || !Array.isArray(j.chapters)) throw new Error('это не файл учебника (нет chapters)');
      book = j; markDirty(); render(); toast('JSON загружен. Нажмите «Сохранить на GitHub».');
    } catch (e) { msg('Не удалось прочитать JSON: ' + e.message, 'err'); }
    $('fImport').value = '';
  };

  // ---------- QR (как на странице учителя) ----------
  function makeQR(text) { const n = new TextEncoder().encode(text).length; const q = qrcode(0, n < 600 ? 'M' : 'L'); q.addData(text, 'Byte'); q.make(); return q; }
  function drawQR(canvas, text) {
    const ctx = canvas.getContext('2d'); const W = canvas.width;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, W);
    const q = makeQR(text), n = q.getModuleCount(), quiet = 4;
    const cell = Math.floor(W / (n + quiet * 2)) || 1, off = Math.floor((W - cell * n) / 2);
    ctx.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) ctx.fillRect(off + c * cell, off + r * cell, cell, cell);
    canvas.dataset.ok = '1';
  }
  function qrPNG(text, title) {
    const q = makeQR(text), n = q.getModuleCount(), quiet = 4;
    const cell = Math.max(8, Math.ceil(1600 / (n + quiet * 2)));
    const S = cell * (n + quiet * 2), cap = title ? Math.round(S * 0.11) : 0;
    const c = document.createElement('canvas'); c.width = S; c.height = S + cap;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + quiet) * cell, (r + quiet) * cell, cell, cell);
    if (title) {
      let fs = Math.round(cap * 0.5); x.font = 'bold ' + fs + 'px sans-serif';
      while (x.measureText(title).width > S * 0.92 && fs > 10) { fs -= 2; x.font = 'bold ' + fs + 'px sans-serif'; }
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(title, S / 2, S + cap * 0.35);
    }
    return c.toDataURL('image/png');
  }
  function safeName(s) { return String(s || 'qr').replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '_').slice(0, 80); }
  function linkBlock(url, title, withQR) {
    const inp = h('input', { value: url, readonly: true, 'data-link': '1' });
    const copy = h('button', { type: 'button', class: 'btn sm', onclick: async () => { try { await navigator.clipboard.writeText(url); } catch (e) { inp.select(); document.execCommand('copy'); } toast('Ссылка скопирована'); } }, 'Копировать');
    const openA = h('a', { class: 'btn sm', href: url, target: '_blank', rel: 'noopener' }, 'Открыть');
    const box = h('div', {}, h('div', { class: 'linkrow' }, h('b', { style: 'min-width:120px' }, title), inp, copy, openA));
    const cv = h('canvas', { width: 320, height: 320 });
    const png = h('button', { type: 'button', class: 'btn sm', onclick: () => { const a = h('a', { href: qrPNG(url, title), download: 'QR_' + safeName(title) + '.png' }); document.body.appendChild(a); a.click(); a.remove(); } }, 'Скачать QR (PNG)');
    const qrBox = h('div', { class: 'qr' + (withQR ? '' : ' hidden') }, cv, png);
    const qrBtn = h('button', { type: 'button', class: 'btn sm', onclick: () => { qrBox.classList.toggle('hidden'); if (!cv.dataset.ok) drawQR(cv, url); } }, 'QR');
    box.querySelector('.linkrow').appendChild(qrBtn);
    if (withQR) drawQR(cv, url);
    box.appendChild(qrBox);
    return box;
  }

  // ---------- рисунки ----------
  function partCount(p) { return p && p.set ? 'набор' : B.countItems(p); }
  function badge(slot) {
    if (!B.filled(slot)) return 'пусто — ученики не видят';
    const hid = slot.hidden ? ' · скрыт' : '';
    if (B.isTask(slot)) return (B.hasAnswer(slot) && !B.answersShown(book, chapter(), slot) ? 'ответ скрыт · ' : '') + (B.hasText(slot) ? 'текст' + ((slot.imgs || []).length ? ' + рис.' : '') + ((slot.charts || []).length ? ' + график' : '') : 'без текста') + ' · 3D: ' + (B.has3D(slot) ? 'условие ' + (partCount(slot.cond) || '—') + ', ответ ' + (partCount(slot.ans) || '—') : 'нет') + hid;
    const n = partCount(slot);
    return (n === 'набор' ? 'готовый набор' : n + ' стр.') + hid;
  }
  function styleSelect(obj, key, onchange) {
    const s = h('select', { onchange: () => { if (s.value) obj[key] = s.value; else delete obj[key]; onchange && onchange(); markDirty(); } });
    for (const [k, v] of Object.entries(STYLES)) s.appendChild(h('option', { value: k }, v));
    s.value = obj[key] || '';
    return s;
  }
  function parseControls(text) {
    const out = [];
    String(text || '').split('\n').forEach((line, i) => {
      const m = /^\s*([^:]+?)\s*:\s*(.+)$/.exec(line);
      if (!m) return;
      const opts = m[2].split(/[;|]/).map(x => x.trim()).filter(Boolean);
      if (opts.length) out.push({ key: 'k' + (out.length + 1), label: m[1], options: opts.map((t, j) => ({ v: String(j + 1), t })) });
    });
    return out;
  }
  function controlsText(ctr) { return (ctr || []).map(c => c.label + ': ' + c.options.map(o => o.t).join('; ')).join('\n'); }
  function fileToB64(file) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).replace(/^data:[^,]*,/, '')); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
  }
  // структуры в файле Maestro: [{title}] (для других форматов — [])
  async function fileText(f) {
    const buf = new Uint8Array(await f.arrayBuffer());
    return new TextDecoder().decode(buf[0] === 0x1f && buf[1] === 0x8b && window.pako ? pako.ungzip(buf) : buf);
  }
  async function maeCts(f) {
    if (!/\.(mae|maegz|mae\.gz)$/i.test(f.name) || !window.PVMae) return [];
    try { return PVMae.summary(await fileText(f)).map(c => ({ title: c.title || c.entryName, info: c })); }
    catch (e) { toast('Файл ' + f.name + ': ' + e.message, 5000); return []; }
  }

  // ---------- загрузка многих файлов: номер из имени файла или из заголовка .mae (assets/book-place.js) ----------
  // BULK: выбранные файлы до раскладки; mode '' — как общий переключатель, 'name' | 'title' — свой
  let BULK = [];
  // подписи рисунков из учебника (structures/_book/captions.json): подставляются в новые/пустые рисунки без подписи
  let CAPTIONS = null;
  fetch(B.BOOK_PATH.replace(/[^/]*$/, 'captions.json') + '?v=' + Date.now()).then(r => r.ok ? r.json() : null).then(j => { CAPTIONS = (j && j.captions) || null; }).catch(() => {});
  const bulkMode = () => { const r = document.querySelector('input[name="bulkSrc"]:checked'); return r ? r.value : 'name'; };
  function utf8b64(t) {
    const u = new TextEncoder().encode(t); let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  }
  async function bulk(files) {
    files = [...files]; if (!files.length) return;
    for (const f of files) {
      let text = null, cts = null;
      if (/\.(mae|maegz|mae\.gz)$/i.test(f.name) && window.PVMae) {
        try { text = await fileText(f); cts = PVMae.summary(text).map(c => ({ title: c.title, entryName: c.entryName, info: c })); }
        catch (e) { toast('Файл ' + f.name + ': ' + e.message, 5000); }
      }
      BULK = BULK.filter(x => x.name !== f.name);
      BULK.push({ file: f, name: f.name, text, cts, mode: '' });
    }
    $('bulkReport').innerHTML = '';
    renderBulk();
  }
  function entryOf(r) { return { name: r.name, num: r.src === 'name' ? null : r.num, fileName: r.fileName, cts: r.entryCts }; }
  function bulkRows() {
    const merge = $('bulkMerge').checked;
    const rows = [];
    for (const b of BULK) {
      const mode = b.mode || bulkMode();
      for (const r of PVPlace.planFile({ name: b.name, cts: b.cts }, mode)) {
        const cts = b.cts ? (r.ctIdx || b.cts.map((_, k) => k)).map(k => b.cts[k]) : [];
        r.entryCts = merge && cts.length > 1 ? [{ title: cts.map(c => c.title).filter(Boolean).join(' + ') }] : cts.map(c => ({ title: c.title || c.entryName }));
        r.b = b; r.mode = mode; r.ctsAll = cts;
        rows.push(r);
      }
    }
    // пробная раскладка на копии учебника: куда попадёт и что уже занято
    const copy = JSON.parse(JSON.stringify(book));
    const okRows = rows.filter(r => r.ok);
    const res = PVPlace.place(copy, okRows.map(entryOf), { captions: CAPTIONS });
    okRows.forEach((r, i) => { r.rep = res.report[i]; if (!r.rep.ok) { r.ok = false; r.why = r.rep.why; } });
    return rows;
  }
  function renderBulk() {
    const box = $('bulkTable'); box.innerHTML = '';
    $('bulkActions').classList.toggle('hidden', !BULK.length);
    if (!BULK.length) return;
    const rows = bulkRows();
    const tb = h('tbody');
    for (const r of rows) {
      const bad = !r.ok || r.fallback;
      const sel = h('select', { 'aria-label': 'Номер из', onchange: () => { r.b.mode = sel.value; renderBulk(); } },
        h('option', { value: '' }, 'как выбрано выше (' + (bulkMode() === 'title' ? 'заголовок' : 'имя файла') + ')'),
        h('option', { value: 'name' }, 'имя файла'),
        h('option', { value: 'title', disabled: !r.b.cts }, 'заголовок в .mae'));
      sel.value = r.b.mode;
      const used = r.src === 'title' ? 'заголовок (s_m_title)' : r.src === 'entry' ? 'имя записи (s_m_entry_name)' : 'имя файла';
      const n = r.num || (r.rep && PVPlace.parseName(r.name));
      let where = '—', conflict = '';
      if (r.ok && r.rep) {
        where = PVPlace.placeText(n) + (r.split ? ' · структуры ' + r.ctIdx.map(k => k + 1).join(', ') + ' — отдельным файлом' : '') + (r.entryCts.length > 1 ? ' · вариантов: ' + r.entryCts.length : '');
        conflict = r.rep.replaced ? 'занято — будет заменено (' + r.rep.replaced + ')' : r.rep.occupied ? 'в рисунке уже ' + r.rep.occupied + ' стр. — добавится' : r.rep.created ? 'новый рисунок' : 'свободно';
        if (r.rep.capFilled) conflict += ' · подпись из учебника';
      }
      tb.appendChild(h('tr', { class: bad ? 'bad' : '', 'data-file': r.name, 'data-ok': r.ok ? '1' : '0', 'data-src': r.src || '' },
        h('td', { 'data-label': 'Файл' }, h('b', {}, r.name)),
        h('td', { 'data-label': 'Заголовок в .mae' }, r.titleFound || h('span', { class: 'muted' }, r.b.cts ? '(пусто)' : 'не .mae')),
        h('td', { 'data-label': 'Номер из' }, sel, h('div', { class: 'muted' }, 'взято: ' + used)),
        h('td', { 'data-label': 'Куда', 'data-where': '1' }, where, (r.warn || r.why) ? h('div', { class: 'msgline' }, r.why || r.warn) : null),
        h('td', { 'data-label': 'Занято?', class: r.rep && r.rep.replaced ? 'repl' : '' }, conflict)));
    }
    box.appendChild(h('div', { class: 'tscroll' }, h('table', { class: 'bulk' },
      h('thead', {}, h('tr', {}, ['Файл', 'Заголовок в .mae', 'Номер из', 'Куда', 'Занято?'].map(t => h('th', {}, t)))), tb)));
    const okN = rows.filter(r => r.ok).length;
    $('bBulkApply').textContent = 'Разложить (' + okN + ')';
    $('bBulkApply').disabled = !okN;
  }
  async function bulkApply() {
    const rows = bulkRows().filter(r => r.ok);
    if (!rows.length) { toast('Нечего раскладывать', 3000); return; }
    const res = PVPlace.place(book, rows.map(entryOf), { captions: CAPTIONS });
    const items = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], rp = res.report[i];
      if (!rp.ok) { items.push(h('li', { 'data-ok': '0', style: 'color:#b91c1c' }, h('b', {}, r.name), ': ', rp.why)); continue; }
      let b64, size;
      if (r.split) { const t = PVMae.extract(r.b.text, r.ctIdx.map(k => k + 1).join(',')); b64 = utf8b64(t); size = t.length; }
      else { b64 = await fileToB64(r.b.file); size = r.b.file.size; }
      pending.set(rp.path, { b64, size, name: r.fileName || r.name });
      open.add(rp.id);
      const info = r.ctsAll.map(c => c.info).filter(Boolean).map(c => c.formula + ', атомов ' + c.atoms + (c.zeroOrder ? ', связей нулевого порядка ' + c.zeroOrder : '')).join('; ');
      items.push(h('li', { 'data-ok': '1' }, h('b', {}, r.name), r.split ? ' (структуры ' + r.ctIdx.map(k => k + 1).join(', ') + ')' : '', ' → ', rp.title + (rp.task ? ' → ' + (rp.part === 'ans' ? 'Ответ' : 'Условие') : ''), ': ', rp.variants.join(', '),
        rp.created ? ' (новый рисунок)' : '', rp.replaced ? ' (заменено)' : '', info ? h('span', { class: 'muted' }, ' · ' + info) : null, rp.note ? h('div', { class: 'muted' }, rp.note) : null));
    }
    BULK = []; renderBulk();
    $('bulkReport').innerHTML = '';
    $('bulkReport').appendChild(h('ul', { style: 'margin:8px 0 0 18px;padding:0;font-size:14px' }, items));
    const first = res.report.find(x => x.ok);
    if (first) {
      const fm = B.figMeta(first.id);
      if (fm) { CH = fm.chapter; SEC = fm.sec; }
      markDirty(); render();
      toast('Разложено: ' + res.report.filter(x => x.ok).length + '. Проверьте и нажмите «Сохранить на GitHub».', 4000);
    }
  }
  if ($('fBulk')) {
    $('fBulk').onchange = async () => { await bulk($('fBulk').files); $('fBulk').value = ''; };
    const d = $('bulkDrop');
    ['dragenter', 'dragover'].forEach(ev => d.addEventListener(ev, e => { e.preventDefault(); d.style.borderColor = 'var(--ui-accent, #3b82f6)'; }));
    ['dragleave', 'drop'].forEach(ev => d.addEventListener(ev, e => { e.preventDefault(); d.style.borderColor = ''; }));
    d.addEventListener('drop', e => bulk(e.dataTransfer.files));
    d.onclick = () => $('fBulk').click();
    document.querySelectorAll('input[name="bulkSrc"]').forEach(r => { r.onchange = renderBulk; });
    $('bulkMerge').onchange = renderBulk;
    $('bBulkApply').onclick = bulkApply;
    $('bBulkClear').onclick = () => { BULK = []; renderBulk(); };
  }
  function cleanFileName(n) { return String(n).replace(/[^\w.\-а-яё]+/gi, '_').replace(/^_+|_+$/g, '') || 'structure.pdb'; }


  function flagsOf(obj) {
    return Object.assign({ style: false, inner: false, hideOv: false, hideForm: false, all: false, hide: [] },
      (window.PVLock && obj && PVLock.normalize(obj.lock)) || {});
  }
  function writeFlags(obj, flags) {
    const c = window.PVLock ? PVLock.compact(flags) : null;
    if (c) obj.lock = c; else delete obj.lock;
    markDirty();
  }
  function lockChecks(obj, keys, rerender) {
    const f = flagsOf(obj);
    const box = h('div', { class: 'lockflags' });
    const rows = {
      style: 'Закрепить стиль и цвета согласно учебнику (ученики не переключают «Вид»)',
      inner: 'Внутренние (наложенные) атомы нельзя выбрать',
      hideOv: 'Скрыть тип всех наложенных атомов',
      hideForm: 'Скрыть формулу (состав) у учеников',
      all: 'Применить ко всем вариантам этого рисунка'
    };
    for (const k of keys) {
      const inp = h('input', { type: 'checkbox', checked: !!f[k], 'data-lock': k, onchange: e => {
        const next = flagsOf(obj);
        const wasAll = next.all;
        next[k] = e.target.checked;
        if (k === 'all' && wasAll && !next.all && obj.items) {
          for (const it of obj.items) {
            const itf = flagsOf(it);
            if (!itf.style && !itf.inner && !itf.hideOv && !itf.hideForm) {
              writeFlags(it, Object.assign({}, next, { all: false, hide: itf.hide }));
            }
          }
        }
        writeFlags(obj, next);
        rerender();
      } });
      box.appendChild(h('label', { class: 'lockopt' }, inp, rows[k]));
    }
    return box;
  }
  function hideAtomsLine(it, rerender) {
    const f = flagsOf(it);
    const line = h('div', { class: 'lockhide' });
    line.appendChild(h('span', { class: 'muted' }, f.hide.length ? ('Скрыт тип атомов: № ' + f.hide.join(', ')) : 'Тип отдельных атомов не скрыт'));
    line.appendChild(h('button', { type: 'button', class: 'btn sm', onclick: () => openLockPick(it, rerender) }, 'Выбрать атомы…'));
    if (f.hide.length) line.appendChild(h('button', { type: 'button', class: 'btn sm', onclick: () => { const n = flagsOf(it); n.hide = []; writeFlags(it, n); rerender(); } }, 'Сбросить'));
    return line;
  }
  function b64ToText(b64) {
    const bin = atob(String(b64 || '').replace(/\s/g, ''));
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(u);
  }
  async function itemFileText(it) {
    const src = String(it.s || '');
    if (!isRepoFileSrc(src)) throw new Error('Это не файл в репозитории' + (src ? ' («' + src + '»)' : ''));
    const raw = src.replace(/^pdb:/, '');
    const path = raw.split('#')[0].split('?')[0];
    const ct = (/[?#](?:.*&)?ct=(\d+)/.exec(raw) || /#ct=(\d+)/.exec(raw) || [])[1];
    let text = '';
    if (pending.has(path)) text = b64ToText(pending.get(path).b64);
    else {
      const r = await fetch(path);
      if (!r.ok) throw new Error('Не удалось открыть файл (' + r.status + ')');
      const buf = new Uint8Array(await r.arrayBuffer());
      text = new TextDecoder().decode(buf[0] === 0x1f && buf[1] === 0x8b && window.pako ? pako.ungzip(buf) : buf);
    }
    if (ct && window.PVMae) text = PVMae.extract(text, ct);
    return text;
  }
  function loadScript(src) {
    return new Promise((res, rej) => {
      if ([...document.scripts].some(s => (s.src || '').includes(src))) return res();
      const e = document.createElement('script');
      e.src = src; e.onload = res; e.onerror = () => rej(new Error('Не загрузился ' + src));
      document.head.appendChild(e);
    });
  }
  async function ensureViewerLibs() {
    if (window.$3Dmol && window.PV && window.PV.MolView) return;
    if (!window.$3Dmol) await loadScript('assets/vendor/3Dmol-min.js');
    if (!window.$3Dmol) throw new Error('Нет 3Dmol');
    await loadScript('assets/3dmol-direct.js');
    if (!window.PVChem) await loadScript('assets/chem.js');
    if (!window.PV || !window.PV.MolView) await loadScript('assets/core.js');
  }
  async function openLockPick(it, rerender) {
    let text;
    try { text = await itemFileText(it); }
    catch (e) { toast('Не удалось открыть структуру: ' + (e.message || e), 4000); return; }
    const isMae = /f_m_ct|m_atom\[/.test(text);
    let atoms = [];
    if (isMae && window.PVMae) {
      const scene = PVMae.to3Dmol(text);
      atoms = scene.atoms || [];
    }
    const info = (window.PVLock && atoms.length) ? PVLock.analyze(atoms, { maeStyle: true, showH: true, lock: { inner: true } }) : { pairs: [], inner: [], outerOf: {}, hidden: [] };
    const chosen = new Set(flagsOf(it).hide);
    const dlg = h('div', { class: 'lockdlg', id: 'lockDlg' });
    const card = h('div', { class: 'card' });
    card.appendChild(h('h3', { style: 'margin:0 0 6px' }, 'Скрыть тип атомов — «' + (it.t || 'вариант') + '»'));
    card.appendChild(h('p', { class: 'muted', style: 'margin:0 0 8px' }, 'В редакторе тип виден. Нажмите атом на предпросмотре или в списке — ученику вместо элемента будет «?». Наложенные атомы отмечены.'));
    const view = h('div', { id: 'lockView' });
    card.appendChild(view);
    const list = h('div', { class: 'alist' });
    const paintList = () => {
      list.innerHTML = '';
      const src = atoms.length ? atoms : [];
      if (!src.length) { list.appendChild(h('p', { class: 'muted' }, 'Список атомов доступен для файлов .mae. Для других форматов откройте предпросмотр, если он загрузился.')); return; }
      src.forEach(a => {
        const id = window.PVLock ? PVLock.idOf(a) : (a.serial || a.index + 1);
        const inner = info.inner && info.inner.indexOf(id) >= 0;
        const outer = inner && info.outerOf ? info.outerOf[id] : null;
        const lab = (a.elem || '?') + (a.atom && a.atom !== a.elem ? ' «' + a.atom + '»' : '') + '  №' + id;
        const inp = h('input', { type: 'checkbox', checked: chosen.has(id), onchange: e => { if (e.target.checked) chosen.add(id); else chosen.delete(id); inp.closest('label').classList.toggle('on', chosen.has(id)); } });
        list.appendChild(h('label', { class: chosen.has(id) ? 'on' : '', 'data-atom': String(id) }, inp, lab,
          inner ? h('span', { class: 'ov' }, 'наложен' + (outer ? ' на №' + outer : '')) : null));
      });
    };
    paintList();
    card.appendChild(list);
    let mv = null;
    const close = () => { if (mv && mv.viewer) try { mv.viewer.clear(); } catch (e) { /* */ } dlg.remove(); };
    const ok = h('button', { type: 'button', class: 'btn pri', onclick: () => {
      const n = flagsOf(it); n.hide = [...chosen].sort((a, b) => a - b); writeFlags(it, n); close(); rerender();
    } }, 'Готово');
    const cancel = h('button', { type: 'button', class: 'btn sm', onclick: close }, 'Отмена');
    card.appendChild(h('div', { class: 'row' }, ok, cancel, h('span', { class: 'muted grow' }, 'Предпросмотр для учителя: типы видны, атомы выбираются.')));
    dlg.appendChild(card);
    dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
    document.body.appendChild(dlg);
    try {
      await ensureViewerLibs();
      mv = new PV.MolView(view, { msc: '1', mcol: '1', style: 'auto', color: 'auto', h: '1' });
      if (mv.setLock) mv.setLock(null);
      mv.load(text, isMae ? 'mae' : 'pdb');
      mv.onAtomClick = a => {
        const id = window.PVLock ? PVLock.idOf(a) : (a.serial || a.index + 1);
        if (chosen.has(id)) chosen.delete(id); else chosen.add(id);
        paintList();
        toast((a.elem || '?') + ' №' + id + (chosen.has(id) ? ' — тип скрыт у учеников' : ' — тип снова виден'), 2000);
      };
    } catch (e) {
      view.textContent = 'Предпросмотр недоступен (' + (e.message || e) + '). Можно выбрать атомы в списке.';
    }
  }


  function srcPathOf(s) { return String(s || '').replace(/^pdb:/, '').split('#')[0].split('?')[0]; }
  const REMOTE_SRC = /^(id|cid|cod|ccdc|url|e|d|http|https):/i;
  function srcScheme(s) { const m = String(s || '').trim().match(/^([a-z][a-z0-9+.-]*):/i); return m ? m[1].toLowerCase() : ''; }
  function isRepoFileSrc(s) {
    const raw = String(s || '').trim();
    if (!raw || REMOTE_SRC.test(raw) || /^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) return false;
    if (/^(pdb|file):/i.test(raw)) return true;
    return /[\/.]/.test(raw);
  }
  function countAtomsFromText(text, src) {
    if (!text) return null;
    const ct = (/[?#](?:.*&)?ct=(\d+)/.exec(src || '') || [])[1];
    if ((/f_m_ct|m_atom\[/.test(text) || /\.mae/i.test(src || '')) && window.PVMae) {
      try {
        const raw = ct ? PVMae.extract(text, ct) : text;
        const sum = PVMae.summary(raw);
        const c = sum[0] || {};
        return { atoms: c.atoms || 0, bonds: c.bonds || 0, zob: c.zeroOrder || 0, formula: c.formula || '', title: c.title || c.entryName || '', fmt: 'mae' };
      } catch (e) { return { error: e.message }; }
    }
    const pdb = (text.match(/^(ATOM|HETATM)\s/gm) || []).length;
    if (pdb) {
      const bonds = (text.match(/^CONECT /gm) || []).length;
      return { atoms: pdb, bonds, zob: 0, formula: '', title: '', fmt: 'pdb' };
    }
    const sdf = /^\s+(\d+)\s+(\d+)\s+.*V2000/m.exec(text);
    if (sdf) return { atoms: +sdf[1], bonds: +sdf[2], zob: 0, formula: '', title: '', fmt: 'sdf' };
    return { atoms: null, bonds: null, zob: 0, formula: '', title: '', fmt: (src || '').split('.').pop() || '' };
  }
  async function techForItem(it) {
    const src = String(it.s || '');
    const path = srcPathOf(src);
    if (!src) return { src: '', path: '', empty: true };
    if (!isRepoFileSrc(src)) {
      const kind = srcScheme(src);
      const labels = { id: 'PDB', cid: 'PubChem', cod: 'COD', ccdc: 'CCDC', e: 'запись каталога', url: 'адрес', d: 'встроенный файл', http: 'адрес', https: 'адрес' };
      return { src, path: '', fmt: labels[kind] || kind || 'ссылка', remote: true };
    }
    try {
      const text = await itemFileText(it);
      const st = countAtomsFromText(text, src) || {};
      st.path = path || src;
      st.src = src;
      return st;
    } catch (e) {
      return { path: path || src, src, error: e.message || String(e) };
    }
  }
  function techBox(it) {
    const box = h('div', { class: 'tech', 'data-tech': it.s || '' });
    box.appendChild(h('p', { class: 'muted' }, 'Загружаю сведения о файле…'));
    techForItem(it).then(st => {
      box.innerHTML = '';
      if (st.empty) { box.appendChild(h('p', { class: 'muted' }, 'Файл не указан.')); return; }
      if (st.error) { box.appendChild(h('p', { class: 'muted' }, 'Сведения о файле: ' + st.error)); return; }
      const dl = h('dl', { class: 'techlist' });
      const row = (k, v) => { if (v == null || v === '') return; dl.append(h('dt', {}, k), h('dd', {}, String(v))); };
      row('Источник', st.src || st.path);
      if (st.remote && st.fmt) row('Тип', st.fmt);
      row('Файл', st.path && st.path !== st.src ? st.path : '');
      if (st.fmt) row('Формат', String(st.fmt).toUpperCase());
      if (st.title) row('Название в файле', st.title);
      if (st.formula) row('Формула', st.formula);
      if (st.atoms != null) row('Атомов', String(st.atoms));
      if (st.bonds != null) row('Связей', String(st.bonds));
      if (st.zob) row('Связи нулевого порядка', String(st.zob));
      if (!dl.children.length) box.appendChild(h('p', { class: 'muted' }, 'Сведения о файле недоступны.'));
      else box.append(h('h5', { class: 'techh' }, 'Сведения о файле'), dl);
    });
    return box;
  }
  function uniquePartPath(slot, fileName, except) {
    let base = cleanFileName(fileName.replace(/\.mae\.gz$/i, '.maegz'));
    let path = FILES_DIR + '/ch' + CH + '/' + slot.id + '/' + base;
    const usedByOther = (p) => {
      for (const ch of book.chapters || []) for (const sec of ['materials', 'tasks', 'tests', 'questions']) for (const sl of ch[sec] || []) {
        const parts = sl.items ? [sl] : [sl.cond, sl.ans];
        for (const part of parts) for (const it of (part && part.items) || []) {
          if (it !== except && srcPathOf(it.s) === p) return true;
        }
      }
      return false;
    };
    if (!usedByOther(path)) return path;
    const dot = base.lastIndexOf('.');
    const stem = dot > 0 ? base.slice(0, dot) : base, ext = dot > 0 ? base.slice(dot) : '';
    let n = 2;
    while (usedByOther(path)) { path = FILES_DIR + '/ch' + CH + '/' + slot.id + '/' + stem + '-' + (n++) + ext; }
    return path;
  }
  async function replaceItemFile(slot, it, file, rerender) {
    const oldSrc = String(it.s || '');
    let oldAtoms = null;
    try { oldAtoms = (await techForItem(it)).atoms; } catch (e) { oldAtoms = null; }
    const path = uniquePartPath(slot, file.name, it);
    pending.set(path, { b64: await fileToB64(file), size: file.size, name: file.name });
    it.s = 'pdb:' + path;
    const text = await itemFileText(it);
    const st = countAtomsFromText(text, it.s) || {};
    const hide = (it.lock && it.lock.hide) || [];
    if (st.atoms != null && hide.length) {
      const keep = hide.filter(n => n > 0 && n <= st.atoms);
      const dropped = hide.filter(n => keep.indexOf(n) < 0);
      if (dropped.length) {
        const f = flagsOf(it); f.hide = keep; writeFlags(it, f);
        toast('В новом файле ' + st.atoms + ' атомов' + (oldAtoms != null ? ' (было ' + oldAtoms + ')' : '') + '. Сняты скрытые атомы, которых нет в файле: № ' + dropped.join(', ') + '.', 6000);
      } else if (oldAtoms != null && oldAtoms !== st.atoms) {
        toast('Файл заменён: атомов ' + oldAtoms + ' → ' + st.atoms + '. Подпись, пояснение и закрепление вида сохранены.', 5000);
      }
    } else if (oldAtoms != null && st.atoms != null && oldAtoms !== st.atoms) {
      toast('Файл заменён: атомов ' + oldAtoms + ' → ' + st.atoms + '. Подпись, пояснение и закрепление вида сохранены.', 5000);
    } else {
      toast('Файл части заменён. Подпись, пояснение и закрепление вида сохранены.', 3500);
    }
    markDirty(); rerender();
  }

  function partEditor(slot, part, label, rerender) {
    const box = h('div', { class: 'part' }, h('h4', {}, label));
    part.items = part.items || [];
    const ctr = part.controls || [];
    // список структур
    part.items.forEach((it, i) => {
      const row = h('div', { class: 'item' });
      row.appendChild(h('input', { class: 'lab', value: it.t || '', placeholder: 'Подпись (видна в меню)', oninput: e => { it.t = e.target.value; markDirty(); } }));
      const src = String(it.s || '');
      row.appendChild(h('code', { title: src }, src.replace(/^pdb:structures\/_book\/files\//, 'файл: ')));
      if (src.startsWith('pdb:') && pending.has(src.slice(4))) row.appendChild(h('span', { class: 'pend' }, 'не сохранён'));
      const repl = h('input', { type: 'file', accept: ACCEPT, hidden: true, 'data-replace': String(i), onchange: async () => {
        const f = repl.files && repl.files[0]; if (!f) return;
        try { await replaceItemFile(slot, it, f, rerender); } catch (e) { toast('Не удалось заменить файл: ' + (e.message || e), 5000); }
        repl.value = '';
      } });
      row.append(repl, h('button', { type: 'button', class: 'btn sm', 'data-act': 'replace', onclick: () => repl.click() }, 'Заменить файл'));
      const p = Object.assign({}, it.p || {});
      row.appendChild(styleSelect(p, 'style', () => { if (Object.keys(p).length) it.p = p; else delete it.p; }));
      if (ctr.length) {
        for (const c of ctr) {
          const s = h('select', { title: c.label, onchange: () => { it.sel = it.sel || {}; it.sel[c.key] = s.value; markDirty(); } }, h('option', { value: '' }, c.label + ': —'), c.options.map(o => h('option', { value: o.v }, c.label + ': ' + o.t)));
          s.value = (it.sel && it.sel[c.key]) || '';
          row.appendChild(s);
        }
      } else {
        row.appendChild(h('span', { class: 'types-ph muted' }, 'здесь появятся типы'));
      }
      row.append(
        h('button', { type: 'button', class: 'btn sm', title: 'Выше', disabled: i === 0, onclick: () => { part.items.splice(i - 1, 0, part.items.splice(i, 1)[0]); markDirty(); rerender(); } }, '↑'),
        h('button', { type: 'button', class: 'btn sm', title: 'Ниже', disabled: i === part.items.length - 1, onclick: () => { part.items.splice(i + 1, 0, part.items.splice(i, 1)[0]); markDirty(); rerender(); } }, '↓'),
        h('button', { type: 'button', class: 'btn sm dang', title: 'Убрать', onclick: () => { part.items.splice(i, 1); markDirty(); rerender(); } }, '✕'));
      box.appendChild(row);
      const itemLock = h('div', { class: 'item-lock', 'data-item': String(i) });
      if (!(slot.lock && slot.lock.all)) itemLock.appendChild(lockChecks(it, ['style', 'inner', 'hideOv', 'hideForm'], rerender));
      else itemLock.appendChild(h('p', { class: 'muted', style: 'margin:0 0 4px' }, 'Общие настройки вида — в блоке «Закрепить вид» у рисунка. Здесь можно только скрыть тип отдельных атомов.'));
      itemLock.appendChild(hideAtomsLine(it, rerender));
      box.appendChild(itemLock);
      const note = h('textarea', { class: 'item-note', rows: 3, 'data-item-note': String(i), placeholder: 'Строки сохраняются. Можно H2O, Cu2+, H_{2}O, Cu^{2+}, **жирный**, *курсив*. HTML не вставляется.', oninput: e => { const v = e.target.value; if (v.trim()) it.note = v; else delete it.note; markDirty(); } }, it.note || '');
      box.appendChild(h('label', { class: 'f note-lab' }, 'Пояснение (видно ученикам под рисунком)', note));
      box.appendChild(techBox(it));
    });
    if (!part.items.length) box.appendChild(h('p', { class: 'muted', style: 'margin:4px 0' }, 'Структур нет.'));
    // добавить
    const fin = h('input', { type: 'file', multiple: true, accept: ACCEPT, hidden: true, onchange: async () => {
      for (const f of fin.files) {
        const path = FILES_DIR + '/ch' + CH + '/' + slot.id + '/' + cleanFileName(f.name.replace(/\.mae\.gz$/i, '.maegz'));
        pending.set(path, { b64: await fileToB64(f), size: f.size, name: f.name });
        const base = f.name.replace(/\.(mae\.gz|[^.]+)$/i, '');
        const cts = await maeCts(f);
        if (cts.length > 1) cts.forEach((c, k) => part.items.push(Object.assign({ t: (c.title || base) + ' (' + (k + 1) + ')', s: 'pdb:' + path + '#ct=' + (k + 1) }, c.title ? { desc: c.title } : {})));
        else part.items.push({ t: (cts[0] && cts[0].title) || base, s: 'pdb:' + path });
      }
      markDirty(); rerender();
    } });
    const refIn = h('input', { class: 'grow', placeholder: 'или источник: id:1CRN, cid:2519, cod:1000041, e:папка/запись, pdb:structures/…' });
    const addRef = () => {
      const v = refIn.value.trim(); if (!v) return;
      try { PVSetLike(v); } catch (e) { toast(e.message, 4000); return; }
      part.items.push({ t: '', s: v }); markDirty(); rerender();
    };
    box.appendChild(h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn pri sm', onclick: () => fin.click() }, '+ Файлы (MAE, PDB, SDF, MOL, XYZ, CIF)'), fin,
      refIn, h('button', { type: 'button', class: 'btn sm', onclick: addRef }, '+ Источник')));
    // переключение
    const mode = h('select', { onchange: () => {
      if (mode.value === 'p') part.controls = parseControls('Параметр: вариант 1; вариант 2');
      else delete part.controls;
      markDirty(); rerender();
    } }, h('option', { value: 'l' }, 'Список: кнопка на каждую структуру'), h('option', { value: 'p' }, 'Параметры: несколько рядов кнопок (как краун-эфиры)'));
    mode.value = ctr.length ? 'p' : 'l';
    box.appendChild(h('label', { class: 'f' }, 'Переключение структур (если их больше одной)'));
    box.appendChild(h('div', { class: 'row' }, mode,
      h('label', { class: 'row', style: 'margin:0' }, h('input', { type: 'checkbox', checked: !!part.keep, onchange: e => { if (e.target.checked) part.keep = true; else delete part.keep; markDirty(); } }), 'Наложение: камера не сбрасывается при переключении')));
    if (ctr.length) {
      const ta = h('textarea', { rows: 3, placeholder: 'Размер: 12-краун-4; 15-краун-5; 18-краун-6\nИон: нет; Na⁺; K⁺' });
      ta.value = controlsText(ctr);
      ta.onchange = () => { part.controls = parseControls(ta.value); markDirty(); rerender(); };
      box.append(h('label', { class: 'f params-hint' }, 'Параметры задают выпадающие списки напротив каждой части. Каждая строка — один параметр в виде «Название: вариант; вариант; …». Например, «Ион: K+; Na+» — рядом с каждой частью появится список «Ион», и вы укажете, какой ион у этой части. Каждое сочетание значений — одна структура.'), ta);
    }
    // готовый набор
    const setIn = h('input', { class: 'grow', value: part.set || '', placeholder: 'например, _supra/crown/complexes', onchange: () => { const v = setIn.value.trim(); if (v) part.set = v; else delete part.set; markDirty(); rerender(); } });
    box.append(h('label', { class: 'f' }, 'Готовый набор *.set.json (если указан, список выше не используется)'), h('div', { class: 'row' }, setIn));
    return box;
  }
  // проверка источника без загрузки
  function PVSetLike(v) {
    if (!/^(e|pdb|id|cod|cid|ccdc|url):.+/.test(v)) throw new Error('Источник должен начинаться с id:, cid:, cod:, ccdc:, e:, pdb: или url:');
  }

  // текст задания: условие, варианты, подсказка, рисунки, графики, ответ из учебника (только учитель) + предпросмотр
  function itemEditor(slot, rerender) {
    const box = h('div', { class: 'itemed' }, h('h4', {}, 'Текст задания (виден ученикам без 3D-модели; со структурами — в панели задачи)'));
    const prev = h('div', { class: 'itemprev' });
    const refresh = () => { prev.innerHTML = ''; prev.appendChild(h('h4', {}, 'Так увидит ученик (ответ из учебника — только здесь)')); const b = h('div'); prev.appendChild(b); B.renderItem(b, slot, { teacher: true }); };
    let tmr = 0;
    const later = () => { clearTimeout(tmr); tmr = setTimeout(refresh, 250); };
    box.append(h('label', { class: 'f' }, 'Условие. Абзацы — с новой строки. [[img1]] / [[chart1]] на отдельной строке — место рисунка/графика (иначе они идут после текста). H2O, Cu2+, **жирный**, *курсив*.'),
      h('textarea', { rows: 6, 'data-f': 'text', oninput: e => { slot.text = e.target.value; markDirty(); later(); } }, slot.text || ''));
    const optText = (slot.options || []).map(o => (o.k ? o.k + ') ' : '') + o.t).join('\n');
    box.append(h('label', { class: 'f' }, 'Варианты ответа — по одному в строке: «а) …»'),
      h('textarea', { rows: 4, 'data-f': 'options', oninput: e => {
        const opts = e.target.value.split('\n').map(x => x.trim()).filter(Boolean).map((x, i) => { const m = /^([а-яёa-z])\)\s*(.*)$/i.exec(x); return m ? { k: m[1], t: m[2] } : { k: 'абвгдежзик'[i] || String(i + 1), t: x }; });
        if (opts.length) slot.options = opts; else delete slot.options; markDirty(); later(); drawCor();
      } }, optText));
    // правильный ответ теста: ученик выбирает вариант и нажимает «Проверить»
    const isTest = /^\d+x\d+/.test(slot.id || '');
    const corBox = h('div', { class: 'row corrow', 'data-f': 'correct' });
    const drawCor = () => {
      corBox.innerHTML = '';
      if (!isTest) return;
      const letters = (slot.options || []).length ? slot.options.map(o => o.k) : (slot.choices || ['а', 'б', 'в', 'г']);
      corBox.append(h('span', { class: 'muted' }, 'Правильный ответ (для «Проверить»):'));
      for (const k of letters) corBox.append(h('label', { class: 'row', style: 'margin:0' }, h('input', { type: 'checkbox', 'data-k': k, checked: (slot.correct || []).includes(k), onchange: e => {
        const set = new Set((slot.correct || []).filter(x => letters.includes(x)));
        if (e.target.checked) set.add(k); else set.delete(k);
        const arr = letters.filter(x => set.has(x));
        if (arr.length) slot.correct = arr; else delete slot.correct;
        if (!(slot.options || []).length) slot.choices = letters.slice();
        markDirty(); later();
      } }), k));
      if (!(slot.options || []).length) corBox.append(h('span', { class: 'muted' }, 'варианты на рисунке — у ученика кнопки-буквы'));
    };
    drawCor();
    if (isTest) box.append(corBox);
    box.append(h('label', { class: 'f' }, 'Интерактивная страница (путь от корня сайта, например tasks/1-1.html)'),
      h('input', { type: 'text', 'data-f': 'app', value: slot.app || '', oninput: e => { if (e.target.value.trim()) slot.app = e.target.value.trim(); else delete slot.app; markDirty(); later(); } }));
    box.append(h('label', { class: 'f' }, 'Подсказка (у ученика — свёрнута)'),
      h('textarea', { rows: 2, 'data-f': 'hint', oninput: e => { if (e.target.value.trim()) slot.hint = e.target.value; else delete slot.hint; markDirty(); later(); } }, slot.hint || ''));
    box.append(h('label', { class: 'f' }, 'Ответ из учебника — только для учителя: ученикам не показывается (но файл учебника открытый, это не секрет)'),
      h('textarea', { rows: 3, 'data-f': 'key', oninput: e => { const v = e.target.value; slot.key = slot.key || {}; if (v.trim()) slot.key.text = v; else delete slot.key.text; if (!slot.key.text && !(slot.key.imgs || []).length) delete slot.key; markDirty(); later(); } }, (slot.key && slot.key.text) || ''));
    const imgs = slot.imgs || [];
    if (imgs.length) {
      const row = h('div', { class: 'imgs' });
      imgs.forEach((im, k) => row.appendChild(h('figure', {}, h('img', { src: im.src, alt: '' }), h('div', {}, '[[img' + (k + 1) + ']]'),
        h('button', { type: 'button', class: 'btn sm dang', onclick: () => { if (!confirm('Убрать рисунок ' + (k + 1) + ' из задания? (Файл картинки останется в репозитории.)')) return; imgs.splice(k, 1); if (!imgs.length) delete slot.imgs; markDirty(); rerender(); } }, 'Убрать'))));
      box.append(h('label', { class: 'f' }, 'Рисунки из учебника (картинки)'), row);
    }
    const charts = slot.charts || [];
    charts.forEach((c, k) => {
      const ks = h('input', { value: (c.Ks || []).join('; '), 'aria-label': 'K, М⁻¹', 'data-f': 'chartKs', oninput: e => { c.Ks = e.target.value.split(/[;,\s]+/).map(Number).filter(v => v > 0); markDirty(); later(); } });
      const h0 = h('input', { type: 'number', step: '0.1', min: '0.01', value: c.H0 != null ? c.H0 : 1, 'aria-label': 'H0, мМ', 'data-f': 'chartH0', oninput: e => { c.H0 = +e.target.value || 1; markDirty(); later(); } });
      const xm = h('input', { type: 'number', step: '0.5', min: '0.5', value: c.xMax || 4, 'aria-label': 'X до', oninput: e => { c.xMax = +e.target.value || 4; markDirty(); later(); } });
      box.append(h('div', { class: 'chartrow', 'data-chart': String(k) }, h('b', {}, '[[chart' + (k + 1) + ']] Изотермы 1 : 1'), 'K, М⁻¹:', ks, 'H₀, мМ:', h0, 'X до:', xm,
        h('button', { type: 'button', class: 'btn sm dang', onclick: () => { charts.splice(k, 1); if (!charts.length) delete slot.charts; markDirty(); rerender(); } }, 'Убрать график')));
    });
    box.append(h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn sm', onclick: () => { slot.charts = slot.charts || []; slot.charts.push({ type: 'isotherm', H0: 1.0, Ks: [1e3, 1e4, 1e5, 1e6], xMax: 4 }); markDirty(); rerender(); } }, '+ График: изотермы связывания 1 : 1')));
    refresh();
    box.appendChild(prev);
    return box;
  }
  function slotRow(slot, i, arr) {
    const task = SEC !== 'm';
    const el = h('div', { class: 'slot' + (B.filled(slot) ? ' filled' : '') + (slot.hidden ? ' hid' : '') + (open.has(slot.id) ? ' open' : ''), 'data-id': slot.id });
    const rerender = () => { const n = slotRow(slot, i, arr); el.replaceWith(n); };
    const title = h('input', { class: 'title', value: slot.title || '', 'aria-label': 'Название рисунка', oninput: e => { slot.title = e.target.value; markDirty(); } });
    el.appendChild(h('div', { class: 'head' },
      h('span', { class: 'num' }, String(i + 1)), title,
      h('span', { class: 'badge' }, badge(slot)),
      h('button', { type: 'button', class: 'btn sm', title: 'Выше', disabled: i === 0, onclick: () => { arr.splice(i - 1, 0, arr.splice(i, 1)[0]); markDirty(); renderSlots(); } }, '↑'),
      h('button', { type: 'button', class: 'btn sm', title: 'Ниже', disabled: i === arr.length - 1, onclick: () => { arr.splice(i + 1, 0, arr.splice(i, 1)[0]); markDirty(); renderSlots(); } }, '↓'),
      h('button', { type: 'button', class: 'btn sm', 'data-act': 'edit', onclick: () => { if (open.has(slot.id)) open.delete(slot.id); else open.add(slot.id); rerender(); } }, open.has(slot.id) ? 'Свернуть' : 'Изменить')));
    if (!open.has(slot.id)) return el;
    const ed = h('div', { class: 'ed' });
    ed.append(h('label', { class: 'f' }, 'Подпись (видна ученикам под названием)'),
      h('textarea', { rows: 2, oninput: e => { slot.caption = e.target.value; markDirty(); } }, slot.caption || ''));
    if (task) {
      const sel = h('select', { 'data-f': 'hideAnswer', onchange: e => { const v = e.target.value; if (v) slot.hideAnswer = v === 'hide'; else delete slot.hideAnswer; markDirty(); rerender(); } },
        h('option', { value: '' }, 'как в главе (' + (B.answersShown(book, chapter(), null) ? 'показывать' : 'скрывать') + ')'), h('option', { value: 'show' }, 'показывать'), h('option', { value: 'hide' }, 'скрывать'));
      sel.value = slot.hideAnswer === true ? 'hide' : slot.hideAnswer === false ? 'show' : '';
      ed.append(h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Кнопка «Ответ» у ученика:'), sel,
        h('span', { class: 'muted' }, B.hasAnswer(slot) ? (B.answersShown(book, chapter(), slot) ? '— ученик может открыть ответ' : '— ответ скрыт') : '— ответа пока нет (кнопки не будет)')));
      ed.append(itemEditor(slot, rerender));
    }
    const sp = Object.assign({}, slot.params || {});
    ed.append(h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Стиль по умолчанию:'), styleSelect(sp, 'style', () => { if (Object.keys(sp).length) slot.params = sp; else delete slot.params; }),
      h('label', { class: 'row', style: 'margin:0 0 0 12px' }, h('input', { type: 'checkbox', checked: !!slot.hidden, onchange: e => { if (e.target.checked) slot.hidden = true; else delete slot.hidden; markDirty(); rerender(); } }), 'Скрыть от учеников')));
    const lockBox = h('div', { class: 'lockbox', id: 'lockBox-' + slot.id });
    lockBox.append(h('h4', {}, 'Закрепить вид'),
      h('p', { class: 'hint' }, 'Только для учеников. В редакторе и на странице учителя вид открытый: типы видны, атомы выбираются. По умолчанию ничего не закреплено.'));
    lockBox.appendChild(lockChecks(slot, ['style', 'inner', 'hideOv', 'hideForm', 'all'], rerender));
    ed.appendChild(lockBox);
    if (task) {
      slot.cond = slot.cond || { items: [] }; slot.ans = slot.ans || { items: [] };
      ed.append(partEditor(slot, slot.cond, 'Условие (структуры на кнопке «Условие»)', rerender), partEditor(slot, slot.ans, 'Ответ (структуры на кнопке «Ответ», скрыты до нажатия)', rerender));
    } else ed.append(partEditor(slot, slot, 'Структуры рисунка', rerender));
    ed.append(h('label', { class: 'f' }, 'Прямая ссылка (для QR). Открывается после сохранения и публикации.'), linkBlock(abs(task ? B.itemHref(slot) : B.figHref(slot.id)), slot.title || slot.id, false));
    ed.append(h('div', { class: 'row' }, h('span', { class: 'muted grow' }, 'id: ' + slot.id), h('button', { type: 'button', class: 'btn sm dang', onclick: () => {
      if (!confirm('Удалить «' + (slot.title || slot.id) + '» из списка?')) return;
      arr.splice(i, 1); open.delete(slot.id); markDirty(); renderSlots();
    } }, task ? 'Удалить задание' : 'Удалить рисунок')));
    el.appendChild(ed);
    return el;
  }
  function renderSlots() {
    const arr = list();
    const box = $('slots'); box.innerHTML = '';
    arr.forEach((s, i) => box.appendChild(slotRow(s, i, arr)));
    const filledN = arr.filter(B.filled).length;
    $('secInfo').textContent = 'Всего: ' + arr.length + ' · заполнено: ' + filledN + ' · ученики видят: ' + arr.filter(B.visibleToStudents).length;
  }
  function addSlot() {
    const ch = chapter();
    const seq = B.nextSeq(ch, SEC);
    const s = B.newSlot(ch.n, SEC, seq);
    s.title = B.SECTIONS[SEC].one + ' ' + ch.n + '.' + (list().length + 1);
    while (list().some(x => x.id === s.id)) s.id += 'x';
    list().push(s); open.add(s.id); markDirty(); renderSlots();
    const el = document.querySelector('.slot[data-id="' + s.id + '"]');
    if (el) { el.scrollIntoView({ block: 'center' }); el.querySelector('input.title').focus(); }
  }
  $('bAdd').onclick = addSlot; $('bAdd2').onclick = addSlot;
  $('bExpandAll').onclick = () => { for (const s of list()) if (B.filled(s)) open.add(s.id); renderSlots(); };

  function render() {
    $('bookTitle').value = book.title || '';
    const ct = $('chTabs'); ct.innerHTML = '';
    for (const ch of book.chapters) ct.appendChild(h('button', { type: 'button', role: 'tab', 'aria-selected': String(ch.n === CH), 'data-ch': ch.n, onclick: () => { CH = ch.n; render(); } }, 'Глава ' + ch.n));
    $('chTitle').value = chapter().title || '';
    $('hideAnswers').checked = !!book.hideAnswers;
    const cha = chapter().hideAnswers;
    $('chAnswers').value = cha === true ? 'hide' : cha === false ? 'show' : '';
    $('chAnswersInfo').textContent = 'сейчас ученики ' + (B.answersShown(book, chapter(), null) ? 'видят ответы' : 'не видят ответы');
    const st = $('secTabs'); st.innerHTML = '';
    for (const k of B.ALL_SECS) st.appendChild(h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === SEC), 'data-sec': k, onclick: () => { SEC = k; render(); } }, B.SECTIONS[k].name + ' (' + list(chapter(), k).length + ')'));
    const L = $('links'); L.innerHTML = '';
    L.appendChild(linkBlock(abs(B.bookHref()), 'Весь учебник', false));
    L.appendChild(linkBlock(abs(B.bookHref(CH)), 'Глава ' + CH, true));
    renderSlots();
    $('bAdd').textContent = SEC === 'm' ? '+ Добавить рисунок' : '+ Добавить: ' + B.SECTIONS[SEC].one.toLowerCase();
    $('bAdd2').textContent = (SEC === 'm' ? '+ Добавить рисунок' : '+ Добавить: ' + B.SECTIONS[SEC].one.toLowerCase()) + ' в конец';
  }
  $('bookTitle').oninput = e => { book.title = e.target.value; markDirty(); };
  $('chTitle').oninput = e => { chapter().title = e.target.value; markDirty(); };
  // скрытие ответов: весь учебник → глава → задание (по умолчанию ответы видны)
  $('hideAnswers').onchange = e => { if (e.target.checked) book.hideAnswers = true; else delete book.hideAnswers; markDirty(); render(); };
  $('chAnswers').onchange = e => { const v = e.target.value; if (v) chapter().hideAnswers = v === 'hide'; else delete chapter().hideAnswers; markDirty(); render(); };

  // ---------- загрузка ----------
  async function load() {
    let text = '';
    try {
      if (getTok()) text = await remoteBookText(BRANCH);
    } catch (e) { msg('Не удалось прочитать учебник через GitHub (' + e.message + '). Беру опубликованную версию.', 'warn'); }
    if (!text) {
      try { text = (await B.loadBook({ withText: true })).text; }
      catch (e) { text = JSON.stringify(B.emptyBook(), null, 1) + '\n'; msg('Файла учебника ещё нет — создан пустой. Нажмите «Сохранить на GitHub».', 'warn'); }
    }
    baseText = text; baseBook = JSON.parse(text); book = JSON.parse(text);
    let draft = null;
    try { draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch (e) { /* */ }
    if (draft && draft.book && draft.base === baseText && JSON.stringify(draft.book, null, 1) + '\n' !== baseText) {
      book = draft.book; dirty = true;
      msg(h('span', {}, 'Восстановлены несохранённые правки из прошлого раза (без новых файлов). ',
        h('button', { type: 'button', class: 'btn sm', onclick: () => { book = JSON.parse(baseText); markClean(); msg(''); render(); } }, 'Отбросить их')), 'warn');
      markDirty();
    } else if (draft) { try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* */ } }
    render();
  }
  window.bookAdmin = { bulk, bulkApply, get bulkList() { return BULK; }, get book() { return book; }, get pending() { return pending; }, get dirty() { return dirty; }, save, render, REPO, select: (ch, sec) => { CH = ch; SEC = sec; render(); } };
  load();
})();
