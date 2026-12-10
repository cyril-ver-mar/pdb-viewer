/* Отрисовка учебных орбитальных долей поверх обычной модели 3Dmol (рис. 1.12 и далее). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PVOrbitals = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clear(viewer, shapes) {
    for (const sh of shapes || []) {
      try { viewer.removeShape(sh); } catch (e) { /* уже снято */ }
    }
    return [];
  }

  function lobeToCustom(viewer, lobe) {
    // 3Dmol.addCustom: вершины — {x,y,z}, грани — плоский массив индексов (как в assets/machines/real.js).
    let vertexArr = [], faceArr = [];
    if (lobe.pos && lobe.idx) {
      for (let i = 0; i < lobe.pos.length; i += 3) {
        vertexArr.push({ x: lobe.pos[i], y: lobe.pos[i + 1], z: lobe.pos[i + 2] });
      }
      faceArr = lobe.idx.slice();
    } else if (lobe.vertices && lobe.faces) {
      for (let i = 0; i < lobe.vertices.length; i++) {
        const v = lobe.vertices[i];
        vertexArr.push(Array.isArray(v) ? { x: v[0], y: v[1], z: v[2] } : v);
      }
      for (let i = 0; i < lobe.faces.length; i++) {
        const f = lobe.faces[i];
        if (Array.isArray(f)) faceArr.push(f[0], f[1], f[2]);
        else faceArr.push(f);
      }
    } else return null;
    if (vertexArr.length < 3 || faceArr.length < 3) return null;
    const sh = viewer.addCustom({
      vertexArr: vertexArr,
      faceArr: faceArr,
      color: lobe.color || '#2fbf71',
      opacity: lobe.opacity == null ? 0.6 : lobe.opacity
    });
    if (sh) sh._kind = 'orbital';
    return sh;
  }

  function draw(viewer, map, shapes) {
    shapes = clear(viewer, shapes);
    if (!viewer || !map || !Array.isArray(map.lobes)) return shapes;
    for (const lobe of map.lobes) {
      const sh = lobeToCustom(viewer, lobe);
      if (sh) shapes.push(sh);
    }
    return shapes;
  }

  async function fetchMap(rel, fetchText) {
    if (!rel) return null;
    const url = new URL(rel, location.href).href;
    const text = await fetchText(url);
    const map = JSON.parse(text);
    if (!map || map.app !== 'pdb-viewer-orbitals' || !Array.isArray(map.lobes)) {
      throw new Error('Неверный файл орбиталей: ' + rel);
    }
    return map;
  }

  return { clear: clear, draw: draw, fetchMap: fetchMap };
});
