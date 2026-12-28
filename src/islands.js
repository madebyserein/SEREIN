import * as THREE from '../public/vendor/three.module.js';
import { InstancedBuilder, rand } from './world.js';
import { PALETTE as P, LAYOUT } from './config.js';
import { getVoxelTextures } from './textures.js';

export function buildWorld(scene, opts = {}) {
  const isMobile = !!opts.isMobile;
  const group = new THREE.Group();
  group.name = 'World';
  scene.add(group);

  const builder = new InstancedBuilder(group);
  const add = (color, x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, tex = null, rx = 0, rz = 0) =>
    builder.add(color, x, y, z, sx, sy, sz, ry, tex, rx, rz);
  const box = (color, x, y, z, sx = 1, sy = 1, sz = 1, tex = null) =>
    add(color, x, y, z, sx, sy, sz, 0, tex, 0, 0);
  const rbox = (color, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, tex = null) =>
    add(color, x, y, z, sx, sy, sz, ry, tex, rx, rz);

  const shadows = [];
  const shadow = (x, y, z, sx, sz, a = 0.16) => shadows.push({ x, y, z, sx, sy: 0.05, sz, a });

  // Night-only light cores & halos: invisible by day, luminous at night
  const nightEmissives = [];
  const nightEmit = (color, x, y, z, sx = 0.4, sy = sx, sz = sx, intensity = 1.7) =>
    nightEmissives.push({ color, x, y, z, sx, sy, sz, intensity });
  const nightGlows = [];
  const nightGlow = (x, y, z, s = 1, c = 0xfff2a8, o = 0.10) =>
    nightGlows.push({ x, y, z, s, c, o });
  const nightLampPositions = [];
  const nightMeshes = [];

  // Shared animation arrays
  const floaters = [];
  const markers = {};
  const interactives = [];
  const clouds = [];
  const petals = [];
  const smokeSources = [];
  const rubbles = []; // tiny floating rocks beneath islands

  function rotateXZ(x, z, ry) {
    const c = Math.cos(ry), s = Math.sin(ry);
    return [x * c - z * s, x * s + z * c];
  }

  // ---------- SCULPTED FLOATING ISLAND BASE ----------
  function islandBase(cx, cz, radiusX, radiusZ, topY = 0, options = {}) {
    const {
      grass = P.grassTop, grass2 = P.grassMid, grass3 = P.grassMoss,
      dirt = P.dirt, dirtMid = P.dirtMid, dirtDark = P.dirtDark,
      stone = P.stone, stoneDark = P.stoneDark, stoneDeep = P.stoneDeep,
      pond = false, pondOffset = [-2.2, 1.4], pondR = 2.4, sand = P.sand,
      cutout = null, topJitter = true, hasVines = true,
      skipFlora = (x, z) => false,
    } = options;

    const maxX = Math.ceil(radiusX) + 2;
    const maxZ = Math.ceil(radiusZ) + 2;
    const solid = new Set();

    // First pass: determine solid footprint for crisp rim detection
    for (let x = -maxX; x <= maxX; x++) {
      for (let z = -maxZ; z <= maxZ; z++) {
        const nx = x / radiusX;
        const nz = z / radiusZ;
        const d = Math.hypot(nx, nz);
        const n = (rand((cx + x) * 10.3 + (cz + z) * 3.7) - 0.5) * (topJitter ? 0.22 : 0.08);
        if (d > 1.05 + n) continue;
        if (cutout && cutout(x, z, d)) continue;
        solid.add(`${x},${z}`);
      }
    }

    const isSolid = (x, z) => solid.has(`${x},${z}`);

    for (const key of solid) {
      const [x, z] = key.split(',').map(Number);
      const nx = x / radiusX;
      const nz = z / radiusZ;
      const d = Math.hypot(nx, nz);
      const edge = !isSolid(x + 1, z) || !isSolid(x - 1, z) || !isSolid(x, z + 1) || !isSolid(x, z - 1);

      const pondDist = pond ? Math.hypot(x - pondOffset[0], z - pondOffset[1]) : 99;
      const isPond = pond && pondDist < pondR;
      const isShore = pond && !isPond && pondDist < pondR + 0.95;

      // Tapered, sculpted rocky island belly (deep center spire, crisp stepped rim)
      const taper = Math.pow(Math.max(0, 1.08 - d * 0.92), 1.35);
      const crag = (rand((cx + x) * 4.7 + (cz + z) * 8.1) - 0.5) * 1.4;
      const depth = Math.max(2, Math.round(1.6 + taper * 5.2 + crag));

      for (let k = 1; k <= depth; k++) {
        const yy = topY - k + 0.5;
        let col, tex;
        if (k === 1) {
          col = (x + z) % 2 === 0 ? dirt : dirtMid;
          tex = 'dirt';
        } else if (k === 2) {
          col = rand(x * 3.1 + z * 5.3) > 0.45 ? dirtDark : stone;
          tex = col === stone ? 'stone' : 'dirt';
        } else if (k < depth - 1) {
          col = ((x + z + k) % 3 === 0) ? stone : ((x + z) % 2 === 0 ? stoneDark : stone);
          tex = 'stone';
        } else {
          col = k === depth ? stoneDeep : stoneDark;
          tex = 'stone';
        }
        // Slightly taper bottom cubes inward for sculpted rock facet look
        const shrink = k === depth && depth >= 4 ? 0.88 : (k >= depth - 1 && edge ? 0.92 : 1.0);
        box(col, cx + x, yy, cz + z, shrink, 1.01, shrink, tex);

        // Stalactite tips on deep center columns
        if (k === depth && d < 0.68 && rand(x * 5.2 + z * 9.1 + cx) > 0.58) {
          box(stoneDark, cx + x, yy - 0.85, cz + z, 0.72, 0.85, 0.72, 'stone');
          if (rand(x * 2.1 + z * 4.4 + cz) > 0.42) {
            box(stoneDeep, cx + x, yy - 1.55, cz + z, 0.44, 0.78, 0.44, 'stone');
            if (d < 0.36 && rand(x * 8.1 + z * 3.9) > 0.55) {
              box(stoneDeep, cx + x, yy - 2.1, cz + z, 0.24, 0.55, 0.24, 'stone');
            }
          }
        }
      }

      // Top surface layer
      if (isPond) {
        // Deep bed underneath pond water
        box(P.waterDeep, cx + x, topY + 0.08, cz + z, 1, 0.24, 1, 'voxel');
        // Shimmering translucent water surface
        box(P.water, cx + x, topY + 0.36, cz + z, 1.01, 0.34, 1.01, 'water');
        // Gentle shoreline foam
        if (pondDist > pondR - 0.75 && rand(x * 11.1 + z * 7.7) > 0.52) {
          box(P.foam, cx + x, topY + 0.54, cz + z, 0.46, 0.06, 0.28, 'cloud');
        }
        // Lily pads & occasional pink lotus blossom
        const lr = rand(x * 9.7 + z * 6.3 + cx);
        if (pondDist < pondR - 0.6 && lr > 0.84) {
          box(P.leafMid, cx + x, topY + 0.55, cz + z, 0.56, 0.06, 0.56, 'leaf');
          box(P.leaf, cx + x + 0.06, topY + 0.58, cz + z - 0.05, 0.36, 0.04, 0.34, 'leaf');
          if (lr > 0.925) {
            box(P.blossomA, cx + x, topY + 0.66, cz + z, 0.22, 0.14, 0.22, 'blossom');
            box(P.gold, cx + x, topY + 0.74, cz + z, 0.10, 0.08, 0.10, 'voxel');
          }
        }
      } else if (isShore) {
        const sc = rand(x * 3.9 + z * 7.2) > 0.42 ? sand : P.sandDark;
        box(sc, cx + x, topY + 0.5, cz + z, 1, 1, 1, 'sand');
        // Smooth shore pebbles & reeds
        const sr = rand(x * 6.2 + z * 2.8 + cz);
        if (sr > 0.76) {
          box(P.stoneLight, cx + x + 0.18, topY + 1.06, cz + z - 0.15, 0.32, 0.16, 0.28, 'stone');
        } else if (!isMobile && sr < 0.14 && pondDist > pondR + 0.1) {
          // Pond reeds / cattails
          box(P.leafDark, cx + x - 0.12, topY + 1.38, cz + z, 0.08, 0.78, 0.08, 'leaf');
          box(P.leafMid, cx + x + 0.06, topY + 1.28, cz + z + 0.1, 0.07, 0.58, 0.07, 'leaf');
          box(P.woodDark, cx + x - 0.12, topY + 1.66, cz + z, 0.13, 0.24, 0.13, 'dirt');
        }
      } else {
        // Rich variegated turf palette
        const gr = rand(x * 5.7 + z * 8.3 + cx);
        const gCol = (x + z) % 2 === 0 ? (gr > 0.72 ? P.grassSun : grass) : (gr > 0.5 ? grass2 : grass3);
        const sx = edge ? 1.04 : 1.0;
        box(gCol, cx + x, topY + 0.5, cz + z, sx, 1.0, sx, 'grass');

        // Overhanging turf rim lip + hanging moss/vines on island cliff edge
        if (edge) {
          box(grass2, cx + x, topY + 0.06, cz + z, 1.06, 0.22, 1.06, 'grass');
          if (hasVines && rand(x * 13.7 + z * 11.3 + cx) > 0.62) {
            const vLen = 1 + Math.floor(rand(x * 2.9 + z * 6.7) * 3);
            const vox = !isSolid(x + 1, z) ? 0.54 : (!isSolid(x - 1, z) ? -0.54 : 0);
            const voz = vox === 0 ? (!isSolid(x, z + 1) ? 0.54 : -0.54) : 0;
            for (let v = 0; v < vLen; v++) {
              box(v % 2 === 0 ? P.leaf : P.leafDark, cx + x + vox, topY - 0.2 - v * 0.48, cz + z + voz, 0.20, 0.52, 0.20, 'leaf');
            }
          }
        }

        // Surface flora details (only if not suppressed by structure pads)
        if (!skipFlora(x, z)) {
          const r = rand(x * 17.7 + z * 19.9 + cx * 0.3);
          if (d < 0.94 && r > 0.80) {
            const tuft = (x * 3 + z * 5) % 2 === 0 ? P.grassDark : P.leaf;
            const ox = (rand(x * 2.3 + z * 1.9) - 0.5) * 0.45;
            const oz = (rand(x * 4.1 + z * 3.3) - 0.5) * 0.45;
            const th = 0.22 + rand(x * 9.1 + z * 2.2) * 0.28;
            box(tuft, cx + x + ox, topY + 1.0 + th * 0.5, cz + z + oz, 0.12, th, 0.12, 'leaf');
            if (r > 0.91) {
              box(P.leafLight, cx + x + ox + 0.12, topY + 1.0 + th * 0.35, cz + z + oz - 0.08, 0.10, th * 0.72, 0.10, 'leaf');
            }
          }
          // Multi-petal voxel wildflowers
          if (!isMobile && d < 0.88 && rand(x * 13.3 + z * 15.1 + cz * 0.5) > 0.915) {
            const rr = rand(x * 3.3 + z * 5.1);
            const fc = rr > 0.76 ? P.flowerRed : (rr > 0.54 ? P.flowerYel : (rr > 0.32 ? P.flowerWht : (rr > 0.15 ? P.pink : P.flowerBlu)));
            const fx = cx + x + (rand(x + z * 2) - 0.5) * 0.35;
            const fz = cz + z + (rand(x * 2 - z) - 0.5) * 0.35;
            box(P.leafDark, fx, topY + 1.12, fz, 0.08, 0.24, 0.08, 'leaf');
            box(fc, fx, topY + 1.28, fz, 0.26, 0.16, 0.26, 'blossom');
            box(P.flowerYel, fx, topY + 1.36, fz, 0.10, 0.06, 0.10, 'voxel');
          }
          // Scattered mini pebbles
          if (d < 0.84 && rand(x * 21.1 + z * 8.4) > 0.955) {
            box(P.stoneLight, cx + x + 0.22, topY + 1.04, cz + z - 0.12, 0.24, 0.12, 0.20, 'stone');
          }
        }
      }
    }

    // Orbiting tiny floating rock rubble chips beneath the island underside
    const chipCount = isMobile ? 3 : 6;
    for (let i = 0; i < chipCount; i++) {
      const a = (i / chipCount) * Math.PI * 2 + cx * 0.13;
      const rr = 0.35 + rand(cx + i * 17) * 0.52;
      const rx = cx + Math.cos(a) * radiusX * rr;
      const rz = cz + Math.sin(a) * radiusZ * rr;
      const ry = topY - 4.8 - rand(cz + i * 29) * 2.8;
      const rs = 0.24 + rand(i * 11 + cx) * 0.32;
      rubbles.push({ x: rx, y: ry, z: rz, s: rs, phase: i * 1.1 + cx * 0.2, c: i % 2 === 0 ? P.stoneDark : P.stoneDeep });
    }
  }

  // ---------- RICH SHARED PROPS & FLORA ----------
  function addRock(cx, cz, topY, scale = 1.0, mossy = true) {
    box(P.stoneDark, cx, topY + 1.22 * scale, cz, 0.88 * scale, 0.48 * scale, 0.78 * scale, 'stone');
    box(P.stone, cx - 0.14 * scale, topY + 1.44 * scale, cz + 0.08 * scale, 0.64 * scale, 0.44 * scale, 0.58 * scale, 'stone');
    box(P.stoneLight, cx + 0.38 * scale, topY + 1.14 * scale, cz - 0.18 * scale, 0.48 * scale, 0.32 * scale, 0.44 * scale, 'stone');
    if (mossy) {
      box(P.grassMoss, cx - 0.14 * scale, topY + 1.66 * scale, cz + 0.08 * scale, 0.52 * scale, 0.10 * scale, 0.44 * scale, 'grass');
    }
    shadow(cx + 0.1, topY + 1.02, cz, 1.4 * scale, 1.2 * scale, 0.14);
  }

  function addMushroom(cx, cz, topY, capCol = P.coral) {
    box(P.ivory, cx, topY + 1.16, cz, 0.12, 0.30, 0.12, 'plaster');
    box(capCol, cx, topY + 1.32, cz, 0.34, 0.14, 0.34, 'voxel');
    box(P.white, cx + 0.08, topY + 1.39, cz + 0.06, 0.08, 0.04, 0.08, 'voxel');
    box(P.ivory, cx + 0.24, topY + 1.10, cz + 0.18, 0.09, 0.20, 0.09, 'plaster');
    box(capCol, cx + 0.24, topY + 1.22, cz + 0.18, 0.22, 0.10, 0.22, 'voxel');
  }

  function addTree(cx, cz, topY, trunkH = 3, leafColor = P.leaf, blossom = null) {
    // Flared roots & bark collar
    box(P.trunkDark, cx + 0.34, topY + 1.10, cz + 0.05, 0.34, 0.24, 0.30, 'wood');
    box(P.trunkDark, cx - 0.30, topY + 1.10, cz + 0.18, 0.32, 0.22, 0.28, 'wood');
    box(P.trunkDark, cx + 0.04, topY + 1.12, cz - 0.32, 0.28, 0.26, 0.32, 'wood');
    for (let i = 0; i < trunkH; i++) {
      const lean = i >= 1 ? (i - 0.5) * 0.07 : 0;
      const w = Math.max(0.46, 0.64 - i * 0.05);
      box(i === 0 ? P.trunkDark : P.trunk, cx + lean, topY + 1 + i + 0.5, cz, w, 1.04, w, 'wood');
    }
    // Small branch stubs under canopy
    box(P.trunk, cx + 0.44, topY + trunkH + 0.55, cz, 0.38, 0.22, 0.22, 'wood');
    box(P.trunk, cx - 0.38, topY + trunkH + 0.35, cz - 0.18, 0.30, 0.20, 0.22, 'wood');
    shadow(cx + 0.25, topY + 1.02, cz + 0.15, 2.4, 2.0, 0.16);

    const ly = topY + 1 + trunkH;
    const cMain = blossom || leafColor;
    const cLight = blossom ? P.blossomB : P.leafLight;
    const cDark = blossom ? P.blossomC : P.leafDark;
    const tex = blossom ? 'blossom' : 'leaf';

    // Core dense canopy with 3-tone shading (dark lower, mid core, sunlit top)
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dy = 0; dy <= 1; dy++) {
          if (Math.abs(dx) === 1 && Math.abs(dz) === 1 && dy === 1) continue;
          const col = dy === 0 ? ((dx + dz) % 2 === 0 ? cMain : cDark) : ((dx + dz) % 2 === 0 ? cLight : cMain);
          box(col, cx + dx * 0.92, ly + dy + 0.48, cz + dz * 0.92, 1.02, 0.96, 1.02, tex);
        }
      }
    }
    // Sculpted crown puffs
    box(cLight, cx + 0.15, ly + 2.38, cz - 0.08, 1.35, 0.85, 1.25, tex);
    box(cLight, cx - 0.45, ly + 2.05, cz + 0.35, 0.85, 0.72, 0.85, tex);
    // Asymmetric overhanging side lobes
    [
      [1.48, 0.2, 0.15, 0.95, 0.82, 0.95, cMain],
      [-1.45, 0.05, -0.1, 0.92, 0.78, 0.92, cDark],
      [0.12, 0.15, 1.48, 0.92, 0.80, 0.88, cLight],
      [-0.1, 0.0, -1.45, 0.92, 0.76, 0.88, cDark],
      [1.15, 0.82, 1.05, 0.78, 0.72, 0.78, cLight],
      [-1.08, 0.75, -1.05, 0.76, 0.68, 0.76, cMain],
    ].forEach(([dx, dy, dz, sx, sy, sz, col]) => {
      box(col, cx + dx, ly + 0.45 + dy, cz + dz, sx, sy, sz, tex);
    });

    // Hanging blossoms or vine tips + fallen petals around cherry trees
    if (blossom) {
      [[-1.38, -0.52, 0.72], [1.32, -0.58, -0.58], [0.22, -0.68, 1.38], [-0.55, -0.45, -1.32]].forEach(([dx, dy, dz], i) => {
        box([P.blossomA, P.blossomB, P.blossomC, P.pink][i % 4], cx + dx, ly + dy, cz + dz, 0.32, 0.48, 0.32, 'blossom');
      });
      if (!isMobile) {
        for (let i = 0; i < 4; i++) {
          const a = i * 1.6 + cx;
          const rr = 1.0 + rand(i * 13 + cz) * 0.85;
          box(i % 2 === 0 ? P.blossomB : P.blossomA, cx + Math.cos(a) * rr, topY + 1.03, cz + Math.sin(a) * rr, 0.18, 0.04, 0.18, 'blossom');
        }
      }
    }
  }

  function addCherry(cx, cz, topY, h = 3, variant = 0) {
    const cols = [P.blossomA, P.blossomB, P.blossomC];
    addTree(cx, cz, topY, h, P.leaf, cols[variant % 3]);
  }

  function addPine(cx, cz, topY, h = 3) {
    box(P.trunkDark, cx + 0.28, topY + 1.10, cz + 0.08, 0.28, 0.22, 0.26, 'wood');
    box(P.trunkDark, cx - 0.24, topY + 1.10, cz - 0.14, 0.24, 0.20, 0.26, 'wood');
    for (let i = 0; i < h; i++) {
      box(i === 0 ? P.trunkDark : P.trunk, cx, topY + 1 + i + 0.5, cz, 0.54, 1.02, 0.54, 'wood');
    }
    shadow(cx + 0.2, topY + 1.02, cz + 0.15, 2.0, 1.8, 0.16);
    const ly = topY + 0.9 + h;
    // 4 graduated flared conifer tiers
    const tiers = [
      { y: 0.0, r: 1.55, sy: 0.72, c: P.leafDark },
      { y: 0.88, r: 1.25, sy: 0.72, c: P.leafMid },
      { y: 1.72, r: 0.92, sy: 0.72, c: P.leaf },
      { y: 2.50, r: 0.56, sy: 0.76, c: P.leafLight },
    ];
    tiers.forEach((t, ti) => {
      box(t.c, cx, ly + t.y, cz, t.r * 1.4, t.sy, t.r * 1.4, 'leaf');
      box(ti % 2 === 0 ? P.leafMid : t.c, cx, ly + t.y + 0.02, cz, t.r * 1.85, t.sy * 0.62, t.r * 0.82, 'leaf');
      box(ti % 2 === 0 ? P.leafMid : t.c, cx, ly + t.y + 0.02, cz, t.r * 0.82, t.sy * 0.62, t.r * 1.85, 'leaf');
    });
    box(P.leafLight, cx, ly + 3.12, cz, 0.34, 0.68, 0.34, 'leaf');
  }

  function addBush(cx, cz, topY, col = P.leaf, berries = false) {
    box(col, cx, topY + 1.32, cz, 0.96, 0.82, 0.96, 'leaf');
    box(col === P.leaf ? P.leafDark : P.leafMid, cx + 0.52, topY + 1.18, cz + 0.14, 0.66, 0.62, 0.66, 'leaf');
    box(P.leafDark, cx - 0.44, topY + 1.14, cz - 0.32, 0.58, 0.56, 0.58, 'leaf');
    box(P.leafLight, cx + 0.08, topY + 1.72, cz - 0.06, 0.52, 0.34, 0.52, 'leaf');
    if (berries) {
      box(P.flowerRed, cx + 0.34, topY + 1.45, cz + 0.46, 0.14, 0.14, 0.14, 'voxel');
      box(P.flowerRed, cx - 0.28, topY + 1.38, cz + 0.42, 0.12, 0.12, 0.12, 'voxel');
      box(P.blossomA, cx + 0.18, topY + 1.78, cz + 0.18, 0.12, 0.12, 0.12, 'blossom');
    }
    shadow(cx + 0.1, topY + 1.02, cz, 1.35, 1.15, 0.14);
  }

  function addLamp(cx, cz, topY) {
    // Stone plinth base + dark post + bracket arm + framed lantern
    box(P.stoneDark, cx, topY + 1.12, cz, 0.58, 0.24, 0.58, 'stone');
    box(P.stone, cx, topY + 1.30, cz, 0.42, 0.16, 0.42, 'stone');
    box(P.woodDark, cx, topY + 2.62, cz, 0.18, 2.55, 0.18, 'wood');
    box(P.brass, cx, topY + 1.72, cz, 0.26, 0.10, 0.26, 'metal');
    // Lantern cap & base collar
    box(P.charcoal, cx, topY + 3.92, cz, 0.72, 0.12, 0.72, 'metal');
    box(P.charcoal, cx, topY + 4.62, cz, 0.76, 0.14, 0.76, 'metal');
    box(P.charcoal, cx, topY + 4.76, cz, 0.46, 0.14, 0.46, 'metal');
    box(P.brass, cx, topY + 4.90, cz, 0.16, 0.16, 0.16, 'metal');
    // Corner mullions
    [[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28]].forEach(([dx, dz]) => {
      box(P.brass, cx + dx, topY + 4.27, cz + dz, 0.08, 0.62, 0.08, 'metal');
    });
    // Frosted glass core by day
    box(P.lampOff, cx, topY + 4.27, cz, 0.48, 0.56, 0.48, 'glass');
    // Night-only HDR emissive core & warm halo
    nightEmit(0xffdf9a, cx, topY + 4.27, cz, 0.44, 0.52, 0.44, 3.3);
    nightGlow(cx, topY + 4.27, cz, 1.55, 0xffe2a0, 0.24);
    nightLampPositions.push({ x: cx, y: topY + 4.27, z: cz });
    shadow(cx, topY + 1.02, cz, 1.05, 1.05, 0.16);
  }

  function addToroLantern(cx, cz, topY) {
    box(P.stoneDark, cx, topY + 1.12, cz, 0.72, 0.22, 0.72, 'stone');
    box(P.stone, cx, topY + 1.52, cz, 0.34, 0.62, 0.34, 'stone');
    box(P.stoneDark, cx, topY + 1.90, cz, 0.68, 0.16, 0.68, 'stone');
    box(P.lampOff, cx, topY + 2.18, cz, 0.38, 0.38, 0.38, 'glass');
    box(P.stoneDark, cx, topY + 2.48, cz, 0.90, 0.16, 0.90, 'stone');
    box(P.stoneLight, cx, topY + 2.64, cz, 0.54, 0.16, 0.54, 'stone');
    box(P.stone, cx, topY + 2.80, cz, 0.20, 0.16, 0.20, 'stone');
    nightEmit(0xffdca0, cx, topY + 2.18, cz, 0.34, 0.34, 0.34, 3.0);
    nightGlow(cx, topY + 2.18, cz, 1.25, 0xffdca0, 0.22);
    nightLampPositions.push({ x: cx, y: topY + 2.18, z: cz });
    shadow(cx, topY + 1.02, cz, 1.1, 1.1, 0.16);
  }

  function addBench(cx, cz, topY, ry = 0) {
    const rot = (dx, dz) => rotateXZ(dx, dz, ry);
    const p = (dx, dy, dz, sx, sy, sz, c = P.wood, tex = 'wood') => {
      const r = rot(dx, dz);
      rbox(c, cx + r[0], topY + dy, cz + r[1], sx, sy, sz, 0, ry, 0, tex);
    };
    // Cast-iron legs & armrests
    [-0.58, 0.58].forEach((lx) => {
      p(lx, 1.24, -0.28, 0.12, 0.48, 0.12, P.charcoal, 'metal');
      p(lx, 1.24, 0.28, 0.12, 0.48, 0.12, P.charcoal, 'metal');
      p(lx, 1.66, 0.0, 0.12, 0.10, 0.72, P.charcoal, 'metal');
    });
    // Slatted seat planks
    p(0, 1.48, 0.16, 1.48, 0.10, 0.28, P.woodLight);
    p(0, 1.48, -0.14, 1.48, 0.10, 0.28, P.wood);
    // Backrest posts & dual slats
    [-0.58, 0.58].forEach((lx) => p(lx, 1.84, -0.32, 0.12, 0.74, 0.10, P.charcoal, 'metal'));
    p(0, 1.82, -0.32, 1.48, 0.18, 0.10, P.wood);
    p(0, 2.08, -0.32, 1.48, 0.18, 0.10, P.woodLight);
    shadow(cx, topY + 1.02, cz, 1.85, 1.2, 0.15);
  }

  function addFenceRun(x0, z0, x1, z1, topY, posts = 4) {
    for (let i = 0; i < posts; i++) {
      const t = posts === 1 ? 0 : i / (posts - 1);
      const px = x0 + (x1 - x0) * t;
      const pz = z0 + (z1 - z0) * t;
      box(P.woodDark, px, topY + 1.40, pz, 0.18, 0.80, 0.18, 'wood');
      box(P.woodLight, px, topY + 1.84, pz, 0.22, 0.08, 0.22, 'wood');
    }
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    rbox(P.wood, (x0 + x1) * 0.5, topY + 1.62, (z0 + z1) * 0.5, 0.09, 0.11, len, 0, yaw, 0, 'wood');
    rbox(P.wood, (x0 + x1) * 0.5, topY + 1.32, (z0 + z1) * 0.5, 0.09, 0.11, len, 0, yaw, 0, 'wood');
  }

  function addCrate(cx, cz, topY, color = P.coral) {
    box(color, cx, topY + 1.42, cz, 0.82, 0.82, 0.82, 'wood');
    box(P.woodDark, cx, topY + 1.42, cz, 0.88, 0.12, 0.88, 'wood');
    box(P.woodDark, cx, topY + 1.80, cz, 0.86, 0.08, 0.86, 'wood');
    box(P.woodDark, cx, topY + 1.06, cz, 0.86, 0.08, 0.86, 'wood');
  }

  function addBarrel(cx, cz, topY) {
    box(P.trunk, cx, topY + 1.42, cz, 0.66, 0.82, 0.66, 'wood');
    box(P.charcoal, cx, topY + 1.66, cz, 0.72, 0.10, 0.72, 'metal');
    box(P.charcoal, cx, topY + 1.18, cz, 0.72, 0.10, 0.72, 'metal');
    box(P.woodLight, cx, topY + 1.84, cz, 0.58, 0.06, 0.58, 'wood');
  }

  function addSign(cx, cz, topY, color = P.lime) {
    box(P.stoneDark, cx, topY + 1.12, cz, 0.44, 0.22, 0.44, 'stone');
    box(P.woodDark, cx, topY + 2.08, cz, 0.18, 1.86, 0.18, 'wood');
    box(P.wood, cx, topY + 2.75, cz, 1.42, 0.78, 0.16, 'wood');
    box(color, cx, topY + 2.75, cz + 0.06, 1.24, 0.58, 0.10, 'voxel');
    box(P.woodLight, cx, topY + 3.06, cz, 0.28, 0.16, 0.24, 'wood');
    shadow(cx, topY + 1.02, cz, 1.0, 0.9, 0.14);
  }

  function addCottage(cx, cz, topY, small = false, roofMain = P.roof, roofSub = P.roofDark) {
    const w = small ? 1.8 : 2.5;
    const d = small ? 1.8 : 2.3;
    const h = small ? 1.9 : 2.2;
    // Stone foundation plinth
    box(P.stoneDark, cx, topY + 1.16, cz, w + 0.28, 0.34, d + 0.28, 'stone');
    // Warm plaster body
    box(P.wall, cx, topY + 1.32 + h * 0.5, cz, w, h, d, 'plaster');
    // Half-timbered corner posts & horizontal belt beam
    [-w / 2, w / 2].forEach((ox) => {
      [-d / 2, d / 2].forEach((oz) => {
        box(P.woodDark, cx + ox, topY + 1.32 + h * 0.5, cz + oz, 0.20, h + 0.06, 0.20, 'wood');
      });
    });
    box(P.wood, cx, topY + 1.32 + h * 0.55, cz, w + 0.12, 0.14, d + 0.12, 'wood');
    box(P.woodDark, cx, topY + 1.32 + h, cz, w + 0.18, 0.14, d + 0.18, 'wood');

    // Recessed door with porch overhang & stone step
    const fz = cz + d / 2;
    box(P.stone, cx, topY + 1.08, fz + 0.36, 0.96, 0.18, 0.52, 'stone');
    box(P.woodDark, cx, topY + 1.68, fz + 0.04, 0.62, 1.05, 0.14, 'wood');
    box(P.wood, cx, topY + 1.68, fz + 0.08, 0.48, 0.92, 0.10, 'wood');
    box(P.brass, cx + 0.14, topY + 1.66, fz + 0.14, 0.08, 0.08, 0.08, 'metal');
    // Little porch canopy
    box(roofSub, cx, topY + 2.38, fz + 0.32, 0.96, 0.16, 0.58, 'roof');

    // Framed paned windows with shutters & flower boxes on sides + front
    const winY = topY + 1.32 + h * 0.62;
    [[-w / 2 - 0.02, 0, true], [w / 2 + 0.02, 0, true]].forEach(([ox, oz]) => {
      box(P.woodDark, cx + ox, winY, cz + oz, 0.14, 0.62, 0.62, 'wood');
      box(P.cyan, cx + ox + (ox > 0 ? 0.03 : -0.03), winY, cz + oz, 0.10, 0.48, 0.48, 'glass');
      box(P.ivory, cx + ox + (ox > 0 ? 0.05 : -0.05), winY, cz + oz, 0.08, 0.06, 0.50, 'plaster');
      // Window flower box
      box(P.wood, cx + ox + (ox > 0 ? 0.16 : -0.16), winY - 0.36, cz + oz, 0.24, 0.18, 0.64, 'wood');
      box(P.leaf, cx + ox + (ox > 0 ? 0.16 : -0.16), winY - 0.22, cz + oz, 0.20, 0.16, 0.56, 'leaf');
      box(P.flowerRed, cx + ox + (ox > 0 ? 0.18 : -0.18), winY - 0.14, cz + oz - 0.14, 0.12, 0.12, 0.12, 'blossom');
      box(P.flowerYel, cx + ox + (ox > 0 ? 0.18 : -0.18), winY - 0.14, cz + oz + 0.14, 0.12, 0.12, 0.12, 'blossom');
      // Night glow window pane
      nightEmit(0xffe09a, cx + ox + (ox > 0 ? 0.06 : -0.06), winY, cz + oz, 0.09, 0.44, 0.44, 2.3);
    });

    // Stepped pitched gable roof with ridge beam & overhanging eaves
    const ry0 = topY + 1.38 + h;
    const steps = small ? 3 : 4;
    for (let s = 0; s < steps; s++) {
      const rw = (w + 0.72) - s * (small ? 0.58 : 0.64);
      const col = s % 2 === 0 ? roofMain : roofSub;
      box(col, cx, ry0 + 0.16 + s * 0.36, cz, Math.max(0.45, rw), 0.38, d + 0.68, 'roof');
    }
    // Gable end fill triangles + ridge beam
    box(P.woodDark, cx, ry0 + 0.16 + steps * 0.36, cz, 0.32, 0.20, d + 0.80, 'wood');
    box(P.brass, cx, ry0 + 0.30 + steps * 0.36, cz + d / 2 + 0.32, 0.18, 0.24, 0.18, 'metal');

    // Stone chimney + cap + animated rising voxel smoke
    const chx = cx + w * 0.30;
    const chz = cz - d * 0.20;
    const chTop = ry0 + steps * 0.36 + 0.65;
    box(P.stone, chx, ry0 + steps * 0.26, chz, 0.52, 1.35, 0.52, 'stone');
    box(P.stoneDark, chx, chTop, chz, 0.68, 0.18, 0.68, 'stone');
    smokeSources.push({ x: chx, y: chTop + 0.24, z: chz });

    // Warm night glow outside cottage side window (aligned with actual lit pane!)
    nightGlow(cx + w / 2 + 0.25, winY, cz, small ? 1.45 : 1.75, 0xffe4a0, 0.34);
    nightGlow(cx - w / 2 - 0.25, winY, cz, small ? 1.45 : 1.75, 0xffe4a0, 0.34);
    shadow(cx + 0.2, topY + 1.02, cz + 0.2, w + 1.9, d + 1.8, 0.20);
  }

  // ---------- ISLAND 01: ENTRY ----------
  function buildEntry() {
    const [cx, cy, cz] = LAYOUT[0].pos;
    islandBase(cx, cz, 5.8, 5.2, cy, {
      grass: P.grassTop, grass2: P.grassMid,
      skipFlora: (x, z) => (Math.abs(x) <= 2.4 && z >= -1.8 && z <= 4.5),
    });

    // Sculpted cobblestone welcome plaza & stepped border curb
    for (let x = -1.5; x <= 1.5; x += 1) {
      for (let z = -1.2; z <= 1.6; z += 1) {
        const col = ((Math.round(x) + Math.round(z)) % 2 === 0) ? P.sand : P.wallShade;
        box(col, cx + x, cy + 1.03, cz + z + 0.2, 0.96, 0.18, 0.96, 'stone');
      }
    }
    // Stepping stone path leading forward & toward bridge 1
    [[0, 2.5], [0.4, 3.4], [2.6, 0.3], [3.6, -0.3], [4.5, -0.8]].forEach(([px, pz], i) => {
      box(i % 2 === 0 ? P.stoneLight : P.sand, cx + px, cy + 1.03, cz + pz, 0.82, 0.16, 0.78, 'stone');
    });

    // Grand sculpted SEREIN welcome archway
    [-1.8, 1.8].forEach((ox) => {
      box(P.stoneDark, cx + ox, cy + 1.24, cz - 1.35, 0.92, 0.48, 0.92, 'stone');
      box(P.wall, cx + ox, cy + 2.28, cz - 1.35, 0.68, 1.68, 0.68, 'plaster');
      box(P.woodDark, cx + ox, cy + 2.28, cz - 1.35, 0.74, 0.14, 0.74, 'wood');
      box(P.stoneLight, cx + ox, cy + 3.22, cz - 1.35, 0.88, 0.24, 0.88, 'stone');
      // Hanging welcome lantern on each arch post
      box(P.charcoal, cx + ox, cy + 2.75, cz - 0.88, 0.12, 0.12, 0.42, 'metal');
      box(P.lampOff, cx + ox, cy + 2.54, cz - 0.72, 0.26, 0.32, 0.26, 'glass');
      nightEmit(0xffe09a, cx + ox, cy + 2.54, cz - 0.72, 0.22, 0.28, 0.22, 3.0);
      nightGlow(cx + ox, cy + 2.54, cz - 0.72, 1.0, 0xffe2a0, 0.20);
      nightLampPositions.push({ x: cx + ox, y: cy + 2.54, z: cz - 0.72 });
    });
    // Multi-tier lintel beam with lime & cobalt accent trim
    box(P.cobaltPanel, cx, cy + 3.48, cz - 1.35, 4.65, 0.38, 0.86, 'metal');
    box(P.lime, cx, cy + 3.78, cz - 1.35, 4.25, 0.34, 0.72, 'voxel');
    box(P.ivory, cx, cy + 4.10, cz - 1.35, 2.55, 0.30, 0.56, 'plaster');
    box(P.lime, cx, cy + 4.38, cz - 1.35, 0.60, 0.30, 0.42, 'voxel');
    nightEmit(P.lime, cx, cy + 3.78, cz - 0.96, 2.6, 0.16, 0.08, 1.9);

    // Low timber fence framing rear edge
    addFenceRun(cx - 4.0, cz - 3.0, cx - 2.3, cz - 2.8, cy, 3);
    addFenceRun(cx + 2.3, cz - 2.8, cx + 4.0, cz - 2.6, cy, 3);

    // Lush framing flora
    addCherry(cx - 3.9, cz - 2.2, cy, 3, 0);
    addCherry(cx + 3.8, cz - 2.4, cy, 2, 2);
    addPine(cx - 4.2, cz + 2.3, cy, 3);
    addPine(cx + 4.2, cz + 2.2, cy, 2);
    addBush(cx - 2.7, cz - 2.0, cy, P.leaf, true);
    addBush(cx + 2.8, cz - 2.0, cy, P.leafDark, true);
    addBush(cx - 2.9, cz + 2.8, cy, P.leafDark);
    addBush(cx + 2.9, cz + 1.9, cy, P.leaf);

    // Rocks, mushrooms, bench, directional sign & lamp
    addRock(cx - 3.3, cz + 0.4, cy, 0.95, true);
    addRock(cx + 3.4, cz - 0.4, cy, 0.85, true);
    addMushroom(cx - 2.2, cz + 1.8, cy, P.coral);
    addMushroom(cx + 2.3, cz + 2.9, cy, P.pink);
    addBench(cx - 2.1, cz + 0.3, cy, Math.PI * 0.42);
    addSign(cx + 2.8, cz - 3.2, cy, P.lime);
    addLamp(cx - 2.2, cz + 2.6, cy);

    // Floating accent cubes
    floaters.push({ x: cx - 3.0, y: cy + 4.0, z: cz + 1.5, c: P.lime, s: 0.50, phase: 0.2, amp: 0.28 });
    floaters.push({ x: cx + 3.2, y: cy + 3.6, z: cz - 0.6, c: P.ivory, s: 0.42, phase: 1.4, amp: 0.24 });
    floaters.push({ x: cx + 0.3, y: cy + 5.1, z: cz - 1.35, c: P.cyan, s: 0.36, phase: 2.2, amp: 0.22 });

    markers.entry = { x: cx + 0.2, y: cy + 1.62, z: cz + 0.9 };
  }

  // ---------- ISLAND 02: HERO GARDEN ----------
  function buildHero() {
    const [cx, cy, cz] = LAYOUT[1].pos;
    const pondOff = [-2.6, 1.8];
    islandBase(cx, cz, 8.4, 7.6, cy, {
      pond: true, pondOffset: pondOff, pondR: 2.55,
      skipFlora: (x, z) => (x < -1.8 && z < -1.4) || (x > 0 && x < 5.2 && z > -3.5 && z < 2.2),
    });

    // Dramatic stepped basalt waterfall mountain at back-left
    const mx = cx - 4.4;
    const mz = cz - 4.2;
    for (let x = -2; x <= 2; x++) {
      for (let z = -2; z <= 2; z++) {
        const d = Math.abs(x) + Math.abs(z);
        if (d > 3) continue;
        const h = d === 0 ? 5 : (d === 1 ? 4 : (d === 2 ? 2 : 1));
        for (let y = 0; y < h; y++) {
          const isTop = y === h - 1;
          const col = isTop ? (d <= 1 ? P.grassTop : P.grassMoss) : ((x + z + y) % 2 === 0 ? P.stone : P.stoneDark);
          box(col, mx + x, cy + 1.0 + y, mz + z, 1.02, 1.02, 1.02, isTop ? 'grass' : 'stone');
        }
      }
    }
    // Mountain crag shoulders & mossy ledges
    box(P.stoneDeep, mx - 2.2, cy + 1.7, mz + 1.2, 0.95, 1.6, 0.95, 'stone');
    box(P.stoneDark, mx + 2.2, cy + 1.4, mz + 1.0, 0.85, 1.15, 0.85, 'stone');
    box(P.grassMoss, mx - 2.2, cy + 2.55, mz + 1.2, 0.98, 0.18, 0.98, 'grass');
    addBush(mx + 1.5, mz - 0.6, cy + 3.0, P.leafDark, true);
    addBush(mx - 1.5, mz - 1.2, cy + 3.0, P.leaf);
    addCherry(mx + 0.1, mz - 1.3, cy + 4.4, 2, 1);

    // Upper spring pool & foaming rocky lip
    box(P.water, mx + 0.3, cy + 4.68, mz + 1.1, 1.6, 0.30, 1.0, 'water');
    box(P.foam, mx + 0.3, cy + 4.86, mz + 1.35, 1.2, 0.10, 0.42, 'cloud');
    box(P.stone, mx - 0.78, cy + 4.5, mz + 1.4, 0.78, 0.85, 0.78, 'stone');
    box(P.stoneDark, mx + 1.42, cy + 4.4, mz + 1.35, 0.78, 0.78, 0.78, 'stone');

    // Cascading translucent waterfall ribbons pouring cleanly to the pond
    for (let i = 0; i < 6; i++) {
      const wy = cy + 4.05 - i * 0.68;
      box(P.water, mx + 0.3, wy, mz + 2.02, 1.32, 0.74, 0.62, 'water');
      if (i % 2 === 0) box(P.foam, mx + 0.35, wy + 0.16, mz + 2.28, 0.95, 0.18, 0.22, 'cloud');
    }
    // Lower cascade channel feeding straight into pond
    box(P.water, mx + 0.5, cy + 0.72, mz + 2.75, 1.45, 0.28, 1.1, 'water');
    box(P.water, mx + 0.8, cy + 0.48, mz + 3.65, 1.55, 0.28, 1.2, 'water');
    box(P.foam, mx + 0.3, cy + 0.92, mz + 2.42, 1.35, 0.18, 0.65, 'cloud');
    addRock(mx - 0.85, mz + 2.65, cy, 0.88, true);
    addRock(mx + 1.65, mz + 2.65, cy, 0.82, true);

    // Mini wooden pier jutting out over the lily-pad pond
    for (let i = 0; i < 3; i++) {
      box(i % 2 === 0 ? P.wood : P.woodLight, cx - 0.3 - i * 0.65, cy + 0.82, cz + 2.6, 0.62, 0.16, 1.55, 'wood');
    }
    box(P.woodDark, cx - 1.7, cy + 0.82, cz + 1.95, 0.18, 1.15, 0.18, 'wood');
    box(P.woodDark, cx - 1.7, cy + 0.82, cz + 3.25, 0.18, 1.15, 0.18, 'wood');
    box(P.brass, cx - 1.7, cy + 1.42, cz + 1.95, 0.22, 0.10, 0.22, 'metal');

    // Half-timbered cozy cottages (zero overlap, clean spacing!)
    addCottage(cx + 2.4, cz - 2.3, cy, false, P.roof, P.roofDark);
    addCottage(cx + 4.8, cz + 0.9, cy, true, P.roofLight, P.roof);
    addCottage(cx - 0.4, cz - 4.0, cy, true, P.roofSlate, P.stoneDeep);

    // Cobblestone winding path connecting bridge & cottages
    [[0.4, 1.2], [1.4, 0.9], [2.4, 0.3], [3.3, 0.6], [3.9, 1.5], [1.5, 2.2], [2.5, 2.8], [-1.1, 0.0], [5.8, -0.4], [6.6, -0.2]].forEach(([px, pz], i) => {
      box(i % 2 === 0 ? P.sand : P.stoneLight, cx + px, cy + 1.03, cz + pz, 0.90, 0.16, 0.86, 'stone');
    });

    // Cherry orchard (repositioned cleanly off mountain!)
    addCherry(cx - 6.6, cz - 1.2, cy, 2, 1);
    addCherry(cx - 6.0, cz + 3.4, cy, 2, 2);
    addCherry(cx - 3.6, cz + 5.6, cy, 2, 0);
    addCherry(cx + 2.8, cz - 5.6, cy, 3, 2);
    addCherry(cx + 5.6, cz - 3.4, cy, 2, 0);
    addPine(cx + 6.4, cz + 2.6, cy, 3);
    addFenceRun(cx + 0.8, cz + 4.6, cx + 3.8, cz + 4.2, cy, 4);

    // Flagpole with waving lime SEREIN pennant
    box(P.stoneDark, cx + 5.2, cy + 1.12, cz - 1.5, 0.50, 0.24, 0.50, 'stone');
    box(P.woodDark, cx + 5.2, cy + 2.55, cz - 1.5, 0.16, 2.8, 0.16, 'wood');
    box(P.lime, cx + 5.85, cy + 3.55, cz - 1.5, 1.15, 0.68, 0.10, 'voxel');
    box(P.brass, cx + 5.2, cy + 4.02, cz - 1.5, 0.20, 0.20, 0.20, 'metal');

    // Garden details
    addBench(cx + 0.9, cz + 3.6, cy, 0.18);
    addLamp(cx + 5.6, cz + 3.0, cy);
    addLamp(cx - 0.6, cz - 0.7, cy);
    addMushroom(cx - 4.4, cz + 4.3, cy, P.coral);

    floaters.push({ x: cx - 7.4, y: cy + 4.0, z: cz + 4.4, c: P.lime, s: 0.45, phase: 0.6, amp: 0.25 });
    floaters.push({ x: cx + 7.4, y: cy + 3.6, z: cz - 2.6, c: P.blossomB, s: 0.42, phase: 1.8, amp: 0.22 });
    floaters.push({ x: cx + 1.2, y: cy + 4.8, z: cz + 6.0, c: P.cyan, s: 0.35, phase: 2.8, amp: 0.20 });

    markers.hero = { x: cx + 1.5, y: cy + 1.62, z: cz + 2.2 };
  }

  // ---------- ISLAND 03: STUDIO ----------
  function buildStudio() {
    const [cx, cy, cz] = LAYOUT[2].pos;
    islandBase(cx, cz, 7.0, 6.4, cy, {
      grass: P.grassMid, grass2: P.grassDark,
      skipFlora: (x, z) => x >= -3.5 && x <= 3.5 && z >= -3.0 && z <= 3.0,
    });

    // Paved courtyard terrace apron
    for (let x = -3; x <= 3; x++) {
      for (let z = -2; z <= 3; z++) {
        box((x + z) % 2 === 0 ? P.stoneLight : P.stone, cx + x, cy + 1.03, cz + z, 0.98, 0.16, 0.98, 'stone');
      }
    }

    // Two-story modern architectural voxel studio
    // Foundation plinth
    box(P.stoneDark, cx, cy + 1.22, cz - 0.5, 5.6, 0.42, 4.4, 'stone');
    // Ground floor warm shell with recessed glass curtain wall on front
    box(P.wall, cx, cy + 2.38, cz - 1.1, 5.2, 2.0, 2.8, 'plaster');
    // Side walls flanking curtain wall
    box(P.wall, cx - 2.15, cy + 2.38, cz + 0.8, 0.90, 2.0, 1.2, 'plaster');
    box(P.wall, cx + 2.15, cy + 2.38, cz + 0.8, 0.90, 2.0, 1.2, 'plaster');
    // Visible warm interior backdrop glow & shelving inside glass
    box(P.wallWarm, cx, cy + 2.38, cz + 0.35, 3.3, 1.8, 0.25, 'plaster');
    box(P.wood, cx - 0.9, cy + 2.0, cz + 0.52, 0.95, 0.12, 0.30, 'wood');
    box(P.coral, cx - 1.1, cy + 2.22, cz + 0.52, 0.25, 0.32, 0.22, 'voxel');
    box(P.cyan, cx - 0.72, cy + 2.28, cz + 0.52, 0.22, 0.42, 0.22, 'voxel');
    // Glass curtain wall + dark steel mullions
    box(P.cyan, cx, cy + 2.42, cz + 1.18, 3.4, 1.85, 0.12, 'glass');
    nightEmit(0xffe7ad, cx, cy + 2.42, cz + 1.16, 3.15, 1.65, 0.08, 1.9);
    [-1.7, -0.58, 0.58, 1.7].forEach((mx) => box(P.charcoal, cx + mx, cy + 2.42, cz + 1.24, 0.12, 1.92, 0.16, 'metal'));
    box(P.charcoal, cx, cy + 2.65, cz + 1.24, 3.55, 0.10, 0.16, 'metal');
    // Entrance double door
    box(P.woodDark, cx, cy + 1.96, cz + 1.28, 0.96, 1.24, 0.14, 'wood');
    box(P.brass, cx - 0.12, cy + 1.92, cz + 1.38, 0.08, 0.34, 0.06, 'metal');
    box(P.brass, cx + 0.12, cy + 1.92, cz + 1.38, 0.08, 0.34, 0.06, 'metal');

    // Cantilevered mid-floor slab & lime signature fascia
    box(P.cobaltPanel, cx, cy + 3.52, cz - 0.15, 6.0, 0.38, 4.9, 'metal');
    box(P.lime, cx, cy + 3.74, cz + 2.26, 5.4, 0.22, 0.14, 'voxel');
    nightEmit(P.lime, cx, cy + 3.74, cz + 2.34, 3.8, 0.10, 0.06, 1.7);

    // Upper floor studio loft (offset architectural massing)
    box(P.ivory, cx - 0.55, cy + 4.46, cz - 0.85, 4.0, 1.52, 3.1, 'plaster');
    box(P.charcoal, cx - 0.55, cy + 5.32, cz - 0.85, 4.35, 0.24, 3.45, 'metal');
    // Upper studio window strip
    box(P.cyan, cx - 0.55, cy + 4.52, cz + 0.72, 2.8, 0.76, 0.10, 'glass');
    nightEmit(0xffdf9a, cx - 0.55, cy + 4.52, cz + 0.70, 2.6, 0.65, 0.08, 1.8);
    // Rooftop skylight dome
    box(P.charcoal, cx - 0.55, cy + 5.52, cz - 0.85, 1.85, 0.20, 1.45, 'metal');
    box(P.cyan, cx - 0.55, cy + 5.66, cz - 0.85, 1.55, 0.16, 1.15, 'glass');
    // Rooftop terrace glass parapet & planter on right deck
    box(P.ivory, cx + 2.75, cy + 4.02, cz - 0.15, 0.14, 0.62, 4.6, 'plaster');
    box(P.ivory, cx + 1.9, cy + 4.02, cz + 2.12, 1.7, 0.62, 0.14, 'plaster');
    box(P.wood, cx + 2.15, cy + 3.92, cz - 1.35, 0.85, 0.42, 0.85, 'wood');
    box(P.leaf, cx + 2.15, cy + 4.38, cz - 1.35, 0.78, 0.65, 0.78, 'leaf');

    // Outdoor architect desk with dual monitors, lamp & stool
    box(P.woodLight, cx - 4.1, cy + 1.72, cz + 2.1, 2.65, 0.18, 0.96, 'wood');
    [[-5.2, 1.75], [-3.0, 1.75], [-5.2, 2.45], [-3.0, 2.45]].forEach(([lx, lz]) => {
      box(P.charcoal, cx + lx, cy + 1.32, cz + lz, 0.14, 0.74, 0.14, 'metal');
    });
    // Dual monitors
    box(P.charcoal, cx - 4.45, cy + 2.26, cz + 1.95, 0.96, 0.64, 0.10, 'metal');
    box(P.lime, cx - 4.45, cy + 2.26, cz + 2.02, 0.82, 0.48, 0.04, 'voxel');
    rbox(P.charcoal, cx - 3.45, cy + 2.22, cz + 2.02, 0.78, 0.56, 0.10, 0, -0.26, 0, 'metal');
    rbox(P.cyan, cx - 3.45, cy + 2.22, cz + 2.08, 0.64, 0.42, 0.04, 0, -0.26, 0, 'voxel');
    // Desk lamp & coffee mug + stool
    box(P.brass, cx - 5.05, cy + 2.15, cz + 2.2, 0.10, 0.68, 0.10, 'metal');
    box(P.white, cx - 3.9, cy + 1.92, cz + 2.38, 0.16, 0.18, 0.16, 'plaster');
    box(P.coral, cx - 4.1, cy + 1.44, cz + 2.95, 0.56, 0.14, 0.56, 'voxel');
    box(P.charcoal, cx - 4.1, cy + 1.18, cz + 2.95, 0.14, 0.42, 0.14, 'metal');

    // Bauhaus geometric voxel sculptures on stone plinths
    box(P.stoneDark, cx + 4.5, cy + 1.18, cz + 2.4, 1.35, 0.36, 1.35, 'stone');
    box(P.coral, cx + 4.5, cy + 2.18, cz + 2.4, 0.76, 1.65, 0.76, 'voxel');
    box(P.pink, cx + 4.5, cy + 3.22, cz + 2.4, 1.16, 0.42, 1.16, 'voxel');
    box(P.stoneDark, cx - 5.1, cy + 1.18, cz - 1.5, 1.15, 0.36, 1.15, 'stone');
    box(P.gold, cx - 5.1, cy + 2.02, cz - 1.5, 0.66, 1.35, 0.66, 'metal');
    rbox(P.white, cx - 5.1, cy + 3.05, cz - 1.5, 0.52, 0.52, 0.52, 0.3, Math.PI * 0.25, 0.2, 'voxel');

    addBush(cx + 3.6, cz + 3.6, cy, P.leaf, true);
    addBush(cx - 3.6, cz - 3.8, cy, P.leafDark);
    addPine(cx - 5.4, cz + 3.8, cy, 3);
    addCherry(cx + 4.8, cz - 3.6, cy, 2, 1);
    addLamp(cx + 2.8, cz + 3.3, cy);
    shadow(cx, cy + 1.02, cz - 0.3, 6.6, 5.2, 0.22);

    floaters.push({ x: cx + 4.6, y: cy + 4.1, z: cz - 2.3, c: P.pink, s: 0.52, phase: 0.4, amp: 0.28 });
    floaters.push({ x: cx + 3.8, y: cy + 4.8, z: cz + 2.5, c: P.lime, s: 0.42, phase: 1.3, amp: 0.22 });
    floaters.push({ x: cx - 4.8, y: cy + 4.2, z: cz - 2.8, c: P.cyan, s: 0.46, phase: 2.1, amp: 0.25 });

    markers.studio = { x: cx - 0.4, y: cy + 1.62, z: cz + 3.3 };
  }

  // ---------- ISLAND 04: WORK (OPEN-AIR GALLERY) ----------
  function buildWork() {
    const [cx, cy, cz] = LAYOUT[3].pos;
    islandBase(cx, cz, 8.6, 7.2, cy, {
      grass: P.grassTop, grass2: P.grassMid,
      skipFlora: (x, z) => Math.hypot(x, z) < 4.5,
    });

    // Central raised monument dais with lime inlaid ring
    for (let x = -2; x <= 2; x++) {
      for (let z = -2; z <= 2; z++) {
        if (Math.abs(x) + Math.abs(z) > 3) continue;
        box((x + z) % 2 === 0 ? P.stoneLight : P.stone, cx + x, cy + 1.08, cz + z, 0.98, 0.26, 0.98, 'stone');
      }
    }
    box(P.stoneDark, cx, cy + 1.34, cz, 2.2, 0.28, 2.2, 'stone');
    box(P.lime, cx, cy + 1.56, cz, 1.7, 0.18, 1.7, 'voxel');
    box(P.ivory, cx, cy + 1.98, cz, 0.65, 0.65, 0.65, 'plaster');
    floaters.push({ x: cx, y: cy + 3.35, z: cz, c: P.lime, s: 0.62, phase: 0.8, amp: 0.30 });
    nightEmit(P.lime, cx, cy + 1.56, cz, 1.72, 0.10, 1.72, 1.7);

    // 5 bespoke concept project pavilions
    const projects = [
      { dx: -5.4, dz: -2.5, color: P.cyan,  kind: 'aeris' },
      { dx: -2.3, dz: -4.9, color: P.coral, kind: 'ember' },
      { dx:  2.5, dz: -4.8, color: P.lime,  kind: 'fray' },
      { dx:  5.5, dz: -2.0, color: P.gold,  kind: 'crookie' },
      { dx:  4.2, dz:  3.4, color: P.pink,  kind: 'roam' },
    ];

    projects.forEach((p) => {
      const px = cx + p.dx;
      const pz = cz + p.dz;
      // Stepped gallery plinth + path link toward center
      box(P.stoneDark, px, cy + 1.10, pz, 2.8, 0.24, 2.8, 'stone');
      box(P.ivory, px, cy + 1.28, pz, 2.45, 0.16, 2.45, 'plaster');
      // Corner slender frame pillars + illuminated top lintel frame
      [[-1.12, -1.12], [1.12, -1.12], [-1.12, 1.12], [1.12, 1.12]].forEach(([ox, oz]) => {
        box(p.color, px + ox, cy + 2.28, pz + oz, 0.18, 1.88, 0.18, 'metal');
      });
      box(p.color, px, cy + 3.26, pz - 1.12, 2.42, 0.18, 0.18, 'metal');
      box(p.color, px, cy + 3.26, pz + 1.12, 2.42, 0.18, 0.18, 'metal');
      box(p.color, px - 1.12, cy + 3.26, pz, 0.18, 0.18, 2.42, 'metal');
      box(p.color, px + 1.12, cy + 3.26, pz, 0.18, 0.18, 2.42, 'metal');
      box(P.charcoal, px, cy + 1.16, pz + 1.56, 1.85, 0.26, 0.34, 'metal');
      box(p.color, px, cy + 1.16, pz + 1.74, 1.45, 0.10, 0.05, 'voxel');

      // Bespoke 3D miniature sculpture per project!
      if (p.kind === 'aeris') {
        // Sleek white & cyan air-purifier monolith tower with louver rings
        box(P.ivory, px, cy + 2.18, pz, 0.96, 1.58, 0.96, 'plaster');
        box(P.cyan, px, cy + 2.75, pz, 1.02, 0.16, 1.02, 'glass');
        box(P.charcoal, px, cy + 2.12, pz + 0.50, 0.68, 0.68, 0.08, 'metal');
        box(P.cyanDeep, px, cy + 2.12, pz + 0.55, 0.42, 0.42, 0.05, 'voxel');
        nightEmit(P.cyan, px, cy + 2.75, pz, 1.04, 0.12, 1.04, 2.0);
      } else if (p.kind === 'ember') {
        // Sleek voxel sports car silhouette under coral bay
        box(P.charcoal, px, cy + 1.62, pz, 1.65, 0.34, 0.92, 'metal');
        box(P.coral, px, cy + 1.82, pz, 1.52, 0.26, 0.84, 'metal');
        box(P.charcoal, px - 0.12, cy + 2.06, pz, 0.86, 0.28, 0.72, 'glass');
        [[-0.52, -0.44], [0.52, -0.44], [-0.52, 0.44], [0.52, 0.44]].forEach(([wx, wz]) => {
          box(P.charcoal, px + wx, cy + 1.52, pz + wz, 0.34, 0.34, 0.16, 'metal');
        });
        nightEmit(0xff927a, px + 0.78, cy + 1.82, pz, 0.08, 0.12, 0.66, 2.1);
      } else if (p.kind === 'fray') {
        // Editorial fashion runway monolith + lime frame
        box(P.charcoal, px, cy + 1.66, pz, 0.82, 0.62, 0.82, 'metal');
        box(P.ivory, px, cy + 2.42, pz, 0.56, 0.96, 0.36, 'plaster');
        box(P.lime, px, cy + 2.66, pz + 0.20, 0.46, 0.24, 0.08, 'voxel');
        box(P.charcoal, px, cy + 2.98, pz, 0.34, 0.34, 0.34, 'metal');
      } else if (p.kind === 'crookie') {
        // Playful bakery kiosk with striped coral/ivory awning & golden pastry
        box(P.wall, px, cy + 1.76, pz, 1.55, 0.82, 1.25, 'plaster');
        for (let s = -2; s <= 2; s++) {
          box(s % 2 === 0 ? P.coral : P.white, px + s * 0.34, cy + 2.48, pz + 0.15, 0.33, 0.18, 1.48, 'voxel');
        }
        box(P.gold, px - 0.32, cy + 2.24, pz + 0.36, 0.34, 0.18, 0.34, 'sand');
        box(P.woodDark, px + 0.26, cy + 2.24, pz + 0.36, 0.34, 0.18, 0.34, 'wood');
      } else {
        // Roam & Root: tiny A-frame camp tent + mini pine + warm lantern
        box(P.woodDark, px - 0.28, cy + 1.46, pz, 1.15, 0.14, 1.15, 'wood');
        rbox(P.pink, px - 0.28, cy + 1.88, pz - 0.22, 1.05, 0.82, 0.16, 0.45, 0, 0, 'voxel');
        rbox(P.coral, px - 0.28, cy + 1.88, pz + 0.22, 1.05, 0.82, 0.16, -0.45, 0, 0, 'voxel');
        box(P.trunk, px + 0.62, cy + 1.66, pz - 0.28, 0.16, 0.56, 0.16, 'wood');
        box(P.leafDark, px + 0.62, cy + 2.12, pz - 0.28, 0.64, 0.56, 0.64, 'leaf');
        box(P.leaf, px + 0.62, cy + 2.52, pz - 0.28, 0.42, 0.42, 0.42, 'leaf');
      }
      shadow(px, cy + 1.02, pz, 3.3, 3.3, 0.18);
    });

    // Gallery entrance portal arch
    [-6.6, -4.6].forEach((ox) => {
      box(P.stoneDark, cx + ox, cy + 1.24, cz + 3.5, 0.82, 0.48, 0.82, 'stone');
      box(P.wall, cx + ox, cy + 2.38, cz + 3.5, 0.56, 1.92, 0.56, 'plaster');
    });
    box(P.charcoal, cx - 5.6, cy + 3.44, cz + 3.5, 2.95, 0.42, 0.72, 'metal');
    box(P.lime, cx - 5.6, cy + 3.74, cz + 3.5, 2.45, 0.24, 0.52, 'voxel');

    // Radial connecting stones
    [[-3.2, -1.2], [-1.2, -2.8], [1.4, -2.7], [3.2, -1.1], [2.4, 2.0]].forEach(([sx, sz]) => {
      box(P.sand, cx + sx, cy + 1.02, cz + sz, 0.85, 0.14, 0.85, 'stone');
    });

    addPine(cx - 7.3, cz - 4.4, cy, 3);
    addPine(cx + 7.2, cz - 4.2, cy, 3);
    addBench(cx - 2.2, cz + 4.3, cy, 0.08);
    addBush(cx - 3.6, cz + 4.6, cy, P.leaf, true);
    addLamp(cx - 1.2, cz + 4.5, cy);
    addLamp(cx + 1.8, cz - 2.2, cy);

    markers.work = { x: cx - 2.3, y: cy + 1.62, z: cz + 3.0 };
  }

  // ---------- ISLAND 05: SERVICES ----------
  function buildServices() {
    const [cx, cy, cz] = LAYOUT[4].pos;
    islandBase(cx, cz, 7.4, 6.6, cy, {
      grass: P.grassMid, grass2: P.grassDark,
      skipFlora: (x, z) => Math.abs(x) <= 5.2 && Math.abs(z) <= 4.2,
    });

    // Cross cobblestone paths & sculpted central compass fountain
    for (let z = -4; z <= 4; z++) box(P.stoneLight, cx, cy + 1.02, cz + z, 1.05, 0.16, 0.96, 'stone');
    for (let x = -4; x <= 4; x++) box(P.stoneLight, cx + x, cy + 1.02, cz, 0.96, 0.16, 1.05, 'stone');
    box(P.stoneDark, cx, cy + 1.22, cz, 2.1, 0.42, 2.1, 'stone');
    box(P.water, cx, cy + 1.38, cz, 1.55, 0.22, 1.55, 'water');
    box(P.stoneLight, cx, cy + 1.72, cz, 0.50, 0.72, 0.50, 'stone');
    box(P.foam, cx, cy + 2.12, cz, 0.62, 0.20, 0.62, 'cloud');
    box(P.water, cx, cy + 1.85, cz, 0.78, 0.14, 0.78, 'water');

    const services = [
      { dx: -3.8, dz: -2.8, col: P.lime,  col2: P.grassDark, h: 2.8 },
      { dx:  3.8, dz: -2.8, col: P.pink,  col2: P.coral,     h: 2.8 },
      { dx: -3.8, dz:  2.8, col: P.cyan,  col2: P.cyanDeep,  h: 2.8 },
      { dx:  3.8, dz:  2.8, col: P.gold,  col2: P.coral,     h: 2.8 },
    ];

    services.forEach((s, i) => {
      const px = cx + s.dx;
      const pz = cz + s.dz;
      // Elevated stone plinth & awning pad
      box(P.stoneDark, px, cy + 1.14, pz, 2.95, 0.30, 2.95, 'stone');
      box(P.wall, px, cy + 1.28 + s.h * 0.5, pz, 2.45, s.h, 2.45, 'plaster');
      // Corner architectural pilasters
      [[-1.22, -1.22], [1.22, -1.22], [-1.22, 1.22], [1.22, 1.22]].forEach(([ox, oz]) => {
        box(P.stoneLight, px + ox, cy + 1.28 + s.h * 0.5, pz + oz, 0.28, s.h + 0.06, 0.28, 'stone');
      });
      // Recessed window & awning on front
      box(P.charcoal, px, cy + 2.42, pz + 1.24, 1.28, 0.96, 0.12, 'metal');
      box(s.col, px, cy + 2.42, pz + 1.30, 1.06, 0.72, 0.06, 'glass');
      nightEmit(s.col, px, cy + 2.42, pz + 1.31, 0.96, 0.64, 0.06, 1.9);
      box(s.col2, px, cy + 3.04, pz + 1.48, 1.72, 0.18, 0.52, 'roof');

      // Stepped colored crown roof
      const ry = cy + 1.36 + s.h;
      box(s.col, px, ry + 0.18, pz, 2.96, 0.42, 2.96, 'roof');
      box(s.col2, px, ry + 0.56, pz, 2.02, 0.36, 2.02, 'metal');

      // Bespoke sculpted roof icon per service
      if (i === 0) { // Web Design: giant tilted voxel pencil + swatch card
        rbox(P.gold, px, ry + 1.55, pz, 0.34, 1.65, 0.34, 0, 0, -0.35, 'voxel');
        rbox(P.pink, px - 0.32, ry + 2.38, pz, 0.36, 0.32, 0.36, 0, 0, -0.35, 'voxel');
        rbox(P.ivory, px + 0.28, ry + 0.88, pz, 0.26, 0.32, 0.26, 0, 0, -0.35, 'plaster');
      } else if (i === 1) { // Web Dev: crisp < / > voxel code brackets
        box(P.charcoal, px - 0.62, ry + 1.38, pz, 0.20, 1.05, 0.22, 'metal');
        box(P.charcoal, px - 0.42, ry + 1.82, pz, 0.38, 0.20, 0.22, 'metal');
        box(P.charcoal, px - 0.42, ry + 0.94, pz, 0.38, 0.20, 0.22, 'metal');
        box(P.charcoal, px + 0.62, ry + 1.38, pz, 0.20, 1.05, 0.22, 'metal');
        box(P.charcoal, px + 0.42, ry + 1.82, pz, 0.38, 0.20, 0.22, 'metal');
        box(P.charcoal, px + 0.42, ry + 0.94, pz, 0.38, 0.20, 0.22, 'metal');
        rbox(s.col, px, ry + 1.38, pz, 0.18, 1.15, 0.22, 0, 0, -0.25, 'voxel');
      } else if (i === 2) { // Digital Identity: starburst prism
        box(P.white, px, ry + 1.48, pz, 0.30, 1.35, 0.30, 'plaster');
        box(P.white, px, ry + 1.48, pz, 1.35, 0.30, 0.30, 'plaster');
        box(P.white, px, ry + 1.48, pz, 0.30, 0.30, 1.35, 'plaster');
        rbox(s.col, px, ry + 1.48, pz, 0.62, 0.62, 0.62, 0.5, 0.78, 0.3, 'voxel');
      } else { // Interactive: orbiting stacked prism cubes
        floaters.push({ x: px - 0.32, y: ry + 1.25, z: pz, c: P.purple, s: 0.46, phase: 0.2, amp: 0.18 });
        floaters.push({ x: px + 0.38, y: ry + 1.82, z: pz + 0.18, c: P.coral, s: 0.40, phase: 1.4, amp: 0.22 });
        floaters.push({ x: px, y: ry + 2.38, z: pz - 0.15, c: P.cyan, s: 0.34, phase: 2.6, amp: 0.20 });
      }
      shadow(px, cy + 1.02, pz, 3.4, 3.4, 0.20);
      interactives.push({ type: 'service', index: i, x: px, y: cy + 2.5, z: pz, radius: 2.2 });
    });

    addLamp(cx - 1.35, cz - 1.35, cy);
    addLamp(cx + 1.35, cz + 1.35, cy);
    addBush(cx - 6.0, cz, cy, P.leaf, true);
    addBush(cx + 6.0, cz, cy, P.leafDark, true);
    markers.services = { x: cx - 0.5, y: cy + 1.62, z: cz + 4.3 };
  }

  // ---------- ISLAND 06: PROCESS (MAKER'S WORKSHOP) ----------
  function buildProcess() {
    const [cx, cy, cz] = LAYOUT[5].pos;
    islandBase(cx, cz, 8.0, 6.4, cy, {
      grass: P.sand, grass2: P.sandDark, grass3: P.sand,
      dirt: P.dirt, stone: P.stone, hasVines: false,
      skipFlora: () => true,
    });

    // Timber boardwalk deck terrace with stone border edge
    for (let x = -6; x <= 6; x++) {
      for (let z = -4; z <= 4; z++) {
        const d = Math.hypot(x / 7.5, z / 5.8);
        if (d >= 0.94) continue;
        const isEdge = d > 0.80;
        box(isEdge ? P.stone : ((x + z) % 2 === 0 ? P.sand : P.wallShade), cx + x, cy + 1.03, cz + z, 0.98, 0.16, 0.98, isEdge ? 'stone' : 'sand');
      }
    }

    const steps = [
      { dx: -5.1, col: P.cyan,  name: 'discover' },
      { dx: -1.7, col: P.pink,  name: 'design' },
      { dx:  1.7, col: P.gold,  name: 'build' },
      { dx:  5.1, col: P.lime,  name: 'launch' },
    ];

    steps.forEach((s, i) => {
      const sx = cx + s.dx;
      const sz = cz - 0.9;
      // Timber workshop platform & pergola gantry frame
      box(P.woodDark, sx, cy + 1.18, sz, 2.75, 0.28, 2.65, 'wood');
      box(P.woodLight, sx, cy + 1.32, sz, 2.55, 0.10, 2.45, 'wood');
      // Open launch gantry truss frame for Launch (i===3), solid colored canopy for others
      if (i === 3) {
        [[-1.18, -1.12], [1.18, -1.12], [-1.18, 1.12], [1.18, 1.12]].forEach(([ox, oz]) => {
          box(P.woodDark, sx + ox, cy + 2.80, sz + oz, 0.20, 2.95, 0.20, 'wood');
        });
        // Open perimeter truss ring above rocket pad (zero nosecone clipping!)
        box(s.col, sx, cy + 4.30, sz - 1.12, 2.60, 0.22, 0.22, 'metal');
        box(s.col, sx, cy + 4.30, sz + 1.12, 2.60, 0.22, 0.22, 'metal');
        box(s.col, sx - 1.18, cy + 4.30, sz, 0.22, 0.22, 2.48, 'metal');
        box(s.col, sx + 1.18, cy + 4.30, sz, 0.22, 0.22, 2.48, 'metal');
      } else {
        [[-1.18, -1.12], [1.18, -1.12], [-1.18, 1.12], [1.18, 1.12]].forEach(([ox, oz]) => {
          box(P.woodDark, sx + ox, cy + 2.28, sz + oz, 0.20, 1.92, 0.20, 'wood');
        });
        // Colored canopy roof with crisp trim
        box(s.col, sx, cy + 3.28, sz, 2.82, 0.24, 2.72, 'metal');
        box(P.ivory, sx, cy + 3.44, sz, 2.38, 0.08, 2.28, 'plaster');
      }
      // Stage badge plate at front edge
      box(P.charcoal, sx, cy + 1.24, sz + 1.56, 1.4, 0.36, 0.30, 'metal');
      box(s.col, sx, cy + 1.24, sz + 1.72, 0.92, 0.14, 0.06, 'voxel');

      if (i === 0) { // Discover: blueprint drafting table + brass spyglass
        box(P.wood, sx, cy + 1.85, sz, 1.45, 0.14, 1.05, 'wood');
        rbox(P.ivory, sx, cy + 2.02, sz, 1.20, 0.08, 0.85, 0.18, 0, 0, 'plaster');
        rbox(P.cyan, sx, cy + 2.07, sz, 0.92, 0.05, 0.62, 0.18, 0, 0, 'voxel');
        box(P.woodDark, sx - 0.55, cy + 1.58, sz - 0.35, 0.14, 0.52, 0.14, 'wood');
        box(P.woodDark, sx + 0.55, cy + 1.58, sz - 0.35, 0.14, 0.52, 0.14, 'wood');
        rbox(P.brass, sx + 0.68, cy + 2.28, sz + 0.32, 0.16, 0.65, 0.16, 0, 0, 0.42, 'metal');
      } else if (i === 1) { // Design: stacked material color tower + easel
        box(P.pink, sx - 0.42, cy + 1.76, sz - 0.1, 0.72, 0.72, 0.72, 'voxel');
        box(P.cyan, sx + 0.38, cy + 1.70, sz + 0.15, 0.64, 0.64, 0.64, 'voxel');
        box(P.lime, sx - 0.06, cy + 2.38, sz, 0.58, 0.58, 0.58, 'voxel');
        box(P.gold, sx - 0.06, cy + 2.86, sz, 0.38, 0.38, 0.38, 'metal');
      } else if (i === 2) { // Build: lattice tower crane hoisting block + brick wall
        box(P.wall, sx - 0.72, cy + 1.72, sz - 0.35, 0.58, 0.72, 0.54, 'stone');
        box(P.wallShade, sx - 0.14, cy + 1.72, sz - 0.35, 0.58, 0.72, 0.54, 'stone');
        box(P.wall, sx - 0.72, cy + 2.40, sz - 0.35, 0.58, 0.64, 0.54, 'stone');
        // Yellow tower crane mast & jib
        box(P.gold, sx + 0.72, cy + 2.95, sz - 0.2, 0.24, 3.3, 0.24, 'metal');
        box(P.gold, sx + 0.10, cy + 4.46, sz - 0.2, 2.25, 0.22, 0.24, 'metal');
        box(P.charcoal, sx + 1.12, cy + 4.46, sz - 0.2, 0.44, 0.38, 0.38, 'metal');
        // Cable + suspended coral block
        box(P.charcoal, sx - 0.62, cy + 3.85, sz - 0.2, 0.06, 1.15, 0.06, 'metal');
        box(P.coral, sx - 0.62, cy + 3.16, sz - 0.2, 0.46, 0.42, 0.46, 'voxel');
      } else { // Launch: stepped pad + sculpted voxel rocket!
        box(P.stoneDark, sx, cy + 1.48, sz, 1.65, 0.20, 1.65, 'stone');
        box(P.ivory, sx, cy + 2.38, sz, 0.76, 1.38, 0.76, 'plaster');
        box(P.lime, sx, cy + 2.86, sz, 0.80, 0.24, 0.80, 'metal');
        box(P.cyan, sx, cy + 2.44, sz + 0.40, 0.28, 0.28, 0.08, 'glass');
        // Nose cone tiers
        box(P.coral, sx, cy + 3.24, sz, 0.58, 0.38, 0.58, 'metal');
        box(P.coral, sx, cy + 3.60, sz, 0.36, 0.38, 0.36, 'metal');
        box(P.white, sx, cy + 3.92, sz, 0.16, 0.32, 0.16, 'plaster');
        // 4 rocket stabilizer fins
        [[-0.48, 0], [0.48, 0], [0, -0.48], [0, 0.48]].forEach(([fx, fz]) => {
          box(P.coral, sx + fx, cy + 1.82, sz + fz, 0.22, 0.62, 0.22, 'metal');
        });
        smokeSources.push({ x: sx, y: cy + 1.56, z: sz });
      }
      shadow(sx, cy + 1.02, sz, 3.2, 3.1, 0.18);
    });

    // Scattered maker yard props
    addCrate(cx - 3.8, cz + 2.9, cy, P.coral);
    addCrate(cx - 3.0, cz + 3.4, cy, P.cyan);
    addBarrel(cx - 4.7, cz + 2.8, cy);
    addCrate(cx + 4.3, cz + 3.0, cy, P.gold);
    // Lumber rack
    box(P.woodDark, cx + 2.8, cy + 1.25, cz + 3.5, 1.85, 0.18, 0.30, 'wood');
    box(P.woodLight, cx + 2.8, cy + 1.48, cz + 3.5, 1.65, 0.18, 0.28, 'wood');
    box(P.wood, cx + 2.8, cy + 1.70, cz + 3.5, 1.42, 0.18, 0.26, 'wood');
    addLamp(cx - 5.8, cz + 2.4, cy);
    addLamp(cx + 5.8, cz + 2.4, cy);

    markers.process = { x: cx - 0.5, y: cy + 1.62, z: cz + 3.6 };
  }

  // ---------- ISLAND 07: ABOUT (ARTISAN SANCTUARY) ----------
  function buildAbout() {
    const [cx, cy, cz] = LAYOUT[6].pos;
    islandBase(cx, cz, 7.0, 6.4, cy, {
      grass: P.grassTop, grass2: P.grassMid,
      pond: true, pondOffset: [2.5, 1.9], pondR: 1.95,
      skipFlora: (x, z) => x >= -3.8 && x <= 0.2 && z >= -2.5 && z <= 2.2,
    });

    // Detailed timber-framed sanctuary cottage with smoking chimney
    addCottage(cx - 1.8, cz - 0.5, cy, false, P.roof, P.roofDark);

    // Charming curved mini garden footbridge/pier overlooking pond
    for (let i = 0; i < 4; i++) {
      box(i % 2 === 0 ? P.wood : P.woodLight, cx + 0.8 + i * 0.56, cy + 0.90 + Math.sin((i / 3) * Math.PI) * 0.16, cz + 2.0, 0.52, 0.16, 1.35, 'wood');
    }
    box(P.woodDark, cx + 0.85, cy + 1.24, cz + 1.42, 0.14, 0.65, 0.14, 'wood');
    box(P.woodDark, cx + 2.45, cy + 1.24, cz + 1.42, 0.14, 0.65, 0.14, 'wood');
    box(P.wood, cx + 1.65, cy + 1.56, cz + 1.42, 1.75, 0.10, 0.12, 'wood');

    // Stone toro garden lantern beside the pond
    addToroLantern(cx + 0.6, cz + 0.4, cy);

    // Wooden garden trellis arch framing the front path
    box(P.woodDark, cx - 2.3, cy + 2.05, cz + 2.6, 0.18, 2.1, 0.18, 'wood');
    box(P.woodDark, cx - 0.7, cy + 2.05, cz + 2.6, 0.18, 2.1, 0.18, 'wood');
    box(P.wood, cx - 1.5, cy + 3.12, cz + 2.6, 2.0, 0.18, 0.55, 'wood');
    box(P.leaf, cx - 2.25, cy + 2.85, cz + 2.6, 0.48, 0.62, 0.48, 'leaf');
    box(P.blossomA, cx - 1.5, cy + 3.24, cz + 2.6, 0.95, 0.24, 0.48, 'blossom');

    // Cobblestone path & garden sanctuary props
    [[0.2, 1.0], [-1.5, 1.6], [-1.5, 2.6], [-1.5, 3.5], [-0.4, 3.5], [0.6, 3.4]].forEach(([px, pz], i) => {
      box(i % 2 === 0 ? P.sand : P.stoneLight, cx + px, cy + 1.03, cz + pz, 0.80, 0.15, 0.78, 'stone');
    });

    addBench(cx + 2.9, cz - 1.5, cy, 0.28);
    addLamp(cx + 1.2, cz - 2.9, cy);
    addCherry(cx + 4.8, cz - 3.0, cy, 3, 1);
    addCherry(cx - 5.1, cz + 2.3, cy, 2, 0);
    addPine(cx - 5.4, cz - 3.4, cy, 3);
    addPine(cx + 5.7, cz + 3.4, cy, 2);
    addBush(cx - 3.8, cz + 3.8, cy, P.leaf, true);
    addBush(cx + 4.4, cz + 0.2, cy, P.leafDark, true);
    addRock(cx + 4.5, cz + 2.6, cy, 0.82, true);
    addMushroom(cx - 4.2, cz + 0.8, cy, P.pink);

    // Calm glowing fireflies
    floaters.push({ x: cx + 1.5, y: cy + 2.8, z: cz + 0.6, c: P.gold, s: 0.22, phase: 0.5, amp: 0.30 });
    floaters.push({ x: cx - 3.6, y: cy + 3.2, z: cz - 1.0, c: P.lime, s: 0.20, phase: 1.8, amp: 0.25 });
    floaters.push({ x: cx + 3.1, y: cy + 3.4, z: cz + 2.3, c: P.gold, s: 0.18, phase: 2.6, amp: 0.28 });

    markers.about = { x: cx - 1.5, y: cy + 1.62, z: cz + 3.3 };
  }

  // ---------- ISLAND 08: CONTACT (CEREMONIAL GATEWAY) ----------
  function buildContact() {
    const [cx, cy, cz] = LAYOUT[7].pos;
    islandBase(cx, cz, 6.4, 5.8, cy, {
      grass: P.grassTop, grass2: P.grassMid,
      skipFlora: (x, z) => Math.abs(x) <= 3.0 && z >= -1.8 && z <= 3.8,
    });

    // Stepped stone ceremonial dais with lime compass inlay
    box(P.stoneDark, cx, cy + 1.12, cz + 0.5, 5.6, 0.26, 4.4, 'stone');
    box(P.stoneLight, cx, cy + 1.28, cz + 0.5, 4.6, 0.14, 3.6, 'stone');
    for (let x = -1; x <= 1; x++) {
      for (let z = 1; z <= 3; z++) {
        box((x + z) % 2 === 0 ? P.sand : P.ivory, cx + x, cy + 1.05, cz + z + 0.1, 0.96, 0.16, 0.96, 'stone');
      }
    }
    box(P.lime, cx, cy + 1.36, cz - 0.5, 2.2, 0.08, 0.9, 'voxel');

    // Monumental fluted twin pillars & sculpted stepped arch
    [-2.25, 2.25].forEach((ox) => {
      box(P.stoneDark, cx + ox, cy + 1.62, cz - 0.5, 1.18, 0.68, 1.18, 'stone');
      box(P.wall, cx + ox, cy + 2.92, cz - 0.5, 0.86, 1.98, 0.86, 'plaster');
      box(P.brass, cx + ox, cy + 2.92, cz - 0.5, 0.92, 0.14, 0.92, 'metal');
      box(P.stoneLight, cx + ox, cy + 4.02, cz - 0.5, 1.14, 0.26, 1.14, 'stone');
    });
    // Stepped lime arch crown
    box(P.cobaltPanel, cx, cy + 4.30, cz - 0.5, 5.6, 0.42, 1.08, 'metal');
    box(P.lime, cx, cy + 4.66, cz - 0.5, 4.85, 0.42, 0.90, 'voxel');
    box(P.ivory, cx, cy + 5.06, cz - 0.5, 3.25, 0.34, 0.78, 'plaster');
    box(P.lime, cx, cy + 5.42, cz - 0.5, 1.65, 0.36, 0.68, 'voxel');
    // Hovering diamond beacon crystal
    rbox(P.lime, cx, cy + 6.18, cz - 0.5, 0.56, 0.56, 0.56, 0.6, Math.PI * 0.25, 0.6, 'voxel');

    // Inner glowing portal light strips (visible day, HDR bloom at night)
    box(P.cyan, cx - 1.56, cy + 2.68, cz - 0.5, 0.18, 2.2, 0.18, 'glass');
    box(P.pink, cx + 1.56, cy + 2.68, cz - 0.5, 0.18, 2.2, 0.18, 'glass');
    box(P.lime, cx, cy + 4.10, cz - 0.5, 2.8, 0.14, 0.18, 'glass');
    nightEmit(P.lime, cx, cy + 4.66, cz - 0.04, 3.2, 0.18, 0.08, 2.6);
    nightEmit(P.cyan, cx - 1.56, cy + 2.68, cz - 0.5, 0.18, 2.2, 0.18, 2.4);
    nightEmit(P.pink, cx + 1.56, cy + 2.68, cz - 0.5, 0.18, 2.2, 0.18, 2.4);
    nightGlow(cx, cy + 4.66, cz - 0.5, 1.9, 0xb9f636, 0.18);
    nightGlow(cx - 1.56, cy + 2.68, cz - 0.5, 1.1, 0x93d7ff, 0.14);
    nightGlow(cx + 1.56, cy + 2.68, cz - 0.5, 1.1, 0xffb3da, 0.14);

    // Flanking ceremonial banner poles
    [-3.5, 3.5].forEach((bx, bi) => {
      box(P.stoneDark, cx + bx, cy + 1.18, cz + 1.4, 0.52, 0.32, 0.52, 'stone');
      box(P.woodDark, cx + bx, cy + 2.62, cz + 1.4, 0.16, 2.75, 0.16, 'wood');
      box(bi === 0 ? P.cyan : P.pink, cx + bx + (bi === 0 ? -0.45 : 0.45), cy + 3.45, cz + 1.4, 0.85, 0.56, 0.10, 'voxel');
      box(P.brass, cx + bx, cy + 4.08, cz + 1.4, 0.22, 0.22, 0.22, 'metal');
    });

    // Twin stone braziers / lanterns & festive garden framing
    addToroLantern(cx - 3.2, cz + 3.0, cy);
    addToroLantern(cx + 3.2, cz + 3.0, cy);
    addBush(cx - 4.0, cz - 2.3, cy, P.leaf, true);
    addBush(cx + 4.0, cz - 2.3, cy, P.leafDark, true);
    addCherry(cx - 4.8, cz + 2.4, cy, 3, 2);
    addCherry(cx + 4.8, cz + 2.6, cy, 3, 0);
    addSign(cx + 3.4, cz + 2.2, cy, P.lime);

    floaters.push({ x: cx - 3.7, y: cy + 3.8, z: cz + 1.8, c: P.lime, s: 0.46, phase: 0.3, amp: 0.30 });
    floaters.push({ x: cx + 3.7, y: cy + 4.1, z: cz + 1.4, c: P.pink, s: 0.44, phase: 1.1, amp: 0.28 });
    floaters.push({ x: cx - 2.1, y: cy + 5.6, z: cz - 1.5, c: P.cyan, s: 0.36, phase: 1.9, amp: 0.22 });
    floaters.push({ x: cx + 2.3, y: cy + 5.5, z: cz - 1.8, c: P.gold, s: 0.34, phase: 2.5, amp: 0.24 });

    markers.contact = { x: cx, y: cy + 1.62, z: cz + 2.0 };
  }

  // Build all 8 islands!
  buildEntry();
  buildHero();
  buildStudio();
  buildWork();
  buildServices();
  buildProcess();
  buildAbout();
  buildContact();

  // ---------- CRISP WHITE VOXEL CLOUDS (UNDER ISLANDS + BACKGROUND HORIZON) ----------
  const cloudTextures = getVoxelTextures();
  const cloudGeo = new THREE.BoxGeometry(1, 1, 1);
  // IMPORTANT: NO vertexColors: true here! BoxGeometry lacks a vertex color attribute,
  // which previously tinted clouds dark. Clean white material + soft emissive lift keeps clouds luminous WHITE!
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: cloudTextures.cloud.map,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.50,
    emissive: new THREE.Color(0xfffcf5),
    emissiveIntensity: 0.44,
  });

  // Sculpted background voxel clouds positioned right inside the camera's sightline!
  const cloudDefs = [
    // Low/mid horizon backdrop clouds visible right behind the islands
    [-16, 4.5, -24, 1.35], [10, 6.2, -30, 1.55], [34, 3.8, -32, 1.45],
    [46, 7.5, -36, 1.65], [66, 4.2, -28, 1.40], [88, 6.8, -40, 1.75],
    [102, 3.5, -30, 1.35], [126, 6.4, -38, 1.60], [148, 4.6, -38, 1.50],
    [164, 7.2, -32, 1.65], [186, 4.8, -34, 1.55], [208, 6.0, -28, 1.40],
    // Extra lower-depth fluffy clouds peeking beneath & between islands
    [14, -2.6, -18, 1.25], [40, -1.8, -22, 1.30], [68, -2.2, -24, 1.35],
    [98, -2.0, -22, 1.25], [128, -2.4, -26, 1.35], [156, -1.8, -24, 1.30],
    [182, -2.2, -24, 1.25],
    // Higher atmospheric clouds framing top sky
    [-8, 12.5, -28, 1.4], [24, 13.5, -34, 1.6], [60, 12.8, -32, 1.5],
    [96, 14.0, -38, 1.8], [134, 13.2, -34, 1.55], [172, 13.5, -32, 1.6],
  ];

  function addCloudCluster(cx, cy, cz, s, phase) {
    // Classic crisp stepped voxel cumulus silhouette
    const puffs = [
      [0, 0, 0, 1.85, 0.92, 1.55],
      [1.35, -0.05, 0.08, 1.55, 0.85, 1.45],
      [-1.35, -0.08, -0.06, 1.60, 0.82, 1.45],
      [2.35, -0.18, -0.05, 1.20, 0.68, 1.15],
      [-2.35, -0.20, 0.10, 1.15, 0.66, 1.12],
      [0.35, 0.68, -0.08, 1.45, 0.82, 1.25],
      [-0.75, 0.56, 0.18, 1.18, 0.72, 1.10],
      [1.25, 0.45, 0.22, 1.05, 0.65, 1.02],
      [0.10, 1.22, 0.0, 0.98, 0.62, 0.95],
      [0.25, -0.06, 0.95, 1.28, 0.68, 0.95],
      [-0.35, -0.08, -0.92, 1.32, 0.68, 0.95],
    ];
    const cluster = [];
    puffs.forEach(([px, py, pz, sx, sy, sz], j) => {
      const col = py > 0.4 ? 0xFFFFFF : (py > -0.1 ? 0xFCFDFF : 0xF3F7FF);
      cluster.push({ x: cx + px * s, y: cy + py * s, z: cz + pz * s, sx: sx * s, sy: sy * s, sz: sz * s, c: col });
      // Crisp ultra-subtle pale base slab for stepped voxel cloud underside
      if (py <= 0) {
        cluster.push({ x: cx + px * s, y: cy + (py - 0.36) * s, z: cz + pz * s, sx: sx * s * 0.86, sy: 0.28 * s, sz: sz * s * 0.86, c: 0xECF3FF });
      }
    });
    clouds.push({ x: cx, y: cy, z: cz, s, phase, cluster, anchor: false });
  }
  cloudDefs.forEach(([x, y, z, s], i) => addCloudCluster(x, y, z, s, i * 0.72));

  // Plush, crisp PURE WHITE voxel cloud beds hugging beneath every island
  const underWhite = [0xFFFFFF, 0xFBFDFF, 0xF2F7FF];
  const islandRadii = [
    [5.8, 5.2], [8.4, 7.6], [7.0, 6.4], [8.6, 7.2],
    [7.4, 6.6], [8.0, 6.4], [7.0, 6.4], [6.4, 5.8],
  ];
  LAYOUT.forEach((L, idx) => {
    const [cx, cy, cz] = L.pos;
    const [rx, rz] = islandRadii[idx];
    const cluster = [];
    const puff = (x, y, z, sx, sy, sz, c) => cluster.push({ x: cx + x, y: cy + y, z: cz + z, sx, sy, sz, c });

    // Dense central pure-white cushion directly beneath rocky underside
    for (let ix = -2; ix <= 2; ix++) {
      for (let iz = -2; iz <= 2; iz++) {
        const d = Math.hypot(ix / 2.25, iz / 2.25);
        if (d > 1.05) continue;
        const s = 1.0 + (rand(idx * 31 + ix * 7 + iz * 11) - 0.5) * 0.28;
        puff(ix * rx * 0.36, -5.8 - (1 - d) * 0.55, iz * rz * 0.36, 3.6 * s, 1.55 * s, 3.6 * s, underWhite[Math.abs(ix + iz) % 2]);
      }
    }
    // Fluffy stepped white cloud ring peeking gracefully around every island rim
    const ringCount = 16;
    for (let k = 0; k < ringCount; k++) {
      const a = (k / ringCount) * Math.PI * 2 + idx * 0.37;
      const rr = 0.88 + (rand(idx * 17 + k * 3) - 0.5) * 0.18;
      const px = Math.cos(a) * rx * rr;
      const pz = Math.sin(a) * rz * rr;
      const s = 0.94 + rand(idx * 23 + k * 5) * 0.40;
      puff(px, -3.55 - rand(k * 9 + idx) * 0.55, pz, 2.9 * s, 1.32 * s, 2.9 * s, 0xFFFFFF);
      puff(px * 1.16, -5.15 - rand(k * 13 + idx) * 0.55, pz * 1.16, 2.5 * s, 1.18 * s, 2.5 * s, underWhite[(k + 1) % 3]);
    }
    // Drifting outer cloud wisps around each island
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + idx * 0.9;
      puff(Math.cos(a) * rx * 1.42, -4.4 + (rand(k * 7 + idx) - 0.5) * 0.65, Math.sin(a) * rz * 1.42, 2.35, 1.05, 2.35, 0xFFFFFF);
    }
    clouds.push({ x: cx, y: cy, z: cz, s: 1, phase: idx * 1.3, cluster, anchor: true });
  });

  // Perfectly aligned Hero waterfall animated particle emitter!
  const hero = LAYOUT[1].pos;
  const waterfall = {
    x: hero[0] - 4.4 + 0.3, // aligns exactly with mx+0.3!
    y: hero[1] + 4.45,
    bottomY: hero[1] + 0.72,
    z: hero[2] - 4.2 + 2.15, // aligns exactly with mz+2.15!
    count: isMobile ? 8 : 14,
  };

  // Cherry petal drift fields
  function addPetalField(cx, cy, cz, spreadX, spreadZ, count) {
    for (let i = 0; i < count; i++) {
      petals.push({
        x: cx + (rand(i * 13 + cx) - 0.5) * spreadX,
        y: cy + 2.5 + rand(i * 17 + cz) * 4.5,
        z: cz + (rand(i * 19 + cx) - 0.5) * spreadZ,
        phase: rand(i * 23) * Math.PI * 2,
        speed: 0.22 + rand(i * 29) * 0.24,
        sway: 0.28 + rand(i * 31) * 0.36,
      });
    }
  }
  addPetalField(LAYOUT[0].pos[0], LAYOUT[0].pos[1], LAYOUT[0].pos[2] - 1, 9, 8, isMobile ? 6 : 12);
  addPetalField(LAYOUT[1].pos[0] - 1, LAYOUT[1].pos[1], LAYOUT[1].pos[2] - 2, 12, 12, isMobile ? 12 : 26);
  addPetalField(LAYOUT[6].pos[0], LAYOUT[6].pos[1], LAYOUT[6].pos[2], 9, 9, isMobile ? 6 : 14);
  addPetalField(LAYOUT[7].pos[0], LAYOUT[7].pos[1], LAYOUT[7].pos[2], 10, 9, isMobile ? 6 : 12);

  // Subtle distant silhouette islands for rich world depth
  const distant = new InstancedBuilder(group);
  const dBox = (c, x, y, z, sx, sy, sz) => distant.add(c, x, y, z, sx, sy, sz, 0);
  function distantIsland(cx, cy, cz, scale, leafCol) {
    for (let x = -2; x <= 2; x++) {
      for (let z = -2; z <= 2; z++) {
        const d = Math.abs(x) + Math.abs(z);
        if (d > 3) continue;
        dBox(P.stoneDark, cx + x * scale, cy - scale * 0.4, cz + z * scale, scale, scale * 1.1, scale);
        dBox(leafCol || P.grassDark, cx + x * scale, cy + scale * 0.55, cz + z * scale, scale * 1.02, scale * 0.65, scale * 1.02);
      }
    }
    dBox(P.trunk, cx, cy + scale * 1.4, cz, scale * 0.38, scale * 1.2, scale * 0.38);
    dBox(P.blossomA, cx, cy + scale * 2.3, cz, scale * 1.5, scale * 1.1, scale * 1.5);
    addCloudCluster(cx, cy - scale * 1.4, cz, scale * 0.72, cx * 0.05);
  }
  const distantCoords = [
    [-30, -5, -44, 1.35, P.grassDark],
    [66, -4, -54, 1.25, P.grassDark],
    [146, -6, -50, 1.65, P.grassDark],
    [226, -5, -42, 1.3, P.grassDark],
  ];

  // Build all textured static instanced meshes
  const meshes = builder.build();
  distantCoords.forEach((args) => distantIsland(...args));
  distant.build();

  // Soft contact shadows under props
  if (shadows.length) {
    const sGeo = new THREE.BoxGeometry(1, 1, 1);
    const sMat = new THREE.MeshBasicMaterial({ color: 0x0c1b66, transparent: true, opacity: 0.16, depthWrite: false });
    const sMesh = new THREE.InstancedMesh(sGeo, sMat, shadows.length);
    const dummy = new THREE.Object3D();
    shadows.forEach((s, i) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.scale.set(s.sx, s.sy, s.sz);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      sMesh.setMatrixAt(i, dummy.matrix);
    });
    sMesh.instanceMatrix.needsUpdate = true;
    sMesh.renderOrder = -1;
    group.add(sMesh);
  }

  // Orbiting floating rubble chips beneath islands
  const rubbleGroup = new THREE.Group();
  rubbleGroup.name = 'Rubbles';
  group.add(rubbleGroup);
  const rubbleMeshes = rubbles.map((r) => {
    const geo = new THREE.BoxGeometry(r.s, r.s * 0.9, r.s);
    const mat = new THREE.MeshStandardMaterial({ color: r.c, map: cloudTextures.stone.map, roughness: 0.85, metalness: 0.04 });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(r.x, r.y, r.z);
    m.rotation.set(r.phase * 0.3, r.phase, 0);
    m.castShadow = false;
    m.receiveShadow = true;
    m.userData.baseY = r.y;
    m.userData.phase = r.phase;
    rubbleGroup.add(m);
    return m;
  });

  // Rising chimney & rocket voxel smoke puffs
  const smokeItems = [];
  smokeSources.forEach((src, si) => {
    for (let k = 0; k < 5; k++) {
      smokeItems.push({ x: src.x, y: src.y, z: src.z, phase: k * 0.8 + si * 1.4, si });
    }
  });
  let smokeMesh = null;
  if (smokeItems.length) {
    const smGeo = new THREE.BoxGeometry(0.42, 0.36, 0.42);
    const smMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.25,
      transparent: true, opacity: 0.78, roughness: 1.0,
    });
    smokeMesh = new THREE.InstancedMesh(smGeo, smMat, smokeItems.length);
    smokeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(smokeMesh);
  }

  // HDR emissive lamp/window/gateway cores - hidden during day, bloom at night
  if (nightEmissives.length) {
    const byKey = new Map();
    nightEmissives.forEach((e) => {
      const key = e.color + '_' + e.intensity;
      if (!byKey.has(key)) byKey.set(key, { color: e.color, intensity: e.intensity, items: [] });
      byKey.get(key).items.push(e);
    });
    const eGeo = new THREE.BoxGeometry(1, 1, 1);
    for (const b of byKey.values()) {
      const col = new THREE.Color(b.color).multiplyScalar(b.intensity);
      const mat = new THREE.MeshBasicMaterial({ color: col, toneMapped: false, fog: false, transparent: true, opacity: 0 });
      const inst = new THREE.InstancedMesh(eGeo, mat, b.items.length);
      const dummy = new THREE.Object3D();
      b.items.forEach((e, i) => {
        dummy.position.set(e.x, e.y, e.z);
        dummy.scale.set(e.sx, e.sy, e.sz);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.visible = false;
      group.add(inst);
      nightMeshes.push({ mesh: inst, baseOpacity: 1 });
    }
  }

  // Soft feathered additive glow sprites for lamps/windows/gateways (zero sharp geometry clipping!)
  if (nightGlows.length) {
    const gcv = document.createElement('canvas');
    gcv.width = gcv.height = 128;
    const gctx = gcv.getContext('2d');
    const grad = gctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.28, 'rgba(255,244,200,0.42)');
    grad.addColorStop(0.65, 'rgba(255,228,155,0.12)');
    grad.addColorStop(1.0, 'rgba(255,220,140,0)');
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, 128, 128);
    const glowTex = new THREE.CanvasTexture(gcv);
    nightGlows.forEach((g) => {
      const mat = new THREE.SpriteMaterial({
        map: glowTex,
        color: g.c,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(g.x, g.y, g.z);
      sp.scale.set(g.s * 2.1, g.s * 2.1, 1);
      sp.visible = false;
      sp.renderOrder = 2;
      group.add(sp);
      nightMeshes.push({ mesh: sp, baseOpacity: Math.min(0.65, g.o * 2.2) });
    });
  }

  // Build luminous white voxel cloud group
  const cloudGroup = new THREE.Group();
  cloudGroup.name = 'Clouds';
  group.add(cloudGroup);
  const dummy = new THREE.Object3D();
  clouds.forEach((cl, idx) => {
    const inst = new THREE.InstancedMesh(cloudGeo, cloudMat, cl.cluster.length);
    cl.cluster.forEach((it, i) => {
      dummy.position.set(it.x - cl.x, it.y - cl.y, it.z - cl.z);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, new THREE.Color(it.c));
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = false;
    inst.receiveShadow = !!cl.anchor;
    inst.position.set(cl.x, cl.y, cl.z);
    inst.userData.baseX = cl.x;
    inst.userData.baseY = cl.y;
    inst.userData.phase = cl.phase;
    inst.userData.anchor = !!cl.anchor;
    inst.userData.speed = 0.015 + (idx % 5) * 0.002;
    cloudGroup.add(inst);
  });

  // Floating accent cubes
  const floaterGroup = new THREE.Group();
  floaterGroup.name = 'Floaters';
  group.add(floaterGroup);
  const floaterMeshes = floaters.map((f) => {
    const geo = new THREE.BoxGeometry(f.s, f.s, f.s);
    const mat = new THREE.MeshStandardMaterial({
      color: f.c,
      map: cloudTextures.voxel.map,
      roughness: 0.42,
      metalness: 0.14,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(f.x, f.y, f.z);
    m.rotation.y = rand(f.x * f.z) * Math.PI;
    m.castShadow = true;
    m.userData.baseY = f.y;
    m.userData.phase = f.phase;
    m.userData.amp = f.amp || 0.25;
    floaterGroup.add(m);
    return m;
  });

  // Petals
  let petalMesh = null;
  if (petals.length) {
    const pGeo = new THREE.BoxGeometry(0.18, 0.05, 0.18);
    const pMat = new THREE.MeshStandardMaterial({ color: P.blossomB, roughness: 0.72, emissive: P.blossomA, emissiveIntensity: 0.15 });
    petalMesh = new THREE.InstancedMesh(pGeo, pMat, petals.length);
    petalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(petalMesh);
  }

  // Waterfall falling droplets & splash foam
  const dropGeo = new THREE.BoxGeometry(0.45, 0.48, 0.42);
  const dropMat = new THREE.MeshStandardMaterial({ color: P.water, map: cloudTextures.water.map, transparent: true, opacity: 0.88, roughness: 0.15, metalness: 0.08 });
  const dropMesh = new THREE.InstancedMesh(dropGeo, dropMat, waterfall.count);
  dropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(dropMesh);

  const foamGeo = new THREE.BoxGeometry(0.38, 0.26, 0.38);
  const foamMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.22, transparent: true, opacity: 0.92, roughness: 0.5 });
  const foamMesh = new THREE.InstancedMesh(foamGeo, foamMat, waterfall.count);
  foamMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(foamMesh);

  return {
    group,
    floaters, floaterMeshes,
    rubbleMeshes,
    smokeItems, smokeMesh,
    petals, petalMesh,
    waterfall, dropMesh, foamMesh,
    clouds, cloudGroup, cloudMat,
    markers, interactives, meshes, nightLampPositions,
    setNightMix(mix) {
      nightMeshes.forEach((e) => {
        e.mesh.visible = mix > 0.005;
        e.mesh.material.opacity = e.baseOpacity * mix;
      });
      // Keep clouds luminous pure white by day, soft moonlit silver-blue at night
      cloudMat.emissiveIntensity = 0.42 * (1 - mix) + 0.06 * mix;
      cloudMat.emissive.setHex(0xffffff).lerp(new THREE.Color(0xa6bcff), mix);
      if (smokeMesh) {
        smokeMesh.material.emissiveIntensity = 0.25 * (1 - mix);
      }
    },
  };
}
