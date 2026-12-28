import * as THREE from '../public/vendor/three.module.js';
import { EffectComposer } from '../public/vendor/postprocessing/EffectComposer.js';
import { RenderPass } from '../public/vendor/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../public/vendor/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from '../public/vendor/postprocessing/ShaderPass.js';
import { OutputPass } from '../public/vendor/postprocessing/OutputPass.js';
import { ISLANDS, LAYOUT, PALETTE } from './config.js';
import { buildWorld } from './islands.js';
import { rand } from './world.js';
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
const sections = Array.from(document.querySelectorAll('.island-panel'));
const HUD_NAMES = ['HOME', 'INTRO', 'STUDIO', 'WORK', 'SERVICES', 'PROCESS', 'ABOUT', 'CONTACT'];
const hudMenu = document.getElementById('hud-menu');
const mobileNav = document.getElementById('mobile-nav');
const themeToggle = document.getElementById('theme-toggle');
const themeLabel = document.getElementById('theme-label');

const DAY_SKY = PALETTE.cobalt;
const NIGHT_SKY = 0x0A1030;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let isMobile = window.innerWidth <= 680 || (window.matchMedia('(max-width: 900px)').matches && /Mobi|Android/i.test(navigator.userAgent));
let isTablet = window.innerWidth <= 980;
const cpuCores = navigator.hardwareConcurrency || 8;
const deviceMem = navigator.deviceMemory || 8;
let isLowEnd = isMobile || cpuCores <= 4 || deviceMem <= 4 || reducedMotion;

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
  stepPx: 700,
  dwellPx: 210,
  snapTimer: null,
  snapping: false,
  composer: null,
  bloomPass: null,
  night: false,
  themeMix: 0,
  lights: null,
  skyGroup: null,
  skyMats: null,
  skyDome: null,
  skyDomeUniforms: null,
  gradePass: null,
  envDay: null,
  envNight: null,
  sunOffset: new THREE.Vector3(24, 19, 10),
  nightLampLights: [],
  sectionTops: [],
  snapStops: [],
  wheelAccum: 0,
  lastWheelTime: 0,
  wheelLockUntil: 0,
  touchMode: window.matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 0,
  touching: false,
  contentOnly: false,
  webglUnavailable: false,
  vpW: window.innerWidth,
  glide: null,
  glideHardUnlock: 0,
  loaderDismissed: false,
};
if(state.touchMode) document.documentElement.classList.add('touch-active');

const SKY_DAY_COLOR = new THREE.Color(DAY_SKY);
const SKY_NIGHT_COLOR = new THREE.Color(NIGHT_SKY);
const skyBlend = new THREE.Color();
const LIGHT_PRESETS = {
  ambient: { day: [0xDCE8FF, 0.50], night: [0x7E96FF, 0.28] },
  hemi:    { day: [0xDDF0FF, 0.72], night: [0x7892E8, 0.38], groundDay: 0x5D7CE8, groundNight: 0x101842 },
  sun:     { day: [0xFFEDD0, 1.82], night: [0xB8CCFF, 0.48] },
  fill:    { day: [0xA8CEFF, 0.52], night: [0x607AD6, 0.22] },
  rim:     { day: [0xFFF2CC, 0.34], night: [0x92C8FF, 0.34] },
  warm1:   { day: [0xFFE2A4, 0.75], night: [0xFFE2A4, 0.16] },
  warm2:   { day: [0xFFD4EC, 0.45], night: [0xFFD4EC, 0.12] },
  accent1: { day: [0xC2FF3E, 0.70], night: [0xC2FF3E, 0.18] },
  accent2: { day: [0x8DE0FF, 0.45], night: [0x8DE0FF, 0.14] },
  accent3: { day: [0xFFEB9C, 0.40], night: [0xFFEB9C, 0.10] },
};
const LIGHT_COLORS = {};
for(const [key,p] of Object.entries(LIGHT_PRESETS)){
  LIGHT_COLORS[key] = {
    day: new THREE.Color(p.day[0]),
    night: new THREE.Color(p.night[0]),
    groundDay: p.groundDay ? new THREE.Color(p.groundDay) : null,
    groundNight: p.groundNight ? new THREE.Color(p.groundNight) : null,
  };
}

function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }
function lerp(a,b,t){ return a + (b-a)*t; }
function damp(a,b,lambda,dt){ return lerp(a,b,1-Math.exp(-lambda*dt)); }

// Loader progress: ONE shared tween drives BOTH the bar width and the % label, so they always match exactly
// (previously text jumped instantly while a CSS .2s width transition lagged and retargeted mid-flight -> at "55%"
// the bar looked ~1/3 full, and 100% was dismissed in the same frame before it could fill).
let loaderTween = null;
let loaderShownPct = 0;
let loaderTimerId = 0;
let loaderDoneCb = null;

function paintLoader(p){
  loaderShownPct = clamp(p, 0, 100);
  if(loaderFill) loaderFill.style.width = loaderShownPct.toFixed(2) + '%';
  if(loaderPct) loaderPct.textContent = Math.round(loaderShownPct) + '%';
}
function tickLoaderTween(){
  if(!loaderTween) return;
  const t = clamp((performance.now() - loaderTween.start) / loaderTween.dur, 0, 1);
  const e = 1 - Math.pow(1 - t, 3);
  paintLoader(lerp(loaderTween.from, loaderTween.to, e));
  if(t >= 1){
    loaderTween = null;
    if(loaderTimerId){ clearInterval(loaderTimerId); loaderTimerId = 0; }
    const cb = loaderDoneCb;
    loaderDoneCb = null;
    if(cb) cb();
  }
}
function setLoader(pct, label){
  if(!loaderFill || !loaderPct || !loaderLabel) return;
  const target = clamp(Math.round(pct), 0, 100);
  if(label) loaderLabel.textContent = label;
  if(target <= loaderShownPct && !loaderTween) return; // monotonic — never rewind
  if(target <= loaderShownPct) return;
  tickLoaderTween(); // advance current tween first so retarget starts from exact on-screen position
  loaderTween = { from: loaderShownPct, to: target, start: performance.now(), dur: target >= 100 ? 240 : 210 };
  if(!loaderTimerId) loaderTimerId = setInterval(tickLoaderTween, 16);
  tickLoaderTween();
}
function dismissLoader(){
  if(window.__sereinBootTimer){ clearTimeout(window.__sereinBootTimer); window.__sereinBootTimer = null; }
  loaderDoneCb = null;
  loaderTween = null;
  if(loaderTimerId){ clearInterval(loaderTimerId); loaderTimerId = 0; }
  document.body.classList.add('world-ready');
  if(loaderEl){
    loaderEl.classList.add('is-done');
    loaderEl.setAttribute('aria-hidden', 'true');
  }
}
// Natural completion: fill smoothly to a visibly full 100% bar first, then fade — never traps (max ~360ms cap).
function finishLoader(){
  setLoader(100, 'WELCOME');
  let finished = false;
  const done = () => {
    if(finished) return;
    finished = true;
    paintLoader(100);
    dismissLoader();
  };
  if(loaderShownPct >= 99.99 && !loaderTween){ done(); return; }
  loaderDoneCb = done;
  setTimeout(done, 360);
}
function showSpeech(text, ms=2800){
  if(!speechBubble || !speechBubbleText) return;
  state.speechText = text;
  state.speechUntil = performance.now() + ms;
  speechBubbleText.textContent = text;
  speechBubble.classList.add('is-visible');
  speechBubble.setAttribute('aria-hidden','false');
}
function hideSpeech(){
  if(!speechBubble) return;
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
  if(state.activeIsland === i) return;
  state.activeIsland = i;
  document.body.dataset.activeIsland = String(i);
  updateHud();
  updatePanels();
}
function updateHud(){
  const i = state.activeIsland;
  const isl = ISLANDS[i];
  if(coordEl) coordEl.innerHTML = '<span class="hud-coord-num">'+isl.num+'</span> / '+(HUD_NAMES[i] || isl.name);
  if(progressFill) progressFill.style.width = (clamp(i / (ISLANDS.length - 1), 0, 1) * 100) + '%';
  document.querySelectorAll('[data-nav]').forEach(btn=>{
    const n = Number(btn.getAttribute('data-nav'));
    const active = n === i;
    btn.classList.toggle('is-active', active);
    if(btn.classList.contains('p-dot')){
      btn.classList.toggle('is-past', n < i);
    }
    if(btn.classList.contains('nav-pill') || btn.classList.contains('mobile-nav-item') || btn.classList.contains('quick-nav-btn')){
      if(active) btn.setAttribute('aria-current', 'true'); else btn.removeAttribute('aria-current');
    }
  });
  const prevBtn = document.getElementById('prev-island');
  const nextBtn = document.getElementById('next-island');
  if(prevBtn) prevBtn.disabled = i <= 0;
  if(nextBtn) nextBtn.disabled = i >= ISLANDS.length - 1;
}
function updatePanels(){
  const i = state.activeIsland;
  sections.forEach(p=>{
    const n = Number(p.getAttribute('data-island'));
    p.classList.toggle('is-current', n === i);
    // Content stays in normal document flow and readable — never hidden from visitors or screen readers
    p.removeAttribute('aria-hidden');
  });
}

