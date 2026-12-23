import * as THREE from '../public/vendor/three.module.js';
import { GLTFLoader } from '../public/vendor/GLTFLoader.js';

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
    this.headBone = null; // no real head bone name; we'll use head mesh node if found
    this.headNode = null;
    this.tmp = new THREE.Vector3();
  }

  load(onProgress){
    return new Promise((resolve, reject) => {
      const loader = new GLTFLoader();
      loader.load('./public/models/sero.glb', (gltf) => {
        this.model = gltf.scene;
        this.model.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            // keep original materials; ensure crisp, tactile response under directional sun + sky fill
            if (obj.material) {
              obj.material.metalness = 0.08;
              obj.material.roughness = 0.48;
              obj.material.envMapIntensity = 0.95;
              obj.material.needsUpdate = true;
            }
          }
          if (obj.name && obj.name.toLowerCase().includes('head')) this.headNode = obj;
        });

        // The model's authored size is ~2 units tall (bounds -0.6..1.26 y localish) which fits our world scale.
        // Center/ground it: the GLB nodes are already positioned (body at y=0.45 etc). We'll keep as authored.
        this.model.position.set(0, 0, 0);
        this.model.rotation.set(0, 0, 0);
        this.root.add(this.model);

        // Animations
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
            // jump/celebrate/wave feel nicer when they can finish? but we use them as states; keep repeat for simplicity and control via crossfade.
            if (name === 'jump') { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
            if (name === 'celebrate') { action.setLoop(THREE.LoopRepeat, Infinity); }
            if (name === 'wave') { action.setLoop(THREE.LoopRepeat, Infinity); }
            this.actions[name] = action;
          }
        });

        // Fallback: if some name missing, map to first available
        if (!this.actions.idle && gltf.animations && gltf.animations[0]) {
          this.actions.idle = this.mixer.clipAction(gltf.animations[0]);
        }

        this.ready = true;
        resolve(this);
      }, (xhr) => {
        if (onProgress) {
          const total = xhr.total || 61080; // glb size approx
          onProgress(xhr.loaded / total);
        }
      }, (err) => reject(err));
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

  // force play even if same (for jump re-trigger)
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

  // gentle look toward a world point by rotating the whole character a bit (subtle) or head node
  lookAtPointer(targetVec3, strength=0.08){
    if(!this.model) return;
    // subtle head turn if head node exists
    if(this.headNode){
      // compute local direction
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