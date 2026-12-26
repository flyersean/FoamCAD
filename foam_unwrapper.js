// FoamCAD — 3D-to-2D Foamboard Unwrapper, SVG/DXF & 1:1 Tiled Print Exporter
// Operates directly on LOpo/FoamCAD parts ({ id, name, visible, verts: [[x,y,z]], faces: [[i...]], seams: ["a_b"] })
//
// Foamboard-native rules:
//  1. Thin flat parts (thickness <= ~1.4x foamThickness, e.g. H-Stab / V-Stab / flat plates)
//     unwrap as a SINGLE flat cutout instead of a hollow 6-sided box.
//  2. Hollow 3D parts (fuselages, wings) unfold using a priority-based spanning tree
//     starting from the largest face, preferring long shared edges & shallow dihedral angles
//     so skins stay as ONE continuous folded strip rather than shattered fragments.
//  3. User-marked seams (part.seams) and edges > creaseAngleDeg are cut; any edge that
//     would cause 2D self-overlap is automatically turned into a cut seam.
//  4. Internal shared edges are classified for DTFB construction:
//       - coplanar (< 2 deg): flat, not scored
//       - score (2 - 35 deg): 50% score / curved relief fold
//       - bevel (35 - 115 deg): 45-deg bevel / V-groove / A-B fold channel
//       - double-bevel (> 115 deg): double-bevel leading-edge fold
//  5. Each island is auto-oriented to its minimum-area bounding box so parts sit
//     cleanly aligned on 20"x30" foamboard sheets.

import * as THREE from 'three';

export function edgeKey(a, b) {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

function computeFaceNormalVec(part, fi) {
  const f = part.faces[fi];
  if (!f || f.length < 3) return new THREE.Vector3(0, 1, 0);
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < f.length; i++) {
    const a = part.verts[f[i]];
    const b = part.verts[f[(i + 1) % f.length]];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const v = new THREE.Vector3(nx, ny, nz);
  if (v.lengthSq() < 1e-12) return new THREE.Vector3(0, 1, 0);
  return v.normalize();
}

function computeFaceArea3D(part, fi) {
  const f = part.faces[fi];
  if (!f || f.length < 3) return 0;
  const v0 = part.verts[f[0]];
  let area = 0;
  for (let i = 1; i < f.length - 1; i++) {
    const a = part.verts[f[i]];
    const b = part.verts[f[i + 1]];
    const ux = a[0] - v0[0], uy = a[1] - v0[1], uz = a[2] - v0[2];
    const vx = b[0] - v0[0], vy = b[1] - v0[1], vz = b[2] - v0[2];
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    area += 0.5 * Math.hypot(cx, cy, cz);
  }
  return area;
}

function edgeLength3D(part, a, b) {
  const va = part.verts[a];
  const vb = part.verts[b];
  if (!va || !vb) return 0;
  return Math.hypot(vb[0] - va[0], vb[1] - va[1], vb[2] - va[2]);
}

function projectFaceTo2D(part, fi) {
  const f = part.faces[fi];
  const normal = computeFaceNormalVec(part, fi);
  const v0 = part.verts[f[0]];
  const v1 = part.verts[f[1]];

  const origin = new THREE.Vector3(v0[0], v0[1], v0[2]);
  const uAxis = new THREE.Vector3(v1[0] - v0[0], v1[1] - v0[1], v1[2] - v0[2]);
  if (uAxis.lengthSq() < 1e-8) uAxis.set(1, 0, 0);
  uAxis.normalize();
  const vAxis = new THREE.Vector3().crossVectors(normal, uAxis).normalize();

  const pts2d = f.map(vid => {
    const v = part.verts[vid];
    const d = new THREE.Vector3(v[0] - origin.x, v[1] - origin.y, v[2] - origin.z);
    return { vId: vid, x: d.dot(uAxis), y: d.dot(vAxis) };
  });

  return { pts2d, origin, uAxis, vAxis, normal };
}

function alignPolygonToEdge(pts2d, idxA, idxB, tA, tB, avoidPt) {
  const pA = pts2d[idxA];
  const pB = pts2d[idxB];
  const srcAngle = Math.atan2(pB.y - pA.y, pB.x - pA.x);
  const dstAngle = Math.atan2(tB.y - tA.y, tB.x - tA.x);

  function transform(mirror) {
    const ang = mirror ? dstAngle + srcAngle : dstAngle - srcAngle;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    return pts2d.map(p => {
      const dx = p.x - pA.x;
      const dy = mirror ? -(p.y - pA.y) : (p.y - pA.y);
      return {
        vId: p.vId,
        x: tA.x + dx * c - dy * s,
        y: tA.y + dx * s + dy * c
      };
    });
  }

  const cand1 = transform(false);
  const cand2 = transform(true);
  const ex = tB.x - tA.x;
  const ey = tB.y - tA.y;
  const side = (pt) => ex * (pt.y - tA.y) - ey * (pt.x - tA.x);
  const avoidSide = side(avoidPt);

  const centroid = (poly) => ({
    x: poly.reduce((s, p) => s + p.x, 0) / poly.length,
    y: poly.reduce((s, p) => s + p.y, 0) / poly.length
  });

  return side(centroid(cand1)) * avoidSide < 0 ? cand1 : cand2;
}

function polygonsOverlap(polyA, polyB, eps = 0.6) {
  const shrink = (poly) => {
    const cx = poly.reduce((s, p) => s + p.x, 0) / poly.length;
    const cy = poly.reduce((s, p) => s + p.y, 0) / poly.length;
    return poly.map(p => {
      const dx = p.x - cx, dy = p.y - cy;
      const len = Math.hypot(dx, dy) || 1;
      const f = Math.max(0.1, (len - eps) / len);
      return { x: cx + dx * f, y: cy + dy * f };
    });
  };
  const a = shrink(polyA);
  const b = shrink(polyB);

  const bbox = (pts) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY };
  };
  const ba = bbox(a), bb = bbox(b);
  if (ba.maxX < bb.minX || bb.maxX < ba.minX || ba.maxY < bb.minY || bb.maxY < ba.minY) {
    return false;
  }

  const pip = (pt, poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > pt.y) !== (yj > pt.y)) &&
        (pt.x < (xj - xi) * (pt.y - yi) / ((yj - yi) || 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  };
  for (const p of a) if (pip(p, b)) return true;
  for (const p of b) if (pip(p, a)) return true;

  const segIntersect = (p1, p2, p3, p4) => {
    const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
    if (Math.abs(d) < 1e-9) return false;
    const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
    const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
    return t > 0.01 && t < 0.99 && u > 0.01 && u < 0.99;
  };
  for (let i = 0; i < a.length; i++) {
    const a1 = a[i], a2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      if (segIntersect(a1, a2, b[j], b[(j + 1) % b.length])) return true;
    }
  }
  return false;
}

function buildPartAdjacency(part) {
  const edgeMap = new Map();
  for (let fi = 0; fi < part.faces.length; fi++) {
    const f = part.faces[fi];
    if (!f || f.length < 3) continue;
    for (let i = 0; i < f.length; i++) {
      const a = f[i], b = f[(i + 1) % f.length];
      const k = edgeKey(a, b);
      if (!edgeMap.has(k)) edgeMap.set(k, []);
      edgeMap.get(k).push({ fi, a, b });
    }
  }
  return edgeMap;
}

/**
 * Detect if a part is a thin flat foam plate (e.g., H-Stab, V-Stab, flat wing, bulkhead,
 * or any solidified/tilted flat foam piece) whose thickness along its main face normal
 * is <= ~1.5x foamThickness.
 * Works for BOTH axis-aligned and arbitrarily tilted (dihedral/angled) flat plates.
 * Returns { uVec, vVec, faceIndices } containing ALL coplanar faces on one side of the plate,
 * or null if it's a hollow 3D part.
 */
function detectFlatPlateFaces(part, foamThickness) {
  if (!part.verts || part.verts.length < 3 || !part.faces || part.faces.length === 0) return null;

  // Collect only vertices actually referenced by faces (ignore orphan vertices)
  const usedVerts = new Set();
  let bestFi = -1, bestArea = 0;
  for (let fi = 0; fi < part.faces.length; fi++) {
    const f = part.faces[fi];
    if (!f || f.length < 3) continue;
    for (const vi of f) usedVerts.add(vi);
    const area = computeFaceArea3D(part, fi);
    if (area > bestArea) { bestArea = area; bestFi = fi; }
  }
  if (bestFi < 0 || bestArea <= 1e-4 || usedVerts.size < 3) return null;

  const n = computeFaceNormalVec(part, bestFi);
  const nLen = Math.hypot(n.x, n.y, n.z);
  if (nLen < 1e-6) return null;
  const nx = n.x / nLen, ny = n.y / nLen, nz = n.z / nLen;

  // Build orthonormal in-plane basis (uVec, vVec) perpendicular to normal (nx, ny, nz)
  const ref = Math.abs(nx) < 0.85 ? [1, 0, 0] : [0, 1, 0];
  let ux = ref[1] * nz - ref[2] * ny;
  let uy = ref[2] * nx - ref[0] * nz;
  let uz = ref[0] * ny - ref[1] * nx;
  const uLen = Math.hypot(ux, uy, uz) || 1;
  ux /= uLen; uy /= uLen; uz /= uLen;
  const vx = ny * uz - nz * uy;
  const vy = nz * ux - nx * uz;
  const vz = nx * uy - ny * ux;

  // Measure thickness along N and in-plane extents along U and V
  let minN = Infinity, maxN = -Infinity;
  let minU = Infinity, maxU = -Infinity;
  let minV = Infinity, maxV = -Infinity;
  for (const vi of usedVerts) {
    const p = part.verts[vi];
    if (!p) continue;
    const dn = p[0] * nx + p[1] * ny + p[2] * nz;
    const du = p[0] * ux + p[1] * uy + p[2] * uz;
    const dv = p[0] * vx + p[1] * vy + p[2] * vz;
    if (dn < minN) minN = dn;
    if (dn > maxN) maxN = dn;
    if (du < minU) minU = du;
    if (du > maxU) maxU = du;
    if (dv < minV) minV = dv;
    if (dv > maxV) maxV = dv;
  }

  const thick = maxN - minN;
  const spanU = maxU - minU;
  const spanV = maxV - minV;
  const thinLimit = Math.max(foamThickness * 1.5, 8);

  if (thick <= thinLimit && Math.max(spanU, spanV) >= Math.max(thick * 2.0, 10) && Math.min(spanU, spanV) >= Math.max(thick * 1.2, 4)) {
    const posFaces = [], negFaces = [];
    let posArea = 0, negArea = 0, edgeArea = 0, otherArea = 0;
    for (let fi = 0; fi < part.faces.length; fi++) {
      const f = part.faces[fi];
      if (!f || f.length < 3) continue;
      const fn = computeFaceNormalVec(part, fi);
      const dot = fn.x * nx + fn.y * ny + fn.z * nz;
      const area = computeFaceArea3D(part, fi);
      if (area <= 1e-4) continue;
      if (dot > 0.9) { posFaces.push(fi); posArea += area; }
      else if (dot < -0.9) { negFaces.push(fi); negArea += area; }
      else if (Math.abs(dot) < 0.35) { edgeArea += area; }
      else { otherArea += area; }
    }
    const chosen = posArea >= negArea ? posFaces : negFaces;
    const mainArea = Math.max(posArea, negArea);
    // Reject if significant angled/non-slab faces exist
    if (chosen.length > 0 && otherArea <= mainArea * 0.15) {
      return { uVec: [ux, uy, uz], vVec: [vx, vy, vz], faceIndices: chosen };
    }
  }
  return null;
}

/**
 * Detect if a part is a bent/dihedral solidified single-layer foam shell
 * (two parallel offset skins ~foamThickness apart, connected by thin perimeter rim quads).
 * Returns a Set of face indices to KEEP (one skin only), or null if it's a true hollow 3D part.
 */
function detectSolidifiedShellFaces(part, foamThickness) {
  if (!part.verts || !part.faces || part.faces.length < 4) return null;
  const nFaces = part.faces.length;
  const areas = new Array(nFaces);
  const normals = new Array(nFaces);
  const centroids = new Array(nFaces);
  const minEdgeLens = new Array(nFaces);

  for (let fi = 0; fi < nFaces; fi++) {
    const f = part.faces[fi];
    if (!f || f.length < 3) {
      areas[fi] = 0;
      normals[fi] = { x: 0, y: 0, z: 0 };
      centroids[fi] = [0, 0, 0];
      minEdgeLens[fi] = Infinity;
      continue;
    }
    areas[fi] = computeFaceArea3D(part, fi);
    normals[fi] = computeFaceNormalVec(part, fi);
    let cx = 0, cy = 0, cz = 0, minE = Infinity;
    for (let i = 0; i < f.length; i++) {
      const p1 = part.verts[f[i]];
      const p2 = part.verts[f[(i + 1) % f.length]];
      cx += p1[0]; cy += p1[1]; cz += p1[2];
      const el = Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]);
      if (el < minE) minE = el;
    }
    centroids[fi] = [cx / f.length, cy / f.length, cz / f.length];
    minEdgeLens[fi] = minE;
  }

  const tMin = foamThickness * 0.55;
  const tMax = foamThickness * 1.55;

  // Pair each face with its opposite-side twin ~foamThickness away
  const pairOf = new Int32Array(nFaces).fill(-1);
  for (let i = 0; i < nFaces; i++) {
    if (pairOf[i] !== -1 || areas[i] <= 1e-3) continue;
    const ni = normals[i], ci = centroids[i];
    let bestJ = -1, bestScore = Infinity;
    for (let j = i + 1; j < nFaces; j++) {
      if (pairOf[j] !== -1 || areas[j] <= 1e-3) continue;
      if (part.faces[i].length !== part.faces[j].length) continue;
      const areaRatio = areas[i] / areas[j];
      if (areaRatio < 0.8 || areaRatio > 1.25) continue;
      const nj = normals[j];
      const dot = ni.x * nj.x + ni.y * nj.y + ni.z * nj.z;
      if (dot > -0.92) continue;
      const cj = centroids[j];
      const dx = cj[0] - ci[0], dy = cj[1] - ci[1], dz = cj[2] - ci[2];
      const normalDist = Math.abs(dx * ni.x + dy * ni.y + dz * ni.z);
      if (normalDist < tMin || normalDist > tMax) continue;
      const totalDistSq = dx * dx + dy * dy + dz * dz;
      const lateralDist = Math.sqrt(Math.max(0, totalDistSq - normalDist * normalDist));
      if (lateralDist > Math.max(foamThickness * 1.5, 6)) continue;
      const score = Math.abs(normalDist - foamThickness) + lateralDist;
      if (score < bestScore) { bestScore = score; bestJ = j; }
    }
    if (bestJ !== -1) {
      pairOf[i] = bestJ;
      pairOf[bestJ] = i;
    }
  }

  let pairedArea = 0, rimArea = 0, otherArea = 0, pairedCount = 0;
  for (let fi = 0; fi < nFaces; fi++) {
    if (areas[fi] <= 1e-3) continue;
    if (pairOf[fi] !== -1) {
      pairedArea += areas[fi];
      pairedCount++;
    } else if (part.faces[fi].length === 4 && minEdgeLens[fi] >= tMin && minEdgeLens[fi] <= tMax) {
      rimArea += areas[fi];
    } else {
      otherArea += areas[fi];
    }
  }

  // Must have paired skin faces, and almost no non-rim unpaired faces
  if (pairedCount < 2 || pairedArea <= 1e-3 || otherArea > pairedArea * 0.08) return null;

  // Partition paired faces into Side A and Side B using skin-edge adjacency
  const edgeMap = buildPartAdjacency(part);
  const side = new Int8Array(nFaces); // 0 = unassigned, 1 = keep, -1 = drop
  for (let start = 0; start < nFaces; start++) {
    if (pairOf[start] === -1 || side[start] !== 0) continue;
    // Prefer keeping the upward/outward-facing side (+Y, then +Z, then +X)
    const twin = pairOf[start];
    const ns = normals[start], nt = normals[twin];
    const scoreS = ns.y * 4 + ns.z * 2 + ns.x;
    const scoreT = nt.y * 4 + nt.z * 2 + nt.x;
    const seed = scoreS >= scoreT ? start : twin;
    side[seed] = 1;
    side[pairOf[seed]] = -1;
    const queue = [seed];
    while (queue.length > 0) {
      const cur = queue.shift();
      const f = part.faces[cur];
      for (let i = 0; i < f.length; i++) {
        const k = edgeKey(f[i], f[(i + 1) % f.length]);
        const adj = edgeMap.get(k) || [];
        for (const nb of adj) {
          if (nb.fi === cur || pairOf[nb.fi] === -1 || side[nb.fi] !== 0) continue;
          side[nb.fi] = 1;
          side[pairOf[nb.fi]] = -1;
          queue.push(nb.fi);
        }
      }
    }
  }

  const keepSet = new Set();
  for (let fi = 0; fi < nFaces; fi++) {
    if (side[fi] === 1) keepSet.add(fi);
  }
  return keepSet.size > 0 ? keepSet : null;
}

