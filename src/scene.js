import * as THREE from 'three';

/* Every particle is placed in the vertex shader: base position, an explode
   direction, and a random vector that only shows up mid-transition so the
   model scatters while it opens instead of sliding as rigid blocks. */

const VERT = /* glsl */ `
precision highp float;
uniform float uExplode;
uniform float uIntensity;
uniform float uSize;
uniform float uPixel;
uniform float uHighlight;
uniform float uDist;
uniform vec3  uOffset;
uniform float uFly;
attribute vec3 aBase;
attribute vec3 aDir;
attribute vec3 aRand;
varying float vGlow;
varying float vY;
void main(){
  float e = uExplode * uIntensity;
  float fly = clamp(uFly, 0.0, 1.0);
  float mid = sin(uExplode * 3.14159265) + sin(fly * 3.14159265);
  vec3 p = aBase + aDir * (e + uFly * 1.1) * uDist + aRand * mid * 0.16;
  vY = aBase.y;
  p += uOffset;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float d = max(0.05, -mv.z);
  gl_PointSize = uSize * uPixel * (20.0 / d) * (1.0 + uHighlight * 0.45);
  gl_Position = projectionMatrix * mv;
  vGlow = 0.85 + 0.25 * uHighlight;
}
`;

const FRAG = /* glsl */ `
precision highp float;
uniform vec3  uColor;
uniform float uHighlight;
uniform float uFade;
uniform float uRevealY;
varying float vGlow;
varying float vY;
void main(){
  if (vY > uRevealY) discard;
  float band = 1.0 - smoothstep(0.0, 0.28, uRevealY - vY);
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  if (r > 1.0) discard;
  float a = pow(1.0 - r, 1.25);
  vec3 c = uColor + vec3(0.5, 0.42, 0.3) * uHighlight + vec3(0.1, 0.65, 0.95) * band;
  gl_FragColor = vec4(c * vGlow, a * uFade * (1.0 + band));
}
`;

