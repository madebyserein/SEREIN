import * as THREE from '../public/vendor/three.module.js';
import { PALETTE } from './config.js';
import { getVoxelTextures } from './textures.js';

export function makeBoxGeo(s = 1) { return new THREE.BoxGeometry(s, s, s); }

// Auto-pick a handcrafted procedural texture based on palette color when no explicit texture key is given
function inferTextureKey(colorNum) {
  switch (colorNum) {
    case PALETTE.grassTop:
    case PALETTE.grassMid:
    case PALETTE.grassDark:
    case PALETTE.grassMoss:
    case PALETTE.grassSun:
      return 'grass';
    case PALETTE.dirt:
    case PALETTE.dirtMid:
    case PALETTE.dirtDark:
      return 'dirt';
    case PALETTE.stone:
    case PALETTE.stoneLight:
    case PALETTE.stoneDark:
    case PALETTE.stoneDeep:
      return 'stone';
    case PALETTE.sand:
    case PALETTE.sandDark:
      return 'sand';
    case PALETTE.wood:
    case PALETTE.woodLight:
    case PALETTE.woodDark:
    case PALETTE.trunk:
    case PALETTE.trunkDark:
      return 'wood';
    case PALETTE.roof:
    case PALETTE.roofLight:
    case PALETTE.roofDark:
    case PALETTE.roofSlate:
      return 'roof';
    case PALETTE.wall:
    case PALETTE.wallShade:
    case PALETTE.wallWarm:
    case PALETTE.ivory:
      return 'plaster';
    case PALETTE.leaf:
    case PALETTE.leafMid:
    case PALETTE.leafDark:
    case PALETTE.leafLight:
      return 'leaf';
    case PALETTE.blossomA:
    case PALETTE.blossomB:
    case PALETTE.blossomC:
      return 'blossom';
    case PALETTE.water:
    case PALETTE.waterDeep:
      return 'water';
    case PALETTE.gold:
    case PALETTE.brass:
    case PALETTE.charcoal:
    case PALETTE.cobaltPanel:
      return 'metal';
    case PALETTE.cloud:
    case PALETTE.cloudSoft:
    case PALETTE.cloudShade:
      return 'cloud';
    default:
      return 'voxel';
  }
}

export class InstancedBuilder {
  constructor(scene) {
    this.scene = scene;
    this.builders = new Map(); // key -> {color, texKey, items:[]}
    this.meshes = [];
    this.textures = getVoxelTextures();
  }

  add(color, x, y, z, sx = 1, sy = 1, sz = 1, rotY = 0, texKey = null, rotX = 0, rotZ = 0) {
    const cNum = typeof color === 'number' ? color : new THREE.Color(color).getHex();
    const resolvedTex = texKey || inferTextureKey(cNum);
    const key = `${resolvedTex}_${cNum.toString(16)}`;
    if (!this.builders.has(key)) {
      this.builders.set(key, { color: cNum, texKey: resolvedTex, items: [] });
    }
    this.builders.get(key).items.push({ x, y, z, sx, sy, sz, rotX, rotY, rotZ });
  }

  build(materialProps = {}) {
    const geo = makeBoxGeo(1);
    const dummy = new THREE.Object3D();
    for (const [, b] of this.builders) {
      const preset = this.textures[b.texKey] || this.textures.voxel;
      const isWater = b.texKey === 'water';
      const isGlass = b.texKey === 'glass';
      const mat = new THREE.MeshStandardMaterial({
        color: b.color,
        map: preset.map || null,
        bumpMap: preset.bumpMap || null,
        bumpScale: preset.bumpScale || 0,
        roughness: preset.roughness !== undefined ? preset.roughness : 0.62,
        metalness: preset.metalness !== undefined ? preset.metalness : 0.05,
        transparent: !!preset.transparent,
        opacity: preset.opacity !== undefined ? preset.opacity : 1.0,
        envMapIntensity: preset.envMapIntensity !== undefined ? preset.envMapIntensity : (isGlass || isWater ? 1.5 : 0.68),
        ...materialProps,
      });
      const mesh = new THREE.InstancedMesh(geo, mat, b.items.length);
      mesh.castShadow = !isWater;
      mesh.receiveShadow = true;
      b.items.forEach((it, i) => {
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(it.rotX || 0, it.rotY || 0, it.rotZ || 0);
        dummy.scale.set(it.sx, it.sy, it.sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.userData.items = b.items;
      mesh.userData.color = b.color;
      mesh.userData.texKey = b.texKey;
      this.scene.add(mesh);
      this.meshes.push(mesh);
    }
    return this.meshes;
  }
}

// A dynamic instanced mesh for a set that grows/shrinks (bridges)
export class DynamicInstances {
  constructor(scene, color, maxCount, materialProps = {}, texKey = null) {
    this.scene = scene;
    this.max = maxCount;
    this.geo = makeBoxGeo(1);
    const textures = getVoxelTextures();
    const cNum = typeof color === 'number' ? color : new THREE.Color(color).getHex();
    const preset = textures[texKey || inferTextureKey(cNum)] || textures.voxel;
    this.mat = new THREE.MeshStandardMaterial({
      color: cNum,
      map: preset.map || null,
      bumpMap: preset.bumpMap || null,
      bumpScale: preset.bumpScale || 0,
      roughness: preset.roughness !== undefined ? preset.roughness : 0.58,
      metalness: preset.metalness !== undefined ? preset.metalness : 0.06,
      envMapIntensity: preset.envMapIntensity !== undefined ? preset.envMapIntensity : 0.70,
      ...materialProps,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, Math.max(1, maxCount));
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.dummy = new THREE.Object3D();
  }

  setItems(items) {
    const n = Math.min(items.length, this.max);
    this.mesh.count = n;
    for (let i = 0; i < n; i++) {
      const it = items[i];
      this.dummy.position.set(it.x, it.y, it.z);
      this.dummy.rotation.set(it.rotX || 0, it.rotY || 0, it.rotZ || 0);
      this.dummy.scale.set(it.sx || 1, it.sy || 1, it.sz || 1);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  setCount(n) {
    this.mesh.count = clampInt(n, 0, this.max);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

function clampInt(v, a, b) { return Math.max(a, Math.min(b, v | 0)); }

export function rand(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}