/**
 * Classify a fold edge for Dollar Tree Foamboard construction.
 */
function classifyFoldEdge(angleDeg, foamThickness) {
  if (angleDeg < 2) {
    return { foldType: 'coplanar', needsChamfer: false, bevelWidth: 0, bevelDeg: 0 };
  }
  if (angleDeg < 35) {
    return { foldType: 'score', needsChamfer: false, bevelWidth: 0, bevelDeg: angleDeg / 2 };
  }
  if (angleDeg <= 115) {
    const bw = Math.min(foamThickness * 2.2, 2 * foamThickness * Math.tan((angleDeg * Math.PI) / 360));
    return { foldType: 'bevel', needsChamfer: true, bevelWidth: bw, bevelDeg: angleDeg / 2 };
  }
  return {
    foldType: 'double-bevel',
    needsChamfer: true,
    bevelWidth: foamThickness * 1.6,
    bevelDeg: angleDeg / 2
  };
}

/**
 * Auto-orient an island's 2D points to its minimum-area bounding box
 * (testing angles of all edges so the longest/cleanest edge sits horizontal).
 */
function orientIslandMinBBox(facesOut, foldEdgesOut, cutEdgesOut, ribMarksOut = []) {
  const allPts = [];
  for (const f of facesOut) {
    for (const p of f.pts2d) allPts.push(p);
  }
  if (allPts.length < 3) return { width: 1, height: 1 };

  // Collect candidate angles from cut & fold edges
  const candAngles = new Set([0]);
  const addEdgeAngle = (p1, p2) => {
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    if (Math.hypot(dx, dy) < 1) return;
    const ang = -Math.atan2(dy, dx);
    // Quantize to ~0.5 deg to avoid redundant tests
    candAngles.add(Math.round(ang * 100) / 100);
  };
  for (const ce of cutEdgesOut) addEdgeAngle(ce.p1, ce.p2);
  for (const fe of foldEdgesOut) addEdgeAngle(fe.p1, fe.p2);

  let bestAng = 0;
  let bestScore = Infinity;
  for (const ang of candAngles) {
    const c = Math.cos(ang), s = Math.sin(ang);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of allPts) {
      const rx = p.x * c - p.y * s;
      const ry = p.x * s + p.y * c;
      if (rx < minX) minX = rx;
      if (ry < minY) minY = ry;
      if (rx > maxX) maxX = rx;
      if (ry > maxY) maxY = ry;
    }
    const w = maxX - minX, h = maxY - minY;
    const area = w * h;
    if (area < bestScore) {
      bestScore = area;
      bestAng = ang;
    }
  }

  const c = Math.cos(bestAng), s = Math.sin(bestAng);
  const rotPt = (p) => ({ ...p, x: p.x * c - p.y * s, y: p.x * s + p.y * c });

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const f of facesOut) {
    f.pts2d = f.pts2d.map(p => {
      const r = rotPt(p);
      if (r.x < minX) minX = r.x;
      if (r.y < minY) minY = r.y;
      if (r.x > maxX) maxX = r.x;
      if (r.y > maxY) maxY = r.y;
      return r;
    });
  }
  const shift = (p) => ({ ...p, x: p.x - minX, y: p.y - minY });
  for (const f of facesOut) f.pts2d = f.pts2d.map(shift);
  for (const fe of foldEdgesOut) {
    fe.p1 = shift(rotPt(fe.p1));
    fe.p2 = shift(rotPt(fe.p2));
  }
  for (const ce of cutEdgesOut) {
    ce.p1 = shift(rotPt(ce.p1));
    ce.p2 = shift(rotPt(ce.p2));
  }
  for (const rm of ribMarksOut) {
    rm.p1 = shift(rotPt(rm.p1));
    rm.p2 = shift(rotPt(rm.p2));
  }

  return {
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY)
  };
}

function computePartBBox(part) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const v of (part.verts || [])) {
    if (v[0] < minX) minX = v[0];
    if (v[1] < minY) minY = v[1];
    if (v[2] < minZ) minZ = v[2];
    if (v[0] > maxX) maxX = v[0];
    if (v[1] > maxY) maxY = v[1];
    if (v[2] > maxZ) maxZ = v[2];
  }
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

function bboxesOverlap3D(a, b, pad = 0.05) {
  return !(
    a.maxX + pad < b.minX || b.maxX + pad < a.minX ||
    a.maxY + pad < b.minY || b.maxY + pad < a.minY ||
    a.maxZ + pad < b.minZ || b.maxZ + pad < a.minZ
  );
}

function buildCutterMeshCache(part) {
  const bbox = computePartBBox(part);
  const tris = [];
  for (const f of (part.faces || [])) {
    if (!f || f.length < 3) continue;
    const v0 = part.verts[f[0]];
    if (!v0) continue;
    for (let i = 1; i < f.length - 1; i++) {
      const v1 = part.verts[f[i]];
      const v2 = part.verts[f[i + 1]];
      if (!v1 || !v2) continue;
      tris.push({
        v0, v1, v2,
        minX: Math.min(v0[0], v1[0], v2[0]),
        minY: Math.min(v0[1], v1[1], v2[1]),
        minZ: Math.min(v0[2], v1[2], v2[2]),
        maxX: Math.max(v0[0], v1[0], v2[0]),
        maxY: Math.max(v0[1], v1[1], v2[1]),
        maxZ: Math.max(v0[2], v1[2], v2[2])
      });
    }
  }
  return { id: part.id, name: part.name || 'Part', ribMeta: part.ribMeta || null, bbox, tris };
}

/**
 * Intersect a cutter 3D triangle (p0, p1, p2) with a target 3D triangle (a3, b3, c3)
 * and return the clipped 2D segment [{x,y}, {x,y}] mapped into target's 2D triangle (a2, b2, c2),
 * or null if no non-coplanar interior intersection exists.
 */
function intersectCutterTriWithTargetTri(p0, p1, p2, a3, b3, c3, a2, b2, c2) {
  const e1x = b3[0] - a3[0], e1y = b3[1] - a3[1], e1z = b3[2] - a3[2];
  const e2x = c3[0] - a3[0], e2y = c3[1] - a3[1], e2z = c3[2] - a3[2];
  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  const nLen = Math.hypot(nx, ny, nz);
  if (nLen < 1e-8) return null;
  const unx = nx / nLen, uny = ny / nLen, unz = nz / nLen;
  const planeD = unx * a3[0] + uny * a3[1] + unz * a3[2];

  const dist = (v) => unx * v[0] + uny * v[1] + unz * v[2] - planeD;
  const d0 = dist(p0), d1 = dist(p1), d2 = dist(p2);
  const eps = 1e-4;
  if ((d0 > eps && d1 > eps && d2 > eps) || (d0 < -eps && d1 < -eps && d2 < -eps)) return null;
  if (Math.abs(d0) <= eps && Math.abs(d1) <= eps && Math.abs(d2) <= eps) return null; // coplanar

  const pts = [p0, p1, p2];
  const ds = [d0, d1, d2];
  const hits3 = [];
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    const da = ds[i], db = ds[j];
    if (Math.abs(da) <= eps) {
      hits3.push(pts[i]);
    } else if ((da > eps && db < -eps) || (da < -eps && db > eps)) {
      const t = da / (da - db);
      const va = pts[i], vb = pts[j];
      hits3.push([
        va[0] + t * (vb[0] - va[0]),
        va[1] + t * (vb[1] - va[1]),
        va[2] + t * (vb[2] - va[2])
      ]);
    }
  }
  if (hits3.length < 2) return null;

  // Pick the two farthest plane-crossing points
  let hA = hits3[0], hB = hits3[1], bestD = -1;
  for (let i = 0; i < hits3.length; i++) {
    for (let j = i + 1; j < hits3.length; j++) {
      const d = Math.hypot(
        hits3[j][0] - hits3[i][0],
        hits3[j][1] - hits3[i][1],
        hits3[j][2] - hits3[i][2]
      );
      if (d > bestD) { bestD = d; hA = hits3[i]; hB = hits3[j]; }
    }
  }
  if (bestD < 0.1) return null;

  // Barycentric coordinates of a 3D point on the target triangle plane
  const dot11 = e1x * e1x + e1y * e1y + e1z * e1z;
  const dot12 = e1x * e2x + e1y * e2y + e1z * e2z;
  const dot22 = e2x * e2x + e2y * e2y + e2z * e2z;
  const invDenom = 1 / (dot11 * dot22 - dot12 * dot12);
  if (!isFinite(invDenom)) return null;

  const toBary = (p) => {
    const rx = p[0] - a3[0], ry = p[1] - a3[1], rz = p[2] - a3[2];
    const dot1r = e1x * rx + e1y * ry + e1z * rz;
    const dot2r = e2x * rx + e2y * ry + e2z * rz;
    const u = (dot22 * dot1r - dot12 * dot2r) * invDenom;
    const v = (dot11 * dot2r - dot12 * dot1r) * invDenom;
    return [1 - u - v, u, v]; // [w, u, v] for [a, b, c]
  };

  const bA = toBary(hA);
  const bB = toBary(hB);

  // Clip segment t in [0, 1] against barycentric constraints w>=0, u>=0, v>=0
  let tMin = 0, tMax = 1;
  for (let k = 0; k < 3; k++) {
    const val0 = bA[k];
    const dVal = bB[k] - bA[k];
    if (Math.abs(dVal) < 1e-9) {
      if (val0 < -1e-5) return null;
    } else {
      const t = -val0 / dVal;
      if (dVal > 0) {
        if (t > tMin) tMin = t;
      } else {
        if (t < tMax) tMax = t;
      }
      if (tMin > tMax + 1e-6) return null;
    }
  }
  if (tMax - tMin < 1e-5) return null;

  const eval2D = (t) => {
    const w = bA[0] + t * (bB[0] - bA[0]);
    const u = bA[1] + t * (bB[1] - bA[1]);
    const v = bA[2] + t * (bB[2] - bA[2]);
    return {
      x: w * a2.x + u * b2.x + v * c2.x,
      y: w * a2.y + u * b2.y + v * c2.y
    };
  };

  const p2A = eval2D(tMin);
  const p2B = eval2D(tMax);
  if (Math.hypot(p2B.x - p2A.x, p2B.y - p2A.y) < 0.25) return null;
  return [p2A, p2B];
}

/**
 * Triangulate a 2D polygon (possibly concave) via ear-clipping.
 * Returns an array of [i0, i1, i2] index triples into pts.
 */
function earClip2D(pts) {
  const n = pts.length;
  if (n < 3) return [];
  if (n === 3) return [[0, 1, 2]];
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    area += a.x * b.y - b.x * a.y;
  }
  const idx = Array.from({ length: n }, (_, i) => i);
  if (area < 0) idx.reverse();
  const tris = [];
  const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const inTri = (p, a, b, c) => {
    const c1 = cross(a, b, p), c2 = cross(b, c, p), c3 = cross(c, a, p);
    return c1 >= -1e-6 && c2 >= -1e-6 && c3 >= -1e-6;
  };
  let guard = n * n;
  while (idx.length > 3 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const i0 = idx[(i + idx.length - 1) % idx.length];
      const i1 = idx[i];
      const i2 = idx[(i + 1) % idx.length];
      const a = pts[i0], b = pts[i1], c = pts[i2];
      if (cross(a, b, c) <= 1e-6) continue;
      let contains = false;
      for (let j = 0; j < idx.length; j++) {
        const k = idx[j];
        if (k === i0 || k === i1 || k === i2) continue;
        if (inTri(pts[k], a, b, c)) { contains = true; break; }
      }
      if (!contains) {
        tris.push([i0, i1, i2]);
        idx.splice(i, 1);
        clipped = true;
        break;
      }
    }
    if (!clipped) break;
  }
  if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
  return tris;
}

