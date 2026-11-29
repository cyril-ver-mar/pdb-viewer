/* Задачи, тестовые задания и контрольные вопросы как отдельные записи; интерактивный график изотерм.
   Запуск: BASE=http://127.0.0.1:18431/ SHOTS=/workspace/shots node tools/test-tasks.mjs */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { chromium, webkit, devices } from 'playwright';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const BASE = process.env.BASE || 'http://127.0.0.1:18431/';
const SHOTS = process.env.SHOTS || '';
const fails = [];
const ok = (name, cond, info) => { console.log((cond ? '✓ ' : '✗ ') + name + (info ? '  ' + info : '')); if (!cond) fails.push(name + ' ' + (info || '')); };
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name), fullPage: false }); };

// 0. данные и правило имён (Node)
const REAL = JSON.parse(fs.readFileSync(path.join(ROOT, 'structures/_book/book.json'), 'utf8'));
const WANT = { 1: [3, 10, 9], 2: [3, 10, 8], 3: [3, 10, 8], 4: [4, 10, 18], 5: [2, 10, 8] };
for (const c of REAL.chapters) {
  const got = [c.tasks.length, c.tests.length, c.questions.length];
  ok(`book.json: глава ${c.n} — задачи/тесты/вопросы ${got.join('/')}`, got.join('/') === WANT[c.n].join('/'));
  const all = [...c.tasks, ...c.tests, ...c.questions];
  ok(`book.json: глава ${c.n} — у заданий есть текст, id по разделам`, all.every(s => String(s.text || '').trim() || (s.imgs || []).length) && c.tests.every((s, i) => s.id === c.n + 'x' + (i + 1)) && c.questions.every((s, i) => s.id === c.n + 'q' + (i + 1)));
  for (const s of all) for (const im of [...(s.imgs || []), ...((s.key && s.key.imgs) || [])]) if (!fs.existsSync(path.join(ROOT, im.src))) ok('файл картинки ' + im.src, false);
}
const x12 = REAL.chapters[0].tests[1];
ok('1x2: график изотерм (4 кривые, H0 = 1 мМ) вместо рисунка из учебника', x12.charts && x12.charts[0].type === 'isotherm' && x12.charts[0].Ks.join() === '1000,10000,100000,1000000' && x12.charts[0].H0 === 1 && /\[\[chart1\]\]/.test(x12.text));
ok('демо-задача сохранена как 4t4', (s => s && s.cond.items.length === 1 && s.ans.items.length === 1)(REAL.chapters[3].tasks.find(s => s.id === '4t4')));
const require = createRequire(import.meta.url);
globalThis.window = globalThis.window || {};
const P = require(path.join(ROOT, 'assets/book-place.js'));
const N = n => { const r = P.parseName(n); return r ? P.slotId(r) + ':' + (r.part || '') : 'null'; };
ok('имена: «!4-3-1», «!з4-3-1», «!z4-3-1» → задача 4.3', N('!4-3-1.mae') === '4t3:cond' && N('!з4-3-1.mae') === '4t3:cond' && N('!z4.3.1.mae') === '4t3:cond', [N('!4-3-1.mae'), N('!з4-3-1.mae')].join());
ok('имена: «!т4-3-1», «!t…_ответ» → тестовое задание 4.3', N('!т4-3-1.mae') === '4x3:cond' && N('!t4-3-1_ответ.mae') === '4x3:ans', [N('!т4-3-1.mae'), N('!t4-3-1_ответ.mae')].join());
ok('имена: «!в», «!q», «!v» → вопрос', N('!в1-2-1.mae') === '1q2:cond' && N('!q1-2.mae') === '1q2:cond' && N('!v1-2-1.mae') === '1q2:cond', [N('!в1-2-1.mae'), N('!q1-2.mae')].join());
ok('имена: без «!» — рисунок', N('5-11-2.mae') === '5m11:cond' || N('5-11-2.mae').startsWith('5m11'), N('5-11-2.mae'));
ok('имена: файлы в репозитории латиницей', P.repoPath(P.parseName('!т4-3-1.mae')).endsWith('/4x3/test_4-3-1.mae') && P.repoPath(P.parseName('!в4-3-1.mae')).endsWith('/4q3/q_4-3-1.mae') && P.repoPath(P.parseName('!4-3-1.mae')).endsWith('/4t3/task_4-3-1.mae'));

