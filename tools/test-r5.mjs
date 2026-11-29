/* r5: кнопка учебника, «Сброс» внешнего вида, тесты с «Проверить», «Часть N» в верхней строке на телефоне,
   «Выбор структуры» без лишних элементов. Запуск: BASE=http://127.0.0.1:18431/ SHOTS=/workspace/shots node tools/test-r5.mjs */
import fs from 'fs';
import path from 'path';
import { chromium, webkit, devices } from 'playwright';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const BASE = process.env.BASE || 'http://127.0.0.1:18431/';
const SHOTS = process.env.SHOTS || '';
const PFX = process.env.PFX || 'r5-';
const fails = [];
const ok = (name, cond, info) => { console.log((cond ? '✓ ' : '✗ ') + name + (info ? '  ' + info : '')); if (!cond) fails.push(name + ' ' + (info || '')); };
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, PFX + name), fullPage: false }); };

const REAL = JSON.parse(fs.readFileSync(path.join(ROOT, 'structures/_book/book.json'), 'utf8'));
const tests = REAL.chapters.flatMap(c => c.tests);
ok('book.json: у всех тестов есть правильный ответ (correct)', tests.every(t => Array.isArray(t.correct) && t.correct.length), tests.filter(t => !(t.correct || []).length).map(t => t.id).join());
ok('book.json: буквы correct есть среди вариантов', tests.every(t => t.correct.every(k => (t.options || []).length ? t.options.some(o => o.k === k) : (t.choices || []).includes(k))));
const FIXH = (() => { const b = JSON.parse(JSON.stringify(REAL)); b.chapters[1].hideAnswers = true; return JSON.stringify(b); })();
const ready = p => p.waitForFunction(() => window.pdbViewer && pdbViewer.mv && pdbViewer.mv.model && document.getElementById('overlay').classList.contains('hide'), null, { timeout: 25000 }).then(() => p.waitForTimeout(500));
const vis = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; }, sel);

const chrome = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let wk = null;
try { wk = await webkit.launch(); } catch (e) { console.log('webkit недоступен: ' + e.message); }