function finalizeIsland(part, placed, foldEdgeMap, islandIndex, ribPlanes = [], cutterCaches = []) {
  // Collect cut edges: any face edge that is NOT an internal fold/coplanar edge
  const cutEdgesOut = [];
  for (const [fi, pts] of placed.entries()) {
    for (let i = 0; i < pts.length; i++) {
      const p1 = pts[i];
      const p2 = pts[(i + 1) % pts.length];
      const ek = edgeKey(p1.vId, p2.vId);
      if (foldEdgeMap.has(ek)) continue;
      cutEdgesOut.push({ p1: { x: p1.x, y: p1.y }, p2: { x: p2.x, y: p2.y }, edgeKey: ek });
    }
  }

  // Project 3D intersections from other visible parts (wings, stabs, intakes) as interior 2D cut lines
  if (cutterCaches && cutterCaches.length > 0 && part.verts) {
    const partBBox = computePartBBox(part);
    const activeCutters = cutterCaches.filter(c => {
      if (c.id === part.id) return false;
      if (c.ribMeta?.parentPartId === part.id || part.ribMeta?.parentPartId === c.id) return false;
      return bboxesOverlap3D(partBBox, c.bbox);
    });
    if (activeCutters.length > 0) {
      for (const [, pts] of placed.entries()) {
        if (pts.length < 3) continue;
        const tris = earClip2D(pts);
        for (const [i0, i1, i2] of tris) {
          const v0 = part.verts[pts[i0].vId];
          const v1 = part.verts[pts[i1].vId];
          const v2 = part.verts[pts[i2].vId];
          if (!v0 || !v1 || !v2) continue;
          const triBox = {
            minX: Math.min(v0[0], v1[0], v2[0]),
            minY: Math.min(v0[1], v1[1], v2[1]),
            minZ: Math.min(v0[2], v1[2], v2[2]),
            maxX: Math.max(v0[0], v1[0], v2[0]),
            maxY: Math.max(v0[1], v1[1], v2[1]),
            maxZ: Math.max(v0[2], v1[2], v2[2])
          };
          for (const cutter of activeCutters) {
            if (!bboxesOverlap3D(triBox, cutter.bbox)) continue;
            for (const ct of cutter.tris) {
              if (!bboxesOverlap3D(triBox, ct)) continue;
              const seg = intersectCutterTriWithTargetTri(
                ct.v0, ct.v1, ct.v2,
                v0, v1, v2,
                pts[i0], pts[i1], pts[i2]
              );
              if (seg) {
                cutEdgesOut.push({
                  p1: seg[0],
                  p2: seg[1],
                  edgeKey: `cutout_${cutter.id}`,
                  isCutout: true,
                  sourcePart: cutter.name
                });
              }
            }
          }
        }
      }
    }
  }

  const facesOut = [];
  const faceUVs = part.uv && part.uv.faceUVs ? part.uv.faceUVs : null;
  for (const [fi, pts] of placed.entries()) {
    const fuv = faceUVs && faceUVs[fi] && faceUVs[fi].length === pts.length ? faceUVs[fi] : null;
    facesOut.push({
      faceId: fi,
      pts2d: pts.map((p, idx) => (fuv ? { ...p, u: fuv[idx][0], v: fuv[idx][1] } : { ...p }))
    });
  }

  // Only keep real fold edges (skip coplanar < 2 deg edges so flat foam stays clean)
  const foldEdgesOut = [...foldEdgeMap.values()]
    .filter(fe => fe.foldType !== 'coplanar')
    .map(fe => ({ ...fe, p1: { ...fe.p1 }, p2: { ...fe.p2 } }));

  // Project 3D rib station planes onto unfolded wing skin faces
  const ribMarksOut = [];
  if (ribPlanes && ribPlanes.length > 0 && part.verts) {
    for (const rp of ribPlanes) {
      const ax = rp.axis;
      const sVal = rp.sPlane;
      const sideFilter = rp.sideFilter || 0;
      for (const [, pts] of placed.entries()) {
        if (pts.length < 3) continue;
        if (sideFilter !== 0) {
          let sumS = 0, cnt = 0;
          for (const p of pts) {
            const v3 = part.verts[p.vId];
            if (v3) { sumS += v3[ax]; cnt++; }
          }
          if (cnt > 0) {
            const avgS = sumS / cnt;
            if (sideFilter > 0 && avgS < -0.5) continue;
            if (sideFilter < 0 && avgS > 0.5) continue;
          }
        }
        const hits = [];
        for (let i = 0; i < pts.length; i++) {
          const pA = pts[i];
          const pB = pts[(i + 1) % pts.length];
          const vA = part.verts[pA.vId];
          const vB = part.verts[pB.vId];
          if (!vA || !vB) continue;
          const dA = vA[ax] - sVal;
          const dB = vB[ax] - sVal;
          if ((dA <= 0 && dB >= 0) || (dA >= 0 && dB <= 0)) {
            const denom = dB - dA;
            if (Math.abs(denom) < 1e-6) continue;
            const t = -dA / denom;
            if (t >= -1e-4 && t <= 1 + 1e-4) {
              const tc = Math.max(0, Math.min(1, t));
              hits.push({
                x: pA.x + tc * (pB.x - pA.x),
                y: pA.y + tc * (pB.y - pA.y)
              });
            }
          }
        }
        if (hits.length >= 2) {
          // Pick the two farthest hits on this face
          let bestA = hits[0], bestB = hits[1], bestD = -1;
          for (let i = 0; i < hits.length; i++) {
            for (let j = i + 1; j < hits.length; j++) {
              const d = Math.hypot(hits[j].x - hits[i].x, hits[j].y - hits[i].y);
              if (d > bestD) { bestD = d; bestA = hits[i]; bestB = hits[j]; }
            }
          }
          if (bestD > 0.5) {
            ribMarksOut.push({ p1: bestA, p2: bestB, label: rp.label || '' });
          }
        }
      }
    }
  }

  const { width, height } = orientIslandMinBBox(facesOut, foldEdgesOut, cutEdgesOut, ribMarksOut);

  return {
    id: 0,
    partId: part.id,
    label: islandIndex === 0 ? part.name : `${part.name} #${islandIndex + 1}`,
    faces: facesOut,
    foldEdges: foldEdgesOut,
    cutEdges: cutEdgesOut,
    ribMarks: ribMarksOut,
    width,
    height,
    sheetIndex: 0,
    x: 0,
    y: 0,
    rotation: 0,
    flipped: false
  };
}

function unwrapSinglePart(part, options) {
  const { creaseAngleDeg = 135, foamThickness = 5, ribPlanes = [], cutterCaches = [] } = options;
  if (!part || !part.faces || part.faces.length === 0) return [];

  // 1. Flat-plate shortcut (H-Stab, V-Stab, flat wings, bulkheads, solidified plates)
  const flatInfo = detectFlatPlateFaces(part, foamThickness);
  if (flatInfo && flatInfo.faceIndices.length > 0) {
    const [ux, uy, uz] = flatInfo.uVec;
    const [vx, vy, vz] = flatInfo.vVec;
    const placed = new Map();
    const geomEdgeCounts = new Map();
    const ptKey = (x, y) => `${Math.round(x * 20)},${Math.round(y * 20)}`;
    const segKey = (p1, p2) => {
      const a = ptKey(p1.x, p1.y), b = ptKey(p2.x, p2.y);
      return a < b ? `${a}|${b}` : `${b}|${a}`;
    };

    for (const fi of flatInfo.faceIndices) {
      const f = part.faces[fi];
      const pts2d = f.map(vi => {
        const p = part.verts[vi];
        return {
          vId: vi,
          x: p[0] * ux + p[1] * uy + p[2] * uz,
          y: p[0] * vx + p[1] * vy + p[2] * vz
        };
      });
      placed.set(fi, pts2d);
      for (let i = 0; i < pts2d.length; i++) {
        const a = pts2d[i], b = pts2d[(i + 1) % pts2d.length];
        if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-4) continue;
        const sk = segKey(a, b);
        geomEdgeCounts.set(sk, (geomEdgeCounts.get(sk) || 0) + 1);
      }
    }

    // Mark any internal edge shared by 2 coplanar faces (by vertex id OR coincident 2D coords)
    // as coplanar so finalizeIsland keeps only the clean outer silhouette cut edges.
    const coplanarMap = new Map();
    for (const [, pts] of placed.entries()) {
      for (let i = 0; i < pts.length; i++) {
        const p1 = pts[i], p2 = pts[(i + 1) % pts.length];
        const sk = segKey(p1, p2);
        if ((geomEdgeCounts.get(sk) || 0) > 1) {
          const ek = edgeKey(p1.vId, p2.vId);
          coplanarMap.set(ek, { p1, p2, edgeKey: ek, foldType: 'coplanar', angleDeg: 0, needsChamfer: false });
        }
      }
    }

    return [finalizeIsland(part, placed, coplanarMap, 0, [], cutterCaches)];
  }

  // 1b. Bent/dihedral solidified single-layer foam shell (e.g., solidified dihedral wing/tail/sweep):
  // keep only one skin so we don't unfold both sides + 5 mm perimeter rim quads.
  const shellKeep = detectSolidifiedShellFaces(part, foamThickness);
  if (shellKeep && shellKeep.size > 0 && shellKeep.size < part.faces.length) {
    const filteredPart = {
      ...part,
      faces: part.faces.map((f, fi) => (shellKeep.has(fi) ? f : []))
    };
    return unwrapSinglePart(filteredPart, options);
  }

  const seamSet = new Set(part.seams || []);
  const edgeMap = buildPartAdjacency(part);
  const faceAreas = part.faces.map((_, fi) => computeFaceArea3D(part, fi));
  const faceNormals = part.faces.map((_, fi) => computeFaceNormalVec(part, fi));
  const visited = new Set();
  const islands = [];

  // Identify wing tip cap faces so they always unwrap as separate "Wing Tip" pieces
  // instead of staying attached to the wing skin panel.
  // Also auto-seam the root centerline (spanAxis ≈ 0) on symmetric wings so each
  // wing half (L / R) unwraps cleanly from root to tip instead of colliding across
  // the dihedral joint and getting arbitrarily sliced by sheet-splitting.
  const tipCapSide = new Map(); // fi -> 'R' | 'L' | ''
  const isWingPart = !!(part.wingConfig?.enabled || /\bwing\b/i.test(part.name || ''));
  if (isWingPart && part.verts && part.verts.length > 0) {
    const axisName = part.wingConfig?.axis || 'z';
    const spanAxis = axisName === 'x' ? 0 : (axisName === 'y' ? 1 : 2);
    let minS = Infinity, maxS = -Infinity;
    for (const v of part.verts) {
      if (v[spanAxis] < minS) minS = v[spanAxis];
      if (v[spanAxis] > maxS) maxS = v[spanAxis];
    }
    const spanLen = maxS - minS;
    if (spanLen > 10) {
      const isSym = minS < -1 && maxS > 1;
      const tipTol = Math.max(8, spanLen * 0.08);
      for (let fi = 0; fi < part.faces.length; fi++) {
        const f = part.faces[fi];
        if (!f || f.length < 3 || faceAreas[fi] <= 1e-3) continue;
        const nComp = Math.abs(faceNormals[fi].getComponent(spanAxis));
        if (nComp < 0.72) continue; // not pointing along span axis (allows up to ~43° dihedral)
        let sumS = 0;
        for (const vi of f) sumS += part.verts[vi][spanAxis];
        const cS = sumS / f.length;
        if (isSym) {
          if (cS >= maxS - tipTol) tipCapSide.set(fi, 'R');
          else if (cS <= minS + tipTol) tipCapSide.set(fi, 'L');
        } else {
          // Single-sided wing: outer tip is the end farthest from 0
          const outerIsMax = Math.abs(maxS) >= Math.abs(minS);
          if (outerIsMax && cS >= maxS - tipTol) tipCapSide.set(fi, '');
          else if (!outerIsMax && cS <= minS + tipTol) tipCapSide.set(fi, '');
        }
      }
      if (isSym) {
        const rootTol = Math.max(1.5, spanLen * 0.003);
        for (const [ek] of edgeMap) {
          const [a, b] = ek.split('_').map(Number);
          if (Math.abs(part.verts[a][spanAxis]) <= rootTol && Math.abs(part.verts[b][spanAxis]) <= rootTol) {
            seamSet.add(ek);
          }
        }
      }
    }
  }

  // Sort candidate seed faces largest-first so main skins always unfold before end-caps
  const seedOrder = part.faces
    .map((_, fi) => fi)
    .filter(fi => part.faces[fi] && part.faces[fi].length >= 3 && faceAreas[fi] > 1e-3)
    .sort((a, b) => faceAreas[b] - faceAreas[a]);

  for (const startFi of seedOrder) {
    if (visited.has(startFi)) continue;

    const proj0 = projectFaceTo2D(part, startFi);
    const placed = new Map();       // fi -> pts2d
    const foldEdgeMap = new Map();  // ek -> fold metadata
    placed.set(startFi, proj0.pts2d);
    visited.add(startFi);

    // Priority frontier of candidate neighbor attachments:
    // Higher score = unfolded first (long shared edge + shallow dihedral angle + large neighbor face)
    const frontier = [];
    const enqueueNeighbors = (currFi) => {
      const currPts = placed.get(currFi);
      const currNormal = faceNormals[currFi];
      const f = part.faces[currFi];
      for (let i = 0; i < f.length; i++) {
        const a = f[i], b = f[(i + 1) % f.length];
        const ek = edgeKey(a, b);
        if (seamSet.has(ek)) continue;
        const adj = edgeMap.get(ek);
        if (!adj || adj.length !== 2) continue;
        const other = adj[0].fi === currFi ? adj[1] : adj[0];
        if (visited.has(other.fi)) continue;
        // Keep wing tip cap faces separated from wing skin panels
        if (tipCapSide.has(currFi) !== tipCapSide.has(other.fi)) continue;

        const otherNormal = faceNormals[other.fi];
        const dot = Math.max(-1, Math.min(1, currNormal.dot(otherNormal)));
        const angleDeg = Math.acos(dot) * (180 / Math.PI);
        if (angleDeg > creaseAngleDeg) continue;

        const len = edgeLength3D(part, a, b);
        // Prefer long edges and shallow folds; strongly prefer skin strips over 90-deg end caps
        const angleFactor = 1 / (1 + angleDeg / 30);
        const score = len * angleFactor * Math.sqrt(Math.max(1, faceAreas[other.fi]));

        frontier.push({
          score,
          currFi,
          edgeIdx: i,
          a,
          b,
          ek,
          otherFi: other.fi,
          angleDeg
        });
      }
    };

    enqueueNeighbors(startFi);

    while (frontier.length > 0) {
      // Pop highest-priority candidate
      let bestIdx = 0;
      for (let k = 1; k < frontier.length; k++) {
        if (frontier[k].score > frontier[bestIdx].score) bestIdx = k;
      }
      const cand = frontier.splice(bestIdx, 1)[0];
      if (visited.has(cand.otherFi)) continue;

      const currPts = placed.get(cand.currFi);
      const currCentroid = {
        x: currPts.reduce((s, p) => s + p.x, 0) / currPts.length,
        y: currPts.reduce((s, p) => s + p.y, 0) / currPts.length
      };
      const tA = currPts[cand.edgeIdx];
      const tB = currPts[(cand.edgeIdx + 1) % currPts.length];

      const projOther = projectFaceTo2D(part, cand.otherFi);
      const idxA = projOther.pts2d.findIndex(p => p.vId === cand.a);
      const idxB = projOther.pts2d.findIndex(p => p.vId === cand.b);
      if (idxA < 0 || idxB < 0) continue;

      const aligned = alignPolygonToEdge(projOther.pts2d, idxA, idxB, tA, tB, currCentroid);

      let overlaps = false;
      for (const existing of placed.values()) {
        if (polygonsOverlap(aligned, existing, 0.6)) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      placed.set(cand.otherFi, aligned);
      visited.add(cand.otherFi);

      const cls = classifyFoldEdge(cand.angleDeg, foamThickness);
      foldEdgeMap.set(cand.ek, {
        p1: { x: tA.x, y: tA.y },
        p2: { x: tB.x, y: tB.y },
        edgeKey: cand.ek,
        angleDeg: cand.angleDeg,
        ...cls
      });

      enqueueNeighbors(cand.otherFi);
    }

    const isTipIsland = tipCapSide.has(startFi);
    const isl = finalizeIsland(part, placed, foldEdgeMap, islands.length, isTipIsland ? [] : ribPlanes, cutterCaches);
    if (isTipIsland) {
      const side = tipCapSide.get(startFi);
      isl.label = side ? `Wing Tip (${side})` : 'Wing Tip';
    }
    islands.push(isl);
  }

  return islands;
}

