/* «Акты внедрения»: раздел на главной, список, просмотрщик «белок + 4 лиганда» (complex.html?c=trpv1).
   Без файлов — заглушка «Файлы ещё не загружены»; с файлами (подставляются через route) — белок, комплексы, карман.
   Запуск: BASE=http://127.0.0.1:18431/ SHOTS=/workspace/shots node tools/test-complex.mjs */
import fs from 'fs';
import path from 'path';
import { chromium, webkit, devices } from 'playwright';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const BASE = process.env.BASE || 'http://127.0.0.1:18431/';
const SHOTS = process.env.SHOTS || '';
const PFX = process.env.PFX || 'trpv1-';
const FIXTURES = process.env.FIXTURES !== '0';
const fails = [];
const ok = (name, cond, info) => { console.log((cond ? '✓ ' : '✗ ') + name + (info ? '  ' + info : '')); if (!cond) fails.push(name + ' ' + (info || '')); };
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, PFX + name), fullPage: false }); };

// ---------- фикстуры: 1crn как «белок», бензол в его середине как «лиганд» ----------
const CRN = fs.readFileSync(path.join(ROOT, 'structures/Белки/1crn.pdb'), 'utf8');
const atoms = CRN.split('\n').filter(l => /^ATOM/.test(l)).map(l => ({ x: +l.slice(30, 38), y: +l.slice(38, 46), z: +l.slice(46, 54), resi: +l.slice(22, 26), name: l.slice(12, 16).trim() }));
const ca = atoms.find(a => a.resi === 25 && a.name === 'CA');
const ring = [...Array(6)].map((_, i) => [ca.x + 3 + 1.39 * Math.cos(i * Math.PI / 3), ca.y + 1.39 * Math.sin(i * Math.PI / 3), ca.z]);
const f = n => n.toFixed(4).padStart(10);
const SDF = 'benzene\n  test\n\n  6  6  0  0  0  0  0  0  0  0999 V2000\n' + ring.map(p => f(p[0]) + f(p[1]) + f(p[2]) + ' C   0  0  0  0  0  0  0  0  0  0  0  0').join('\n') + '\n' +
  [1, 2, 3, 4, 5, 6].map(i => String(i).padStart(3) + String(i % 6 + 1).padStart(3) + String(i % 2 ? 2 : 1).padStart(3) + '  0').join('\n') + '\nM  END\n$$$$\n';
const HET = ring.map((p, i) => 'HETATM' + String(400 + i).padStart(5) + '  C' + (i + 1) + '  LIG L   1    ' + p.map(v => v.toFixed(3).padStart(8)).join('') + '  1.00  0.00           C').join('\n');
const COMPLEX = CRN.replace(/^END\s*$/m, '') + '\n' + HET + '\nEND\n';
const MAE = fs.readFileSync(path.join(ROOT, 'structures/_book/files/ch3/3m5/3-5-1.mae'), 'utf8');
const FILES = { 'protein.pdb': CRN, 'amg-9810.sdf': SDF, 'sb-705498.mae': MAE, 'compound-1.pdb': COMPLEX };
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'structures/_vnedrenie/trpv1/complex.json'), 'utf8'));
const cfgWith = files => { const c = JSON.parse(JSON.stringify(CFG)); c.protein.file = files.protein || ''; c.ligands.forEach(l => { l.file = files[l.id] || ''; }); return JSON.stringify(c); };
const CFG_EMPTY = cfgWith({});
const CFG_FIX = cfgWith({ protein: 'protein.pdb', 'amg-9810': 'amg-9810.sdf', 'sb-705498': 'sb-705498.mae', 'compound-1': 'compound-1.pdb' });

