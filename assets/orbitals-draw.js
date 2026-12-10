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
    let vertexArr, faceArr;
    if (lobe.pos && lobe.idx) {
      vertexArr = [];
      for (let i = 0; i < lobe.pos.length; i += 3) {
        vertexArr.push([lobe.pos[i], lobe.pos[i + 1], lobe.pos[i + 2]]);
      }
      faceArr = [];
      for (let i = 0; i < lobe.idx.length; i += 3) {
        faceArr.push([lobe.idx[i], lobe.idx[i + 1], lobe.idx[i + 2]]);
      }
    } else if (lobe.vertices && lobe.faces) {
      vertexArr = lobe.vertices;
      faceArr = lobe.faces;
    } else return null;
    if (vertexArr.length < 3 || !faceArr.length) return null;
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
