/* The heads-up display: its own canvas between the 3D scene and the hand overlay.
   Everything is drawn in "stage" coordinates (the area right of the control
   panel), the same space Scene.project() returns, so brackets line up with parts.

   All numbers shown are real: heading and pitch come from the model rotation,
   assembly is the share of parts in place, FPS is measured. */

const CY = '111,216,255';   // HUD cyan
const GOLD = '231,196,137';
const WHITE = '235,248,255';
const ALERT = '255,150,80';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const TAU = Math.PI * 2;
const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const pad2 = (n) => String(n).padStart(2, '0');

export class Hud {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.on = true;
    this.fps = 60;
    this.last = 0;
    this.bootAt = 0;
    this.lockKey = '';
    this.lockAt = 0;
    this.calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  setOn(on) {
    this.on = on;
    this.canvas.style.display = on ? 'block' : 'none';
    if (on) this.powerUp();
  }

  powerUp() { this.bootAt = performance.now(); }

  _size() {
    const w = window.innerWidth, h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { W: w, H: h };
  }

  /**
   * s = { x0, w, h, heading, pitch, explode, zoom, model, parts, tracking, hands,
   *       voice:{state, heardAt}, assembly:{step,total,done}|null,
   *       lock:{x,y,name,color,index,total}|null, scan:{phase,t0,label}|null }
   */
  draw(now, s) {
    const dt = this.last ? now - this.last : 16;
    this.last = now;
    this.fps += (Math.min(120, 1000 / Math.max(1, dt)) - this.fps) * 0.05;

    const { W, H } = this._size();
    const ctx = this.ctx;
    ctx.clearRect(0, 0, W, H);
    if (!this.on) return;

    const boot = this.calm ? 1 : Math.min(1, (now - this.bootAt) / 1500);
    const a = Math.min(1, boot * 1.6);
    const t = this.calm ? 0 : now / 1000;

    ctx.save();
    ctx.translate(s.x0, 0);
    ctx.lineCap = 'round';
    ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '1px';

    const cx = s.w / 2, cy = s.h / 2;

    this._reticle(ctx, cx, cy, s, t, a);
    this._corners(ctx, s.w, s.h, boot);
    this._compass(ctx, cx, s, a);
    this._ladder(ctx, s, a);
    this._telemetry(ctx, s, a);
    this._voice(ctx, cx, s, now, a);
    if (s.assembly) this._assembly(ctx, s, a);
    if (s.lock) this._lock(ctx, s, now);
    if (s.scan) this._scan(ctx, cx, cy, s, now);
    if (boot < 1) this._boot(ctx, cx, cy, boot);

    ctx.restore();
  }

  /* ---------- pieces ---------- */

  _reticle(ctx, cx, cy, s, t, a) {
    const R = Math.min(300, Math.min(s.w, s.h) * 0.4);
    const speaking = s.voice.state === 'speaking';
    const pulse = speaking ? 1 + Math.sin(t * 9) * 0.012 : 1;

    ctx.lineWidth = 1;
    ctx.strokeStyle = `rgba(${CY},${0.22 * a})`;
    ctx.setLineDash([2, 9]);
    ctx.beginPath();
    ctx.arc(cx, cy, R * pulse, t * 0.12, t * 0.12 + TAU);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = `rgba(${CY},${0.34 * a})`;
    ctx.lineWidth = 1.6;
    for (let k = 0; k < 4; k++) {
      const st = -t * 0.18 + (k * TAU) / 4;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.86, st, st + 0.8);
      ctx.stroke();
    }

    ctx.lineWidth = 1;
    ctx.strokeStyle = `rgba(${CY},${0.2 * a})`;
    for (let k = 0; k < 72; k++) {
      const ang = (k / 72) * TAU + t * 0.05;
      const long = k % 6 === 0;
      const r1 = R * 1.06, r2 = r1 + (long ? 9 : 4);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
      ctx.stroke();
    }

