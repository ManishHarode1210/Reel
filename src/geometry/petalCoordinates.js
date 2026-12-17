import * as THREE from 'three';

export const TOTAL_SENTENCES = 22186;

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function createRng(seed = 20260214) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Evaluates a point along the organic curved stem spline (t in [0, 1], bottom to top).
 */
function evalStemCenter(t, out = new THREE.Vector3()) {
  const y = mix(-4.45, 0.05, t);
  const x = Math.sin(t * Math.PI * 1.15) * 0.15 - 0.03 * (1 - t);
  const z = Math.cos(t * Math.PI * 0.9) * 0.06 - 0.02;
  return out.set(x, y, z);
}

/**
 * Evaluates a polar-wrapped, spoon-cupped, spiral-imbricated rose petal surface
 * in world space for either bud (bloomMix = 0) or bloom (bloomMix = 1).
 */
export function evalRosePetalPoint(params, u, v, bloomMix, out = new THREE.Vector3()) {
  const {
    theta,
    whorl,
    layer,
    rBase,
    yBase,
    length,
    arcHalf,
    budTilt,
    bloomTilt,
    ruffleSeed,
  } = params;

  // Rounded rose-petal width envelope: narrow base at calyx, broad rounded belly & top
  const sinV = Math.sin(Math.pow(v, 0.56) * Math.PI);
  const belly = Math.pow(Math.max(0, sinV), 0.54);
  const baseTaper = 0.24 + 0.76 * Math.min(1, v * 3.4);
  const widthEnv = (0.14 + 0.86 * belly) * baseTaper;

  const arcScale = mix(0.84, 1.0, bloomMix);
  const phi = theta + u * arcHalf * arcScale * widthEnv;

  // Height along petal with slight organic rounded top
  const tipRound = 1.0 - 0.035 * Math.pow(u, 4.0) * Math.pow(v, 2.0);
  const along = v * length * mix(0.88, 1.0, bloomMix) * tipRound;

  const tilt = mix(budTilt, bloomTilt, bloomMix);

  // Base cone radius expanding outward with tilt
  const rCone = rBase + along * Math.sin(tilt);

  // Spoon cupping (middle bows outward relative to side edges so petal wraps like a rose shell)
  const spoonBulge =
    (1.0 - u * u) *
    Math.sin(v * Math.PI * 0.92) *
    mix(0.16, 0.28 + 0.14 * layer, bloomMix);

  // Imbricate spiral overlap: left edge tucks slightly inward, right edge wraps outside neighbor
  const spiralOverlap = u * (0.09 - 0.03 * whorl * 0.25) * mix(1.15, 0.75, bloomMix);

  // Bud closes inward at top; bloom gently rolls the upper petal lip outward
  const budInward =
    -0.28 *
    Math.pow(Math.max(0, v - 0.52) / 0.48, 1.6) *
    (1.0 - 0.28 * layer);
  const bloomRoll =
    0.24 *
    Math.pow(Math.max(0, v - 0.76) / 0.24, 1.75) *
    (0.30 + 0.70 * layer);
  const radialCurl = mix(budInward, bloomRoll, bloomMix);

  // Subtle organic rose-petal wave on outer rim
  const rimWave =
    bloomMix *
    0.045 *
    Math.sin(u * 3.6 + ruffleSeed) *
    Math.pow(v, 2.4) *
    (0.3 + 0.7 * layer);

  const rFinal = Math.max(0.05, rCone + spoonBulge + spiralOverlap + radialCurl + rimWave);

  // Vertical position with gentle graceful outward lip drop on rolled top edge
  const lipDrop =
    bloomMix *
    0.16 *
    Math.pow(Math.max(0, v - 0.78) / 0.22, 1.8) *
    (0.2 + 0.8 * layer);
  const yFinal = yBase + along * Math.cos(tilt) - lipDrop;

  out.set(
    rFinal * Math.sin(phi),
    yFinal,
    rFinal * Math.cos(phi)
  );
  return out;
}

/**
 * Computes orthonormal surface basis (pos, right, up) on a polar-wrapped rose petal at (u, v).
 */
