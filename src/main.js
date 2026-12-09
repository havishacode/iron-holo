import './styles.css';
import { HoloScene } from './scene.js';
import { HandTracker, cameraError } from './handTracking.js';
import { GestureEngine } from './gestureEngine.js';
import { MODELS, getModel, getAliases, getAssembly } from './models/index.js';
import { Hud } from './hud.js';
import { Voice, voiceSupport, STYLES } from './voice.js';
import { parseCommand } from './commands.js';
import { askClaude, scanImage, localAnswer, friendlyError } from './ai.js';
import { encodeShare, decodeShare, payloadFromHash } from './share.js';
import { DEFAULT_COMMANDS } from './custom-commands.js';
import { matchCustom, fillReply, parseTeach, sanitizeCustom } from './custom.js';

/* ---------------- refs ---------------- */
const $ = (id) => document.getElementById(id);
const video = $('video');
const sceneCanvas = $('scene');
const fx = $('fx');
const ctx = fx.getContext('2d');
const startEl = $('start');
const startMsg = $('startmsg');
const btnCam = $('btn-cam');
const btnMouse = $('btn-mouse');

const ui = {
  cat: $('m-cat'), count: $('m-count'), name: $('m-name'), sub: $('m-sub'),
  track: $('s-track'), hands: $('s-hands'),
  rExplode: $('r-explode'), vExplode: $('v-explode'),
  rInt: $('r-int'), vInt: $('v-int'),
  partcard: $('partcard'), pcDot: $('pc-dot'), pcName: $('pc-name'), pcDesc: $('pc-desc'),
  bExplode: $('b-explode'), bSpin: $('b-spin'), bReset: $('b-reset'), bNext: $('b-next'),
  tFeed: $('t-feed'), tSkel: $('t-skel'), tLabels: $('t-labels'), tFull: $('t-full'),
  chips: $('chips'), toast: $('toast'), banner: $('banner'),
  gestItems: Array.from(document.querySelectorAll('#gest li')),
  tHud: $('t-hud'), tMic: $('t-mic'), tSpeak: $('t-speak'),
  cCount: $('c-count'), cTrigger: $('c-trigger'), cReply: $('c-reply'), cRun: $('c-run'), cAdd: $('c-add'), cList: $('c-list'),
  jVoice: $('j-voice'), jStyle: $('j-style'), jTest: $('j-test'),
  jState: $('j-state'), jForm: $('j-form'), jInput: $('j-input'), jReply: $('j-reply'),
  assembly: $('assembly'), aCount: $('a-count'), aTitle: $('a-title'), aText: $('a-text'), aFill: $('a-fill'),
  aPrev: $('a-prev'), aPlay: $('a-play'), aNext: $('a-next'), aExit: $('a-exit'),
  nText: $('n-text'), nShared: $('n-shared'), bShare: $('b-share'), bAssemble: $('b-assemble'), bScan: $('b-scan'),
  subs: $('subs'), subUser: $('sub-user'), subJarvis: $('sub-jarvis'),
};

/* ---------------- state ---------------- */
const scene = new HoloScene(sceneCanvas);
const tracker = new HandTracker();
const engine = new GestureEngine();

const state = {
  mode: 'idle',            // idle | camera | mouse
  modelIndex: 0,
  feed: true,
  skeleton: true,
  labels: true,
  hover: -1,
  locked: -1,
  grabbing: false,
  dragStart: null,
  peaceSince: 0,
  peaceCooldown: 0,
  pointSince: 0,
  pointer: null,           // {x,y} in screen px
  pointerTarget: null,
  lastHandSeen: 0,
  manualUntil: 0,
  gesture: '',
  lastHud: 0,
  lastExplodeUI: -1,
  hadHand: false,
  spanPrev: 0,
  hoverAnchor: -1,
  assembly: null,          // { steps, step, auto, timer, token }
  noteFor: -1,
  shared: {},              // notes that arrived in a share link (read only)
  scan: null,              // { phase: scanning | result | fail, t0, label }
  chat: [],                // last few questions and answers, for context
};

/* ---------------- model + UI ---------------- */
function loadModel(index) {
  exitAssembly();
  state.modelIndex = ((index % MODELS.length) + MODELS.length) % MODELS.length;
  const model = getModel(state.modelIndex);
  scene.load(model);
  state.hover = -1; state.locked = -1; state.grabbing = false;
  scene.setHighlight(-1);
  scene.setIntensity(Number(ui.rInt.value) / 100);
  scene.setExplode(0);
  state.manualUntil = 0;
  state.shared = {};

  ui.name.textContent = model.name;
  ui.sub.textContent = model.subtitle;
  ui.cat.textContent = model.category;
  ui.count.textContent = `${model.parts.length} parts`;
  ui.bExplode.classList.remove('on');
  setPartCard(-1);
  buildChips();
  pulseBanner(model.name);
}

function buildChips() {
  ui.chips.innerHTML = '';
  MODELS.forEach((m, i) => {
    const b = document.createElement('button');
    b.className = 'chip' + (i === state.modelIndex ? ' on' : '');
    b.textContent = m.short || m.name.replace(' Aircraft Engine', '').replace('Turbofan Jet Engine', 'Jet Engine');
    b.addEventListener('click', () => loadModel(i));
    ui.chips.appendChild(b);
  });
}

function setPartCard(index) {
  renderPartCard(index);
  state.noteFor = index;
  refreshNote();
}

function renderPartCard(index) {
  const part = index >= 0 ? scene.parts[index] : null;
  if (!part) {
    ui.partcard.classList.remove('live');
    ui.pcName.textContent = 'No part selected';
    ui.pcDesc.textContent = 'Point at a part, or click one, to read what it does.';
    ui.pcDot.style.background = 'rgba(244,240,233,.4)';
    return;
  }
  ui.partcard.classList.add('live');
  ui.pcName.textContent = part.name;
  ui.pcDesc.textContent = part.description;
  ui.pcDot.style.background = part.color;
}

let toastTimer = 0;
function toast(text, ms = 1800) {
  ui.toast.textContent = text;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), ms);
}

