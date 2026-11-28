/* Закреплённый вид рисунка учебника (opt-in, book.json: slot.lock / item.lock).
   Ученикам: стиль Maestro, наложенные атомы не выбираются, скрытый тип — «?».
   Редактор и страница учителя показывают всё. */
(function (root) {
  'use strict';
  const VDW = {
    H: 1.2, D: 1.2, C: 1.7, N: 1.55, O: 1.52, F: 1.47, P: 1.8, S: 1.8, CL: 1.75, Cl: 1.75,
    BR: 1.85, Br: 1.85, I: 1.98, SI: 2.1, Si: 2.1, B: 1.92, NA: 2.27, Na: 2.27, K: 2.75,
    MG: 1.73, Mg: 1.73, CA: 2.31, Ca: 2.31, FE: 2.0, Fe: 2.0, CU: 1.4, Cu: 1.4,
    ZN: 1.39, Zn: 1.39, AG: 1.72, Ag: 1.72, PD: 1.63, Pd: 1.63, CO: 1.35, Co: 1.35,
    SN: 1.45, Sn: 1.45, NI: 1.63, Ni: 1.63
  };

  function idOf(a) {
    const n = a && (a.serial != null ? a.serial : (a.index != null ? a.index + 1 : a.i));
    return n != null ? +n : 0;
  }
  function elemOf(a) { return String((a && a.elem) || '').trim() || '?'; }
  function vdw(elem) {
    const e = String(elem || '');
    if (typeof $3Dmol !== 'undefined' && $3Dmol.vdWRadii) {
      const t = $3Dmol.vdWRadii;
      if (t[e] != null) return t[e];
      if (t[e.toUpperCase()] != null) return t[e.toUpperCase()];
    }
    return VDW[e] || VDW[e.toUpperCase()] || 1.7;
  }
  function visible(a, opt) {
    if (!a) return false;
    if (opt && opt.showH === false && (a.elem === 'H' || a.elem === 'D')) return false;
    if (opt && opt.maeStyle && a.maeVis === false) return false;
    return true;
  }
  function sphereScale(a, opt) {
    if (!visible(a, opt)) return 0;
    if (opt && opt.maeStyle && a.maeRep != null) {
      const ar = +a.maeRep;
      if (ar === 2) return 1.0;
      if (ar === 3) return 0.27;
      if (ar === 1) return 0.12;
      if (ar === 0 && !a.maeBonded && !(a.bonds && a.bonds.length)) return 0.18;
      return 0;
    }
    const st = (opt && opt.style) || 'auto';
    if (st === 'sphere' || st === 'spheres') return 1.0;
    if (st === 'ballstick' || st === 'auto') return 0.27;
    if (st === 'stick') return 0;
    return 0;
  }
  function radius(a, opt) { return vdw(elemOf(a)) * sphereScale(a, opt); }

  function normalize(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const hide = [].concat(raw.hide || raw.atoms || []).map(Number).filter(n => n > 0);
    const out = {
      style: !!(raw.style || raw.lockStyle),
      inner: !!(raw.inner || raw.lockInner),
      hideOv: !!(raw.hideOv || raw.hideOverlaps),
      hideForm: !!(raw.hideForm || raw.hideFormula),
      all: !!raw.all,
      hide: [...new Set(hide)].sort((a, b) => a - b)
    };
    if (!out.style && !out.inner && !out.hideOv && !out.hideForm && !out.all && !out.hide.length) return null;
    return out;
  }
  function compact(raw) {
    const n = normalize(raw);
    if (!n) return null;
    const o = {};
    if (n.style) o.style = true;
    if (n.inner) o.inner = true;
    if (n.hideOv) o.hideOv = true;
    if (n.hideForm) o.hideForm = true;
    if (n.all) o.all = true;
    if (n.hide.length) o.hide = n.hide.slice();
    return o;
  }
  function merge(a, b) {
    const A = normalize(a) || { style: false, inner: false, hideOv: false, hideForm: false, all: false, hide: [] };
    const B = normalize(b) || { style: false, inner: false, hideOv: false, hideForm: false, all: false, hide: [] };
    return compact({
      style: A.style || B.style,
      inner: A.inner || B.inner,
      hideOv: A.hideOv || B.hideOv,
      hideForm: A.hideForm || B.hideForm,
      all: A.all || B.all,
      hide: A.hide.concat(B.hide)
    });
  }
  function effective(slotLock, itemLock) {
    const s = normalize(slotLock), i = normalize(itemLock);
    if (s && s.all) return merge(s, i);
    return i || s || null;
  }

  function analyze(atoms, opt) {
    opt = opt || {};
    const list = [...(atoms || [])];
    const pairs = [];
    const outerOf = {};
    for (let i = 0; i < list.length; i++) {
      const A = list[i];
      if (!visible(A, opt)) continue;
      const rA = radius(A, opt);
      for (let j = i + 1; j < list.length; j++) {
        const B = list[j];
        if (!visible(B, opt)) continue;
        const rB = radius(B, opt);
        const d = Math.hypot((A.x - B.x), (A.y - B.y), (A.z - B.z));
        const binA = rA > 0 && d < rA - 1e-6;
        const ainB = rB > 0 && d < rB - 1e-6;
        const close = d < 0.5;
        if (!binA && !ainB && !close) continue;
        let inner, outer;
        if (binA && !ainB) { inner = B; outer = A; }
        else if (ainB && !binA) { inner = A; outer = B; }
        else {
          // взаимно или просто ближе 0,5 Å: позже в файле = наложенный (внутренний)
          if (idOf(B) > idOf(A)) { inner = B; outer = A; } else { inner = A; outer = B; }
        }
        const rec = { inner: idOf(inner), outer: idOf(outer), d: Math.round(d * 1000) / 1000, ei: elemOf(inner), eo: elemOf(outer), ni: inner.atom || '', no: outer.atom || '' };
        pairs.push(rec);
        const prev = outerOf[rec.inner];
        const rO = radius(outer, opt), rP = prev ? radius(list.find(x => idOf(x) === prev) || {}, opt) : -1;
        if (!prev || rO > rP + 1e-6 || (Math.abs(rO - rP) <= 1e-6 && rec.outer < prev)) outerOf[rec.inner] = rec.outer;
      }
    }
    const inner = Object.keys(outerOf).map(Number).sort((a, b) => a - b);
    const lock = normalize(opt.lock) || { hide: [], hideOv: false, hideForm: false };
    const hidden = new Set(lock.hide || []);
    if (lock.hideOv) inner.forEach(id => hidden.add(id));
    return {
      pairs, inner, outerOf, hidden: [...hidden].sort((a, b) => a - b),
      hideForm: !!(lock.hideForm || hidden.size)
    };
  }
  function resolve(atom, info, atoms) {
    if (!atom || !info || !info.outerOf) return atom;
    const id = idOf(atom);
    const oid = info.outerOf[id];
    if (!oid) return atom;
    const pool = atoms || (atom.model && atom.model.selectedAtoms && atom.model.selectedAtoms({})) || [];
    return pool.find(a => idOf(a) === oid) || atom;
  }
  function isHidden(atom, info) {
    if (!atom || !info || !info.hidden || !info.hidden.length) return false;
    return info.hidden.indexOf(idOf(atom)) >= 0;
  }
  function displayName(atom, info) {
    if (!atom) return '?';
    if (isHidden(atom, info)) return '?';
    const e = elemOf(atom);
    const nm = String(atom.atom || '').trim();
    if (nm && nm !== e && !/^\d+$/.test(nm)) return e + ' (' + nm + ')';
    return e;
  }
  function maestroLabel(text, atom, info) {
    if (isHidden(atom, info)) return '';
    return text;
  }

  const api = {
    VDW, idOf, elemOf, vdw, visible, radius, sphereScale,
    normalize, compact, merge, effective, analyze, resolve, isHidden, displayName, maestroLabel
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PVLock = api;
})(typeof window !== 'undefined' ? window : this);
