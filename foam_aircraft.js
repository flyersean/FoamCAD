// FoamCAD — Airfoil Catalog, Custom Airfoils, Parametric Wing Builder, CG/MAC Calculator & Aircraft Presets
// Generates native LOpo/FoamCAD parts ({ id, name, visible, color, mirror, seams, verts, faces })
import { genId, nextColor } from './engine.js';
import { edgeKey } from './foam_unwrapper.js';

export const CUSTOM_AIRFOILS_STORAGE_KEY = 'foamcad_custom_airfoils_v1';

export const AIRFOIL_CATALOG = {
  clarky:   { name: 'Clark-Y (Trainer)',     camber: 0.035, camberPos: 0.4, defaultThick: 12 },
  naca0012: { name: 'NACA 00xx (Symmetric)', camber: 0.000, camberPos: 0.4, defaultThick: 12 },
  naca2412: { name: 'NACA 2412 (Sport)',     camber: 0.020, camberPos: 0.4, defaultThick: 12 },
  naca4412: { name: 'NACA 4412 (High-Lift)', camber: 0.040, camberPos: 0.4, defaultThick: 12 },
  kfm2:     { name: 'KFm-2 (1-Step Foam)',   camber: 0.000, camberPos: 0.5, defaultThick: 10, isKfm: true },
  kfm3:     { name: 'KFm-3 (2-Step Foam)',   camber: 0.000, camberPos: 0.5, defaultThick: 11, isKfm: true },
  kfm4:     { name: 'KFm-4 (Sym Step Foam)', camber: 0.000, camberPos: 0.5, defaultThick: 12, isKfm: true },
  flat:     { name: 'Flat Plate (Parkjet)',  camber: 0.000, camberPos: 0.5, defaultThick: 6 }
};

export function loadCustomAirfoils() {
  try {
    const raw = localStorage.getItem(CUSTOM_AIRFOILS_STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter(a => a && a.id && a.name && Array.isArray(a.upper) && Array.isArray(a.lower)) : [];
  } catch {
    return [];
  }
}

export function saveCustomAirfoils(list) {
  try {
    localStorage.setItem(CUSTOM_AIRFOILS_STORAGE_KEY, JSON.stringify(list || []));
  } catch {}
}

export function getCustomAirfoilById(id) {
  if (!id || !String(id).startsWith('custom:')) return null;
  const rawId = String(id).slice('custom:'.length);
  return loadCustomAirfoils().find(a => a.id === rawId) || null;
}

/**
 * Sample a custom airfoil's upper & lower control curves (x in [0..1]) at n+1 cosine-spaced stations.
 */
function sampleCurveAtX(ctrlPts, x) {
  if (!ctrlPts || ctrlPts.length === 0) return 0;
  const sorted = [...ctrlPts].sort((a, b) => a.x - b.x);
  if (x <= sorted[0].x) return sorted[0].y;
  if (x >= sorted[sorted.length - 1].x) return sorted[sorted.length - 1].y;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i], b = sorted[i + 1];
    if (x >= a.x && x <= b.x) {
      const span = b.x - a.x;
      const t = span > 1e-6 ? (x - a.x) / span : 0;
      return a.y + (b.y - a.y) * t;
    }
  }
  return 0;
}

/**
 * Generate a faceted 2D airfoil profile normalized to chord = 1.0 (x in [0..1], y = height).
 * Ordered TE (1,0) -> upper -> LE (0,0) -> lower -> TE (closed, no duplicate end).
 * Always returns exactly 2 * n points for standard & custom airfoils so root & tip can blend cleanly.
 */