let bannerTimer = 0;
function pulseBanner(text, ms = 1300) {
  ui.banner.textContent = text;
  ui.banner.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => ui.banner.classList.remove('show'), ms);
}

/* ---------------- overlay ---------------- */
const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const handPx = (p, w, h, ox = 0) => ({ x: (1 - p.x) * w + ox, y: p.y * h });

function drawOverlay(now) {
  const w = window.innerWidth, h = window.innerHeight;
  const ox = scene.offsetX || 0;
  if (fx.width !== Math.floor(w * devicePixelRatio) || fx.height !== Math.floor(h * devicePixelRatio)) {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    fx.width = Math.floor(w * dpr); fx.height = Math.floor(h * dpr);
    fx.style.width = w + 'px'; fx.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  ctx.clearRect(0, 0, w, h);

  const hands = engine.hands;

  if (state.skeleton) {
    for (const hand of hands) {
      const pts = hand.landmarks.map((p) => handPx(p, scene.w, scene.h, ox));
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = 'rgba(231,196,137,.55)';
      ctx.beginPath();
      for (const [a, b] of BONES) {
        ctx.moveTo(pts[a].x, pts[a].y);
        ctx.lineTo(pts[b].x, pts[b].y);
      }
      ctx.stroke();

      for (let i = 0; i < pts.length; i++) {
        const tip = [4, 8, 12, 16, 20].includes(i);
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y, tip ? 3 : 1.9, 0, Math.PI * 2);
        ctx.fillStyle = tip ? 'rgba(255,244,224,.92)' : 'rgba(231,196,137,.75)';
        ctx.fill();
      }

      // gold ring + explode arc
      const palm = handPx(hand.palm, scene.w, scene.h, ox);
      const r = Math.max(42, Math.min(150, hand.size * h * 0.85));
      ctx.beginPath();
      ctx.arc(palm.x, palm.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(231,196,137,.26)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      if (scene.explode > 0.004) {
        ctx.beginPath();
        ctx.arc(palm.x, palm.y, r, -Math.PI / 2, -Math.PI / 2 + scene.explode * Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,250,240,.92)';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      if (hand.gesture === 'PINCH') {
        const a = handPx(hand.landmarks[4], scene.w, scene.h, ox);
        const b = handPx(hand.landmarks[8], scene.w, scene.h, ox);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = 'rgba(255,250,240,.7)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  // labels for exploded parts, nudged apart so they stay readable
  if (state.labels && scene.explode > 0.28) {
    const alpha = Math.min(1, (scene.explode - 0.28) / 0.35);
    ctx.font = '500 10px Inter, -apple-system, system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    const topLimit = w <= 860 ? 108 : 72;

    const items = [];
    for (let i = 0; i < scene.parts.length; i++) {
      if (scene.assembling && scene.parts[i].asm === 'todo') continue;
      const s = scene.labelPoint(scene.parts[i]);
      s.x += ox;
      if (!s.visible) continue;
      const text = scene.parts[i].name.toUpperCase();
      items.push({ i, s, text, tw: ctx.measureText(text).width });
    }
    items.sort((a, b) => a.s.y - b.s.y);

    const boxes = [];
    for (const it of items) {
      if (boxes.length >= 14) break;
      const isHot = it.i === state.hover || it.i === state.locked;
      let lx = it.s.x + 16;
      if (lx + it.tw > w - 12) lx = Math.max(12, it.s.x - 16 - it.tw);
      let ly = Math.max(topLimit, Math.min(h - 18, it.s.y - 12));

      let guard = 0;
      while (guard < 14 && boxes.some((b) => Math.abs(b.ly - ly) < 13 && Math.abs(b.lx - lx) < (b.tw + it.tw) / 2 + 18)) {
        ly += 13;
        guard++;
      }
      if (ly > h - 16) continue;
      boxes.push({ lx, ly, tw: it.tw });

      const a = alpha * (isHot ? 1 : 0.66);

      ctx.beginPath();
      ctx.moveTo(it.s.x, it.s.y);
      ctx.lineTo(lx - 4, ly);
      ctx.strokeStyle = `rgba(231,196,137,${a * 0.45})`;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(it.s.x, it.s.y, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = scene.parts[it.i].color;
      ctx.globalAlpha = a;
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.fillStyle = `rgba(244,240,233,${a})`;
      ctx.fillText(it.text, lx, ly);
    }
  }

  // crosshair on the highlighted part
  if (state.hover >= 0) {
    const s = scene.labelPoint(scene.parts[state.hover], state.hoverAnchor);
    s.x += ox;
    if (s.visible) {
      ctx.beginPath();
      ctx.arc(s.x, s.y, 13, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(231,196,137,.75)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
}

/* ---------------- gesture -> app ---------------- */
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const wrapPi = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

function applyHands(now, dt) {
  const hands = engine.hands;
  const primary = hands[0];
  const gesture = primary ? primary.gesture : '';

  if (gesture !== state.gesture) {
    state.gesture = gesture;
    syncGestureUI();
  }

  if (!primary) {
    if (state.hadHand && now - state.lastHandSeen > 600) {
      state.hadHand = false;
      state.pointerTarget = null;
      if (state.grabbing) endGrab();
      scene.setHighlight(state.locked);
    }
    return;
  }

  state.lastHandSeen = now;
  state.hadHand = true;

  // pointer in mirrored stage space (the same space the parts are drawn in)
  const p = handPx(primary.palm, scene.w, scene.h);
  p.x -= scene.offsetX || 0;
  state.pointerTarget = p;
  if (!state.pointer) state.pointer = { ...p };
  state.pointer.x += (p.x - state.pointer.x) * Math.min(1, dt * 14);
  state.pointer.y += (p.y - state.pointer.y) * Math.min(1, dt * 14);

  // ---- explode from openness, unless the user just moved a slider
  if (now > state.manualUntil && !state.assembly) {
    const open = clamp01((primary.openness - 0.1) / 0.8);
    scene.setExplode(open);
    ui.bExplode.classList.toggle('on', open > 0.5);
  }

  // ---- rotate from palm motion
  if (state.pointerPrev) {
    const dx = (state.pointer.x - state.pointerPrev.x) * 0.06;
    const dy = (state.pointer.y - state.pointerPrev.y) * 0.06;
    if (Math.abs(dx) + Math.abs(dy) > 0.02) scene.rotateBy(dx, dy);
  }
  state.pointerPrev = { ...state.pointer };

  // ---- wrist roll -> tilt
  scene.setTilt(Math.max(-0.6, Math.min(0.6, wrapPi(Math.PI - primary.roll))));

  // ---- hover / lock
  const hovered = scene.pick(state.pointer.x, state.pointer.y, 130);
  state.hover = hovered;
  state.hoverAnchor = scene.pickAnchor;
  if (!state.grabbing) scene.setHighlight(hovered >= 0 ? hovered : state.locked);

  if (gesture === 'POINT' && hovered >= 0) {
    if (state.pointSince === 0) state.pointSince = now;
    if (now - state.pointSince > 380 && state.locked !== hovered) {
      state.locked = hovered;
      setPartCard(hovered);
    }
  } else {
    state.pointSince = 0;
  }

  // ---- pinch grabs a part
  if (gesture === 'PINCH') {
    if (!state.grabbing) {
      const target = hovered >= 0 ? hovered : state.locked;
      if (target >= 0 && primary.pinch < 0.3) {
        state.grabbing = true;
        scene.grab(target);
        state.locked = target;
        setPartCard(target);
        state.dragPrev = { ...state.pointer };
      }
    } else if (state.dragPrev) {
      scene.dragBy(state.pointer.x - state.dragPrev.x, state.pointer.y - state.dragPrev.y);
      state.dragPrev = { ...state.pointer };
    }
  } else if (state.grabbing) {
    endGrab();
  }

  // ---- two hands: zoom apart, and hold the explode level
  if (hands.length === 2) {
    const span = engine.span || Math.hypot(hands[0].palm.x - hands[1].palm.x, hands[0].palm.y - hands[1].palm.y);
    const base = scene.baseDist || 7.6;
    const dist = base * (1.32 - clamp01((span - 0.18) / 0.52) * 0.72);
    scene.distTarget += (dist - scene.distTarget) * Math.min(1, dt * 6);
    if (!state.assembly) scene.setExplode(Math.max(scene.explodeTarget, 0.55));
  }

  // ---- peace sign: next model, with a short hold so it never misfires
  if (gesture === 'PEACE') {
    if (!state.peaceSince) state.peaceSince = now;
    if (now - state.peaceSince > 320 && now > state.peaceCooldown) {
      state.peaceCooldown = now + 1400;
      state.peaceSince = 0;
      if (state.assembly) { nextStep(); toast('Next step'); }
      else { loadModel(state.modelIndex + 1); toast('Next model'); }
    }
  } else {
    state.peaceSince = 0;
  }
}

function endGrab() {
  scene.release();
  state.grabbing = false;
  state.dragPrev = null;
}

function syncGestureUI() {
  const g = state.gesture || (state.mode === 'mouse' ? 'MOVE' : '');
  ui.gestItems.forEach((li) => li.classList.toggle('on', li.dataset.g === g));
}

/* ---------------- HUD ---------------- */
function syncHud(now) {
  if (now - state.lastHud < 90) return;
  state.lastHud = now;

  ui.track.textContent = state.mode === 'camera' ? (tracker.landmarker ? 'Camera' : 'Starting…') : state.mode === 'mouse' ? 'Mouse' : 'Off';
  ui.hands.textContent = String(engine.hands.length);

  const pct = Math.round(scene.explode * 100);
  if (pct !== state.lastExplodeUI) {
    state.lastExplodeUI = pct;
    ui.vExplode.textContent = pct + '%';
    if (now > state.manualUntil) ui.rExplode.value = String(pct);
    ui.rExplode.style.setProperty('--fill', pct + '%');
  }
  const ipct = Math.round(scene.intensity * 100);
  ui.vInt.textContent = ipct + '%';
  ui.rInt.style.setProperty('--fill', ((ipct - 30) / 120) * 100 + '%');

  if (state.gesture) {
    const label = { OPEN: 'Open', FIST: 'Fist', POINT: 'Point', PINCH: 'Pinch', PEACE: 'Peace', MOVE: 'Move', TWO: 'Two hands' }[state.gesture] || '';
    if (label) ui.banner.textContent = label;
  }
}

/* ---------------- loop ---------------- */
let prev = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (now - prev) / 1000));
  prev = now;

  if (state.mode === 'camera' && tracker.landmarker) {
    const res = tracker.detect(video, now);
    if (res) engine.process(res);
    else if (now - state.lastHandSeen > 900) engine.hands = [];
    applyHands(now, dt);
  }

  if (state.mode === 'mouse' && state.hover >= 0) scene.setHighlight(state.hover);

  scene.update(dt);
  scene.render();
  drawHud(now);
  drawOverlay(now);
  syncHud(now);
}

/* ---------------- camera / mouse boot ---------------- */
async function startCamera() {
  btnCam.disabled = true;
  btnMouse.disabled = true;
  startMsg.textContent = 'Requesting camera…';

  try {
    await tracker.openCamera(video);
  } catch (err) {
    console.warn(err);
    startMsg.textContent = cameraError(err);
    btnCam.disabled = false;
    btnMouse.disabled = false;
    return;
  }

  state.mode = 'camera';
  video.classList.toggle('on', state.feed);
  startMsg.textContent = 'Loading hand model…';

  try {
    await tracker.init((msg) => { startMsg.textContent = msg; });
  } catch (err) {
    console.warn(err);
    startMsg.textContent = 'Hand model unavailable — the model still works with the mouse.';
    state.mode = 'mouse';
    setTimeout(() => startEl.classList.add('hide'), 1400);
    btnCam.disabled = false;
    btnMouse.disabled = false;
    return;
  }

  startEl.classList.add('hide');
  ui.tFeed.classList.toggle('on', state.feed);
  toast('Point at a part, then pinch to drag it');
  syncGestureUI();
}

btnCam.addEventListener('click', startCamera);
btnMouse.addEventListener('click', () => {
  state.mode = 'mouse';
  startEl.classList.add('hide');
  syncGestureUI();
  toast('Mouse mode — drag to rotate, click a part');
});

/* ---------------- mouse + keyboard ---------------- */
let pointerDown = null;

const localPoint = (e) => {
  const r = sceneCanvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};

sceneCanvas.addEventListener('pointerdown', (e) => {
  pointerDown = { x: e.clientX, y: e.clientY, moved: 0 };
  sceneCanvas.setPointerCapture(e.pointerId);
});

sceneCanvas.addEventListener('pointermove', (e) => {
  if (pointerDown) {
    const dx = e.clientX - pointerDown.x;
    const dy = e.clientY - pointerDown.y;
    pointerDown.moved += Math.abs(dx) + Math.abs(dy);
    scene.rotateBy(dx * 0.055, dy * 0.055);
    pointerDown.x = e.clientX;
    pointerDown.y = e.clientY;
    state.hover = -1;
  } else if (state.mode !== 'camera') {
    const l = localPoint(e);
    state.hover = scene.pick(l.x, l.y, 90);
    state.hoverAnchor = scene.pickAnchor;
  }
});

sceneCanvas.addEventListener('pointerup', (e) => {
  if (pointerDown && pointerDown.moved < 6) {
    const l = localPoint(e);
    const hit = scene.pick(l.x, l.y, 110);
    state.locked = hit;
    scene.setHighlight(hit);
    setPartCard(hit);
    if (hit >= 0) {
      scene.grab(hit);
      setTimeout(() => scene.release(), 10);
    }
  }
  pointerDown = null;
});

sceneCanvas.addEventListener('pointerleave', () => {
  if (state.mode !== 'camera') { state.hover = -1; scene.setHighlight(state.locked); }
});

sceneCanvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  scene.zoom(Math.sign(e.deltaY) * 0.55);
}, { passive: false });

/* ---------------- panel ---------------- */
ui.rExplode.addEventListener('input', () => {
  const v = Number(ui.rExplode.value) / 100;
  state.manualUntil = performance.now() + 2500;
  scene.setExplode(v);
  ui.bExplode.classList.toggle('on', v > 0.5);
});

ui.rInt.addEventListener('input', () => {
  scene.setIntensity(Number(ui.rInt.value) / 100);
});

ui.bExplode.addEventListener('click', () => {
  const on = scene.explodeTarget < 0.5;
  state.manualUntil = performance.now() + 2500;
  scene.setExplode(on ? 1 : 0);
  ui.bExplode.classList.toggle('on', on);
});

ui.bSpin.addEventListener('click', () => {
  scene.spin = !scene.spin;
  ui.bSpin.classList.toggle('on', scene.spin);
});

ui.bReset.addEventListener('click', () => {
  scene.reset();
  state.locked = -1;
  setPartCard(-1);
  toast('View reset');
});

ui.bNext.addEventListener('click', () => loadModel(state.modelIndex + 1));

/* ---------------- toolbar ---------------- */
ui.tFeed.addEventListener('click', () => {
  state.feed = !state.feed;
  ui.tFeed.classList.toggle('on', state.feed);
  video.classList.toggle('on', state.feed && state.mode === 'camera');
});

ui.tSkel.addEventListener('click', () => {
  state.skeleton = !state.skeleton;
  ui.tSkel.classList.toggle('on', state.skeleton);
});

ui.tLabels.addEventListener('click', () => {
  state.labels = !state.labels;
  ui.tLabels.classList.toggle('on', state.labels);
});

ui.tFull.addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
});

/* ---------------- keyboard ---------------- */
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  if (e.code === 'Space') {
    e.preventDefault();
    ui.bExplode.click();
  } else if (e.key === 'ArrowRight') state.assembly ? nextStep() : loadModel(state.modelIndex + 1);
  else if (e.key === 'ArrowLeft') state.assembly ? prevStep() : loadModel(state.modelIndex - 1);
  else if (e.key === 'Escape' && state.assembly) exitAssembly();
  else if (e.key.toLowerCase() === 'h') ui.tHud.click();
  else if (e.key.toLowerCase() === 'v') ui.tMic.click();
  else if (e.key.toLowerCase() === 'a') ui.bAssemble.click();
  else if (e.key.toLowerCase() === 'r') { scene.reset(); setPartCard(-1); }
  else if (/^[1-5]$/.test(e.key)) loadModel(Number(e.key) - 1);
});

