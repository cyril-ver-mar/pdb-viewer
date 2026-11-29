/* Небольшие интерактивные графики для заданий учебника (без библиотек, SVG).
   Вложение в book.json (у задания/теста/вопроса): charts: [{ type: 'isotherm', H0: 1.0, Ks: [1e3, 1e4, 1e5, 1e6], xMax: 4 }]
   isotherm — изотермы связывания 1 : 1: [HG] = ((K(H0+G0)+1) − √((K(H0+G0)+1)² − 4K²H0G0)) / (2K),
   ось X — G0/H0, ось Y — доля связанного «гостя» α = [HG]/G0. H0 — в ммоль/л (мМ), K — в М⁻¹.
   PVChart.render(el, spec) → { update(spec), destroy() } */
(function (root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const COLORS = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2'];
  function svg(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function hgOf(K, H0, G0) {
    if (G0 <= 0) return 0;
    const b = K * (H0 + G0) + 1;
    const d = Math.max(0, b * b - 4 * K * K * H0 * G0);
    return (2 * K * H0 * G0) / (b + Math.sqrt(d)); // устойчивая форма той же формулы
  }
  function alpha(K, H0mM, x) { const H0 = H0mM / 1000, G0 = x * H0; return G0 > 0 ? hgOf(K, H0, G0) / G0 : 1 / (1 + 1 / (K * H0)); }
  function fmtK(K) {
    const e = Math.round(Math.log10(K));
    if (Math.abs(K - Math.pow(10, e)) < 1e-6 * K) return '10' + String(e).split('').map(c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c] || c).join('');
    return String(K).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }
  const num = (v, d) => String((+v).toFixed(d)).replace('.', ',');
  function normSpec(s) {
    s = Object.assign({ type: 'isotherm', H0: 1.0, Ks: [1e3, 1e4, 1e5, 1e6], xMin: 0.01, xMax: 4 }, s || {});
    s.Ks = (s.Ks || []).map(Number).filter(k => k > 0);
    s.H0 = +s.H0 > 0 ? +s.H0 : 1.0;
    s.xMax = +s.xMax > 0 ? +s.xMax : 4; s.xMin = +s.xMin > 0 ? +s.xMin : 0.01;
    return s;
  }
  function renderIsotherm(el, spec0) {
    let spec = normSpec(spec0);
    const st = { on: spec.Ks.map(() => true), log: false, H0: spec.H0 };
    el.classList.add('pvchart');
    el.innerHTML = '';
    const title = document.createElement('div'); title.className = 'pvc-title';
    const plot = document.createElement('div'); plot.className = 'pvc-plot';
    const read = document.createElement('div'); read.className = 'pvc-read'; read.setAttribute('aria-live', 'polite');
    const legend = document.createElement('div'); legend.className = 'pvc-legend';
    const ctr = document.createElement('div'); ctr.className = 'pvc-ctr';
    el.append(title, plot, read, legend, ctr);
    const W = 360, H = 260, m = { l: 46, r: 12, t: 10, b: 44 };
    const s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Изотермы связывания 1 : 1' }, plot);
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const X = x => st.log ? m.l + pw * (Math.log10(x) - Math.log10(spec.xMin)) / (Math.log10(spec.xMax) - Math.log10(spec.xMin)) : m.l + pw * x / spec.xMax;
    const Xinv = px => { const f = Math.min(1, Math.max(0, (px - m.l) / pw)); return st.log ? Math.pow(10, Math.log10(spec.xMin) + f * (Math.log10(spec.xMax) - Math.log10(spec.xMin))) : Math.max(spec.xMin, f * spec.xMax); };
    const Y = y => m.t + ph * (1 - y);
    const gAxes = svg('g', {}, s), gCurves = svg('g', {}, s), gHover = svg('g', { class: 'pvc-hover', visibility: 'hidden' }, s);
    const vline = svg('line', { y1: m.t, y2: m.t + ph, stroke: '#64748b', 'stroke-dasharray': '3 3', 'stroke-width': 1 }, gHover);
    let dots = [];
    function axes() {
      gAxes.innerHTML = '';
      svg('rect', { x: m.l, y: m.t, width: pw, height: ph, fill: 'none', stroke: 'currentColor', 'stroke-opacity': .35 }, gAxes);
      for (let i = 0; i <= 5; i++) {
        const y = i / 5, py = Y(y);
        svg('line', { x1: m.l, x2: m.l + pw, y1: py, y2: py, stroke: 'currentColor', 'stroke-opacity': i ? .08 : .3 }, gAxes);
        const t = svg('text', { x: m.l - 6, y: py + 4, 'text-anchor': 'end', 'font-size': 11, fill: 'currentColor' }, gAxes); t.textContent = num(y, 1);
      }
      const ticks = st.log ? [0.01, 0.1, 1, 4].filter(v => v >= spec.xMin && v <= spec.xMax) : (() => { const a = []; const step = spec.xMax <= 1 ? 0.1 : spec.xMax <= 2 ? 0.25 : 0.5; for (let v = 0; v <= spec.xMax + 1e-9; v += step) a.push(+v.toFixed(3)); return a; })();
      for (const v of ticks) {
        const px = X(Math.max(v, st.log ? spec.xMin : 0));
        svg('line', { x1: px, x2: px, y1: m.t, y2: m.t + ph, stroke: 'currentColor', 'stroke-opacity': .08 }, gAxes);
        const t = svg('text', { x: px, y: m.t + ph + 14, 'text-anchor': 'middle', 'font-size': 11, fill: 'currentColor' }, gAxes); t.textContent = num(v, v < 0.1 && v > 0 ? 2 : (v % 1 ? (v * 10 % 1 ? 2 : 1) : 0));
      }
      const xl = svg('text', { x: m.l + pw / 2, y: H - 6, 'text-anchor': 'middle', 'font-size': 12, fill: 'currentColor' }, gAxes); xl.textContent = 'Соотношение количества «гость» / «хозяин»';
      const yl = svg('text', { x: 0, y: 0, transform: 'translate(13 ' + (m.t + ph / 2) + ') rotate(-90)', 'text-anchor': 'middle', 'font-size': 12, fill: 'currentColor' }, gAxes); yl.textContent = 'Доля связанного «гостя»';
    }
    function curves() {
      gCurves.innerHTML = ''; gHover.querySelectorAll('circle').forEach(c => c.remove()); dots = [];
      spec.Ks.forEach((K, i) => {
        const col = COLORS[i % COLORS.length];
        const pts = [];
        const N = 240;
        for (let k = 0; k <= N; k++) {
          const f = k / N;
          const x = st.log ? Math.pow(10, Math.log10(spec.xMin) + f * (Math.log10(spec.xMax) - Math.log10(spec.xMin))) : Math.max(spec.xMin, f * spec.xMax);
          pts.push(X(x).toFixed(1) + ',' + Y(alpha(K, st.H0, x)).toFixed(1));
        }
        svg('polyline', { points: pts.join(' '), fill: 'none', stroke: col, 'stroke-width': 2.4, 'stroke-linejoin': 'round', visibility: st.on[i] ? 'visible' : 'hidden', 'data-k': K }, gCurves);
        dots.push(svg('circle', { r: 4, fill: col, stroke: '#fff', 'stroke-width': 1.5, visibility: st.on[i] ? 'visible' : 'hidden' }, gHover));
      });
    }
    function legendBuild() {
      legend.innerHTML = '';
      spec.Ks.forEach((K, i) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'pvc-key' + (st.on[i] ? ' on' : '');
        b.setAttribute('aria-pressed', String(st.on[i]));
        b.innerHTML = '<i style="background:' + COLORS[i % COLORS.length] + '"></i>K = ' + fmtK(K) + ' М⁻¹ <small>(K·H₀ = ' + num(K * st.H0 / 1000, K * st.H0 / 1000 < 10 ? 1 : 0) + ')</small>';
        b.onclick = () => { st.on[i] = !st.on[i]; if (!st.on.some(Boolean)) st.on[i] = true; legendBuild(); curves(); };
        legend.appendChild(b);
      });
    }
    function ctrBuild() {
      ctr.innerHTML = '';
      const lab = document.createElement('label'); lab.className = 'pvc-log';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = st.log; cb.onchange = () => { st.log = cb.checked; axes(); curves(); hide(); };
      lab.append(cb, ' Логарифмическая шкала X');
      const sl = document.createElement('label'); sl.className = 'pvc-h0';
      const r = document.createElement('input'); r.type = 'range'; r.min = '-1'; r.max = '1'; r.step = '0.05'; r.value = String(Math.log10(st.H0));
      const out = document.createElement('b');
      const showH0 = () => { out.textContent = num(st.H0, st.H0 < 1 ? 2 : st.H0 >= 10 ? 0 : 1) + ' мМ'; title.textContent = 'Изотермы связывания 1 : 1, H₀ = ' + num(st.H0, st.H0 < 1 ? 2 : st.H0 >= 10 ? 0 : 1) + ' мМ'; };
      r.oninput = () => { st.H0 = +Math.pow(10, +r.value).toPrecision(2); showH0(); legendBuild(); curves(); hide(); };
      sl.append('H₀ «хозяина»: ', r, out);
      showH0();
      ctr.append(lab, sl);
    }
    function hide() { gHover.setAttribute('visibility', 'hidden'); read.textContent = 'Коснитесь графика, чтобы увидеть значения.'; }
    function at(clientX) {
      const r = s.getBoundingClientRect();
      const px = (clientX - r.left) * W / r.width;
      if (px < m.l - 4 || px > m.l + pw + 4) return hide();
      const x = Xinv(px);
      vline.setAttribute('x1', X(x)); vline.setAttribute('x2', X(x));
      const parts = ['x = ' + num(x, x < 0.1 ? 3 : 2)];
      spec.Ks.forEach((K, i) => {
        const a = alpha(K, st.H0, x);
        dots[i].setAttribute('cx', X(x)); dots[i].setAttribute('cy', Y(a));
        dots[i].setAttribute('visibility', st.on[i] ? 'visible' : 'hidden');
        if (st.on[i]) parts.push('K = ' + fmtK(K) + ': α = ' + num(a, 3));
      });
      gHover.setAttribute('visibility', 'visible');
      read.textContent = parts.join(' · ');
    }
    s.addEventListener('pointermove', e => at(e.clientX));
    s.addEventListener('pointerdown', e => at(e.clientX));
    s.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hide(); });
    s.style.touchAction = 'pan-y';
    axes(); curves(); legendBuild(); ctrBuild(); hide();
    return {
      update(ns) { spec = normSpec(ns); st.on = spec.Ks.map(() => true); st.H0 = spec.H0; axes(); curves(); legendBuild(); ctrBuild(); hide(); },
      destroy() { el.innerHTML = ''; },
      alpha
    };
  }
  let cssDone = false;
  function css() {
    if (cssDone || typeof document === 'undefined') return; cssDone = true;
    const st = document.createElement('style');
    st.textContent = '.pvchart{margin:10px 0;padding:10px;border:1px solid var(--ui-line,#d6dbe4);border-radius:12px;background:var(--ui-surface,#fff);color:var(--ui-fg,#1d2433);max-width:560px}' +
      '.pvchart .pvc-title{font-weight:700;font-size:14px;margin:0 0 4px}.pvchart svg{display:block;width:100%;height:auto;user-select:none;-webkit-user-select:none}' +
      '.pvchart .pvc-read{min-height:2.6em;font-size:13px;line-height:1.35;color:var(--ui-muted,#5b6475);margin:4px 0}' +
      '.pvchart .pvc-legend{display:flex;flex-wrap:wrap;gap:6px}.pvchart .pvc-key{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:4px 10px;border-radius:10px;border:1px solid var(--ui-line,#d6dbe4);background:transparent;color:inherit;font:600 13px/1.2 inherit;cursor:pointer;opacity:.45}' +
      '.pvchart .pvc-key.on{opacity:1}.pvchart .pvc-key i{width:14px;height:4px;border-radius:2px;display:inline-block}.pvchart .pvc-key small{font-weight:400;color:var(--ui-muted,#5b6475)}' +
      '.pvchart .pvc-ctr{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;margin-top:8px;font-size:13px}.pvchart .pvc-ctr label{display:inline-flex;align-items:center;gap:6px}.pvchart .pvc-h0{white-space:nowrap}.pvchart .pvc-h0 input{width:120px;max-width:34vw}';
    document.head.appendChild(st);
  }
  function render(el, spec) {
    css();
    const t = (spec && spec.type) || 'isotherm';
    if (t === 'isotherm') return renderIsotherm(el, spec);
    el.textContent = 'Неизвестный тип графика: ' + t;
    return { update() {}, destroy() {} };
  }
  const api = { render, alpha, hgOf, TYPES: { isotherm: 'Изотермы связывания 1 : 1' } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PVChart = api;
})(typeof window !== 'undefined' ? window : null);
