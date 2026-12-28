import * as THREE from '../public/vendor/three.module.js';

function hash(x, y, seed = 0) {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function makeCanvas(size = 32) {
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  return { cv, ctx: cv.getContext('2d') };
}

function finalizeTex(cv, isColor = true, crisp = false) {
  const tex = new THREE.CanvasTexture(cv);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  // Smooth mipmapped filtering eliminates harsh jagged shimmering on angled 3D faces
  // while preserving crisp carved stone, wood planks, roof shingles, and leaf clusters
  tex.magFilter = crisp ? THREE.NearestFilter : THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function drawCleanBevel(ctx, s, lightAlpha = 0.22, darkAlpha = 0.12, w = 1) {
  ctx.fillStyle = `rgba(255,255,255,${lightAlpha})`;
  ctx.fillRect(0, 0, s, w);
  ctx.fillRect(0, 0, w, s);
  ctx.fillStyle = `rgba(20,30,64,${darkAlpha})`;
  ctx.fillRect(0, s - w, s, w);
  ctx.fillRect(s - w, 0, w, s);
}

function buildTex(size, drawFn, isColor = true, crisp = false) {
  const { cv, ctx } = makeCanvas(size);
  drawFn(ctx, size);
  return finalizeTex(cv, isColor, crisp);
}

let _cache = null;

export function getVoxelTextures() {
  if (_cache) return _cache;

  const S = 32; // Crisp 32x32 Faithful-style voxel textures (structured clusters, zero harsh dot static!)

  // 1. Default sculpted architectural voxel (soft 2x2 micro-blocks + crisp bevel)
  const voxelMap = buildTex(S, (ctx, s) => {
    for (let y = 0; y < s; y += 2) {
      for (let x = 0; x < s; x += 2) {
        const v = 244 + Math.floor((hash(x, y, 1) - 0.5) * 14);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    drawCleanBevel(ctx, s, 0.26, 0.11, 2);
  });

  const bevelBump = buildTex(S, (ctx, s) => {
    ctx.fillStyle = '#dcdcdc';
    ctx.fillRect(0, 0, s, s);
    for (let y = 2; y < s - 2; y += 2) {
      for (let x = 2; x < s - 2; x += 2) {
        const v = 216 + Math.floor((hash(x, y, 11) - 0.5) * 16);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    ctx.strokeStyle = '#8e8e8e';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, s - 2, s - 2);
  }, false);

  // 2. Grass turf (organic 2x2/2x4 blade clusters with gentle contrast — lush, never noisy)
  const grassMap = buildTex(S, (ctx, s) => {
    for (let y = 0; y < s; y += 2) {
      for (let x = 0; x < s; x += 2) {
        const r = hash(x * 0.5, y * 0.5, 2);
        const v = r > 0.72 ? 252 : (r > 0.35 ? 240 : 226);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    // subtle vertical grass blade strokes
    for (let i = 0; i < 10; i++) {
      const bx = Math.floor(hash(i, 1, 21) * (s / 2 - 2)) * 2 + 2;
      const by = Math.floor(hash(i, 2, 21) * (s / 2 - 3)) * 2 + 2;
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(bx, by, 2, 4);
      ctx.fillStyle = 'rgba(18,52,18,0.08)';
      ctx.fillRect(bx, by + 4, 2, 2);
    }
    drawCleanBevel(ctx, s, 0.22, 0.10, 1);
  });

  // 3. Stratified earth / dirt (warm organic bands + soft 2x2 soil clods)
  const dirtMap = buildTex(S, (ctx, s) => {
    for (let y = 0; y < s; y += 2) {
      const band = (y % 8 === 0) ? -10 : (y % 6 === 0 ? 6 : 0);
      for (let x = 0; x < s; x += 2) {
        const r = hash(x * 0.5, y * 0.5, 3);
        const v = Math.max(200, Math.min(255, Math.floor(236 + band + (r - 0.5) * 16)));
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    drawCleanBevel(ctx, s, 0.16, 0.12, 1);
  });

  // 4. Carved ashlar stone / cobblestone blocks (distinct masonry courses + clean mortar seams)
  const stoneMap = buildTex(S, (ctx, s) => {
    for (let row = 0; row < 2; row++) {
      const y0 = row * 16;
      const shift = row * 10;
      for (let col = -1; col < 3; col++) {
        const x0 = col * 16 + shift;
        const tone = 236 + Math.floor((hash(col, row, 4) - 0.5) * 18);
        ctx.fillStyle = `rgb(${tone},${tone},${tone})`;
        ctx.fillRect(x0, y0, 16, 16);
        // subtle 2x2 stone grain inside each block
        for (let py = 2; py < 14; py += 2) {
          for (let px = 2; px < 14; px += 2) {
            const d = Math.floor((hash(x0 + px, y0 + py, 44) - 0.5) * 10);
            ctx.fillStyle = `rgb(${tone + d},${tone + d},${tone + d})`;
            ctx.fillRect(x0 + px, y0 + py, 2, 2);
          }
        }
        // top highlight & crisp mortar line
        ctx.fillStyle = 'rgba(255,255,255,0.20)';
        ctx.fillRect(x0 + 1, y0 + 1, 14, 1);
        ctx.fillStyle = 'rgba(22,30,54,0.20)';
        ctx.fillRect(x0, y0 + 15, 16, 1);
        ctx.fillRect(x0 + 15, y0, 1, 16);
      }
    }
    drawCleanBevel(ctx, s, 0.20, 0.12, 1);
  });

  const stoneBump = buildTex(S, (ctx, s) => {
    ctx.fillStyle = '#dadada';
    ctx.fillRect(0, 0, s, s);
    for (let row = 0; row < 2; row++) {
      const y0 = row * 16;
      const shift = row * 10;
      ctx.fillStyle = '#7a7a7a';
      ctx.fillRect(0, y0 + 15, s, 1);
      for (let col = 0; col < 3; col++) {
        ctx.fillRect((col * 16 + shift + 15) % s, y0, 1, 16);
      }
    }
  }, false);

  // 5. Wind-rippled sand
  const sandMap = buildTex(S, (ctx, s) => {
    for (let y = 0; y < s; y += 2) {
      for (let x = 0; x < s; x += 2) {
        const wave = Math.sin(x * 0.25 + y * 0.45) * 8;
        const v = Math.max(216, Math.min(255, Math.floor(242 + wave + (hash(x, y, 5) - 0.5) * 8)));
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    drawCleanBevel(ctx, s, 0.16, 0.08, 1);
  });

  // 6. Timber planks (4 distinct horizontal boards + smooth long wood grain + nail accents)
  const woodMap = buildTex(S, (ctx, s) => {
    for (let row = 0; row < 4; row++) {
      const y0 = row * 8;
      const base = 236 + Math.floor((hash(row, 1, 6) - 0.5) * 14);
      for (let y = 0; y < 8; y += 2) {
        for (let x = 0; x < s; x += 2) {
          const streak = Math.sin((x + row * 11) * 0.22 + y * 0.35) * 7;
          const v = Math.max(200, Math.min(255, Math.floor(base + streak)));
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x, y0 + y, 2, 2);
        }
      }
      // plank seam + highlight
      ctx.fillStyle = 'rgba(28,14,6,0.22)';
      ctx.fillRect(0, y0 + 7, s, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(0, y0, s, 1);
      // subtle end-joint per board
      const jx = ((row * 13 + 6) % (s - 4)) + 2;
      ctx.fillStyle = 'rgba(28,14,6,0.18)';
      ctx.fillRect(jx, y0, 1, 8);
    }
    drawCleanBevel(ctx, s, 0.18, 0.12, 1);
  });

  const woodBump = buildTex(S, (ctx, s) => {
    ctx.fillStyle = '#dcdcdc';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#7c7c7c';
    for (let y0 = 7; y0 < s; y0 += 8) ctx.fillRect(0, y0, s, 1);
  }, false);

  // 7. Overlapping ceramic / terracotta roof shingles
  const roofMap = buildTex(S, (ctx, s) => {
    for (let row = 0; row < 4; row++) {
      const y0 = row * 8;
      const shift = (row % 2) * 4;
      for (let col = -1; col < 5; col++) {
        const x0 = col * 8 + shift;
        const tone = 236 + Math.floor((hash(col, row, 7) - 0.5) * 18);
        ctx.fillStyle = `rgb(${tone},${tone},${tone})`;
        ctx.fillRect(x0, y0, 8, 8);
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(x0, y0, 7, 2);
        ctx.fillStyle = 'rgba(24,8,14,0.24)';
        ctx.fillRect(x0, y0 + 7, 8, 1);
        ctx.fillRect(x0 + 7, y0, 1, 8);
      }
    }
  });

  const roofBump = buildTex(S, (ctx, s) => {
    ctx.fillStyle = '#d0d0d0';
    ctx.fillRect(0, 0, s, s);
    for (let row = 0; row < 4; row++) {
      const y0 = row * 8;
      ctx.fillStyle = '#f0f0f0';
      ctx.fillRect(0, y0, s, 3);
      ctx.fillStyle = '#6c6c6c';
      ctx.fillRect(0, y0 + 7, s, 1);
    }
  }, false);

  // 8. Architectural plaster / stucco cottage wall (subtle masonry weave + clean bevel)
  const plasterMap = buildTex(S, (ctx, s) => {
    for (let y = 0; y < s; y += 2) {
      for (let x = 0; x < s; x += 2) {
        const v = 246 + Math.floor((hash(x * 0.5, y * 0.5, 8) - 0.5) * 10);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    drawCleanBevel(ctx, s, 0.26, 0.10, 2);
  });

  // 9. Lush clustered voxel foliage (2x2 & 4x4 leaf groups, gentle light/shadow contrast)
  const leafMap = buildTex(S, (ctx, s) => {
    for (let y = 0; y < s; y += 2) {
      for (let x = 0; x < s; x += 2) {
        const r = hash(Math.floor(x / 4), Math.floor(y / 4), 9);
        const r2 = hash(x, y, 99);
        const v = Math.round(228 + (r - 0.5) * 24 + (r2 - 0.5) * 10);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    [[4, 4], [18, 6], [8, 20], [22, 22]].forEach(([lx, ly]) => {
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(lx, ly, 4, 4);
    });
    drawCleanBevel(ctx, s, 0.18, 0.10, 1);
  });

  // 10. Luminous water caustics
  const waterMap = buildTex(S, (ctx, s) => {
    for (let y = 0; y < s; y += 2) {
      for (let x = 0; x < s; x += 2) {
        const w = Math.sin(x * 0.35 + y * 0.3) + Math.cos(x * 0.25 - y * 0.4);
        const v = w > 1.0 ? 255 : (w > 0.2 ? 238 : 220);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.fillRect(4, 8, 8, 2);
    ctx.fillRect(18, 20, 10, 2);
  }, true, false);

  // 11. Brushed architectural metal with corner rivets
  const metalMap = buildTex(S, (ctx, s) => {
    for (let y = 0; y < s; y += 2) {
      const band = Math.floor(Math.sin(y * 0.35) * 6);
      for (let x = 0; x < s; x += 2) {
        const v = 240 + band;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    drawCleanBevel(ctx, s, 0.34, 0.16, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    [[4, 4], [s - 6, 4], [4, s - 6], [s - 6, s - 6]].forEach(([rx, ry]) => ctx.fillRect(rx, ry, 2, 2));
  });

  // 12. Pure silky white clouds (smooth, zero grain)
  const cloudMap = buildTex(S, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.75, '#fbfdff');
    g.addColorStop(1, '#f0f5ff');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }, true, false);

  _cache = {
    voxel:   { map: voxelMap,   bumpMap: bevelBump, bumpScale: 0.018, roughness: 0.56, metalness: 0.06, envMapIntensity: 0.72 },
    grass:   { map: grassMap,   bumpMap: bevelBump, bumpScale: 0.020, roughness: 0.70, metalness: 0.02, envMapIntensity: 0.55 },
    dirt:    { map: dirtMap,    bumpMap: bevelBump, bumpScale: 0.022, roughness: 0.78, metalness: 0.02, envMapIntensity: 0.42 },
    stone:   { map: stoneMap,   bumpMap: stoneBump, bumpScale: 0.038, roughness: 0.60, metalness: 0.06, envMapIntensity: 0.68 },
    sand:    { map: sandMap,    bumpMap: bevelBump, bumpScale: 0.016, roughness: 0.72, metalness: 0.02, envMapIntensity: 0.50 },
    wood:    { map: woodMap,    bumpMap: woodBump,  bumpScale: 0.030, roughness: 0.62, metalness: 0.04, envMapIntensity: 0.60 },
    roof:    { map: roofMap,    bumpMap: roofBump,  bumpScale: 0.042, roughness: 0.48, metalness: 0.08, envMapIntensity: 0.90 },
    plaster: { map: plasterMap, bumpMap: bevelBump, bumpScale: 0.016, roughness: 0.58, metalness: 0.04, envMapIntensity: 0.68 },
    leaf:    { map: leafMap,    bumpMap: bevelBump, bumpScale: 0.018, roughness: 0.68, metalness: 0.02, envMapIntensity: 0.58 },
    blossom: { map: leafMap,    bumpMap: bevelBump, bumpScale: 0.016, roughness: 0.62, metalness: 0.03, envMapIntensity: 0.68 },
    water:   { map: waterMap,   bumpMap: null,      bumpScale: 0,     roughness: 0.06, metalness: 0.16, envMapIntensity: 1.55, transparent: true, opacity: 0.84 },
    metal:   { map: metalMap,   bumpMap: bevelBump, bumpScale: 0.018, roughness: 0.28, metalness: 0.45, envMapIntensity: 1.35 },
    glass:   { map: waterMap,   bumpMap: null,      bumpScale: 0,     roughness: 0.05, metalness: 0.35, envMapIntensity: 1.65 },
    cloud:   { map: cloudMap,   bumpMap: null,      bumpScale: 0,     roughness: 0.92, metalness: 0.0,  envMapIntensity: 0.35 },
  };
  return _cache;
}