/* ---------------- resize ---------------- */
window.addEventListener('resize', () => {
  scene.resize();
});


/* ================================================================
   JARVIS: speech, commands, assembly guide, questions, scan, share
   ================================================================ */
const store = {
  get(key, dflt) { try { return JSON.parse(localStorage.getItem(key)) ?? dflt; } catch { return dflt; } },
  set(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* private mode: keep going */ } },
};
const prefs = store.get('holohand.prefs', {});
const notes = store.get('holohand.notes', {});
const savePrefs = () => store.set('holohand.prefs', prefs);
const currentModel = () => getModel(state.modelIndex);
const pickOne = (...a) => a[Math.floor(Math.random() * a.length)];
const round2 = (v) => Math.round(v * 100) / 100;

const hud = new Hud($('hud'));
hud.setOn(prefs.hud !== false);
ui.tHud.classList.toggle('on', hud.on);

const voice = new Voice({
  onState: (st) => syncVoiceUI(st),
  onHeard: (text, final) => showHeard(text, final),
  onWake: () => say('Yes, sir?'),
  onCommand: (text) => runCommand(text),
  onError: (msg) => { toast(msg, 4500); ui.jReply.textContent = msg; ui.jReply.className = 'reply live'; },
  onVoices: (list) => populateVoices(list),
});
voice.voiceName = prefs.voiceName || '';
for (const [key, st] of Object.entries(STYLES)) ui.jStyle.add(new Option(`Style: ${st.label}`, key));
ui.jStyle.value = STYLES[prefs.voiceStyle] ? prefs.voiceStyle : 'natural';
voice.setStyle(ui.jStyle.value);
ui.jStyle.addEventListener('change', () => {
  prefs.voiceStyle = ui.jStyle.value; savePrefs();
  voice.setStyle(ui.jStyle.value);
  ui.jTest.click();
});

