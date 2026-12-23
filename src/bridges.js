import * as THREE from '../public/vendor/three.module.js';
import { DynamicInstances, rand } from './world.js';
import { PALETTE as P, LAYOUT } from './config.js';

export class BridgeSystem {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'Bridges';
    scene.add(this.group);

    this.bridges = [];
    this.totalSegments = LAYOUT.length - 1;

    for (let i = 0; i < this.totalSegments; i++) {
      const a = LAYOUT[i].pos;
      const b = LAYOUT[i + 1].pos;
      this.bridges.push(this._makeBridge(a, b, i));
    }
  }

  _makeBridge(aPos, bPos, index) {
    const a = new THREE.Vector3(aPos[0], aPos[1] + 1.12, aPos[2]);
    const b = new THREE.Vector3(bPos[0], bPos[1] + 1.12, bPos[2]);
    const dir = new THREE.Vector3().subVectors(b, a);
    const dirN = dir.clone().normalize();

    const radii = [5.6, 8.2, 6.8, 8.5, 7.2, 7.8, 6.8, 6.2];
    const insetA = (radii[index] || 6.5) - 0.95;
    const insetB = (radii[index + 1] || 6.5) - 0.95;
    const start = a.clone().add(dirN.clone().multiplyScalar(insetA));
    const end = b.clone().add(dirN.clone().multiplyScalar(-insetB));
    const span = start.distanceTo(end);

    const side = new THREE.Vector3(-dirN.z, 0, dirN.x);
    const curveAmt = (index % 2 === 0 ? 1 : -1) * (0.65 + (index % 3) * 0.28);
    const archH = 1.05 + (index % 2) * 0.32;

    const step = 0.68;
    const count = Math.max(12, Math.floor(span / step));
    const points = [];
    const yaws = [];
    const pitches = [];

    const planks = [];
    const planksAlt = [];
    const railsL = [];
    const railsR = [];
    const ropes = [];
    const stonePiers = [];
    const brassTrim = [];
    const lamps = [];

    const sampleCurve = (t) => {
      const p = new THREE.Vector3().lerpVectors(start, end, t);
      p.y += Math.sin(t * Math.PI) * archH;
      p.add(side.clone().multiplyScalar(Math.sin(t * Math.PI) * curveAmt));
      return p;
    };

    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const p = sampleCurve(t);
      const pPrev = sampleCurve(Math.max(0, i - 1) / count);
      const pNext = sampleCurve(Math.min(count, i + 1) / count);
      const tan = new THREE.Vector3().subVectors(pNext, pPrev).normalize();
      const yaw = Math.atan2(tan.x, tan.z);
      const horiz = Math.hypot(tan.x, tan.z) || 1;
      const pitch = -Math.atan2(tan.y, horiz);

      points.push(p);
      yaws.push(yaw);
      pitches.push(pitch);

      const wob = (rand(index * 47 + i * 13) - 0.5) * 0.04;
      const plankItem = {
        x: p.x, y: p.y - 0.12 + wob * 0.5, z: p.z,
        sx: 2.55 + wob * 2.2, sy: 0.26, sz: 0.72,
        rotX: pitch, rotY: yaw,
      };
      if (i % 3 === 1) planksAlt.push(plankItem);
      else planks.push(plankItem);

      // continuous side curb / edge stringer timbers
      const rxE = Math.cos(yaw) * 1.24;
      const rzE = -Math.sin(yaw) * 1.24;
      brassTrim.push({ x: p.x + rxE, y: p.y - 0.06, z: p.z + rzE, sx: 0.18, sy: 0.28, sz: 0.80, rotX: pitch, rotY: yaw });
      brassTrim.push({ x: p.x - rxE, y: p.y - 0.06, z: p.z - rzE, sx: 0.18, sy: 0.28, sz: 0.80, rotX: pitch, rotY: yaw });

      // underside curved arch truss beams & transverse cross-beams
      const archSag = Math.sin(t * Math.PI) * 0.52;
      const trussY = p.y - 0.44 - (1 - Math.sin(t * Math.PI)) * 0.26;
      const rxT = Math.cos(yaw) * 0.96;
      const rzT = -Math.sin(yaw) * 0.96;
      if (i % 2 === 0) {
        planksAlt.push({ x: p.x, y: p.y - 0.40, z: p.z, sx: 2.35, sy: 0.22, sz: 0.30, rotY: yaw });
        // vertical strut connecting arch beam up to deck
        if (i > 0 && i < count) {
          const strutH = Math.max(0.22, p.y - trussY);
          brassTrim.push({ x: p.x + rxT, y: (p.y + trussY) * 0.5 - 0.1, z: p.z + rzT, sx: 0.14, sy: strutH, sz: 0.14, rotY: yaw });
          brassTrim.push({ x: p.x - rxT, y: (p.y + trussY) * 0.5 - 0.1, z: p.z - rzT, sx: 0.14, sy: strutH, sz: 0.14, rotY: yaw });
        }
      }
      // arch rib under both sides
      brassTrim.push({ x: p.x + rxT, y: trussY - 0.06 + archSag * 0.05, z: p.z + rzT, sx: 0.18, sy: 0.22, sz: 0.82, rotX: pitch * 1.15, rotY: yaw });
      brassTrim.push({ x: p.x - rxT, y: trussY - 0.06 + archSag * 0.05, z: p.z - rzT, sx: 0.18, sy: 0.22, sz: 0.82, rotX: pitch * 1.15, rotY: yaw });

      // rail posts every 2 planks
      if (i % 2 === 0) {
        const isEnd = i === 0 || i === count;
        const postH = isEnd ? 1.38 : 1.08;
        const rx = Math.cos(yaw) * 1.16;
        const rz = -Math.sin(yaw) * 1.16;
        railsL.push({ x: p.x + rx, y: p.y + postH * 0.5 - 0.04, z: p.z + rz, sx: isEnd ? 0.26 : 0.18, sy: postH, sz: isEnd ? 0.26 : 0.18, rotY: yaw });
        railsR.push({ x: p.x - rx, y: p.y + postH * 0.5 - 0.04, z: p.z - rz, sx: isEnd ? 0.26 : 0.18, sy: postH, sz: isEnd ? 0.26 : 0.18, rotY: yaw });
        // stepped post caps
        brassTrim.push({ x: p.x + rx, y: p.y + postH + 0.02, z: p.z + rz, sx: isEnd ? 0.34 : 0.24, sy: 0.11, sz: isEnd ? 0.34 : 0.24, rotY: yaw });
        brassTrim.push({ x: p.x - rx, y: p.y + postH + 0.02, z: p.z - rz, sx: isEnd ? 0.34 : 0.24, sy: 0.11, sz: isEnd ? 0.34 : 0.24, rotY: yaw });
        if (isEnd) {
          stonePiers.push({ x: p.x + rx, y: p.y + postH + 0.14, z: p.z + rz, sx: 0.22, sy: 0.16, sz: 0.22, rotY: yaw });
          stonePiers.push({ x: p.x - rx, y: p.y + postH + 0.14, z: p.z - rz, sx: 0.22, sy: 0.16, sz: 0.22, rotY: yaw });
        }
      }

      // hanging brass lanterns on mid-arch posts and alternating sides
      if (i > 1 && i < count - 1 && i % 6 === 2) {
        const sgn = ((i / 6) | 0) % 2 === 0 ? 1 : -1;
        const rx = Math.cos(yaw) * 1.16 * sgn;
        const rz = -Math.sin(yaw) * 1.16 * sgn;
        const lx = p.x + rx;
        const ly = p.y + 1.32;
        const lz = p.z + rz;
        // post extension & lantern cap
        railsL.push({ x: lx, y: ly - 0.10, z: lz, sx: 0.12, sy: 0.34, sz: 0.12, rotY: yaw });
        brassTrim.push({ x: lx, y: ly + 0.16, z: lz, sx: 0.42, sy: 0.10, sz: 0.42, rotY: yaw });
        brassTrim.push({ x: lx, y: ly - 0.14, z: lz, sx: 0.36, sy: 0.08, sz: 0.36, rotY: yaw });
        lamps.push({ x: lx, y: ly + 0.01, z: lz, sx: 0.26, sy: 0.26, sz: 0.26, rotY: yaw });
      }
    }

    // Smooth oriented handrails & sagging ropes strictly spanning post -> next post
    const postIdx = [];
    for (let i = 0; i <= count; i++) if (i % 2 === 0) postIdx.push(i);
    for (let k = 0; k < postIdx.length - 1; k++) {
      const i0 = postIdx[k];
      const i1 = postIdx[k + 1];
      const p0 = points[i0];
      const p1 = points[i1];
      const y0 = yaws[i0];
      const y1 = yaws[i1];
      [-1, 1].forEach((sgn) => {
        const a0 = new THREE.Vector3(p0.x + Math.cos(y0) * 1.16 * sgn, p0.y + 0.92, p0.z - Math.sin(y0) * 1.16 * sgn);
        const a1 = new THREE.Vector3(p1.x + Math.cos(y1) * 1.16 * sgn, p1.y + 0.92, p1.z - Math.sin(y1) * 1.16 * sgn);
        const mid = a0.clone().lerp(a1, 0.5);
        const d = a1.clone().sub(a0);
        const segLen = d.length() + 0.08;
        const segYaw = Math.atan2(d.x, d.z);
        const segPitch = -Math.atan2(d.y, Math.hypot(d.x, d.z) || 1);
        ropes.push({ x: mid.x, y: mid.y - 0.04, z: mid.z, sx: 0.11, sy: 0.11, sz: segLen, rotX: segPitch, rotY: segYaw });
        ropes.push({ x: mid.x, y: mid.y - 0.42, z: mid.z, sx: 0.085, sy: 0.085, sz: segLen, rotX: segPitch, rotY: segYaw });
      });
    }

    // Solid sculpted stone abutment piers anchoring both bridge ends
    [
      { p: points[0], next: points[1], atStart: true },
      { p: points[points.length - 1], next: points[points.length - 2], atStart: false },
    ].forEach((e) => {
      const tan = new THREE.Vector3().subVectors(e.atStart ? e.next : e.p, e.atStart ? e.p : e.next).normalize();
      const yaw = Math.atan2(tan.x, tan.z);
      // wide stone threshold apron
      stonePiers.push({ x: e.p.x, y: e.p.y - 0.20, z: e.p.z, sx: 3.1, sy: 0.34, sz: 1.45, rotY: yaw });
      stonePiers.push({ x: e.p.x, y: e.p.y - 0.85, z: e.p.z, sx: 2.75, sy: 1.05, sz: 1.15, rotY: yaw });
      stonePiers.push({ x: e.p.x, y: e.p.y - 1.65, z: e.p.z, sx: 2.15, sy: 0.72, sz: 0.90, rotY: yaw });
      // side stone wing blocks
      const rx = Math.cos(yaw) * 1.42;
      const rz = -Math.sin(yaw) * 1.42;
      stonePiers.push({ x: e.p.x + rx, y: e.p.y + 0.12, z: e.p.z + rz, sx: 0.65, sy: 0.75, sz: 0.65, rotY: yaw });
      stonePiers.push({ x: e.p.x - rx, y: e.p.y + 0.12, z: e.p.z - rz, sx: 0.65, sy: 0.75, sz: 0.65, rotY: yaw });
      brassTrim.push({ x: e.p.x + rx, y: e.p.y + 0.56, z: e.p.z + rz, sx: 0.76, sy: 0.14, sz: 0.76, rotY: yaw });
      brassTrim.push({ x: e.p.x - rx, y: e.p.y + 0.56, z: e.p.z - rz, sx: 0.76, sy: 0.14, sz: 0.76, rotY: yaw });
    });

    const plankColor = [P.wood, P.woodLight, P.wood, P.woodLight, P.wood, P.trunk, P.woodLight][index % 7];
    const plankAltColor = [P.woodDark, P.wood, P.woodDark, P.wood, P.woodDark, P.woodDark, P.wood][index % 7];
    const railColor = [P.woodDark, P.stoneDark, P.woodDark, P.cobaltPanel, P.woodDark, P.stoneDark, P.woodDark][index % 7];
    const trimColor = [P.woodDark, P.woodDark, P.woodDark, P.stoneDark, P.woodDark, P.woodDark, P.trunkDark][index % 7];

    const plankMesh = new DynamicInstances(this.group, plankColor, planks.length, {}, 'wood');
    const plankAltMesh = new DynamicInstances(this.group, plankAltColor, Math.max(1, planksAlt.length), {}, 'wood');
    const railMeshL = new DynamicInstances(this.group, railColor, railsL.length, {}, 'wood');
    const railMeshR = new DynamicInstances(this.group, railColor, railsR.length, {}, 'wood');
    const ropeMesh = new DynamicInstances(this.group, P.sandDark, Math.max(1, ropes.length), { roughness: 0.92 }, 'sand');
    const pierMesh = new DynamicInstances(this.group, P.stone, Math.max(1, stonePiers.length), {}, 'stone');
    const trimMesh = new DynamicInstances(this.group, trimColor, Math.max(1, brassTrim.length), {}, 'wood');

    const lampBodyMesh = new DynamicInstances(this.group, P.lampOff, Math.max(1, lamps.length), { roughness: 0.3 }, 'glass');
    const lampMesh = new DynamicInstances(this.group, 0xffe8a8, Math.max(1, lamps.length));
    lampMesh.mat.dispose();
    lampMesh.mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffdf9a).multiplyScalar(2.9),
      toneMapped: false, fog: false, transparent: true, opacity: 0,
    });
    lampMesh.mesh.material = lampMesh.mat;
    lampMesh.mesh.castShadow = false;
    lampMesh.mesh.receiveShadow = false;
    lampMesh.mesh.visible = false;

    const allDyn = [
      [plankMesh, planks],
      [plankAltMesh, planksAlt],
      [railMeshL, railsL],
      [railMeshR, railsR],
      [ropeMesh, ropes],
      [pierMesh, stonePiers],
      [trimMesh, brassTrim],
      [lampBodyMesh, lamps],
      [lampMesh, lamps],
    ];
    allDyn.forEach(([dm, arr]) => { dm.setItems(arr); dm.mesh.count = 0; });

    return {
      index, a, b, start, end, points,
      planks, planksAlt, railsL, railsR, ropes, stonePiers, brassTrim, lamps,
      plankMesh, plankAltMesh, railMeshL, railMeshR, ropeMesh, pierMesh, trimMesh, lampBodyMesh, lampMesh,
      progress: -1,
    };
  }

  setBridgeProgress(index, p) {
    const br = this.bridges[index];
    if (!br) return;
    p = Math.max(0, Math.min(1, p));
    if (Math.abs(br.progress - p) < 0.001) return;
    br.progress = p;

    const apply = (dm, arr, prog) => {
      const c = Math.floor(Math.max(0, Math.min(1, prog)) * arr.length);
      dm.mesh.count = Math.max(0, Math.min(arr.length, c));
      dm.mesh.instanceMatrix.needsUpdate = true;
    };

    apply(br.pierMesh, br.stonePiers, p * 2.2);
    apply(br.plankMesh, br.planks, p);
    apply(br.plankAltMesh, br.planksAlt, p);
    apply(br.trimMesh, br.brassTrim, (p - 0.02) / 0.98);
    const railP = (p - 0.05) / 0.95;
    apply(br.railMeshL, br.railsL, railP);
    apply(br.railMeshR, br.railsR, railP);
    apply(br.ropeMesh, br.ropes, (p - 0.08) / 0.92);
    const lampP = (p - 0.22) / 0.78;
    apply(br.lampBodyMesh, br.lamps, lampP);
    apply(br.lampMesh, br.lamps, lampP);
  }

  sample(index, t) {
    const br = this.bridges[index];
    if (!br) return null;
    t = Math.max(0, Math.min(1, t));
    const pts = br.points;
    const f = t * (pts.length - 1);
    const i = Math.floor(f);
    const j = Math.min(pts.length - 1, i + 1);
    const a = f - i;
    const p = new THREE.Vector3().lerpVectors(pts[i], pts[j], a);
    const i0 = Math.max(0, i - 1);
    const j0 = Math.min(pts.length - 1, j + 1);
    const tan = new THREE.Vector3().subVectors(pts[j0], pts[i0]).normalize();
    const yaw = Math.atan2(tan.x, tan.z);
    return { pos: p, yaw, tangent: tan };
  }

  update(progress) {
    for (let i = 0; i < this.bridges.length; i++) {
      const raw = progress - i;
      const local = Math.max(0, Math.min(1, (raw - 0.08) / 0.84));
      const buildP = Math.max(0, Math.min(1, local * 1.14));
      this.setBridgeProgress(i, buildP);
    }
  }

  setNightMix(mix) {
    this.bridges.forEach((br) => {
      br.lampMesh.mesh.visible = mix > 0.005;
      br.lampMesh.mat.opacity = mix;
    });
  }

  getBridge(index) { return this.bridges[index]; }
}