async function run(device, label, br) {
  const ctx = await br.newContext((({ defaultBrowserType, ...d }) => d)(device));
  await ctx.route('**/structures/_book/book.json*', route => route.fulfill({ status: 200, contentType: 'application/json', body: FIXH }));
  const errs = [];
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
  const mobile = (device.viewport || {}).width < 821;

  // 1. тест: выбор → «Проверить» → подсветка → «Ответ»
  await p.goto(BASE + 'book.html?item=1x6', { waitUntil: 'load' }); await p.waitForSelector('#itemBody .it-quiz');
  const q0 = await p.evaluate(() => ({ n: document.querySelectorAll('#itemBody .it-opt').length, dis: document.querySelector('#itemBody .it-check').disabled, ans: !!document.querySelector('#itemBody .it-ansbtn'), role: document.querySelector('#itemBody .it-opt').getAttribute('role') }));
  ok(`[${label}] 1x6: 4 варианта-кнопки, «Проверить» неактивна до выбора, есть «Ответ»`, q0.n === 4 && q0.dis && q0.ans && q0.role === 'radio', JSON.stringify(q0));
  await p.click('#itemBody .it-opt[data-k="б"]');
  await p.click('#itemBody .it-opt[data-k="а"]');
  const q1 = await p.evaluate(() => ({ sel: [...document.querySelectorAll('#itemBody .it-opt.sel')].map(b => b.dataset.k).join(), dis: document.querySelector('#itemBody .it-check').disabled }));
  ok(`[${label}] одиночный выбор: выбран только последний вариант, «Проверить» активна`, q1.sel === 'а' && !q1.dis, JSON.stringify(q1));
  if (label === 'iphone') { await p.locator('#itemBody .it-quiz').scrollIntoViewIfNeeded(); await shot(p, 'quiz-selected.png'); }
  await p.click('#itemBody .it-check');
  const q2 = await p.evaluate(() => ({ bad: [...document.querySelectorAll('#itemBody .it-opt.bad')].map(b => b.dataset.k).join(), miss: [...document.querySelectorAll('#itemBody .it-opt.miss, #itemBody .it-opt.ok')].map(b => b.dataset.k).join(), res: document.querySelector('#itemBody .it-qres').textContent, bg: getComputedStyle(document.querySelector('#itemBody .it-opt.bad')).borderColor, btn: document.querySelector('#itemBody .it-check').textContent, lock: document.querySelector('#itemBody .it-opt').disabled }));
  ok(`[${label}] неверный ответ: красный выбранный, верный «в» зелёным, «Попробовать снова»`, q2.bad === 'а' && q2.miss === 'в' && /Неверно/.test(q2.res) && /Попробовать/.test(q2.btn) && q2.lock, JSON.stringify(q2));
  if (label === 'iphone') await shot(p, 'quiz-wrong.png');
  await p.click('#itemBody .it-check');
  ok(`[${label}] «Попробовать снова» сбрасывает выбор`, await p.evaluate(() => !document.querySelector('#itemBody .it-opt.sel, #itemBody .it-opt.bad, #itemBody .it-opt.ok') && document.querySelector('#itemBody .it-check').disabled && !document.querySelector('#itemBody .it-qres').textContent.trim()));
  await p.click('#itemBody .it-opt[data-k="в"]'); await p.click('#itemBody .it-check');
  const q3 = await p.evaluate(() => ({ okk: [...document.querySelectorAll('#itemBody .it-opt.ok')].map(b => b.dataset.k).join(), res: document.querySelector('#itemBody .it-qres').textContent, bad: document.querySelectorAll('#itemBody .it-opt.bad').length }));
  ok(`[${label}] верный ответ: зелёная подсветка, «Верно!»`, q3.okk === 'в' && /Верно!/.test(q3.res) && !q3.bad, JSON.stringify(q3));
  if (label === 'iphone') await shot(p, 'quiz-right.png');
  await p.click('#itemBody .it-ansbtn');
  const q4 = await p.evaluate(() => { const k = document.querySelector('#itemBody .it-anspanel'); return k && !k.hidden && k.offsetHeight > 0 ? k.textContent.slice(0, 60) : ''; });
  ok(`[${label}] «Ответ» показывает ответ автора`, q4.length > 10, q4);
  if (label === 'iphone') { await p.locator('#itemBody .it-ansbtn').scrollIntoViewIfNeeded(); await shot(p, 'quiz-answer.png'); }
  ok(`[${label}] тест без горизонтальной прокрутки`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

  // несколько верных (4.1: а, г)
  await p.goto(BASE + 'book.html?item=4x1', { waitUntil: 'load' }); await p.waitForSelector('#itemBody .it-quiz');
  ok(`[${label}] 4x1: множественный выбор (checkbox) и подсказка`, await p.evaluate(() => document.querySelector('#itemBody .it-opt').getAttribute('role') === 'checkbox' && /все верные/.test(document.querySelector('#itemBody .it-qhelp').textContent)));
  await p.click('#itemBody .it-opt[data-k="а"]'); await p.click('#itemBody .it-check');
  ok(`[${label}] 4x1: выбран только «а» → «не все верные», «г» отмечен`, await p.evaluate(() => /не все/.test(document.querySelector('#itemBody .it-qres').textContent) && document.querySelector('#itemBody .it-opt[data-k="г"]').classList.contains('miss')));
  await p.click('#itemBody .it-check'); await p.click('#itemBody .it-opt[data-k="а"]'); await p.click('#itemBody .it-opt[data-k="г"]'); await p.click('#itemBody .it-check');
  ok(`[${label}] 4x1: «а» + «г» → «Верно!»`, await p.evaluate(() => /Верно!/.test(document.querySelector('#itemBody .it-qres').textContent)));

  // варианты на рисунке (1.5): кнопки-буквы
  await p.goto(BASE + 'book.html?item=1x5', { waitUntil: 'load' }); await p.waitForSelector('#itemBody .it-quiz');
  const lt = await p.evaluate(() => [...document.querySelectorAll('#itemBody .it-letters .it-opt')].map(b => b.dataset.k).join());
  ok(`[${label}] 1x5: варианты на рисунке → кнопки а–г`, lt === 'а,б,в,г', lt);
  await p.click('#itemBody .it-opt[data-k="а"]'); await p.click('#itemBody .it-check');
  ok(`[${label}] 1x5: «а» → «Верно!»`, await p.evaluate(() => /Верно!/.test(document.querySelector('#itemBody .it-qres').textContent)));

  // ответы скрыты (глава 2): выбрать можно, «Проверить» и «Ответ» нет, правильный ответ не попадает в страницу
  await p.goto(BASE + 'book.html?item=2x1', { waitUntil: 'load' }); await p.waitForSelector('#itemBody .it-quiz');
  const hid = await p.evaluate(() => { document.querySelector('#itemBody .it-opt').click(); return { check: !!document.querySelector('#itemBody .it-check'), ans: !!document.querySelector('#itemBody .it-ansbtn'), sel: document.querySelectorAll('#itemBody .it-opt.sel').length }; });
  ok(`[${label}] ответы скрыты: вариант выбирается, нет «Проверить» и «Ответ»`, !hid.check && !hid.ans && hid.sel === 1, JSON.stringify(hid));

  // 2. рисунок: кнопка учебника, «Выбор структуры» без лишнего, «Часть N» в верхней строке
  await p.goto(BASE + 'index.html?fig=4m2', { waitUntil: 'load' }); await ready(p);
  const openNow = await p.evaluate(() => document.documentElement.classList.contains('setopen'));
  if (openNow && mobile) {
    ok(`[${label}] «Выбор структуры» открыт: нет кнопки учебника и подписи рисунка`, !(await vis(p, '#bookTreeBar')) && !(await vis(p, '#figCap')));
    if (label === 'iphone') await shot(p, 'picker-clean.png');
  }
  if (openNow) { await p.evaluate(() => document.getElementById('setClose').click()); await p.waitForTimeout(500); }
  const tb = await p.evaluate(() => { const b = document.getElementById('bBookTree'); const cs = getComputedStyle(b); const r = b.getBoundingClientRect(); return { h: r.height, bg: cs.backgroundColor, sh: cs.boxShadow, icon: !!b.querySelector('svg'), txt: b.textContent, cur: cs.cursor }; });
  ok(`[${label}] кнопка учебника выглядит как кнопка (цвет, тень, значок, ▴, ≥44px)`, tb.h >= 44 && tb.sh !== 'none' && tb.icon && /Учебник/.test(tb.txt) && /▴/.test(tb.txt) && tb.cur === 'pointer' && !/rgba\(0, 0, 0, 0\)/.test(tb.bg), JSON.stringify(tb));
  ok(`[${label}] при закрытом выборе кнопка учебника и подпись снова видны`, await vis(p, '#bookTreeBar') && (await p.evaluate(() => !document.getElementById('figCap').classList.contains('hastext'))) || await vis(p, '#figCap'));
  if (label === 'iphone') await shot(p, 'tree-button.png');
  if (label === 'desk') await shot(p, 'tree-button-desk.png');
  const row = await p.evaluate(() => { const r = id => { const e = document.getElementById(id); const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; }; return { title: r('title'), part: r('setTitleBtn'), info: r('bInfo'), top: r('topbar'), partTxt: document.getElementById('setTitleBtn').textContent, hidden: document.getElementById('setTitleBtn').classList.contains('hidden') }; });
  if (mobile) {
    const inRow = !row.hidden && row.part.t >= row.top.t - 1 && row.part.b <= row.top.b + 1 && row.part.l >= row.title.r - 1 && row.part.r <= row.info.l + 1;
    ok(`[${label}] «Часть N» в верхней строке сразу после «Рис. X.X»`, inRow, JSON.stringify(row));
    await shot(p, 'topbar-part' + (label === 'iphone' ? '' : '-' + label) + '.png');
  }
  // 3. «Сброс»: стиль, подписи, поверхность, измерения → как было
  const before = await p.evaluate(() => { const o = pdbViewer.mv.o; return { style: o.style, color: o.color, labels: o.labels, surface: o.surface, h: o.h }; });
  await p.evaluate(() => { const mv = pdbViewer.mv; mv.apply({ style: mv.o.style === 'sphere' ? 'line' : 'sphere', labels: 'atoms', surface: '1', color: 'chain' }); });
  await p.waitForTimeout(600);
  const mid = await p.evaluate(() => pdbViewer.mv.o.style);
  if (label === 'iphone') await shot(p, 'reset-before.png');
  await p.click('#bReset'); await p.waitForTimeout(700);
  const after = await p.evaluate(() => { const o = pdbViewer.mv.o; return { style: o.style, color: o.color, labels: o.labels, surface: o.surface, h: o.h }; });
  ok(`[${label}] рисунок: «Сброс» возвращает стиль/цвет/подписи/поверхность`, mid !== before.style && JSON.stringify(after) === JSON.stringify(before), JSON.stringify({ before, mid, after }));
  if (label === 'iphone') await shot(p, 'reset-after.png');

  // одиночная структура
  await p.goto(BASE + '?pdb=structures/Белки/1crn.pdb&style=stick', { waitUntil: 'load' }); await ready(p);
  const b2 = await p.evaluate(() => JSON.stringify(['style', 'color', 'labels', 'surface', 'water', 'h'].map(k => pdbViewer.mv.o[k])));
  await p.evaluate(() => pdbViewer.mv.apply({ style: 'cartoon', color: 'ss', labels: 'res', surface: '1' })); await p.waitForTimeout(600);
  await p.click('#bReset'); await p.waitForTimeout(600);
  const a2 = await p.evaluate(() => JSON.stringify(['style', 'color', 'labels', 'surface', 'water', 'h'].map(k => pdbViewer.mv.o[k])));
  ok(`[${label}] одиночная структура: «Сброс» возвращает внешний вид из ссылки`, a2 === b2, b2 + ' → ' + a2);

  ok(`[${label}] без ошибок консоли`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await ctx.close();
}

await run(devices['Desktop Chrome'], 'desk', chrome);
await run(devices['Pixel 7'], 'pixel', chrome);
if (wk) await run(devices['iPhone 13'], 'iphone', wk);

// 4. редактор: «Правильный ответ»
{
  const ctx = await chrome.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('https://api.github.com/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  const a = await ctx.newPage(); a.on('dialog', d => d.accept());
  await a.goto(BASE + 'redaktor-uchebnika-q7m4.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await a.waitForFunction(() => window.bookAdmin && bookAdmin.book, null, { timeout: 20000 });
  await a.evaluate(() => localStorage.removeItem('book-admin-draft'));
  await a.click('#secTabs [data-sec="x"]');
  await a.click('.slot[data-id="1x6"] [data-act=edit]');
  await a.waitForSelector('.slot[data-id="1x6"] .corrow input');
  const c0 = await a.evaluate(() => [...document.querySelectorAll('.slot[data-id="1x6"] .corrow input')].map(i => i.dataset.k + (i.checked ? '+' : '')).join());
  ok('редактор: «Правильный ответ» — флажки по буквам, «в» отмечен', c0 === 'а,б,в+,г', c0);
  await a.check('.slot[data-id="1x6"] .corrow input[data-k="б"]');
  await a.uncheck('.slot[data-id="1x6"] .corrow input[data-k="в"]');
  ok('редактор: флажки меняют correct', await a.evaluate(() => JSON.stringify(bookAdmin.book.chapters[0].tests[5].correct) === '["б"]'));
  ok('редактор: в предпросмотре учителю верный вариант отмечен', await a.evaluate(() => [...document.querySelectorAll('.slot[data-id="1x6"] .itemprev .it-opts li.ok')].length === 1));
  await a.click('.slot[data-id="1x6"] [data-act=edit]').catch(() => {});
  await a.click('.slot[data-id="1x5"] [data-act=edit]');
  await a.waitForSelector('.slot[data-id="1x5"] .corrow input');
  ok('редактор: тест с вариантами на рисунке — флажки а–г', await a.evaluate(() => [...document.querySelectorAll('.slot[data-id="1x5"] .corrow input')].map(i => i.dataset.k).join() === 'а,б,в,г'));
  if (SHOTS) { await a.evaluate(() => document.querySelector('.slot[data-id="1x5"] .corrow').scrollIntoView({ block: 'center' })); await a.waitForTimeout(200); await a.screenshot({ path: path.join(SHOTS, PFX + 'editor-correct.png') }); }
  await ctx.close();
}

await chrome.close(); if (wk) await wk.close();
console.log(fails.length ? `\n✗ ${fails.length} ошибок` : '\n✓ всё в порядке');
process.exit(fails.length ? 1 : 0);