function populateVoices(list) {
  ui.jVoice.innerHTML = '';
  ui.jVoice.add(new Option(list.length ? 'Auto (British male if available)' : 'No voices found on this device', ''));
  for (const v of list) ui.jVoice.add(new Option(`${v.name} (${v.lang})`, v.name));
  ui.jVoice.value = list.some((v) => v.name === prefs.voiceName) ? prefs.voiceName : '';
  ui.jVoice.disabled = !list.length;
}
populateVoices(voice.listVoices());

ui.jVoice.addEventListener('change', () => {
  prefs.voiceName = ui.jVoice.value; savePrefs();
  voice.setVoiceByName(ui.jVoice.value);
  ui.jTest.click();
});

ui.jTest.addEventListener('click', () => {
  voice.unlock();
  if (!voice.voiceOut) ui.tSpeak.click();   // Test voice implies you want to hear him
  say('Good day, sir. JARVIS voice check. All systems online.');
});

window.addEventListener('pointerdown', () => voice.unlock(), { once: true });
voice.voiceOut = prefs.voiceOut !== false;
ui.tSpeak.classList.toggle('on', voice.voiceOut);
if (!voiceSupport.listen) ui.tMic.title = 'Voice input needs Chrome, Edge or Safari. You can still type.';

function syncVoiceUI(st) {
  const label = { off: 'Standby', listening: 'Say “Jarvis”', awake: 'Listening', speaking: 'Speaking' }[st] || 'Standby';
  ui.jState.textContent = label;
  ui.tMic.classList.toggle('on', st === 'listening' || st === 'speaking');
  ui.tMic.classList.toggle('listening', st === 'listening');
  ui.tMic.classList.toggle('awake', st === 'awake');
}

