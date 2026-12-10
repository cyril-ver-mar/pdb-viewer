/* Общий разбор карт σ-дырок для orbital editor и будущего слоя в PDB Viewer (3Dmol). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SigmaHoles = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const KINDS = {
    halogen: { id: 'halogen', label: 'галогенная', color: '#7c3aed', IUPAC: 'XB' },
    chalcogen: { id: 'chalcogen', label: 'халькогенная', color: '#c2410c', IUPAC: 'ChB' },
    pnictogen: { id: 'pnictogen', label: 'пниктогеновая', color: '#0f766e', IUPAC: 'PnB' },
    tetrel: { id: 'tetrel', label: 'тетрельная', color: '#1d4ed8', IUPAC: 'TrB' }
  };

  function unit(v) {
    const L = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / L, v[1] / L, v[2] / L];
  }

  function validate(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('Ожидался JSON-объект карты σ-дырок');
    if (raw.app && raw.app !== 'pdb-viewer-sigma-holes' && raw.app !== 'orbital-editor') {
      throw new Error('Неизвестный app: ' + raw.app);
    }
    if (!Array.isArray(raw.holes)) throw new Error('Нужен массив holes[]');
    raw.holes.forEach(function (h, i) {
      if (!KINDS[h.kind]) throw new Error('holes[' + i + '].kind: halogen|chalcogen|pnictogen|tetrel');
      if (!h.axis || h.axis.length !== 3) throw new Error('holes[' + i + ']: нужен axis [x,y,z]');
    });
    return raw;
  }

  /** Нормализованные маркеры для отрисовки (Three.js или 3Dmol). */
  function sites(map) {
    map = validate(map);
    return (map.holes || []).map(function (h) {
      const kind = KINDS[h.kind];
      const center = (h.atom && h.atom.xyz) || h.center || null;
      const axis = unit(h.axis);
      const R = h.surfaceRadius == null ? 0.85 : h.surfaceRadius;
      const position = h.position || (center
        ? [center[0] + axis[0] * R, center[1] + axis[1] * R, center[2] + axis[2] * R]
        : null);
      return {
        id: h.id,
        kind: h.kind,
        meta: kind,
        label: h.label || kind.label,
        center: center,
        axis: axis,
        position: position,
        surfaceRadius: R,
        VsMax: h.VsMax,
        donorBond: h.donorBond || null
      };
    });
  }

  return { KINDS: KINDS, validate: validate, sites: sites, unit: unit };
});