// trpv1.html — копия complex.html, отличаются только <title>, <body> и строка-комментарий
{
  const norm = t => t.replace(/<!-- Ссылка для учеников[^\n]*\n/, '').replace(/<title>[^<]*<\/title>/, '').replace(/<body[^>]*>/, '');
  const A = fs.readFileSync(path.join(ROOT, 'complex.html'), 'utf8'), B = fs.readFileSync(path.join(ROOT, 'trpv1.html'), 'utf8');
  ok('trpv1.html совпадает с complex.html (кроме title/body)', norm(A) === norm(B));
  ok('trpv1.html: data-student и data-complex="trpv1"', /<body[^>]*data-complex="trpv1"[^>]*data-student/.test(B));
}
const chrome = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let wk = null;
try { wk = await webkit.launch(); } catch (e) { console.log('webkit недоступен: ' + e.message); }
const ready = p => p.waitForFunction(() => document.documentElement.classList.contains('cx-ready'), null, { timeout: 30000 }).then(() => p.waitForTimeout(700));

async function run(device, label, br) {
  const ctx = await br.newContext((({ defaultBrowserType, ...d }) => d)(device));
  const errs = [];
  const np = async () => { const p = await ctx.newPage(); p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource|404/.test(m.text())) errs.push('console: ' + m.text()); }); return p; };
  const mobile = (device.viewport || {}).width < 821;
  let p = await np();

  // главная: карточка раздела
  await p.goto(BASE, { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#secHome a.seccard');
  const cards = await p.$$eval('#secHome a.seccard', els => els.map(a => [a.getAttribute('href'), a.querySelector('b').textContent]));
  ok(`[${label}] главная: раздел «Акты внедрения» рядом с Супрамолекулярной химией и Молекулярными машинами`, cards.some(c => c[0] === 'vnedrenie.html' && c[1] === 'Акты внедрения') && cards.some(c => c[0] === 'supra.html') && cards.some(c => c[0] === 'machines.html'), JSON.stringify(cards));
  if (label !== 'pixel') { await p.locator('#secHome a[href="vnedrenie.html"]').scrollIntoViewIfNeeded(); await shot(p, 'home-' + label + '.png'); }

  // страница раздела
  await p.goto(BASE + 'vnedrenie.html', { waitUntil: 'load' }); await p.waitForSelector('#cxList a.cx-card');
  const it = await p.$$eval('#cxList a.cx-card', els => els.map(a => [a.getAttribute('href'), a.querySelector('b').textContent]));
  ok(`[${label}] раздел: первая запись «Ванилоидный рецептор 1-го типа»`, it.length >= 1 && it[0][0] === 'complex.html?c=trpv1' && it[0][1] === 'Ванилоидный рецептор 1-го типа', JSON.stringify(it));
  ok(`[${label}] раздел: шапка «← Каталог», без горизонтальной прокрутки`, await p.evaluate(() => !!document.querySelector('.ui-bar a.ui-back[href="./"]') && document.documentElement.scrollWidth <= innerWidth + 1));
  await shot(p, 'section-' + label + '.png');

  // просмотрщик без файлов — заглушка
  await ctx.route('**/structures/_vnedrenie/trpv1/*', route => {
    const n = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop());
    if (n === 'complex.json') return route.fulfill({ status: 200, contentType: 'application/json', body: CFG_EMPTY });
    return route.fulfill({ status: 404, body: 'nope' });
  });
  {
    await p.goto(BASE + 'complex.html?c=trpv1', { waitUntil: 'load' }); await ready(p);
    const ph = await p.evaluate(() => ({ vis: !document.getElementById('cxPh').hidden, t: document.getElementById('cxPhT').textContent, p: document.getElementById('cxPhP').textContent, sw: [...document.querySelectorAll('#cxSwitch button')].map(b => b.textContent), title: document.getElementById('cxTitle').textContent, back: document.querySelector('.ui-bar a.ui-back').getAttribute('href') }));
    ok(`[${label}] без файлов: «Файлы ещё не загружены» и ожидаемые имена`, ph.vis && ph.t === 'Файлы ещё не загружены' && /protein\.pdb/.test(ph.p) && /amg-9810\.sdf/.test(ph.p) && /compound-1\.sdf/.test(ph.p), JSON.stringify(ph).slice(0, 300));
    ok(`[${label}] переключатель: Белок + 4 соединения`, ph.sw.length === 5 && /Белок/.test(ph.sw[0]) && /AMG-9810/.test(ph.sw[1]) && /SB-705498/.test(ph.sw[2]) && /SB-366791/.test(ph.sw[3]) && /Соединение 1/.test(ph.sw[4]), ph.sw.join(' | '));
    ok(`[${label}] заголовок и «←» в раздел`, ph.title === 'Ванилоидный рецептор 1-го типа (TRPV1)' && ph.back === 'vnedrenie.html', ph.title + ' ' + ph.back);
    await p.click('#cxSwitch button[data-id="sb-366791"]'); await p.waitForTimeout(300);
    ok(`[${label}] без файлов: комплекс тоже показывает заглушку, URL с l=`, await p.evaluate(() => !document.getElementById('cxPh').hidden && /SB-366791/.test(document.getElementById('cxPhP').textContent) && /l=sb-366791/.test(location.search)));
    await shot(p, 'placeholder-' + label + '.png');
  }
  ok(`[${label}] без ошибок консоли (заглушка)`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await p.close();

  // с файлами (route)
  if (FIXTURES) {
    await ctx.unrouteAll();
    await ctx.route('**/structures/_vnedrenie/trpv1/*', route => {
      const n = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop());
      if (FILES[n]) return route.fulfill({ status: 200, contentType: 'text/plain', body: FILES[n] });
      if (n === 'complex.json') return route.fulfill({ status: 200, contentType: 'application/json', body: CFG_FIX });
      return route.fulfill({ status: 404, body: 'nope' });
    });
    p = await np();
    await p.goto(BASE + 'complex.html?c=trpv1', { waitUntil: 'load' }); await ready(p);
    const s0 = await p.evaluate(() => ({ ph: !document.getElementById('cxPh').hidden, miss: [...document.querySelectorAll('#cxSwitch button.miss')].map(b => b.dataset.id), files: Object.fromEntries(Object.entries(cxViewer.files).map(([k, v]) => [k, v && v.name])), dis: document.getElementById('bPocket').disabled, badge: document.getElementById('cxBadge').textContent }));
    ok(`[${label}] файлы найдены по именам (pdb / sdf / mae), SB-366791 отмечен «нет файла»`, !s0.ph && s0.files.protein === 'protein.pdb' && s0.files['amg-9810'] === 'amg-9810.sdf' && s0.files['sb-705498'] === 'sb-705498.mae' && s0.files['compound-1'] === 'compound-1.pdb' && s0.miss.join() === 'sb-366791', JSON.stringify(s0));
    ok(`[${label}] вид «Белок»: карман недоступен`, s0.dis && /Белок/.test(s0.badge));
    if (label === 'iphone') await shot(p, 'protein-' + label + '.png');
    await p.click('#cxSwitch button[data-id="amg-9810"]'); await p.waitForTimeout(800);
    const s1 = await p.evaluate(() => { const S = cxViewer.sels(); const v = cxViewer.viewer; return { lig: S.ligSel ? v.selectedAtoms(S.ligSel).length : 0, pocket: S.pocket ? v.selectedAtoms(S.pocket).length : 0, info: document.getElementById('cxInfo').textContent, badge: document.getElementById('cxBadge').textContent, labels: v.getModel ? 1 : 0, url: location.search, pressed: document.getElementById('bPocket').getAttribute('aria-pressed') }; });
    ok(`[${label}] AMG-9810: лиганд 6 атомов, карман найден, остатки перечислены`, s1.lig === 6 && s1.pocket > 0 && /Остатки кармана/.test(s1.info) && /C<sub>|C6|C/.test(s1.info) && /комплекс/.test(s1.badge) && /l=amg-9810/.test(s1.url), JSON.stringify(s1).slice(0, 300));
    await shot(p, 'complex-' + label + '.png');
    await p.click('#bSurf'); await p.waitForTimeout(1200);
    ok(`[${label}] «Поверхность кармана» включается`, await p.evaluate(() => document.getElementById('bSurf').getAttribute('aria-pressed') === 'true'));
    await p.selectOption('#cxColor', 'spectrum'); await p.click('#bReset'); await p.waitForTimeout(500);
    ok(`[${label}] «Сброс» возвращает настройки`, await p.evaluate(() => cxViewer.state.color === 'chain' && !cxViewer.state.surf && cxViewer.state.pocket && document.getElementById('cxColor').value === 'chain'));
    await p.click('#cxSwitch button[data-id="sb-366791"]'); await p.waitForTimeout(500);
    ok(`[${label}] SB-366791 без файла: белок и пометка «файл ещё не загружен»`, await p.evaluate(() => document.getElementById('cxPh').hidden && /файл ещё не загружен/.test(document.getElementById('cxBadge').textContent)));
    await p.click('#cxSwitch button[data-id="compound-1"]'); await p.waitForTimeout(800);
    const s2 = await p.evaluate(() => { const S = cxViewer.sels(); return { complex: cxViewer.complex, lig: S.ligSel ? cxViewer.viewer.selectedAtoms(S.ligSel).length : 0, pocket: S.pocket ? cxViewer.viewer.selectedAtoms(S.pocket).length : 0 }; });
    ok(`[${label}] «Соединение 1» — файл целого комплекса: белок из него, лиганд = не аминокислоты`, s2.complex && s2.lig === 6 && s2.pocket > 0, JSON.stringify(s2));
    await p.click('#cxSwitch button[data-id="sb-705498"]'); await p.waitForTimeout(800);
    ok(`[${label}] SB-705498 из .mae открывается`, await p.evaluate(() => { const S = cxViewer.sels(); return !!S.ligSel && cxViewer.viewer.selectedAtoms(S.ligSel).length > 0; }));
    ok(`[${label}] без горизонтальной прокрутки`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    ok(`[${label}] без ошибок консоли (с файлами)`, errs.length === 0, errs.slice(0, 3).join(' | '));
  }
  // настоящие файлы TRPV1 (8YCP + 4 лиганда, .mae): белок, все 4 комплекса, карман
  await ctx.unrouteAll();
  p = await np();
  const t0 = Date.now();
  await p.goto(BASE + 'complex.html?c=trpv1', { waitUntil: 'load' }); await ready(p);
  const tLoad = Date.now() - t0;
  const r0 = await p.evaluate(() => ({ ph: !document.getElementById('cxPh').hidden, miss: document.querySelectorAll('#cxSwitch button.miss').length, files: Object.values(cxViewer.files).map(f => f && f.name).sort().join(), n: cxViewer.viewer.getModel(0).selectedAtoms({}).length }));
  ok(`[${label}] настоящие файлы: белок protein.mae (41181 атом), все 4 лиганда, загрузка ${tLoad} мс`, !r0.ph && !r0.miss && r0.files === 'amg-9810.mae,compound-1.mae,protein.mae,sb-366791.mae,sb-705498.mae' && r0.n === 41181, JSON.stringify(r0));
  if (SHOTS && label !== 'pixel') await shot(p, 'real-protein-' + label + '.png');
  const WANT = { 'amg-9810': [48, 22], 'sb-705498': [42, 23], 'sb-366791': [31, 21], 'compound-1': [67, 25] };
  for (const [id, [nl, nr]] of Object.entries(WANT)) {
    await p.click(`#cxSwitch button[data-id="${id}"]`); await p.waitForTimeout(1200);
    const r = await p.evaluate(() => { const S = cxViewer.sels(); const v = cxViewer.viewer; const res = new Set(v.selectedAtoms(S.pocket || { index: [] }).map(a => a.chain + a.resi)); return { lig: S.ligSel ? v.selectedAtoms(S.ligSel).length : 0, res: res.size, tyr: res.has('A551'), thr: res.has('A550'), on: cxViewer.state.pocket }; });
    ok(`[${label}] ${id}: лиганд ${nl} атомов, карман ${nr} остатков (Thr550, Asn551)`, r.lig === nl && r.res === nr && r.tyr && r.thr && r.on, JSON.stringify(r));
    if (SHOTS && label !== 'pixel') await shot(p, 'real-' + id + '-' + label + '.png');
  }
  ok(`[${label}] настоящие файлы: без ошибок консоли`, errs.length === 0, errs.slice(0, 3).join(' | '));

  // ссылка для учеников: trpv1.html (и complex.html?c=trpv1&s=1) — без выхода в каталог, раздел и к учителю
  const exits = () => p.evaluate(() => {
    const bad = [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')).filter(h => /^(\.\/|index\.html|vnedrenie\.html|teacher\.html|complex\.html|book\.html|https?:)/.test(h) || h === './' || h === '');
    const more = [...document.querySelectorAll('.ui-bar .ui-more .ui-pop > *')].map(e => e.textContent.trim());
    return { bad, back: !!document.querySelector('.ui-bar a.ui-back'), secs: !!document.querySelector('.ui-bar .ui-sec-btn'), more, files: !!document.querySelector('details[data-fold="cx-files"]'), student: cxViewer.student, url: location.pathname.split('/').pop() + location.search };
  });
  const noExit = r => r.student && !r.bad.length && !r.back && !r.secs && !r.files && r.more.every(t => /тема/i.test(t));
  await p.goto(BASE + 'trpv1.html', { waitUntil: 'load' }); await ready(p);
  let e1 = await exits();
  ok(`[${label}] trpv1.html: нет «←», «Разделы», ссылок в каталог/раздел/к учителю; в «⋯» только тема`, noExit(e1) && e1.url === 'trpv1.html', JSON.stringify(e1));
  if (SHOTS && label !== 'pixel') await shot(p, 'student-protein-' + label + '.png');
  await p.click('#cxSwitch button[data-id="amg-9810"]'); await p.waitForTimeout(1200);
  e1 = await exits();
  ok(`[${label}] ученик: после выбора лиганда режим сохраняется, адрес trpv1.html?l=amg-9810`, noExit(e1) && e1.url === 'trpv1.html?l=amg-9810', JSON.stringify(e1));
  if (SHOTS && label !== 'pixel') await shot(p, 'student-amg-9810-' + label + '.png');
  await p.click('#bReset'); await p.waitForTimeout(800);
  e1 = await exits();
  ok(`[${label}] ученик: после «Сброс» режим сохраняется`, noExit(e1) && e1.url === 'trpv1.html?l=amg-9810', JSON.stringify(e1));
  if (label !== 'pixel') { await p.click('.ui-bar .ui-more > button'); await p.waitForTimeout(300); if (SHOTS) await shot(p, 'student-menu-' + label + '.png'); await p.keyboard.press('Escape'); }
  await p.goto(BASE + 'trpv1.html?l=sb-705498', { waitUntil: 'load' }); await ready(p);
  e1 = await exits();
  ok(`[${label}] ученик: trpv1.html?l=sb-705498 открывает SB-705498`, noExit(e1) && await p.evaluate(() => cxViewer.cur === 'sb-705498' && /SB-705498/.test(document.getElementById('cxBadge').textContent)), JSON.stringify(e1));
  if (SHOTS && label !== 'pixel') await shot(p, 'student-sb-705498-' + label + '.png');
  await p.goto(BASE + 'complex.html?c=trpv1&s=1&l=compound-1', { waitUntil: 'load' }); await ready(p);
  e1 = await exits();
  ok(`[${label}] ученик: complex.html?c=trpv1&s=1 — тот же режим`, noExit(e1) && await p.evaluate(() => cxViewer.cur === 'compound-1'), JSON.stringify(e1));
  await p.goto(BASE + 'complex.html?c=trpv1', { waitUntil: 'load' }); await ready(p);
  e1 = await exits();
  ok(`[${label}] обычная ссылка для учителя: «←» в раздел есть`, !e1.student && e1.back, JSON.stringify(e1));
  ok(`[${label}] ученик: без ошибок консоли`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await ctx.close();
}

await run(devices['Desktop Chrome'], 'desk', chrome);
await run(devices['Pixel 7'], 'pixel', chrome);
if (wk) await run(devices['iPhone 13'], 'iphone', wk);
await chrome.close(); if (wk) await wk.close();
console.log(fails.length ? `\n✗ ${fails.length} ошибок` : '\n✓ всё в порядке');
process.exit(fails.length ? 1 : 0);