/* ---------- subtitles and replies ---------- */
let subsTimer = 0;
function holdSubs(ms) {
  ui.subs.classList.add('show');
  clearTimeout(subsTimer);
  subsTimer = setTimeout(() => ui.subs.classList.remove('show'), ms);
}

function showHeard(text, final) {
  ui.subUser.textContent = text ? `› ${text}` : '';
  holdSubs(final ? 5000 : 3000);
}

function say(text, opts = {}) {
  if (!text) return;
  ui.jReply.textContent = text;
  ui.jReply.className = 'reply live';
  ui.subJarvis.textContent = text;
  holdSubs(Math.min(10000, 3000 + text.length * 55));
  voice.speak(text, opts);
}

/* ---------- toggles ---------- */
function flip(btn, current, want) {
  if (want === null || want === undefined) { btn.click(); return !current; }
  if (current !== want) btn.click();
  return want;
}

ui.tHud.addEventListener('click', () => {
  hud.setOn(!hud.on);
  ui.tHud.classList.toggle('on', hud.on);
  prefs.hud = hud.on; savePrefs();
  toast(hud.on ? 'HUD online' : 'HUD off');
});

ui.tSpeak.addEventListener('click', () => {
  voice.setVoiceOut(!voice.voiceOut);
  ui.tSpeak.classList.toggle('on', voice.voiceOut);
  prefs.voiceOut = voice.voiceOut; savePrefs();
  toast(voice.voiceOut ? 'JARVIS will speak' : 'JARVIS muted');
});

ui.tMic.addEventListener('click', () => {
  if (voice.wanted) { voice.stop(); toast('Microphone off'); return; }
  if (voice.start({ arm: true })) toast('Listening. Say a command, or “Jarvis” first.', 2600);
});

/* ---------- command execution ---------- */
const HELP_TEXT = 'I can explode or reassemble the model, walk you through the assembly, inspect parts, switch models, scan an object, take notes, share a link and answer questions. You can also teach me phrases: say, when I say movie time, say enjoy the show. Try: what does the arc reactor do?';

function commandContext() {
  return {
    assembling: !!state.assembly,
    parts: scene.parts.map((p) => p.name),
    models: MODELS.map((m) => ({ id: m.id, aliases: getAliases(m.id) })),
    selected: state.locked,
  };
}

async function runCommand(raw) {
  showHeard(raw, true);

  const taught = handleTeaching(raw);
  if (taught) { say(taught); return; }
  const phrase = matchCustom(raw, [...custom, ...DEFAULT_COMMANDS]);
  if (phrase) { await runCustom(phrase); return; }

  const cmd = parseCommand(raw, commandContext());
  const reply = await perform(cmd);
  if (reply) say(reply);
}

function selectPart(i) {
  state.locked = i;
  scene.setHighlight(i);
  setPartCard(i);
}

function setExplodeFromCommand(v) {
  if (state.assembly) exitAssembly();
  state.manualUntil = performance.now() + 6000;
  scene.setExplode(v);
  ui.bExplode.classList.toggle('on', v > 0.5);
}