    // cross ticks at the four compass points
    ctx.strokeStyle = `rgba(${CY},${0.5 * a})`;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * (R * 0.7), cy + dy * (R * 0.7));
      ctx.lineTo(cx + dx * (R * 0.7 + 14), cy + dy * (R * 0.7 + 14));
      ctx.stroke();
    }
  }

  _corners(ctx, w, h, boot) {
    const m = 20, L = 38 * ease(boot);
    ctx.strokeStyle = `rgba(${CY},.7)`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(m, m + L); ctx.lineTo(m, m); ctx.lineTo(m + L, m);
    ctx.moveTo(w - m - L, m); ctx.lineTo(w - m, m); ctx.lineTo(w - m, m + L);
    ctx.moveTo(m, h - m - L); ctx.lineTo(m, h - m); ctx.lineTo(m + L, h - m);
    ctx.moveTo(w - m - L, h - m); ctx.lineTo(w - m, h - m); ctx.lineTo(w - m, h - m - L);
    ctx.stroke();
    ctx.strokeStyle = `rgba(${CY},.28)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(m + 8, m + 8); ctx.lineTo(m + 8 + L * 0.4, m + 8);
    ctx.moveTo(w - m - 8, h - m - 8); ctx.lineTo(w - m - 8 - L * 0.4, h - m - 8);
    ctx.stroke();
  }

  _compass(ctx, cx, s, a) {
    const width = Math.min(520, s.w * 0.5), ppd = 3.2, y = 34;
    const half = width / 2, range = half / ppd;
    const hdg = ((s.heading % 360) + 360) % 360;
    const names = { 0: 'FWD', 90: 'STBD', 180: 'AFT', 270: 'PORT' };

    ctx.font = `9px ${MONO}`;
    ctx.textAlign = 'center';
    for (let d = Math.ceil((hdg - range) / 5) * 5; d <= hdg + range; d += 5) {
      const x = cx + (d - hdg) * ppd;
      const edge = 1 - Math.abs(x - cx) / half;
      const deg = ((d % 360) + 360) % 360;
      const major = deg % 30 === 0;
      ctx.strokeStyle = `rgba(${CY},${edge * (major ? 0.75 : 0.35) * a})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y - (major ? 7 : 3));
      ctx.lineTo(x, y + (major ? 7 : 3));
      ctx.stroke();
      if (major) {
        ctx.fillStyle = `rgba(${WHITE},${edge * 0.8 * a})`;
        ctx.fillText(names[deg] || String(deg), x, y + 19);
      }
    }
    ctx.fillStyle = `rgba(${GOLD},${a})`;
    ctx.beginPath();
    ctx.moveTo(cx, y - 11); ctx.lineTo(cx - 5, y - 19); ctx.lineTo(cx + 5, y - 19);
    ctx.closePath();
    ctx.fill();
    ctx.textAlign = 'left';
  }

  _ladder(ctx, s, a) {
    const x = s.w - 54, cy = s.h / 2, span = Math.min(220, s.h * 0.3), ppd = 2.2;
    ctx.font = `9px ${MONO}`;
    ctx.textAlign = 'right';
    for (let d = -60; d <= 60; d += 5) {
      const y = cy - (d - s.pitch) * ppd;
      const edge = 1 - Math.abs(y - cy) / span;
      if (edge <= 0) continue;
      const major = d % 15 === 0;
      ctx.strokeStyle = `rgba(${CY},${edge * (major ? 0.7 : 0.3) * a})`;
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x + (major ? 14 : 7), y);
      ctx.stroke();
      if (major) { ctx.fillStyle = `rgba(${WHITE},${edge * 0.7 * a})`; ctx.fillText(String(d), x - 6, y); }
    }
    ctx.fillStyle = `rgba(${GOLD},${a})`;
    ctx.beginPath();
    ctx.moveTo(x + 18, cy); ctx.lineTo(x + 27, cy - 5); ctx.lineTo(x + 27, cy + 5);
    ctx.closePath();
    ctx.fill();

    // explode gauge on the left edge
    const gx = 22, gh = Math.min(180, s.h * 0.28), gy = cy - gh / 2;
    ctx.strokeStyle = `rgba(${CY},${0.3 * a})`;
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx, gy + gh); ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      ctx.beginPath();
      ctx.moveTo(gx, gy + (gh * i) / 10);
      ctx.lineTo(gx + (i % 5 === 0 ? 10 : 5), gy + (gh * i) / 10);
      ctx.stroke();
    }
    const fill = gh * s.explode;
    ctx.fillStyle = `rgba(${CY},${0.85 * a})`;
    ctx.fillRect(gx - 2, gy + gh - fill, 3, fill);
    ctx.textAlign = 'left';
    ctx.fillStyle = `rgba(${WHITE},${0.75 * a})`;
    ctx.fillText(`EXP ${pad2(Math.round(s.explode * 100))}%`, gx + 14, gy + gh + 14);
  }

  _telemetry(ctx, s, a) {
    const cohesion = s.assembly ? s.assembly.done / Math.max(1, s.assembly.total) : 1 - s.explode;
    const voice = { off: 'OFF', listening: 'LISTENING', awake: 'READY', speaking: 'SPEAKING' }[s.voice.state] || 'OFF';
    const rows = [
      ['MODEL', s.model.toUpperCase()],
      ['PARTS', String(s.parts)],
      ['ASSEMBLY', `${Math.round(cohesion * 100)}%`],
      ['TRACKING', s.tracking],
      ['VOICE', voice],
      ['FPS', String(Math.round(this.fps))],
    ];
    ctx.font = `10px ${MONO}`;
    ctx.textAlign = 'left';
    const x = 44, lh = 16, y0 = s.h - 36 - rows.length * lh;
    rows.forEach(([k, v], i) => {
      const y = y0 + i * lh;
      ctx.fillStyle = `rgba(${CY},${0.6 * a})`;
      ctx.fillText(k, x, y);
      ctx.fillStyle = `rgba(${WHITE},${0.9 * a})`;
      ctx.fillText(v.length > 18 ? v.slice(0, 17) + '…' : v, x + 78, y);
    });
    ctx.strokeStyle = `rgba(${CY},${0.35 * a})`;
    ctx.beginPath(); ctx.moveTo(x - 10, y0 - 8); ctx.lineTo(x - 10, y0 + rows.length * lh - 8); ctx.stroke();
  }

  _voice(ctx, cx, s, now, a) {
    const st = s.voice.state;
    if (st === 'off') return;
    const hearing = now - s.voice.heardAt < 700;
    const base = st === 'speaking' ? 0.7 : hearing ? 0.55 : st === 'awake' ? 0.28 : 0.12;
    const col = st === 'speaking' ? GOLD : CY;
    const bars = 25, bw = 3, gap = 4, y = s.h - 120;
    const t = now / 1000;
    ctx.fillStyle = `rgba(${col},${0.85 * a})`;
    for (let i = 0; i < bars; i++) {
      const env = 1 - Math.abs(i - (bars - 1) / 2) / (bars / 2);
      const wob = this.calm ? 0.5 : 0.5 + 0.5 * Math.sin(t * (st === 'speaking' ? 11 : 6) + i * 0.9) * Math.sin(t * 2.3 + i * 0.4);
      const bh = 2 + 24 * base * env * (0.35 + 0.65 * Math.abs(wob));
      ctx.fillRect(cx - (bars * (bw + gap)) / 2 + i * (bw + gap), y - bh / 2, bw, bh);
    }
  }

  _assembly(ctx, s, a) {
    const { step, total, done } = s.assembly;
    const x = s.w - 96, y = s.h - 96, r = 34;
    ctx.strokeStyle = `rgba(${CY},${0.25 * a})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = `rgba(${GOLD},${a})`;
    ctx.beginPath();
    ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * (done / Math.max(1, total)));
    ctx.stroke();
    ctx.font = `12px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(${WHITE},${a})`;
    ctx.fillText(`${pad2(step + 1)}/${pad2(total)}`, x, y);
    ctx.font = `9px ${MONO}`;
    ctx.fillStyle = `rgba(${CY},${0.75 * a})`;
    ctx.fillText('BUILD', x, y + r + 14);
    ctx.textAlign = 'left';
  }

  _lock(ctx, s, now) {
    const { x, y, name, color, index, total } = s.lock;
    const key = `${index}`;
    if (key !== this.lockKey) { this.lockKey = key; this.lockAt = now; }
    const k = this.calm ? 1 : ease((now - this.lockAt) / 380);
    const size = 16 + 30 * (1 - k);
    const arm = 8;

    ctx.strokeStyle = `rgba(${GOLD},.95)`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const bx = x + sx * size, by = y + sy * size;
      ctx.moveTo(bx, by - sy * arm); ctx.lineTo(bx, by); ctx.lineTo(bx - sx * arm, by);
    }
    ctx.stroke();

    // callout: leader line to a label, flipped if it would run off the stage
    const right = x < s.w - 220;
    const lx = x + (right ? 1 : -1) * (size + 46), ly = y - size - 30;
    ctx.lineWidth = 1;
    ctx.strokeStyle = `rgba(${GOLD},.6)`;
    ctx.beginPath();
    ctx.moveTo(x + (right ? 1 : -1) * size, y - size);
    ctx.lineTo(lx, ly);
    ctx.lineTo(lx + (right ? 1 : -1) * 150, ly);
    ctx.stroke();

    ctx.font = `600 11px ${MONO}`;
    ctx.textAlign = right ? 'left' : 'right';
    const tx = lx + (right ? 6 : -6);
    ctx.fillStyle = `rgba(${WHITE},${0.95 * k})`;
    ctx.fillText(name.toUpperCase(), tx, ly - 9);
    ctx.font = `9px ${MONO}`;
    ctx.fillStyle = `rgba(${GOLD},${0.9 * k})`;
    ctx.fillText(`PART ${pad2(index + 1)} / ${pad2(total)}`, tx, ly + 11);
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(lx + (right ? -2 : 2), ly, 2.5, 0, TAU); ctx.fill();
    ctx.textAlign = 'left';
  }

  _scan(ctx, cx, cy, s, now) {
    const { phase, t0, label } = s.scan;
    const size = Math.min(s.w, s.h) * 0.46;
    const col = phase === 'fail' ? ALERT : phase === 'result' ? GOLD : CY;
    const age = (now - t0) / 1000;
    const fade = phase === 'scanning' ? 1 : Math.max(0, 1 - Math.max(0, age - 3) / 1.2);
    if (fade <= 0) return;

    ctx.strokeStyle = `rgba(${col},${0.9 * fade})`;
    ctx.lineWidth = 2;
    const x0 = cx - size / 2, y0 = cy - size / 2, c = 26;
    ctx.beginPath();
    ctx.moveTo(x0, y0 + c); ctx.lineTo(x0, y0); ctx.lineTo(x0 + c, y0);
    ctx.moveTo(x0 + size - c, y0); ctx.lineTo(x0 + size, y0); ctx.lineTo(x0 + size, y0 + c);
    ctx.moveTo(x0, y0 + size - c); ctx.lineTo(x0, y0 + size); ctx.lineTo(x0 + c, y0 + size);
    ctx.moveTo(x0 + size - c, y0 + size); ctx.lineTo(x0 + size, y0 + size); ctx.lineTo(x0 + size, y0 + size - c);
    ctx.stroke();

    ctx.font = `600 11px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(${col},${fade})`;
    if (phase === 'scanning') {
      const sweep = (Math.sin(now / 260) * 0.5 + 0.5) * size;
      const g = ctx.createLinearGradient(0, y0 + sweep - 22, 0, y0 + sweep);
      g.addColorStop(0, `rgba(${CY},0)`);
      g.addColorStop(1, `rgba(${CY},.45)`);
      ctx.fillStyle = g;
      ctx.fillRect(x0, y0 + sweep - 22, size, 22);
      ctx.fillStyle = `rgba(${CY},${0.95})`;
      ctx.fillRect(x0, y0 + sweep, size, 1.5);
      ctx.fillText('SCANNING…', cx, y0 + size + 22);
    } else if (phase === 'result') {
      ctx.fillText(`IDENTIFIED: ${String(label || 'UNKNOWN').toUpperCase()}`, cx, y0 + size + 22);
    } else {
      ctx.fillText('SCAN FAILED', cx, y0 + size + 22);
    }
    ctx.textAlign = 'left';
  }

  _boot(ctx, cx, cy, boot) {
    const k = ease(boot);
    const R = Math.min(cx, cy) * 1.1 * k;
    ctx.strokeStyle = `rgba(${CY},${0.7 * (1 - boot)})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.6, 0, TAU); ctx.stroke();
    ctx.font = `600 13px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(${WHITE},${Math.sin(Math.min(1, boot) * Math.PI)})`;
    ctx.fillText('J.A.R.V.I.S.  ONLINE', cx, cy);
    ctx.textAlign = 'left';
  }
}
