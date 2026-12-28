import * as THREE from '../public/vendor/three.module.js';
import { GLTFLoader } from '../public/vendor/GLTFLoader.js';
import seroGlbBinary from '../public/models/sero.glb';

export class Sero {
  constructor(scene, opts = {}){
    this.scene = scene;
    this.opts = opts;
    this.root = new THREE.Group();
    this.root.name = 'SeroRoot';
    this.scene.add(this.root);

    this.model = null;
    this.mixer = null;
    this.actions = {};
    this.current = null;
    this.currentName = '';
    this.ready = false;
    this.lookTarget = new THREE.Vector3();
    this.headBone = null;
    this.headNode = null;
    this.tmp = new THREE.Vector3();
  }

  load(onProgress){
    return new Promise((resolve, reject) => {
      const loader = new GLTFLoader();
      const onLoaded = (gltf) => {
        try {
          this.model = gltf.scene;
          this.model.traverse((obj) => {
            if (obj.isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
              if (obj.material) {
                obj.material.metalness = 0.05;
                obj.material.roughness = 0.42;
                obj.material.envMapIntensity = 0.85;
                obj.material.needsUpdate = true;
              }
            }
            if (obj.name && obj.name.toLowerCase().includes('head')) this.headNode = obj;
          });

          this.model.position.set(0, 0, 0);
          this.model.rotation.set(0, 0, 0);
          this.root.add(this.model);

          this.mixer = new THREE.AnimationMixer(this.model);
          const clipNames = ['idle','wave','walk','jump','celebrate','think'];
          const byName = {};
          (gltf.animations || []).forEach(c => { byName[c.name.toLowerCase()] = c; });
          clipNames.forEach(name => {
            const clip = byName[name] || (gltf.animations||[]).find(c => c.name.toLowerCase().includes(name));
            if (clip) {
              const action = this.mixer.clipAction(clip);
              action.enabled = true;
              action.clampWhenFinished = false;
              action.setLoop(THREE.LoopRepeat, Infinity);
              if (name === 'jump') { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
              this.actions[name] = action;
            }
          });

          if (!this.actions.idle && gltf.animations && gltf.animations[0]) {
            this.actions.idle = this.mixer.clipAction(gltf.animations[0]);
          }

          this.ready = true;
          if (onProgress) onProgress(1);
          resolve(this);
        } catch (err) {
          reject(err);
        }
      };
      const onError = (err) => {
        // Fallback to relative file path if embedded buffer ever fails
        loader.load('./public/models/sero.glb', onLoaded, undefined, () => reject(err));
      };

      if (onProgress) onProgress(0.6);
      try {
        let buffer = null;
        if (seroGlbBinary instanceof ArrayBuffer) {
          buffer = seroGlbBinary;
        } else if (seroGlbBinary && seroGlbBinary.buffer) {
          buffer = seroGlbBinary.buffer.slice(seroGlbBinary.byteOffset, seroGlbBinary.byteOffset + seroGlbBinary.byteLength);
        }
        if (!buffer) throw new Error('Embedded GLB unavailable');
        loader.parse(buffer, '', onLoaded, onError);
      } catch (err) {
        onError(err);
      }
    });
  }

  play(name, fade = 0.35){
    if(!this.ready) return;
    const next = this.actions[name] || this.actions.idle;
    if(!next) return;
    if(this.current === next && this.currentName === name) return;

    if (this.current && this.current !== next) {
      this.current.fadeOut(fade);
    }
    next.reset();
    next.fadeIn(fade);
    next.play();
    this.current = next;
    this.currentName = name;
  }

  replay(name, fade=0.2){
    if(!this.ready) return;
    const next = this.actions[name] || this.actions.idle;
    if(!next) return;
    if(this.current && this.current !== next) this.current.fadeOut(fade);
    next.reset();
    next.fadeIn(fade);
    next.play();
    this.current = next;
    this.currentName = name;
  }

  update(dt){
    if(this.mixer) this.mixer.update(dt);
  }

  setPosition(x,y,z){ this.root.position.set(x,y,z); }
  setRotationY(y){ this.root.rotation.y = y; }

  lookAtPointer(targetVec3, strength=0.08){
    if(!this.model) return;
    if(this.headNode){
      this.tmp.copy(targetVec3);
      const local = this.root.worldToLocal(this.tmp.clone());
      const dx = local.x - (this.headNode.position.x);
      const dz = local.z - (this.headNode.position.z);
      const targetY = Math.atan2(dx, dz) * 0.18 * strength * 10;
      this.headNode.rotation.y += (clamp(targetY, -0.5, 0.5) - this.headNode.rotation.y) * 0.08;
    }
  }

  getWorldPosition(out){
    out = out || new THREE.Vector3();
    this.root.getWorldPosition(out);
    return out;
  }
}
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