async function perform(cmd) {
  const model = currentModel();
  switch (cmd.type) {
    case 'none': return null;
    case 'greet': {
      const h = new Date().getHours();
      return `${h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}, sir. The ${model.name} is on the table.`;
    }
    case 'thanks': return pickOne('Always a pleasure, sir.', 'Of course.', 'Happy to help.');
    case 'help': return HELP_TEXT;
    case 'powerup':
      if (!hud.on) ui.tHud.click();
      hud.powerUp();
      loadModel(0);
      return 'Suit up. All systems online.';
    case 'sleep': voice.stop(); return 'Standing by, sir. Press the mic when you need me.';
    case 'toggle': return doToggle(cmd);
    case 'status': {
      const n = engine.hands.length;
      const track = state.mode === 'camera' ? `camera tracking with ${n} hand${n === 1 ? '' : 's'}` : state.mode === 'mouse' ? 'mouse control' : 'no input';
      return `${model.name}, ${scene.parts.length} parts, ${Math.round(scene.explode * 100)} percent exploded. ${track}. HUD ${hud.on ? 'online' : 'off'}.`;
    }
    case 'scan': return runScan();
    case 'share': return copyShare();

    case 'note': {
      if (state.locked < 0) return 'Select a part first, sir, and I will attach the note to it.';
      notes[noteKey(state.locked)] = cmd.text.slice(0, 400);
      store.set('holohand.notes', notes);
      refreshNote();
      return `Noted on the ${scene.parts[state.locked].name}.`;
    }
    case 'note_clear': {
      if (state.locked < 0 || !notes[noteKey(state.locked)]) return 'There is no note on the selected part.';
      delete notes[noteKey(state.locked)];
      store.set('holohand.notes', notes);
      refreshNote();
      return 'Note cleared.';
    }

    case 'assembly_start': startAssembly(0); return null;
    case 'assembly_goto':
      if (cmd.step < 0 || cmd.step >= getAssembly(model).length) return `This model has ${getAssembly(model).length} steps, sir.`;
      startAssembly(cmd.step); return null;
    case 'assembly_play': startAssembly(0, { auto: true }); return null;
    case 'assembly_next': state.assembly ? nextStep() : startAssembly(0); return null;
    case 'assembly_prev': prevStep(); return null;
    case 'assembly_repeat': if (state.assembly) showStep(state.assembly.step); return null;
    case 'assembly_pause':
      if (state.assembly) { state.assembly.auto = false; clearTimeout(state.assembly.timer); voice.cancelSpeech(); syncAssemblyUI(); }
      return 'Paused.';
    case 'assembly_exit': exitAssembly(); return state.assembly === null ? 'Assembly guide closed.' : null;

    case 'explode':
      setExplodeFromCommand(cmd.amount);
      return cmd.amount >= 0.99 ? pickOne('Opening it up.', 'Exploding the view.') : `Exploded to ${Math.round(cmd.amount * 100)} percent.`;
    case 'collapse': setExplodeFromCommand(0); return pickOne('Reassembled.', 'Putting it back together.');
    case 'zoom': scene.zoom(cmd.dir * 1.6); return cmd.dir < 0 ? 'Zooming in.' : 'Zooming out.';
    case 'rotate': {
      const t = { left: [-0.9, 0], right: [0.9, 0], up: [0, -0.5], down: [0, 0.5], around: [Math.PI, 0] }[cmd.dir];
      if (t) scene.turn(t[0], t[1]);
      return cmd.dir === 'around' ? 'Here is the other side.' : `Rotating ${cmd.dir}.`;
    }
    case 'spin':
      scene.spin = cmd.on;
      ui.bSpin.classList.toggle('on', cmd.on);
      return cmd.on ? 'Auto-spin on.' : 'Holding position.';
    case 'reset': ui.bReset.click(); return 'View reset.';
    case 'deselect': selectPart(-1); return 'Selection cleared.';

    case 'model_next': loadModel(state.modelIndex + 1); return `Loading the ${currentModel().name}.`;
    case 'model_prev': loadModel(state.modelIndex - 1); return `Loading the ${currentModel().name}.`;
    case 'model_set': {
      const i = MODELS.findIndex((m) => m.id === cmd.id);
      if (i < 0) return null;
      loadModel(i);
      return `Pulling up the ${currentModel().name}.`;
    }

    case 'inspect': selectPart(cmd.part); return `Here is the ${scene.parts[cmd.part].name}.`;
    case 'describe': {
      selectPart(cmd.part);
      const part = scene.parts[cmd.part];
      return `${part.name}. ${part.description}`;
    }
    case 'ask': return askQuestion(cmd.question, cmd.part);
    default: return 'I did not catch a command in that, sir. Say help to hear what I can do.';
  }
}

function doToggle({ what, on }) {
  switch (what) {
    case 'hud': { const v = flip(ui.tHud, hud.on, on); return v ? 'HUD online.' : 'HUD off.'; }
    case 'labels': { const v = flip(ui.tLabels, state.labels, on); return v ? 'Labels on.' : 'Labels off.'; }
    case 'skeleton': { const v = flip(ui.tSkel, state.skeleton, on); return v ? 'Hand overlay on.' : 'Hand overlay off.'; }
    case 'feed': { const v = flip(ui.tFeed, state.feed, on); return v ? 'Camera background on.' : 'Camera background off.'; }
    case 'fullscreen': { flip(ui.tFull, !!document.fullscreenElement, on); return null; }
    case 'voice': {
      const want = on === null ? !voice.voiceOut : on;
      if (want !== voice.voiceOut) ui.tSpeak.click();
      return want ? 'Voice on.' : 'Voice muted.';
    }
    default: return null;
  }
}

/* ---------- questions for Claude ---------- */
async function askQuestion(question, partIdx) {
  const model = currentModel();
  const parts = scene.parts.map((p) => ({ name: p.name, description: p.description }));
  const selected = partIdx >= 0 ? parts[partIdx] : null;
  ui.jReply.textContent = 'Thinking…';
  ui.jReply.className = 'reply busy';

  try {
    const answer = await askClaude(question, { model: { name: model.name, subtitle: model.subtitle }, parts, selected, history: state.chat });
    if (!answer) throw Object.assign(new Error('empty'), { code: 'empty' });
    state.chat.push({ role: 'user', text: question }, { role: 'assistant', text: answer });
    state.chat = state.chat.slice(-6);
    return answer;
  } catch (err) {
    if (err.code === 'no_key' || err.code === 'offline') {
      toast(err.code === 'no_key' ? 'AI answers need an API key on the server (see README)' : 'AI server not reachable', 3500);
      return localAnswer(question, { parts, selected });
    }
    return friendlyError(err);
  }
}

/* ---------- scan: identify what the camera sees ---------- */
function captureFrame() {
  const scale = Math.min(1, 768 / video.videoWidth);
  const c = document.createElement('canvas');
  c.width = Math.round(video.videoWidth * scale);
  c.height = Math.round(video.videoHeight * scale);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}

async function runScan() {
  if (state.mode !== 'camera' || !video.videoWidth) return 'The scanner needs the camera, sir. Start the camera first.';
  if (state.scan && state.scan.phase === 'scanning') return null;
  state.scan = { phase: 'scanning', t0: performance.now(), label: '' };
  toast('Sending one camera frame to Claude…', 2600);
  try {
    const r = await scanImage(captureFrame(), MODELS.map((m) => ({ id: m.id, name: m.name })));
    state.scan = { phase: 'result', t0: performance.now(), label: r.label };
    const i = r.match ? MODELS.findIndex((m) => m.id === r.match) : -1;
    if (i >= 0) {
      setTimeout(() => loadModel(i), 1400);
      return `${r.comment || `I see ${r.label}.`} Pulling up the ${MODELS[i].name} schematic.`;
    }
    return r.comment || `I see ${r.label}, but I have no schematic for it.`;
  } catch (err) {
    state.scan = { phase: 'fail', t0: performance.now(), label: '' };
    return friendlyError(err);
  }
}

