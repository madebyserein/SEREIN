import * as THREE from '../public/vendor/three.module.js';
import { InstancedBuilder, DynamicInstances, rand } from './world.js';
import { PALETTE as P, LAYOUT } from './config.js';

export function buildWorld(scene, opts={}){
  const isMobile = !!opts.isMobile;
  const group = new THREE.Group();
  group.name = 'World';
  scene.add(group);

  const builder = new InstancedBuilder(group);
  const add = (color,x,y,z,sx=1,sy=sx,sz=sx,ry=0)=>builder.add(color,x,y,z,sx,sy,sz,ry);
  const box = (color,x,y,z,sx=1,sy=1,sz=1)=>add(color,x,y,z,sx,sy,sz,0);
  const shadows = [];
  const shadow = (x,y,z,sx,sz,a=0.22)=>shadows.push({x,y,z,sx,sy:0.06,sz,a});
  const glows = [];
  const glow = (x,y,z,s=1,c=0xfff2a8,o=0.18)=>glows.push({x,y,z,s,c,o});

  function islandBase(cx,cz, radiusX, radiusZ, topY=0, options={}){
    const {
      grass=P.grassTop, grass2=P.grassMid, dirt=P.dirt, stone=P.stone, stoneDark=P.stoneDark,
      pond=false, pondOffset=[-2.2,1.4], pondR=2.4, sand=P.sand,
      cutout=null, // function(x,z) => true to skip top
      topJitter=true,
    } = options;
    for(let x=-Math.ceil(radiusX)-2; x<=Math.ceil(radiusX)+2; x++){
      for(let z=-Math.ceil(radiusZ)-2; z<=Math.ceil(radiusZ)+2; z++){
        const nx = x/radiusX;
        const nz = z/radiusZ;
        const d = Math.sqrt(nx*nx + nz*nz);
        const n = (rand((cx+x)*10.3 + (cz+z)*3.7) - 0.5) * (topJitter?0.20:0.08);
        if(d > 1.06 + n) continue;
        if(cutout && cutout(x,z,d)) continue;
        const isPond = pond && Math.sqrt(Math.pow(x-pondOffset[0],2)+Math.pow(z-pondOffset[1],2)) < pondR;
        const isShore = pond && !isPond && Math.sqrt(Math.pow(x-pondOffset[0],2)+Math.pow(z-pondOffset[1],2)) < pondR+0.9;
        const depth = Math.max(2, Math.floor((1.15 - d) * 4.5 + rand(x*7.1+z*13.3)*1.8));
        for(let k=1;k<=depth;k++){
          const yy = topY - k + 0.5;
          const col = k===1 ? dirt : (k<depth ? ((x+z+k)%2===0?stone:stoneDark) : stoneDark);
          box(col, cx+x, yy, cz+z, 1,1,1);
          if(k===depth && d < 0.72 && rand(x*5.2+z*9.1+k) > 0.72){
            box(stoneDark, cx+x, yy-0.9, cz+z, 0.7,0.8,0.7);
            if(rand(x*2.1+z*4.4+k) > 0.55) box(P.stoneDeep, cx+x, yy-1.6, cz+z, 0.45,0.7,0.45);
          }
        }
        if(isPond){
          box(P.water, cx+x, topY+0.30, cz+z, 1,0.35,1);
          if(rand(x*11.1+z*7.7) > 0.82) box(P.foam, cx+x, topY+0.52, cz+z, 0.35,0.08,0.35);
          if(rand(x*4.3+z*8.9) > 0.88) box(P.waterDeep, cx+x, topY+0.12, cz+z, 0.7,0.12,0.7);
          if(rand(x*9.7+z*6.3) > 0.93) box(P.leaf, cx+x, topY+0.52, cz+z, 0.42,0.06,0.42);
          if(rand(x*5.9+z*12.4) > 0.955) box(P.blossomA, cx+x, topY+0.58, cz+z, 0.18,0.08,0.18);
        } else if(isShore){
          box(sand, cx+x, topY+0.5, cz+z, 1,1,1);
          if(rand(x*6.2+z*2.8) > 0.78) box(P.stone, cx+x, topY+1.05, cz+z, 0.28,0.18,0.28);
        } else {
          const g = ((x+z)%2===0) ? grass : grass2;
          box(g, cx+x, topY+0.5, cz+z, 1,1,1);
          // grass tufts / texture
          const r = rand(x*17.7+z*19.9);
          if(d < 0.9 && r > 0.86){
            const tuft = ((x*3+z*5)%2===0) ? P.grassDark : P.leaf;
            box(tuft, cx+x+((r-0.9)*1.2), topY+1.08, cz+z+((rand(x*2.3+z*1.9)-0.5)*0.25), 0.16,0.28+rand(x*9.1+z*2.2)*0.25,0.16);
            if(r>0.94) box(tuft, cx+x-0.15, topY+1.02, cz+z+0.1, 0.12,0.22,0.12);
          }
          // small flowers / clover
          if(!isMobile && d < 0.86 && rand(x*13.3+z*15.1) > 0.935){
            const rr = rand(x*3.3+z*5.1);
            const fc = rr > 0.75 ? P.flowerRed : (rr>0.5?P.flowerYel:(rr>0.25?P.flowerWht:P.pink));
            box(fc, cx+x, topY+1.18, cz+z, 0.24,0.3,0.24);
            box(P.leafDark, cx+x, topY+0.98, cz+z, 0.1,0.18,0.1);
          }
          // tiny pebbles
          if(d < 0.8 && rand(x*21.1+z*8.4) > 0.965){
            box(P.stone, cx+x+0.2, topY+1.03, cz+z-0.1, 0.2,0.12,0.2);
          }
        }
      }
    }
  }

  function addTree(cx,cz, topY, trunkH=3, leafColor=P.leaf, blossom=null){
    for(let i=0;i<trunkH;i++) box(i===0?P.woodDark:P.trunk, cx, topY+1+i+0.5, cz, 0.58,1,0.58);
    // roots
    box(P.woodDark, cx+0.35, topY+1.05, cz, 0.35,0.25,0.35);
    box(P.woodDark, cx-0.3, topY+1.05, cz+0.2, 0.3,0.22,0.3);
    shadow(cx+0.35, topY+1.02, cz+0.25, 2.2, 1.8);
    const ly = topY+1+trunkH;
    const col = blossom || leafColor;
    const col2 = blossom ? P.blossomB : P.leafDark;
    for(let dx=-1;dx<=1;dx++){
      for(let dz=-1;dz<=1;dz++){
        for(let dy=0;dy<=1;dy++){
          if(Math.abs(dx)===1 && Math.abs(dz)===1 && dy===1) continue;
          box(((dx+dz+dy)%2===0)?col:col2, cx+dx, ly+dy+0.5, cz+dz, 1,1,1);
        }
      }
    }
    // canopy top + overhang for texture
    box(col2, cx, ly+2.5, cz, 0.95,1,0.95);
    [[1.6,0,0],[-1.6,0,0],[0,0,1.6],[0,0,-1.6],[1.2,0.2,1.1],[-1.1,0.1,-1.2]].forEach(([dx,dy,dz],i)=>{
      box(i%2===0?col:col2, cx+dx, ly+0.5+dy, cz+dz, 0.75,0.75,0.75);
    });
    // hanging blossom bits
    if(blossom){
      [[-1.4,-0.6,0.8],[1.3,-0.7,-0.6],[0.2,-0.8,1.4],[-0.6,-0.5,-1.3]].forEach(([dx,dy,dz],i)=>{
        box([P.blossomA,P.blossomB,P.blossomC,P.pink][i%4], cx+dx, ly+dy, cz+dz, 0.35,0.45,0.35);
      });
    }
  }
  function addCherry(cx,cz,topY,h=3,variant=0){
    const cols=[P.blossomA,P.blossomB,P.blossomC];
    addTree(cx,cz,topY,h,P.leaf, cols[variant%3]);
  }
  function addPine(cx,cz,topY,h=3){
    for(let i=0;i<h;i++) box(i===0?P.woodDark:P.trunk, cx, topY+1+i+0.5, cz, 0.52,1,0.52);
    box(P.woodDark, cx+0.3, topY+1.05, cz+0.1, 0.28,0.2,0.28);
    shadow(cx+0.3, topY+1.02, cz+0.2, 1.8, 1.6);
    const ly = topY+1+h;
    for(let dx=-1;dx<=1;dx++) for(let dz=-1;dz<=1;dz++) if(Math.abs(dx)+Math.abs(dz)<3) box(P.leafDark, cx+dx, ly+0.5, cz+dz,1,1,1);
    for(let dx=-1;dx<=1;dx++) for(let dz=-1;dz<=1;dz++) if(Math.abs(dx)+Math.abs(dz)<2) box(P.leaf, cx+dx, ly+1.5, cz+dz,1,1,1);
    box(P.leaf, cx, ly+2.5, cz, 0.95,1,0.95);
    [[1.4,ly+0.2,0],[-1.4,ly+0.2,0],[0,ly+0.2,1.4],[0,ly+0.2,-1.4]].forEach(([dx,yy,dz],i)=> box(i%2?P.leaf:P.leafDark,cx+dx,yy,cz+dz,0.55,0.55,0.55));
  }
  function addBush(cx,cz,topY,col=P.leaf){
    box(col, cx, topY+1.3, cz, 0.95,0.85,0.95);
    box(col===P.leaf?P.leafDark:P.leaf, cx+0.55, topY+1.15, cz+0.1, 0.65,0.65,0.65);
    box(col===P.leaf?P.leafDark:P.leaf, cx-0.45, topY+1.1, cz-0.35, 0.55,0.55,0.55);
    box(P.leafDark, cx+0.1, topY+1.65, cz-0.1, 0.45,0.35,0.45);
    shadow(cx+0.1, topY+1.02, cz, 1.3, 1.1, 0.16);
  }
  function addLamp(cx,cz,topY){
    for(let i=0;i<3;i++) box(P.woodDark, cx, topY+1+i+0.5, cz, 0.22,1,0.22);
    box(P.gold, cx, topY+4.2, cz, 0.55,0.55,0.55);
    box(P.woodDark, cx, topY+4.6, cz, 0.7,0.2,0.7);
    box(P.lime, cx, topY+4.2, cz, 0.25,0.25,0.25);
    // glow halo (bloom-like)
    box(P.gold, cx, topY+4.2, cz, 0.9,0.18,0.9);
    box(P.gold, cx, topY+4.2, cz, 0.18,0.9,0.9);
    box(P.gold, cx, topY+4.2, cz, 0.9,0.9,0.18);
    box(P.ivory, cx, topY+4.2, cz, 1.2,0.08,1.2);
    box(P.ivory, cx, topY+4.2, cz, 0.08,1.2,1.2);
    shadow(cx, topY+1.02, cz, 1.0, 1.0, 0.16);
  }
  function addBench(cx,cz,topY,ry=0){
    // simple bench
    const rot = (dx,dz)=> rotateXZ(dx,dz,ry);
    const p=(dx,dy,dz,sx,sy,sz,c=P.wood)=>{ const r=rot(dx,dz); box(c,cx+r[0],topY+dy,cz+r[1],sx,sy,sz); };
    p(-0.5,1.2,-0.3,0.18,0.5,0.18,P.woodDark); p(0.5,1.2,-0.3,0.18,0.5,0.18,P.woodDark);
    p(-0.5,1.2,0.3,0.18,0.5,0.18,P.woodDark); p(0.5,1.2,0.3,0.18,0.5,0.18,P.woodDark);
    p(0,1.5,0,1.4,0.18,0.9,P.wood); p(0,1.9,-0.38,1.4,0.7,0.16,P.wood);
    p(0,1.55,0,1.5,0.06,1.0,P.woodDark);
    shadow(cx, topY+1.02, cz, 1.9, 1.3, 0.16);
  }
  function rotateXZ(x,z,ry){ const c=Math.cos(ry),s=Math.sin(ry); return [x*c - z*s, x*s + z*c]; }

  function addCrate(cx,cz,topY,color=P.coral){
    box(color,cx,topY+1.4,cz,0.8,0.8,0.8);
    box(P.woodDark,cx,topY+1.4,cz,0.86,0.12,0.86);
  }

  function addSign(cx,cz,topY,color=P.lime){
    box(P.woodDark,cx,topY+1.5,cz,0.18,2,0.18);
    box(color,cx,topY+2.7,cz,1.3,0.8,0.18);
  }  // ---------- ISLAND 01: ENTRY ----------
  function buildEntry(){
    const [cx,cy,cz] = LAYOUT[0].pos;
    islandBase(cx,cz, 5.6, 5.0, cy, {grass:P.grassTop, grass2:P.grassMid});
    // small welcome pad
    for(let x=-1;x<=1;x++) for(let z=-1;z<=1;z++) box(P.sand, cx+x, cy+1.02, cz+z+0.6, 1,0.18,1);
    for(let i=0;i<4;i++){ box(P.sand, cx-0.2+i*0.2, cy+1.02, cz+1.8+i*0.5, 0.8,0.14,0.8); }
    // welcome arch
    box(P.wall, cx-1.6, cy+1.9, cz-1.2, 0.6,1.8,0.6);
    box(P.wall, cx+1.6, cy+1.9, cz-1.2, 0.6,1.8,0.6);
    box(P.lime, cx, cy+3.0, cz-1.2, 3.8,0.45,0.7);
    box(P.cobaltPanel, cx, cy+3.45, cz-1.2, 2.2,0.25,0.5);
    // trees + garden details (entry should feel alive)
    addCherry(cx-3.8, cz-2.6, cy, 2, 0);
    addCherry(cx+3.6, cz-2.2, cy, 2, 2);
    addPine(cx-4.2, cz+2.6, cy, 3);
    addPine(cx+4.4, cz+2.4, cy, 2);
    addBush(cx-2.6, cz-2.4, cy, P.leaf);
    addBush(cx+2.8, cz-2.6, cy, P.leafDark);
    addBush(cx-2.8, cz+2.8, cy, P.leafDark);
    addBush(cx+3.0, cz+1.8, cy, P.leaf);
    // little mushroom/flower cluster
    [[-1.8,2.2,P.flowerRed],[ -2.4,1.6,P.flowerYel],[2.2,2.8,P.flowerWht],[2.8,2.0,P.pink],[ -0.8,-2.6,P.flowerYel],[0.9,-2.7,P.flowerRed]].forEach(([dx,dz,c])=>{
      box(c, cx+dx, cy+1.18, cz+dz, 0.26,0.32,0.26);
      box(P.leaf, cx+dx, cy+1.0, cz+dz, 0.12,0.22,0.12);
    });
    // rocks
    box(P.stone, cx-3.2, cy+1.15, cz+0.4, 0.7,0.5,0.8);
    box(P.stoneDark, cx-2.8, cy+1.05, cz+0.9, 0.5,0.35,0.5);
    box(P.stone, cx+3.2, cy+1.15, cz-0.6, 0.8,0.5,0.7);
    // floating cubes
    floaters.push({x:cx-2.8,y:cy+3.4,z:cz+1.4,c:P.lime,s:0.5,phase:0.2,amp:0.28});
    floaters.push({x:cx+3.0,y:cy+3.0,z:cz-0.8,c:P.ivory,s:0.42,phase:1.4,amp:0.24});
    floaters.push({x:cx+0.2,y:cy+4.1,z:cz+2.0,c:P.cyan,s:0.36,phase:2.2,amp:0.22});
    addSign(cx+2.8, cz-3.0, cy, P.lime);
    addLamp(cx-2.2, cz+2.2, cy);
    // sero start marker (logical)
    markers.entry = {x:cx+0.2, y:cy+1.62, z:cz+0.8};
  }

  // ---------- ISLAND 02: HERO GARDEN ----------
  function buildHero(){
    const [cx,cy,cz] = LAYOUT[1].pos;
    islandBase(cx,cz, 8.2, 7.4, cy, {pond:true, pondOffset:[-2.8,1.5], pondR:2.5});

    // small mountain structure at the back (waterfall source)
    const mx = cx - 4.8;
    const mz = cz - 4.2;
    for(let x=-2;x<=2;x++){
      for(let z=-2;z<=2;z++){
        const d = Math.abs(x)+Math.abs(z);
        if(d>3) continue;
        const h = (d===0?4:(d===1?3:(d===2?2:1)));
        for(let y=0;y<h;y++){
          const col = (y===h-1 && d<2) ? P.grassMid : ((x+z+y)%2===0?P.stone:P.stoneDark);
          box(col, mx+x, cy+1.0+y, mz+z, 1,1,1);
        }
        if(d<=1) box(P.grassTop, mx+x, cy+1.0+h, mz+z, 1,0.35,1);
      }
    }
    // mountain details
    box(P.stoneDeep, mx-1.8, cy+1.2, mz+1.6, 0.8,1.2,0.8);
    box(P.stoneDark, mx+1.9, cy+1.0, mz+1.2, 0.7,1.0,0.7);
    addBush(mx+1.6, mz-0.2, cy+3.0, P.leafDark);
    addBush(mx-1.4, mz-1.6, cy+3.0, P.leaf);
    addCherry(mx+0.2, mz-1.6, cy+3.8, 2, 1);

    // waterfall source pool on mountain
    box(P.water, mx+0.0, cy+4.0, mz+0.8, 0.9,0.28,0.9);
    box(P.water, mx+0.8, cy+4.0, mz+0.8, 0.8,0.28,0.8);
    box(P.foam,  mx+0.4, cy+4.18, mz+0.8, 0.7,0.12,0.7);
    // lip rocks
    box(P.stone, mx-0.8, cy+3.9, mz+1.3, 0.8,0.8,0.8);
    box(P.stoneDark, mx+1.6, cy+3.8, mz+1.2, 0.8,0.7,0.8);
    box(P.stone, mx+0.4, cy+3.6, mz+1.6, 1.4,0.7,0.7);

    // cascading waterfall down the front of mountain
    for(let i=0;i<5;i++){
      const wy = cy+3.2 - i*0.8;
      box(P.water,    mx+0.2, wy, mz+1.9, 0.9,0.7,0.75);
      box(P.water,    mx+0.9, wy, mz+1.9, 0.75,0.7,0.75);
      if(i%2===0) box(P.foam, mx+0.55, wy+0.18, mz+2.05, 1.0,0.2,0.35);
      if(i%2===1) box(P.foam, mx+0.2, wy-0.05, mz+2.1, 0.35,0.2,0.25);
    }
    // stream to pond
    box(P.water, mx+0.3, cy+1.2, mz+2.5, 0.8,0.2,0.9);
    box(P.water, mx+0.1, cy+0.9, mz+3.2, 0.9,0.2,1.0);
    box(P.foam,  mx+0.2, cy+1.25, mz+2.9, 0.45,0.12,0.45);
    // splash where it meets lower level / pond side
    box(P.foam,  mx+0.0, cy+0.75, mz+3.8, 0.7,0.18,0.7);
    box(P.water, mx+0.1, cy+0.62, mz+4.2, 0.9,0.18,0.9);
    box(P.foam,  mx+0.3, cy+0.68, mz+4.0, 0.35,0.12,0.35);
    // rocks around base
    box(P.stone, mx-0.8, cy+1.0, mz+2.8, 0.7,0.6,0.7);
    box(P.stoneDark, mx+1.4, cy+0.95, mz+2.7, 0.6,0.5,0.6);
    // cherry trees
    addCherry(cx-5, cz-4, cy, 2, 0);
    addCherry(cx-2, cz-5.5, cy, 3, 1);
    addCherry(cx+1.5, cz-5.5, cy, 2, 2);
    addCherry(cx+3, cz-3.5, cy, 3, 0);
    addCherry(cx-6, cz-1.5, cy, 2, 1);
    addCherry(cx-5.8, cz+3.5, cy, 2, 2);
    addCherry(cx-3.5, cz+5.2, cy, 2, 0);
    addCherry(cx-1.2, cz-3.8, cy, 2, 2);
    // cottages
    addCottage(cx+2.2, cz-1.8, cy);
    addCottage(cx+0.2, cz-2.8, cy);
    addCottage(cx+4.2, cz+0.8, cy, true);
    // path stones
    [[0,0],[1,0],[2,0.2],[3,0.6],[4,1.2],[-1,-0.2]].forEach(([px,pz])=>{
      box(P.sand, cx+px, cy+1.02, cz+pz+0.5, 0.9,0.16,0.9);
    });
    // flowers cluster
    for(let i=0;i<10;i++){
      const fx = cx + 2 + (rand(i*7)-0.5)*4;
      const fz = cz + 2.5 + (rand(i*9)-0.5)*3;
      const fc = [P.flowerRed,P.flowerYel,P.flowerWht,P.pink][i%4];
      box(fc, fx, cy+1.15, fz, 0.24,0.3,0.24);
    }
    // floating accent cubes
    floaters.push({x:cx-7.5,y:cy+3.8,z:cz+4.5,c:P.lime,s:0.45,phase:0.6,amp:0.25});
    floaters.push({x:cx+7.5,y:cy+3.2,z:cz-2.5,c:P.blossomB,s:0.42,phase:1.8,amp:0.22});
    floaters.push({x:cx+1,y:cy+4.4,z:cz+6.5,c:P.cyan,s:0.35,phase:2.8,amp:0.2});
    // small SEREIN flag
    box(P.woodDark, cx+4.8, cy+2.2, cz-2.2, 0.18,2.4,0.18);
    box(P.lime, cx+5.5, cy+3.1, cz-2.2, 1.2,0.7,0.12);
    // warm window/lamp glow
    glow(cx+4.2, cy+3.1, cz+0.8, 1.2, 0xffe8a8, 0.10);
    markers.hero = {x:cx+1.5, y:cy+1.62, z:cz+2.2};
  }

  function addCottage(cx,cz,topY,small=false){
    const w = small?1:2;
    const d = small?1:2;
    for(let dx=0;dx<w;dx++){
      for(let dz=0;dz<d;dz++){
        box(P.wall, cx+dx, topY+1.5, cz+dz, 1,1,1);
        box(P.wall, cx+dx, topY+2.5, cz+dz, 1,1,1);
        box(P.stone, cx+dx, topY+1.05, cz+dz, 1.02,0.12,1.02);
      }
    }
    // roof
    for(let dx=-0;dx<w;dx++){
      for(let dz=0;dz<d;dz++){
        box(P.roof, cx+dx, topY+3.4, cz+dz, 1.08,0.6,1.08);
        box(P.roofDark, cx+dx, topY+3.75, cz+dz, 0.92,0.2,0.92);
      }
    }
    if(!small) box(P.roofDark, cx+0.5, topY+4.0, cz+0.5, 1.3,0.6,1.3);
    // door
    box(P.woodDark, cx+0.5, topY+1.35, cz+(d-0.45), 0.45,0.9,0.2);
    box(P.gold, cx+0.62, topY+1.35, cz+(d-0.35), 0.06,0.06,0.06);
    // windows
    box(P.cyan, cx+(w-0.25), topY+2.2, cz+0.4, 0.2,0.45,0.45);
    box(P.cyan, cx-0.25, topY+2.2, cz+0.4, 0.2,0.45,0.45);
    box(P.woodDark, cx+(w-0.25), topY+2.2, cz+0.4, 0.24,0.06,0.5);
    // chimney
    box(P.stone, cx+w-0.3, topY+4.1, cz+0.1, 0.35,0.9,0.35);
    shadow(cx+0.5, topY+1.02, cz+0.6, w+1.8, d+1.8);
  }  // ---------- ISLAND 03: STUDIO ----------
  function buildStudio(){
    const [cx,cy,cz] = LAYOUT[2].pos;
    islandBase(cx,cz, 6.8, 6.2, cy, {grass:P.grassMid, grass2:P.grassDark});
    // studio building
    for(let x=-2;x<=2;x++){
      for(let z=-2;z<=1;z++){
        box(P.wall, cx+x, cy+1.5, cz+z, 1,1,1);
        box(P.wall, cx+x, cy+2.5, cz+z, 1,1,1);
        if(Math.abs(x)<2 || z>-2) box(P.ivory, cx+x, cy+3.5, cz+z, 1,1,1);
      }
    }
    // roof slab
    for(let x=-2;x<=2;x++) for(let z=-2;z<=1;z++) box(P.cobaltPanel, cx+x, cy+4.2, cz+z, 1.05,0.35,1.05);
    // sign band
    for(let x=-1;x<=1;x++) box(P.lime, cx+x, cy+3.8, cz+1.55, 1,0.25,0.1);
    // big window
    for(let x=-1;x<=1;x++) for(let y=0;y<2;y++) box(P.cyan, cx+x, cy+1.8+y, cz+1.55, 0.85,0.85,0.12);
    // door
    box(P.woodDark, cx-0, cy+1.4, cz+1.55, 0.8,1.2,0.15);
    // desk outside
    for(let dx=-1;dx<=1;dx++) box(P.wood, cx-4+dx, cy+1.7, cz+2.2, 1,0.2,0.8);
    box(P.woodDark, cx-4.8, cy+1.2, cz+2.0, 0.2,0.8,0.2); box(P.woodDark, cx-3.2, cy+1.2, cz+2.0, 0.2,0.8,0.2);
    box(P.woodDark, cx-4.8, cy+1.2, cz+2.5, 0.2,0.8,0.2); box(P.woodDark, cx-3.2, cy+1.2, cz+2.5, 0.2,0.8,0.2);
    // monitor
    box(P.charcoal, cx-4, cy+2.2, cz+2.1, 0.9,0.6,0.12);
    box(P.lime, cx-4, cy+2.2, cz+2.18, 0.7,0.4,0.05);
    // floating design objects
    floaters.push({x:cx+4.5,y:cy+3.4,z:cz-2.5,c:P.pink,s:0.55,phase:0.4,amp:0.28});
    floaters.push({x:cx+3.8,y:cy+4.2,z:cz+2.5,c:P.lime,s:0.4,phase:1.3,amp:0.22});
    floaters.push({x:cx-4.8,y:cy+3.8,z:cz-3,c:P.cyan,s:0.45,phase:2.1,amp:0.25});
    // geometric sculptures
    box(P.coral, cx+4.5, cy+1.5, cz+2.5, 0.8,1.8,0.8);
    box(P.pink, cx+4.5, cy+2.8, cz+2.5, 1.1,0.4,1.1);
    box(P.gold, cx-5.2, cy+1.4, cz-1.5, 0.7,1.4,0.7);
    box(P.gold, cx-5.2, cy+2.4, cz-1.5, 0.4,0.6,0.4);
    // plants & lamp
    addBush(cx+3.5, cz+3.5, cy, P.leaf);
    addBush(cx-3.2, cz-3.8, cy, P.leafDark);
    addPine(cx-5.5, cz+3.8, cy, 2);
    addLamp(cx+2.8, cz+3.2, cy);
    markers.studio = {x:cx-0.5, y:cy+1.62, z:cz+3.2};
  }  // ---------- ISLAND 04: WORK (EXHIBITION) ----------
  function buildWork(){
    const [cx,cy,cz] = LAYOUT[3].pos;
    islandBase(cx,cz, 8.5, 7.0, cy, {grass:P.grassTop, grass2:P.grassMid});
    // central plinth
    for(let x=-1;x<=1;x++) for(let z=-1;z<=1;z++) box(P.stone, cx+x, cy+1.1, cz+z, 1,0.4,1);
    box(P.lime, cx, cy+1.45, cz, 1.4,0.2,1.4);
    // 5 project pedestals/platforms around
    const projects = [
      {dx:-5.5, dz:-2.5, color:P.cyan,  h:2, label:'AERIS'},
      {dx:-2.5, dz:-5.0, color:P.coral, h:3, label:'EMBER'},
      {dx: 2.5, dz:-4.8, color:P.lime,  h:2, label:'FRAY'},
      {dx: 5.5, dz:-2.0, color:P.gold,  h:2, label:'CROOKIE'},
      {dx: 4.0, dz: 3.5, color:P.pink,  h:3, label:'ROAM'},
    ];
    projects.forEach((p,i)=>{
      // platform
      for(let x=-1;x<=1;x++) for(let z=-1;z<=1;z++) box(P.stoneDark, cx+p.dx+x, cy+1.0, cz+p.dz+z, 1,0.35,1);
      // pillar / frame
      box(p.color, cx+p.dx-0.9, cy+1.8, cz+p.dz-0.9, 0.25,1.2,0.25);
      box(p.color, cx+p.dx+0.9, cy+1.8, cz+p.dz-0.9, 0.25,1.2,0.25);
      box(p.color, cx+p.dx-0.9, cy+1.8, cz+p.dz+0.9, 0.25,1.2,0.25);
      box(p.color, cx+p.dx+0.9, cy+1.8, cz+p.dz+0.9, 0.25,1.2,0.25);
      box(p.color, cx+p.dx, cy+2.55, cz+p.dz, 2.1,0.2,2.1);
      // floating "screen"/artifact
      box(P.ivory, cx+p.dx, cy+1.9, cz+p.dz, 1.2,0.9,0.18);
      box(p.color, cx+p.dx, cy+1.9, cz+p.dz+0.12, 0.95,0.65,0.06);
      // mini accent
      box(P.white, cx+p.dx, cy+3.0, cz+p.dz, 0.3,0.3,0.3);
      // label block
      box(P.charcoal, cx+p.dx, cy+1.0, cz+p.dz+1.35, 1.8,0.25,0.35);
    });
    // portal arch
    box(P.wall, cx-6.5, cy+2.0, cz+3.5, 0.6,2.2,0.6);
    box(P.wall, cx-4.5, cy+2.0, cz+3.5, 0.6,2.2,0.6);
    box(P.lime, cx-5.5, cy+3.3, cz+3.5, 2.8,0.5,0.7);
    addPine(cx-7.2, cz-4.5, cy, 3);
    addPine(cx+7.2, cz-4.5, cy, 2);
    addBush(cx-3, cz+4.5, cy, P.leaf);
    floaters.push({x:cx, y:cy+4.2, z:cz, c:P.lime,s:0.5,phase:0.8,amp:0.3});
    markers.work = {x:cx-2.5, y:cy+1.62, z:cz+3.0};
  }  // ---------- ISLAND 05: SERVICES ----------
  function buildServices(){
    const [cx,cy,cz] = LAYOUT[4].pos;
    islandBase(cx,cz, 7.2, 6.4, cy, {grass:P.grassMid, grass2:P.grassDark});
    // four service structures placed in quadrants
    const services = [
      {dx:-3.8, dz:-2.8, col:P.lime,  col2:P.grassDark, icon:'design',  h:3},
      {dx: 3.8, dz:-2.8, col:P.pink,  col2:P.coral,     icon:'dev',     h:3},
      {dx:-3.8, dz: 2.8, col:P.cyan,  col2:P.waterDeep, icon:'id',      h:3},
      {dx: 3.8, dz: 2.8, col:P.gold,  col2:P.coral,     icon:'xp',      h:3},
    ];
    services.forEach((s,i)=>{
      // base pad
      for(let x=-1;x<=1;x++) for(let z=-1;z<=1;z++) box(P.stone, cx+s.dx+x, cy+1.05, cz+s.dz+z, 1,0.3,1);
      // tower/building body
      for(let x=-1;x<=1;x++) for(let z=-1;z<=1;z++){
        for(let y=0;y<s.h;y++) box(P.wall, cx+s.dx+x, cy+1.7+y, cz+s.dz+z, 1,1,1);
      }
      // colored roof/cap
      for(let x=-1;x<=1;x++) for(let z=-1;z<=1;z++) box(s.col, cx+s.dx+x, cy+1.7+s.h, cz+s.dz+z, 1.05,0.5,1.05);
      box(s.col2, cx+s.dx, cy+2.4+s.h, cz+s.dz, 1.4,0.5,1.4);
      // icon details
      if(i===0){ // design - pencil/pen
        box(P.charcoal, cx+s.dx, cy+1.8+s.h+1.0, cz+s.dz, 0.25,1.6,0.25);
        box(P.pink, cx+s.dx, cy+1.8+s.h+1.9, cz+s.dz, 0.28,0.3,0.28);
        box(P.gold, cx+s.dx, cy+1.8+s.h+0.15, cz+s.dz, 0.35,0.35,0.35);
      } else if(i===1){ // dev - brackets/blocks
        box(P.charcoal, cx+s.dx-0.7, cy+2.5, cz+s.dz+1.1, 0.2,1.4,0.2);
        box(P.charcoal, cx+s.dx+0.7, cy+2.5, cz+s.dz+1.1, 0.2,1.4,0.2);
        box(P.charcoal, cx+s.dx-0.5, cy+3.1, cz+s.dz+1.1, 0.35,0.2,0.2);
        box(P.charcoal, cx+s.dx+0.5, cy+3.1, cz+s.dz+1.1, 0.35,0.2,0.2);
        box(P.charcoal, cx+s.dx-0.5, cy+1.9, cz+s.dz+1.1, 0.35,0.2,0.2);
        box(P.charcoal, cx+s.dx+0.5, cy+1.9, cz+s.dz+1.1, 0.35,0.2,0.2);
        box(s.col, cx+s.dx, cy+2.5, cz+s.dz+1.2, 0.35,0.35,0.15);
      } else if(i===2){ // identity - star/spark
        box(P.white, cx+s.dx, cy+1.8+s.h+0.9, cz+s.dz, 0.35,1.2,0.35);
        box(P.white, cx+s.dx, cy+1.8+s.h+0.9, cz+s.dz, 1.2,0.35,0.35);
        box(P.white, cx+s.dx, cy+1.8+s.h+0.9, cz+s.dz, 0.35,0.35,1.2);
        box(s.col, cx+s.dx, cy+1.8+s.h+0.9, cz+s.dz, 0.55,0.55,0.55);
      } else { // interactive - floating cubes stack
        box(P.purple, cx+s.dx-0.4, cy+1.8+s.h+0.7, cz+s.dz, 0.45,0.45,0.45);
        box(P.coral, cx+s.dx+0.45, cy+1.8+s.h+1.2, cz+s.dz+0.2, 0.4,0.4,0.4);
        box(P.cyan, cx+s.dx-0.1, cy+1.8+s.h+1.7, cz+s.dz-0.2, 0.35,0.35,0.35);
      }
      // front label plate
      box(P.charcoal, cx+s.dx, cy+1.2, cz+s.dz+1.7, 1.8,0.3,0.25);
      interactives.push({type:'service', index:i, x:cx+s.dx, y:cy+2.5, z:cz+s.dz, radius:2.2});
    });
    // center path
    for(let z=-4;z<=4;z++) box(P.sand, cx, cy+1.02, cz+z, 0.9,0.15,0.9);
    for(let x=-4;x<=4;x++) box(P.sand, cx+x, cy+1.02, cz, 0.9,0.15,0.9);
    addLamp(cx-1.2, cz-0.8, cy);
    addLamp(cx+1.2, cz+0.8, cy);
    markers.services = {x:cx-0.5, y:cy+1.62, z:cz+4.2};
  }  // ---------- ISLAND 06: PROCESS (CONSTRUCTION) ----------
  function buildProcess(){
    const [cx,cy,cz] = LAYOUT[5].pos;
    islandBase(cx,cz, 7.8, 6.2, cy, {grass:P.sand, grass2:P.sand, dirt:P.dirt, stone:P.stone});
    // make it feel like a workshop/construction yard: sand base with plank paths
    for(let x=-6;x<=6;x++) for(let z=-4;z<=4;z++){
      const d = Math.sqrt((x/7.5)**2 + (z/5.8)**2);
      if(d<0.95) box(((x+z)%2===0)?P.sand:P.wallShade, cx+x, cy+1.02, cz+z, 1,0.12,1);
    }
    // four build stations in a row
    const steps = [
      {dx:-5.0, col:P.cyan,  name:'discover'},
      {dx:-1.7, col:P.pink,  name:'design'},
      {dx: 1.7, col:P.gold,  name:'build'},
      {dx: 5.0, col:P.lime,  name:'launch'},
    ];
    steps.forEach((s,i)=>{
      // platform
      for(let x=-1;x<=1;x++) for(let z=-1;z<=1;z++) box(P.wood, cx+s.dx+x, cy+1.2, cz+z-1, 1,0.25,1);
      // frame
      box(P.woodDark, cx+s.dx-1.1, cy+2.0, cz-1-1.1, 0.2,1.8,0.2);
      box(P.woodDark, cx+s.dx+1.1, cy+2.0, cz-1-1.1, 0.2,1.8,0.2);
      box(P.woodDark, cx+s.dx-1.1, cy+2.0, cz-1+1.1, 0.2,1.8,0.2);
      box(P.woodDark, cx+s.dx+1.1, cy+2.0, cz-1+1.1, 0.2,1.8,0.2);
      box(s.col, cx+s.dx, cy+3.0, cz-1, 2.6,0.2,2.6);
      // stage-specific props
      if(i===0){ // discover: magnifier / map blocks
        box(P.ivory, cx+s.dx, cy+1.8, cz-1, 1.0,0.7,0.1);
        box(s.col, cx+s.dx, cy+1.8, cz-0.9, 0.75,0.45,0.08);
        box(P.woodDark, cx+s.dx+0.8, cy+1.5, cz-0.6, 0.15,0.8,0.15);
      } else if(i===1){ // design: stacked color blocks
        box(P.pink, cx+s.dx-0.4, cy+1.7, cz-1, 0.7,0.7,0.7);
        box(P.cyan, cx+s.dx+0.4, cy+1.6, cz-0.8, 0.6,0.6,0.6);
        box(P.lime, cx+s.dx, cy+2.3, cz-1, 0.55,0.55,0.55);
      } else if(i===2){ // build: half-built wall + crane-ish arm
        box(P.wall, cx+s.dx-0.8, cy+1.7, cz-1.2, 0.6,0.9,0.6);
        box(P.wall, cx+s.dx-0.2, cy+1.7, cz-1.2, 0.6,0.9,0.6);
        box(P.wall, cx+s.dx-0.8, cy+2.6, cz-1.2, 0.6,0.9,0.6);
        box(P.woodDark, cx+s.dx+0.9, cy+2.2, cz-0.8, 0.18,2.2,0.18);
        box(P.woodDark, cx+s.dx+0.4, cy+3.2, cz-0.8, 1.2,0.18,0.18);
        box(P.charcoal, cx+s.dx-0.1, cy+2.9, cz-0.8, 0.25,0.5,0.25);
      } else { // launch: rocket/flag
        box(P.ivory, cx+s.dx, cy+2.1, cz-1, 0.7,1.4,0.7);
        box(s.col, cx+s.dx, cy+3.0, cz-1, 0.5,0.5,0.5);
        box(P.coral, cx+s.dx-0.45, cy+1.6, cz-1, 0.25,0.5,0.25);
        box(P.coral, cx+s.dx+0.45, cy+1.6, cz-1, 0.25,0.5,0.25);
        box(P.coral, cx+s.dx, cy+1.6, cz-1.45, 0.25,0.5,0.25);
      }
      // number block in front
      box(P.charcoal, cx+s.dx, cy+1.15, cz+0.9, 1.0,0.35,0.35);
      box(s.col, cx+s.dx, cy+1.15, cz+1.1, 0.5,0.18,0.05);
    });
    // scattered construction blocks
    addCrate(cx-3.5, cz+3.0, cy, P.coral);
    addCrate(cx-2.8, cz+3.6, cy, P.cyan);
    addCrate(cx+4.2, cz+3.2, cy, P.gold);
    box(P.woodDark, cx+3.2, cy+1.3, cz+3.8, 1.6,0.2,0.25);
    box(P.woodDark, cx+3.2, cy+1.55, cz+3.8, 1.2,0.2,0.25);
    markers.process = {x:cx-0.5, y:cy+1.62, z:cz+3.6};
  }  // ---------- ISLAND 07: ABOUT (CALM / GARDEN) ----------
  function buildAbout(){
    const [cx,cy,cz] = LAYOUT[6].pos;
    islandBase(cx,cz, 6.8, 6.2, cy, {grass:P.grassTop, grass2:P.grassMid, pond:true, pondOffset:[2.5,2.0], pondR:1.8});
    // small cozy house
    for(let x=-1;x<=2;x++){
      for(let z=-2;z<=1;z++){
        box(P.wall, cx+x-2, cy+1.5, cz+z, 1,1,1);
        box(P.wall, cx+x-2, cy+2.5, cz+z, 1,1,1);
      }
    }
    for(let x=-1;x<=2;x++) for(let z=-2;z<=1;z++) box(P.roof, cx+x-2, cy+3.4, cz+z, 1.05,0.55,1.05);
    for(let x=0;x<=1;x++) for(let z=-1;z<=0;z++) box(P.roofDark, cx+x-2, cy+4.0, cz+z, 1.1,0.55,1.1);
    box(P.woodDark, cx-1.5, cy+1.4, cz+1.55, 0.7,1.1,0.15);
    box(P.cyan, cx-0.2, cy+2.2, cz+1.55, 0.55,0.55,0.12);
    box(P.cyan, cx-2.8, cy+2.2, cz+1.55, 0.55,0.55,0.12);
    // chimney
    box(P.stone, cx+0.2, cy+4.2, cz-1.2, 0.6,1.2,0.6);
    // bench & garden
    addBench(cx+2.8, cz-1.5, cy, 0.3);
    addLamp(cx+1.2, cz-2.8, cy);
    addCherry(cx+4.8, cz-3.2, cy, 3, 1);
    addCherry(cx-5.2, cz+2.5, cy, 2, 0);
    addPine(cx-5.5, cz-3.5, cy, 3);
    addPine(cx+5.8, cz+3.5, cy, 2);
    addBush(cx-3.8, cz+3.8, cy, P.leaf);
    addBush(cx+4.2, cz+0.5, cy, P.leafDark);
    // flowers around pond
    for(let i=0;i<8;i++){
      const a = i/8*Math.PI*2;
      box([P.flowerRed,P.flowerYel,P.flowerWht,P.pink][i%4], cx+2.5+Math.cos(a)*2.4, cy+1.15, cz+2.0+Math.sin(a)*1.8, 0.24,0.3,0.24);
    }
    // stepping stones
    [[0.5,0.5],[1.4,1.0],[2.0,0.2],[-0.5,1.5]].forEach(([px,pz])=> box(P.sand, cx+px, cy+1.02, cz+pz, 0.8,0.14,0.8));
    // calm fireflies / sparkles (floaters)
    floaters.push({x:cx+1.5,y:cy+2.8,z:cz+0.5,c:P.gold,s:0.22,phase:0.5,amp:0.3});
    floaters.push({x:cx-3.5,y:cy+3.2,z:cz-1.0,c:P.lime,s:0.2,phase:1.8,amp:0.25});
    floaters.push({x:cx+3.0,y:cy+3.6,z:cz+2.5,c:P.gold,s:0.18,phase:2.6,amp:0.28});
    markers.about = {x:cx+1.0, y:cy+1.62, z:cz+0.2};
  }

  // ---------- ISLAND 08: CONTACT (GATEWAY) ----------
  function buildContact(){
    const [cx,cy,cz] = LAYOUT[7].pos;
    islandBase(cx,cz, 6.2, 5.6, cy, {grass:P.grassTop, grass2:P.grassMid});
    // gateway arch
    box(P.wall, cx-2.2, cy+1.8, cz-0.5, 0.7,1.8,0.7);
    box(P.wall, cx+2.2, cy+1.8, cz-0.5, 0.7,1.8,0.7);
    box(P.wall, cx-2.2, cy+3.2, cz-0.5, 0.7,1.0,0.7);
    box(P.wall, cx+2.2, cy+3.2, cz-0.5, 0.7,1.0,0.7);
    // arch top
    for(let x=-2;x<=2;x++) box(P.lime, cx+x, cy+3.9, cz-0.5, 1,0.55,0.9);
    box(P.lime, cx-1.6, cy+4.5, cz-0.5, 0.8,0.45,0.8);
    box(P.lime, cx+1.6, cy+4.5, cz-0.5, 0.8,0.45,0.8);
    box(P.lime, cx, cy+4.8, cz-0.5, 1.2,0.45,0.8);
    // inner glow blocks
    box(P.cyan, cx-1.4, cy+2.2, cz-0.5, 0.18,1.4,0.18);
    box(P.pink, cx+1.4, cy+2.2, cz-0.5, 0.18,1.4,0.18);
    // platform
    for(let x=-1;x<=1;x++) for(let z=1;z<=3;z++) box(P.sand, cx+x, cy+1.02, cz+z, 1,0.16,1);
    // floating cubes / celebration vibe
    floaters.push({x:cx-3.5,y:cy+3.4,z:cz+2.0,c:P.lime,s:0.45,phase:0.3,amp:0.3});
    floaters.push({x:cx+3.5,y:cy+3.8,z:cz+1.5,c:P.pink,s:0.42,phase:1.1,amp:0.28});
    floaters.push({x:cx-2.0,y:cy+5.2,z:cz-1.5,c:P.cyan,s:0.35,phase:1.9,amp:0.22});
    floaters.push({x:cx+2.2,y:cy+5.0,z:cz-2.0,c:P.gold,s:0.32,phase:2.5,amp:0.24});
    floaters.push({x:cx, y:cy+5.6, z:cz-0.5,c:P.ivory,s:0.3,phase:0.8,amp:0.2});
    // gateway glow blocks + bloom
    box(P.lime, cx, cy+4.2, cz-0.5, 0.5,0.5,0.5);
    glow(cx, cy+4.2, cz-0.5, 1.8, 0xb9f636, 0.14);
    glow(cx-1.4, cy+2.2, cz-0.5, 1.0, 0x93d7ff, 0.12);
    glow(cx+1.4, cy+2.2, cz-0.5, 1.0, 0xffb3da, 0.12);
    addBush(cx-3.8, cz-2.5, cy, P.leaf);
    addBush(cx+3.8, cz-2.5, cy, P.leafDark);
    addCherry(cx-4.8, cz+2.8, cy, 2, 2);
    addCherry(cx+4.8, cz+3.0, cy, 2, 0);
    addSign(cx+3.2, cz+2.6, cy, P.lime);
    markers.contact = {x:cx, y:cy+1.62, z:cz+2.0};
  }  // ---------- SHARED: clouds, water, markers ----------
  const floaters = [];
  const markers = {};
  const interactives = []; // {type,index,x,y,z,radius}
  const clouds = [];
  const petals = [];

  // Build all islands
  buildEntry();
  buildHero();
  buildStudio();
  buildWork();
  buildServices();
  buildProcess();
  buildAbout();
  buildContact();

  // ambient clouds (world-space) - voxel clouds above and behind islands
  const cloudDefs = [
    [-18, 15, 10, 1.4], [-6, 18, -26, 1.8], [10, 13, 20, 1.0],
    [20, 17, -34, 1.9], [38, 14, 16, 1.2], [52, 19, -36, 1.6],
    [70, 15, 18, 1.3], [86, 18, -34, 1.8], [104, 14, 16, 1.2],
    [120, 17, -38, 1.7], [138, 15, 14, 1.3], [156, 19, -34, 1.9],
    [174, 14, 18, 1.1], [192, 17, -30, 1.6], [212, 15, 10, 1.3],
    [230, 18, -24, 1.5], [100, 22, -10, 2.0], [50, 21, -6, 1.6], [160, 22, -14, 1.8]
  ];
  function addCloudCluster(cx,cy,cz,s,phase){
    const puffs = [
      [0,0,0],[1.2,0,0],[-1.2,0,0.2],[2.2,0,-0.1],[-2.2,0,-0.1],
      [0.2,0.05,1.1],[0.8,0.05,-1.1],[-0.6,0.05,-1.0],[1.6,0.05,0.8],[-1.6,0.05,0.7],
      [0.5,0.75,0],[-0.4,0.75,0.3],[1.2,0.7,-0.2],[-1.0,0.7,-0.2],[0.1,1.25,0],[0.8,1.15,0.1],
      [1.8,0.1,0.2],[-1.8,0.1,-0.3]
    ];
    const cluster = [];
    puffs.forEach(([px,py,pz],j)=>{
      const wob = 1 + ((j%3)-1)*0.06;
      cluster.push({x:cx+px*s*1.3, y:cy+py*s*0.9, z:cz+pz*s*1.3, sx:1.7*s*wob, sy:0.9*s, sz:1.7*s*wob, c:P.cloud});
      if(py < 0.5) cluster.push({x:cx+px*s*1.3, y:cy+py*s*0.9-0.35*s, z:cz+pz*s*1.3, sx:1.35*s*wob, sy:0.28*s, sz:1.35*s*wob, c:0xD8DEFF});
    });
    clouds.push({x:cx,y:cy,z:cz,s,phase,cluster});
  }
  cloudDefs.forEach(([x,y,z,s],i)=> addCloudCluster(x,y,z,s,i*0.7));

  // Waterfall particles (hero island) - dynamic
  // we'll return metadata for animation
  const hero = LAYOUT[1].pos;
  const waterfall = { x: hero[0]-5.8, y: hero[1], z: hero[2]+1.6, count: 7 };

  // Cherry petals near hero/about
  function addPetalField(cx,cy,cz,spreadX,spreadZ,count){
    for(let i=0;i<count;i++){
      petals.push({
        x: cx + (rand(i*13+cx)-0.5)*spreadX,
        y: cy + 2.5 + rand(i*17+cz)*4,
        z: cz + (rand(i*19+cx)-0.5)*spreadZ,
        phase: rand(i*23)*Math.PI*2,
        speed: 0.25 + rand(i*29)*0.25,
        sway: 0.25 + rand(i*31)*0.35
      });
    }
  }
  addPetalField(LAYOUT[1].pos[0]-1, LAYOUT[1].pos[1], LAYOUT[1].pos[2]-2, 10, 10, isMobile?10:22);
  addPetalField(LAYOUT[6].pos[0], LAYOUT[6].pos[1], LAYOUT[6].pos[2], 8, 8, isMobile?6:12);

  // build all static instanced meshes
  const meshes = builder.build();

  // soft blob shadows (small details / grounding)
  if(shadows.length){
    const sGeo = new THREE.BoxGeometry(1,1,1);
    const sMat = new THREE.MeshBasicMaterial({color:0x0f1f78, transparent:true, opacity:0.22, depthWrite:false});
    const sMesh = new THREE.InstancedMesh(sGeo, sMat, shadows.length);
    const dummy = new THREE.Object3D();
    shadows.forEach((s,i)=>{
      dummy.position.set(s.x, s.y, s.z);
      dummy.scale.set(s.sx, s.sy, s.sz);
      dummy.rotation.set(0,0,0);
      dummy.updateMatrix();
      sMesh.setMatrixAt(i, dummy.matrix);
    });
    sMesh.instanceMatrix.needsUpdate = true;
    sMesh.renderOrder = -1;
    group.add(sMesh);
  }

  // light bloom sprites (cheap glow)
  if(glows.length){
    glows.forEach(g=>{
      const geo = new THREE.SphereGeometry(g.s*0.5, 10, 10);
      const mat = new THREE.MeshBasicMaterial({color:g.c, transparent:true, opacity:g.o, depthWrite:false});
      const m = new THREE.Mesh(geo, mat);
      m.position.set(g.x,g.y,g.z);
      group.add(m);
    });
  }

  // cloud meshes (separate, gently animated)
  const cloudGroup = new THREE.Group();
  cloudGroup.name = 'Clouds';
  group.add(cloudGroup);
  const cloudGeo = new THREE.BoxGeometry(1,1,1);
  const cloudMat = new THREE.MeshStandardMaterial({color:0xffffff, roughness:1.0, metalness:0.0, flatShading:true, vertexColors:true});
  clouds.forEach((cl, idx)=>{
    // single instanced mesh per cluster to keep draw calls reasonable
    const inst = new THREE.InstancedMesh(cloudGeo, cloudMat, cl.cluster.length);
    const dummy = new THREE.Object3D();
    cl.cluster.forEach((it,i)=>{
      dummy.position.set(it.x - cl.x, it.y - cl.y, it.z - cl.z);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.rotation.set(0,0,0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, new THREE.Color(it.c));
    });
    inst.instanceMatrix.needsUpdate = true;
    if(inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.position.set(cl.x, cl.y, cl.z);
    inst.userData.baseX = cl.x;
    inst.userData.baseY = cl.y;
    inst.userData.phase = cl.phase;
    inst.userData.speed = 0.015 + (idx%5)*0.002;
    cloudGroup.add(inst);
  });

  // Floating accent cubes as individual small meshes (few) so we can animate them
  const floaterGroup = new THREE.Group();
  floaterGroup.name = 'Floaters';
  group.add(floaterGroup);
  const floaterMeshes = floaters.map(f=>{
    const geo = new THREE.BoxGeometry(f.s, f.s, f.s);
    const mat = new THREE.MeshLambertMaterial({color:f.c});
    const m = new THREE.Mesh(geo, mat);
    m.position.set(f.x,f.y,f.z);
    m.rotation.y = rand(f.x*f.z)*Math.PI;
    m.userData.baseY = f.y;
    m.userData.phase = f.phase;
    m.userData.amp = f.amp || 0.25;
    floaterGroup.add(m);
    return m;
  });

  // petals as small instanced mesh
  let petalMesh = null;
  if(petals.length){
    const pGeo = new THREE.BoxGeometry(0.16,0.06,0.16);
    const pMat = new THREE.MeshLambertMaterial({color:P.blossomB});
    petalMesh = new THREE.InstancedMesh(pGeo, pMat, petals.length);
    petalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(petalMesh);
  }

  // waterfall drops as instanced mesh
  const dropGeo = new THREE.BoxGeometry(0.7,0.5,0.8);
  const dropMat = new THREE.MeshStandardMaterial({color:P.water, transparent:true, opacity:0.85, roughness:0.2, metalness:0.05, flatShading:true});
  const dropMesh = new THREE.InstancedMesh(dropGeo, dropMat, waterfall.count);
  dropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(dropMesh);
  const foamGeo = new THREE.BoxGeometry(0.45,0.28,0.55);
  const foamMat = new THREE.MeshStandardMaterial({color:P.foam, transparent:true, opacity:0.9, roughness:0.35, metalness:0.0, flatShading:true});
  const foamMesh = new THREE.InstancedMesh(foamGeo, foamMat, waterfall.count);
  foamMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(foamMesh);

  // ground plane (big, under everything) for visual cohesion
  const groundGeo = new THREE.PlaneGeometry(600, 300);
  const groundMat = new THREE.MeshBasicMaterial({color:P.cobaltDeep});
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI/2;
  ground.position.set(100, -12, -10);
  group.add(ground);

  // distant tiny islands silhouettes for depth
  const distant = new InstancedBuilder(group);
  const dBox = (c,x,y,z,sx,sy,sz)=>distant.add(c,x,y,z,sx,sy,sz,0);
  function distantIsland(cx,cy,cz,scale,leafCol){
    for(let x=-2;x<=2;x++) for(let z=-2;z<=2;z++){
      const d=Math.abs(x)+Math.abs(z);
      if(d>3) continue;
      dBox(P.stone, cx+x*scale, cy, cz+z*scale, scale, scale*0.8, scale);
      dBox(leafCol||P.grassDark, cx+x*scale, cy+scale*0.8, cz+z*scale, scale, scale*0.7, scale);
    }
    dBox(P.trunk, cx, cy+scale*1.6, cz, scale*0.4, scale*1.2, scale*0.4);
    dBox(P.blossomA, cx, cy+scale*2.6, cz, scale*1.6, scale*1.2, scale*1.6);
  }
  distantIsland(-30,-6,-45,1.4,P.grassDark);
  distantIsland(70,-5,-55,1.2,P.grassDark);
  distantIsland(150,-7,-50,1.8,P.grassDark);
  distantIsland(230,-5,-40,1.3,P.grassDark);
  distantIsland(120,-4,35,1.1,P.grassDark);
  distantIsland(30,-6,40,1.5,P.grassDark);
  distant.build();

  return { group, floaters, floaterMeshes, petals, petalMesh, waterfall, dropMesh, foamMesh, clouds, cloudGroup, markers, interactives, meshes };
}