export function generateAirfoilPoints(preset = 'clarky', thicknessPct = 12, segmentsPerSide = 6) {
  const t = Math.max(0.02, Math.min(0.30, thicknessPct / 100));
  const n = Math.max(2, Math.min(16, Math.round(segmentsPerSide)));

  if (preset === 'flat') {
    const h = t * 0.25;
    const upper = [];
    const lower = [];
    for (let i = 0; i <= n; i++) {
      const x = i / n;
      upper.push({ x, y: h });
      lower.push({ x, y: -h });
    }
    const pts = [];
    for (let i = n; i >= 0; i--) pts.push(upper[i]);
    for (let i = 1; i < n; i++) pts.push(lower[i]);
    return pts;
  }

  // Custom saved airfoil
  const custom = getCustomAirfoilById(preset);
  if (custom) {
    const upper = [];
    const lower = [];
    for (let i = 0; i <= n; i++) {
      const beta = (i / n) * Math.PI;
      const x = 0.5 * (1 - Math.cos(beta));
      upper.push({ x, y: sampleCurveAtX(custom.upper, x) });
      lower.push({ x, y: sampleCurveAtX(custom.lower, x) });
    }
    const pts = [];
    for (let i = n; i >= 0; i--) pts.push(upper[i]);
    for (let i = 1; i < n; i++) pts.push(lower[i]);
    return pts;
  }

  const spec = AIRFOIL_CATALOG[preset] || AIRFOIL_CATALOG.clarky;
  const m = spec.camber || 0;
  const p = spec.camberPos || 0.4;

  const upper = [];
  const lower = [];
  for (let i = 0; i <= n; i++) {
    const beta = (i / n) * Math.PI;
    const x = 0.5 * (1 - Math.cos(beta));
    const yt = 5 * t * (
      0.2969 * Math.sqrt(x) -
      0.1260 * x -
      0.3516 * x * x +
      0.2843 * x * x * x -
      0.1015 * x * x * x * x
    );
    let yc = 0;
    if (m > 0) {
      if (x < p) yc = (m / (p * p)) * (2 * p * x - x * x);
      else yc = (m / ((1 - p) * (1 - p))) * ((1 - 2 * p) + 2 * p * x - x * x);
    }
    upper.push({ x, y: yc + yt });
    lower.push({ x, y: yc - yt });
  }

  const pts = [];
  for (let i = n; i >= 0; i--) pts.push(upper[i]);
  for (let i = 1; i < n; i++) pts.push(lower[i]);
  return pts;
}

/**
 * Cleanly inset an airfoil rib profile by `insetMm` (foam skin thickness) WITHOUT
 * creating a self-intersecting "fishtail" at the sharp trailing edge.
 *
 * Splits the profile into upper and lower surfaces (x from 0..chord), shifts upper down
 * by insetMm and lower up by insetMm, shifts LE aft by insetMm, and clips cleanly where
 * the upper and lower inset surfaces meet near the LE and TE.
 */