ui.bScan.addEventListener('click', async () => { const r = await runScan(); if (r) say(r); });

/* ---------- assembly guide ---------- */
function startAssembly(from = 0, { auto = false } = {}) {
  const steps = getAssembly(currentModel());
  if (!steps.length) return;
  exitAssembly();
  state.assembly = { steps, step: from, auto, timer: 0, token: 0 };
  scene.setExplode(0);
  state.manualUntil = 0;
  ui.bExplode.classList.remove('on');
  ui.assembly.hidden = false;
  ui.bAssemble.classList.add('on');
  showStep(from);
}

function showStep(n) {
  const a = state.assembly;
  if (!a) return;
  a.step = Math.max(0, Math.min(a.steps.length - 1, n));
  const step = a.steps[a.step];
  scene.setAssembly(scene.parts.map((_, i) => {
    const k = a.steps.findIndex((s) => s.parts.includes(i));
    return k < a.step ? 'done' : k === a.step ? 'current' : 'todo';
  }));
  selectPart(step.parts[0]);
  syncAssemblyUI();

  const token = ++a.token;
  clearTimeout(a.timer);
  say(step.text, {
    onend: () => {
      if (state.assembly !== a || !a.auto || a.token !== token) return;
      a.timer = setTimeout(() => { if (state.assembly === a && a.auto) nextStep({ auto: true }); }, 900);
    },
  });
}

function syncAssemblyUI() {
  const a = state.assembly;
  if (!a) return;
  const step = a.steps[a.step];
  ui.aCount.textContent = `${a.step + 1} / ${a.steps.length}`;
  ui.aTitle.textContent = step.title;
  ui.aText.textContent = step.text;
  ui.aFill.style.width = `${((a.step + 1) / a.steps.length) * 100}%`;
  ui.aPrev.disabled = a.step === 0;
  ui.aNext.textContent = a.step === a.steps.length - 1 ? 'Finish' : 'Next';
  ui.aPlay.textContent = a.auto ? 'Pause' : 'Play';
  ui.aPlay.classList.toggle('on', a.auto);
}

function nextStep({ auto = false } = {}) {
  const a = state.assembly;
  if (!a) return;
  if (!auto) { a.auto = false; clearTimeout(a.timer); }
  if (a.step >= a.steps.length - 1) {
    exitAssembly();
    say('Assembly complete. Every part is in place, sir.');
  } else {
    showStep(a.step + 1);
  }
}

function prevStep() {
  const a = state.assembly;
  if (!a) return;
  a.auto = false;
  showStep(a.step - 1);
}

function exitAssembly() {
  const a = state.assembly;
  if (!a) return;
  clearTimeout(a.timer);
  a.auto = false;
  state.assembly = null;
  scene.setAssembly(null);
  ui.assembly.hidden = true;
  ui.bAssemble.classList.remove('on');
  voice.cancelSpeech();
}

ui.aNext.addEventListener('click', () => nextStep());
ui.aPrev.addEventListener('click', prevStep);
ui.aExit.addEventListener('click', exitAssembly);
ui.aPlay.addEventListener('click', () => {
  const a = state.assembly;
  if (!a) return;
  a.auto = !a.auto;
  if (a.auto) showStep(a.step);
  else { clearTimeout(a.timer); voice.cancelSpeech(); syncAssemblyUI(); }
});
ui.bAssemble.addEventListener('click', () => (state.assembly ? exitAssembly() : startAssembly(0)));

/* ---------- notes and sharing ---------- */
const noteKey = (i) => `${currentModel().id}:${scene.parts[i].name}`;

function refreshNote() {
  const i = state.noteFor;
  const part = i >= 0 ? scene.parts[i] : null;
  ui.nText.disabled = !part;
  ui.nText.value = part ? notes[noteKey(i)] || '' : '';
  ui.nText.placeholder = part ? `Note on the ${part.name}` : 'Select a part, then jot a note';
  const shared = part ? state.shared[part.name] : '';
  ui.nShared.hidden = !shared;
  ui.nShared.textContent = shared ? `Shared note: ${shared}` : '';
}

ui.nText.addEventListener('input', () => {
  const i = state.noteFor;
  if (i < 0) return;
  if (ui.nText.value.trim()) notes[noteKey(i)] = ui.nText.value; else delete notes[noteKey(i)];
  store.set('holohand.notes', notes);
});

async function copyShare() {
  const model = currentModel();
  const mine = {};
  scene.parts.forEach((p, i) => { const n = notes[noteKey(i)]; if (n && n.trim()) mine[p.name] = n.trim(); });
  const view = {
    m: model.id,
    e: round2(scene.explodeTarget),
    ry: round2(scene.group.rotation.y),
    rx: round2(scene.group.rotation.x),
    d: round2(scene.distTarget / (scene.baseDist || 1)),
    p: state.locked,
    n: mine,
  };
  const link = `${location.origin}${location.pathname}#v=${encodeShare(view)}`;
  history.replaceState(null, '', link);
  try {
    await navigator.clipboard.writeText(link);
  } catch {
    const t = document.createElement('textarea');
    t.value = link; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); } catch { /* the link is in the address bar */ }
    t.remove();
  }
  toast('Link copied');
  return 'Link copied. It holds this view and your notes on it.';
}

ui.bShare.addEventListener('click', async () => { const r = await copyShare(); if (r) say(r); });