export class HoloScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    this.camera.position.set(0, 0, 7.6);
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.parts = [];
    this.explode = 0;
    this.explodeTarget = 0;
    this.intensity = 1;
    this.spin = true;
    this.rotVel = new THREE.Vector2();
    this.tilt = 0;
    this.tiltTarget = 0;
    this.dist = 7.6;
    this.distTarget = 7.6;
    this.highlight = -1;
    this.grabbed = -1;
    this.assembling = false;
    this.reveal = 1;
    this.w = 1;
    this.h = 1;
    this._p = new THREE.Vector3();
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    // on narrow screens the control panel docks at the bottom, so the stage
    // only gets the space above it
    const panelH = w <= 860 ? Math.min(h * 0.46, 430) : 0;
    const panelW = w > 860 ? 322 : 0;
    const stageH = Math.max(240, h - panelH);
    const stageW = Math.max(280, w - panelW);
    this.w = stageW; this.h = stageH;
    this.offsetX = panelW;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // the 3D stage starts beside the panel so the model is never hidden behind it
    this.canvas.style.left = panelW + 'px';
    this.canvas.style.width = stageW + 'px';
    this.canvas.style.height = stageH + 'px';
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(stageW, stageH, false);
    this.camera.aspect = stageW / stageH;
    this.camera.updateProjectionMatrix();
    this.pixel = (stageH * dpr) / 900;
    if (this.radius) this.fit();
  }

  /** pull the camera back until the model (and its exploded spread) fits */
  fit() {
    const vFov = (this.camera.fov * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
    const need = (this.radius + (this.explodeDist || 1.6)) * 1.12;
    const dist = need / Math.tan(Math.min(vFov, hFov) / 2);
    this.baseDist = Math.min(26, Math.max(4.6, dist));
    this.dist = this.baseDist;
    this.distTarget = this.baseDist;
    this.camera.position.z = this.baseDist;
  }

  load(model) {
    for (const p of this.parts) {
      this.group.remove(p.points);
      p.points.geometry.dispose();
      p.points.material.dispose();
    }
    this.parts = [];
    this.group.rotation.set(0, 0, 0);
    this.explode = this.explodeTarget = 0;
    this.highlight = -1;
    this.grabbed = -1;
    this.assembling = false;

    model.parts.forEach((part, idx) => {
      let total = 0;
      for (const inst of part.instances) total += inst.cloud.length / 3;

      const aBase = new Float32Array(total * 3);
      const aDir = new Float32Array(total * 3);
      const aRand = new Float32Array(total * 3);
      const centroid = new THREE.Vector3();
      const dir = new THREE.Vector3();
      let o = 0;

      for (const inst of part.instances) {
        const c = inst.cloud;
        const d = inst.dir;
        const nPts = c.length / 3;
        for (let i = 0; i < c.length; i += 3) {
          aBase[o] = c[i]; aBase[o + 1] = c[i + 1]; aBase[o + 2] = c[i + 2];
          aDir[o] = d[0]; aDir[o + 1] = d[1]; aDir[o + 2] = d[2];
          aRand[o] = Math.random() - 0.5;
          aRand[o + 1] = Math.random() - 0.5;
          aRand[o + 2] = Math.random() - 0.5;
          centroid.x += c[i]; centroid.y += c[i + 1]; centroid.z += c[i + 2];
          o += 3;
        }
        dir.x += d[0] * nPts; dir.y += d[1] * nPts; dir.z += d[2] * nPts;
      }
      centroid.divideScalar(total);
      dir.divideScalar(total).normalize();

      // one anchor per instance, so a left/right pair can be picked from either side
      const anchors = part.instances.map((inst) => {
        const c = inst.cloud, k = c.length / 3, v = new THREE.Vector3();
        for (let i = 0; i < c.length; i += 3) { v.x += c[i]; v.y += c[i + 1]; v.z += c[i + 2]; }
        return { centroid: v.divideScalar(k), dir: new THREE.Vector3(...inst.dir) };
      });

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(aBase, 3)); // needed for frustum culling maths
      geo.setAttribute('aBase', new THREE.BufferAttribute(aBase, 3));
      geo.setAttribute('aDir', new THREE.BufferAttribute(aDir, 3));
      geo.setAttribute('aRand', new THREE.BufferAttribute(aRand, 3));
      geo.boundingSphere = new THREE.Sphere(centroid.clone(), 3.2);

      const uniforms = {
        uExplode: { value: 0 },
        uIntensity: { value: this.intensity },
        uSize: { value: total > 4000 ? 1.3 : 1.55 },
        uPixel: { value: this.pixel },
        uHighlight: { value: 0 },
        uDist: { value: 1.6 },
        uOffset: { value: new THREE.Vector3() },
        uColor: { value: new THREE.Color(part.color) },
        uFade: { value: 1 },
        uFly: { value: 0 },
        uRevealY: { value: 1e3 },
      };

      const mat = new THREE.ShaderMaterial({
        uniforms, vertexShader: VERT, fragmentShader: FRAG,
        transparent: true, depthWrite: false, depthTest: false,
        blending: THREE.AdditiveBlending,
      });

      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      points.renderOrder = 10 + idx;
      this.group.add(points);

      this.parts.push({
        points, uniforms, centroid, dir,
        name: part.name, description: part.description, color: part.color,
        anchors,
        fly: 0, flyTarget: 0, fade: 1, fadeTarget: 1, asm: null,
        offset: new THREE.Vector3(), offsetTarget: new THREE.Vector3(),
      });
    });

    this.parts.forEach((p) => { p.uniforms.uPixel.value = this.pixel; });

    let radius = 1;
    for (const p of this.parts) {
      const pos = p.points.geometry.getAttribute('aBase').array;
      for (let i = 0; i < pos.length; i += 3) {
        const d = pos[i] * pos[i] + pos[i + 1] * pos[i + 1] + pos[i + 2] * pos[i + 2];
        if (d > radius * radius) radius = Math.sqrt(d);
      }
    }
    this.radius = radius;

    // scan-in: particles appear bottom to top behind a bright band
    let yMin = Infinity, yMax = -Infinity;
    for (const p of this.parts) {
      const pos = p.points.geometry.getAttribute('aBase').array;
      for (let i = 1; i < pos.length; i += 3) { if (pos[i] < yMin) yMin = pos[i]; if (pos[i] > yMax) yMax = pos[i]; }
    }
    this.yMin = yMin; this.yMax = yMax;
    const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.reveal = calm ? 1 : 0;
    if (!calm) for (const p of this.parts) p.uniforms.uRevealY.value = yMin - 0.1;
    // parts travel further on big models, so the spread looks the same either way
    this.explodeDist = Math.min(1.95, Math.max(0.85, radius * 0.6));
    for (const p of this.parts) p.uniforms.uDist.value = this.explodeDist;
    this.fit();
  }

  setExplode(v) { this.explodeTarget = THREE.MathUtils.clamp(v, 0, 1); }
  setIntensity(v) { this.intensity = v; for (const p of this.parts) p.uniforms.uIntensity.value = v; }
  rotateBy(dx, dy) { this.rotVel.x += dy * 0.55; this.rotVel.y += dx * 0.55; }
  setTilt(t) { this.tiltTarget = THREE.MathUtils.clamp(t, -0.6, 0.6); }
  zoom(delta) {
    const base = this.baseDist || 7.6;
    this.distTarget = THREE.MathUtils.clamp(this.distTarget + delta, base * 0.55, base * 1.6);
  }

  reset() {
    this.group.rotation.set(0, 0, 0);
    this.rotVel.set(0, 0);
    this.tilt = this.tiltTarget = 0;
    this.distTarget = this.baseDist || 7.6;
    this.grabbed = -1;
    this.highlight = -1;
    for (const p of this.parts) { p.offset.set(0, 0, 0); p.offsetTarget.set(0, 0, 0); }
    this.update(0.016);
  }

  setHighlight(i) {
    if (this.highlight === i) return;
    this.highlight = i;
    this.parts.forEach((p, idx) => { p.uniforms.uHighlight.value = idx === i ? 1 : 0; });
  }

  grab(i) {
    this.grabbed = i;
    this.setHighlight(i);
    if (i >= 0) this.parts[i].offsetTarget.set(0, 0, 0);
  }

  release() {
    if (this.grabbed >= 0) this.parts[this.grabbed].offsetTarget.set(0, 0, 0);
    this.grabbed = -1;
  }

  /** move a grabbed part by a screen-space delta, converted to model space */
  dragBy(dxPx, dyPx) {
    const i = this.grabbed;
    if (i < 0) return;
    const part = this.parts[i];
    const world = this.projectWorld(part);
    const perPx = (2 * world.depth * Math.tan((this.camera.fov * Math.PI) / 360)) / this.h;
    const v = this._p.set(dxPx * perPx, -dyPx * perPx, 0);
    v.applyQuaternion(this.camera.quaternion);
    v.applyQuaternion(this.group.quaternion.clone().invert());
    part.offsetTarget.add(v);
  }

  /** states: 'done' | 'current' | 'todo' per part, or null to leave assembly mode */
  setAssembly(states) {
    this.assembling = !!states;
    this.parts.forEach((p, i) => {
      const next = states ? states[i] : 'done';
      const prev = p.asm;
      p.asm = states ? next : null;
      if (next === 'current') {
        if (prev !== 'current') p.fly = 1;
        p.flyTarget = 0; p.fadeTarget = 1;
      } else if (next === 'todo') {
        p.flyTarget = 0; p.fadeTarget = 0.06;
      } else {
        p.flyTarget = 0; p.fadeTarget = 1;
        if (!states) p.fly = 0;
      }
    });
  }

  /** world position of a part (or one of its anchors) at the current explode amount */
  projectWorld(part, anchor = null) {
    const c = anchor ? anchor.centroid : part.centroid;
    const d = anchor ? anchor.dir : part.dir;
    const p = new THREE.Vector3().copy(c);
    p.addScaledVector(d, (this.explode * this.intensity + part.fly * 1.1) * (this.explodeDist || 1.6));
    p.add(part.offset);
    this.group.localToWorld(p);
    const depth = this.camera.position.distanceTo(p);
    return { point: p, depth };
  }

  project(part, anchor = null) {
    const { point } = this.projectWorld(part, anchor);
    const v = point.project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * this.w,
      y: (-v.y * 0.5 + 0.5) * this.h,
      z: v.z,
      visible: v.z < 1 && v.z > -1,
    };
  }

  /** where to hang a label or lock-on: pairs use their right-hand anchor on screen */
  labelPoint(part, preferAnchor = -1) {
    if (part.anchors.length < 2) return this.project(part);
    if (preferAnchor >= 0 && part.anchors[preferAnchor]) return this.project(part, part.anchors[preferAnchor]);
    let best = null;
    for (const a of part.anchors) {
      const s = this.project(part, a);
      if (!best || s.x > best.x) best = s;
    }
    return best;
  }

  pick(x, y, maxPx = 120) {
    let best = -1, bestD = maxPx;
    this.pickAnchor = -1;
    for (let i = 0; i < this.parts.length; i++) {
      const part = this.parts[i];
      if (this.assembling && part.asm === 'todo') continue;
      const list = part.anchors.length > 1 ? part.anchors : [null];
      list.forEach((a, k) => {
        const s = this.project(part, a);
        if (!s.visible) return;
        const d = Math.hypot(s.x - x, s.y - y);
        if (d < bestD) { bestD = d; best = i; this.pickAnchor = a ? k : -1; }
      });
    }
    return best;
  }

  /** an impulse that turns the model by about `y` / `x` radians */
  turn(y, x = 0) { this.rotVel.y += y * 4.5; this.rotVel.x += x * 4.5; }

  update(dt) {
    const k = Math.min(1, dt * 7);
    this.explode += (this.explodeTarget - this.explode) * Math.min(1, dt * 5.5);
    this.dist += (this.distTarget - this.dist) * Math.min(1, dt * 5);
    this.tilt += (this.tiltTarget - this.tilt) * Math.min(1, dt * 6);

    if (this.spin && this.grabbed < 0) this.group.rotation.y += dt * 0.1;
    this.group.rotation.y += this.rotVel.y * dt;
    this.group.rotation.x += this.rotVel.x * dt;
    this.group.rotation.x = THREE.MathUtils.clamp(this.group.rotation.x, -1.1, 1.1);
    this.rotVel.multiplyScalar(1 - Math.min(1, dt * 4.5));
    this.group.rotation.z += (this.tilt - this.group.rotation.z) * k;

    this.camera.position.z += (this.dist - this.camera.position.z) * Math.min(1, dt * 5);

    if (this.reveal < 1) {
      this.reveal = Math.min(1, this.reveal + dt * 0.55);
      const t = 1 - Math.pow(1 - this.reveal, 3);
      const y = this.reveal >= 1 ? 1e3 : this.yMin - 0.1 + (this.yMax - this.yMin + 0.45) * t;
      for (const p of this.parts) p.uniforms.uRevealY.value = y;
    }

    for (const p of this.parts) {
      p.fly += (p.flyTarget - p.fly) * Math.min(1, dt * 2.2);
      if (Math.abs(p.fly) < 0.002) p.fly = 0;
      p.fade += (p.fadeTarget - p.fade) * Math.min(1, dt * 5);
      p.uniforms.uFly.value = p.fly;
      p.uniforms.uFade.value = p.fade;
      p.uniforms.uExplode.value = this.explode;
      p.uniforms.uPixel.value = this.pixel;
      p.offset.lerp(p.offsetTarget, Math.min(1, dt * 9));
      p.uniforms.uOffset.value.copy(p.offset);
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
