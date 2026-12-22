import * as THREE from '../public/vendor/three.module.js';
import { DynamicInstances, rand } from './world.js';
import { PALETTE as P, LAYOUT } from './config.js';

export class BridgeSystem {
  constructor(scene){
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'Bridges';
    scene.add(this.group);

    this.bridges = []; // per-segment
    this.totalSegments = LAYOUT.length - 1;

    for(let i=0;i<this.totalSegments;i++){
      const a = LAYOUT[i].pos;
      const b = LAYOUT[i+1].pos;
      const bridge = this._makeBridge(a,b,i);
      this.bridges.push(bridge);
    }
  }

  _makeBridge(aPos, bPos, index){
    // compute path points between island edges
    const a = new THREE.Vector3(aPos[0], aPos[1]+1.10, aPos[2]);
    const b = new THREE.Vector3(bPos[0], bPos[1]+1.10, bPos[2]);
    const dir = new THREE.Vector3().subVectors(b,a);
    const len = dir.length();
    const dirN = dir.clone().normalize();

    // start/end inset from island centers so bridge meets edge (tuned per island radius)
    const radii = [5.6, 8.2, 6.8, 8.5, 7.2, 7.8, 6.8, 6.2];
    const insetA = (radii[index] || 6.5) - 0.9;
    const insetB = (radii[index+1] || 6.5) - 0.9;
    const start = a.clone().add(dirN.clone().multiplyScalar(insetA));
    const end = b.clone().add(dirN.clone().multiplyScalar(-insetB));
    const span = start.distanceTo(end);

    // slight arc and sideways curve per bridge for personality
    const side = new THREE.Vector3(-dirN.z, 0, dirN.x);
    const curveAmt = (index % 2 === 0 ? 1 : -1) * (0.6 + (index%3)*0.25);
    const archH = 0.9 + (index%2)*0.35;

    // number of plank segments
    const step = 0.72;
    const count = Math.max(10, Math.floor(span/step));
    const points = [];
    const planks = []; // render items
    const railsL = [];
    const railsR = [];
    const details = [];
    for(let i=0;i<=count;i++){
      const t = i/count;
      const p = new THREE.Vector3().lerpVectors(start,end,t);
      // arch
      p.y += Math.sin(t*Math.PI) * archH;
      // sideways curve
      p.add(side.clone().multiplyScalar(Math.sin(t*Math.PI) * curveAmt));
      points.push(p);

      // orientation
      const tPrev = Math.max(0,i-1)/count;
      const tNext = Math.min(count,i+1)/count;
      const pPrev = new THREE.Vector3().lerpVectors(start,end,tPrev).add(side.clone().multiplyScalar(Math.sin(tPrev*Math.PI)*curveAmt));
      pPrev.y += Math.sin(tPrev*Math.PI)*archH;
      const pNext = new THREE.Vector3().lerpVectors(start,end,tNext).add(side.clone().multiplyScalar(Math.sin(tNext*Math.PI)*curveAmt));
      pNext.y += Math.sin(tNext*Math.PI)*archH;
      const tan = new THREE.Vector3().subVectors(pNext,pPrev).normalize();
      const yaw = Math.atan2(tan.x, tan.z);

      // plank (wider, layered)
      planks.push({x:p.x, y:p.y-0.12, z:p.z, sx:2.4, sy:0.26, sz:0.82, rotY:yaw});
      // plank edge trim
      const rxE = Math.cos(yaw)*1.15;
      const rzE = -Math.sin(yaw)*1.15;
      details.push({x:p.x+rxE, y:p.y-0.1, z:p.z+rzE, sx:0.16, sy:0.18, sz:0.86, rotY:yaw, kind:'trim'});
      details.push({x:p.x-rxE, y:p.y-0.1, z:p.z-rzE, sx:0.16, sy:0.18, sz:0.86, rotY:yaw, kind:'trim'});
      // underside support every 3
      if(i%3===0){
        details.push({x:p.x, y:p.y-0.42, z:p.z, sx:1.9, sy:0.18, sz:0.34, rotY:yaw, kind:'support'});
      }

      // rail posts every 2
      if(i%2===0){
        const rx = Math.cos(yaw)*1.08;
        const rz = -Math.sin(yaw)*1.08;
        railsL.push({x:p.x+rx, y:p.y+0.42, z:p.z+rz, sx:0.18, sy:1.0, sz:0.18, rotY:yaw});
        railsR.push({x:p.x-rx, y:p.y+0.42, z:p.z-rz, sx:0.18, sy:1.0, sz:0.18, rotY:yaw});
        // top rope rail
        railsL.push({x:p.x+rx, y:p.y+0.92, z:p.z+rz, sx:0.12, sy:0.12, sz:0.95, rotY:yaw});
        railsR.push({x:p.x-rx, y:p.y+0.92, z:p.z-rz, sx:0.12, sy:0.12, sz:0.95, rotY:yaw});
        // mid rope
        railsL.push({x:p.x+rx, y:p.y+0.58, z:p.z+rz, sx:0.1, sy:0.1, sz:0.95, rotY:yaw});
        railsR.push({x:p.x-rx, y:p.y+0.58, z:p.z-rz, sx:0.1, sy:0.1, sz:0.95, rotY:yaw});
        // post cap
        details.push({x:p.x+rx, y:p.y+1.02, z:p.z+rz, sx:0.24, sy:0.12, sz:0.24, rotY:yaw, kind:'cap'});
        details.push({x:p.x-rx, y:p.y+1.02, z:p.z-rz, sx:0.24, sy:0.12, sz:0.24, rotY:yaw, kind:'cap'});
      }

      // hanging lanterns on a few posts
      if(i%8===4){
        const rx = Math.cos(yaw)*1.08;
        const rz = -Math.sin(yaw)*1.08;
        details.push({x:p.x+rx, y:p.y+0.18, z:p.z+rz, sx:0.22, sy:0.22, sz:0.22, rotY:yaw, kind:'lamp'});
      }
    }

    // end caps so bridge meets islands cleanly (added as details at both ends)
    [ {p:points[0], next:points[1], atStart:true}, {p:points[points.length-1], next:points[points.length-2], atStart:false} ].forEach((e)=>{
      const tan = new THREE.Vector3().subVectors(e.atStart?e.next:e.p, e.atStart?e.p:e.next).normalize();
      const yaw = Math.atan2(tan.x, tan.z);
      for(let ox=-1;ox<=1;ox++){
        for(let oz=-1;oz<=1;oz++){
          const rx = Math.cos(yaw)*ox*0.85 - Math.sin(yaw)*oz*0.85;
          const rz = -Math.sin(yaw)*ox*0.85 - Math.cos(yaw)*oz*0.85;
          details.push({x:e.p.x+rx, y:e.p.y-0.16, z:e.p.z+rz, sx:0.95, sy:0.32, sz:0.95, rotY:yaw, kind:'cap'});
        }
      }
    });

    const plankColor = [P.wood, P.woodDark, P.wood, P.woodDark, P.wood, P.trunk, P.woodDark][index % 7];
    const railColor = [P.woodDark, P.stoneDark, P.woodDark, P.cobaltPanel, P.woodDark, P.stoneDark, P.woodDark][index % 7];
    const trimColor = [P.woodDark, P.trunk, P.woodDark, P.stoneDark, P.woodDark, P.woodDark, P.trunk][index % 7];
    const plankMesh = new DynamicInstances(this.group, plankColor, planks.length);
    const railMeshL = new DynamicInstances(this.group, railColor, railsL.length);
    const railMeshR = new DynamicInstances(this.group, railColor, railsR.length);
    const detailMesh = new DynamicInstances(this.group, trimColor, details.length);

    // start hidden
    plankMesh.setItems(planks);
    plankMesh.mesh.count = 0;
    railMeshL.setItems(railsL);
    railMeshL.mesh.count = 0;
    railMeshR.setItems(railsR);
    railMeshR.mesh.count = 0;
    detailMesh.setItems(details);
    detailMesh.mesh.count = 0;

    return {
      index, a, b, start, end, points, planks, railsL, railsR, details,
      plankMesh, railMeshL, railMeshR, detailMesh,
      progress: 0, // 0..1 built
    };
  }