function cloneIsland(isl) {
  return {
    ...isl,
    faces: isl.faces.map(f => ({
      ...f,
      pts2d: f.pts2d.map(p => ({ ...p }))
    })),
    foldEdges: isl.foldEdges.map(fe => ({
      ...fe,
      p1: { ...fe.p1 },
      p2: { ...fe.p2 }
    })),
    cutEdges: isl.cutEdges.map(ce => ({
      ...ce,
      p1: { ...ce.p1 },
      p2: { ...ce.p2 }
    })),
    ribMarks: (isl.ribMarks || []).map(rm => ({
      ...rm,
      p1: { ...rm.p1 },
      p2: { ...rm.p2 }
    })),
    datum: isl.datum ? { ...isl.datum } : null
  };
}

function normalizeIslandBounds(isl) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const visit = (p) => {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  };
  for (const f of isl.faces) for (const p of f.pts2d) visit(p);
  for (const ce of isl.cutEdges) { visit(ce.p1); visit(ce.p2); }
  for (const fe of isl.foldEdges) { visit(fe.p1); visit(fe.p2); }
  if (!isFinite(minX)) {
    isl.width = 1;
    isl.height = 1;
    return isl;
  }
  const shift = (p) => ({ ...p, x: p.x - minX, y: p.y - minY });
  for (const f of isl.faces) f.pts2d = f.pts2d.map(shift);
  for (const ce of isl.cutEdges) { ce.p1 = shift(ce.p1); ce.p2 = shift(ce.p2); }
  for (const fe of isl.foldEdges) { fe.p1 = shift(fe.p1); fe.p2 = shift(fe.p2); }
  if (isl.ribMarks) {
    for (const rm of isl.ribMarks) { rm.p1 = shift(rm.p1); rm.p2 = shift(rm.p2); }
  }
  if (isl.datum) isl.datum = shift(isl.datum);
  isl.width = Math.max(1, maxX - minX);
  isl.height = Math.max(1, maxY - minY);
  return isl;
}

function rotateIsland90(isl) {
  const out = cloneIsland(isl);
  const h = out.height;
  // 90 deg CW: (x, y) -> (h - y, x)
  const rot = (p) => ({ ...p, x: h - p.y, y: p.x });
  for (const f of out.faces) f.pts2d = f.pts2d.map(rot);
  for (const ce of out.cutEdges) { ce.p1 = rot(ce.p1); ce.p2 = rot(ce.p2); }
  for (const fe of out.foldEdges) { fe.p1 = rot(fe.p1); fe.p2 = rot(fe.p2); }
  if (out.ribMarks) {
    for (const rm of out.ribMarks) { rm.p1 = rot(rm.p1); rm.p2 = rot(rm.p2); }
  }
  if (out.datum) out.datum = rot(out.datum);
  return normalizeIslandBounds(out);
}

function clipPolygonHalfPlane(pts, axis, val, keepLess) {
  if (!pts || pts.length < 3) return [];
  const inside = (p) => keepLess ? (p[axis] <= val + 1e-6) : (p[axis] >= val - 1e-6);
  const intersect = (a, b) => {
    const da = a[axis] - val;
    const db = b[axis] - val;
    const t = Math.abs(da - db) < 1e-9 ? 0.5 : da / (da - db);
    const pt = {
      vId: -1,
      x: a.x + t * (b.x - a.x),
      y: a.y + t * (b.y - a.y)
    };
    if (a.u != null && b.u != null && a.v != null && b.v != null) {
      pt.u = a.u + t * (b.u - a.u);
      pt.v = a.v + t * (b.v - a.v);
    }
    return pt;
  };
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const curr = pts[i];
    const prev = pts[(i + pts.length - 1) % pts.length];
    const currIn = inside(curr);
    const prevIn = inside(prev);
    if (currIn) {
      if (!prevIn) out.push(intersect(prev, curr));
      out.push({ ...curr });
    } else if (prevIn) {
      out.push(intersect(prev, curr));
    }
  }
  // Remove near-duplicate consecutive vertices
  const clean = [];
  for (const p of out) {
    const last = clean[clean.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 0.05) clean.push(p);
  }
  if (clean.length > 2 && Math.hypot(clean[0].x - clean[clean.length - 1].x, clean[0].y - clean[clean.length - 1].y) <= 0.05) {
    clean.pop();
  }
  return clean.length >= 3 ? clean : [];
}

function clipSegmentHalfPlane(p1, p2, axis, val, keepLess) {
  const in1 = keepLess ? (p1[axis] <= val + 1e-6) : (p1[axis] >= val - 1e-6);
  const in2 = keepLess ? (p2[axis] <= val + 1e-6) : (p2[axis] >= val - 1e-6);
  if (in1 && in2) return [{ ...p1 }, { ...p2 }];
  if (!in1 && !in2) return null;
  const d1 = p1[axis] - val;
  const d2 = p2[axis] - val;
  const t = Math.abs(d1 - d2) < 1e-9 ? 0.5 : d1 / (d1 - d2);
  const hit = { x: p1.x + t * (p2.x - p1.x), y: p1.y + t * (p2.y - p1.y) };
  const a = in1 ? { ...p1 } : hit;
  const b = in2 ? { ...p2 } : hit;
  if (Math.hypot(b.x - a.x, b.y - a.y) < 0.05) return null;
  return [a, b];
}

function clipIslandHalfPlane(isl, axis, val, keepLess) {
  const faces = [];
  const cutEdges = [];
  const foldEdges = [];

  for (const f of isl.faces) {
    const clipped = clipPolygonHalfPlane(f.pts2d, axis, val, keepLess);
    if (clipped.length >= 3) {
      faces.push({ faceId: f.faceId, pts2d: clipped });
      // Add any newly created boundary edge lying on the split line as a cut edge
      for (let i = 0; i < clipped.length; i++) {
        const a = clipped[i];
        const b = clipped[(i + 1) % clipped.length];
        if (Math.abs(a[axis] - val) < 0.1 && Math.abs(b[axis] - val) < 0.1 && Math.hypot(b.x - a.x, b.y - a.y) > 0.1) {
          cutEdges.push({ p1: { x: a.x, y: a.y }, p2: { x: b.x, y: b.y }, edgeKey: 'split' });
        }
      }
    }
  }
  if (faces.length === 0) return null;

  for (const ce of isl.cutEdges) {
    const seg = clipSegmentHalfPlane(ce.p1, ce.p2, axis, val, keepLess);
    if (seg) cutEdges.push({ ...ce, p1: seg[0], p2: seg[1] });
  }
  for (const fe of isl.foldEdges) {
    const seg = clipSegmentHalfPlane(fe.p1, fe.p2, axis, val, keepLess);
    if (seg) foldEdges.push({ ...fe, p1: seg[0], p2: seg[1] });
  }

  const ribMarks = [];
  for (const rm of (isl.ribMarks || [])) {
    const seg = clipSegmentHalfPlane(rm.p1, rm.p2, axis, val, keepLess);
    if (seg) ribMarks.push({ ...rm, p1: seg[0], p2: seg[1] });
  }

  return normalizeIslandBounds({
    ...isl,
    faces,
    cutEdges,
    foldEdges,
    ribMarks,
    sheetIndex: 0,
    x: 0,
    y: 0,
    rotation: 0
  });
}

/**
 * Priority 1: Never cut a piece if it fits on the sheet in 0° or 90°.
 * Only split if oversized in both orientations, choosing the orientation with fewest cuts.
 */
function rotateIslandByAngle(isl, rad) {
  const out = cloneIsland(isl);
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const rot = (p) => ({ ...p, x: p.x * c - p.y * s, y: p.x * s + p.y * c });
  for (const f of out.faces) f.pts2d = f.pts2d.map(rot);
  for (const ce of out.cutEdges) { ce.p1 = rot(ce.p1); ce.p2 = rot(ce.p2); }
  for (const fe of out.foldEdges) { fe.p1 = rot(fe.p1); fe.p2 = rot(fe.p2); }
  if (out.ribMarks) {
    for (const rm of out.ribMarks) { rm.p1 = rot(rm.p1); rm.p2 = rot(rm.p2); }
  }
  if (out.datum) out.datum = rot(out.datum);
  return normalizeIslandBounds(out);
}

function ensureIslandFitsSheet(isl, usableW, usableH) {
  const fits0 = isl.width <= usableW + 0.01 && isl.height <= usableH + 0.01;
  const fits90 = isl.height <= usableW + 0.01 && isl.width <= usableH + 0.01;
  if (fits0 || fits90) return [isl];

  // Priority 1: Keep pieces whole — try any rotation angle (1°..179°) before ever cutting
  let bestAngle = null;
  let bestArea = Infinity;
  for (let deg = 1; deg < 180; deg++) {
    if (deg === 90) continue;
    const rad = deg * Math.PI / 180;
    const c = Math.cos(rad), s = Math.sin(rad);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const f of isl.faces) {
      for (const p of f.pts2d) {
        const rx = p.x * c - p.y * s;
        const ry = p.x * s + p.y * c;
        if (rx < minX) minX = rx;
        if (ry < minY) minY = ry;
        if (rx > maxX) maxX = rx;
        if (ry > maxY) maxY = ry;
      }
    }
    const w = maxX - minX;
    const h = maxY - minY;
    const ok = (w <= usableW + 0.01 && h <= usableH + 0.01) || (h <= usableW + 0.01 && w <= usableH + 0.01);
    if (ok && w * h < bestArea) {
      bestArea = w * h;
      bestAngle = rad;
    }
  }
  if (bestAngle !== null) {
    return [rotateIslandByAngle(isl, bestAngle)];
  }

  // Choose orientation requiring fewer total pieces (minimizing cuts)
  const pieces0 = Math.ceil(isl.width / usableW) * Math.ceil(isl.height / usableH);
  const pieces90 = Math.ceil(isl.height / usableW) * Math.ceil(isl.width / usableH);
  const base = pieces90 < pieces0 ? rotateIsland90(isl) : cloneIsland(isl);

  const queue = [base];
  const result = [];
  let guard = 0;

  while (queue.length > 0 && guard++ < 64) {
    const cur = queue.shift();
    const ok0 = cur.width <= usableW + 0.01 && cur.height <= usableH + 0.01;
    const ok90 = cur.height <= usableW + 0.01 && cur.width <= usableH + 0.01;
    if (ok0 || ok90) {
      result.push(cur);
      continue;
    }

    // Split along the axis that exceeds the sheet (prefer balanced split so pieces are sturdy)
    const overX = cur.width - usableW;
    const overY = cur.height - usableH;
    const axis = overX >= overY ? 'x' : 'y';
    const limit = axis === 'x' ? usableW : usableH;
    const dim = axis === 'x' ? cur.width : cur.height;
    const nParts = Math.ceil(dim / limit);
    const splitVal = dim / nParts;

    const left = clipIslandHalfPlane(cur, axis, splitVal, true);
    const right = clipIslandHalfPlane(cur, axis, splitVal, false);
    if (left) queue.push(left);
    if (right) queue.push(right);
    if (!left && !right) result.push(cur);
  }

  if (result.length > 1) {
    const baseLabel = isl.label || 'Part';
    result.forEach((piece, idx) => {
      piece.label = `${baseLabel} (${idx + 1}/${result.length})`;
    });
  }
  return result;
}

function rotateIslandSteps(isl, steps90) {
  const s = ((steps90 % 4) + 4) % 4;
  if (s === 0) return cloneIsland(isl);
  let cur = cloneIsland(isl);
  for (let i = 0; i < s; i++) {
    cur = rotateIsland90(cur);
  }
  return cur;
}

/**
 * Measure total straight cut-edge length lying flush along each of the 4 bounding-box sides
 * of an island (in its current orientation).
 */
function getIslandStraightEdges(isl) {
  const w = isl.width || 0;
  const h = isl.height || 0;
  const tol = 1.5;
  let top = 0, bottom = 0, left = 0, right = 0;

  for (const ce of (isl.cutEdges || [])) {
    const { p1, p2 } = ce;
    const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    if (len < 1) continue;
    if (Math.abs(p1.y) <= tol && Math.abs(p2.y) <= tol) top += len;
    if (Math.abs(p1.y - h) <= tol && Math.abs(p2.y - h) <= tol) bottom += len;
    if (Math.abs(p1.x) <= tol && Math.abs(p2.x) <= tol) left += len;
    if (Math.abs(p1.x - w) <= tol && Math.abs(p2.x - w) <= tol) right += len;
  }

  // Only count a side as a "long straight edge" if it's substantial (>= 40mm and >= 45% of that side)
  const filterSide = (len, sideLen) => (len >= 40 && sideLen > 0 && len >= sideLen * 0.45) ? len : 0;
  return {
    top: filterSide(top, w),
    bottom: filterSide(bottom, w),
    left: filterSide(left, h),
    right: filterSide(right, h)
  };
}