export function insetAirfoilRib2D(profileNorm, chord, insetMm) {
  if (!profileNorm || profileNorm.length < 4) return [];
  // Find LE index (minimum x)
  let leIdx = 0;
  for (let i = 1; i < profileNorm.length; i++) {
    if (profileNorm[i].x < profileNorm[leIdx].x) leIdx = i;
  }
  // Extract upper (from LE -> TE, x increasing) and lower (from LE -> TE, x increasing)
  const upperRaw = [];
  for (let i = leIdx; i >= 0; i--) {
    upperRaw.push({ x: profileNorm[i].x * chord, y: profileNorm[i].y * chord });
  }
  const lowerRaw = [{ x: profileNorm[leIdx].x * chord, y: profileNorm[leIdx].y * chord }];
  for (let i = leIdx + 1; i < profileNorm.length; i++) {
    lowerRaw.push({ x: profileNorm[i].x * chord, y: profileNorm[i].y * chord });
  }
  // Close lower to TE
  lowerRaw.push({ x: profileNorm[0].x * chord, y: profileNorm[0].y * chord });

  const inset = Math.max(0, insetMm);
  if (inset < 0.01) {
    const out = [];
    for (let i = upperRaw.length - 1; i >= 0; i--) out.push({ x: upperRaw[i].x, y: -upperRaw[i].y });
    for (let i = 1; i < lowerRaw.length - 1; i++) out.push({ x: lowerRaw[i].x, y: -lowerRaw[i].y });
    return out;
  }

  // Sample densely along x from 0..chord to find exact inset envelope with zero self-intersection
  const samples = 48;
  const validUpper = [];
  const validLower = [];

  for (let s = 0; s <= samples; s++) {
    const x = (s / samples) * chord;
    if (x < inset) continue; // stay inside LE foam skin
    const yu = sampleCurveAtX(upperRaw, x) - inset;
    const yl = sampleCurveAtX(lowerRaw, x) + inset;
    if (yu > yl + 0.4) {
      validUpper.push({ x, y: yu });
      validLower.push({ x, y: yl });
    }
  }

  // If the airfoil is too thin for full inset, fall back to a smaller inset so a usable rib is still produced
  if (validUpper.length < 3) {
    return insetAirfoilRib2D(profileNorm, chord, inset * 0.45);
  }

  // Add clean tapered nose & tail pinch points where upper & lower meet
  const firstU = validUpper[0], firstL = validLower[0];
  const lastU = validUpper[validUpper.length - 1], lastL = validLower[validLower.length - 1];
  const leMid = { x: Math.max(inset, firstU.x - Math.min(inset * 0.4, (firstU.y - firstL.y) * 0.3)), y: 0.5 * (firstU.y + firstL.y) };
  const teMid = { x: Math.min(chord - inset * 0.5, lastU.x + Math.min(inset * 0.5, (lastU.y - lastL.y) * 0.6)), y: 0.5 * (lastU.y + lastL.y) };

  // Assemble closed polygon (y flipped for 2D canvas coordinates)
  const poly = [];
  poly.push({ x: teMid.x, y: -teMid.y });
  for (let i = validUpper.length - 1; i >= 0; i--) {
    poly.push({ x: validUpper[i].x, y: -validUpper[i].y });
  }
  poly.push({ x: leMid.x, y: -leMid.y });
  for (let i = 0; i < validLower.length; i++) {
    poly.push({ x: validLower[i].x, y: -validLower[i].y });
  }
  return poly;
}

/**
 * Compute Wing Area, Aspect Ratio, Mean Aerodynamic Chord (MAC), and 25%–30% CG range.
 */
export function calculateWingMetrics(params) {
  const { span = 800, rootChord = 180, tipChord = 120, sweep = 30 } = params;
  const cr = Math.max(10, rootChord);
  const ct = Math.max(5, tipChord);
  const b = Math.max(20, span);
  const lambda = ct / cr;
  const areaMm2 = 0.5 * (cr + ct) * b;
  const areaDm2 = areaMm2 / 10000;
  const aspectRatio = (b * b) / areaMm2;
  const mac = (2 / 3) * cr * ((1 + lambda + lambda * lambda) / (1 + lambda));
  const yMac = (b / 6) * ((1 + 2 * lambda) / (1 + lambda));
  const leAtMac = (yMac / (b / 2)) * sweep;
  const cg25 = leAtMac + 0.25 * mac;
  const cg30 = leAtMac + 0.30 * mac;
  return { areaDm2, aspectRatio, mac, yMac, cg25, cg30 };
}

/**
 * Build a single flat-plate foamboard wing layer (constant thickness = foamThickness,
 * square trailing edge — true DTFB layered construction for KFm-2, KFm-3, KFm-4).
 */
