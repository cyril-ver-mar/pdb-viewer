/* Правки просмотрщика и редактора учебника: раскладка, информация, замена файла, параметры.
   GitHub API в браузере поддельный. Запуск: BASE=http://127.0.0.1:18431/ SHOTS=/workspace/shots node tools/test-polish.mjs */
import fs from 'fs';
import path from 'path';
import { chromium, webkit, devices } from 'playwright';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const BASE = process.env.BASE || 'http://127.0.0.1:18431/';
const SHOTS = process.env.SHOTS || '';
const fails = [];
const ok = (name, cond, info) => { console.log((cond ? '✓ ' : '✗ ') + name + (info ? '  ' + info : '')); if (!cond) fails.push(name + ' ' + (info || '')); };

const BOOKJSON = (() => {
  const b = JSON.parse(fs.readFileSync(path.join(ROOT, 'structures/_book/book.json'), 'utf8'));
  b.chapters[3].materials.push({
    id: '4m99', title: 'Рис. 4.99 (тест правок)',
    caption: 'Общая подпись рисунка про H2O.',
    hidden: true,
    items: [
      { t: '18-краун-6', s: 'pdb:structures/_test/mae/lock-overlap.mae', note: 'Пояснение части 1: ион Cu2+.', lock: { hide: [2, 99] } },
      { t: 'Часть 2', s: 'pdb:structures/_test/mae/lock-overlap.mae', note: 'Пояснение части 2.' }
    ]
  });
  return JSON.stringify(b);
})();

const overlapFn = () => {
  const vis = el => {
    if (!el) return false;
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };
  const box = el => {
    let r = el.getBoundingClientRect();
    let b = { l: r.left, t: r.top, r: r.right, b: r.bottom };
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const st = getComputedStyle(p);
      if (/(auto|scroll|hidden)/.test(st.overflow + st.overflowX + st.overflowY)) {
        const pr = p.getBoundingClientRect();
        b.l = Math.max(b.l, pr.left); b.t = Math.max(b.t, pr.top);
        b.r = Math.min(b.r, pr.right); b.b = Math.min(b.b, pr.bottom);
      }
    }
    if (b.r - b.l < 1 || b.b - b.t < 1) return null;
    return { ...b, id: el.id || el.className || el.tagName, w: b.r - b.l, h: b.b - b.t };
  };
  const hit = (a, b) => a.l < b.r - 0.5 && a.r > b.l + 0.5 && a.t < b.b - 0.5 && a.b > b.t + 0.5;
  const nodes = [];
  const add = (sel, group) => { document.querySelectorAll(sel).forEach(el => { if (!vis(el)) return; const b = box(el); if (b) nodes.push({ group, ...b }); }); };
  add('#toolbar button:not(.hidden)', 'toolbar');
  add('#bBookTree', 'tree');
  add('#figCap.hastext', 'cap');
  add('#bookNav a', 'nav');
  add('#taskBar:not(.hidden) button:not(.hidden)', 'task');
  const modal = document.querySelector('.sheet.open:not(#sheetSet)');
  if (!modal) add('#sheetSet.open .chip, #sheetSet.open h3, #sheetSet.open #setCur, #sheetSet.open #setFigDesc', 'set');
  const pairs = [];
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    if (nodes[i].group === nodes[j].group) continue;
    if (nodes[i].group === 'nav' && nodes[j].group === 'nav') continue;
    if (hit(nodes[i], nodes[j])) pairs.push(nodes[i].group + '/' + nodes[i].id + ' ∩ ' + nodes[j].group + '/' + nodes[j].id);
  }
  return { pairs, n: nodes.length, tb: nodes.filter(n => n.group === 'toolbar').length, tree: nodes.some(n => n.group === 'tree'), compact: document.documentElement.classList.contains('setopen') && !(innerWidth > 820 && innerHeight > 540) };
};