/**
 * Rasterize an island's actual face polygons onto a coarse 2D cell grid (in mm)
 * with `padMm` inflation so adjacent parts maintain >= gap clearance while
 * allowing smaller parts to nest inside concave/L-shaped cutouts of larger parts.
 */
function rasterizeIslandCells(isl, cellSize, padMm) {
  const w = isl.width || 0;
  const h = isl.height || 0;
  const gw = Math.max(1, Math.ceil(w / cellSize));
  const gh = Math.max(1, Math.ceil(h / cellSize));
  const padCells = Math.max(1, Math.ceil(padMm / cellSize));

  // Build local occupancy grid for the island's actual polygons
  const raw = new Uint8Array(gw * gh);
  const faces = isl.faces || [];

  for (const f of faces) {
    const pts = f.pts2d;
    if (!pts || pts.length < 3) continue;
    let minY = Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const r0 = Math.max(0, Math.floor(minY / cellSize));
    const r1 = Math.min(gh - 1, Math.floor(maxY / cellSize));
    const n = pts.length;

    for (let r = r0; r <= r1; r++) {
      const sy = (r + 0.5) * cellSize;
      const xs = [];
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const a = pts[j], b = pts[i];
        if ((a.y <= sy && b.y > sy) || (b.y <= sy && a.y > sy)) {
          xs.push(a.x + ((sy - a.y) / (b.y - a.y)) * (b.x - a.x));
        }
      }
      xs.sort((u, v) => u - v);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.floor(xs[k] / cellSize));
        const c1 = Math.min(gw - 1, Math.floor(xs[k + 1] / cellSize));
        const rowOff = r * gw;
        for (let c = c0; c <= c1; c++) raw[rowOff + c] = 1;
      }
    }
    // Also mark vertices & edges so very thin ribs/strips are never missed
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (cellSize * 0.5)));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const c = Math.max(0, Math.min(gw - 1, Math.floor((a.x + (b.x - a.x) * t) / cellSize)));
        const r = Math.max(0, Math.min(gh - 1, Math.floor((a.y + (b.y - a.y) * t) / cellSize)));
        raw[r * gw + c] = 1;
      }
    }
  }

  // Fallback if an island had no faces (e.g. edge-only)
  let anySet = false;
  for (let i = 0; i < raw.length; i++) { if (raw[i]) { anySet = true; break; } }
  if (!anySet) raw.fill(1);

  // Collect exact occupied cells (for collision test against dilated sheet grid)
  const cells = [];
  for (let r = 0; r < gh; r++) {
    const rowOff = r * gw;
    for (let c = 0; c < gw; c++) {
      if (raw[rowOff + c]) cells.push(c, r);
    }
  }

  // Also collect dilated cells (to stamp into sheet grid after placement, enforcing >= gap)
  const dilated = [];
  const dW = gw + padCells * 2;
  const dH = gh + padCells * 2;
  const dilGrid = new Uint8Array(dW * dH);
  for (let i = 0; i < cells.length; i += 2) {
    const c = cells[i], r = cells[i + 1];
    for (let dr = -padCells; dr <= padCells; dr++) {
      const rr = r + padCells + dr;
      const rowOff = rr * dW;
      for (let dc = -padCells; dc <= padCells; dc++) {
        dilGrid[rowOff + c + padCells + dc] = 1;
      }
    }
  }
  for (let r = 0; r < dH; r++) {
    const rowOff = r * dW;
    for (let c = 0; c < dW; c++) {
      if (dilGrid[rowOff + c]) dilated.push(c - padCells, r - padCells);
    }
  }

  return { gw, gh, cells, dilated };
}

/**
 * True 2D polygon occupancy-grid nester across multiple sheets with 0°/90°/180°/270° rotation
 * and straight-edge-to-sheet-edge alignment.
 * Unlike bounding-box packers, smaller parts (like H-Stab or ribs) nest cleanly inside the
 * empty concavities of L/T-shaped parts (like unfolded fuselages), minimizing sheet count.
 */
function runPolygonPacking(sourceIslands, sheetW, sheetH, margin, gap, sortFn) {
  const usableW = Math.max(20, sheetW - margin * 2);
  const usableH = Math.max(20, sheetH - margin * 2);
  const cellSize = 4; // 4mm grid: ~122x186 cells for a 20"x30" DTFB sheet
  const gridW = Math.max(1, Math.ceil(usableW / cellSize));
  const gridH = Math.max(1, Math.ceil(usableH / cellSize));

  // Precompute rotated variants + rasterized cells for each island
  const items = sourceIslands.map(isl => {
    const copy = cloneIsland(isl);
    const se0 = getIslandStraightEdges(copy);
    copy._maxStraight = Math.max(se0.top, se0.bottom, se0.left, se0.right);
    const hasStraight = copy._maxStraight > 0;
    const stepList = hasStraight ? [0, 1, 2, 3] : [0, 1];
    copy._variants = stepList.map(steps => {
      const rot = rotateIslandSteps(copy, steps);
      const se = getIslandStraightEdges(rot);
      const rast = rasterizeIslandCells(rot, cellSize, gap);
      return { steps, rot, se, rast, w: rot.width, h: rot.height };
    });
    return copy;
  }).sort(sortFn);

  const sheets = []; // each sheet: { grid: Uint8Array(gridW * gridH) }
  const addSheet = () => {
    sheets.push({ grid: new Uint8Array(gridW * gridH) });
    return sheets.length - 1;
  };

  const fitsAt = (grid, cells, gx, gy) => {
    for (let i = 0; i < cells.length; i += 2) {
      const c = gx + cells[i];
      const r = gy + cells[i + 1];
      if (c < 0 || c >= gridW || r < 0 || r >= gridH) return false;
      if (grid[r * gridW + c]) return false;
    }
    return true;
  };

  const stampSheet = (grid, dilated, gx, gy) => {
    for (let i = 0; i < dilated.length; i += 2) {
      const c = gx + dilated[i];
      const r = gy + dilated[i + 1];
      if (c >= 0 && c < gridW && r >= 0 && r < gridH) {
        grid[r * gridW + c] = 1;
      }
    }
  };

  const findBestInSheet = (sheet, item) => {
    let best = null;
    const grid = sheet.grid;

    for (const v of item._variants) {
      if (v.w > usableW + 0.01 || v.h > usableH + 0.01) continue;
      const maxGx = Math.max(0, Math.floor((usableW - v.w) / cellSize));
      const maxGy = Math.max(0, Math.floor((usableH - v.h) / cellSize));
      const cells = v.rast.cells;
      const se = v.se;

      // Coarse stride (2 cells = 8mm) for speed, plus exact boundary rows/cols for sheet-edge snapping
      const ys = [];
      for (let gy = 0; gy <= maxGy; gy += 2) ys.push(gy);
      if (ys[ys.length - 1] !== maxGy) ys.push(maxGy);

      const xs = [];
      for (let gx = 0; gx <= maxGx; gx += 2) xs.push(gx);
      if (xs[xs.length - 1] !== maxGx) xs.push(maxGx);

      for (const gy of ys) {
        const atTop = gy === 0;
        const atBottom = gy === maxGy;
        for (const gx of xs) {
          if (!fitsAt(grid, cells, gx, gy)) continue;

          const atLeft = gx === 0;
          const atRight = gx === maxGx;
          let alignLen = 0;
          if (atLeft && se.left > 0) alignLen += se.left;
          if (atRight && se.right > 0) alignLen += se.right;
          if (atTop && se.top > 0) alignLen += se.top;
          if (atBottom && se.bottom > 0) alignLen += se.bottom;

          // Compactness score: lower is better (prefers top-left, strongly rewards sheet-edge alignment)
          const posScore = gy * 1.0 + gx * 0.35;
          const score = posScore - alignLen * 0.15;

          if (!best || score < best.score) {
            // Snap exact mm coords flush to right/bottom margin when placed at maxGx/maxGy
            const px = atRight ? (margin + usableW - v.w) : (margin + gx * cellSize);
            const py = atBottom ? (margin + usableH - v.h) : (margin + gy * cellSize);
            best = { v, gx, gy, px, py, alignLen, score };
          }
        }
      }
    }
    return best;
  };

  const packed = [];
  let totalEdgeAligned = 0;

  for (const item of items) {
    let chosenSheetIdx = -1;
    let chosen = null;

    // Try existing sheets first to minimize total sheet count
    for (let s = 0; s < sheets.length; s++) {
      const cand = findBestInSheet(sheets[s], item);
      if (cand) {
        chosenSheetIdx = s;
        chosen = cand;
        break;
      }
    }
    if (chosenSheetIdx < 0) {
      chosenSheetIdx = addSheet();
      chosen = findBestInSheet(sheets[chosenSheetIdx], item);
    }

    if (chosen) {
      const finalIsl = cloneIsland(chosen.v.rot);
      finalIsl.sheetIndex = chosenSheetIdx;
      finalIsl.x = chosen.px;
      finalIsl.y = chosen.py;
      finalIsl.rotation = 0;
      totalEdgeAligned += chosen.alignLen || 0;
      stampSheet(sheets[chosenSheetIdx].grid, chosen.v.rast.dilated, chosen.gx, chosen.gy);
      packed.push(finalIsl);
    } else {
      // Fallback: pick whichever rotated variant fits best (or smallest overflow) and stamp its grid
      // so subsequent islands never overlap it.
      let bestVar = item._variants[0];
      let bestOver = Infinity;
      for (const v of item._variants) {
        const over = Math.max(0, v.w - usableW) + Math.max(0, v.h - usableH);
        if (over < bestOver) { bestOver = over; bestVar = v; }
      }
      const finalIsl = cloneIsland(bestVar.rot);
      finalIsl.sheetIndex = chosenSheetIdx;
      finalIsl.x = margin;
      finalIsl.y = margin;
      finalIsl.rotation = 0;
      stampSheet(sheets[chosenSheetIdx].grid, bestVar.rast.dilated, 0, 0);
      packed.push(finalIsl);
    }
  }

  const numSheets = Math.max(1, sheets.length);
  let lastSheetMaxY = 0;
  for (const isl of packed) {
    if (isl.sheetIndex === numSheets - 1) {
      lastSheetMaxY = Math.max(lastSheetMaxY, isl.y + isl.height);
    }
  }
  return { packed, numSheets, totalEdgeAligned, lastSheetMaxY };
}

/**
 * Slice a 3D wing mesh along its span axis at configured rib stations,
 * cleanly inset each cross-section by `foamThickness` (zero TE fishtail),
 * and compute a datum mark at the vertical center of the thickest point.
 */