// Sections live in normal document flow — scroll position maps 1:1 to real sections on screen.
// While a section covers the viewport, Sero stays on that island; he crosses the bridge as the next section enters.
function maxScrollY(){
  return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
}
function measureSections(){
  const vh = window.innerHeight;
  const maxY = maxScrollY();
  state.sectionTops = sections.map(s => Math.round(clamp(s.getBoundingClientRect().top + (window.scrollY || 0), 0, maxY)));
  // Valid rest positions for desktop wheel stepping: each island start (+ bottom-of-section stop when taller than viewport)
  const starts = state.sectionTops.map(t => Math.round(clamp(t, 0, maxY)));
  starts.push(Math.round(maxY));
  sections.forEach((s, i) => {
    const h = s.getBoundingClientRect().height;
    if(h > vh + 120){
      const bottomStop = Math.round(clamp(state.sectionTops[i] + h - vh, 0, maxY));
      // Intermediate stops so wheel stepping never skips content in tall sections
      for(let y = state.sectionTops[i] + vh * 0.6; y < bottomStop - 80; y += vh * 0.6) starts.push(Math.round(y));
      starts.push(bottomStop);
    }
  });
  const sorted = Array.from(new Set(starts)).sort((a,b)=>a-b);
  const stops = [];
  sorted.forEach(st => {
    if(!stops.length || st - stops[stops.length - 1] >= 80) stops.push(st);
  });
  state.snapStops = stops;
}
// Strictly monotonic, continuous mapping — Sero rests on island i while you read it, crosses bridges between sections
function progressFromScroll(y){
  const tops = state.sectionTops;
  const max = ISLANDS.length - 1;
  if(!tops.length || y <= tops[0]) return 0;
  const vh = window.innerHeight;
  for(let i = 0; i < max; i++){
    const a = tops[i], b = tops[i+1];
    if(y < b){
      const segLen = Math.max(1, b - a);
      const travelLen = Math.min(vh, segLen);
      const travelStart = b - travelLen;
      if(y <= travelStart) return i;
      return i + (y - travelStart) / travelLen;
    }
  }
  return max;
}
// Exact inverse of progressFromScroll (used to preserve place on resize)
function scrollForProgress(p){
  const tops = state.sectionTops;
  const max = ISLANDS.length - 1;
  if(!tops.length) return 0;
  const cp = clamp(p, 0, max);
  if(cp >= max) return clamp(tops[max] || 0, 0, maxScrollY());
  const i = Math.min(max - 1, Math.floor(cp));
  const f = cp - i;
  const a = tops[i], b = tops[i+1];
  const segLen = Math.max(1, b - a);
  const travelLen = Math.min(window.innerHeight, segLen);
  const travelStart = b - travelLen;
  return clamp(travelStart + f * travelLen, 0, maxScrollY());
}
// Smooth programmatic scroll tween for desktop mouse/trackpad (cancels instantly on touch or click)
function cancelGlide(){
  const wasGliding = !!state.glide;
  state.glide = null;
  state.wheelLockUntil = 0;
  if(wasGliding && !state.contentOnly){
    // Never leave an abandoned destination in targetProgress (prevents drift after interruption)
    state.targetProgress = state.progress;
  }
  if(glideTimerId){ clearInterval(glideTimerId); glideTimerId = 0; }
}
let glideTimerId = 0;
function glideTo(targetY, durationMs = 680, opts = {}){
  targetY = clamp(targetY, 0, maxScrollY());
  const startY = window.scrollY || window.pageYOffset || 0;
  const startP = clamp(state.progress, 0, ISLANDS.length - 1);
  const endP = (typeof opts.toProgress === 'number')
    ? clamp(opts.toProgress, 0, ISLANDS.length - 1)
    : progressFromScroll(targetY);
  const activeIdx = (typeof opts.activeIndex === 'number') ? opts.activeIndex : null;
  state.navTarget = (typeof opts.navIndex === 'number') ? opts.navIndex : (activeIdx !== null ? activeIdx : null);
  if(Math.abs(targetY - startY) < 1 && Math.abs(endP - startP) < 0.002){
    cancelGlide();
    state.targetProgress = endP;
    state.progress = endP;
    setActiveIsland(activeIdx !== null ? activeIdx : Math.round(endP));
    return;
  }
  if(reducedMotion){
    cancelGlide();
    window.scrollTo(0, targetY);
    state.targetProgress = endP;
    state.progress = endP;
    setActiveIsland(activeIdx !== null ? activeIdx : Math.round(endP));
    return;
  }
  const dur = clamp(durationMs, 420, 1350);
  const now = performance.now();
  state.glide = {
    startY,
    targetY,
    startP,
    endP,
    fixedActive: activeIdx,
    startTime: now,
    duration: dur,
  };
  // Track scheduled glide end on the shared monotonic clock (same origin as WheelEvent.timeStamp).
  // Gesture separation compares INPUT timestamps, not handler wall-clock, so main-thread GPU stalls
  // can never bunch a momentum tail into fake "new gestures".
  state.wheelLockUntil = now + dur;
  state.glideEndTs = now + dur;
  state.wheelAccum = 0;
  // Driven by main-thread timer (not only rAF) so scroll & Sero stay in lockstep even if a slow GPU frame is in flight
  startGlideLoop();
  updateGlide();
}
function startGlideLoop(){
  if(glideTimerId) return;
  glideTimerId = setInterval(() => {
    if(!state.glide || state.contentOnly){
      clearInterval(glideTimerId);
      glideTimerId = 0;
      return;
    }
    updateGlide();
  }, 16);
}
function updateGlide(){
  const g = state.glide;
  if(!g) return;
  const elapsed = performance.now() - g.startTime;
  const t = clamp(elapsed / g.duration, 0, 1);
  const ease = t < 0.5 ? 16*t*t*t*t*t : 1 - Math.pow(-2*t + 2, 5) / 2;
  const y = lerp(g.startY, g.targetY, ease);
  window.scrollTo(0, y);
  // Sero's progress follows the SAME single monotonic eased curve from where he actually is to his target island —
  // never teleporting him ahead and never pulling him back to old scroll positions mid-glide (zero rubberbanding).
  state.targetProgress = lerp(g.startP, g.endP, ease);
  if(!state.contentOnly) state.progress = state.targetProgress;
  setActiveIsland(g.fixedActive !== null && g.fixedActive !== undefined ? g.fixedActive : Math.round(state.targetProgress));
  if(t >= 1){
    window.scrollTo(0, g.targetY);
    state.glide = null;
    state.navTarget = null;
    if(glideTimerId){ clearInterval(glideTimerId); glideTimerId = 0; }
  }
}
function goToIsland(index){
  index = clamp(index, 0, ISLANDS.length-1);
  markInteraction();
  cancelGlide();
  closeMobileNav();
  measureSections();
  state.navTarget = index;
  try{
    const id = sections[index] && sections[index].id;
    if(id && location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
  }catch(e){}
  const target = clamp(state.sectionTops[index] || 0, 0, maxScrollY());
  if(state.touchMode || state.contentOnly){
    // Instant, exact jump to the section start — never fights CSS scroll-snap, smooth-scroll stalls, or mobile URL-bar resizing
    window.scrollTo({ top: target, left: 0, behavior: 'auto' });
    state.targetProgress = progressFromScroll(window.scrollY || 0);
    state.progress = state.targetProgress;
    setActiveIsland(Math.round(state.targetProgress));
    state.navTarget = null;
  } else {
    setActiveIsland(index);
    const dist = Math.abs(target - (window.scrollY || 0));
    glideTo(target, clamp(560 + dist * 0.2, 600, 1350), { toProgress: index, activeIndex: index });
  }
}
function stepStops(dir){
  cancelGlide();
  measureSections();
  const y = window.scrollY || 0;
  const stops = state.snapStops;
  let target;
  if(dir > 0){
    target = stops.find(s => s > y + 6);
    if(target === undefined) target = maxScrollY();
  } else {
    target = [...stops].reverse().find(s => s < y - 6);
    if(target === undefined) target = 0;
  }
  target = clamp(target, 0, maxScrollY());
  const endP = progressFromScroll(target);
  const dist = Math.abs(target - y);
  if(dist < 1){
    state.targetProgress = endP;
    setActiveIsland(Math.round(endP));
    return;
  }
  markInteraction();
  state.wheelAbsorbing = true; // absorb this gesture's remaining inertia until a real quiet gap occurs
  glideTo(target, clamp(470 + dist * 0.16, 500, 840), { toProgress: endP, navIndex: Math.round(endP) });
}

function setupNav(){
  document.querySelectorAll('[data-nav]').forEach(btn=>{
    btn.addEventListener('click', (e)=>{
      e.preventDefault();
      goToIsland(Number(btn.getAttribute('data-nav')));
    });
  });
  document.querySelectorAll('[data-goto]').forEach(btn=>{
    btn.addEventListener('click', (e)=>{
      e.preventDefault();
      goToIsland(Number(btn.getAttribute('data-goto')));
    });
  });
  const home = document.getElementById('nav-home');
  if(home && !home.hasAttribute('data-nav')) home.addEventListener('click', (e)=>{ e.preventDefault(); goToIsland(0); });

  const prevBtn = document.getElementById('prev-island');
  const nextBtn = document.getElementById('next-island');
  const currentNavIsland = () => (state.glide && state.navTarget !== null && state.navTarget !== undefined) ? state.navTarget : state.activeIsland;
  if(prevBtn) prevBtn.addEventListener('click', ()=>goToIsland(currentNavIsland() - 1));
  if(nextBtn) nextBtn.addEventListener('click', ()=>goToIsland(currentNavIsland() + 1));

  if(hudMenu){
    hudMenu.addEventListener('click', ()=>{
      const open = hudMenu.getAttribute('aria-expanded') === 'true';
      if(open) closeMobileNav(); else openMobileNav();
    });
  }
  mobileNav && mobileNav.addEventListener('click', (e)=>{
    if(e.target === mobileNav || (e.target && e.target.closest && e.target.closest('[data-close-menu]'))) closeMobileNav();
  });

  window.addEventListener('hashchange', ()=>{
    const h = (location.hash || '').slice(1);
    const idx = sections.findIndex(s => s.id === h);
    if(idx >= 0) goToIsland(idx);
  });

  window.addEventListener('keydown', (e)=>{
    if(e.key === 'Escape'){
      if(mobileNav && mobileNav.classList.contains('is-open')){ closeMobileNav(); if(hudMenu) hudMenu.focus(); }
      return;
    }
    if(e.ctrlKey || e.metaKey || e.altKey) return;
    if(mobileNav && mobileNav.classList.contains('is-open')) return;
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    if(tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) return;

    if(state.contentOnly) return;
    if(e.key === 'ArrowRight'){
      e.preventDefault();
      goToIsland(state.activeIsland + 1);
    } else if(e.key === 'ArrowLeft'){
      e.preventDefault();
      goToIsland(state.activeIsland - 1);
    } else if(e.key === 'ArrowDown' || e.key === 'PageDown'){
      e.preventDefault(); stepStops(1);
    } else if(e.key === 'ArrowUp' || e.key === 'PageUp'){
      e.preventDefault(); stepStops(-1);
    } else if(e.key === ' '){
      e.preventDefault(); stepStops(e.shiftKey ? -1 : 1);
    } else if(e.key === 'Home'){
      e.preventDefault(); goToIsland(0);
    } else if(e.key === 'End'){
      e.preventDefault(); goToIsland(ISLANDS.length - 1);
    }
  });
}
function openMobileNav(){
  if(!hudMenu || !mobileNav) return;
  hudMenu.setAttribute('aria-expanded','true');
  hudMenu.setAttribute('aria-label', 'Close navigation');
  mobileNav.classList.add('is-open');
  mobileNav.setAttribute('aria-hidden','false');
  document.documentElement.style.overflow = 'hidden';
  closeMenuScrollY = window.scrollY || 0;
}
let closeMenuScrollY = 0;
function closeMobileNav(){
  if(!mobileNav) return;
  const wasOpen = mobileNav.classList.contains('is-open');
  if(hudMenu){ hudMenu.setAttribute('aria-expanded','false'); hudMenu.setAttribute('aria-label', 'Open navigation'); }
  mobileNav.classList.remove('is-open');
  mobileNav.setAttribute('aria-hidden','true');
  if(wasOpen){
    document.documentElement.style.overflow = '';
    window.scrollTo(0, closeMenuScrollY);
  }
}

function setupScroll(){
  state.lastScrollEvent = 0;
  state.glide = null;
  measureSections();
  state.resizeRunway = measureSections;
  if(state.touchMode) document.documentElement.classList.add('touch-active');

  window.addEventListener('scroll', ()=>{
    state.lastScrollEvent = performance.now();
    // While a programmatic glide tween is running, it owns targetProgress monotonically — never pull it back to intermediate scrollY
    if(state.glide && !state.contentOnly) return;
    const y = window.scrollY || window.pageYOffset || 0;
    state.targetProgress = progressFromScroll(y);
    if(state.contentOnly){
      setActiveIsland(activeIndexFromViewport());
    } else {
      // HUD / active pill / prev-next targets always reflect the section actually on screen, immediately (never waits on a 3D frame)
      setActiveIsland(Math.round(state.targetProgress));
    }
  }, {passive:true});

  // Desktop mouse / trackpad wheel: one physical wheel gesture = one island stop, never skips, never gets trapped.
  // Timing uses e.timeStamp (hardware/input-pipeline time on the same clock as performance.now()):
  // when a slow GPU frame blocks the main thread, Chrome coalesces wheel deltas and delivers them late, but
  // e.timeStamp still reflects when the user ACTUALLY scrolled — so quiet gaps and glide windows are measured
  // in real input time and are immune to main-thread stalls.
  window.addEventListener('wheel', (e)=>{
    if(e.ctrlKey) return; // never block pinch-to-zoom
    if(state.contentOnly || (mobileNav && mobileNav.classList.contains('is-open'))) return;
    if(e.target && e.target.closest && e.target.closest('[data-native-scroll]')) return;
    e.preventDefault();

    // Wheel = mouse/trackpad control: disable touch CSS snap so it never fights programmatic glides
    if(state.touchMode){
      state.touchMode = false;
      document.documentElement.classList.remove('touch-active');
    }

    const now = performance.now();
    let ts = e.timeStamp;
    if(!(typeof ts === 'number' && ts > 0 && ts < 1e11)) ts = now; // guard non-monotonic/epoch timestamps
    const prevTs = state.lastWheelTs || 0;
    const tsGap = prevTs ? Math.max(0, ts - prevTs) : Infinity;
    state.lastWheelTs = ts;

    // If the scheduled glide already finished in real time but timer/rAF was stalled, complete it synchronously
    // so stepStops computes from the landed destination rather than a stale mid-glide scrollY.
    if(state.glide && now >= state.glide.startTime + state.glide.duration){
      updateGlide();
    }

    if(state.glide || state.wheelAbsorbing){
      // Release absorption ONLY for a genuine new physical gesture:
      //  - no glide currently in progress (finish synchronously above if its time is up), AND
      //  - >=240ms of real input silence before this event (no leftover momentum stream), AND
      //  - physically produced after the last step's glide ended (not delayed pre-end inertia), AND
      //  - >=420ms since the last step's triggering event timestamp.
      const glideEndTs = state.glideEndTs || 0;
      const canRelease = !state.glide
        && tsGap >= 240
        && ts > glideEndTs + 40
        && (ts - (state.lastStepTs || 0)) >= 420;
      if(canRelease){
        state.wheelAbsorbing = false;
        state.wheelAccum = 0;
      } else {
        // Still part of the current gesture / its inertia tail: absorb completely.
        state.wheelAccum = 0;
        return;
      }
    }

    let dy = e.deltaY;
    if(e.deltaMode === 1) dy *= 32;
    else if(e.deltaMode === 2) dy *= window.innerHeight;
    if(!dy) return;

    // Pool small trackpad deltas ONLY within a continuous same-direction stream (<200ms input-time gaps).
    // Isolated leftover droplets separated by pauses never combine with a later notch or swipe.
    if(state.wheelAccum && (tsGap >= 200 || Math.sign(dy) !== Math.sign(state.wheelAccum))){
      state.wheelAccum = 0;
    }
    state.wheelAccum += dy;

    // 48px threshold: 1 mouse notch (100-120px) fires on the first event; gentle trackpad reaches it in ~4-6 small events;
    // palm micro-noise (<20px total) never reaches it.
    if(Math.abs(state.wheelAccum) < 48) return;
    const dir = state.wheelAccum > 0 ? 1 : -1;
    state.wheelAccum = 0;
    state.lastStepTs = ts;
    stepStops(dir);
  }, {passive:false});

  window.addEventListener('pointerdown', (e)=>{
    if(e.pointerType === 'mouse' && state.touchMode && !state.contentOnly){
      state.touchMode = false;
      document.documentElement.classList.remove('touch-active');
    }
  }, {passive:true});

  window.addEventListener('touchstart', ()=>{
    state.touchMode = true;
    state.touching = true;
    document.documentElement.classList.add('touch-active');
    cancelGlide();
  }, {passive:true});
  window.addEventListener('touchend', ()=>{ state.touching = false; }, {passive:true});
  window.addEventListener('touchcancel', ()=>{ state.touching = false; }, {passive:true});
  window.addEventListener('pointerdown', ()=>{
    if(state.glide){ cancelGlide(); }
    else { state.wheelLockUntil = 0; }
    state.lastWheelTs = 0;
    state.wheelAccum = 0;
    state.wheelAbsorbing = false;
  }, {passive:true});

  const y = window.scrollY || 0;
  state.targetProgress = progressFromScroll(y);
  state.progress = state.targetProgress;
}

function makeRenderer(){
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
  } catch (firstErr) {
    // Retry with conservative context attributes before falling back to static HTML
    console.warn('[SEREIN] Primary WebGL context attributes unavailable, retrying default', firstErr);
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'default'
    });
  }
  // Detect software rasterizers (SwiftShader / llvmpipe in VMs, remote desktops, headless browsers)
  // so we can keep 3D smooth instead of stalling the main thread
  let rname = '';
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    rname = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
  } catch(_) { try { rname = String(renderer.getContext().getParameter(renderer.getContext().RENDERER) || ''); } catch(__){} }
  state.rendererName = rname;
  state.softwareGL = /swiftshader|llvmpipe|softpipe|software|swangle/i.test(rname);
  if(state.softwareGL){
    isLowEnd = true;
    window.__sereinSoftwareGL = true;
  }
  renderer.setPixelRatio(state.softwareGL ? 0.8 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.1 : (isLowEnd ? 1.25 : 1.65)));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(PALETTE.cobalt, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = state.softwareGL ? 1.05 : 1.12;
  // Software rasterizers use the world's baked contact-shadow quads (already built into the islands) instead of a second shadow-map pass
  renderer.shadowMap.enabled = !state.softwareGL;
  renderer.shadowMap.type = isLowEnd ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  canvas.addEventListener('webglcontextlost', (e)=>{ e.preventDefault(); enterStaticMode('error'); }, false);
  state.renderer = renderer;
  return renderer;
}