const ready = p => p.waitForFunction(() => window.pdbViewer && pdbViewer.mv && pdbViewer.mv.model && document.getElementById('overlay').classList.contains('hide'), null, { timeout: 25000 }).then(() => p.waitForTimeout(500));

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function checkLayout(p, label, shotName) {
  await p.waitForFunction(() => {
    if (window.pdbViewer && pdbViewer.fitBookChrome) pdbViewer.fitBookChrome();
    const set = document.getElementById('sheetSet');
    const tb = document.getElementById('toolbar');
    if (!set || !tb) return false;
    const side = innerWidth > 820 && innerHeight > 540;
    if (!set.classList.contains('open') || side) return true;
    return Math.abs(set.getBoundingClientRect().bottom - tb.getBoundingClientRect().top) <= 2;
  }, null, { timeout: 8000 });
  await p.waitForTimeout(150);
  const r = await p.evaluate(overlapFn);
  ok(`${label}: нет пересечения панелей`, r.pairs.length === 0 && (r.tree || r.compact) && r.tb > 0, JSON.stringify(r));
  if (SHOTS && shotName) await p.screenshot({ path: path.join(SHOTS, shotName) });
  return r;
}

const contexts = [
  ['iphone-se', { ...(({ defaultBrowserType, ...d }) => d)(devices['iPhone SE']), viewport: { width: 375, height: 667, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } }],
  ['iphone13', (({ defaultBrowserType, ...d }) => d)(devices['iPhone 13'])],
  ['iphone13-land', { ...(({ defaultBrowserType, ...d }) => d)(devices['iPhone 13 landscape'] || devices['iPhone 13']), viewport: { width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 3 } }],
  ['pixel', (({ defaultBrowserType, ...d }) => d)(devices['Pixel 7'])],
  ['desk', { viewport: { width: 1280, height: 800 } }]
];

// 1. раскладка на первом открытии и после смены панелей
for (const [label, device] of contexts) {
  const ctx = await browser.newContext(device);
  const p = await ctx.newPage();
  await p.goto(BASE + 'index.html?fig=4m2', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await ready(p);
  await checkLayout(p, `[${label}] первое открытие 4m2 (меню выбора открыто)`, label === 'iphone13' ? 'polish-first-iphone.png' : (label === 'desk' ? 'polish-first-desk.png' : (label === 'pixel' ? 'polish-first-pixel.png' : '')));
  // закрыть меню выбора
  await p.evaluate(() => { const b = document.getElementById('setClose'); if (b) b.click(); });
  await p.waitForTimeout(400);
  await checkLayout(p, `[${label}] после закрытия «Выбор структуры»`);
  // снова открыть
  const setBtn = p.locator('#bSet:not(.hidden)');
  if (await setBtn.count()) { await setBtn.click(); await p.waitForTimeout(400); await checkLayout(p, `[${label}] снова открыто «Выбор структуры»`); }
  await p.close();
  await ctx.close();
}

// 2, 5, 6: информация, подписи, порядок в «Выбор структуры»
{
  const ctx = await browser.newContext((({ defaultBrowserType, ...d }) => d)(devices['iPhone 13']));
  await ctx.route('**/structures/_book/book.json*', route => route.fulfill({ status: 200, contentType: 'application/json', body: BOOKJSON }));
  const p = await ctx.newPage();
  await p.goto(BASE + 'index.html?fig=4m99', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await ready(p);
  await p.evaluate(() => pdbViewer.fitBookChrome && pdbViewer.fitBookChrome());
  await p.waitForTimeout(300);
  const picker = await p.evaluate(() => {
    const ids = [...document.querySelector('#sheetSet').children].map(e => e.id || e.className).filter(Boolean);
    const desc = document.getElementById('setFigDesc');
    const cur = document.getElementById('setCur');
    const menu = document.getElementById('setMenu');
    const cap = document.getElementById('figCap');
    const capFs = cap.querySelector('.cap') && getComputedStyle(cap.querySelector('.cap')).fontSize;
    const noteFs = cap.querySelector('.note') && getComputedStyle(cap.querySelector('.note')).fontSize;
    return {
      ids, desc: desc && desc.innerText, cur: cur && cur.innerText,
      descBefore: desc && cur && desc.compareDocumentPosition(cur) & Node.DOCUMENT_POSITION_FOLLOWING,
      curBeforeMenu: cur && menu && cur.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING,
      descSize: desc && getComputedStyle(desc).fontSize,
      capFs, noteFs,
      capHtml: cap.innerHTML
    };
  });
  ok('[iphone] выбор структуры: сначала описание рисунка, затем «Часть», затем кнопки',
    picker.descBefore && picker.curBeforeMenu && /Общая подпись/.test(picker.desc) && /Часть 1/.test(picker.cur),
    JSON.stringify({ desc: picker.desc, cur: picker.cur, ids: picker.ids }));
  const capPx = parseFloat(picker.capFs), notePx = parseFloat(picker.noteFs);
  ok('[iphone] подпись рисунка больше, пояснение части меньше', capPx > notePx + 1.5, JSON.stringify({ cap: picker.capFs, note: picker.noteFs }));
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'polish-picker-iphone.png') });

  await p.click('#bInfo');
  await p.waitForSelector('#sheetInfo.open');
  const info = await p.evaluate(() => ({
    title: document.getElementById('iTitle').textContent,
    listHidden: document.getElementById('iList').classList.contains('hidden') || !document.getElementById('iList').innerText.trim(),
    help: document.getElementById('iHelpBody').innerText,
    tech: /Атомов|Источник|формул/i.test(document.getElementById('sheetInfo').innerText)
  }));
  ok('[iphone] информация рисунка: только памятка, без технической сводки',
    /Как смотреть/.test(info.title) && info.listHidden && /враща/.test(info.help) && /атом/.test(info.help) && /Выбор/.test(info.help) && !info.tech,
    JSON.stringify(info));
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'polish-info-iphone.png') });
  await p.close();

  // каталог сохраняет техническую информацию
  const p2 = await ctx.newPage();
  await p2.goto(BASE + '?pdb=structures/Белки/1crn.pdb&style=stick&nav=1', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await ready(p2);
  await p2.click('#bInfo');
  await p2.waitForSelector('#sheetInfo.open');
  const cat = await p2.evaluate(() => ({ title: document.getElementById('iTitle').textContent, list: document.getElementById('iList').innerText, help: document.getElementById('iHelpBody').innerText }));
  ok('[iphone] каталог: техническая информация на месте', /Атомов/.test(cat.list) && /враща/.test(cat.help) && !/Как смотреть рисунок/.test(cat.title), JSON.stringify({ title: cat.title, list: cat.list.slice(0, 120) }));
  await p2.close();
  await ctx.close();
}

