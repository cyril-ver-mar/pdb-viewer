/* Учебник «Супрамолекулярная химия»: главы → «Материалы главы» и «Задачи и тесты» → рисунки.
   Данные: structures/_book/book.json (правится на странице-редакторе, см. README).
   Рисунок (слот):  { id, title, caption, hidden, items:[{t, s, p, lock, note, sel}], controls, keep, set, params, lock }
   Задание (задача / тест / вопрос): { id, title, caption, text, options:[{k,t}], hint, imgs:[{src,w,h}], charts:[{type,…}],
                    key:{text,imgs} (ответ из учебника — только для учителя, ученикам не показывается), hidden,
                    cond:{items,controls,keep,set}, ans:{…} }
   Разделы главы: m — «Материалы главы» (materials); вкладка «Задачи и тесты» = t «Задачи» (tasks), x «Тестовые задания» (tests),
   q «Контрольные вопросы и задания» (questions). Id: 4m2, 4t3 (задача 3), 4x3 (тест 3), 4q3 (вопрос 3).
   Задание без структур — текстовое (book.html?item=4x3), со структурами — в просмотрщике (index.html?fig=4x3).
   s — источник как в наборах (assets/set.js): pdb:путь, e:запись, id:1CRN, cid:…, cod:…, url:…
   Пустые рисунки (без структур) и скрытые ученикам не показываются. */