// Bake a luminous sky-sun-bounce environment map for ray-traced-style PBR reflections
function bakeEnvMap(renderer, isNight = false) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  const domeGeo = new THREE.SphereGeometry(20, 24, 16);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uTop: { value: new THREE.Color(isNight ? 0x0a1340 : 0x2a54f5) },
      uMid: { value: new THREE.Color(isNight ? 0x16245e : 0x6ba6ff) },
      uHor: { value: new THREE.Color(isNight ? 0x2d346b : 0xffdfad) },
      uBot: { value: new THREE.Color(isNight ? 0x0a1030 : 0x3b66d6) },
    },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uTop, uMid, uHor, uBot; varying vec3 vP;
      void main() {
        float y = normalize(vP).y;
        vec3 c = y > 0.0 ? mix(mix(uHor, uMid, smoothstep(0.0, 0.35, y)), uTop, smoothstep(0.3, 1.0, y))
                         : mix(uHor, uBot, smoothstep(0.0, -0.5, y));
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));
  // Bright square sun/moon light panel for crisp specular glints on water, glass & roofs
  const sunPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(5.5, 5.5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(isNight ? 0xcad8ff : 0xfff0c8).multiplyScalar(isNight ? 2.6 : 5.2), side: THREE.DoubleSide })
  );
  sunPanel.position.set(10, 7, -6);
  sunPanel.lookAt(0, 0, 0);
  envScene.add(sunPanel);
  // Cool sky fill panel opposite sun
  const fillPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(isNight ? 0x4862c8 : 0x99d0ff).multiplyScalar(1.4), side: THREE.DoubleSide })
  );
  fillPanel.position.set(-12, 4, 6);
  fillPanel.lookAt(0, 0, 0);
  envScene.add(fillPanel);

  const rt = pmrem.fromScene(envScene, 0.025);
  domeGeo.dispose();
  domeMat.dispose();
  sunPanel.geometry.dispose();
  sunPanel.material.dispose();
  fillPanel.geometry.dispose();
  fillPanel.material.dispose();
  pmrem.dispose();
  return rt.texture;
}