export function sliceWingRibsFromPart(part, foamThickness = 5) {
  const cfg = part?.wingConfig;
  if (!cfg || !cfg.enabled || !part.verts || !part.faces || part.faces.length === 0) return [];

  const axis = cfg.axis === 'x' ? 0 : (cfg.axis === 'y' ? 1 : 2);
  // 2D plane axes perpendicular to span axis: for Z-span -> (X, Y), for X-span -> (Z, Y), for Y-span -> (X, Z)
  const uAxis = axis === 0 ? 2 : 0;
  const vAxis = axis === 1 ? 2 : 1;

  let minS = Infinity, maxS = -Infinity;
  for (const v of part.verts) {
    const s = v[axis];
    if (s < minS) minS = s;
    if (s > maxS) maxS = s;
  }
  const span = maxS - minS;
  if (span < 1) return [];

  // Build station list (fractions 0..1)
  let stations = [];
  if (cfg.mode === 'manual' && Array.isArray(cfg.stations)) {
    stations = cfg.stations
      .map(Number)
      .filter(n => Number.isFinite(n))
      .map(n => Math.max(0, Math.min(1, n)))
      .sort((a, b) => a - b);
  } else {
    const count = Math.max(0, Math.min(20, Math.round(cfg.count ?? 3)));
    for (let r = 0; r < count; r++) {
      stations.push(count === 1 ? 0 : r / (count - 1));
    }
  }
  if (stations.length === 0) return [];

  // Pre-triangulate faces symmetrically: quads/n-gons fan from face centroid
  // so non-planar faces slice identically on mirrored (+Z/-Z) sides.
  const tris = [];
  for (const f of part.faces) {
    if (!f || f.length < 3) continue;
    if (f.length === 3) {
      const v0 = part.verts[f[0]], v1 = part.verts[f[1]], v2 = part.verts[f[2]];
      if (v0 && v1 && v2) tris.push([v0, v1, v2]);
    } else {
      let cx = 0, cy = 0, cz = 0, cnt = 0;
      for (const vi of f) {
        const v = part.verts[vi];
        if (v) { cx += v[0]; cy += v[1]; cz += v[2]; cnt++; }
      }
      if (cnt < 3) continue;
      const center = [cx / cnt, cy / cnt, cz / cnt];
      for (let i = 0; i < f.length; i++) {
        const v1 = part.verts[f[i]];
        const v2 = part.verts[f[(i + 1) % f.length]];
        if (v1 && v2) tris.push([center, v1, v2]);
      }
    }
  }

  const insetSegmentsEnvelope = (segs, insetMm) => {
    if (!segs || segs.length < 3) return null;
    let minU = Infinity, maxU = -Infinity;
    for (const [a, b] of segs) {
      if (a.u < minU) minU = a.u;
      if (a.u > maxU) maxU = a.u;
      if (b.u < minU) minU = b.u;
      if (b.u > maxU) maxU = b.u;
    }
    const chord = maxU - minU;
    if (chord < 2) return null;

    // Sample upper & lower envelope along U directly from slice segments
    const samples = 64;
    const uVals = [];
    const yUp = [];
    const yLo = [];
    for (let i = 0; i <= samples; i++) {
      const u = minU + (i / samples) * chord;
      let hi = -Infinity, lo = Infinity;
      for (const [a, b] of segs) {
        if ((a.u <= u && b.u >= u) || (b.u <= u && a.u >= u)) {
          const du = b.u - a.u;
          if (Math.abs(du) < 1e-6) {
            hi = Math.max(hi, a.v, b.v);
            lo = Math.min(lo, a.v, b.v);
          } else {
            const t = (u - a.u) / du;
            if (t >= -1e-4 && t <= 1 + 1e-4) {
              const v = a.v + Math.max(0, Math.min(1, t)) * (b.v - a.v);
              if (v > hi) hi = v;
              if (v < lo) lo = v;
            }
          }
        }
      }
      if (hi > -Infinity && lo < Infinity) {
        uVals.push(u);
        yUp.push(hi);
        yLo.push(lo);
      }
    }
    if (uVals.length < 3) return null;

    const inset = Math.max(0, insetMm);
    const buildInset = (ins) => {
      const upPts = [];
      const loPts = [];
      for (let i = 0; i < uVals.length; i++) {
        const i0 = Math.max(0, i - 1);
        const i1 = Math.min(uVals.length - 1, i + 1);
        const du = Math.max(1e-4, uVals[i1] - uVals[i0]);
        const slopeU = (yUp[i1] - yUp[i0]) / du;
        const slopeL = (yLo[i1] - yLo[i0]) / du;
        const iu = yUp[i] - ins * Math.min(2.2, Math.sqrt(1 + slopeU * slopeU));
        const il = yLo[i] + ins * Math.min(2.2, Math.sqrt(1 + slopeL * slopeL));
        if (iu > il + 0.15) {
          upPts.push({ x: uVals[i], y: iu });
          loPts.push({ x: uVals[i], y: il });
        }
      }
      if (upPts.length < 2) return null;
      return { upPts, loPts };
    };

    let res = buildInset(inset);
    if (!res && inset > 0.5) res = buildInset(inset * 0.45);
    if (!res) res = buildInset(0);
    if (!res) return null;

    // Find thickest point (vertical center at max thickness)
    let bestThick = -1;
    let datumX = res.upPts[0].x;
    let datumY = (res.upPts[0].y + res.loPts[0].y) / 2;
    for (let i = 0; i < res.upPts.length; i++) {
      const thick = res.upPts[i].y - res.loPts[i].y;
      if (thick > bestThick) {
        bestThick = thick;
        datumX = res.upPts[i].x;
        datumY = (res.upPts[i].y + res.loPts[i].y) / 2;
      }
    }

    // Build closed loop: upper (LE -> TE) then lower (TE -> LE)
    const pts = [...res.upPts, ...res.loPts.slice().reverse()];
    return { pts, datum: { x: datumX, y: datumY } };
  };

  const ribIslands = [];
  const isSymmetricFullSpan = minS < -1 && maxS > 1 && Math.abs(minS + maxS) < span * 0.15;
  const mirror = !!(part.mirror?.enabled || part.mirror?.active);
  const halfSpan = isSymmetricFullSpan ? Math.max(Math.abs(minS), Math.abs(maxS)) : span;
  // Clear dihedral tilt at root/tip caps so the slice plane cuts the full airfoil cross-section
  const safeMargin = Math.min(halfSpan * 0.04, Math.max(3.5, foamThickness * 0.9));

  const sliceAtPlane = (sPlane, label, ribKey, sideFilter = 0) => {
    // Intersect triangles with plane s = sPlane
    const segs = [];
    for (const [a, b, c] of tris) {
      if (sideFilter !== 0) {
        const sc = (a[axis] + b[axis] + c[axis]) / 3;
        if (sideFilter > 0 && sc < 0) continue;
        if (sideFilter < 0 && sc > 0) continue;
      }
      const pts = [];
      const edges = [[a, b], [b, c], [c, a]];
      for (const [p1, p2] of edges) {
        const d1 = p1[axis] - sPlane;
        const d2 = p2[axis] - sPlane;
        if ((d1 <= 0 && d2 >= 0) || (d1 >= 0 && d2 <= 0)) {
          const denom = d2 - d1;
          if (Math.abs(denom) < 1e-8) continue;
          const t = -d1 / denom;
          if (t >= 0 && t <= 1) {
            pts.push({
              u: p1[uAxis] + t * (p2[uAxis] - p1[uAxis]),
              v: p1[vAxis] + t * (p2[vAxis] - p1[vAxis])
            });
          }
        }
      }
      if (pts.length >= 2) {
        const pA = pts[0];
        let pB = pts[1];
        if (pts.length > 2 && Math.hypot(pB.u - pA.u, pB.v - pA.v) < 1e-4) pB = pts[2];
        if (Math.hypot(pB.u - pA.u, pB.v - pA.v) > 1e-4) {
          segs.push([pA, pB]);
        }
      }
    }
    if (segs.length < 3) return null;

    const insetRes = insetSegmentsEnvelope(segs, foamThickness);
    if (!insetRes || !insetRes.pts || insetRes.pts.length < 3) return null;

    // Flip Y so upper camber is visually at top in 2D pattern space
    const flippedPts = insetRes.pts.map(p => ({ x: p.x, y: -p.y }));
    const rawDatum = { x: insetRes.datum.x, y: -insetRes.datum.y };

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of flippedPts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const normPts = flippedPts.map((p, idx) => ({ vId: idx + 1, x: p.x - minX, y: p.y - minY }));
    const datum = { x: rawDatum.x - minX, y: rawDatum.y - minY };

    const cutEdges = [];
    for (let i = 0; i < normPts.length; i++) {
      const a = normPts[i], b = normPts[(i + 1) % normPts.length];
      cutEdges.push({ p1: { x: a.x, y: a.y }, p2: { x: b.x, y: b.y }, edgeKey: `${ribKey}_${i}` });
    }

    return {
      id: 0,
      isRib: true,
      label,
      faces: [{ faceId: -1, pts2d: normPts }],
      foldEdges: [],
      cutEdges,
      datum,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
      sheetIndex: 0,
      x: 0,
      y: 0,
      rotation: 0,
      flipped: false
    };
  };

  for (let r = 0; r < stations.length; r++) {
    const frac = stations[r];
    const pct = Math.round(frac * 100);
    const stationLabel = pct === 0 ? 'Root Rib' : (pct === 100 ? 'Tip Rib' : (pct === 50 ? 'Center Rib' : `Rib ${pct}%`));

    if (isSymmetricFullSpan) {
      if (frac <= 0.001) {
        const islR = sliceAtPlane(safeMargin, `${part.name} ${stationLabel} (R)`, `rib_${part.id}_${r}_root_R`, 1);
        const islL = sliceAtPlane(-safeMargin, `${part.name} ${stationLabel} (L)`, `rib_${part.id}_${r}_root_L`, -1);
        if (islR) ribIslands.push(islR);
        if (islL) ribIslands.push(islL);
      } else {
        const sPos = frac >= 0.999 ? maxS - safeMargin : Math.max(safeMargin, Math.min(maxS - safeMargin, frac * maxS));
        const sNeg = frac >= 0.999 ? minS + safeMargin : Math.min(-safeMargin, Math.max(minS + safeMargin, frac * minS));
        const islR = sliceAtPlane(sPos, `${part.name} ${stationLabel} (R)`, `rib_${part.id}_${r}_R`, 1);
        const islL = sliceAtPlane(sNeg, `${part.name} ${stationLabel} (L)`, `rib_${part.id}_${r}_L`, -1);
        if (islR) ribIslands.push(islR);
        if (islL) ribIslands.push(islL);
      }
    } else {
      let sPlane = minS + frac * span;
      if (frac <= 0.001) sPlane = minS + safeMargin;
      else if (frac >= 0.999) sPlane = maxS - safeMargin;
      const copies = mirror ? 2 : 1;
      const base = sliceAtPlane(sPlane, `${part.name} ${stationLabel}`, `rib_${part.id}_${r}`);
      if (base) {
        if (copies === 2) {
          ribIslands.push({ ...base, label: `${part.name} ${stationLabel} (R)` });
          ribIslands.push({
            ...base,
            label: `${part.name} ${stationLabel} (L)`,
            faces: base.faces.map(f => ({ ...f, pts2d: f.pts2d.map(p => ({ ...p })) })),
            cutEdges: base.cutEdges.map(e => ({ ...e, p1: { ...e.p1 }, p2: { ...e.p2 } })),
            datum: base.datum ? { ...base.datum } : null
          });
        } else {
          ribIslands.push(base);
        }
      }
    }
  }

  return ribIslands;
}

/**
 * Slice a 3D wing mesh at a single span fraction (0..1) and side (+1 or -1 for full-span symmetric wings, 0 for single-side)
 * and return 3D single-face vertices/faces for a live 3D rib object.
 */
export function sliceSingleWingRib3D(part, { axis: axisStr = 'z', frac = 0.5, side = 1, foamThickness = 5 } = {}) {
  if (!part || !part.verts || !part.faces || part.faces.length === 0) return null;
  const axis = axisStr === 'x' ? 0 : (axisStr === 'y' ? 1 : 2);
  const uAxis = axis === 0 ? 2 : 0;
  const vAxis = axis === 1 ? 2 : 1;

  let minS = Infinity, maxS = -Infinity;
  for (const v of part.verts) {
    const s = v[axis];
    if (s < minS) minS = s;
    if (s > maxS) maxS = s;
  }
  const span = maxS - minS;
  if (span < 1) return null;

  const isSymmetricFullSpan = minS < -1 && maxS > 1 && Math.abs(minS + maxS) < span * 0.15;
  const halfSpan = isSymmetricFullSpan ? Math.max(Math.abs(minS), Math.abs(maxS)) : span;
  const safeMargin = Math.min(halfSpan * 0.04, Math.max(3.5, foamThickness * 0.9));
  const f = Math.max(0, Math.min(1, Number(frac) || 0));

  let sPlane;
  let sideFilter = 0;
  if (isSymmetricFullSpan) {
    const sgn = side < 0 ? -1 : 1;
    sideFilter = sgn;
    if (f <= 0.001) sPlane = sgn * safeMargin;
    else if (f >= 0.999) sPlane = sgn > 0 ? (maxS - safeMargin) : (minS + safeMargin);
    else sPlane = sgn > 0
      ? Math.max(safeMargin, Math.min(maxS - safeMargin, f * maxS))
      : Math.min(-safeMargin, Math.max(minS + safeMargin, f * minS));
  } else {
    sPlane = minS + f * span;
    if (f <= 0.001) sPlane = minS + safeMargin;
    else if (f >= 0.999) sPlane = maxS - safeMargin;
  }

  const segs = [];
  for (const face of part.faces) {
    if (!face || face.length < 3) continue;
    const v0 = part.verts[face[0]];
    if (!v0) continue;
    for (let i = 1; i < face.length - 1; i++) {
      const a = v0, b = part.verts[face[i]], c = part.verts[face[i + 1]];
      if (!b || !c) continue;
      if (sideFilter !== 0) {
        const sc = (a[axis] + b[axis] + c[axis]) / 3;
        if (sideFilter > 0 && sc < 0) continue;
        if (sideFilter < 0 && sc > 0) continue;
      }
      const pts = [];
      const edges = [[a, b], [b, c], [c, a]];
      for (const [p1, p2] of edges) {
        const d1 = p1[axis] - sPlane;
        const d2 = p2[axis] - sPlane;
        if ((d1 <= 0 && d2 >= 0) || (d1 >= 0 && d2 <= 0)) {
          const denom = d2 - d1;
          if (Math.abs(denom) < 1e-8) continue;
          const t = -d1 / denom;
          if (t >= 0 && t <= 1) {
            pts.push({
              u: p1[uAxis] + t * (p2[uAxis] - p1[uAxis]),
              v: p1[vAxis] + t * (p2[vAxis] - p1[vAxis])
            });
          }
        }
      }
      if (pts.length >= 2) {
        const pA = pts[0];
        let pB = pts[1];
        if (pts.length > 2 && Math.hypot(pB.u - pA.u, pB.v - pA.v) < 1e-4) pB = pts[2];
        if (Math.hypot(pB.u - pA.u, pB.v - pA.v) > 1e-4) segs.push([pA, pB]);
      }
    }
  }
  if (segs.length < 3) return null;

  let minU = Infinity, maxU = -Infinity;
  for (const [a, b] of segs) {
    if (a.u < minU) minU = a.u;
    if (a.u > maxU) maxU = a.u;
    if (b.u < minU) minU = b.u;
    if (b.u > maxU) maxU = b.u;
  }
  const chord = maxU - minU;
  if (chord < 2) return null;

  const samples = 36;
  const uVals = [], yUp = [], yLo = [];
  for (let i = 0; i <= samples; i++) {
    const u = minU + (i / samples) * chord;
    let hi = -Infinity, lo = Infinity;
    for (const [a, b] of segs) {
      if ((a.u <= u && b.u >= u) || (b.u <= u && a.u >= u)) {
        const du = b.u - a.u;
        if (Math.abs(du) < 1e-6) {
          hi = Math.max(hi, a.v, b.v);
          lo = Math.min(lo, a.v, b.v);
        } else {
          const t = (u - a.u) / du;
          if (t >= -1e-4 && t <= 1 + 1e-4) {
            const v = a.v + Math.max(0, Math.min(1, t)) * (b.v - a.v);
            if (v > hi) hi = v;
            if (v < lo) lo = v;
          }
        }
      }
    }
    if (hi > -Infinity && lo < Infinity) {
      uVals.push(u); yUp.push(hi); yLo.push(lo);
    }
  }
  if (uVals.length < 3) return null;

  const buildInset = (ins) => {
    const upPts = [], loPts = [];
    for (let i = 0; i < uVals.length; i++) {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(uVals.length - 1, i + 1);
      const du = Math.max(1e-4, uVals[i1] - uVals[i0]);
      const slopeU = (yUp[i1] - yUp[i0]) / du;
      const slopeL = (yLo[i1] - yLo[i0]) / du;
      const iu = yUp[i] - ins * Math.min(2.2, Math.sqrt(1 + slopeU * slopeU));
      const il = yLo[i] + ins * Math.min(2.2, Math.sqrt(1 + slopeL * slopeL));
      if (iu > il + 0.15) {
        upPts.push({ x: uVals[i], y: iu });
        loPts.push({ x: uVals[i], y: il });
      }
    }
    return upPts.length >= 2 ? { upPts, loPts } : null;
  };

  let res = buildInset(Math.max(0, foamThickness));
  if (!res && foamThickness > 0.5) res = buildInset(foamThickness * 0.45);
  if (!res) res = buildInset(0);
  if (!res) return null;

  const loop2d = [...res.upPts, ...res.loPts.slice().reverse()];
  const verts = loop2d.map(p => {
    const v = [0, 0, 0];
    v[axis] = sPlane;
    v[uAxis] = p.x;
    v[vAxis] = p.y;
    return v;
  });
  const faces = [verts.map((_, idx) => idx)];
  return { verts, faces, sPlane, axis, sideFilter, isSymmetricFullSpan };
}