function buildFoamLayerPart({
  name,
  span,
  rootChord,
  tipChord,
  chordFraction = 1.0,
  sweep,
  dihedralDeg,
  washoutDeg,
  foamThickness = 5,
  yLayerOffset = 0,
  mirror = true,
  originX = 0,
  originY = 40,
  originZ = 0,
  colorIdx = 0
}) {
  const halfSpan = span / 2;
  const dihRad = (dihedralDeg * Math.PI) / 180;
  const washRad = (washoutDeg * Math.PI) / 180;
  const cosD = Math.cos(dihRad);
  const sinD = Math.sin(dihRad);

  const verts = [];
  const faces = [];
  const seams = new Set();

  const addRectRing = (zSign, frac) => {
    const chord = (rootChord + (tipChord - rootChord) * frac) * chordFraction;
    const xOffset = originX + sweep * frac;
    const spanDist = frac * halfSpan;
    const twist = -washRad * frac;
    const cosT = Math.cos(twist), sinT = Math.sin(twist);

    const yBot = yLayerOffset;
    const yTop = yLayerOffset + foamThickness;
    const corners = [
      { x: chord, y: yTop }, // 0: TE top
      { x: 0,     y: yTop }, // 1: LE top
      { x: 0,     y: yBot }, // 2: LE bot
      { x: chord, y: yBot }  // 3: TE bot
    ];

    const ring = [];
    for (const c of corners) {
      const lx = c.x - 0.25 * chord;
      const ly = c.y;
      const rx = lx * cosT - ly * sinT + 0.25 * chord;
      const ry = lx * sinT + ly * cosT;
      // Apply dihedral rotation around X axis
      const wy = originY + ry * cosD + spanDist * sinD;
      const wz = originZ + zSign * (spanDist * cosD - ry * sinD);
      ring.push(verts.length);
      verts.push([xOffset + rx, wy, wz]);
    }
    return ring;
  };

  const buildSide = (zSign) => {
    const r0 = addRectRing(zSign, 0);
    const r1 = addRectRing(zSign, 1);
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      if (zSign > 0) faces.push([r0[i], r0[next], r1[next], r1[i]]);
      else faces.push([r0[next], r0[i], r1[i], r1[next]]);
      if (i === 0) seams.add(edgeKey(r0[0], r1[0]));
    }
    if (zSign > 0) faces.push([...r1]);
    else faces.push([...r1].reverse());
    if (!mirror) {
      if (zSign > 0) faces.push([...r0].reverse());
      else faces.push([...r0]);
    }
  };

  buildSide(1);
  if (mirror) buildSide(-1);

  return {
    id: genId(),
    name,
    visible: true,
    color: nextColor(colorIdx),
    drawnFromTop: false,
    mirror: { active: false, axis: 'z', backup: null },
    seams: [...seams],
    uv: null,
    verts,
    faces
  };
}

/**
 * Build a parametric wing as native LOpo part(s) + optional 2D inset rib islands.
 * - Supports separate Root and Tip airfoils (blended across span).
 * - KFm-2 / KFm-3 / KFm-4 are built as real stacked flat foamboard layers (no tapered TE).
 * - Proper dihedral rotation around the X axis.
 */