function makeScene(){
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.cobalt);
  // Atmospheric golden-azure horizon fog
  scene.fog = new THREE.Fog(0x527FF7, 74, 245);
  state.scene = scene;

  // Bake procedural PBR sky/sun reflection environment for daytime (skipped on software rasterizers to save seconds of CPU compile)
  if (state.renderer && !state.softwareGL) {
    state.envDay = bakeEnvMap(state.renderer, false);
    scene.environment = state.envDay;
  }

  // Minecraft Shader-Mod Atmospheric Sky Dome with luminous square voxel sun & subtle anamorphic flare
  const skyDomeUniforms = {
    uTopDay:      { value: new THREE.Color(0x1638D6) },
    uMidDay:      { value: new THREE.Color(0x2F74F7) },
    uTealDay:     { value: new THREE.Color(0x4FA6E8) },
    uHorizonDay:  { value: new THREE.Color(0xFFE0B2) },
    uTopNight:    { value: new THREE.Color(0x050820) },
    uMidNight:    { value: new THREE.Color(0x101A4D) },
    uHorizonNight:{ value: new THREE.Color(0x2B2F68) },
    uSunDir:      { value: new THREE.Vector3(0.46, 0.24, -0.85).normalize() },
    uNightMix:    { value: 0.0 },
  };
  const skyDomeGeo = new THREE.SphereGeometry(280, 32, 20);
  const skyDomeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyDomeUniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTopDay;
      uniform vec3 uMidDay;
      uniform vec3 uTealDay;
      uniform vec3 uHorizonDay;
      uniform vec3 uTopNight;
      uniform vec3 uMidNight;
      uniform vec3 uHorizonNight;
      uniform vec3 uSunDir;
      uniform float uNightMix;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;

        // Rich multi-stop daytime shader sky (cobalt zenith -> teal-azure -> soft golden-apricot horizon glow)
        vec3 daySky = mix(uHorizonDay, uTealDay, smoothstep(-0.08, 0.14, h));
        daySky = mix(daySky, uMidDay, smoothstep(0.08, 0.38, h));
        daySky = mix(daySky, uTopDay, smoothstep(0.32, 0.85, h));
        // Soft sunlit cobalt under-hemisphere so islands float in luminous sky
        daySky = mix(daySky, vec3(0.14, 0.28, 0.82), smoothstep(0.0, -0.38, h));

        // Atmospheric golden scatter around the sun
        float sunDot = max(dot(d, uSunDir), 0.0);
        float sunGlow = pow(sunDot, 12.0) * 0.48 + pow(sunDot, 64.0) * 0.55;
        daySky += vec3(1.0, 0.80, 0.48) * sunGlow * smoothstep(-0.1, 0.08, h);

        // Crisp glowing voxel square sun + delicate horizontal anamorphic streak!
        vec3 up = vec3(0.0, 1.0, 0.0);
        vec3 right = normalize(cross(up, uSunDir));
        vec3 sunUp = cross(uSunDir, right);
        float sx = dot(d - uSunDir * dot(d, uSunDir), right);
        float sy = dot(d - uSunDir * dot(d, uSunDir), sunUp);
        float sqDist = max(abs(sx), abs(sy));
        float sunSquare = smoothstep(0.048, 0.041, sqDist) * step(0.5, dot(d, uSunDir));
        daySky += vec3(1.45, 1.28, 0.96) * sunSquare;

        // Subtle horizontal golden anamorphic flare streak (iconic shader-mod look!)
        float streakX = exp(-abs(sx) * 2.6);
        float streakY = exp(-abs(sy) * 48.0);
        float streak = streakX * streakY * step(0.2, dot(d, uSunDir)) * 0.42;
        daySky += vec3(1.0, 0.78, 0.46) * streak;

        // Cinematic deep indigo twilight night sky with soft violet-blue horizon
        vec3 nightSky = mix(uHorizonNight, uMidNight, smoothstep(-0.08, 0.28, h));
        nightSky = mix(nightSky, uTopNight, smoothstep(0.25, 0.85, h));
        nightSky = mix(nightSky, uTopNight, smoothstep(0.0, -0.35, h) * 0.65);

        gl_FragColor = vec4(mix(daySky, nightSky, uNightMix), 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  skyDome.name = 'SkyDome';
  skyDome.renderOrder = -10;
  scene.add(skyDome);
  state.skyDome = skyDome;
  state.skyDomeUniforms = skyDomeUniforms;

  // lights (golden-hour raking key sun + cool azure sky bounce)
  const ambient = new THREE.AmbientLight(0xdce8ff, 0.50);
  scene.add(ambient);
  const hemi = new THREE.HemisphereLight(0xddf0ff, 0x5d7ce8, 0.72);
  hemi.position.set(0, 80, 0);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffedd0, 1.82);
  sun.position.set(24, 19, 10);
  sun.castShadow = true;
  const sSize = state.softwareGL ? 512 : (isMobile ? 512 : (isLowEnd ? 1024 : 1536));
  sun.shadow.mapSize.set(sSize, sSize);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 96;
  sun.shadow.camera.left = -22;
  sun.shadow.camera.right = 22;
  sun.shadow.camera.top = 18;
  sun.shadow.camera.bottom = -18;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.032;
  sun.target.position.set(0, 1, 0);
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0xa8ceff, 0.52);
  fill.position.set(-90, 60, -40);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xfff2cc, 0.34);
  rim.position.set(50, 28, -90);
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

  // Dynamic warm lights that snap to the nearest lamp posts at night (off by day)
  const lampLights = [];
  const lampCount = isLowEnd ? 1 : 2;
  for(let i=0;i<lampCount;i++){
    const pl = new THREE.PointLight(0xffd99a, 0, 16, 1.6);
    scene.add(pl);
    lampLights.push(pl);
  }
  state.nightLampLights = lampLights;
  state.lights = { ambient, hemi, sun, fill, rim, warm1, warm2, accent1, accent2, accent3 };
  lampLights.forEach(pl => { pl.visible = false; });
  if(state.softwareGL){
    // Software rasterizer: keep fragment shader light loop minimal (no point-light loops)
    [warm1, warm2, accent1, accent2, accent3].forEach(pl => { pl.visible = false; });
  }

  return scene;
}

