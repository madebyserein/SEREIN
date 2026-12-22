import * as THREE from '../public/vendor/three.module.js';
import { ISLANDS, LAYOUT, PALETTE } from './config.js';
import { buildWorld } from './islands.js';
import { BridgeSystem } from './bridges.js';
import { Sero } from './sero.js';

const canvas = document.getElementById('world-canvas');
const loaderEl = document.getElementById('loader');
const loaderFill = document.getElementById('loader-bar-fill');
const loaderPct = document.getElementById('loader-pct');
const loaderLabel = document.getElementById('loader-label');
const speechBubble = document.getElementById('speech-bubble');
const speechBubbleText = document.getElementById('speech-bubble-text');
const coordEl = document.getElementById('hud-coord');
const progressFill = document.getElementById('progress-fill');
const noWebgl = document.getElementById('no-webgl');
const scrollRunwayInner = document.getElementById('scroll-runway-inner');
const hudMenu = document.getElementById('hud-menu');
const mobileNav = document.getElementById('mobile-nav');

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMobile = window.matchMedia('(max-width: 680px)').matches || /Mobi|Android/i.test(navigator.userAgent);
const isTablet = window.matchMedia('(max-width: 980px)').matches;

const state = {
  progress: 0,
  targetProgress: 0,
  activeIsland: 0,
  ready: false,
  world: null,
  bridges: null,
  sero: null,
  lastInteraction: performance.now(),
  idleTriggered: false,
  pointer: { x: 0, y: 0, nx: 0, ny: 0, world: new THREE.Vector3() },
  scrollHeight: 1,
  moving: false,
  moveDir: 0,
  lastProgress: 0,
  lastMoveTime: 0,
  arrivalIsland: -1,
  arrivalTime: 0,
  speechUntil: 0,
  speechText: '',
  camera: null,
  renderer: null,
  scene: null,
  raycaster: new THREE.Raycaster(),
  ndc: new THREE.Vector2(),
  groundPlane: new THREE.Plane(new THREE.Vector3(0,1,0), -1), // y=1 plane approx
  clock: new THREE.Clock(),
  camPos: new THREE.Vector3(),
  camLook: new THREE.Vector3(0,1.5,0),
  camPosTarget: new THREE.Vector3(),
  camLookTarget: new THREE.Vector3(0,1.5,0),
  fpsLast: 0,
  hidden: false,
};

function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }
function lerp(a,b,t){ return a + (b-a)*t; }
function damp(a,b,lambda,dt){ return lerp(a,b,1-Math.exp(-lambda*dt)); }

function setLoader(pct, label){
  const p = clamp(Math.round(pct),0,100);
  loaderFill.style.width = p + '%';
  loaderPct.textContent = p + '%';
  if(label) loaderLabel.textContent = label;
}
function showSpeech(text, ms=2800){
  state.speechText = text;
  state.speechUntil = performance.now() + ms;
  speechBubbleText.textContent = text;
  speechBubble.classList.add('is-visible');
  speechBubble.setAttribute('aria-hidden','false');
}
function hideSpeech(){
  speechBubble.classList.remove('is-visible');
  speechBubble.setAttribute('aria-hidden','true');
}
function maybeHideSpeech(){
  if(state.speechText && performance.now() > state.speechUntil){ hideSpeech(); state.speechText=''; }
}
function markInteraction(){
  state.lastInteraction = performance.now();
  state.idleTriggered = false;
}
['pointerdown','wheel','keydown','touchstart'].forEach(evt=>window.addEventListener(evt, markInteraction, {passive:true}));
window.addEventListener('pointermove', (e)=>{
  // don't count passive mouse drift as "interaction" for idle timer; only real actions reset idle
  state.pointer.x = e.clientX;
  state.pointer.y = e.clientY;
  state.pointer.nx = (e.clientX / window.innerWidth) * 2 - 1;
  state.pointer.ny = -((e.clientY / window.innerHeight) * 2 - 1);
}, {passive:true});