function evalRosePetalFrame(params, u, v, bloomMix, posOut, rightOut, upOut) {
  const eps = 0.015;
  const p = evalRosePetalPoint(params, u, v, bloomMix, posOut);
  const pu = evalRosePetalPoint(params, Math.min(1, u + eps), v, bloomMix, new THREE.Vector3());
  const puNeg = evalRosePetalPoint(params, Math.max(-1, u - eps), v, bloomMix, new THREE.Vector3());
  const pv = evalRosePetalPoint(params, u, Math.min(1, v + eps), bloomMix, new THREE.Vector3());
  const pvNeg = evalRosePetalPoint(params, u, Math.max(0.01, v - eps), bloomMix, new THREE.Vector3());

  // Right follows +u so outer petal faces read cleanly left-to-right (fragment shader flips backfaces)
  rightOut.subVectors(pu, puNeg).normalize();
  const upRaw = new THREE.Vector3().subVectors(pv, pvNeg).normalize();
  const normal = new THREE.Vector3().crossVectors(rightOut, upRaw).normalize();
  upOut.crossVectors(normal, rightOut).normalize();

  return p;
}

/**
 * Evaluates a rose leaf point in world space (side = -1 for left leaf, +1 for right leaf).
 */
function evalLeafPoint(side, u, v, out = new THREE.Vector3()) {
  const attachT = side < 0 ? 0.50 : 0.36;
  const stemAnchor = evalStemCenter(attachT, new THREE.Vector3());

  const leafLen = side < 0 ? 2.0 : 1.88;
  const leafMaxW = side < 0 ? 0.74 : 0.70;
  const widthProfile = Math.sin(Math.pow(v, 0.58) * Math.PI) * (1.0 - 0.12 * v);
  const halfW = leafMaxW * 0.5 * widthProfile;

  const archY = Math.sin(v * Math.PI * 0.78) * 0.52 - Math.pow(v, 2.2) * 0.60;
  const vFold = Math.abs(u) * 0.11 * Math.sin(v * Math.PI);
  const serration = 1.0 + 0.03 * Math.sin(v * 28.0);

  const reach = v * leafLen;
  const xLocal = side * reach * 0.92 + u * halfW * 0.24 * serration;
  const yLocal = archY + v * 0.52 + vFold;
  const zLocal = u * halfW * serration + (side < 0 ? 0.20 : -0.14) * v;

  return out.set(
    stemAnchor.x + xLocal,
    stemAnchor.y + yLocal,
    stemAnchor.z + zLocal
  );
}

/**
 * Builds the 28 rose petal configurations across 4 concentric spiral whorls.
 */
function createRosePetalConfigs(rand) {
  // 4 whorls: 5 inner heart + 7 inner-mid + 8 mid + 8 outer = 28 broad rose petals
  const whorls = [
    { count: 5, r0: 0.09, r1: 0.18, y0: 0.68, y1: 0.56, len0: 1.48, len1: 1.72, arc0: 1.38, arc1: 1.25, bud0: 0.02, bud1: 0.11, bloom0: 0.10, bloom1: 0.24 },
    { count: 7, r0: 0.22, r1: 0.34, y0: 0.54, y1: 0.42, len0: 1.78, len1: 2.08, arc0: 1.18, arc1: 1.05, bud0: 0.11, bud1: 0.19, bloom0: 0.28, bloom1: 0.48 },
    { count: 8, r0: 0.36, r1: 0.48, y0: 0.40, y1: 0.28, len0: 2.12, len1: 2.42, arc0: 1.02, arc1: 0.92, bud0: 0.19, bud1: 0.27, bloom0: 0.52, bloom1: 0.78 },
    { count: 8, r0: 0.50, r1: 0.62, y0: 0.26, y1: 0.14, len0: 2.42, len1: 2.68, arc0: 0.92, arc1: 0.84, bud0: 0.26, bud1: 0.33, bloom0: 0.82, bloom1: 1.12 },
  ];

  const configs = [];
  let globalIdx = 0;

  // Ensure one clean mid-outer front petal faces near theta = 0.08 for crisp macro English focus
  for (let w = 0; w < whorls.length; w++) {
    const wh = whorls[w];
    const whorlPhase = w * 0.42;

    for (let k = 0; k < wh.count; k++) {
      const f = wh.count === 1 ? 0.5 : k / (wh.count - 1);
      const layer = globalIdx / 27;
      // Even spacing around each whorl + spiral stagger
      let theta = whorlPhase + (k / wh.count) * Math.PI * 2 + (rand() - 0.5) * 0.12;
      // Pin one prominent whorl-2 petal cleanly toward the front camera (+Z) for macro inspection
      if (w === 2 && k === 0) {
        theta = 0.06;
      }

      const length = mix(wh.len0, wh.len1, f);
      const arcHalf = mix(wh.arc0, wh.arc1, f);

      configs.push({
        p: globalIdx,
        whorl: w,
        layer,
        theta,
        rBase: mix(wh.r0, wh.r1, f),
        yBase: mix(wh.y0, wh.y1, f),
        length,
        arcHalf,
        budTilt: mix(wh.bud0, wh.bud1, f),
        bloomTilt: mix(wh.bloom0, wh.bloom1, f),
        ruffleSeed: rand() * Math.PI * 2,
        areaWeight: length * arcHalf,
        isHeroPetal: w === 2 && k === 0,
      });
      globalIdx++;
    }
  }

  return configs;
}