function makeCamera(){
  const camera = new THREE.PerspectiveCamera(50, window.innerWidth/window.innerHeight, 0.1, 400);
  frameWorld(camera);
  const i = 0;
  const look = LAYOUT[i].look;
  const off = camOffsetFor(i);
  camera.position.set(look[0]+off[0], look[1]+off[1], look[2]+off[2]);
  camera.lookAt(look[0], look[1] - (isMobile ? 3.8 : 0), look[2]);
  state.scene.add(camera); // so camera-attached sky (moon/stars) renders
  state.camera = camera;
  state.camPos.copy(camera.position);
  state.camLook.set(look[0], look[1] - (isMobile ? 3.8 : 0), look[2]);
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
    // pull back & raise so the island + Sero float cleanly in the sky above/behind the reading cards
    x *= 0.3;
    y += 3.6;
    z += 9.5;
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

// Professional filmic split-tone color grading shader (Minecraft shader-mod / BSL look)
const ColorGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uBrightness: { value: 1.07 },
    uContrast: { value: 1.09 },
    uVibrance: { value: 1.22 },
    uWarmHi: { value: new THREE.Vector3(1.04, 1.00, 0.93) },
    uCoolSh: { value: new THREE.Vector3(0.95, 0.98, 1.06) },
    uVignette: { value: 0.17 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uBrightness;
    uniform float uContrast;
    uniform float uVibrance;
    uniform vec3 uWarmHi;
    uniform vec3 uCoolSh;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 c = texel.rgb * uBrightness;

      // Filmic S-curve contrast centered on midtones (preserves sunlit detail & lifted shadows)
      c = clamp((c - 0.5) * uContrast + 0.5, 0.0, 2.5);
      // Slight gentle shadow lift so crevices feel airy and luminous
      c = c + (1.0 - smoothstep(0.0, 0.28, dot(c, vec3(0.299, 0.587, 0.114)))) * 0.018;

      // Pro split-toning: cool sapphire-teal shadows, warm golden-amber highlights
      float lum = dot(c, vec3(0.299, 0.587, 0.114));
      vec3 tint = mix(uCoolSh, uWarmHi, smoothstep(0.18, 0.85, lum));
      c *= tint;

      // Selective vibrance boost (punches up greens, blossoms, skies, roofs without clipping skin/whites)
      float maxC = max(c.r, max(c.g, c.b));
      float minC = min(c.r, min(c.g, c.b));
      float sat = maxC - minC;
      float vibAmt = (uVibrance - 1.0) * (1.0 - clamp(sat * 1.4, 0.0, 0.85));
      c = mix(vec3(lum), c, 1.0 + vibAmt);

      // Whisper-soft cinematic vignette
      vec2 p = vUv - 0.5;
      float vig = 1.0 - smoothstep(0.42, 0.92, length(p) * 1.15) * uVignette;
      c *= vig;

      gl_FragColor = vec4(clamp(c, 0.0, 4.0), texel.a);
    }
  `,
};

function setupBloom(){
  if(state.softwareGL) return; // render straight to canvas on software rasterizers (skip multi-pass postprocessing)
  try{
    const composer = new EffectComposer(state.renderer);
    composer.addPass(new RenderPass(state.scene, state.camera));
    // Half-res bloom on desktop, quarter-res on weak/mobile devices for silky FPS & soft glow
    const scale = isLowEnd ? 0.25 : 0.5;
    const bw = Math.max(128, Math.floor(window.innerWidth * scale));
    const bh = Math.max(128, Math.floor(window.innerHeight * scale));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(bw, bh),
      isMobile ? 0.10 : 0.16,
      0.42,
      isMobile ? 0.98 : 0.95
    );
    bloom.enabled = !isMobile; // auto-enable only at night on mobile to save GPU fill-rate
    composer.addPass(bloom);
    const grade = new ShaderPass(ColorGradeShader);
    composer.addPass(grade);
    composer.addPass(new OutputPass());
    state.composer = composer;
    state.bloomPass = bloom;
    state.gradePass = grade;
  }catch(err){
    console.warn('Bloom pass unavailable; using direct render', err);
    state.composer = null;
  }
}

// Shift the rendered view so islands sit in the area the content leaves free
function frameWorld(cam = state.camera){
  if(!cam) return;
  const w = window.innerWidth, h = window.innerHeight;
  if(w >= 600 && (w > h || w > 980)) cam.setViewOffset(w, h, -w * 0.2, 0, w, h);
  else cam.setViewOffset(w, h, 0, h * 0.18, w, h);
}
function onResize(){
  const prevProg = state.targetProgress;
  const widthChanged = window.innerWidth !== state.vpW;
  state.vpW = window.innerWidth;
  isMobile = window.innerWidth <= 680 || (window.matchMedia('(max-width: 900px)').matches && /Mobi|Android/i.test(navigator.userAgent));
  isTablet = window.innerWidth <= 980;
  cancelGlide();
  // Only re-map scroll position when viewport WIDTH changes (layout reflow) — never on mobile URL-bar height changes
  if(!state.contentOnly && widthChanged && !state.touchMode){
    measureSections();
    const targetY = scrollForProgress(prevProg);
    if(!state.touching && Math.abs((window.scrollY || 0) - targetY) > 4){
      window.scrollTo({ top: targetY, behavior: 'auto' });
    }
  } else {
    measureSections();
  }
  state.targetProgress = progressFromScroll(window.scrollY || 0);
  if(!state.renderer || !state.camera) return;
  const w = window.innerWidth, h = window.innerHeight;
  state.camera.aspect = w/h;
  frameWorld();
  state.renderer.setPixelRatio(state.softwareGL ? 0.8 : Math.min(window.devicePixelRatio||1, isMobile?1.1:(isLowEnd?1.25:1.65)));
  state.renderer.setSize(w,h,false);
  if(state.composer) state.composer.setSize(w,h);
  if(state.bloomPass && state.bloomPass.setSize){
    const scale = isLowEnd ? 0.25 : 0.5;
    state.bloomPass.setSize(Math.max(128, Math.floor(w * scale)), Math.max(128, Math.floor(h * scale)));
  }
}
window.addEventListener('resize', onResize);

// ---------- NIGHT SKY: small voxel moon + stars ----------
function createSky(){
  const sky = new THREE.Group();
  sky.name = 'NightSky';
  sky.position.set(isMobile ? 9 : 24, isMobile ? 15 : 13, -120);

  // small voxel moon disc (HDR emissive so it picks up gentle bloom)
  const vox = 0.42;
  const radius = 1.85;
  const moonCubes = [];
  for(let ix=-5;ix<=5;ix++){
    for(let iy=-5;iy<=5;iy++){
      const x = ix*vox, y = iy*vox;
      if(Math.sqrt(x*x+y*y) <= radius) moonCubes.push([x,y]);
    }
  }
  const moonMat = new THREE.MeshBasicMaterial({color:new THREE.Color(0xF4F0FF).multiplyScalar(1.85), toneMapped:false, fog:false, transparent:true, opacity:0});
  const moonMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(vox*1.02, vox*1.02, 0.35), moonMat, moonCubes.length);
  const dummy = new THREE.Object3D();
  moonCubes.forEach(([x,y],i)=>{
    dummy.position.set(x,y,0);
    dummy.rotation.set(0,0,0);
    dummy.scale.set(1,1,1);
    dummy.updateMatrix();
    moonMesh.setMatrixAt(i, dummy.matrix);
  });
  moonMesh.instanceMatrix.needsUpdate = true;
  sky.add(moonMesh);

  // subtle voxel craters
  const craters = [[-0.62,0.55,0.30],[0.58,0.22,0.26],[-0.25,-0.72,0.24],[0.85,-0.45,0.20],[-0.95,-0.18,0.18]];
  const craterMat = new THREE.MeshBasicMaterial({color:new THREE.Color(0xCBC6EC).multiplyScalar(1.3), toneMapped:false, fog:false, transparent:true, opacity:0});
  const craterMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,0.12), craterMat, craters.length);
  craters.forEach(([x,y,s],i)=>{
    dummy.position.set(x,y,0.22);
    dummy.scale.set(s,s,1);
    dummy.updateMatrix();
    craterMesh.setMatrixAt(i, dummy.matrix);
  });
  craterMesh.instanceMatrix.needsUpdate = true;
  sky.add(craterMesh);

  // soft halo sprite around the moon
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d');
  const grad = ctx.createRadialGradient(64,64,4,64,64,64);
  grad.addColorStop(0, 'rgba(232,236,255,0.55)');
  grad.addColorStop(0.35, 'rgba(200,214,255,0.20)');
  grad.addColorStop(1, 'rgba(180,200,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0,0,128,128);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(cv), color:0xE8EEFF, transparent:true,
    opacity:0.42, depthWrite:false, fog:false, toneMapped:false,
    blending:THREE.AdditiveBlending
  }));
  halo.scale.set(9.5,9.5,1);
  halo.position.z = -0.5;
  sky.add(halo);

  // small distant voxel stars
  const starCount = isMobile ? 45 : 80;
  const starMat = new THREE.MeshBasicMaterial({color:new THREE.Color(0xDCE5FF).multiplyScalar(1.05), toneMapped:false, fog:false, transparent:true, opacity:0});
  const starMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18,0.18,0.18), starMat, starCount);
  let s = 0, tries = 0;
  while(s < starCount && tries < starCount*6){
    tries++;
    const x = (rand(s*13.7+tries*3.1)-0.5)*170;
    const y = (rand(s*19.3+tries*5.7)-0.5)*85 + 10;
    if(Math.hypot(x - sky.position.x, y - sky.position.y) < 8) continue;
    dummy.position.set(x, y, -14);
    dummy.rotation.set(0,0,0);
    const sc = 0.65 + rand(s*7.7+tries)*0.9;
    dummy.scale.set(sc,sc,sc);
    dummy.updateMatrix();
    starMesh.setMatrixAt(s, dummy.matrix);
    s++;
  }
  starMesh.count = s;
  starMesh.instanceMatrix.needsUpdate = true;
  sky.add(starMesh);

  sky.visible = false;
  state.camera.add(sky);
  state.skyGroup = sky;
  state.skyMats = { moonMat, craterMat, starMat, halo };
}

// ---------- DAY / NIGHT THEME ----------
function applyUiTheme(isNight){
  document.documentElement.classList.toggle('night', isNight);
  if(themeToggle){
    themeToggle.setAttribute('aria-pressed', isNight ? 'true' : 'false');
    themeToggle.setAttribute('aria-label', isNight ? 'Switch to day mode' : 'Switch to night mode');
  }
  if(themeLabel) themeLabel.textContent = isNight ? 'DAY' : 'NIGHT';
}
function ensureNightEnv(){
  if(!state.envNight && state.renderer && !state.contentOnly && !state.softwareGL){
    try { state.envNight = bakeEnvMap(state.renderer, true); } catch(e){ console.warn('Night env bake skipped', e); }
  }
}
function applyTheme(isNight, immediate=false){
  state.night = !!isNight;
  state.themeTarget = state.night ? 1 : 0;
  if(state.night && !state.contentOnly) ensureNightEnv();
  applyUiTheme(state.night);
  try{ localStorage.setItem('sero-night', state.night ? '1' : '0'); }catch(e){}
  if(immediate || state.contentOnly){
    state.themeMix = state.themeTarget;
    renderThemeMix(state.themeMix);
  }
}
function renderThemeMix(m){
  const mix = clamp(m, 0, 1);
  state.themeMix = mix;
  if(state.scene){
    skyBlend.copy(SKY_DAY_COLOR).lerp(SKY_NIGHT_COLOR, mix);
    state.scene.background.copy(skyBlend);
    if(state.skyDomeUniforms){
      state.skyDomeUniforms.uNightMix.value = mix;
    }
    if(state.scene.fog){
      state.scene.fog.color.setHex(0x5A84F7).lerp(SKY_NIGHT_COLOR, mix);
      state.scene.fog.near = lerp(74, 48, mix);
      state.scene.fog.far = lerp(245, 195, mix);
    }
    if(state.envDay){
      if(mix > 0.5){
        if(!state.envNight) ensureNightEnv();
        if(state.envNight) state.scene.environment = state.envNight;
      } else {
        state.scene.environment = state.envDay;
      }
    }
    if(state.renderer) state.renderer.setClearColor(skyBlend, 1);
    const L = state.lights;
    if(L){
      for(const [key, preset] of Object.entries(LIGHT_PRESETS)){
        const light = L[key];
        if(!light) continue;
        const cols = LIGHT_COLORS[key];
        light.color.copy(cols.day).lerp(cols.night, mix);
        light.intensity = lerp(preset.day[1], preset.night[1], mix);
        if(light.groundColor && cols.groundDay){
          light.groundColor.copy(cols.groundDay).lerp(cols.groundNight, mix);
        }
      }
    }
  }
  if(state.bloomPass){
    state.bloomPass.enabled = (!isMobile || mix > 0.08) && !state.bloomDisabled;
    state.bloomPass.strength = lerp(isMobile ? 0.10 : 0.16, isMobile ? 0.42 : 0.56, mix);
    state.bloomPass.threshold = lerp(0.95, isMobile ? 0.72 : 0.70, mix);
    state.bloomPass.radius = lerp(0.42, 0.48, mix);
  }
  if(state.gradePass){
    state.gradePass.uniforms.uBrightness.value = lerp(1.07, 1.04, mix);
    state.gradePass.uniforms.uContrast.value = lerp(1.09, 1.11, mix);
    state.gradePass.uniforms.uVibrance.value = lerp(1.22, 1.18, mix);
    state.gradePass.uniforms.uWarmHi.value.set(
      lerp(1.04, 1.02, mix),
      lerp(1.00, 0.99, mix),
      lerp(0.93, 1.04, mix)
    );
    state.gradePass.uniforms.uCoolSh.value.set(
      lerp(0.95, 0.93, mix),
      lerp(0.98, 0.96, mix),
      lerp(1.06, 1.08, mix)
    );
  }
  if(state.world && state.world.setNightMix) state.world.setNightMix(mix);
  if(state.bridges && state.bridges.setNightMix) state.bridges.setNightMix(mix);
  if(state.skyGroup){
    state.skyGroup.visible = mix > 0.005;
    if(state.skyMats){
      state.skyMats.moonMat.opacity = mix;
      state.skyMats.craterMat.opacity = mix;
      state.skyMats.starMat.opacity = mix;
      state.skyMats.halo.material.opacity = 0.42 * mix;
    }
  }
  const lampMix = clamp((mix - 0.25) / 0.75, 0, 1);
  if(state.nightLampLights.length){
    if(lampMix > 0.005) updateNightLampLights(lampMix);
    else state.nightLampLights.forEach(pl=>{ pl.intensity = 0; pl.visible = false; });
  }
}
function updateThemeTransition(dt){
  const target = state.themeTarget;
  if(Math.abs(state.themeMix - target) < 0.001){
    if(state.themeMix !== target) renderThemeMix(target);
    return;
  }
  const speed = reducedMotion ? 100 : 2.8;
  renderThemeMix(damp(state.themeMix, target, speed, dt));
}
// Pre-allocated scratch vectors/objects for zero-GC smooth frame updates
const _m0v = new THREE.Vector3();
const _m1v = new THREE.Vector3();
const _b0v = new THREE.Vector3();
const _b1v = new THREE.Vector3();
const _posePos = new THREE.Vector3();
const _poseResult = { pos: _posePos, yaw: 0, onIsland: true, islandIndex: 0, bridgeIndex: 0, t: 0 };
const _lookA = new THREE.Vector3();
const _lookB = new THREE.Vector3();
const _look = new THREE.Vector3();
const _seroLook = new THREE.Vector3();
let _lampOrder = [];

function updateNightLampLights(mix=state.themeMix){
  if(!state.world || !state.world.nightLampPositions || !state.nightLampLights.length) return;
  const pos = state.sero && state.sero.root ? state.sero.root.position : state.camLook;
  const lamps = state.world.nightLampPositions;
  if(_lampOrder.length !== lamps.length){
    _lampOrder = lamps.map(l => ({ l, d: 0 }));
  }
  for(let i = 0; i < lamps.length; i++){
    const l = lamps[i];
    const dx = l.x - pos.x, dz = l.z - pos.z;
    _lampOrder[i].l = l;
    _lampOrder[i].d = dx*dx + dz*dz;
  }
  _lampOrder.sort((a,b) => a.d - b.d);
  const lampMix = clamp((mix - 0.25) / 0.75, 0, 1);
  state.nightLampLights.forEach((pl,i)=>{
    const item = _lampOrder[i];
    if(item && item.l){
      pl.position.set(item.l.x, item.l.y, item.l.z);
      pl.intensity = 1.2 * lampMix;
      pl.visible = pl.intensity > 0.01 && !state.softwareGL;
    } else {
      pl.intensity = 0;
      pl.visible = false;
    }
  });
}
function setupTheme(){
  let stored = null;
  try{ stored = localStorage.getItem('sero-night'); }catch(e){}
  state.night = stored === '1';
  state.themeTarget = state.night ? 1 : 0;
  state.themeMix = state.themeTarget;
  applyUiTheme(state.night);
  if(themeToggle){
    themeToggle.addEventListener('click', ()=>{
      markInteraction();
      applyTheme(!state.night);
    });
  }
}

function lerpAngle(a,b,t){
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if(d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function getSeroPose(progress){
  const max = ISLANDS.length - 1;
  const p = clamp(progress, 0, max);
  const seg = Math.min(max - 1, Math.floor(p));
  const t = clamp(p - seg, 0, 1);
  const LEAVE = 0.08;
  const ENTER = 0.08;

  const m0 = markerFor(seg);
  const m1 = markerFor(seg + 1);
  _m0v.set(m0.x, m0.y, m0.z);
  _m1v.set(m1.x, m1.y, m1.z);
  const s0 = state.bridges ? state.bridges.sample(seg, 0) : null;
  const s1 = state.bridges ? state.bridges.sample(seg, 1) : null;
  if(s0) _b0v.set(s0.pos.x, s0.pos.y + 0.52, s0.pos.z); else _b0v.copy(_m0v);
  if(s1) _b1v.set(s1.pos.x, s1.pos.y + 0.52, s1.pos.z); else _b1v.copy(_m1v);
  const f0 = facingForIsland(seg);
  const f1 = facingForIsland(seg + 1);
  const bridgeYaw = s0 ? s0.yaw : f0;

  if(t <= LEAVE){
    const u = smoothstep01(t / LEAVE);
    _posePos.lerpVectors(_m0v, _b0v, u);
    _poseResult.yaw = lerpAngle(f0, bridgeYaw, u);
    _poseResult.onIsland = t < 0.035;
    _poseResult.islandIndex = seg;
    _poseResult.bridgeIndex = seg;
    _poseResult.t = 0;
    return _poseResult;
  }
  if(t >= 1 - ENTER){
    const u = smoothstep01((t - (1 - ENTER)) / ENTER);
    _posePos.lerpVectors(_b1v, _m1v, u);
    _poseResult.yaw = lerpAngle(s1 ? s1.yaw : bridgeYaw, f1, u);
    _poseResult.onIsland = t > 0.965;
    _poseResult.islandIndex = seg + 1;
    _poseResult.bridgeIndex = seg;
    _poseResult.t = 1;
    return _poseResult;
  }
  const u = (t - LEAVE) / (1 - LEAVE - ENTER);
  const sample = state.bridges ? state.bridges.sample(seg, u) : null;
  if(sample){
    _posePos.set(sample.pos.x, sample.pos.y + 0.52, sample.pos.z);
    _poseResult.yaw = sample.yaw;
    _poseResult.onIsland = false;
    _poseResult.islandIndex = u < 0.5 ? seg : seg + 1;
    _poseResult.bridgeIndex = seg;
    _poseResult.t = u;
    return _poseResult;
  }
  _posePos.copy(_m0v);
  _poseResult.yaw = f0;
  _poseResult.onIsland = true;
  _poseResult.islandIndex = seg;
  _poseResult.bridgeIndex = seg;
  _poseResult.t = 0;
  return _poseResult;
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
  const p = clamp(state.progress, 0, ISLANDS.length-1);
  const seg = Math.floor(p);
  const t = p - seg;
  const next = Math.min(ISLANDS.length-1, seg+1);

  _lookA.set(LAYOUT[seg].look[0], LAYOUT[seg].look[1], LAYOUT[seg].look[2]);
  _lookB.set(LAYOUT[next].look[0], LAYOUT[next].look[1], LAYOUT[next].look[2]);
  const offA = camOffsetFor(seg);
  const offB = camOffsetFor(next);

  const blend = smoothstep01(t);
  _look.lerpVectors(_lookA, _lookB, blend);

  const onBridge = t > 0.06 && t < 0.94 && seg < ISLANDS.length-1;
  const bridgeNudgeX = onBridge ? Math.sin(t*Math.PI) * (seg%2===0 ? 1.1 : -1.1) : 0;
  const bridgeNudgeY = onBridge ? Math.sin(t*Math.PI) * 0.55 : 0;
  const bridgeNudgeZ = onBridge ? Math.sin(t*Math.PI) * 0.35 : 0;

  const ox = lerp(offA[0], offB[0], blend) + bridgeNudgeX;
  const oy = lerp(offA[1], offB[1], blend) + bridgeNudgeY;
  const oz = lerp(offA[2], offB[2], blend) + bridgeNudgeZ;

  const pose = getSeroPose(p);
  const moving = Math.abs(state.progress - state.lastProgress) > 0.0004 || Math.abs(state.targetProgress - state.progress) > 0.0012;
  _seroLook.set(pose.pos.x, pose.pos.y + 1.0, pose.pos.z);
  _look.lerp(_seroLook, moving ? 0.36 : 0.16);

  if(isMobile) {
    _look.y -= 1.6; // keeps island gracefully framed above/around the reading cards
  } else {
    _look.x -= 2.3;
    _look.y -= 0.5;
  }

  const px = (state.pointer.nx || 0) * (isMobile ? 0.12 : 0.45);
  const py = (state.pointer.ny || 0) * (isMobile ? 0.06 : 0.22);

  state.camLookTarget.copy(_look);
  state.camPosTarget.set(_look.x + ox + px, _look.y + oy + py, _look.z + oz);

  const lambda = reducedMotion ? 100 : 4.2;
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

  // movement detection uses actual progress so Sero rests on island dwell plateaus
  const deltaP = state.progress - state.lastProgress;
  const glideWalking = !!(state.glide && Math.abs(state.glide.endP - state.glide.startP) > 0.01);
  const movingNow = glideWalking || Math.abs(deltaP) > 0.00035;
  const dir = glideWalking ? (state.glide.endP > state.glide.startP ? 1 : -1) : (deltaP > 0.00035 ? 1 : (deltaP < -0.00035 ? -1 : state.moveDir));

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
  if(window.__sereinTrace){
    window.__sereinTrace.push([+performance.now().toFixed(1), +state.progress.toFixed(5), +pose.pos.x.toFixed(4), +pose.pos.y.toFixed(4), +pose.pos.z.toFixed(4), state.moving ? 1 : 0, sero.currentName || '']);
  }

  // face travel direction while moving; face the camera/screen when stopped
  let yaw = pose.yaw;
  if (state.moving) {
    if (!pose.onIsland && state.bridges && pose.bridgeIndex !== undefined){
      // Use pure bridge tangent along direction of travel — avoids lerp swings at bridge entry/exit when going backwards
      const s = state.bridges.sample(pose.bridgeIndex, clamp(pose.t, 0, 1));
      if (s) yaw = state.moveDir > 0 ? s.yaw : s.yaw + Math.PI;
      else if (state.moveDir < 0) yaw = pose.yaw + Math.PI;
    } else if (state.moveDir < 0) {
      yaw = pose.yaw + Math.PI;
    }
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
    0: "HEY! I'M SERO. WELCOME TO SEREIN.",
    1: "DESIGN + CODE, BUILT BY ONE PERSON.",
    2: "INDEPENDENT BY DESIGN. BIG ON CRAFT.",
    3: "REAL CLIENT WORK + CONCEPT BUILDS.",
    4: "HERE'S WHAT I CAN BUILD FOR YOU.",
    5: "THIS IS HOW WE'D WORK TOGETHER.",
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
  if(!speechBubble || !speechBubble.classList.contains('is-visible')) return;
  if(!state.sero || !state.sero.ready) return;
  const wp = state._speechVec || (state._speechVec = new THREE.Vector3());
  state.sero.getWorldPosition(wp);
  wp.y += 3.2; // above head
  wp.project(state.camera);
  const x = clamp((wp.x * 0.5 + 0.5) * window.innerWidth, 118, window.innerWidth - 118);
  const y = clamp((-wp.y * 0.5 + 0.5) * window.innerHeight, 88, window.innerHeight - 104);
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
  const fallSpan = Math.max(1.5, wf.y - (wf.bottomY !== undefined ? wf.bottomY : (wf.y - 3.6)));
  for(let i=0;i<count;i++){
    const phase = ((time * 1.45 + i * (1 / count)) % 1);
    const y = wf.y - phase * fallSpan;
    const x = wf.x + ((i % 3) - 1) * 0.34 + Math.sin(time*2.2 + i) * 0.05;
    const z = wf.z + (i % 2) * 0.14;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    const stretch = 0.72 + phase * 0.52;
    dummy.scale.set(0.88, stretch, 0.75);
    dummy.updateMatrix();
    drops.setMatrixAt(i, dummy.matrix);

    // splash foam crest pulsing right where waterfall strikes the lower cascade
    const by = wf.bottomY !== undefined ? wf.bottomY : (wf.y - 3.6);
    const fy = by + Math.abs(Math.sin(time*3.8 + i*1.1)) * 0.24;
    const spread = ((i / Math.max(1, count - 1)) - 0.5) * 1.35;
    const s = 0.52 + ((Math.sin(time*3.2 + i*1.7)+1)/2) * 0.58;
    dummy.position.set(wf.x + spread, fy, wf.z + 0.18 + Math.cos(time*2.4 + i) * 0.12);
    dummy.scale.set(s, s * 0.65, s);
    dummy.updateMatrix();
    foams.setMatrixAt(i, dummy.matrix);
  }
  drops.instanceMatrix.needsUpdate = true;
  foams.instanceMatrix.needsUpdate = true;
}

function updateSmoke(time){
  const sm = state.world.smokeMesh;
  if(!sm) return;
  const items = state.world.smokeItems;
  const dummy = state._smDummy || (state._smDummy = new THREE.Object3D());
  for(let i=0;i<items.length;i++){
    const it = items[i];
    const t = ((time * 0.38 + it.phase * 0.25) % 1);
    const rise = t * 2.4;
    const driftX = Math.sin(time * 0.8 + it.phase) * 0.22 + t * 0.32;
    const driftZ = Math.cos(time * 0.6 + it.phase) * 0.14;
    const sc = Math.sin(t * Math.PI) * (0.55 + t * 0.95);
    dummy.position.set(it.x + driftX, it.y + rise, it.z + driftZ);
    dummy.rotation.set(time * 0.3 + it.phase, time * 0.4, 0);
    dummy.scale.set(sc, sc * 0.85, sc);
    dummy.updateMatrix();
    sm.setMatrixAt(i, dummy.matrix);
  }
  sm.instanceMatrix.needsUpdate = true;
}

function updateRubbles(time){
  const rm = state.world.rubbleMeshes;
  if(!rm) return;
  for(const m of rm){
    m.position.y = m.userData.baseY + Math.sin(time * 0.75 + m.userData.phase) * 0.22;
    m.rotation.y += 0.002;
  }
}

function updateClouds(time){
  if(!state.world || !state.world.cloudGroup) return;
  state.world.cloudGroup.children.forEach((m)=>{
    const ax = m.userData.anchor ? 0.35 : 1.6;
    const ay = m.userData.anchor ? 0.08 : 0.22;
    m.position.x = m.userData.baseX + Math.sin(time*0.04 + m.userData.phase) * ax;
    m.position.y = m.userData.baseY + Math.sin(time*0.16 + m.userData.phase) * ay;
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

// Unified clean static-HTML fallback — never a fixed overlay covering the page
function enterStaticMode(reason){
  if(state.contentOnly) return;
  const keepY = window.scrollY || 0;
  state.contentOnly = true;
  state.touchMode = true;
  cancelGlide();
  state.webglUnavailable = reason === 'no-webgl';
  document.documentElement.classList.add('static-mode');
  document.body.classList.add('static-mode');
  closeMobileNav();
  document.documentElement.style.overflow = '';
  window.scrollTo(0, keepY);
  console.info('[SEREIN] Switched to simplified HTML view (' + reason + ')');
  hideSpeech();
  dismissLoader();

  const banner = document.getElementById('fallback-banner');
  if(banner){
    banner.hidden = false;
    const msg = banner.querySelector('[data-fallback-msg]');
    if(msg){
      msg.textContent = reason === 'no-webgl'
        ? "Simplified view — 3D isn't available on this device, so here's the full portfolio laid out cleanly."
        : (reason === 'user-choice'
          ? "Simplified view — reading the portfolio without the 3D background."
          : "Simplified view — showing the portfolio in plain HTML so nothing gets in your way.");
    }
  }
  state.hidden = true; // stops any in-flight 3D loop iteration from rendering
  measureSections();
  state.targetProgress = progressFromScroll(window.scrollY || 0);
  state.progress = state.targetProgress;
  setActiveIsland(activeIndexFromViewport());
  updateHud();
  updatePanels();
  renderThemeMix(state.night ? 1 : 0);
}
// Active section based on what is actually under the upper-middle of the screen (exact for compact static layouts)
function activeIndexFromViewport(){
  const vh = window.innerHeight || 800;
  const y = window.scrollY || 0;
  if(sections.length && y + vh >= document.documentElement.scrollHeight - 4) return sections.length - 1;
  let best = 0;
  sections.forEach((s, idx) => {
    const r = s.getBoundingClientRect();
    if(r.top <= vh * 0.45) best = idx;
  });
  return best;
}
window.__sereinEnterStatic = enterStaticMode;
window.__sereinDismissLoader = dismissLoader;
window.__sereinMotion = () => {
  const g = state.glide;
  let pNow = state.progress;
  if(g){
    const tt = clamp((performance.now() - g.startTime) / g.duration, 0, 1);
    const e = tt < 0.5 ? 16*tt*tt*tt*tt*tt : 1 - Math.pow(-2*tt + 2, 5) / 2;
    pNow = lerp(g.startP, g.endP, e);
  }
  return {
    progress: pNow,
    target: state.targetProgress,
    active: state.activeIsland,
    gliding: !!g,
    y: Math.round(window.scrollY || 0),
    sero: (state.sero && state.sero.root) ? [state.sero.root.position.x, state.sero.root.position.y, state.sero.root.position.z] : null
  };
};
window.__sereinLoaderState = () => ({ shown: loaderShownPct, target: loaderTween ? loaderTween.to : loaderShownPct, text: loaderPct ? loaderPct.textContent : '', width: loaderFill ? loaderFill.style.width : '', done: loaderEl ? loaderEl.classList.contains('is-done') : true });
window.__sereinPoseAt = (p) => {
  const s = getSeroPose(clamp(p, 0, ISLANDS.length - 1));
  return [s.pos.x, s.pos.y, s.pos.z];
};
function showNoWebgl(){ enterStaticMode('no-webgl'); }

function animate(){
  if(state.contentOnly) return;
  requestAnimationFrame(animate);
  if(state.hidden || window.__sereinPauseRender) return;
  try {
    animateFrame();
    state._frameErrors = 0;
  } catch(err){
    state._frameErrors = (state._frameErrors || 0) + 1;
    console.warn('Frame render issue (' + state._frameErrors + ')', err);
    if(state._frameErrors >= 4) enterStaticMode('error');
  }
}
function animateFrame(){
  const rawDt = state.clock.getDelta();
  const dt = Math.min(0.05, rawDt);
  const time = state.clock.elapsedTime;

  // Smooth programmatic glide tween is driven on its own timer so slow 3D frames never stall scrolling

  // During programmatic glide, advance to exact wall-clock eased curve on the render frame itself (zero lag/tail).
  // Otherwise (native touch scroll / scrollbar drag) -> smooth damp toward scroll-derived target using real elapsed time.
  if(state.glide){
    updateGlide();
    state.progress = state.targetProgress;
  } else {
    const delta = state.targetProgress - state.progress;
    const lambda = reducedMotion ? 60 : 7.0;
    const dampDt = Math.min(0.12, rawDt);
    const step = delta * (1 - Math.exp(-lambda * dampDt));
    state.progress = clamp(state.progress + step, 0, ISLANDS.length - 1);
    if(Math.abs(delta) < 0.0004) state.progress = state.targetProgress;
  }

  if(progressFill) progressFill.style.width = (clamp(state.progress / (ISLANDS.length - 1), 0, 1) * 100) + '%';

  // bridges
  if(state.bridges) state.bridges.update(state.progress);

  // sero (also determines the active island based on where he actually is)
  updateSero(dt);

  // world animations
  if(state.world){
    updateFloaters(time);
    updatePetals(time, dt);
    updateWaterfall(time);
    updateSmoke(time);
    updateRubbles(time);
    updateClouds(time);
  }

  // camera & smooth day/night transition
  updateCamera(dt);
  // keep sky dome centered on camera & snap directional shadow frustum cleanly to avoid shimmer
  if(state.skyDome) state.skyDome.position.copy(state.camera.position);
  if(state.lights && state.lights.sun){
    const snap = 0.25;
    const sx = Math.round(state.camLook.x / snap) * snap;
    const sy = Math.round(state.camLook.y / snap) * snap;
    const sz = Math.round(state.camLook.z / snap) * snap;
    state.lights.sun.target.position.set(sx, sy, sz);
    state.lights.sun.position.set(sx + state.sunOffset.x, sy + state.sunOffset.y, sz + state.sunOffset.z);
  }
  updateThemeTransition(dt);
  if(state.themeMix > 0.005) updateNightLampLights();

  // speech bubble timer
  maybeHideSpeech();

  // Auto-adapt quality on weak devices using REAL (unclamped) elapsed time — never clamped dt, so slow frames are measured honestly
  state._fpsFrames = (state._fpsFrames || 0) + 1;
  state._fpsAccum = (state._fpsAccum || 0) + rawDt;
  if(state._fpsAccum >= 2.0){
    const avgMs = (state._fpsAccum / state._fpsFrames) * 1000;
    state._lastAvgFrameMs = Math.round(avgMs);
    if(avgMs > 45 && state.bloomPass && !state.bloomDisabled && state.ready){
      state.bloomDisabled = true;
      state.bloomPass.enabled = false;
      if(state.renderer) state.renderer.setPixelRatio(Math.min(state.renderer.getPixelRatio(), 1.0));
    } else if(avgMs > 80 && state.renderer && state.ready && !state._lowQualityApplied){
      // Second tier: drop pixel ratio & freeze static shadow map updates for low-end devices that are still struggling
      state._lowQualityApplied = true;
      state.renderer.setPixelRatio(Math.min(state.renderer.getPixelRatio(), 0.85));
      if(state.renderer.shadowMap) state.renderer.shadowMap.autoUpdate = false;
    }
    state._fpsFrames = 0;
    state._fpsAccum = 0;
  }

  // render (post-processing bloom on light sources)
  if(state.composer) state.composer.render();
  else state.renderer.render(state.scene, state.camera);

  state.lastProgress = state.progress;
}

function startExperience(){
  if(state.contentOnly) return;
  if(state.renderer && state.renderer.getContext && state.renderer.getContext().isContextLost()){
    enterStaticMode('no-webgl');
    return;
  }
  const seroReady = !!(state.sero && state.sero.ready);
  if(seroReady){
    const y = window.scrollY || 0;
    const p0 = clamp(Math.round(progressFromScroll(y)), 0, ISLANDS.length - 1);
    const m0 = markerFor(p0);
    state.sero.setPosition(m0.x, m0.y, m0.z);
    state.sero.setRotationY(facingForIsland(p0));
    state.arrivalIsland = p0;
    state.arrivalTime = performance.now();
  }
  state.worldBuilt = true;
  window.__sereinWorldBuilt = true;
  state.hidden = false;
  setLoader(100, 'WELCOME');
  finishLoader();
  state.ready = true;
  // Pre-bake night environment in idle time so night-mode toggle is instant without slowing first paint
  const prebake = () => { if(!state.contentOnly) ensureNightEnv(); };
  setTimeout(()=>{
    if('requestIdleCallback' in window) window.requestIdleCallback(prebake, { timeout: 3000 });
    else setTimeout(prebake, 400);
  }, 1200);
  measureSections();
  state.targetProgress = progressFromScroll(window.scrollY || 0);
  setTimeout(()=>{
    if(state.contentOnly || !seroReady) return;
    if(state.activeIsland === 0){
      state.sero.play('wave', 0.25);
      showSpeech("HEY! I'M SERO. WELCOME TO SEREIN.", 3200);
      setTimeout(()=>{
        if(state.sero && state.sero.currentName === 'wave' && !state.moving && !state.contentOnly){
          state.sero.play('idle', 0.6);
        }
      }, 2400);
    }
  }, reducedMotion ? 40 : 260);
}

function resolveTargetIndex(raw){
  if(raw === null || raw === undefined || raw === '') return null;
  if(/^\d+$/.test(String(raw))) return Number(raw);
  const idx = sections.findIndex(s => s.id === raw);
  return idx >= 0 ? idx : null;
}
function setupLoaderActions(){
  document.querySelectorAll('[data-dismiss-loader]').forEach(btn=>{
    btn.addEventListener('click', (e)=>{
      e.preventDefault();
      const target = resolveTargetIndex(btn.getAttribute('data-dismiss-loader'));
      dismissLoader();
      if(target !== null) goToIsland(target);
    });
  });
  document.querySelectorAll('[data-skip-3d]').forEach(btn=>{
    btn.addEventListener('click', (e)=>{
      e.preventDefault();
      const target = resolveTargetIndex(btn.getAttribute('data-skip-3d'));
      // If opened from the menu mid-page with no explicit target, stay on the section you're reading
      const dest = target !== null ? target : activeIndexFromViewport();
      enterStaticMode('user-choice');
      goToIsland(dest);
    });
  });
}

async function init(){
  document.documentElement.classList.add('world-js');
  if(window.__sereinForceStatic){ enterStaticMode('timeout'); return; }
  setupTheme();
  setupReducedMotion();
  setupNav();
  setupScroll();
  setupLoaderActions();
  setupInteraction();

  // Keep section measurements accurate when fonts or thumbnails finish loading
  let measureQueued = false;
  const queueMeasure = () => {
    if(measureQueued) return;
    measureQueued = true;
    requestAnimationFrame(() => { measureQueued = false; measureSections(); });
  };
  window.addEventListener('load', queueMeasure);
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(queueMeasure).catch(()=>{});
  if(typeof ResizeObserver !== 'undefined'){
    const ro = new ResizeObserver(queueMeasure);
    const cl = document.getElementById('content-layer');
    if(cl) ro.observe(cl);
  }

  // Non-trapping loader failsafe: lift the loading curtain after 4.5s no matter what, so content is ALWAYS reachable.
  // Crucially, do NOT destroy a still-progressing 3D build — let it keep initializing behind the now-readable page.
  setTimeout(() => {
    if(document.body.classList.contains('world-ready') || state.contentOnly) return;
    dismissLoader();
    // Keep nav buttons & scroll working immediately even while 3D finishes warming up
    if(!state.worldBuilt){
      setActiveIsland(activeIndexFromViewport());
    }
  }, 4500);

  // Respect deep links / restored scroll position
  measureSections();
  state.targetProgress = progressFromScroll(window.scrollY || 0);
  state.progress = state.targetProgress;
  setActiveIsland(Math.round(state.targetProgress));
  updateHud();
  updatePanels();

  // Check WebGL API presence — actual context creation is attempted directly on our canvas below
  // (avoids creating and force-losing a throwaway context, which can race SwiftShader / GPU cold start)
  const webglApi = !!(window.WebGLRenderingContext || window.WebGL2RenderingContext);
  if(!webglApi || state.contentOnly){
    enterStaticMode('no-webgl');
    return;
  }

  try {
    const mark = (label) => {
      const now = Math.round(performance.now());
      (window.__bootMarks = window.__bootMarks || []).push([label, now]);
    };
    const yieldFrame = () => new Promise(r => setTimeout(r, 0));
    mark('start');
    setLoader(5, 'STARTING WEBGL');
    // Let the loader UI paint & accept clicks before creating a WebGL context
    await yieldFrame();
    mark('pre-gl');
    canvas.addEventListener('webglcontextcreationerror', (ev)=>{
      console.warn('[SEREIN] webglcontextcreationerror', ev && ev.statusMessage);
      enterStaticMode('no-webgl');
    }, { once: true });
    makeRenderer();
    mark('renderer');
    await yieldFrame();
    if(state.contentOnly) return;
    makeScene();
    makeCamera();
    createSky();
    setupBloom();
    mark('scene-env');
    setLoader(14, 'BUILDING ISLANDS');
    await yieldFrame();
    if(state.contentOnly) return;

    state.world = buildWorld(state.scene, {isMobile});
    mark('build-world');
    setLoader(55, 'PLACING BRIDGES');
    await yieldFrame();
    if(state.contentOnly) return;

    state.bridges = new BridgeSystem(state.scene);
    state.bridges.update(state.progress);
    applyTheme(state.night, true);
    if(state.softwareGL){
      // Drop per-pixel bump-map derivatives and 8x anisotropic taps on CPU rasterizers — voxel textures still look crisp
      const seenTex = new Set();
      state.scene.traverse((o) => {
        if(o.isMesh && o.material){
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => {
            if(m.bumpMap){ m.bumpMap = null; m.needsUpdate = true; }
            if(m.map && !seenTex.has(m.map)){ seenTex.add(m.map); m.map.anisotropy = 1; m.map.needsUpdate = true; }
          });
        }
      });
    }
    mark('bridges-theme');
    await yieldFrame();
    if(state.contentOnly) return;

    // Progressive reveal: the 3D islands are ready NOW — reveal the world and start rendering immediately,
    // then let Sero drop in and wave as soon as his embedded model finishes decoding.
    state.worldBuilt = true;
    window.__sereinWorldBuilt = true;
    state.hidden = false;
    setLoader(80, 'WAKING SERO');
    updateCamera(1);
    measureSections();
    state.targetProgress = progressFromScroll(window.scrollY || 0);
    state.progress = state.targetProgress;
    updateHud();
    updatePanels();

    document.addEventListener('visibilitychange', ()=>{
      state.hidden = document.hidden;
      if(!state.hidden){ state.clock.getDelta(); }
    });

    requestAnimationFrame(animate);
    startExperience();

    state.sero = new Sero(state.scene);
    try{
      await state.sero.load();
    } catch(err){
      console.warn('Sero model unavailable, continuing with world only', err);
    }
    mark('sero-loaded');
    if(state.contentOnly) return;
    if(state.sero && state.sero.ready){
      const pNow = clamp(Math.round(progressFromScroll(window.scrollY || 0)), 0, ISLANDS.length - 1);
      const mNow = markerFor(pNow);
      state.sero.setPosition(mNow.x, mNow.y, mNow.z);
      state.sero.setRotationY(facingForIsland(pNow));
      state.arrivalIsland = pNow;
      state.arrivalTime = performance.now();
      state.progress = state.targetProgress;
      if(pNow === 0){
        state.sero.play('wave', 0.25);
        showSpeech("HEY! I'M SERO. WELCOME TO SEREIN.", 3200);
        setTimeout(()=>{
          if(state.sero && state.sero.currentName === 'wave' && !state.moving && !state.contentOnly){
            state.sero.play('idle', 0.6);
          }
        }, 2400);
      }
    }
  } catch(err){
    console.warn('[SEREIN] 3D unavailable (' + (err && err.message ? err.message : 'init error') + ') — using simplified HTML portfolio');
    enterStaticMode(state.renderer ? 'error' : 'no-webgl');
  }
}

// Reveal static HTML content if boot fails unexpectedly before ready
function showStaticFallback(){
  if(state.ready || state.contentOnly) return;
  enterStaticMode('error');
}
Promise.resolve(init()).catch(err => { console.error('World boot failed', err); enterStaticMode('error'); });