export function buildParametricWingPart(params, colorIdx = 0) {
  const {
    name = 'Wing',
    span = 800,
    rootChord = 180,
    tipChord = 120,
    sweep = 30,
    dihedralDeg = 4,
    washoutDeg = 0,
    airfoil = 'clarky',
    rootAirfoil = null,
    tipAirfoil = null,
    thicknessPct = 12,
    rootThicknessPct = null,
    tipThicknessPct = null,
    facets = 6,
    foamThickness = 5,
    kfmWingLayers = 1,
    kfmStepLayers = 1,
    numRibsPerSide = 3,
    mirror = true,
    originX = 0,
    originY = 40,
    originZ = 0
  } = params;

  const rFoil = rootAirfoil || airfoil || 'clarky';
  const tFoil = (tipAirfoil && tipAirfoil !== 'same') ? tipAirfoil : rFoil;
  const metrics = calculateWingMetrics(params);

  // KFm airfoils -> real stacked flat foamboard layers (each sheet is its own foamThickness object)
  if (rFoil === 'kfm2' || rFoil === 'kfm3' || rFoil === 'kfm4') {
    const wCount = Math.max(1, Math.round(kfmWingLayers || 1));
    const sCount = Math.max(1, Math.round(kfmStepLayers || 1));
    const layers = [];
    if (rFoil === 'kfm2') {
      let y = 0;
      for (let i = 0; i < wCount; i++) {
        layers.push({ label: `${name} - Base L${i + 1} (100%)`, frac: 1.0, yOff: y });
        y += foamThickness;
      }
      for (let i = 0; i < sCount; i++) {
        layers.push({ label: `${name} - Top Step L${i + 1} (50%)`, frac: 0.5, yOff: y });
        y += foamThickness;
      }
    } else if (rFoil === 'kfm3') {
      let y = 0;
      for (let i = 0; i < wCount; i++) {
        layers.push({ label: `${name} - Base L${i + 1} (100%)`, frac: 1.0, yOff: y });
        y += foamThickness;
      }
      for (let i = 0; i < sCount; i++) {
        layers.push({ label: `${name} - Mid Step L${i + 1} (75%)`, frac: 0.75, yOff: y });
        y += foamThickness;
      }
      for (let i = 0; i < sCount; i++) {
        layers.push({ label: `${name} - Top Step L${i + 1} (50%)`, frac: 0.5, yOff: y });
        y += foamThickness;
      }
    } else if (rFoil === 'kfm4') {
      const coreBottom = -(wCount * foamThickness) / 2;
      let yTop = coreBottom;
      for (let i = 0; i < wCount; i++) {
        layers.push({ label: `${name} - Core L${i + 1} (100%)`, frac: 1.0, yOff: yTop });
        yTop += foamThickness;
      }
      for (let i = 0; i < sCount; i++) {
        layers.push({ label: `${name} - Top Step L${i + 1} (50%)`, frac: 0.5, yOff: yTop });
        yTop += foamThickness;
      }
      let yBot = coreBottom - foamThickness;
      for (let i = 0; i < sCount; i++) {
        layers.push({ label: `${name} - Bot Step L${i + 1} (50%)`, frac: 0.5, yOff: yBot });
        yBot -= foamThickness;
      }
    }
    const parts = layers.map((ly, idx) => buildFoamLayerPart({
      name: ly.label,
      span,
      rootChord,
      tipChord,
      chordFraction: ly.frac,
      sweep,
      dihedralDeg,
      washoutDeg,
      foamThickness,
      yLayerOffset: ly.yOff,
      mirror,
      originX,
      originY,
      originZ,
      colorIdx: colorIdx + idx
    }));
    return { part: parts[0], parts, ribIslands: [], metrics };
  }

  // Standard / Custom / Flat airfoils with root-to-tip blending
  const rThick = Number.isFinite(rootThicknessPct) ? rootThicknessPct : thicknessPct;
  const tThick = Number.isFinite(tipThicknessPct) ? tipThicknessPct : rThick;
  const rootProfile = generateAirfoilPoints(rFoil, rThick, facets);
  const tipProfile = generateAirfoilPoints(tFoil, tThick, facets);
  const halfSpan = span / 2;
  const dihRad = (dihedralDeg * Math.PI) / 180;
  const washRad = (washoutDeg * Math.PI) / 180;
  const cosD = Math.cos(dihRad);
  const sinD = Math.sin(dihRad);

  const verts = [];
  const faces = [];
  const seams = new Set();

  const blendedProfileAt = (frac) => {
    const out = [];
    const len = Math.min(rootProfile.length, tipProfile.length);
    for (let i = 0; i < len; i++) {
      out.push({
        x: rootProfile[i].x + (tipProfile[i].x - rootProfile[i].x) * frac,
        y: rootProfile[i].y + (tipProfile[i].y - rootProfile[i].y) * frac
      });
    }
    return out;
  };

  const addStationRing = (zSign, frac) => {
    const spanDist = frac * halfSpan;
    const chord = rootChord + (tipChord - rootChord) * frac;
    const xOffset = originX + sweep * frac;
    const twist = -washRad * frac;
    const cosT = Math.cos(twist), sinT = Math.sin(twist);
    const prof = blendedProfileAt(frac);

    const ring = [];
    for (const pt of prof) {
      const lx = (pt.x - 0.25) * chord;
      const ly = pt.y * chord;
      const rx = lx * cosT - ly * sinT + 0.25 * chord;
      const ry = lx * sinT + ly * cosT;
      // Keep root ring (frac === 0) cleanly on the symmetry plane when mirrored so left/right halves weld with zero overlap
      const wy = (mirror && frac === 0) ? (originY + ry) : (originY + ry * cosD + spanDist * sinD);
      const wz = (mirror && frac === 0) ? originZ : (originZ + zSign * (spanDist * cosD - ry * sinD));
      ring.push(verts.length);
      verts.push([xOffset + rx, wy, wz]);
    }
    return ring;
  };

  const sharedRootRing = mirror ? addStationRing(1, 0) : null;

  const buildSide = (zSign) => {
    const r0 = sharedRootRing || addStationRing(zSign, 0);
    const r1 = addStationRing(zSign, 1);
    const n = r0.length;
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      if (zSign > 0) {
        faces.push([r0[i], r0[next], r1[next], r1[i]]);
      } else {
        faces.push([r0[next], r0[i], r1[i], r1[next]]);
      }
      // Put a cut seam along the trailing edge (i === 0) so the wing skin unfolds cleanly
      if (i === 0) seams.add(edgeKey(r0[0], r1[0]));
    }
    // Tip cap
    if (zSign > 0) faces.push([...r1]);
    else faces.push([...r1].reverse());
    // Root cap only if single-sided
    if (!mirror) {
      if (zSign > 0) faces.push([...r0].reverse());
      else faces.push([...r0]);
    }
  };

  buildSide(1);
  if (mirror) buildSide(-1);

  const ribCount = rFoil === 'flat' ? 0 : Math.max(0, Math.min(20, Math.round(numRibsPerSide)));
  const part = {
    id: genId(),
    name,
    visible: true,
    color: nextColor(colorIdx),
    drawnFromTop: false,
    mirror: { active: false, axis: 'z', backup: null },
    seams: [...seams],
    uv: null,
    verts,
    faces,
    wingConfig: ribCount > 0 ? {
      enabled: true,
      axis: 'z',
      mode: 'auto',
      count: ribCount,
      stations: []
    } : null
  };

  // Ribs are sliced live from the 3D wing mesh during unwrap so they survive mesh edits
  return { part, parts: [part], ribIslands: [], metrics };
}

