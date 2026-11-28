/* Закрепление вида учебника и меню «Вид» у рисунков ?fig=.
   GitHub API в браузерных тестах поддельный — в репозиторий ничего не пишется.
   Запуск: BASE=http://127.0.0.1:18431/ SHOTS=/workspace/shots node tools/test-lock.mjs */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { chromium, webkit, devices } from 'playwright';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const Lock = require(path.join(ROOT, 'assets/book-lock.js'));
const Mae = require(path.join(ROOT, 'assets/mae.js'));

const BASE = process.env.BASE || 'http://127.0.0.1:18431/';
const SHOTS = process.env.SHOTS || '';
const LIVE = /github\.io/.test(BASE);
const fails = [];
const ok = (name, cond, info) => { console.log((cond ? '✓ ' : '✗ ') + name + (info ? '  ' + info : '')); if (!cond) fails.push(name + ' ' + (info || '')); };

const txt = fs.readFileSync(path.join(ROOT, 'structures/_test/mae/lock-overlap.mae'), 'utf8');
const atoms = Mae.to3Dmol(txt).atoms;
const info = Lock.analyze(atoms, { maeStyle: true, showH: true, lock: { inner: true, hideOv: true } });
ok('замок: F (№2) внутри Cu (№1), C и O не наложены', info.inner.join() === '2' && info.outerOf[2] === 1 && !info.inner.includes(3) && !info.inner.includes(4), JSON.stringify(info));
ok('замок: клик по F переводится на Cu', Lock.idOf(Lock.resolve(atoms[1], info, atoms)) === 1 && Lock.elemOf(Lock.resolve(atoms[1], info, atoms)) === 'Cu');
ok('замок: скрыт тип только у наложенного F', Lock.isHidden(atoms[1], info) && !Lock.isHidden(atoms[0], info) && Lock.displayName(atoms[1], info) === '?' && /Cu/.test(Lock.displayName(atoms[0], info)));
ok('замок: формула скрывается, если скрыт тип атома', info.hideForm === true);
ok('замок: compact/normalize не хранят пустое', !Lock.compact({}) && Lock.compact({ style: true }).style === true && !Lock.normalize({ hide: [] }));
ok('замок: apply-all берёт настройки рисунка и дополняет скрытые атомы варианта',
  JSON.stringify(Lock.effective({ all: true, style: true, inner: true }, { hide: [7] })) === JSON.stringify({ style: true, inner: true, all: true, hide: [7] }));
ok('замок: без all у варианта свои флаги, рисунок не навязывается', !Lock.effective({ style: true }, { inner: true }).style && Lock.effective({ style: true }, { inner: true }).inner);
ok('замок: без lock у варианта действуют настройки рисунка', Lock.effective({ style: true, inner: true }, null).style && Lock.effective({ style: true, inner: true }, null).inner && !Lock.effective(null, null));

const BOOKJSON = (() => {
  const b = JSON.parse(fs.readFileSync(path.join(ROOT, 'structures/_book/book.json'), 'utf8'));
  const s = {
    id: '5m99', title: 'Рис. 5.99 (тест вида)', caption: '', hidden: true,
    lock: { style: true, inner: true, hideOv: true, hideForm: true },
    items: [{ t: 'Часть 1', s: 'pdb:structures/_test/mae/lock-overlap.mae' }]
  };
  b.chapters[4].materials.push(s);
  return JSON.stringify(b);
})();