(function () {
  'use strict';
  const BOOK_PATH = 'structures/_book/book.json';
  const SECTIONS = {
    m: { key: 'materials', name: 'Материалы главы', one: 'Рис.' },
    t: { key: 'tasks', name: 'Задачи', one: 'Задача' },
    x: { key: 'tests', name: 'Тестовые задания', one: 'Тестовое задание' },
    q: { key: 'questions', name: 'Контрольные вопросы и задания', one: 'Вопрос' }
  };
  const TASK_SECS = ['t', 'x', 'q'];
  const ALL_SECS = ['m', 't', 'x', 'q'];
  const TAB_NAMES = { m: 'Материалы главы', t: 'Задачи и тесты' };

  async function loadBook(opts) {
    const r = await fetch(new URL(BOOK_PATH, location.href).href, { cache: 'no-cache' });
    if (!r.ok) throw new Error('Учебник не найден (HTTP ' + r.status + ')');
    const text = await r.text();
    const book = JSON.parse(text);
    if (opts && opts.withText) return { book, text };
    return book;
  }
  function partFilled(p) { return !!(p && ((p.set && String(p.set).trim()) || (p.items || []).some(it => it && it.s))); }
  function isTask(slot) { return !!(slot && (slot.cond || slot.ans || /^\d+[txq]\d+/.test(slot.id || ''))); }
  function has3D(slot) { return isTask(slot) ? (partFilled(slot.cond) || partFilled(slot.ans)) : partFilled(slot); }
  function hasText(slot) {
    return !!(slot && ((slot.text && String(slot.text).trim()) || (slot.options || []).some(o => o && String(o.t || '').trim()) || (slot.imgs || []).length || (slot.charts || []).length));
  }
  function filled(slot) {
    if (!slot) return false;
    return isTask(slot) ? (has3D(slot) || hasText(slot)) : partFilled(slot);
  }
  function visibleToStudents(slot) { return filled(slot) && !slot.hidden; }
  // ответ к заданию: текст/картинки из учебника (key) или 3D-часть «Ответ»
  function hasKey(slot) { return !!(slot && slot.key && ((slot.key.text && String(slot.key.text).trim()) || (slot.key.imgs || []).length)); }
  function hasAnswer(slot) { return hasKey(slot) || (isTask(slot) && partFilled(slot.ans)); }
  // показывать ли ученикам ответ: настройка задания (hideAnswer) → главы (hideAnswers) → всего учебника (hideAnswers).
  // По умолчанию ответы показываются. Это только интерфейс: book.json открытый.
  function answersShown(book, ch, slot) {
    if (slot && typeof slot.hideAnswer === 'boolean') return !slot.hideAnswer;
    if (ch && typeof ch.hideAnswers === 'boolean') return !ch.hideAnswers;
    return !(book && book.hideAnswers);
  }
  // есть ли у ученика 3D: условие или (если ответы видны) ответ
  function student3D(slot, show) { return isTask(slot) ? (partFilled(slot.cond) || (show !== false && partFilled(slot.ans))) : partFilled(slot); }
  function findSlot(book, id) {
    for (const ch of book.chapters || []) {
      for (const sec of ALL_SECS) {
        const list = ch[SECTIONS[sec].key] || [];
        const i = list.findIndex(s => s.id === id);
        if (i >= 0) return { chapter: ch, sec, slot: list[i], index: i };
      }
    }
    return null;
  }
  function figHref(id, back) {
    return 'index.html?fig=' + encodeURIComponent(id) + (back ? '&bk=' + encodeURIComponent(back) : '');
  }
  // задание без структур — отдельная страница с текстом; со структурами — просмотрщик
  function itemHref(slot, back, show) {
    if (isTask(slot) && !student3D(slot, show)) return 'book.html?item=' + encodeURIComponent(slot.id) + (back ? '&bk=' + encodeURIComponent(back) : '');
    return figHref(slot.id, back);
  }
  function bookHref(ch, tab, all) {
    const q = [];
    if (ch) q.push('ch=' + ch);
    if (tab && tab !== 'm') q.push('tab=' + tab);
    if (all) q.push('all=1');
    return 'book.html' + (q.length ? '?' + q.join('&') : '');
  }
  // «bk» из ссылки рисунка: только адрес страницы учебника, ничего другого
  function safeBack(bk) {
    const s = String(bk || '');
    // назад в папку каталога (задание открыто из каталога index.html)
    const fm = /^folder=([^<>"']{1,300})$/.exec(s);
    if (fm) return './?folder=' + encodeURIComponent(fm[1]);
    if (!s || !/^(ch=\d{1,2})?(&?tab=[mt])?(&?all=1)?$/.test(s)) return '';
    return 'book.html' + (s ? '?' + s.replace(/^&/, '') : '');
  }
  function countItems(p) { return p && p.set ? 0 : (p && p.items || []).filter(it => it && it.s).length; }

  // ---------- рисунок → набор для просмотрщика (формат assets/set.js) ----------
  async function partDef(part, prefix, defTitle) {
    if (part.set && String(part.set).trim()) {
      const d = await PVSet.loadDef({ path: String(part.set).trim() });
      return Object.assign({}, d, { items: d.items.slice(), controls: d.controls.slice() });
    }
    const items = (part.items || []).filter(it => it && it.s);
    const ctr = (part.controls || []).filter(c => c && c.key && (c.options || []).length);
    if (ctr.length) {
      return {
        keep: !!part.keep, controls: ctr.map(c => ({ key: c.key, label: c.label || c.key, options: c.options.map(o => ({ v: String(o.v), t: o.t || String(o.v) })) })),
        items: items.map((it, i) => ({ title: it.t || ('Структура ' + (i + 1)), desc: it.desc || '', note: it.note || '', ref: it.s, params: it.p || null, lock: it.lock || null, sel: Object.assign({}, it.sel || {}) })),
        default: part.default || {}
      };
    }
    return {
      keep: !!part.keep, list: true,
      controls: [{ key: 'i', label: 'Структура', options: items.map((it, i) => ({ v: String(i), t: it.t || (items.length === 1 && defTitle ? defTitle : 'Структура ' + (i + 1)) })) }],
      items: items.map((it, i) => ({ title: it.t || (items.length === 1 && defTitle ? defTitle : 'Структура ' + (i + 1)), desc: it.desc || '', note: it.note || '', ref: it.s, params: it.p || null, lock: it.lock || null, sel: { i: String(i) } })),
      default: { i: '0' }
    };
  }
  function prefixed(def, prefix, part) {
    const ren = k => prefix + k;
    const controls = def.controls.map(c => {
      const w = { part };
      for (const [k, v] of Object.entries(c.when || {})) w[ren(k)] = v;
      return Object.assign({}, c, { key: ren(c.key), when: w });
    });
    const items = def.items.map(it => {
      const sel = { part };
      for (const [k, v] of Object.entries(it.sel || {})) sel[ren(k)] = v;
      return Object.assign({}, it, { sel });
    });
    const dflt = {};
    for (const [k, v] of Object.entries(def.default || {})) dflt[ren(k)] = v;
    return { controls, items, dflt };
  }
  async function figureDef(id) {
    const book = await loadBook();
    const hit = findSlot(book, id);
    if (!hit) throw new Error('Рисунок «' + id + '» не найден в учебнике.');
    const slot = hit.slot;
    if (!filled(slot)) throw new Error('Этот рисунок пока не готов.');
    const show = answersShown(book, hit.chapter, slot);
    if (isTask(slot) && !student3D(slot, show)) { const e = new Error('Это задание без 3D-модели.'); e.textOnly = slot.id; throw e; }
    const meta = { id: slot.id, chapter: hit.chapter.n, sec: hit.sec };
    let def;
    if (!isTask(slot)) {
      def = await partDef(slot, '', slot.title);
      def.title = slot.title || def.title || '';
      def.description = slot.caption || '';
      def.params = Object.assign({}, def.params || {}, slot.params || {});
      def.lock = slot.lock || null;
    } else {
      const parts = [];
      const controls = [{ key: 'part', label: 'Задача', hidden: true, options: [] }];
      const items = [], dflt = { part: 'c' };
      let keepAny = false;
      for (const [k, name] of [['c', 'Условие'], ['a', 'Ответ']]) {
        const p = k === 'c' ? slot.cond : slot.ans;
        if (!partFilled(p) || (k === 'a' && !show)) continue;
        const d = await partDef(p, k + '_', name);
        const x = prefixed(d, k + '_', k);
        controls[0].options.push({ v: k, t: name });
        controls.push(...x.controls); items.push(...x.items); Object.assign(dflt, x.dflt);
        keepAny = keepAny || !!d.keep;
        parts.push(k);
      }
      if (!parts.includes('c')) dflt.part = 'a';
      def = {
        title: slot.title || '', description: slot.caption || '', controls, items, default: dflt,
        keep: false, params: Object.assign({}, slot.params || {}), lock: slot.lock || null,
        task: { text: slot.text || '', slot: studentCopy(slot, show), sec: hit.sec, showAns: show, hasCond: parts.includes('c'), hasAns: parts.includes('a'), hasKey: show && hasKey(slot) }
      };
    }
    def.figure = meta;
    def.items = def.items.filter(it => it.ref);
    if (!def.items.length) throw new Error('В рисунке нет структур.');
    return def;
  }

  // ---------- пустой учебник ----------
  // глава: рисунков, задач, тестовых заданий, контрольных вопросов (по учебнику)
  const CHAPTERS = [
    [1, 'Основные концепции и терминология супрамолекулярной химии', 16, 4, 10, 9],
    [2, 'Супрамолекулярные системы типа «рецептор – субстрат». Процессы молекулярного распознавания', 9, 3, 10, 8],
    [3, 'Межмолекулярные взаимодействия в синтезе молекулярных рецепторов', 20, 3, 10, 8],
    [4, 'Молекулярные рецепторы', 55, 3, 10, 18],
    [5, 'Молекулярные машины', 39, 2, 10, 8]
  ];
  function newSlot(ch, sec, seq) {
    if (sec === 'm') return { id: ch + 'm' + seq, title: 'Рис. ' + ch + '.' + seq, caption: '', items: [] };
    const k = TASK_SECS.includes(sec) ? sec : 't';
    return { id: ch + k + seq, title: SECTIONS[k].one + ' ' + ch + '.' + seq, caption: '', text: '', cond: { items: [] }, ans: { items: [] } };
  }
  function nextSeq(chapter, sec) {
    const list = chapter[SECTIONS[sec].key] || [];
    let mx = 0;
    for (const s of list) { const m = new RegExp('^' + chapter.n + sec + '(\\d+)$').exec(s.id); if (m) mx = Math.max(mx, +m[1]); }
    return Math.max(mx, list.length) + 1;
  }
  function emptyBook() {
    return {
      version: 1, title: 'Супрамолекулярная химия',
      chapters: CHAPTERS.map(([n, title, m, t, x, q]) => ({
        n, title,
        materials: Array.from({ length: m }, (_, i) => newSlot(n, 'm', i + 1)),
        tasks: Array.from({ length: t }, (_, i) => newSlot(n, 't', i + 1)),
        tests: Array.from({ length: x }, (_, i) => newSlot(n, 'x', i + 1)),
        questions: Array.from({ length: q }, (_, i) => newSlot(n, 'q', i + 1))
      }))
    };
  }



  function formatNote(raw) {
    let s = String(raw == null ? '' : raw);
    if (!String(s).trim()) return '';
    s = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    s = s.replace(/_\{([^}]+)\}/g, '<sub>$1</sub>').replace(/\^\{([^}]+)\}/g, '<sup>$1</sup>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    s = s.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<i>$2</i>');
    function formula(chunk) {
      // заряд комплекса: [Fe(CN)6]3–, [Ni(NH3)6]2+
      chunk = chunk.replace(/\](\d*[+\-–])(?=$|[\s,;:.)\]»]|-(?=[а-яё]))/gi, ']<sup>$1</sup>');
      // число групп после скобки: (NH3)6], (В-1)6–(А-1)4
      chunk = chunk.replace(/\)(\d+)(?=[\]\[(–A-Z])/g, ')<sub>$1</sub>');
      // ионы: Na+, Cu2+, SO42-, NH4+, PF6–; дефис перед русским словом/буквой не заряд (β-D-фруктоза, FoF1-АТФаза)
      chunk = chunk.replace(/(^|[^A-Za-zА-Яа-яЁё0-9])([A-Z][A-Za-z0-9]*)([+\-–])(?=$|[\s,;:.)\]»]|-(?=[а-яё]))/gi, (all, pre, body, sign) => {
        if (!/^[A-Z]/.test(body)) return all;
        let form = body, ch = sign;
        if (/^[A-Z][a-z]?\d$/.test(body)) { form = body.slice(0, -1); ch = body.slice(-1) + sign; }
        else if (/\d\d$/.test(body)) { form = body.slice(0, -1); ch = body.slice(-1) + sign; }
        else if (sign === '-' && /^[A-Z]$/.test(body)) return all; // «C- и N-прикрепленные»
        return pre + form.replace(/([A-Z][a-z]?)(\d+)/g, '$1<sub>$2</sub>') + '<sup>' + ch + '</sup>';
      });
      chunk = chunk.replace(/([A-Z][a-z]?)(\d+)(?![^<]*<\/su[bp]>)/g, '$1<sub>$2</sub>');
      return chunk;
    }
    s = s.split(/(<[^>]+>)/).map((part, i) => i % 2 ? part : formula(part)).join('');
    s = s.replace(/\n/g, '<br>');
    return s;
  }

  function figMeta(id) {
    const m = String(id || '').match(/^(\d+)([mtxq])(\d+)$/);
    return m ? { id: String(id), chapter: +m[1], sec: m[2], n: +m[3] } : null;
  }
  function studentBack(fig, bk) {
    const s = safeBack(bk);
    if (s) return s;
    if (fig && fig.chapter) return bookHref(fig.chapter, TASK_SECS.includes(fig.sec) ? 't' : '');
    return 'book.html';
  }
  function renderTree(box, book, curId) {
    if (!box) return;
    box.innerHTML = '';
    const cur = curId ? findSlot(book, curId) : null;
    const curCh = cur && cur.chapter.n, curSec = cur && cur.sec;
    for (const ch of book.chapters || []) {
      const lists = ALL_SECS.map(sec => [sec, SECTIONS[sec].name, (ch[SECTIONS[sec].key] || []).filter(visibleToStudents)]).filter(x => x[2].length);
      if (!lists.length) continue;
      const det = document.createElement('details');
      det.className = 'bch';
      det.open = curCh === ch.n;
      const sum = document.createElement('summary');
      sum.textContent = 'Глава ' + ch.n + '. ' + (ch.title || '');
      det.appendChild(sum);
      for (const [sec, name, list] of lists) {
        const d2 = document.createElement('details');
        d2.className = 'bsec';
        d2.dataset.sec = sec;
        d2.open = curCh === ch.n && curSec === sec;
        const s2 = document.createElement('summary');
        s2.textContent = name + ' · ' + list.length;
        d2.appendChild(s2);
        const ul = document.createElement('div');
        ul.className = 'bfigs';
        for (const slot of list) {
          const a = document.createElement('a');
          a.href = itemHref(slot, 'ch=' + ch.n + (sec !== 'm' ? '&tab=t' : ''), answersShown(book, ch, slot));
          a.dataset.id = slot.id;
          a.textContent = slot.title || slot.id;
          if (slot.id === curId) { a.className = 'cur'; a.setAttribute('aria-current', 'page'); }
          ul.appendChild(a);
        }
        d2.appendChild(ul);
        det.appendChild(d2);
      }
      box.appendChild(det);
    }
  }

  // ---------- текст задания (задача / тест / вопрос) ----------
  // ученикам — без ответа из учебника (key)
  // копия для ученика: без ответа, если ответы скрыты (show !== true)
  function studentCopy(slot, show) {
    const c = Object.assign({}, slot);
    delete c.hideAnswer;
    if (show !== true) { delete c.key; delete c.correct; if (c.ans) c.ans = { items: [] }; }
    return c;
  }
  function plainText(slot, max) {
    const t = String((slot && slot.text) || '').replace(/\[\[(img|chart)\d+\]\]/g, ' ').replace(/[_^]\{([^}]*)\}/g, '$1').replace(/\*+/g, '').replace(/\s+/g, ' ').trim();
    return max && t.length > max ? t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : t;
  }
  function imgEl(im, alt) {
    const a = document.createElement('a');
    a.className = 'it-img';
    a.href = im.src; a.target = '_blank'; a.rel = 'noopener';
    const img = document.createElement('img');
    img.src = im.src; img.alt = alt || 'Рисунок к заданию'; img.loading = 'lazy'; img.decoding = 'async';
    if (im.w && im.h) { img.width = im.w; img.height = im.h; }
    a.appendChild(img);
    return a;
  }
  /* Рисует задание в box. opts: { teacher: true } — ответ из учебника раскрыт блоком (редактор);
     { answer: { ans3D: 'ссылка' | функция } } — у ученика кнопка «Ответ» (текст, картинки и, если есть, 3D-модель ответа). */
  function renderItem(box, slot, opts) {
    opts = opts || {};
    box.innerHTML = '';
    box.classList.add('itembody');
    const used = { img: new Set(), chart: new Set() };
    const imgs = slot.imgs || [], charts = slot.charts || [];
    const addChart = (spec, i) => {
      const d = document.createElement('div'); d.className = 'it-chart'; d.dataset.chart = String(i);
      box.appendChild(d);
      if (window.PVChart) PVChart.render(d, spec); else d.textContent = 'График недоступен.';
    };
    const paras = String(slot.text || '').split(/\n+/).map(x => x.trim()).filter(Boolean);
    for (const p of paras) {
      const tok = /^\[\[(img|chart)(\d+)\]\]$/.exec(p);
      if (tok) {
        const i = +tok[2] - 1;
        if (tok[1] === 'img' && imgs[i]) { box.appendChild(imgEl(imgs[i], (slot.title || '') + ', рисунок ' + (i + 1))); used.img.add(i); }
        if (tok[1] === 'chart' && charts[i]) { addChart(charts[i], i); used.chart.add(i); }
        continue;
      }
      const el = document.createElement('p');
      const sub = /^([а-еa-e])\.\s+/.exec(p);
      el.innerHTML = sub ? '<b>' + sub[1] + '.</b> ' + formatNote(p.slice(sub[0].length)) : formatNote(p);
      box.appendChild(el);
    }
    charts.forEach((c, i) => { if (!used.chart.has(i)) addChart(c, i); });
    imgs.forEach((im, i) => { if (!used.img.has(i)) box.appendChild(imgEl(im, (slot.title || '') + ', рисунок ' + (i + 1))); });
    const opt = (slot.options || []).filter(o => o && String(o.t || '').trim());
    const quizOn = !opts.teacher && opts.quiz && (opt.length || (slot.choices || []).length);
    if (quizOn) renderQuiz(box, slot, opt, opts.quiz);
    else if (opt.length) {
      const ol = document.createElement('ol'); ol.className = 'it-opts';
      for (const o of opt) {
        const li = document.createElement('li');
        const k = document.createElement('b'); k.textContent = (o.k || '') + ')';
        if (opts.teacher && (slot.correct || []).includes(o.k)) { li.classList.add('ok'); li.title = 'Правильный ответ'; }
        const t = document.createElement('span'); t.innerHTML = formatNote(o.t);
        li.append(k, ' ', t); ol.appendChild(li);
      }
      box.appendChild(ol);
    }
    if (slot.app) {
      const a = document.createElement('a'); a.className = 'it-app'; a.href = slot.app;
      a.textContent = 'Открыть интерактивную задачу';
      box.appendChild(a);
    }
    if (slot.hint && String(slot.hint).trim()) {
      const d = document.createElement('details'); d.className = 'it-hint';
      const s2 = document.createElement('summary'); s2.textContent = 'Подсказка';
      d.appendChild(s2);
      for (const t of String(slot.hint).replace(/^Подсказка:\s*/i, '').split(/\n+/).filter(x => x.trim())) { const p = document.createElement('p'); p.innerHTML = formatNote(t); d.appendChild(p); }
      box.appendChild(d);
    }
    if (!opts.teacher && opts.answer && (hasKey(slot) || opts.answer.ans3D)) {
      const wrap = document.createElement('div'); wrap.className = 'it-answer';
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'it-ansbtn'; btn.setAttribute('aria-expanded', 'false');
      const panel = document.createElement('div'); panel.className = 'it-anspanel'; panel.hidden = true;
      panel.id = 'ans-' + String(slot.id || 'x').replace(/[^\w-]/g, ''); btn.setAttribute('aria-controls', panel.id);
      const label = () => { btn.innerHTML = '<span class="ic" aria-hidden="true">' + (panel.hidden ? '💡' : '✕') + '</span>' + (panel.hidden ? 'Ответ' : 'Скрыть ответ'); };
      if (hasKey(slot)) {
        for (const p of String(slot.key.text || '').split(/\n+/).filter(x => x.trim())) { const e = document.createElement('p'); e.innerHTML = formatNote(p); panel.appendChild(e); }
        (slot.key.imgs || []).forEach((im, i) => panel.appendChild(imgEl(im, (slot.title || '') + ', ответ' + (slot.key.imgs.length > 1 ? ', рисунок ' + (i + 1) : ''))));
      }
      if (opts.answer.ans3D) {
        const a = document.createElement('a'); a.className = 'it-ans3d'; a.textContent = 'Открыть 3D-модель ответа';
        if (typeof opts.answer.ans3D === 'function') { a.href = '#'; a.onclick = e => { e.preventDefault(); opts.answer.ans3D(); }; } else a.href = opts.answer.ans3D;
        panel.appendChild(a);
      }
      btn.onclick = () => { panel.hidden = !panel.hidden; btn.setAttribute('aria-expanded', String(!panel.hidden)); wrap.classList.toggle('open', !panel.hidden); label(); };
      label();
      wrap.append(btn, panel); box.appendChild(wrap);
    }
    if (opts.teacher && slot.key && ((slot.key.text && slot.key.text.trim()) || (slot.key.imgs || []).length)) {
      const d = document.createElement('details'); d.className = 'it-key';
      const s2 = document.createElement('summary'); s2.textContent = 'Ответ из учебника (видит только учитель)';
      d.appendChild(s2);
      for (const p of String(slot.key.text || '').split(/\n+/).filter(x => x.trim())) { const e = document.createElement('p'); e.innerHTML = formatNote(p); d.appendChild(e); }
      for (const im of slot.key.imgs || []) d.appendChild(imgEl(im, 'Ответ'));
      box.appendChild(d);
    }
    return box;
  }
  /* Тест как викторина: выбор варианта → «Проверить» → подсветка; «Попробовать снова».
     q.check === false — ответы скрыты: выбирать можно, проверки нет. Несколько верных букв — можно выбрать несколько. */
  function renderQuiz(box, slot, opt, q) {
    const letters = opt.length ? opt.map(o => o.k) : (slot.choices || []);
    const correct = (slot.correct || []).filter(k => letters.includes(k));
    const canCheck = q.check !== false && correct.length > 0;
    const multi = correct.length > 1;
    const wrap = document.createElement('div'); wrap.className = 'it-quiz' + (opt.length ? '' : ' letters');
    const help = document.createElement('div'); help.className = 'it-qhelp';
    help.textContent = multi ? 'Выберите все верные варианты' + (opt.length ? '' : ' (буквы на рисунке)') : 'Выберите вариант ответа' + (opt.length ? '' : ' (буквы на рисунке)');
    const list = document.createElement(opt.length ? 'ol' : 'div'); list.className = opt.length ? 'it-opts quiz' : 'it-letters';
    list.setAttribute('role', multi ? 'group' : 'radiogroup'); list.setAttribute('aria-label', 'Варианты ответа');
    const chosen = new Set(); let checked = false;
    const btns = [];
    letters.forEach((k, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'it-opt'; b.dataset.k = k;
      b.setAttribute('role', multi ? 'checkbox' : 'radio'); b.setAttribute('aria-checked', 'false');
      const kb = document.createElement('b'); kb.textContent = k + ')';
      b.appendChild(kb);
      if (opt.length) { const t = document.createElement('span'); t.className = 'tx'; t.innerHTML = formatNote(opt[i].t); b.append(' ', t); }
      const mark = document.createElement('span'); mark.className = 'mk'; mark.setAttribute('aria-hidden', 'true'); b.appendChild(mark);
      b.onclick = () => {
        if (checked) return;
        if (multi) { if (chosen.has(k)) chosen.delete(k); else chosen.add(k); }
        else { chosen.clear(); chosen.add(k); }
        paint();
      };
      btns.push(b);
      if (opt.length) { const li = document.createElement('li'); li.appendChild(b); list.appendChild(li); } else list.appendChild(b);
    });
    const row = document.createElement('div'); row.className = 'it-qrow';
    const chk = document.createElement('button'); chk.type = 'button'; chk.className = 'it-check'; chk.textContent = 'Проверить';
    const res = document.createElement('div'); res.className = 'it-qres'; res.setAttribute('aria-live', 'polite');
    function paint() {
      for (const b of btns) {
        const k = b.dataset.k, on = chosen.has(k);
        b.classList.toggle('sel', on); b.setAttribute('aria-checked', String(on));
        b.classList.remove('ok', 'bad', 'miss');
        b.querySelector('.mk').textContent = '';
        if (checked) {
          const good = correct.includes(k);
          if (on && good) { b.classList.add('ok'); b.querySelector('.mk').textContent = '✓'; }
          else if (on && !good) { b.classList.add('bad'); b.querySelector('.mk').textContent = '✗'; }
          else if (good) { b.classList.add('miss'); b.querySelector('.mk').textContent = '✓'; }
        }
        b.disabled = checked;
      }
      chk.disabled = !checked && !chosen.size;
      chk.textContent = checked ? 'Попробовать снова' : 'Проверить';
      wrap.classList.toggle('done', checked);
    }
    chk.onclick = () => {
      if (checked) { checked = false; chosen.clear(); res.textContent = ''; res.className = 'it-qres'; paint(); return; }
      if (!chosen.size) return;
      checked = true;
      const right = [...chosen].filter(k => correct.includes(k)).length, wrong = chosen.size - right;
      const all = right === correct.length && !wrong;
      res.className = 'it-qres ' + (all ? 'ok' : right && !wrong ? 'part' : 'bad');
      res.textContent = all ? 'Верно!' : right && !wrong ? 'Верно, но выбраны не все верные варианты' : (multi && right ? 'Есть ошибки — верные варианты отмечены зелёным' : 'Неверно — верный вариант отмечен зелёным');
      paint();
    };
    wrap.append(help, list);
    if (canCheck) { row.append(chk, res); wrap.appendChild(row); }
    paint();
    box.appendChild(wrap);
  }
  let itemCss = false;
  function ensureItemCss() {
    if (itemCss || typeof document === 'undefined') return; itemCss = true;
    const st = document.createElement('style');
    st.textContent = '.itembody{font-size:16px;line-height:1.5;overflow-wrap:anywhere}.itembody p{margin:0 0 10px}' +
      '.itembody sub,.itembody sup{font-size:.75em;line-height:0}' +
      '.itembody .it-img{display:block;margin:10px 0 12px;background:#fff;border-radius:10px;border:1px solid var(--ui-line,#d6dbe4);overflow:hidden;max-width:640px}' +
      '.itembody .it-img img{display:block;width:100%;height:auto}' +
      '.itembody .it-opts{list-style:none;margin:8px 0 12px;padding:0;display:grid;gap:6px}' +
      '.itembody .it-opts li{padding:8px 12px;border-radius:10px;background:var(--ui-acc-soft,#e8efff);display:flex;gap:6px;align-items:baseline}' +
      '.itembody .it-opts li b{flex:none;min-width:1.4em}' +
      '.itembody details{margin:10px 0;padding:8px 12px;border-radius:10px;border:1px dashed var(--ui-line,#d6dbe4)}' +
      '.itembody details summary{cursor:pointer;font-weight:700;min-height:28px}.itembody .it-key{border-color:#f59e0b;background:color-mix(in srgb,#f59e0b 8%,transparent)}' +
      '.itembody .it-answer{margin:14px 0 6px}' +
      '.itembody .it-opts li.ok{outline:2px solid #16a34a}' +
      '.itembody .it-quiz{margin:8px 0 10px}.itembody .it-qhelp{font-size:13px;color:var(--ui-muted,#5b6475);margin:0 0 6px}' +
      '.itembody .it-opts.quiz li{padding:0;background:none;display:block}' +
      '.itembody .it-opt{display:flex;gap:8px;align-items:baseline;width:100%;min-height:44px;padding:10px 12px;border-radius:12px;border:2px solid transparent;background:var(--ui-acc-soft,#e8efff);color:inherit;font:inherit;text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
      '.itembody .it-opt b{flex:none;min-width:1.4em}.itembody .it-opt .tx{flex:1}.itembody .it-opt .mk{flex:none;margin-left:auto;font-weight:800;font-size:18px}' +
      '.itembody .it-opt.sel{border-color:var(--ui-acc,#2563eb);background:color-mix(in srgb,var(--ui-acc,#2563eb) 16%,transparent)}' +
      '.itembody .it-opt:disabled{cursor:default;opacity:1;color:inherit}' +
      '.itembody .it-opt.ok{border-color:#16a34a;background:color-mix(in srgb,#16a34a 18%,transparent)}.itembody .it-opt.ok .mk,.itembody .it-opt.miss .mk{color:#16a34a}' +
      '.itembody .it-opt.bad{border-color:#dc2626;background:color-mix(in srgb,#dc2626 15%,transparent)}.itembody .it-opt.bad .mk{color:#dc2626}' +
      '.itembody .it-opt.miss{border-color:#16a34a;border-style:dashed}' +
      '.itembody .it-letters{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 10px}.itembody .it-letters .it-opt{width:auto;min-width:56px;justify-content:center;font-size:18px}.itembody .it-letters .it-opt .mk{margin-left:4px}' +
      '.itembody .it-qrow{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:10px 0 4px}' +
      '.itembody .it-check{min-height:44px;padding:0 20px;border-radius:999px;border:0;background:var(--ui-acc,#2563eb);color:#fff;font:700 16px/1 inherit;font-family:inherit;cursor:pointer}' +
      '.itembody .it-check:disabled{opacity:.45;cursor:default}.itembody .it-quiz.done .it-check{background:transparent;color:var(--ui-acc,#2563eb);border:2px solid currentColor}' +
      '.itembody .it-qres{font-weight:700}.itembody .it-qres.ok{color:#15803d}.itembody .it-qres.bad{color:#b91c1c}.itembody .it-qres.part{color:#b45309}' +
      '.itembody .it-app{display:flex;align-items:center;justify-content:center;gap:8px;margin:16px 0 4px;min-height:48px;padding:0 18px;border-radius:12px;background:#2563eb;color:#fff;font:700 16px/1 inherit;font-family:inherit;text-decoration:none;box-shadow:0 1px 2px rgba(0,0,0,.15)}' +
      '.itembody .it-app:focus-visible{outline:3px solid color-mix(in srgb,#2563eb 55%,#fff);outline-offset:2px}' +
      '.itembody .it-ansbtn{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 18px;border-radius:999px;border:0;background:#f59e0b;color:#1f1300;font:700 16px/1 inherit;font-family:inherit;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,.15)}' +
      '.itembody .it-ansbtn:focus-visible{outline:3px solid color-mix(in srgb,#f59e0b 55%,#fff);outline-offset:2px}' +
      '.itembody .it-answer.open .it-ansbtn{background:transparent;color:inherit;border:2px solid #f59e0b}' +
      '.itembody .it-ansbtn .ic{font-size:18px;line-height:1}' +
      '.itembody .it-anspanel{margin-top:10px;padding:10px 14px;border-radius:12px;border-left:4px solid #f59e0b;background:color-mix(in srgb,#f59e0b 10%,transparent)}' +
      '.itembody .it-anspanel p:last-child{margin-bottom:0}' +
      '.itembody .it-ans3d{display:inline-flex;align-items:center;min-height:44px;margin-top:6px;padding:0 16px;border-radius:12px;background:var(--ui-acc,#2563eb);color:#fff;font-weight:700;text-decoration:none}';
    document.head.appendChild(st);
  }
  function renderItemStyled(box, slot, opts) { ensureItemCss(); return renderItem(box, slot, opts); }

  window.PVBook = { BOOK_PATH, SECTIONS, TASK_SECS, ALL_SECS, TAB_NAMES, CHAPTERS, loadBook, filled, partFilled, isTask, has3D, hasText, visibleToStudents, findSlot, figHref, itemHref, hasKey, hasAnswer, answersShown, student3D, bookHref, safeBack, countItems, figureDef, newSlot, nextSeq, emptyBook, figMeta, studentBack, renderTree, formatNote, renderItem: renderItemStyled, plainText, studentCopy };
})();
