/* Пояснение к варианту рисунка учебника. GitHub API в браузере поддельный.
   Запуск: BASE=http://127.0.0.1:18431/ SHOTS=/workspace/shots node tools/test-caption.mjs */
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
    id: '4m99', title: 'Рис. 4.99 (тест подписи)', caption: 'Общая подпись к рисунку, как H2O.', hidden: true,
    items: [
      { t: 'Часть 1', s: 'pdb:structures/_test/mae/lock-overlap.mae', note: 'Вариант 1: ион Cu2+ в воде (H2O).\nВторая строка.' },
      { t: 'Часть 2', s: 'pdb:structures/_test/mae/lock-overlap.mae', note: 'Вариант 2: **важно** не <script>alert(1)</script> и не <b>сырой HTML</b>.' }
    ]
  });
  return JSON.stringify(b);
})();

const ready = p => p.waitForFunction(() => window.pdbViewer && pdbViewer.mv && pdbViewer.mv.model && document.getElementById('overlay').classList.contains('hide'), null, { timeout: 25000 }).then(() => p.waitForTimeout(400));

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function run(device, label, engine) {
  const br = engine || browser;
  const ctx = await br.newContext((({ defaultBrowserType, ...d }) => d)(device));
  await ctx.route('**/structures/_book/book.json*', route => route.fulfill({ status: 200, contentType: 'application/json', body: BOOKJSON }));
  const errs = [];
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });

  await p.goto(BASE + 'index.html?fig=4m99', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await ready(p);

  const fmt = await p.evaluate(() => {
    const f = PVBook.formatNote;
    return {
      empty: f('') === '' && f('   ') === '',
      water: f('H2O'),
      cu: f('Cu2+'),
      expl: f('H_{2}O и Cu^{2+}'),
      bold: f('**важно**'),
      italic: f('*курсив*'),
      lines: f('a\nb'),
      xss: f('<script>alert(1)</script> <b>x</b>'),
      so: f('SO42-'),
      cx: f('[Fe(CN)6]3– и [Ni(NH3)6]2+'),
      ions: f('PF6– и BF4–-анион, NH4+'),
      hy: f('β-D-фруктоза, FoF1-АТФаза, F-актин, C- и N-прикрепленные')
    };
  });
  ok(`[${label}] formatNote: H2O / Cu2+ / явная разметка`, fmt.water === 'H<sub>2</sub>O' && fmt.cu === 'Cu<sup>2+</sup>' && fmt.expl.includes('<sub>2</sub>') && fmt.expl.includes('<sup>2+</sup>'), JSON.stringify(fmt));
  ok(`[${label}] formatNote: строки, ** **, экранирование HTML`, fmt.lines === 'a<br>b' && fmt.bold === '<b>важно</b>' && fmt.italic === '<i>курсив</i>' && !/<script/i.test(fmt.xss) && fmt.xss.includes('&lt;script&gt;') && fmt.xss.includes('&lt;b&gt;') && fmt.empty, JSON.stringify({ lines: fmt.lines, xss: fmt.xss, bold: fmt.bold }));
  ok(`[${label}] formatNote: комплексы и ионы из подписей учебника`, fmt.cx === '[Fe(CN)<sub>6</sub>]<sup>3–</sup> и [Ni(NH<sub>3</sub>)<sub>6</sub>]<sup>2+</sup>' && fmt.ions === 'PF<sub>6</sub><sup>–</sup> и BF<sub>4</sub><sup>–</sup>-анион, NH<sub>4</sub><sup>+</sup>', JSON.stringify([fmt.cx, fmt.ions]));
  ok(`[${label}] formatNote: дефис — не заряд`, fmt.hy === 'β-D-фруктоза, FoF<sub>1</sub>-АТФаза, F-актин, C- и N-прикрепленные', fmt.hy);
  ok(`[${label}] formatNote: SO42-`, fmt.so === 'SO<sub>4</sub><sup>2-</sup>', fmt.so);

  const cap1 = await p.evaluate(() => {
    const box = document.getElementById('figCap');
    return {
      shown: box.classList.contains('hastext') && (getComputedStyle(box).display !== 'none' || (document.documentElement.classList.contains('setopen') && !(innerWidth > 820 && innerHeight > 540))),
      cap: box.querySelector('.cap') && box.querySelector('.cap').innerHTML,
      note: box.querySelector('.note') && box.querySelector('.note').innerHTML,
      text: box.innerText
    };
  });
  ok(`[${label}] под рисунком: общая подпись и пояснение части 1`, cap1.shown && /Общая подпись/.test(cap1.cap) && /H<sub>2<\/sub>O/.test(cap1.cap) && /Cu<sup>2\+<\/sup>/.test(cap1.note) && /H<sub>2<\/sub>O/.test(cap1.note) && /<br>/.test(cap1.note) && /Вторая строка/.test(cap1.text), JSON.stringify(cap1));

  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'caption-' + label + '.png') });

  await p.evaluate(() => pdbViewer.pick('i', '1'));
  await p.waitForTimeout(700);
  const cap2 = await p.evaluate(() => {
    const box = document.getElementById('figCap');
    return { cap: box.querySelector('.cap') && box.querySelector('.cap').innerHTML, note: box.querySelector('.note') && box.querySelector('.note').innerHTML, html: box.innerHTML };
  });
  ok(`[${label}] смена варианта: подпись остаётся, пояснение обновляется, HTML экранирован`, /Общая подпись/.test(cap2.cap) && /<b>важно<\/b>/.test(cap2.note) && !/<script/i.test(cap2.html) && /&lt;script&gt;/.test(cap2.note) && /&lt;b&gt;сырой HTML&lt;\/b&gt;/.test(cap2.note) && !/Вариант 1/.test(cap2.note), JSON.stringify(cap2));

  ok(`[${label}] ученик без ошибок консоли`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await p.close();

  if (label !== 'pixel') {
    await ctx.route('https://api.github.com/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    const a = await ctx.newPage();
    await a.goto(BASE + 'redaktor-uchebnika-q7m4.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await a.waitForFunction(() => window.bookAdmin && bookAdmin.book, null, { timeout: 20000 });
    await a.evaluate(() => { sessionStorage.setItem('book-admin-gh-token', 'test-token'); localStorage.removeItem('book-admin-draft'); });
    await a.evaluate(() => bookAdmin.select(4, 'm'));
    await a.waitForTimeout(300);
    await a.evaluate(() => { const btn = document.querySelector('.slot[data-id="4m99"] [data-act=edit]'); if (btn) btn.click(); });
    await a.waitForSelector('textarea[data-item-note="0"]', { timeout: 8000 });
    const before = await a.evaluate(() => bookAdmin.book.chapters[3].materials.find(s => s.id === '4m99').items[0].note);
    await a.fill('textarea[data-item-note="0"]', 'Новое пояснение: NH3');
    const after = await a.evaluate(() => bookAdmin.book.chapters[3].materials.find(s => s.id === '4m99').items[0].note);
    ok(`[${label}] редактор: поле «Пояснение» сохраняет текст в note`, /Cu2\+/.test(before) && after === 'Новое пояснение: NH3', after);
    if (SHOTS && label === 'desk') await a.screenshot({ path: path.join(SHOTS, 'caption-admin-desk.png') });
    await a.close();
  }
  await ctx.close();
}

await run({ viewport: { width: 1280, height: 800 } }, 'desk');
await run(devices['iPhone 13'], 'iphone');
let wk = null;
if (SHOTS) {
  wk = await webkit.launch().catch(() => null);
  if (wk) await run(devices['iPhone 13'], 'iphone-wk', wk);
}
await browser.close();
if (wk) await wk.close();
if (fails.length) { console.log('\nFAIL', fails.length); process.exit(1); }
console.log('\nALL OK');