export const FUSELAGE_PRESETS = {
  pod: [
    { x: -120, width: 30, height: 28, yCenter: 40, chamfer: 6 },
    { x: -40,  width: 68, height: 58, yCenter: 42, chamfer: 12 },
    { x: 140,  width: 68, height: 56, yCenter: 42, chamfer: 12 },
    { x: 280,  width: 36, height: 34, yCenter: 44, chamfer: 6 }
  ],
  trainer: [
    { x: -160, width: 45, height: 45, yCenter: 35, chamfer: 0 },
    { x: -80,  width: 72, height: 78, yCenter: 40, chamfer: 0 },
    { x: 120,  width: 72, height: 78, yCenter: 40, chamfer: 0 },
    { x: 420,  width: 24, height: 32, yCenter: 48, chamfer: 0 }
  ],
  warbird: [
    { x: -180, width: 42, height: 42, yCenter: 45, chamfer: 14 },
    { x: -100, width: 78, height: 84, yCenter: 46, chamfer: 18 },
    { x: 40,   width: 82, height: 96, yCenter: 52, chamfer: 18 },
    { x: 180,  width: 66, height: 74, yCenter: 48, chamfer: 14 },
    { x: 440,  width: 20, height: 36, yCenter: 50, chamfer: 4 }
  ]
};

