import * as THREE from '../public/vendor/three.module.js';
import { LAYOUT, PALETTE } from './config.js';

export function makeBoxGeo(s=1){ return new THREE.BoxGeometry(s,s,s); }

export class InstancedBuilder {
  constructor(scene){
    this.scene = scene;
    this.builders = new Map(); // key -> {color, items:[]}
    this.meshes = [];
  }
  add(color, x,y,z, sx=1,sy=1,sz=1, rotY=0, meta=null){
    const key = typeof color === 'number' ? color.toString(16) : color;
    if(!this.builders.has(key)) this.builders.set(key, {color, items:[]});
    this.builders.get(key).items.push({x,y,z,sx,sy,sz,rotY,meta});
  }
  build(materialProps={}){
    const geo = makeBoxGeo(1);
    for(const [,b] of this.builders){
      const mat = new THREE.MeshStandardMaterial({color:b.color, roughness:0.78, metalness:0.06, flatShading:true, ...materialProps});
      const mesh = new THREE.InstancedMesh(geo, mat, b.items.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      const dummy = new THREE.Object3D();
      b.items.forEach((it, i)=>{
        dummy.position.set(it.x,it.y,it.z);
        dummy.rotation.set(0,it.rotY||0,0);
        dummy.scale.set(it.sx,it.sy,it.sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.userData.items = b.items;
      mesh.userData.color = b.color;
      this.scene.add(mesh);
      this.meshes.push(mesh);
    }
    return this.meshes;
  }
}

// A dynamic instanced mesh for a set that grows/shrinks (bridges)
export class DynamicInstances {
  constructor(scene, color, maxCount, materialProps={}){
    this.scene = scene;
    this.max = maxCount;
    this.geo = makeBoxGeo(1);
    this.mat = new THREE.MeshStandardMaterial({color, roughness:0.72, metalness:0.05, flatShading:true, ...materialProps});
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, maxCount);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.dummy = new THREE.Object3D();
  }
  setItems(items){
    const n = Math.min(items.length, this.max);
    this.mesh.count = n;
    for(let i=0;i<n;i++){
      const it = items[i];
      this.dummy.position.set(it.x,it.y,it.z);
      this.dummy.rotation.set(0,it.rotY||0,0);
      this.dummy.scale.set(it.sx||1,it.sy||1,it.sz||1);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  setCount(n){ this.mesh.count = clampInt(n,0,this.max); this.mesh.instanceMatrix.needsUpdate = true; }
}
function clampInt(v,a,b){ return Math.max(a, Math.min(b, v|0)); }

export function rand(seed){
  // deterministic hash
  const x = Math.sin(seed*127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}