function islandName(i){ return ISLANDS[i] ? ISLANDS[i].name : ''; }
function setActiveIsland(i){
  i = clamp(Math.round(i), 0, ISLANDS.length-1);
  if(state.activeIsland === i) { updateHud(); return; }
  state.activeIsland = i;
  updateHud();
  updatePanels();
}
function updateHud(){
  const i = state.activeIsland;
  const isl = ISLANDS[i];
  coordEl.innerHTML = '<span class="hud-coord-num">'+isl.num+'</span> / '+isl.name;
  document.querySelectorAll('[data-nav]').forEach(btn=>{
    const n = Number(btn.getAttribute('data-nav'));
    const active = n === i;
    btn.classList.toggle('is-active', active);
    if(btn.classList.contains('p-dot')){
      btn.classList.toggle('is-past', n < i);
    }
    if(btn.classList.contains('nav-pill')){
      btn.setAttribute('aria-current', active ? 'true' : 'false');
    }
  });
  const prog = clamp(state.progress / (ISLANDS.length-1), 0, 1);
  progressFill.style.width = (prog*100) + '%';
}
function updatePanels(){
  const i = state.activeIsland;
  document.querySelectorAll('.island-panel').forEach(p=>{
    const n = Number(p.getAttribute('data-island'));
    const active = n === i;
    p.classList.toggle('is-active', active);
    p.setAttribute('aria-hidden', active ? 'false' : 'true');
  });
}

function setupNav(){
  function goTo(index){
    index = clamp(index,0,ISLANDS.length-1);
    markInteraction();
    // smooth scroll to target
    const target = (index / (ISLANDS.length-1)) * state.scrollHeight;
    window.scrollTo({top: target, behavior: reducedMotion ? 'auto' : 'smooth'});
    closeMobileNav();
  }
  document.querySelectorAll('[data-nav]').forEach(btn=>{
    btn.addEventListener('click', (e)=>{
      e.preventDefault();
      goTo(Number(btn.getAttribute('data-nav')));
    });
  });
  document.querySelectorAll('[data-goto]').forEach(btn=>{
    btn.addEventListener('click', (e)=>{
      e.preventDefault();
      goTo(Number(btn.getAttribute('data-goto')));
    });
  });
  const home = document.getElementById('nav-home');
  if(home) home.addEventListener('click', ()=>goTo(0));

  if(hudMenu){
    hudMenu.addEventListener('click', ()=>{
      const open = hudMenu.getAttribute('aria-expanded') === 'true';
      if(open) closeMobileNav(); else openMobileNav();
    });
  }
  mobileNav && mobileNav.addEventListener('click', (e)=>{
    if(e.target === mobileNav) closeMobileNav();
  });
  window.addEventListener('keydown', (e)=>{
    if(e.key === 'Escape') closeMobileNav();
    if(e.key === 'ArrowRight' || e.key === 'PageDown'){ /* let scroll handle */ }
  });
}
function openMobileNav(){
  hudMenu.setAttribute('aria-expanded','true');
  mobileNav.classList.add('is-open');
  mobileNav.setAttribute('aria-hidden','false');
}
function closeMobileNav(){
  hudMenu.setAttribute('aria-expanded','false');
  mobileNav.classList.remove('is-open');
  mobileNav.setAttribute('aria-hidden','true');
}