function getWingRibPlanes(part, allParts, foamThickness) {
  const planes = [];
  // 1. If 3D rib objects exist for this wing, use their exact live planes
  const linkedRibs = (allParts || []).filter(p => p.visible !== false && p.ribMeta && p.ribMeta.wingPartId === part.id);
  if (linkedRibs.length > 0) {
    for (const rp of linkedRibs) {
      const ax = rp.ribMeta.axis === 'x' ? 0 : (rp.ribMeta.axis === 'y' ? 1 : 2);
      if (rp.verts && rp.verts.length > 0) {
        const sPlane = rp.verts.reduce((s, v) => s + v[ax], 0) / rp.verts.length;
        planes.push({ axis: ax, sPlane, sideFilter: rp.ribMeta.side || 0, label: rp.name });
      }
    }
    return { planes, hasLinked3DRibs: true };
  }

  // 2. Otherwise use wingConfig stations
  const cfg = part?.wingConfig;
  if (!cfg || !cfg.enabled || !part.verts || part.verts.length === 0) return { planes, hasLinked3DRibs: false };
  const axis = cfg.axis === 'x' ? 0 : (cfg.axis === 'y' ? 1 : 2);
  let minS = Infinity, maxS = -Infinity;
  for (const v of part.verts) {
    const s = v[axis];
    if (s < minS) minS = s;
    if (s > maxS) maxS = s;
  }
  const span = maxS - minS;
  if (span < 1) return { planes, hasLinked3DRibs: false };

  let stations = [];
  if (cfg.mode === 'manual' && Array.isArray(cfg.stations)) {
    stations = cfg.stations.map(Number).filter(Number.isFinite).map(n => Math.max(0, Math.min(1, n))).sort((a, b) => a - b);
  } else {
    const count = Math.max(0, Math.min(20, Math.round(cfg.count ?? 3)));
    for (let r = 0; r < count; r++) stations.push(count === 1 ? 0 : r / (count - 1));
  }

  const isSymmetricFullSpan = minS < -1 && maxS > 1 && Math.abs(minS + maxS) < span * 0.15;
  const halfSpan = isSymmetricFullSpan ? Math.max(Math.abs(minS), Math.abs(maxS)) : span;
  const safeMargin = Math.min(halfSpan * 0.04, Math.max(3.5, foamThickness * 0.9));

  for (const frac of stations) {
    const pct = Math.round(frac * 100);
    const lbl = pct === 0 ? 'Root' : (pct === 100 ? 'Tip' : `${pct}%`);
    if (isSymmetricFullSpan) {
      const sPos = frac <= 0.001 ? safeMargin : (frac >= 0.999 ? maxS - safeMargin : Math.max(safeMargin, Math.min(maxS - safeMargin, frac * maxS)));
      const sNeg = frac <= 0.001 ? -safeMargin : (frac >= 0.999 ? minS + safeMargin : Math.min(-safeMargin, Math.max(minS + safeMargin, frac * minS)));
      planes.push({ axis, sPlane: sPos, sideFilter: 1, label: lbl });
      planes.push({ axis, sPlane: sNeg, sideFilter: -1, label: lbl });
    } else {
      let sPlane = minS + frac * span;
      if (frac <= 0.001) sPlane = minS + safeMargin;
      else if (frac >= 0.999) sPlane = maxS - safeMargin;
      planes.push({ axis, sPlane, sideFilter: 0, label: lbl });
    }
  }
  return { planes, hasLinked3DRibs: false };
}

function attachRibDatumToIsland(isl) {
  if (!isl || !isl.faces || isl.faces.length === 0) return isl;
  const pts = isl.faces[0].pts2d;
  if (!pts || pts.length < 3) return isl;
  let minX = Infinity, maxX = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
  }
  const chord = maxX - minX;
  if (chord < 1) return isl;
  let bestThick = -1, datumX = isl.width / 2, datumY = isl.height / 2;
  const samples = 48;
  for (let i = 0; i <= samples; i++) {
    const x = minX + (i / samples) * chord;
    let hi = -Infinity, lo = Infinity;
    for (let j = 0; j < pts.length; j++) {
      const a = pts[j], b = pts[(j + 1) % pts.length];
      if ((a.x <= x && b.x >= x) || (b.x <= x && a.x >= x)) {
        const dx = b.x - a.x;
        if (Math.abs(dx) < 1e-6) {
          hi = Math.max(hi, a.y, b.y);
          lo = Math.min(lo, a.y, b.y);
        } else {
          const t = (x - a.x) / dx;
          if (t >= -1e-4 && t <= 1 + 1e-4) {
            const y = a.y + Math.max(0, Math.min(1, t)) * (b.y - a.y);
            if (y > hi) hi = y;
            if (y < lo) lo = y;
          }
        }
      }
    }
    if (hi > lo) {
      const thick = hi - lo;
      if (thick > bestThick) {
        bestThick = thick;
        datumX = x;
        datumY = (hi + lo) / 2;
      }
    }
  }
  isl.isRib = true;
  isl.datum = { x: datumX, y: datumY };
  return isl;
}

/**
 * Unwrap one or more LOpo parts + optional extra rib islands and pack them onto foamboard sheets.
 * Level 1 optimization: avoid cutting pieces unless they exceed the sheet in both 0° and 90°.
 * Level 2 optimization: minimize total sheet count with zero overlap using MaxRects bin packing.
 */
export function renderIslandPaintCanvas(isl, paintCanvas, pxPerMm = 3) {
  if (!isl || !paintCanvas || typeof document === 'undefined') return null;
  if (!isl.faces || isl.faces.length === 0) return null;

  const hasUV = isl.faces.some(f => f.pts2d && f.pts2d.length >= 3 && f.pts2d.every(p => p.u != null && p.v != null));
  if (!hasUV) return null;

  // Keep canvas dimensions reasonable while staying crisp for 1:1 printing
  const maxDim = 2048;
  const scale = Math.min(pxPerMm, maxDim / Math.max(isl.width, isl.height, 1));
  const cw = Math.max(1, Math.ceil(isl.width * scale));
  const ch = Math.max(1, Math.ceil(isl.height * scale));

  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  const ctx = out.getContext('2d');
  const W = paintCanvas.width;
  const H = paintCanvas.height;

  for (const f of isl.faces) {
    const pts = f.pts2d;
    if (!pts || pts.length < 3) continue;
    if (!pts.every(p => p.u != null && p.v != null)) continue;

    const p0 = pts[0];
    const sx0 = p0.u * W, sy0 = (1 - p0.v) * H;
    const dx0 = p0.x * scale, dy0 = p0.y * scale;

    for (let i = 1; i < pts.length - 1; i++) {
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const sx1 = p1.u * W, sy1 = (1 - p1.v) * H;
      const sx2 = p2.u * W, sy2 = (1 - p2.v) * H;
      const dx1 = p1.x * scale, dy1 = p1.y * scale;
      const dx2 = p2.x * scale, dy2 = p2.y * scale;

      const denom = (sx1 - sx0) * (sy2 - sy0) - (sx2 - sx0) * (sy1 - sy0);
      if (Math.abs(denom) < 1e-6) continue;

      const a = ((dx1 - dx0) * (sy2 - sy0) - (dx2 - dx0) * (sy1 - sy0)) / denom;
      const b = ((dy1 - dy0) * (sy2 - sy0) - (dy2 - dy0) * (sy1 - sy0)) / denom;
      const c = ((dx2 - dx0) * (sx1 - sx0) - (dx1 - dx0) * (sx2 - sx0)) / denom;
      const d = ((dy2 - dy0) * (sx1 - sx0) - (dy1 - dy0) * (sx2 - sx0)) / denom;
      const e = dx0 - a * sx0 - c * sy0;
      const f_t = dy0 - b * sx0 - d * sy0;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(dx0, dy0);
      ctx.lineTo(dx1, dy1);
      ctx.lineTo(dx2, dy2);
      ctx.closePath();
      ctx.clip();
      ctx.transform(a, b, c, d, e, f_t);
      ctx.drawImage(paintCanvas, 0, 0);
      ctx.restore();
    }
  }
  return out;
}

export function unwrapPartsToSheets(parts, options = {}) {
  const {
    sheetW = 508,     // 20" DTFB default
    sheetH = 762,     // 30" DTFB default
    margin = 10,
    gap = 8,
    foamThickness = 5,
    creaseAngleDeg = 135,
    extraIslands = [],
    paintCanvases = null,
    projectCutouts = true,
    cutterParts = null
  } = options;

  const usableW = Math.max(20, sheetW - margin * 2);
  const usableH = Math.max(20, sheetH - margin * 2);

  const cutterCaches = projectCutouts
    ? (cutterParts || parts)
      .filter(p => p && !p.refImage && p.visible !== false && p.faces && p.faces.length > 0)
      .map(p => buildCutterMeshCache(p))
    : [];

  const rawIslands = [];
  for (const part of parts) {
    if (part.refImage || part.cutoutOnly) continue;
    const { planes: ribPlanes, hasLinked3DRibs } = getWingRibPlanes(part, parts, foamThickness);
    const partIslands = unwrapSinglePart(part, { creaseAngleDeg, foamThickness, ribPlanes, cutterCaches });
    if (part.ribMeta) {
      for (const isl of partIslands) attachRibDatumToIsland(isl);
    }
    rawIslands.push(...partIslands);
    if (part.wingConfig?.enabled && !hasLinked3DRibs) {
      const slicedRibs = sliceWingRibsFromPart(part, foamThickness);
      rawIslands.push(...slicedRibs);
    }
  }
  for (const extra of extraIslands) {
    rawIslands.push({
      ...extra,
      sheetIndex: 0,
      x: 0,
      y: 0,
      rotation: extra.rotation || 0,
      flipped: !!extra.flipped
    });
  }

  // Level 1: Only split islands that cannot fit on a sheet in either 0° or 90°
  const fittedIslands = [];
  for (const isl of rawIslands) {
    fittedIslands.push(...ensureIslandFitsSheet(isl, usableW, usableH));
  }

  // Level 2 & 3: Try multiple sort heuristics with true 2D polygon occupancy nesting
  // Priority: (1) fewest sheets, (2) most straight-edge length aligned with sheet edges, (3) compact last sheet
  const heuristics = [
    (a, b) => Math.max(b.width, b.height) - Math.max(a.width, a.height),
    (a, b) => (b.width * b.height) - (a.width * a.height),
    (a, b) => (b.width + b.height) - (a.width + a.height)
  ];

  let bestPack = null;
  for (const sortFn of heuristics) {
    const res = runPolygonPacking(fittedIslands, sheetW, sheetH, margin, gap, sortFn);
    if (
      !bestPack ||
      res.numSheets < bestPack.numSheets ||
      (res.numSheets === bestPack.numSheets && res.totalEdgeAligned > bestPack.totalEdgeAligned + 1) ||
      (res.numSheets === bestPack.numSheets && Math.abs(res.totalEdgeAligned - bestPack.totalEdgeAligned) <= 1 && res.lastSheetMaxY < bestPack.lastSheetMaxY)
    ) {
      bestPack = res;
    }
  }

  const allIslands = bestPack ? bestPack.packed : [];
  allIslands.forEach((isl, idx) => {
    isl.id = idx + 1;
    if (paintCanvases && isl.partId != null && paintCanvases.has(isl.partId)) {
      isl.paintCanvas = renderIslandPaintCanvas(isl, paintCanvases.get(isl.partId), 3);
    }
  });
  const numPartSheets = allIslands.length > 0
    ? Math.max(1, ...allIslands.map(i => (i.sheetIndex || 0) + 1))
    : 1;

  return {
    islands: allIslands,
    legendSheetIndex: numPartSheets,
    sheetW,
    sheetH,
    thickness: foamThickness,
    creaseAngleDeg
  };
}

function renderLegendSVG(lx, ly, lw, lh) {
  return [
    `  <g class="legend-card" transform="translate(${lx.toFixed(2)},${ly.toFixed(2)})">`,
    `    <rect x="0" y="0" width="${lw}" height="${lh}" rx="2" fill="#f8fafc" stroke="#94a3b8" stroke-width="0.4" />`,
    `    <text class="label" x="6" y="8" font-weight="bold">FOAMCAD PLAN LEGEND</text>`,
    `    <line class="cut" x1="6" y1="15" x2="24" y2="15" />`,
    `    <text class="label" x="28" y="16.5">100% Through-Cut</text>`,
    `    <line class="cutout" x1="6" y1="22.5" x2="24" y2="22.5" />`,
    `    <text class="label" x="28" y="24">Interior Cutout (Hole)</text>`,
    `    <line class="score" x1="6" y1="30" x2="24" y2="30" />`,
    `    <text class="label" x="28" y="31.5">50% Score Fold</text>`,
    `    <line class="bevel" x1="6" y1="37.5" x2="24" y2="37.5" />`,
    `    <text class="label" x="28" y="39">45° Bevel / V-Groove</text>`,
    `    <path class="cal" d="M 10 48 L 10 51 L 110 51 L 110 48" />`,
    `    <text class="label" x="60" y="47.5" text-anchor="middle">100 mm (1:1 Scale Check)</text>`,
    `  </g>`
  ].join('\n');
}