/**
 * Generates both the 22,186 instanced word attributes AND matching translucent rose-petal
 * backing mesh geometry so the flower has unmistakable sculpted 3D rose petals.
 */
export function buildFlowerAttributes(uvMetrics) {
  const count = TOTAL_SENTENCES;
  const numLanguages = uvMetrics.length;
  const rand = createRng(11722186);

  const aScatterPos = new Float32Array(count * 3);
  const aBudPos = new Float32Array(count * 3);
  const aBloomPos = new Float32Array(count * 3);
  const aBudRight = new Float32Array(count * 3);
  const aBudUp = new Float32Array(count * 3);
  const aBloomRight = new Float32Array(count * 3);
  const aBloomUp = new Float32Array(count * 3);
  const aColor = new Float32Array(count * 3);
  const aMeta = new Float32Array(count * 4);
  const aUvRect = new Float32Array(count * 4);
  const aSeed = new Float32Array(count * 3);

  let idx = 0;

  // Rose & botanical palette
  const colDeepRose = new THREE.Color('#6b0b2b');
  const colMidRose = new THREE.Color('#db2777');
  const colHotPink = new THREE.Color('#f472b6');
  const colSoftBlush = new THREE.Color('#fbcfe8');
  const colTipWhite = new THREE.Color('#fff5f8');
  const colDeepGreen = new THREE.Color('#047857');
  const colEmerald = new THREE.Color('#10b981');
  const colMint = new THREE.Color('#6ee7b7');
  const colStamen = new THREE.Color('#a7f3d0');
  const tmpColor = new THREE.Color();

  // Pick language index with strong emphasis on English "I Love You" (index 0)
  function pickLang(englishWeight = 0.24) {
    if (rand() < englishWeight) return 0;
    return Math.floor(rand() * numLanguages);
  }

  function writeInstance({
    scatterPos,
    budPos,
    bloomPos,
    budRight,
    budUp,
    bloomRight,
    bloomUp,
    color,
    langIndex,
    delay,
    partType,
    quadScale,
  }) {
    const i3 = idx * 3;
    const i4 = idx * 4;

    aScatterPos[i3] = scatterPos.x;
    aScatterPos[i3 + 1] = scatterPos.y;
    aScatterPos[i3 + 2] = scatterPos.z;

    aBudPos[i3] = budPos.x;
    aBudPos[i3 + 1] = budPos.y;
    aBudPos[i3 + 2] = budPos.z;

    aBloomPos[i3] = bloomPos.x;
    aBloomPos[i3 + 1] = bloomPos.y;
    aBloomPos[i3 + 2] = bloomPos.z;

    aBudRight[i3] = budRight.x;
    aBudRight[i3 + 1] = budRight.y;
    aBudRight[i3 + 2] = budRight.z;

    aBudUp[i3] = budUp.x;
    aBudUp[i3 + 1] = budUp.y;
    aBudUp[i3 + 2] = budUp.z;

    aBloomRight[i3] = bloomRight.x;
    aBloomRight[i3 + 1] = bloomRight.y;
    aBloomRight[i3 + 2] = bloomRight.z;

    aBloomUp[i3] = bloomUp.x;
    aBloomUp[i3 + 1] = bloomUp.y;
    aBloomUp[i3 + 2] = bloomUp.z;

    aColor[i3] = color.r;
    aColor[i3 + 1] = color.g;
    aColor[i3 + 2] = color.b;

    const metric = uvMetrics[langIndex];
    aMeta[i4] = langIndex;
    aMeta[i4 + 1] = metric.aspect;
    aMeta[i4 + 2] = delay;
    aMeta[i4 + 3] = partType;

    aUvRect[i4] = metric.u0;
    aUvRect[i4 + 1] = metric.v0;
    aUvRect[i4 + 2] = metric.uSpan;
    aUvRect[i4 + 3] = metric.vSpan;

    aSeed[i3] = rand() * Math.PI * 2;
    aSeed[i3 + 1] = quadScale;
    aSeed[i3 + 2] = rand() < 0.5 ? -1.0 : 1.0;

    idx++;
  }

  function makeScatterPos(baseY, spreadR = 6.2) {
    const angle = rand() * Math.PI * 2;
    const r = 1.9 + Math.pow(rand(), 0.78) * spreadR;
    const zBoost = rand() < 0.12 ? 1.6 + rand() * 3.0 : 0;
    return new THREE.Vector3(
      Math.cos(angle) * r,
      baseY + (rand() - 0.5) * 5.2,
      Math.sin(angle) * r + zBoost
    );
  }

  // ---------------------------------------------------------------------------
  // 1. STEM (1,050 instances)
  // ---------------------------------------------------------------------------
  const STEM_COUNT = 1050;
  const pCenter = new THREE.Vector3();
  const pNext = new THREE.Vector3();
  const tangentY = new THREE.Vector3();

  for (let i = 0; i < STEM_COUNT; i++) {
    const t = (i + rand() * 0.8) / STEM_COUNT;
    evalStemCenter(t, pCenter);
    evalStemCenter(Math.min(1, t + 0.01), pNext);
    tangentY.subVectors(pNext, pCenter).normalize();

    const flare = t > 0.86 ? Math.pow((t - 0.86) / 0.14, 1.4) * 0.28 : 0;
    const radius = 0.13 + 0.07 * t + flare;
    const angle = i * GOLDEN_ANGLE + rand() * 0.4;

    const nx = Math.cos(angle);
    const nz = Math.sin(angle);
    const pos = new THREE.Vector3(
      pCenter.x + nx * radius,
      pCenter.y,
      pCenter.z + nz * radius
    );

    const normal = new THREE.Vector3(nx, 0.1 * flare, nz).normalize();
    const right = new THREE.Vector3().crossVectors(tangentY, normal).normalize();
    const up = new THREE.Vector3().crossVectors(normal, right).normalize();

    tmpColor.copy(colDeepGreen).lerp(colMint, 0.3 + 0.55 * t + rand() * 0.15);

    writeInstance({
      scatterPos: makeScatterPos(pos.y, 5.5),
      budPos: pos,
      bloomPos: pos,
      budRight: right,
      budUp: up,
      bloomRight: right,
      bloomUp: up,
      color: tmpColor.clone(),
      langIndex: pickLang(0.18),
      delay: t * 0.30 + rand() * 0.10,
      partType: 1,
      quadScale: 0.076 + rand() * 0.02,
    });
  }

  // ---------------------------------------------------------------------------
  // 2. TWO ROSE LEAVES (1,150 instances: 575 left + 575 right)
  // ---------------------------------------------------------------------------
  const LEAF_SIDE_COUNTS = [575, 575];
  const sides = [-1, 1];

  for (let s = 0; s < 2; s++) {
    const side = sides[s];
    const leafCount = LEAF_SIDE_COUNTS[s];
    const rows = 28;
    let placed = 0;

    for (let r = 0; r < rows && placed < leafCount; r++) {
      const v = (r + 0.5) / rows;
      const widthWeight = Math.sin(Math.pow(v, 0.6) * Math.PI);
      const colsInRow = Math.max(
        3,
        Math.round((leafCount / rows) * (0.45 + 0.9 * widthWeight))
      );

      for (let c = 0; c < colsInRow && placed < leafCount; c++) {
        const u =
          colsInRow === 1
            ? 0
            : -0.92 + (1.84 * c) / (colsInRow - 1) + (rand() - 0.5) * 0.05;
        const vv = clamp(v + (rand() - 0.5) * 0.02, 0.02, 0.98);
        const uu = clamp(u, -0.96, 0.96);

        const pos = evalLeafPoint(side, uu, vv);
        const pu = evalLeafPoint(side, clamp(uu + 0.02, -1, 1), vv);
        const puNeg = evalLeafPoint(side, clamp(uu - 0.02, -1, 1), vv);
        const pv = evalLeafPoint(side, uu, clamp(vv + 0.02, 0.01, 0.99));
        const pvNeg = evalLeafPoint(side, uu, clamp(vv - 0.02, 0.01, 0.99));

        const right = new THREE.Vector3().subVectors(pv, pvNeg).normalize();
        if (side < 0) right.negate();
        const upRaw = new THREE.Vector3().subVectors(pu, puNeg).normalize();
        const normal = new THREE.Vector3().crossVectors(right, upRaw).normalize();
        const up = new THREE.Vector3().crossVectors(normal, right).normalize();

        const midribGlow = 1.0 - Math.min(1.0, Math.abs(uu));
        tmpColor
          .copy(colDeepGreen)
          .lerp(colEmerald, 0.45 + 0.35 * vv)
          .lerp(colMint, 0.35 * midribGlow + (Math.abs(uu) > 0.78 ? 0.35 : 0));

        writeInstance({
          scatterPos: makeScatterPos(pos.y, 6.0),
          budPos: pos,
          bloomPos: pos,
          budRight: right,
          budUp: up,
          bloomRight: right,
          bloomUp: up,
          color: tmpColor.clone(),
          langIndex: pickLang(0.18),
          delay: 0.14 + vv * 0.24 + rand() * 0.10,
          partType: 2,
          quadScale: 0.072 + rand() * 0.016,
        });
        placed++;
      }
    }

    while (placed < leafCount) {
      const vv = 0.1 + rand() * 0.85;
      const uu = (rand() - 0.5) * 1.7;
      const pos = evalLeafPoint(side, uu, vv);
      const pv = evalLeafPoint(side, uu, Math.min(0.99, vv + 0.02));
      const pu = evalLeafPoint(side, Math.min(1, uu + 0.02), vv);
      const right = new THREE.Vector3().subVectors(pv, pos).normalize();
      if (side < 0) right.negate();
      const upRaw = new THREE.Vector3().subVectors(pu, pos).normalize();
      const normal = new THREE.Vector3().crossVectors(right, upRaw).normalize();
      const up = new THREE.Vector3().crossVectors(normal, right).normalize();

      tmpColor.copy(colEmerald).lerp(colMint, rand() * 0.45);
      writeInstance({
        scatterPos: makeScatterPos(pos.y, 6.0),
        budPos: pos,
        bloomPos: pos,
        budRight: right,
        budUp: up,
        bloomRight: right,
        bloomUp: up,
        color: tmpColor.clone(),
        langIndex: pickLang(0.18),
        delay: 0.16 + vv * 0.24,
        partType: 2,
        quadScale: 0.072,
      });
      placed++;
    }
  }

  // ---------------------------------------------------------------------------
  // 3. CALYX / 5 SEPALS (550 instances)
  // ---------------------------------------------------------------------------
  const CALYX_COUNT = 550;
  const sepalCount = 5;
  const perSepal = Math.floor(CALYX_COUNT / sepalCount);

  for (let s = 0; s < sepalCount; s++) {
    const theta = (s / sepalCount) * Math.PI * 2 + 0.35;
    const countForSepal = s === sepalCount - 1 ? CALYX_COUNT - perSepal * 4 : perSepal;
    const sepalParams = {
      p: -1,
      whorl: 4,
      layer: 0.85,
      theta,
      rBase: 0.36,
      yBase: 0.06,
      length: 1.02,
      arcHalf: 0.34,
      budTilt: 0.22,
      bloomTilt: 1.18,
      ruffleSeed: s * 1.4,
    };

    for (let i = 0; i < countForSepal; i++) {
      const v = clamp(Math.pow(rand(), 0.78), 0.04, 0.96);
      const u = (rand() - 0.5) * 1.85;

      const budPos = new THREE.Vector3();
      const budRight = new THREE.Vector3();
      const budUp = new THREE.Vector3();
      evalRosePetalFrame(sepalParams, u, v, 0.0, budPos, budRight, budUp);

      const bloomPos = new THREE.Vector3();
      const bloomRight = new THREE.Vector3();
      const bloomUp = new THREE.Vector3();
      evalRosePetalFrame(sepalParams, u, v, 1.0, bloomPos, bloomRight, bloomUp);

      tmpColor.copy(colDeepGreen).lerp(colMint, 0.25 + 0.55 * v);

      writeInstance({
        scatterPos: makeScatterPos(0.1, 5.6),
        budPos,
        bloomPos,
        budRight,
        budUp,
        bloomRight,
        bloomUp,
        color: tmpColor.clone(),
        langIndex: pickLang(0.18),
        delay: 0.18 + v * 0.20,
        partType: 1,
        quadScale: 0.066 + rand() * 0.014,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 4. CENTER STAMEN / GLOWING EMERALD HEART (450 instances, tucked inside rose heart)
  // ---------------------------------------------------------------------------
  const STAMEN_COUNT = 450;
  for (let i = 0; i < STAMEN_COUNT; i++) {
    const t = i / STAMEN_COUNT;
    const r = 0.03 + 0.26 * Math.sqrt(t);
    const angle = i * GOLDEN_ANGLE;
    const domeY = 0.85 + 0.24 * (1.0 - t) + (rand() - 0.5) * 0.06;

    const budPos = new THREE.Vector3(
      Math.cos(angle) * r * 0.5,
      domeY + 0.18,
      Math.sin(angle) * r * 0.5
    );
    const bloomPos = new THREE.Vector3(
      Math.cos(angle) * r,
      domeY,
      Math.sin(angle) * r
    );

    const normal = new THREE.Vector3(Math.cos(angle) * 0.45, 0.89, Math.sin(angle) * 0.45).normalize();
    const right = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle)).normalize();
    const up = new THREE.Vector3().crossVectors(normal, right).normalize();

    tmpColor.copy(colEmerald).lerp(colStamen, 0.35 + 0.6 * (1.0 - t * 0.6));

    writeInstance({
      scatterPos: makeScatterPos(1.1, 5.8),
      budPos,
      bloomPos,
      budRight: right,
      budUp: up,
      bloomRight: right,
      bloomUp: up,
      color: tmpColor.clone(),
      langIndex: pickLang(0.22),
      delay: 0.16 + t * 0.22,
      partType: 3,
      quadScale: 0.052 + rand() * 0.014,
    });
  }

  // ---------------------------------------------------------------------------
  // 5. 28 POLAR-WRAPPED ROSE PETALS (18,986 instances)
  // ---------------------------------------------------------------------------
  const PETAL_TOTAL = count - idx; // 18,986
  const petalConfigs = createRosePetalConfigs(rand);
  const totalAreaWeight = petalConfigs.reduce((s, c) => s + c.areaWeight, 0);

  let allocated = 0;
  for (let p = 0; p < petalConfigs.length; p++) {
    const cfg = petalConfigs[p];
    if (p === petalConfigs.length - 1) {
      cfg.count = PETAL_TOTAL - allocated;
    } else {
      cfg.count = Math.max(280, Math.round((cfg.areaWeight / totalAreaWeight) * PETAL_TOTAL));
      allocated += cfg.count;
    }
  }

  for (let p = 0; p < petalConfigs.length; p++) {
    const cfg = petalConfigs[p];
    const pCount = cfg.count;

    // Dense rows along v so each petal reads as a continuous sculpted rose surface
    const numRows = Math.max(20, Math.round(Math.sqrt(pCount * 1.15)));
    let placed = 0;

    for (let r = 0; r < numRows && placed < pCount; r++) {
      const vBase = 0.04 + (0.94 * (r + 0.5)) / numRows;
      const sinV = Math.sin(Math.pow(vBase, 0.56) * Math.PI);
      const rowWidthFrac = 0.25 + 0.85 * Math.pow(Math.max(0.08, sinV), 0.54);
      const avgPerRow = pCount / numRows;
      const colsInRow = Math.max(4, Math.round(avgPerRow * (0.45 + 0.72 * rowWidthFrac)));

      for (let c = 0; c < colsInRow && placed < pCount; c++) {
        const uBase =
          colsInRow === 1
            ? 0
            : -0.96 + (1.92 * c) / (colsInRow - 1) + (rand() - 0.5) * 0.032;
        const u = clamp(uBase, -0.99, 0.99);
        const v = clamp(vBase + (rand() - 0.5) * 0.012, 0.02, 0.99);

        const budPos = new THREE.Vector3();
        const budRight = new THREE.Vector3();
        const budUp = new THREE.Vector3();
        evalRosePetalFrame(cfg, u, v, 0.0, budPos, budRight, budUp);

        const bloomPos = new THREE.Vector3();
        const bloomRight = new THREE.Vector3();
        const bloomUp = new THREE.Vector3();
        evalRosePetalFrame(cfg, u, v, 1.0, bloomPos, bloomRight, bloomUp);

        // Rich rose gradient + luminous rim highlight so every rose petal edge stands out
        const edgeDist = Math.abs(u);
        const isRim = v > 0.88 || edgeDist > 0.90;
        const rimFactor = clamp(
          Math.pow(v, 2.5) * 0.65 + Math.pow(edgeDist, 2.8) * 0.45,
          0,
          1
        );
        const coreWarmth = 1.0 - cfg.layer * 0.38;

        tmpColor.copy(colDeepRose);
        tmpColor.lerp(colMidRose, clamp((v - 0.06) * 1.45, 0, 1));
        tmpColor.lerp(colHotPink, clamp((v - 0.24) * 1.25 * coreWarmth + 0.22, 0, 1));
        tmpColor.lerp(colSoftBlush, rimFactor * 0.85);
        if (isRim) {
          tmpColor.lerp(colTipWhite, 0.52 + 0.32 * rand());
        }

        // Strongly feature "I Love You" in English on the hero macro petal & overall
        const langIdx = cfg.isHeroPetal
          ? pickLang(0.45)
          : pickLang(0.24);
        if (langIdx === 0 && v > 0.35) {
          tmpColor.lerp(colTipWhite, 0.38);
        }

        const arrivalDelay = clamp(
          0.08 + cfg.layer * 0.44 + v * 0.14 + rand() * 0.10,
          0,
          0.88
        );

        const quadScale =
          (langIdx === 0 ? 0.078 : 0.068) * (0.92 + rand() * 0.18 + cfg.layer * 0.12);

        writeInstance({
          scatterPos: makeScatterPos(1.5, 6.2),
          budPos,
          bloomPos,
          budRight,
          budUp,
          bloomRight,
          bloomUp,
          color: tmpColor.clone(),
          langIndex: langIdx,
          delay: arrivalDelay,
          partType: 0,
          quadScale,
        });
        placed++;
      }
    }

    while (placed < pCount) {
      const u = (rand() - 0.5) * 1.92;
      const v = 0.06 + rand() * 0.92;

      const budPos = new THREE.Vector3();
      const budRight = new THREE.Vector3();
      const budUp = new THREE.Vector3();
      evalRosePetalFrame(cfg, u, v, 0.0, budPos, budRight, budUp);

      const bloomPos = new THREE.Vector3();
      const bloomRight = new THREE.Vector3();
      const bloomUp = new THREE.Vector3();
      evalRosePetalFrame(cfg, u, v, 1.0, bloomPos, bloomRight, bloomUp);

      const langIdx = cfg.isHeroPetal ? pickLang(0.45) : pickLang(0.24);
      tmpColor.copy(colMidRose).lerp(colSoftBlush, v * 0.72);
      if (langIdx === 0) tmpColor.lerp(colTipWhite, 0.32);

      writeInstance({
        scatterPos: makeScatterPos(1.5, 6.2),
        budPos,
        bloomPos,
        budRight,
        budUp,
        bloomRight,
        bloomUp,
        color: tmpColor.clone(),
        langIndex: langIdx,
        delay: clamp(0.14 + cfg.layer * 0.48 + rand() * 0.18, 0, 0.88),
        partType: 0,
        quadScale: langIdx === 0 ? 0.078 : 0.070,
      });
      placed++;
    }
  }

  return {
    count: idx,
    petalConfigs,
    aScatterPos,
    aBudPos,
    aBloomPos,
    aBudRight,
    aBudUp,
    aBloomRight,
    aBloomUp,
    aColor,
    aMeta,
    aUvRect,
    aSeed,
  };
}

/**
 * Builds a smooth morphing translucent rose-petal backdrop geometry (bud <-> bloom)
 * using the exact same polar-wrapped rose petal surface so each petal has unmistakable
 * 3D rose volume, inner cup shading, and crisp rim separation behind the text phrases.
 */
export function buildPetalBackdropGeometry(petalConfigs) {
  const segU = 28;
  const segV = 28;
  const vertsPerPetal = (segU + 1) * (segV + 1);
  const trisPerPetal = segU * segV * 2;

  const totalVerts = petalConfigs.length * vertsPerPetal;
  const totalIndices = petalConfigs.length * trisPerPetal * 3;

  const positions = new Float32Array(totalVerts * 3); // bud pos
  const aBloomPositions = new Float32Array(totalVerts * 3);
  const aPetalMeta = new Float32Array(totalVerts * 4); // u, v, layer, delay
  const indices = new Uint32Array(totalIndices);

  const tmpBud = new THREE.Vector3();
  const tmpBloom = new THREE.Vector3();

  let vOffset = 0;
  let iOffset = 0;

  for (let p = 0; p < petalConfigs.length; p++) {
    const cfg = petalConfigs[p];
    const baseVertex = vOffset;
    const delay = clamp(0.08 + cfg.layer * 0.44, 0, 0.88);

    for (let iv = 0; iv <= segV; iv++) {
      const v = 0.02 + (0.98 * iv) / segV;
      for (let iu = 0; iu <= segU; iu++) {
        const u = -1.0 + (2.0 * iu) / segU;

        evalRosePetalPoint(cfg, u, v, 0.0, tmpBud);
        evalRosePetalPoint(cfg, u, v, 1.0, tmpBloom);

        const v3 = vOffset * 3;
        const v4 = vOffset * 4;

        positions[v3] = tmpBud.x;
        positions[v3 + 1] = tmpBud.y;
        positions[v3 + 2] = tmpBud.z;

        aBloomPositions[v3] = tmpBloom.x;
        aBloomPositions[v3 + 1] = tmpBloom.y;
        aBloomPositions[v3 + 2] = tmpBloom.z;

        aPetalMeta[v4] = u;
        aPetalMeta[v4 + 1] = v;
        aPetalMeta[v4 + 2] = cfg.layer;
        aPetalMeta[v4 + 3] = delay;

        vOffset++;
      }
    }

    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = baseVertex + iv * (segU + 1) + iu;
        const b = a + 1;
        const c = a + (segU + 1);
        const d = c + 1;

        indices[iOffset++] = a;
        indices[iOffset++] = b;
        indices[iOffset++] = c;

        indices[iOffset++] = b;
        indices[iOffset++] = d;
        indices[iOffset++] = c;
      }
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('aBloomPosition', new THREE.BufferAttribute(aBloomPositions, 3));
  geom.setAttribute('aPetalMeta', new THREE.BufferAttribute(aPetalMeta, 4));
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  return geom;
}