function setupScroll(){
  function resizeRunway(){
    const h = window.innerHeight;
    // 1 viewport per island transition + a bit of hold at end
    const total = (ISLANDS.length - 1) * h * 1.05 + h * 0.4;
    scrollRunwayInner.style.height = total + 'px';
    state.scrollHeight = Math.max(1, total - h);
  }
  resizeRunway();
  window.addEventListener('resize', resizeRunway);
  window.addEventListener('scroll', ()=>{
    const y = window.scrollY || window.pageYOffset || 0;
    const p = clamp(y / state.scrollHeight, 0, 1) * (ISLANDS.length - 1);
    state.targetProgress = p;
  }, {passive:true});
  // initialize
  const y = window.scrollY || 0;
  state.targetProgress = clamp(y / Math.max(1,state.scrollHeight), 0, 1) * (ISLANDS.length - 1);
  state.progress = state.targetProgress;
}function makeRenderer(){
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isMobile,
    alpha: false,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.6 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(PALETTE.cobalt, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  state.renderer = renderer;
  return renderer;
}


function makeScene(){
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.cobalt);
  // soft fog for depth
  scene.fog = new THREE.Fog(PALETTE.cobalt, 55, 190);
  state.scene = scene;

  // lights
  const ambient = new THREE.AmbientLight(0xffffff, 0.72);
  scene.add(ambient);
  const hemi = new THREE.HemisphereLight(0xdff1ff, 0x6b7fd6, 0.45);
  hemi.position.set(0, 80, 0);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff6df, 1.18);
  sun.position.set(70, 140, 60);
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0xdde6ff, 0.38);
  fill.position.set(-90, 60, -40);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xb9f636, 0.16);
  rim.position.set(-50, 35, 90);
  scene.add(rim);

  // a few point lights near key islands for warmth
  const warm1 = new THREE.PointLight(0xffe8b0, 0.75, 45);
  warm1.position.set(LAYOUT[1].pos[0]+2, LAYOUT[1].pos[1]+6, LAYOUT[1].pos[2]+2);
  scene.add(warm1);
  const warm2 = new THREE.PointLight(0xffd6f0, 0.45, 38);
  warm2.position.set(LAYOUT[6].pos[0]+1, LAYOUT[6].pos[1]+5, LAYOUT[6].pos[2]+1);
  scene.add(warm2);
  // accent lights for lamps/signs/gateway glow
  const accent1 = new THREE.PointLight(0xb9f636, 0.7, 30);
  accent1.position.set(LAYOUT[7].pos[0], LAYOUT[7].pos[1]+4.8, LAYOUT[7].pos[2]);
  scene.add(accent1);
  const accent2 = new THREE.PointLight(0x93d7ff, 0.45, 28);
  accent2.position.set(LAYOUT[0].pos[0], LAYOUT[0].pos[1]+4.2, LAYOUT[0].pos[2]-1);
  scene.add(accent2);
  const accent3 = new THREE.PointLight(0xfff0a8, 0.4, 24);
  accent3.position.set(LAYOUT[1].pos[0]+4.8, LAYOUT[1].pos[1]+4.0, LAYOUT[1].pos[2]+3.2);
  scene.add(accent3);

  return scene;
}

function makeCamera(){
  const camera = new THREE.PerspectiveCamera(50, window.innerWidth/window.innerHeight, 0.1, 400);
  const i = 0;
  const look = LAYOUT[i].look;
  const off = camOffsetFor(i);
  camera.position.set(look[0]+off[0], look[1]+off[1], look[2]+off[2]);
  camera.lookAt(look[0],look[1],look[2]);
  state.camera = camera;
  state.camPos.copy(camera.position);
  state.camLook.set(look[0],look[1],look[2]);
  state.camPosTarget.copy(state.camPos);
  state.camLookTarget.copy(state.camLook);
  return camera;
}

function camOffsetFor(i){
  const base = LAYOUT[i].camOffset;
  // responsive tweaks
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  let x = base[0], y = base[1], z = base[2];
  if(isMobile){
    // pull back and raise for portrait
    x *= 0.5;
    y += 2.0;
    z += 6.5;
  } else if(isTablet){
    y += 0.8;
    z += 2.5;
  } else if(aspect < 1.3){
    z += 2.0;
  } else if(aspect > 1.8){
    z -= 0.5;
    y -= 0.2;
  }
  // on small screens keep composition slightly right so left content panel has room
  return [x,y,z];
}

function onResize(){
  if(!state.renderer || !state.camera) return;
  const w = window.innerWidth, h = window.innerHeight;
  state.camera.aspect = w/h;
  state.camera.updateProjectionMatrix();
  state.renderer.setSize(w,h,false);
  state.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, isMobile?1.5:2));

}
window.addEventListener('resize', onResize);