async function newPage(ctx, errs) {
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
  return p;
}
const ready = p => p.waitForFunction(() => window.pdbViewer && pdbViewer.mv && pdbViewer.mv.model && document.getElementById('overlay').classList.contains('hide'), null, { timeout: 25000 }).then(() => p.waitForTimeout(400));

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function run(device, label, engine) {
  const br = engine || browser;
  const ctx = await br.newContext((({ defaultBrowserType, ...d }) => d)(device));
  await ctx.route('**/structures/_book/book.json*', route => route.fulfill({ status: 200, contentType: 'application/json', body: BOOKJSON }));
  const errs = [];
  const p = await newPage(ctx, errs);

  await p.goto(BASE + 'index.html?fig=5m99', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await ready(p);
  const st = await p.evaluate(() => ({
    title: document.getElementById('title').textContent,
    styleHidden: document.getElementById('bStyle').classList.contains('hidden'),
    atoms: pdbViewer.mv.stats.atoms,
    lock: !!(pdbViewer.mv.lock && pdbViewer.mv.lock.style && pdbViewer.mv.lock.inner),
    hidden: pdbViewer.mv._lockInfo && pdbViewer.mv._lockInfo.hidden,
    inner: pdbViewer.mv._lockInfo && pdbViewer.mv._lockInfo.inner
  }));
  ok(`[${label}] рисунок 5m99 открыт, вид закреплён, «Вид» скрыт`, st.title.includes('5.99') && st.styleHidden && st.lock && st.atoms === 4, JSON.stringify(st));

  const click = async (idx) => p.evaluate(i => {
    const a = pdbViewer.mv.model.selectedAtoms({})[i];
    const t = document.getElementById('toast');
    t.textContent = ''; t.classList.remove('show');
    pdbViewer.mv._onPick(a);
    return { toast: t.textContent, resolved: a && (pdbViewer.mv._resolvePick(a).elem + (pdbViewer.mv._resolvePick(a).serial || '')) };
  }, idx);
  const f = await click(1);
  ok(`[${label}] клик по наложенному F показывает только внешний Cu, не F`, /Cu/i.test(f.toast) && !/\bF\b/.test(f.toast) && !/фтор/i.test(f.toast) && /^Cu/i.test(f.resolved), JSON.stringify(f));
  const cu = await click(0);
  ok(`[${label}] клик по Cu показывает медь, не заряд`, /Cu/i.test(cu.toast) && !/заряд/i.test(cu.toast), JSON.stringify(cu));

  const infoTxt = await p.evaluate(() => document.getElementById('iList').innerText);
  ok(`[${label}] формула/состав скрыты`, !/CCuFO|CuFO|формул/i.test(infoTxt) && !/Заряды/.test(infoTxt), infoTxt.slice(0, 200));

  // меню цвета недоступно (кнопка «Вид» скрыта) — проверим через DOM чипов после принудительного открытия разметки
  const colors = await p.evaluate(() => {
    document.getElementById('bStyle').classList.remove('hidden');
    document.getElementById('sheetStyle')?.classList.add('open');
    return [...document.querySelectorAll('#chColor .chip, #chScol .chip, #chMaeStyle .chip, #chMaeCol .chip')].map(c => c.textContent);
  });
  ok(`[${label}] у рисунка учебника нет «По заряду» и «Радуга»`, !colors.some(t => /заряд/i.test(t) || /радуга/i.test(t)), colors.join('|'));

  if (SHOTS) {
    await p.evaluate(() => { document.getElementById('bStyle').classList.add('hidden'); document.getElementById('sheetStyle')?.classList.remove('open'); });
    await click(1);
    await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(SHOTS, 'lock-student-' + label + '.png') });
  }
  ok(`[${label}] ученик без ошибок консоли`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await p.close();

  // каталог (не учебник): раскраска по заряду и радуга остаются
  const p2 = await newPage(ctx, errs);
  await p2.goto(BASE + '?pdb=structures/Белки/1crn.pdb&style=stick&nav=1', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await ready(p2);
  await p2.click('#bStyle');
  const cat = await p2.evaluate(() => [...document.querySelectorAll('#chColor .chip')].map(c => c.textContent));
  ok(`[${label}] у структуры каталога есть «По заряду» и «Радуга (N→C)»`, cat.some(t => /заряд/i.test(t)) && cat.some(t => /радуга/i.test(t)), cat.join('|'));
  await p2.close();

  // редактор: блок «Закрепить вид», GitHub API поддельный
  if (label !== 'pixel') {
    const rec = { calls: [] };
    await ctx.route('https://api.github.com/**', async route => {
      rec.calls.push(route.request().method() + ' ' + new URL(route.request().url()).pathname);
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    const a = await newPage(ctx, []);
    await a.goto(BASE + 'redaktor-uchebnika-q7m4.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await a.waitForFunction(() => window.bookAdmin && bookAdmin.book, null, { timeout: 20000 });
    await a.evaluate(() => { sessionStorage.setItem('book-admin-gh-token', 'test-token'); localStorage.removeItem('book-admin-draft'); });
    await a.evaluate(() => bookAdmin.select(5, 'm'));
    await a.waitForTimeout(400);
    const opened = await a.evaluate(() => {
      const slot = bookAdmin.book.chapters[4].materials.find(s => s.id === '5m99');
      const btn = document.querySelector('.slot[data-id="5m99"] [data-act=edit]');
      if (btn) btn.click();
      return !!(slot && document.getElementById('lockBox-5m99'));
    });
    await a.waitForSelector('#lockBox-5m99', { timeout: 8000 }).catch(() => {});
    ok(`[${label}] редактор: блок «Закрепить вид» у тестового рисунка`, opened && await a.locator('#lockBox-5m99').count() === 1);
    const before = await a.evaluate(() => JSON.stringify(bookAdmin.book.chapters[4].materials.find(s => s.id === '5m99').lock));
    await a.locator('#lockBox-5m99').scrollIntoViewIfNeeded();
    await a.click('#lockBox-5m99 input[data-lock="style"]');
    const after = await a.evaluate(() => bookAdmin.book.chapters[4].materials.find(s => s.id === '5m99').lock);
    ok(`[${label}] редактор: снять «закрепить стиль» сохраняется в lock, без записи на GitHub`, after && after.inner && after.hideOv && !after.style && !rec.calls.some(c => /^(PUT|POST|PATCH|DELETE) /.test(c)), JSON.stringify({ before, after, gh: rec.calls }));
    // список атомов (предпросмотр может быть)
    const pickBtn = a.locator('.item-lock button', { hasText: 'Выбрать атомы' }).first();
    if (await pickBtn.count()) {
      await pickBtn.click();
      await a.waitForSelector('#lockDlg', { timeout: 15000 }).catch(() => {});
      const dlg = await a.evaluate(() => {
        const d = document.getElementById('lockDlg');
        if (!d) return null;
        const n = d.querySelectorAll('.alist label').length;
        const ov = [...d.querySelectorAll('.alist .ov')].map(e => e.textContent);
        return { n, ov, title: d.querySelector('h3') && d.querySelector('h3').textContent };
      });
      ok(`[${label}] редактор: выбор атомов — 4 строки, F отмечен как наложенный`, dlg && dlg.n === 4 && dlg.ov.some(t => /наложен/.test(t)), JSON.stringify(dlg));
      if (SHOTS && label === 'desk') {
        await a.screenshot({ path: path.join(SHOTS, 'lock-admin-' + label + '.png') });
      }
      await a.keyboard.press('Escape').catch(() => {});
      await a.evaluate(() => { const b = document.querySelector('#lockDlg .btn.sm'); if (b) b.click(); });
    } else ok(`[${label}] редактор: кнопка «Выбрать атомы»`, false);
    if (SHOTS && label === 'iphone') {
      await a.evaluate(() => { const d = document.getElementById('lockDlg'); if (d) d.remove(); document.getElementById('lockBox-5m99')?.scrollIntoView(); });
      await a.screenshot({ path: path.join(SHOTS, 'lock-admin-iphone.png') });
    }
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