export function exportPatternSVG(patternData, showLabels = true) {
  const { islands, sheetW, sheetH } = patternData;
  const numPartSheets = Math.max(1, ...islands.map(i => (i.sheetIndex || 0) + 1));
  const legendSheetIndex = patternData.legendSheetIndex != null ? patternData.legendSheetIndex : numPartSheets;
  const numSheets = Math.max(numPartSheets, legendSheetIndex + 1);
  const sheetGap = 20;
  const totalW = numSheets * sheetW + (numSheets - 1) * sheetGap;

  const lines = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}mm" height="${sheetH}mm" viewBox="0 0 ${totalW} ${sheetH}">`,
    `  <style>`,
    `    .sheet { fill: #ffffff; stroke: #94a3b8; stroke-width: 0.5; }`,
    `    .cut { fill: none; stroke: #e11d48; stroke-width: 0.45; }`,
    `    .cutout { fill: none; stroke: #059669; stroke-width: 0.45; stroke-dasharray: 4 1.5 1 1.5; }`,
    `    .score { fill: none; stroke: #0284c7; stroke-width: 0.35; stroke-dasharray: 3 2; }`,
    `    .bevel { fill: none; stroke: #d97706; stroke-width: 0.35; stroke-dasharray: 1.5 1.5; }`,
    `    .ribmark { fill: none; stroke: #a855f7; stroke-width: 0.32; stroke-dasharray: 2.5 1.5; }`,
    `    .label { font-family: sans-serif; font-size: 4.5px; fill: #334155; }`,
    `    .cal { fill: none; stroke: #0f172a; stroke-width: 0.4; }`,
    `  </style>`
  ];

  for (let s = 0; s < numSheets; s++) {
    const ox = s * (sheetW + sheetGap);
    lines.push(`  <rect class="sheet" x="${ox}" y="0" width="${sheetW}" height="${sheetH}" />`);
    if (s === legendSheetIndex) {
      lines.push(renderLegendSVG(ox + 15, 15, 140, 58));
    }
  }

  for (const isl of islands) {
    const ox = (isl.sheetIndex || 0) * (sheetW + sheetGap) + isl.x;
    const oy = isl.y;
    const cx = isl.width / 2, cy = isl.height / 2;
    const rot = isl.rotation || 0;
    const flip = isl.flipped ? ` translate(${isl.width.toFixed(2)},0) scale(-1,1)` : '';
    lines.push(`  <g transform="translate(${ox.toFixed(2)},${oy.toFixed(2)}) rotate(${rot.toFixed(1)},${cx.toFixed(2)},${cy.toFixed(2)})${flip}">`);
    if (isl.paintCanvas) {
      const dataUrl = isl.paintCanvas.toDataURL('image/png');
      lines.push(`    <image href="${dataUrl}" x="0" y="0" width="${isl.width.toFixed(2)}" height="${isl.height.toFixed(2)}" preserveAspectRatio="none" />`);
    }
    for (const fe of isl.foldEdges) {
      const cls = fe.needsChamfer ? 'bevel' : 'score';
      lines.push(`    <line class="${cls}" x1="${fe.p1.x.toFixed(2)}" y1="${fe.p1.y.toFixed(2)}" x2="${fe.p2.x.toFixed(2)}" y2="${fe.p2.y.toFixed(2)}" />`);
    }
    for (const rm of (isl.ribMarks || [])) {
      lines.push(`    <line class="ribmark" x1="${rm.p1.x.toFixed(2)}" y1="${rm.p1.y.toFixed(2)}" x2="${rm.p2.x.toFixed(2)}" y2="${rm.p2.y.toFixed(2)}" />`);
    }
    for (const ce of isl.cutEdges) {
      const cls = ce.isCutout ? 'cutout' : 'cut';
      lines.push(`    <line class="${cls}" x1="${ce.p1.x.toFixed(2)}" y1="${ce.p1.y.toFixed(2)}" x2="${ce.p2.x.toFixed(2)}" y2="${ce.p2.y.toFixed(2)}" />`);
    }
    if (isl.datum) {
      const dx = isl.datum.x, dy = isl.datum.y, r = 3.5;
      lines.push(`    <circle cx="${dx.toFixed(2)}" cy="${dy.toFixed(2)}" r="1.4" fill="none" stroke="#16a34a" stroke-width="0.35" />`);
      lines.push(`    <line x1="${(dx - r).toFixed(2)}" y1="${dy.toFixed(2)}" x2="${(dx + r).toFixed(2)}" y2="${dy.toFixed(2)}" stroke="#16a34a" stroke-width="0.35" />`);
      lines.push(`    <line x1="${dx.toFixed(2)}" y1="${(dy - r).toFixed(2)}" x2="${dx.toFixed(2)}" y2="${(dy + r).toFixed(2)}" stroke="#16a34a" stroke-width="0.35" />`);
    }
    if (showLabels && isl.label) {
      lines.push(`    <text class="label" x="${cx.toFixed(2)}" y="${cy.toFixed(2)}" text-anchor="middle">${isl.label}</text>`);
    }
    lines.push(`  </g>`);
  }

  lines.push(`</svg>`);
  return lines.join('\n');
}

export function exportPatternDXF(patternData) {
  const { islands, sheetW, sheetH } = patternData;
  const sheetGap = 20;
  const out = [
    '0', 'SECTION', '2', 'HEADER',
    '9', '$INSUNITS', '70', '4', // millimeters
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES'
  ];

  const addLine = (layer, x1, y1, x2, y2) => {
    out.push(
      '0', 'LINE', '8', layer,
      '10', x1.toFixed(3), '20', (sheetH - y1).toFixed(3), '30', '0.0',
      '11', x2.toFixed(3), '21', (sheetH - y2).toFixed(3), '31', '0.0'
    );
  };

  const xform = (isl, p) => {
    const cx = isl.width / 2, cy = isl.height / 2;
    let x = isl.flipped ? (isl.width - p.x) : p.x;
    let y = p.y;
    const rad = ((isl.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const dx = x - cx, dy = y - cy;
    const rx = cx + dx * cos - dy * sin;
    const ry = cy + dx * sin + dy * cos;
    const ox = (isl.sheetIndex || 0) * (sheetW + sheetGap) + isl.x;
    return { x: ox + rx, y: isl.y + ry };
  };

  for (const isl of islands) {
    for (const ce of isl.cutEdges) {
      const a = xform(isl, ce.p1), b = xform(isl, ce.p2);
      addLine(ce.isCutout ? 'CUTOUT' : 'CUT', a.x, a.y, b.x, b.y);
    }
    for (const fe of isl.foldEdges) {
      const a = xform(isl, fe.p1), b = xform(isl, fe.p2);
      addLine(fe.needsChamfer ? 'BEVEL' : 'SCORE', a.x, a.y, b.x, b.y);
    }
    for (const rm of (isl.ribMarks || [])) {
      const a = xform(isl, rm.p1), b = xform(isl, rm.p2);
      addLine('RIB_MARK', a.x, a.y, b.x, b.y);
    }
    if (isl.datum) {
      const r = 3.5;
      const h1 = xform(isl, { x: isl.datum.x - r, y: isl.datum.y });
      const h2 = xform(isl, { x: isl.datum.x + r, y: isl.datum.y });
      const v1 = xform(isl, { x: isl.datum.x, y: isl.datum.y - r });
      const v2 = xform(isl, { x: isl.datum.x, y: isl.datum.y + r });
      addLine('DATUM', h1.x, h1.y, h2.x, h2.y);
      addLine('DATUM', v1.x, v1.y, v2.x, v2.y);
    }
  }

  out.push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\n');
}

export function buildTiledPrintHTML(patternData, paper = 'letter', showLabels = true) {
  const tileW = paper === 'a4' ? 190 : 196;
  const tileH = paper === 'a4' ? 277 : 259;
  const pageSizeCSS = paper === 'a4' ? 'A4 portrait' : 'letter portrait';

  const { islands, sheetW, sheetH } = patternData;
  const numSheets = Math.max(1, ...islands.map(i => (i.sheetIndex || 0) + 1));

  const pages = [];
  for (let s = 0; s < numSheets; s++) {
    const sheetIslands = islands.filter(i => (i.sheetIndex || 0) === s);
    if (sheetIslands.length === 0) continue;

    const cols = Math.ceil(sheetW / tileW);
    const rows = Math.ceil(sheetH / tileH);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const vx = c * tileW;
        const vy = r * tileH;
        const hasIsland = sheetIslands.some(isl => {
          const pad = Math.max(isl.width, isl.height) * 0.25;
          const x0 = isl.x - pad, x1 = isl.x + isl.width + pad;
          const y0 = isl.y - pad, y1 = isl.y + isl.height + pad;
          return !(x1 < vx || x0 > vx + tileW || y1 < vy || y0 > vy + tileH);
        });
        if (!hasIsland) continue;

        const svgParts = [];
        for (const isl of sheetIslands) {
          const cx = isl.width / 2, cy = isl.height / 2;
          const rot = isl.rotation || 0;
          const flip = isl.flipped ? ` translate(${isl.width.toFixed(2)},0) scale(-1,1)` : '';
          svgParts.push(`<g transform="translate(${isl.x.toFixed(2)},${isl.y.toFixed(2)}) rotate(${rot.toFixed(1)},${cx.toFixed(2)},${cy.toFixed(2)})${flip}">`);
          if (isl.paintCanvas) {
            const dataUrl = isl.paintCanvas.toDataURL('image/png');
            svgParts.push(`<image href="${dataUrl}" x="0" y="0" width="${isl.width.toFixed(2)}" height="${isl.height.toFixed(2)}" preserveAspectRatio="none" />`);
          }
          for (const fe of isl.foldEdges) {
            const cls = fe.needsChamfer ? 'bevel' : 'score';
            svgParts.push(`<line class="${cls}" x1="${fe.p1.x.toFixed(2)}" y1="${fe.p1.y.toFixed(2)}" x2="${fe.p2.x.toFixed(2)}" y2="${fe.p2.y.toFixed(2)}" />`);
          }
          for (const rm of (isl.ribMarks || [])) {
            svgParts.push(`<line class="ribmark" x1="${rm.p1.x.toFixed(2)}" y1="${rm.p1.y.toFixed(2)}" x2="${rm.p2.x.toFixed(2)}" y2="${rm.p2.y.toFixed(2)}" />`);
          }
          for (const ce of isl.cutEdges) {
            const cls = ce.isCutout ? 'cutout' : 'cut';
            svgParts.push(`<line class="${cls}" x1="${ce.p1.x.toFixed(2)}" y1="${ce.p1.y.toFixed(2)}" x2="${ce.p2.x.toFixed(2)}" y2="${ce.p2.y.toFixed(2)}" />`);
          }
          if (isl.datum) {
            const dx = isl.datum.x, dy = isl.datum.y, r = 3.5;
            svgParts.push(`<circle cx="${dx.toFixed(2)}" cy="${dy.toFixed(2)}" r="1.4" fill="none" stroke="#16a34a" stroke-width="0.35" />`);
            svgParts.push(`<line x1="${(dx - r).toFixed(2)}" y1="${dy.toFixed(2)}" x2="${(dx + r).toFixed(2)}" y2="${dy.toFixed(2)}" stroke="#16a34a" stroke-width="0.35" />`);
            svgParts.push(`<line x1="${dx.toFixed(2)}" y1="${(dy - r).toFixed(2)}" x2="${dx.toFixed(2)}" y2="${(dy + r).toFixed(2)}" stroke="#16a34a" stroke-width="0.35" />`);
          }
          if (showLabels && isl.label) {
            svgParts.push(`<text class="label" x="${cx.toFixed(2)}" y="${cy.toFixed(2)}" text-anchor="middle">${isl.label}</text>`);
          }
          svgParts.push(`</g>`);
        }

        pages.push(`
          <div class="page">
            <div class="tile-hdr">FoamCAD 1:1 — Sheet ${s + 1} · Row ${r + 1}, Col ${c + 1} (Scale: 100% / Actual Size)</div>
            <svg xmlns="http://www.w3.org/2000/svg" width="${tileW}mm" height="${tileH}mm" viewBox="${vx} ${vy} ${tileW} ${tileH}">
              <rect x="0" y="0" width="${sheetW}" height="${sheetH}" fill="none" stroke="#cbd5e1" stroke-width="0.4" />
              ${svgParts.join('\n')}
              <path d="M ${vx + 2} ${vy + 6} L ${vx + 2} ${vy + 2} L ${vx + 6} ${vy + 2}" fill="none" stroke="#0f172a" stroke-width="0.4"/>
              <path d="M ${vx + tileW - 6} ${vy + 2} L ${vx + tileW - 2} ${vy + 2} L ${vx + tileW - 2} ${vy + 6}" fill="none" stroke="#0f172a" stroke-width="0.4"/>
              <path d="M ${vx + 2} ${vy + tileH - 6} L ${vx + 2} ${vy + tileH - 2} L ${vx + 6} ${vy + tileH - 2}" fill="none" stroke="#0f172a" stroke-width="0.4"/>
              <path d="M ${vx + tileW - 6} ${vy + tileH - 2} L ${vx + tileW - 2} ${vy + tileH - 2} L ${vx + tileW - 2} ${vy + tileH - 6}" fill="none" stroke="#0f172a" stroke-width="0.4"/>
            </svg>
          </div>`);
      }
    }
  }

  // Dedicated Legend & Notes page (fits cleanly on 1 single A4/Letter page)
  pages.push(`
    <div class="page">
      <div class="tile-hdr">FoamCAD 1:1 — Legend &amp; Notes Sheet (Scale: 100% / Actual Size)</div>
      <svg xmlns="http://www.w3.org/2000/svg" width="${tileW}mm" height="${tileH}mm" viewBox="0 0 ${tileW} ${tileH}">
        ${renderLegendSVG(15, 15, 140, 58)}
        <rect x="15" y="80" width="${tileW - 30}" height="${tileH - 100}" rx="2" fill="none" stroke="#cbd5e1" stroke-width="0.4" stroke-dasharray="2 2" />
        <text class="label" x="20" y="88" font-weight="bold">BUILD NOTES</text>
      </svg>
    </div>`);

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>FoamCAD 1:1 Tiled Print (${pages.length} pages)</title>
  <style>
    @page { size: ${pageSizeCSS}; margin: 8mm; }
    body { margin: 0; font-family: system-ui, sans-serif; background: #e2e8f0; }
    .no-print { padding: 10px 16px; background: #0f172a; color: #f8fafc; display: flex; justify-content: space-between; align-items: center; }
    .no-print button { background: #38bdf8; color: #091018; border: none; padding: 6px 14px; border-radius: 5px; font-weight: 700; cursor: pointer; }
    .page { background: #fff; width: ${tileW}mm; margin: 10px auto; padding: 2mm; box-shadow: 0 2px 8px rgba(0,0,0,0.18); page-break-after: always; }
    .tile-hdr { font-size: 9px; color: #475569; margin-bottom: 1.5mm; }
    .tile-legend { font-size: 9px; color: #334155; margin-bottom: 2mm; padding: 1mm 2mm; background: #f8fafc; border: 0.3mm solid #cbd5e1; border-radius: 1mm; }
    .lg-cut { color: #e11d48; font-weight: 700; }
    .lg-score { color: #0284c7; font-weight: 700; }
    .lg-bevel { color: #d97706; font-weight: 700; }
    .cut { fill: none; stroke: #e11d48; stroke-width: 0.45; }
    .cutout { fill: none; stroke: #059669; stroke-width: 0.45; stroke-dasharray: 4 1.5 1 1.5; }
    .score { fill: none; stroke: #0284c7; stroke-width: 0.35; stroke-dasharray: 3 2; }
    .bevel { fill: none; stroke: #d97706; stroke-width: 0.35; stroke-dasharray: 1.5 1.5; }
    .ribmark { fill: none; stroke: #a855f7; stroke-width: 0.32; stroke-dasharray: 2.5 1.5; }
    .label { font-family: sans-serif; font-size: 4px; fill: #334155; }
    @media print {
      body { background: #fff; }
      .no-print { display: none; }
      .page { margin: 0; padding: 0; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="no-print">
    <span><strong>FoamCAD 1:1 Tiled Print</strong> — ${pages.length} non-blank page(s) · Print at 100% / Actual Size</span>
    <button onclick="window.print()">Print Now</button>
  </div>
  ${pages.join('\n')}
</body>
</html>`;
}