export function buildLoftedFuselagePart(presetName = 'trainer', colorIdx = 0) {
  const stations = FUSELAGE_PRESETS[presetName] || FUSELAGE_PRESETS.trainer;
  const sorted = [...stations].sort((a, b) => a.x - b.x);
  const useChamfer = sorted.some(s => (s.chamfer || 0) > 0.5);
  const verts = [];
  const faces = [];
  const seams = new Set();

  const rings = sorted.map(st => {
    const hw = Math.max(2, st.width / 2);
    const hh = Math.max(2, st.height / 2);
    const yc = st.yCenter || 0;
    const ch = useChamfer ? Math.min(st.chamfer || 0, hw * 0.45, hh * 0.45) : 0;
    const ptsYZ = useChamfer ? [
      [yc + hh, -(hw - ch)], [yc + hh, +(hw - ch)],
      [yc + hh - ch, +hw],   [yc - hh + ch, +hw],
      [yc - hh, +(hw - ch)], [yc - hh, -(hw - ch)],
      [yc - hh + ch, -hw],   [yc + hh - ch, -hw]
    ] : [
      [yc + hh, -hw], [yc + hh, +hw], [yc - hh, +hw], [yc - hh, -hw]
    ];
    return ptsYZ.map(([y, z]) => {
      const idx = verts.length;
      verts.push([st.x, y, z]);
      return idx;
    });
  });

  const n = rings[0].length;
  for (let s = 0; s < rings.length - 1; s++) {
    const rA = rings[s], rB = rings[s + 1];
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      faces.push([rA[i], rA[next], rB[next], rB[i]]);
      if (i === 0) seams.add(edgeKey(rA[0], rB[0]));
    }
  }
  faces.push([...rings[0]].reverse());
  faces.push([...rings[rings.length - 1]]);

  return {
    id: genId(),
    name: `Fuselage (${presetName})`,
    visible: true,
    color: nextColor(colorIdx),
    drawnFromTop: false,
    mirror: { active: false, axis: 'z', backup: null },
    seams: [...seams],
    uv: null,
    verts,
    faces
  };
}

export function buildStarterPlaneParts(preset = 'trainer', foamThickness = 5) {
  if (preset === 'flying_wing') {
    const wing = buildParametricWingPart({
      name: 'Flying Wing',
      span: 900, rootChord: 240, tipChord: 130, sweep: 160,
      dihedralDeg: 2, washoutDeg: 2, rootAirfoil: 'kfm2', tipAirfoil: 'kfm2', thicknessPct: 11,
      facets: 6, foamThickness, numRibsPerSide: 0, mirror: true,
      originX: -40, originY: 20, originZ: 0
    }, 0);
    const pod = buildLoftedFuselagePart('pod', wing.parts.length);
    pod.name = 'Center Pod';
    return { parts: [...wing.parts, pod], ribIslands: wing.ribIslands };
  }

  // High-wing trainer (default)
  const fuse = buildLoftedFuselagePart('trainer', 0);
  const wing = buildParametricWingPart({
    name: 'Main Wing',
    span: 900, rootChord: 180, tipChord: 160, sweep: 10,
    dihedralDeg: 5, washoutDeg: 0, rootAirfoil: 'clarky', tipAirfoil: 'clarky', thicknessPct: 12,
    facets: 6, foamThickness, numRibsPerSide: 3, mirror: true,
    originX: -60, originY: 82, originZ: 0
  }, 1);
  const hStab = buildParametricWingPart({
    name: 'H-Stab',
    span: 320, rootChord: 90, tipChord: 70, sweep: 15,
    dihedralDeg: 0, washoutDeg: 0, rootAirfoil: 'flat', tipAirfoil: 'flat', thicknessPct: 6,
    facets: 4, foamThickness, numRibsPerSide: 0, mirror: true,
    originX: 330, originY: 56, originZ: 0
  }, 2);
  // Vertical Stabilizer (swept fin on top of tail boom)
  const vStabThick = Math.max(4, foamThickness);
  const hz = vStabThick / 2;
  const vVerts = [
    [335, 62, -hz], [420, 62, -hz], [420, 62, hz], [335, 62, hz],
    [372, 178, -hz], [420, 178, -hz], [420, 178, hz], [372, 178, hz]
  ];
  const vFaces = [
    [0, 1, 5, 4], [3, 7, 6, 2],
    [0, 4, 7, 3], [1, 2, 6, 5],
    [4, 5, 6, 7], [0, 3, 2, 1]
  ];
  const vStab = {
    id: genId(),
    name: 'V-Stab',
    visible: true,
    color: nextColor(3),
    drawnFromTop: false,
    mirror: { active: false, axis: 'z', backup: null },
    seams: [edgeKey(1, 5), edgeKey(2, 6)],
    uv: null,
    verts: vVerts,
    faces: vFaces
  };
  return { parts: [fuse, ...wing.parts, ...hStab.parts, vStab], ribIslands: wing.ribIslands };
}