// 3, 4: редактор — заменить файл и подсказка параметров
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('**/structures/_book/book.json*', route => route.fulfill({ status: 200, contentType: 'application/json', body: BOOKJSON }));
  const rec = { calls: [] };
  await ctx.route('https://api.github.com/**', route => {
    rec.calls.push(route.request().method() + ' ' + new URL(route.request().url()).pathname);
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  const a = await ctx.newPage();
  await a.goto(BASE + 'redaktor-uchebnika-q7m4.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await a.waitForFunction(() => window.bookAdmin && bookAdmin.book, null, { timeout: 20000 });
  await a.evaluate(() => { sessionStorage.setItem('book-admin-gh-token', 'test-token'); localStorage.removeItem('book-admin-draft'); });
  await a.evaluate(() => bookAdmin.select(4, 'm'));
  await a.waitForTimeout(300);
  await a.evaluate(() => { const btn = document.querySelector('.slot[data-id="4m99"] [data-act=edit]'); if (btn) btn.click(); });
  await a.waitForSelector('.slot[data-id="4m99"] [data-act=replace]', { timeout: 8000 });
  const before = await a.evaluate(() => {
    const it = bookAdmin.book.chapters[3].materials.find(s => s.id === '4m99').items[0];
    return { t: it.t, note: it.note, hide: it.lock && it.lock.hide, s: it.s, ph: [...document.querySelectorAll('.slot[data-id="4m99"] .types-ph')].map(e => e.textContent) };
  });
  ok('[desk] редактор: «здесь появятся типы» напротив части без параметров', before.ph.includes('здесь появятся типы') && before.t === '18-краун-6', JSON.stringify(before));
  if (SHOTS) {
    await a.locator('.slot[data-id="4m99"] .types-ph').first().scrollIntoViewIfNeeded();
    await a.screenshot({ path: path.join(SHOTS, 'polish-params-desk.png') });
  }

  const tech = await a.evaluate(() => document.querySelector('.slot[data-id="4m99"] .tech') && document.querySelector('.slot[data-id="4m99"] .tech').innerText);
  // сведения грузятся async
  await a.waitForFunction(() => /Атомов/.test((document.querySelector('.slot[data-id="4m99"] .tech') || {}).innerText || ''), { timeout: 8000 }).catch(() => {});
  const tech2 = await a.evaluate(() => (document.querySelector('.slot[data-id="4m99"] .tech') || {}).innerText || '');
  ok('[desk] редактор: сведения о файле (атомы, источник) у части', /Атомов/.test(tech2) && /4/.test(tech2) && /lock-overlap/.test(tech2), tech2.slice(0, 250));

  await a.setInputFiles('.slot[data-id="4m99"] input[data-replace="0"]', path.join(ROOT, 'structures/_test/mae/test-scene.mae'));
  await a.waitForTimeout(800);
  const after = await a.evaluate(() => {
    const it = bookAdmin.book.chapters[3].materials.find(s => s.id === '4m99').items[0];
    const pending = [...bookAdmin.pending.keys()];
    return { t: it.t, note: it.note, hide: it.lock && it.lock.hide, s: it.s, pending, toast: (document.getElementById('toast') || {}).textContent };
  });
  ok('[desk] заменить файл: подпись, пояснение и порядок сохранены, лишние скрытые атомы сняты',
    after.t === '18-краун-6' && after.note === before.note && Array.isArray(after.hide) && after.hide.includes(2) && !after.hide.includes(99) && /test-scene/.test(after.s) && after.pending.some(p => /test-scene/.test(p)),
    JSON.stringify(after));
  if (SHOTS) await a.screenshot({ path: path.join(SHOTS, 'polish-replace-desk.png') });

  // параметры: появляется список «Ион»
  const hint = await a.evaluate(() => (document.querySelector('.slot[data-id="4m99"] .params-hint') || {}).textContent || '');
  // initially no params textarea because no controls — switch mode
  const mode = a.locator('.slot[data-id="4m99"] select').filter({ hasText: 'Список' }).first();
  // the mode select is the one with option Параметры
  await a.evaluate(() => {
    const slot = document.querySelector('.slot[data-id="4m99"]');
    const sel = [...slot.querySelectorAll('select')].find(s => [...s.options].some(o => /Параметры/.test(o.text)));
    if (sel) { sel.value = 'p'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
  });
  await a.waitForTimeout(400);
  const ta = a.locator('.slot[data-id="4m99"] textarea').filter({ hasText: '' }).first();
  await a.evaluate(() => {
    const slot = document.querySelector('.slot[data-id="4m99"]');
    const ta = [...slot.querySelectorAll('textarea')].find(t => (t.placeholder || '').includes('Ион') || (t.previousElementSibling && /Параметры/.test(t.previousElementSibling.textContent || '')));
    const all = [...slot.querySelectorAll('textarea')];
    const target = all.find(t => t.closest('label.params-hint, .ed') && t.placeholder.includes('Ион')) || all.find(t => /вариант/.test(t.placeholder || ''));
    if (target) { target.value = 'Ион: K+; Na+'; target.dispatchEvent(new Event('change', { bubbles: true })); }
  });
  await a.waitForTimeout(400);
  const params = await a.evaluate(() => {
    const slot = document.querySelector('.slot[data-id="4m99"]');
    const hint = (slot.querySelector('.params-hint') || {}).textContent || '';
    const labels = [...slot.querySelectorAll('.item select')].map(s => s.title || s.options[0] && s.options[0].textContent);
    const ph = slot.querySelectorAll('.types-ph').length;
    return { hint, labels, ph };
  });
  ok('[desk] параметры: подсказка про списки напротив частей, после ввода «Ион» появляется список',
    /напротив каждой части/.test(params.hint) && /Ион: K\+/.test(params.hint) && params.labels.some(t => /Ион/.test(t || '')) && params.ph === 0,
    JSON.stringify(params));
  ok('[desk] замена файла не писала в GitHub сама по себе', !rec.calls.some(c => /^(PUT|POST|PATCH|DELETE) /.test(c)), rec.calls.join(','));
  await a.close();
  await ctx.close();
}

// WebKit iPhone first-open layout
if (SHOTS) {
  const wk = await webkit.launch();
  const ctx = await wk.newContext((({ defaultBrowserType, ...d }) => d)(devices['iPhone 13']));
  const p = await ctx.newPage();
  await p.goto(BASE + 'index.html?fig=4m2', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await ready(p);
  await checkLayout(p, '[iphone-wk] первое открытие 4m2', 'polish-first-iphone-wk.png');
  await p.close();
  await ctx.close();
  await wk.close();
}

await browser.close();
if (fails.length) { console.log('\nFAIL', fails.length); process.exit(1); }
console.log('\nALL OK');