function applyShare() {
  const payload = payloadFromHash(location.hash);
  if (!payload) return false;
  const v = decodeShare(payload, { modelIds: MODELS.map((m) => m.id) });
  if (!v) return false;
  loadModel(MODELS.findIndex((m) => m.id === v.m));
  scene.explode = v.e; scene.setExplode(v.e);
  scene.group.rotation.y = v.ry; scene.group.rotation.x = v.rx;
  scene.spin = false; ui.bSpin.classList.remove('on');
  const d = (scene.baseDist || 7.6) * v.d;
  scene.dist = scene.distTarget = scene.camera.position.z = d;
  ui.bExplode.classList.toggle('on', v.e > 0.5);
  state.shared = v.n;
  selectPart(v.p >= 0 && v.p < scene.parts.length ? v.p : -1);
  toast(Object.keys(v.n).length ? 'Shared view loaded, with notes' : 'Shared view loaded', 2600);
  return true;
}
window.addEventListener('hashchange', applyShare);

/* ---------- jarvis panel ---------- */
ui.jForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const v = ui.jInput.value.trim();
  if (!v) return;
  ui.jInput.value = '';
  runCommand(v);
});

/* ---------- taught phrases ---------- */
let custom = sanitizeCustom(store.get('holohand.custom', []));
const saveCustom = () => store.set('holohand.custom', custom);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function describeCustom(c) {
  const bits = [];
  if (c.reply) bits.push(`says “${c.reply}”`);
  if (c.run.length) bits.push(`does ${c.run.join(', ')}`);
  return bits.join(' and ');
}

function renderCustom() {
  ui.cCount.textContent = custom.length ? String(custom.length) : '';
  ui.cList.replaceChildren(...custom.map((c, i) => {
    const li = document.createElement('li');
    const text = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = c.triggers[0];
    text.append(b, describeCustom(c));
    const del = document.createElement('button');
    del.textContent = '×';
    del.title = 'Forget this phrase';
    del.setAttribute('aria-label', `Forget ${c.triggers[0]}`);
    del.addEventListener('click', () => { custom.splice(i, 1); saveCustom(); renderCustom(); });
    li.append(text, del);
    return li;
  }));
}

function addCustom(trigger, reply, run) {
  const [entry] = sanitizeCustom([{ triggers: [trigger], reply, run }]);
  if (!entry) return null;
  custom = custom.filter((c) => !c.triggers.some((t) => t.toLowerCase() === entry.triggers[0].toLowerCase()));
  custom.push(entry);
  saveCustom();
  renderCustom();
  return entry;
}

/** "when I say X, say Y" / "forget X" / "what have I taught you" */
function handleTeaching(raw) {
  const t = parseTeach(raw);
  if (!t) return null;
  if (t.kind === 'teach') {
    const e = addCustom(t.trigger, t.reply, t.run);
    return e ? `Learned. When you say “${e.triggers[0]}”, I will ${describeCustom(e)}.` : 'I could not make sense of that phrase, sir.';
  }
  if (t.kind === 'forget') {
    const before = custom.length;
    custom = custom.filter((c) => !c.triggers.some((x) => x.toLowerCase() === t.trigger.toLowerCase()));
    saveCustom(); renderCustom();
    return custom.length < before ? `Forgotten: ${t.trigger}.` : `I have no taught phrase called ${t.trigger}.`;
  }
  if (!custom.length) return 'You have not taught me any phrases yet, sir.';
  return `You have taught me ${custom.length}: ${custom.map((c) => c.triggers[0]).join(', ')}.`;
}

async function runCustom(cmd) {
  const reply = fillReply(cmd.reply, {
    time: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    date: new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }),
    model: currentModel().name,
    part: state.locked >= 0 ? scene.parts[state.locked].name : '',
  });
  if (reply) say(reply);
  for (const step of (cmd.run || []).slice(0, 12)) {
    const wait = /^wait (\d{3,4})$/i.exec(step.trim());
    if (wait) { await sleep(Math.min(8000, Number(wait[1]))); continue; }
    await perform(parseCommand(step, commandContext()));   // actions run quietly; the phrase's own reply is what is spoken
    await sleep(500);
  }
}

ui.cAdd.addEventListener('click', () => {
  const run = ui.cRun.value.split(/\s*(?:,|\bthen\b|\band\b)\s*/i).map((x) => x.trim()).filter(Boolean);
  const e = addCustom(ui.cTrigger.value, ui.cReply.value, run);
  if (!e) { toast('Add a phrase of at least 3 letters, and a reply or an action', 3200); return; }
  ui.cTrigger.value = ui.cReply.value = ui.cRun.value = '';
  toast(`Learned “${e.triggers[0]}”`);
});
renderCustom();

/* ---------- HUD feed ---------- */
function lockInfo() {
  const i = state.hover >= 0 ? state.hover : state.locked;
  if (i < 0) return null;
  const part = scene.parts[i];
  if (scene.assembling && part.asm === 'todo') return null;
  const s = scene.labelPoint(part, i === state.hover ? state.hoverAnchor : -1);
  if (!s.visible) return null;
  return { x: s.x, y: s.y, name: part.name, color: part.color, index: i, total: scene.parts.length };
}

function drawHud(now) {
  if (state.scan && state.scan.phase !== 'scanning' && now - state.scan.t0 > 4500) state.scan = null;
  const a = state.assembly;
  const deg = 180 / Math.PI;
  hud.draw(now, {
    x0: scene.offsetX || 0, w: scene.w, h: scene.h,
    heading: scene.group.rotation.y * deg,
    pitch: scene.group.rotation.x * deg,
    explode: scene.explode,
    model: currentModel().name,
    parts: scene.parts.length,
    tracking: state.mode === 'camera' ? `CAM ${engine.hands.length}H` : state.mode === 'mouse' ? 'MOUSE' : 'OFF',
    voice: { state: voice.state, heardAt: voice.heardAt },
    assembly: a ? { step: a.step, total: a.steps.length, done: a.step + 1 } : null,
    lock: lockInfo(),
    scan: state.scan,
  });
}


/* ---------------- go ---------------- */
loadModel(0);
applyShare();
scene.setIntensity(Number(ui.rInt.value) / 100);
ui.rExplode.style.setProperty('--fill', '0%');
requestAnimationFrame(frame);

// A camera already granted for this origin starts without the gate.
if (navigator.permissions && navigator.permissions.query) {
  navigator.permissions.query({ name: 'camera' })
    .then((p) => { if (p.state === 'granted') startCamera(); })
    .catch(() => {});
}