function getSeroPose(progress){
  // progress 0..7
  // when on island (near integer), place on island marker
  // when between i and i+1, sample bridge i at local t
  const max = ISLANDS.length - 1;
  const p = clamp(progress, 0, max);
  const seg = Math.floor(p);
  const t = p - seg; // 0..1
  const onIsland = t < 0.04 || t > 0.96;
  const islandIndex = t < 0.5 ? seg : Math.min(max, seg+1);

  if(t < 0.04){
    // at island seg
    const m = markerFor(seg);
    return {pos: new THREE.Vector3(m.x,m.y,m.z), yaw: facingForIsland(seg), onIsland:true, islandIndex:seg, bridgeIndex:seg, t:0};
  }
  if(t > 0.96 && seg < max){
    const m = markerFor(seg+1);
    return {pos: new THREE.Vector3(m.x,m.y,m.z), yaw: facingForIsland(seg+1), onIsland:true, islandIndex:seg+1, bridgeIndex:seg, t:1};
  }
  if(seg >= max){
    const m = markerFor(max);
    return {pos: new THREE.Vector3(m.x,m.y,m.z), yaw: facingForIsland(max), onIsland:true, islandIndex:max, bridgeIndex:max-1, t:1};
  }
  // on bridge seg
  const sample = state.bridges ? state.bridges.sample(seg, t) : null;
  if(sample){
    return {pos: sample.pos.clone().add(new THREE.Vector3(0,0.52,0)), yaw: sample.yaw, onIsland:false, islandIndex: t<0.5?seg:seg+1, bridgeIndex:seg, t};
  }
  const m = markerFor(seg);
  return {pos:new THREE.Vector3(m.x,m.y,m.z), yaw:0, onIsland:true, islandIndex:seg, bridgeIndex:seg, t:0};
}

function markerFor(i){
  const key = ISLANDS[i].name.toLowerCase();
  const markers = (state.world && state.world.markers) ? state.world.markers : {};
  if(markers[key]) return markers[key];
  // fallback to layout
  const p = LAYOUT[i].pos;
  return {x:p[0], y:p[1]+1.62, z:p[2]+1.5};
}
function facingForIsland(i){
  // face toward next island (or toward camera on last)
  if(i < ISLANDS.length-1){
    const a = LAYOUT[i].pos, b = LAYOUT[i+1].pos;
    return Math.atan2(b[0]-a[0], b[2]-a[2]);
  } else {
    const a = LAYOUT[i-1].pos, b = LAYOUT[i].pos;
    return Math.atan2(b[0]-a[0], b[2]-a[2]) + Math.PI; // face back toward arrival
  }
}function updateCamera(dt){
  // camera follows Sero / active segment
  const p = clamp(state.progress, 0, ISLANDS.length-1);
  const seg = Math.floor(p);
  const t = p - seg;
  const next = Math.min(ISLANDS.length-1, seg+1);

  const lookA = new THREE.Vector3(LAYOUT[seg].look[0], LAYOUT[seg].look[1], LAYOUT[seg].look[2]);
  const lookB = new THREE.Vector3(LAYOUT[next].look[0], LAYOUT[next].look[1], LAYOUT[next].look[2]);
  const offA = camOffsetFor(seg);
  const offB = camOffsetFor(next);

  // blend look and offset; bias toward island when near it
  const blend = smoothstep01(t);
  const look = lookA.clone().lerp(lookB, blend);

  // When on bridge, nudge camera to frame Sero from side a bit
  const onBridge = t > 0.06 && t < 0.94 && seg < ISLANDS.length-1;
  const bridgeNudgeX = onBridge ? Math.sin(t*Math.PI) * (seg%2===0 ? 1.2 : -1.2) : 0;
  const bridgeNudgeY = onBridge ? Math.sin(t*Math.PI) * 0.6 : 0;
  const bridgeNudgeZ = onBridge ? Math.sin(t*Math.PI) * 0.4 : 0;

  const off = {
    x: lerp(offA[0], offB[0], blend) + bridgeNudgeX,
    y: lerp(offA[1], offB[1], blend) + bridgeNudgeY,
    z: lerp(offA[2], offB[2], blend) + bridgeNudgeZ
  };

  // If moving, keep Sero in frame by biasing look toward sero
  const pose = getSeroPose(p);
  const seroPos = pose.pos;
  const moving = Math.abs(state.progress - state.lastProgress) > 0.0005 || Math.abs(state.targetProgress - state.progress) > 0.0015;
  if(moving){
    look.lerp(new THREE.Vector3(seroPos.x, seroPos.y+1.0, seroPos.z), 0.4);
  } else {
    // idle on island: subtle framing on Sero
    look.lerp(new THREE.Vector3(seroPos.x, seroPos.y+1.0, seroPos.z), 0.18);
  }

  // Pointer parallax (very subtle)
  const px = (state.pointer.nx || 0) * (isMobile ? 0.15 : 0.5);
  const py = (state.pointer.ny || 0) * (isMobile ? 0.08 : 0.25);

  state.camLookTarget.copy(look);
  state.camPosTarget.set(look.x + off.x + px, look.y + off.y + py, look.z + off.z);

  const lambda = reducedMotion ? 100 : 3.5;
  state.camPos.x = damp(state.camPos.x, state.camPosTarget.x, lambda, dt);
  state.camPos.y = damp(state.camPos.y, state.camPosTarget.y, lambda, dt);
  state.camPos.z = damp(state.camPos.z, state.camPosTarget.z, lambda, dt);
  state.camLook.x = damp(state.camLook.x, state.camLookTarget.x, lambda, dt);
  state.camLook.y = damp(state.camLook.y, state.camLookTarget.y, lambda, dt);
  state.camLook.z = damp(state.camLook.z, state.camLookTarget.z, lambda, dt);

  state.camera.position.copy(state.camPos);
  state.camera.lookAt(state.camLook);
}
function smoothstep01(t){
  t = clamp(t,0,1);
  return t*t*(3-2*t);
}