  // set how much of a bridge is built (0..1)
  setBridgeProgress(index, p){
    const br = this.bridges[index];
    if(!br) return;
    p = Math.max(0, Math.min(1, p));
    if (Math.abs(br.progress - p) < 0.001) return;
    br.progress = p;
    const plankCount = Math.floor(p * br.planks.length);
    br.plankMesh.mesh.count = Math.max(0, Math.min(br.planks.length, plankCount));
    br.plankMesh.mesh.instanceMatrix.needsUpdate = true;
    // rails appear slightly behind planks
    const railP = Math.max(0, (p - 0.05) / 0.95);
    const railCount = Math.floor(railP * br.railsL.length);
    br.railMeshL.mesh.count = Math.max(0, Math.min(br.railsL.length, railCount));
    br.railMeshR.mesh.count = Math.max(0, Math.min(br.railsR.length, railCount));
    br.railMeshL.mesh.instanceMatrix.needsUpdate = true;
    br.railMeshR.mesh.instanceMatrix.needsUpdate = true;
    const detailCount = Math.floor(Math.max(0,(p-0.02)/0.98) * br.details.length);
    br.detailMesh.mesh.count = Math.max(0, Math.min(br.details.length, detailCount));
    br.detailMesh.mesh.instanceMatrix.needsUpdate = true;
  }

  // get point along bridge path at t 0..1, and yaw direction
  sample(index, t){
    const br = this.bridges[index];
    if(!br) return null;
    t = Math.max(0, Math.min(1, t));
    const pts = br.points;
    const f = t * (pts.length - 1);
    const i = Math.floor(f);
    const j = Math.min(pts.length - 1, i + 1);
    const a = (f - i);
    const p = new THREE.Vector3().lerpVectors(pts[i], pts[j], a);
    // tangent
    const i0 = Math.max(0, i-1);
    const j0 = Math.min(pts.length-1, j+1);
    const tan = new THREE.Vector3().subVectors(pts[j0], pts[i0]).normalize();
    const yaw = Math.atan2(tan.x, tan.z);
    return {pos: p, yaw, tangent: tan};
  }

  update(progress){
    // progress is 0..(N-1). For segment i, local = clamp(progress-i,0,1)
    for(let i=0;i<this.bridges.length;i++){
      const local = Math.max(0, Math.min(1, progress - i));
      // build a bit ahead of Sero so the bridge exists underfoot
      const buildP = Math.max(0, Math.min(1, local * 1.15));
      this.setBridgeProgress(i, buildP);
    }
  }

  getBridge(index){ return this.bridges[index]; }
}