// фикстура: тест 1.3 с 3D-структурой (условие) — проверка задания «текст + 3D»
const FIX = (() => { const b = JSON.parse(JSON.stringify(REAL)); b.chapters[0].tests[2].cond = { items: [{ t: '18-краун-6', s: 'pdb:structures/_supra/crown/complexes/6.sdf' }] }; return JSON.stringify(b); })();
const KEYTXT = REAL.chapters[0].tests[5].key.text.slice(0, 40);
const ready = p => p.waitForFunction(() => window.pdbViewer && pdbViewer.mv && pdbViewer.mv.model && document.getElementById('overlay').classList.contains('hide'), null, { timeout: 25000 }).then(() => p.waitForTimeout(400));
const noHScroll = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

const chrome = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let wk = null;
try { wk = await webkit.launch(); } catch (e) { console.log('webkit недоступен: ' + e.message); }

async function run(device, label, br) {
  const ctx = await br.newContext((({ defaultBrowserType, ...d }) => d)(device));
  await ctx.route('**/structures/_book/book.json*', route => route.fulfill({ status: 200, contentType: 'application/json', body: FIX }));
  const errs = [];
  const np = async () => { const p = await ctx.newPage(); p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); }); return p; };
  let p = await np();

  // 1. вкладка «Задачи и тесты» — три раздела
  await p.goto(BASE + 'book.html?ch=1&tab=t', { waitUntil: 'load' });
  await p.waitForSelector('#taskSecs .card');
  const secs = await p.$$eval('#taskSecs h2.sec-h', els => els.map(e => e.id + ':' + e.textContent));
  const cnt = await p.$$eval('#taskSecs .grid', gs => gs.map(g => g.querySelectorAll('.card').length));
  ok(`[${label}] глава 1: три раздела — Задачи, Тестовые задания, Контрольные вопросы`, secs.length === 3 && /sec-t:Задачи/.test(secs[0]) && /sec-x:Тестовые задания/.test(secs[1]) && /sec-q:Контрольные вопросы/.test(secs[2]) && cnt.join() === '3,10,9', secs.join(' | ') + ' ' + cnt.join());
  ok(`[${label}] глава 1: навигация по разделам`, await p.locator('.secnav a').count() === 3);
  ok(`[${label}] глава 1: без горизонтальной прокрутки`, await noHScroll(p));
  if (label !== 'pixel') await shot(p, `tasks-tab-${label}.png`);
  await p.click('.secnav a[href="#sec-x"]'); await p.waitForTimeout(400);
  const secTop = await p.$eval('#sec-x', e => e.getBoundingClientRect().top);
  ok(`[${label}] переход к разделу: заголовок не под шапкой`, secTop >= 40 && secTop < 200, String(secTop));
  // ответ нигде на странице ученика
  ok(`[${label}] ответы из учебника не попадают на страницу ученика`, !(await p.content()).includes(KEYTXT));

  // 2. тестовое задание только с текстом: варианты, подсказка, без ответа
  await p.click('#taskSecs .card[data-id="1x6"]');
  await p.waitForSelector('#itemBody');
  const it = await p.evaluate(() => ({ h1: document.querySelector('#item h1').textContent, opts: [...document.querySelectorAll('#itemBody .it-opts li')].map(li => li.textContent), hint: !!document.querySelector('#itemBody .it-hint'), key: !!document.querySelector('.it-key'), back: document.getElementById('bBack').getAttribute('href'), img: document.querySelectorAll('#itemBody .it-img img').length, url: location.search }));
  ok(`[${label}] тест 1.6: отдельная страница, 4 варианта а–г, рисунок`, it.h1 === 'Тестовое задание 1.6' && it.opts.length === 4 && it.opts.map(t => t[0]).join('') === 'абвг' && it.img === 1, JSON.stringify(it).slice(0, 300));
  ok(`[${label}] тест 1.6: «← Назад» — во вкладку заданий главы, ответа нет`, it.back === 'book.html?ch=1&tab=t' && !it.key && !(await p.content()).includes(KEYTXT), it.back);
  ok(`[${label}] тест 1.6: без горизонтальной прокрутки`, await noHScroll(p));
  if (label !== 'pixel') await shot(p, `tasks-test-${label}.png`);
  await p.click('.pn a >> nth=1'); await p.waitForSelector('#item[data-id="1x7"]');
  ok(`[${label}] «дальше» → тест 1.7`, true);
  // текст с вариантами: 2.4 — порядок а, б, в, г; подсказка
  await p.goto(BASE + 'book.html?item=2x4', { waitUntil: 'load' }); await p.waitForSelector('#itemBody');
  const o24 = await p.$$eval('#itemBody .it-opts li b', els => els.map(e => e.textContent).join(''));
  ok(`[${label}] тест 2.4: варианты по порядку, подсказка свёрнута`, o24 === 'а)б)в)г)' && await p.locator('#itemBody details.it-hint:not([open])').count() === 1, o24);

  // 3. задача
  await p.goto(BASE + 'book.html?item=1t2&bk=' + encodeURIComponent('ch=1&tab=t'), { waitUntil: 'load' }); await p.waitForSelector('#itemBody');
  const t12 = await p.evaluate(() => ({ ps: [...document.querySelectorAll('#itemBody > p')].map(e => e.textContent), img: document.querySelectorAll('#itemBody .it-img img').length }));
  ok(`[${label}] задача 1.2: абзацы а/б/в и схема равновесий`, t12.ps.length === 4 && /^а\. /.test(t12.ps[1]) && /соотношениями 1 : 1 \(HG\)/.test(t12.ps[1]) && t12.img === 1, JSON.stringify(t12).slice(0, 200));
  if (label !== 'pixel') await shot(p, `tasks-problem-${label}.png`);

  // 4. график изотерм в тесте 1.2
  await p.goto(BASE + 'book.html?item=1x2', { waitUntil: 'load' }); await p.waitForSelector('#itemBody .pvchart svg');
  const ch = await p.evaluate(() => {
    const c = document.querySelector('#itemBody .pvchart');
    const order = [...document.querySelectorAll('#itemBody > *')].map(e => e.classList.contains('it-chart') ? 'chart' : e.classList.contains('it-img') ? 'img' : e.tagName.toLowerCase());
    return { lines: c.querySelectorAll('polyline').length, vis: [...c.querySelectorAll('polyline')].filter(l => l.getAttribute('visibility') !== 'hidden').length, keys: [...c.querySelectorAll('.pvc-key')].map(b => b.textContent), text: c.textContent, order, a1: PVChart.alpha(1e6, 1, 1), a2: PVChart.alpha(1e6, 1, 2), a3: PVChart.alpha(1e3, 1, 1), w: c.getBoundingClientRect().width };
  });
  ok(`[${label}] изотермы: 4 кривые, легенда K = 10³…10⁶ М⁻¹`, ch.lines === 4 && ch.vis === 4 && ch.keys.length === 4 && /10³/.test(ch.keys[0]) && /10⁶/.test(ch.keys[3]), ch.keys.join(' | '));
  ok(`[${label}] изотермы: подписи осей`, ch.text.includes('Доля связанного «гостя»') && ch.text.includes('Соотношение количества «гость» / «хозяин»'));
  ok(`[${label}] изотермы: расчёт α (K = 10⁶: x = 1 → 0,969; x = 2 → 0,5; K = 10³, x = 1 → 0,382)`, Math.abs(ch.a1 - 0.969) < 0.002 && Math.abs(ch.a2 - 0.5) < 0.002 && Math.abs(ch.a3 - 0.382) < 0.002, [ch.a1, ch.a2, ch.a3].map(v => v.toFixed(3)).join());
  ok(`[${label}] изотермы: график после текста, затем пары молекул`, ch.order[0] === 'p' && ch.order[1] === 'chart' && ch.order[2] === 'img', ch.order.join());
  const box = await p.$eval('#itemBody .pvchart svg', s => { const r = s.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  if (device.hasTouch) await p.touchscreen.tap(box.x + box.w * 0.4, box.y + box.h * 0.5); else await p.mouse.move(box.x + box.w * 0.4, box.y + box.h * 0.5);
  await p.waitForTimeout(150);
  const rd = await p.$eval('#itemBody .pvc-read', e => e.textContent);
  ok(`[${label}] изотермы: касание показывает x и α для каждой кривой`, /x = /.test(rd) && (rd.match(/α = /g) || []).length === 4, rd);
  if (label !== 'pixel') await shot(p, `tasks-isotherm-${label}.png`);
  await p.click('#itemBody .pvc-key >> nth=0'); await p.waitForTimeout(100);
  const vis2 = await p.$$eval('#itemBody .pvchart polyline', ls => ls.filter(l => l.getAttribute('visibility') !== 'hidden').length);
  ok(`[${label}] изотермы: легенда выключает кривую`, vis2 === 3, String(vis2));
  await p.click('#itemBody .pvc-key >> nth=0');
  await p.$eval('#itemBody .pvc-h0 input', r => { r.value = '1'; r.dispatchEvent(new Event('input')); });
  const h0 = await p.$eval('#itemBody .pvc-title', e => e.textContent);
  ok(`[${label}] изотермы: ползунок H₀`, /H₀ = 10 мМ/.test(h0), h0);
  ok(`[${label}] изотермы: правильный вариант не раскрыт`, !(await p.content()).includes(REAL.chapters[0].tests[1].key.text.slice(0, 40)) && ch.w <= (device.viewport ? device.viewport.width : 1280));
  ok(`[${label}] изотермы: без горизонтальной прокрутки`, await noHScroll(p));

  // 5. задание с 3D: текст в панели задачи
  await p.goto(BASE + 'book.html?ch=1&tab=t', { waitUntil: 'load' }); await p.waitForSelector('#taskSecs .card');
  const h3 = await p.$eval('#taskSecs .card[data-id="1x3"]', a => a.getAttribute('href'));
  ok(`[${label}] тест 1.3 со структурой → просмотрщик`, /^index\.html\?fig=1x3&bk=/.test(h3), h3);
  await p.click('#taskSecs .card[data-id="1x3"]');
  await ready(p);
  const v = await p.evaluate(() => ({ t: (document.getElementById('taskText') || {}).textContent || '', opts: document.querySelectorAll('#taskText .it-opts li').length, key: !!document.querySelector('#taskText .it-key'), back: (document.getElementById('bBack') || {}).getAttribute ? document.getElementById('bBack').getAttribute('href') : '' }));
  ok(`[${label}] тест 1.3 в 3D: текст и варианты в панели, без ответа`, /аминокислот/.test(v.t) && v.opts === 4 && !v.key, JSON.stringify(v).slice(0, 200));
  if (label !== 'pixel') {
    await p.evaluate(() => { const b = document.getElementById('bTask') || document.querySelector('[data-sheet="sheetTask"]'); if (b && !document.querySelector('#sheetTask.open')) b.click(); });
    await p.waitForTimeout(300);
    await shot(p, `tasks-3d-${label}.png`);
  }
  // текст-only ?fig= перенаправляет на страницу задания
  await p.goto(BASE + 'index.html?fig=1x6&bk=' + encodeURIComponent('ch=1&tab=t'), { waitUntil: 'load' });
  await p.waitForURL(/book\.html\?item=1x6/, { timeout: 10000 }).catch(() => {});
  ok(`[${label}] ?fig= для задания без 3D → страница задания`, /book\.html\?item=1x6/.test(p.url()), p.url());
  ok(`[${label}] без ошибок консоли`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await p.close();

  // 6. редактор
  if (label !== 'pixel') {
    await ctx.route('https://api.github.com/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    const a = await ctx.newPage();
    a.on('dialog', d => d.accept());
    await a.goto(BASE + 'redaktor-uchebnika-q7m4.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await a.waitForFunction(() => window.bookAdmin && bookAdmin.book, null, { timeout: 20000 });
    await a.evaluate(() => { localStorage.removeItem('book-admin-draft'); });
    const tabs = await a.$$eval('#secTabs [data-sec]', els => els.map(e => e.textContent));
    ok(`[${label}] редактор: 4 раздела главы`, tabs.length === 4 && /Материалы/.test(tabs[0]) && /^Задачи \(3\)/.test(tabs[1]) && /Тестовые задания \(10\)/.test(tabs[2]) && /Контрольные вопросы и задания \(9\)/.test(tabs[3]), tabs.join(' | '));
    ok(`[${label}] редактор: правило имён для трёх разделов в «Загрузить файлы по именам»`, await a.$eval('#namingHelp', e => /!т5-3-1/.test(e.textContent) && /!в5-3-1/.test(e.textContent) && /!з5-3-1/.test(e.textContent)));
    await a.click('#secTabs [data-sec="x"]');
    await a.click('.slot[data-id="1x2"] [data-act=edit]');
    await a.waitForSelector('.slot[data-id="1x2"] .itemprev .pvchart');
    const ed = await a.evaluate(() => { const s = document.querySelector('.slot[data-id="1x2"]'); return { text: s.querySelector('textarea[data-f=text]').value, key: !!s.querySelector('.itemprev .it-key'), ks: s.querySelector('input[data-f=chartKs]').value, lines: s.querySelectorAll('.itemprev polyline').length }; });
    ok(`[${label}] редактор: тест 1.2 — текст, график, ответ учителю в предпросмотре`, /\[\[chart1\]\]/.test(ed.text) && ed.key && ed.ks === '1000; 10000; 100000; 1000000' && ed.lines === 4, JSON.stringify(ed).slice(0, 200));
    await a.fill('.slot[data-id="1x2"] input[data-f=chartKs]', '1000; 1000000');
    await a.waitForTimeout(500);
    const after = await a.evaluate(() => ({ ks: bookAdmin.book.chapters[0].tests[1].charts[0].Ks.join(), lines: document.querySelectorAll('.slot[data-id="1x2"] .itemprev polyline').length }));
    ok(`[${label}] редактор: K меняются, предпросмотр обновляется`, after.ks === '1000,1000000' && after.lines === 2, JSON.stringify(after));
    await a.fill('.slot[data-id="1x2"] textarea[data-f=options]', 'а) первый\nб) второй');
    ok(`[${label}] редактор: варианты ответа`, await a.evaluate(() => JSON.stringify(bookAdmin.book.chapters[0].tests[1].options) === JSON.stringify([{ k: 'а', t: 'первый' }, { k: 'б', t: 'второй' }])));
    const parts = await a.locator('.slot[data-id="1x2"] .part').count();
    ok(`[${label}] редактор: у задания можно добавить 3D (условие и ответ)`, parts === 2, String(parts));
    if (label === 'desk') { await a.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector('.slot[data-id="1x2"]').scrollIntoView({ block: 'start' }); scrollBy(0, -10); }); await a.waitForTimeout(200); await shot(a, 'tasks-editor-desk.png'); }
    if (label === 'iphone') { await a.evaluate(() => { document.querySelector('.slot[data-id="1x2"] .itemed').scrollIntoView({ block: 'start' }); }); await a.waitForTimeout(200); await shot(a, 'tasks-editor-iphone.png'); }
    await a.click('#secTabs [data-sec="q"]');
    await a.click('#bAdd');
    await a.waitForSelector('.slot[data-id="1q10"].open');
    ok(`[${label}] редактор: добавлен вопрос 1.10`, await a.$eval('.slot[data-id="1q10"] input.title', e => e.value) === 'Вопрос 1.10' && await a.locator('#slots .slot').count() === 10);
    await a.click('.slot[data-id="1q10"] .btn.dang:has-text("Удалить задание")');
    ok(`[${label}] редактор: задание удаляется`, await a.locator('#slots .slot').count() === 9);
    ok(`[${label}] редактор: без горизонтальной прокрутки`, await noHScroll(a));
    await a.close();
  }
  await ctx.close();
}

await run({ viewport: { width: 1280, height: 800 } }, 'desk', chrome);
await run(devices['Pixel 7'], 'pixel', chrome);
if (wk) await run(devices['iPhone 13'], 'iphone', wk);
else await run(devices['iPhone 13'], 'iphone', chrome);
await chrome.close(); if (wk) await wk.close();
console.log(fails.length ? '\nПровалено: ' + fails.length : '\nВсё прошло');
process.exit(fails.length ? 1 : 0);