function updateSero(dt){
  const sero = state.sero;
  if(!sero || !sero.ready) return;
  const p = clamp(state.progress, 0, ISLANDS.length-1);
  const pose = getSeroPose(p);

  // movement detection (compare target to actual for responsiveness)
  const deltaP = state.targetProgress - state.progress;
  const movingNow = Math.abs(deltaP) > 0.0015 || Math.abs(p - state.lastProgress) > 0.00035;
  const dir = deltaP > 0.001 ? 1 : (deltaP < -0.001 ? -1 : state.moveDir);

  if(movingNow){
    state.moving = true;
    state.moveDir = dir;
    state.lastMoveTime = performance.now();
  } else {
    // small grace period to avoid flicker
    if(performance.now() - state.lastMoveTime > 120) state.moving = false;
  }

  // place Sero
  sero.setPosition(pose.pos.x, pose.pos.y, pose.pos.z);

  // face travel direction while moving; face the camera/screen when stopped
  let yaw = pose.yaw;
  if (state.moving) {
    yaw = pose.yaw;
    if (state.moveDir < 0) yaw = pose.yaw + Math.PI;
  } else {
    // turn toward the camera so Sero faces the viewer/screen
    yaw = Math.atan2(state.camera.position.x - pose.pos.x, state.camera.position.z - pose.pos.z);
  }
  // smooth rotation
  const curY = sero.root.rotation.y;
  let dy = yaw - curY;
  dy = ((dy + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (dy < -Math.PI) dy += Math.PI * 2;
  sero.setRotationY(curY + dy * Math.min(1, dt * (state.moving ? 10 : 5)));

  // choose animation
  const now = performance.now();
  const idleFor = (now - state.lastInteraction) / 1000;

  let desired = 'idle';
  if(state.moving){
    desired = 'walk';
  } else if(pose.onIsland){
    // arrival moment
    const justArrived = (pose.islandIndex !== state.arrivalIsland) && (Math.abs(p - Math.round(p)) < 0.06);
    if(justArrived){
      state.arrivalIsland = pose.islandIndex;
      state.arrivalTime = now;
      // arrival reaction
      if(pose.islandIndex === 0){
        desired = 'wave';
      } else if(pose.islandIndex === ISLANDS.length-1){
        desired = 'celebrate';
      } else if(pose.islandIndex === 3 || pose.islandIndex === 5){
        desired = 'think';
      } else if(pose.islandIndex === 1){
        desired = 'jump';
      } else {
        desired = 'idle';
      }
      triggerArrivalSpeech(pose.islandIndex);
    } else {
      // within arrival window keep a friendly pose on some islands
      const sinceArrive = (now - state.arrivalTime) / 1000;
      if(pose.islandIndex === 0 && sinceArrive < 3.5) desired = 'wave';
      else if(pose.islandIndex === ISLANDS.length-1 && sinceArrive < 2.2) desired = 'celebrate';
      else if(pose.islandIndex === ISLANDS.length-1 && sinceArrive < 6) desired = 'wave';
      else if(pose.islandIndex === 1 && sinceArrive < 1.2) desired = 'jump';
      else if(pose.islandIndex === 6 && sinceArrive < 6) desired = 'think';
      else if(pose.islandIndex === 3 && sinceArrive < 4) desired = 'think';
      else if(pose.islandIndex === 5 && sinceArrive < 4) desired = 'think';
      else if(idleFor > 7) desired = 'idle';
      else {
        // recently interacted but not moving: a gentle idle keeps him alive (breathing anim in GLB)
        desired = 'idle';
      }
    }
  }

  // Don't spam crossfades
  if(sero.currentName !== desired){
    // use softer fade for idle/walk transitions
    const fade = (desired === 'walk' || sero.currentName === 'walk') ? 0.25 : 0.45;
    sero.play(desired, fade);
  }

  sero.update(dt);

  // when stopped Sero faces the screen (handled by body yaw above); relax head
  if(sero.headNode){
    sero.headNode.rotation.y += (0 - sero.headNode.rotation.y) * 0.08;
  }

  // update speech bubble position
  updateSpeechPosition();
}

function triggerArrivalSpeech(islandIndex){
  const lines = {
    0: "HEY! I'M SERO. WELCOME TO MY WORLD.",
    1: "THIS IS SEREIN. IDEAS START HERE.",
    2: "SMALL STUDIO. BIG ON CRAFT.",
    3: "COME SEE WHAT WE'VE BUILT.",
    4: "HERE'S WHAT WE CAN MAKE FOR YOU.",
    5: "THIS IS HOW IT ALL COMES TOGETHER.",
    6: "MADE WITH CARE. ALWAYS.",
    7: "GOT AN IDEA? LET'S BUILD IT.",
  };
  const text = lines[islandIndex];
  if(text){
    // delay slightly so arrival feels natural
    setTimeout(()=>{
      // only show if still on that island
      if(state.activeIsland === islandIndex && !state.moving){
        showSpeech(text, islandIndex===0 ? 3400 : 2800);
      }
    }, islandIndex===0 ? 600 : 500);
  }
}

function updateSpeechPosition(){
  if(!speechBubble.classList.contains('is-visible')) return;
  if(!state.sero || !state.sero.ready) return;
  const wp = new THREE.Vector3();
  state.sero.getWorldPosition(wp);
  wp.y += 3.2; // above head
  wp.project(state.camera);
  const x = (wp.x * 0.5 + 0.5) * window.innerWidth;
  const y = (-wp.y * 0.5 + 0.5) * window.innerHeight;
  // hide if behind camera
  if(wp.z > 1){ speechBubble.style.opacity = '0'; return; }
  speechBubble.style.opacity = '';
  speechBubble.style.left = x + 'px';
  speechBubble.style.top = y + 'px';
}function updateFloaters(time){
  const fm = state.world.floaterMeshes;
  for(const m of fm){
    m.position.y = m.userData.baseY + Math.sin(time * 1.2 + m.userData.phase) * m.userData.amp;
    m.rotation.y += 0.006;
    m.rotation.x = Math.sin(time * 0.6 + m.userData.phase) * 0.08;
  }
}

function updatePetals(time, dt){
  const pm = state.world.petalMesh;
  if(!pm) return;
  const petals = state.world.petals;
  const dummy = state._petalDummy || (state._petalDummy = new THREE.Object3D());
  for(let i=0;i<petals.length;i++){
    const p = petals[i];
    // fall and loop
    const y = ((p.y - time * p.speed * 0.35) % 5.5);
    const yy = y < 0 ? y + 5.5 : y;
    const baseY = (p.yBase || (p.yBase = p.y));
    const worldY = (baseY - 2.5) + yy;
    const x = p.x + Math.sin(time * 0.7 + p.phase) * p.sway;
    const z = p.z + Math.cos(time * 0.6 + p.phase) * p.sway * 0.6;
    dummy.position.set(x, worldY, z);
    dummy.rotation.set(time*0.4 + p.phase, time*0.7 + p.phase, 0);
    dummy.scale.set(1,1,1);
    dummy.updateMatrix();
    pm.setMatrixAt(i, dummy.matrix);
  }
  pm.instanceMatrix.needsUpdate = true;
}

function updateWaterfall(time){
  const wf = state.world.waterfall;
  const drops = state.world.dropMesh;
  const foams = state.world.foamMesh;
  const dummy = state._wfDummy || (state._wfDummy = new THREE.Object3D());
  const count = wf.count;
  for(let i=0;i<count;i++){
    const t = ((time * 2.0 + i * 0.45) % 4.2);
    const y = wf.y - t*0.75;
    const x = wf.x + Math.sin(time*1.5 + i) * 0.06;
    const z = wf.z + (i%2)*0.18 - 0.09;
    dummy.position.set(x,y,z);
    dummy.rotation.set(0,0,0);
    dummy.scale.set(1, 1 - t*0.05, 1);
    dummy.updateMatrix();
    drops.setMatrixAt(i, dummy.matrix);

    // foam splash near bottom
    const by = wf.bottomY !== undefined ? wf.bottomY : (wf.y - 3.0);
    const fy = by + Math.sin(time*4 + i)*0.06;
    const s = 0.55 + ((Math.sin(time*3 + i*1.7)+1)/2)*0.45;
    dummy.position.set(wf.x + (i-4.5)*0.14, fy, wf.z + 0.1);
    dummy.scale.set(s, s*0.6, s);
    dummy.updateMatrix();
    foams.setMatrixAt(i, dummy.matrix);
  }
  drops.instanceMatrix.needsUpdate = true;
  foams.instanceMatrix.needsUpdate = true;
}

function updateClouds(time){
  if(!state.world || !state.world.cloudGroup) return;
  state.world.cloudGroup.children.forEach((m,i)=>{
    m.position.x = m.userData.baseX + Math.sin(time*0.04 + m.userData.phase) * 1.6;
    m.position.y = m.userData.baseY + Math.sin(time*0.16 + m.userData.phase) * 0.22;
  });
}

function pickSero(event){
  if(!state.sero || !state.sero.ready) return false;
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  const y = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
  state.raycaster.setFromCamera({x,y}, state.camera);
  // intersect sero meshes
  const hits = [];
  state.sero.model.traverse(obj=>{ if(obj.isMesh) hits.push(obj); });
  const res = state.raycaster.intersectObjects(hits, false);
  if(res.length > 0){
    // playful click reaction (cycle so it's not always the same)
    markInteraction();
    const choices = ['wave','jump','celebrate'];
    const pickAnim = choices[Math.floor(Math.random()*choices.length)];
    state.sero.replay(pickAnim, 0.2);
    const lines = [
      "HEY! NEED A HAND? LET'S BUILD SOMETHING.",
      "SCROLL ON - THERE'S MORE TO SEE.",
      "I LOVE A GOOD IDEA.",
      "LET'S MAKE SOMETHING REAL."
    ];
    showSpeech(lines[Math.floor(Math.random()*lines.length)], 2200);
    // return to idle after
    setTimeout(()=>{
      if(state.sero && !state.moving){
        state.sero.play('idle', 0.45);
      }
    }, 1800);
    return true;
  }
  return false;
}

function setupInteraction(){
  canvas.addEventListener('pointerdown', (e)=>{
    pickSero(e);
  });

  // service cards: highlight active and nudge Sero reaction
  const cards = Array.from(document.querySelectorAll('.service-card'));
  cards.forEach((card, idx)=>{
    card.addEventListener('mouseenter', ()=>{
      cards.forEach(c=>c.setAttribute('aria-expanded','false'));
      card.setAttribute('aria-expanded','true');
      state.hoveredService = idx;
    });
    card.addEventListener('focus', ()=>{
      cards.forEach(c=>c.setAttribute('aria-expanded','false'));
      card.setAttribute('aria-expanded','true');
      state.hoveredService = idx;
    });
    card.addEventListener('click', ()=>{
      cards.forEach(c=>c.setAttribute('aria-expanded','false'));
      card.setAttribute('aria-expanded','true');
      state.hoveredService = idx;
      markInteraction();
      if(state.sero && !state.moving && state.activeIsland === 4){
        state.sero.play('jump', 0.2);
        setTimeout(()=>{ if(state.sero && !state.moving) state.sero.play('idle',0.35); }, 900);
      }
    });
  });
}

function setupReducedMotion(){
  if(!reducedMotion) return;
  // stop scroll-driven camera smoothing harshness and keep things calmer; we already damp with high lambda
  // also disable loader animation flourish by shortening
  document.documentElement.classList.add('reduced-motion');
}

function showNoWebgl(){
  noWebgl.hidden = false;
  noWebgl.classList.add('show');
  loaderEl.classList.add('is-done');
  // make content layer static/visible as fallback list
  document.querySelectorAll('.island-panel').forEach(p=>{
    p.style.position = 'relative';
    p.style.opacity = '1';
    p.style.visibility = 'visible';
    p.style.transform = 'none';
    p.style.display = 'block';
    p.style.padding = '40px 20px';
  });
  const cl = document.getElementById('content-layer');
  cl.style.position = 'relative';
  cl.style.inset = 'auto';
  cl.style.zIndex = '2';
  cl.style.paddingTop = '100px';
  const sr = document.getElementById('scroll-runway');
  if(sr) sr.style.display = 'none';
}function animate(){
  if(state.hidden){ requestAnimationFrame(animate); return; }
  const dt = Math.min(0.05, state.clock.getDelta());
  const time = state.clock.elapsedTime;

  // ease progress toward target
  const lerpFactor = reducedMotion ? 1 : 1 - Math.exp(-8 * dt);
  const prev = state.progress;
  state.progress = lerp(state.progress, state.targetProgress, lerpFactor);
  // snap tiny
  if(Math.abs(state.progress - state.targetProgress) < 0.0005) state.progress = state.targetProgress;

  // active island
  const nearest = clamp(Math.round(state.progress), 0, ISLANDS.length-1);
  // switch active when close enough or when crossed midpoint
  if(Math.abs(state.progress - nearest) < 0.35){
    setActiveIsland(nearest);
  }

  // bridges
  if(state.bridges) state.bridges.update(state.progress);

  // sero
  updateSero(dt);

  // world animations
  if(state.world){
    updateFloaters(time);
    updatePetals(time, dt);
    updateWaterfall(time);
    updateClouds(time);
  }

  // camera
  updateCamera(dt);

  // speech bubble timer
  maybeHideSpeech();

  // render
  state.renderer.render(state.scene, state.camera);

  state.lastProgress = prev;
  requestAnimationFrame(animate);
}

function startExperience(){
  // position Sero at entry
  const m0 = markerFor(0);
  state.sero.setPosition(m0.x, m0.y, m0.z);
  state.sero.setRotationY(facingForIsland(0));
  // show world
  setLoader(100, 'WELCOME');
  setTimeout(()=>{
    loaderEl.classList.add('is-done');
    state.ready = true;
    // initial greeting
    state.sero.play('wave', 0.25);
    showSpeech("HEY! I'M SERO. WELCOME TO MY WORLD.", 3400);
    setTimeout(()=>{
      // after wave settle to idle
      if(state.sero && state.sero.currentName === 'wave' && !state.moving){
        state.sero.play('idle', 0.6);
      }
    }, 2400);
  }, reducedMotion ? 100 : 700);
}

async function init(){
  try {
    if(!window.WebGLRenderingContext){
      showNoWebgl();
      return;
    }
    // quick WebGL capability test
    const testCanvas = document.createElement('canvas');
    const gl = testCanvas.getContext('webgl') || testCanvas.getContext('experimental-webgl');
    if(!gl){
      showNoWebgl();
      return;
    }
  } catch(e){
    showNoWebgl();
    return;
  }

  setupNav();
  setupScroll();
  setupReducedMotion();

  setLoader(5, 'ASSEMBLING WORLD');

  makeRenderer();
  makeScene();
  makeCamera();

  setLoader(18, 'BUILDING ISLANDS');

  // Build world
  state.world = buildWorld(state.scene, {isMobile});
  setLoader(52, 'PLACING BRIDGES');

  // Bridges
  state.bridges = new BridgeSystem(state.scene);
  state.bridges.update(state.progress);

  setLoader(68, 'WAKING SERO');

  // Sero
  state.sero = new Sero(state.scene);
  try{
    await state.sero.load((p)=>{
      const pct = 68 + p*28;
      setLoader(pct, 'WAKING SERO');
    });
  } catch(err){
    console.error('Failed to load Sero GLB', err);
    setLoader(96, 'SERO IS RESTING');
    // continue without character
  }

  setLoader(96, 'ALMOST THERE');
  setupInteraction();
  onResize();
  updateHud();
  updatePanels();

  // handle tab visibility
  document.addEventListener('visibilitychange', ()=>{
    state.hidden = document.hidden;
    if(!state.hidden){
      state.clock.getDelta(); // reset delta
    }
  });

  // click on Sero (canvas)
  // also allow click to trigger wave when near and not moving (handled in setupInteraction)

  // start
  requestAnimationFrame(animate);
  startExperience();
}

init();