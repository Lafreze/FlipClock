/* The window behind the clock: sky colour from the real sun, sun/moon, stars, clouds,
   rain, beads running down the glass, snow, lightning and fog. */
(function () {
  const FC = (window.FC = window.FC || {});

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mixc = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  const rgb = (c) => `rgb(${c.map((v) => Math.round(clamp(v, 0, 255))).join(',')})`;
  const rgba = (c, a) => `rgba(${c.map((v) => Math.round(clamp(v, 0, 255))).join(',')},${a})`;

  // [zenith, middle, horizon]
  const PAL = {
    night: ['#060a1a', '#0d1430', '#1a2145'],
    dawn: ['#1b2350', '#574b82', '#df9378'],
    golden: ['#3a69ad', '#90a6cc', '#f0c79b'],
    day: ['#2c68b3', '#6b9dd6', '#c3d8ed'],
    golden2: ['#34559a', '#ad7d8e', '#f1aa70'],
    dusk: ['#181d47', '#48386b', '#a65b6e'],
  };
  for (const k in PAL) PAL[k] = PAL[k].map(hex);

  const MIN = 60e3;

  function paletteAt(now, sun) {
    const A = [
      [sun.rise - 90 * MIN, PAL.night, 0],
      [sun.rise - 35 * MIN, PAL.dawn, 0.15],
      [sun.rise + 25 * MIN, PAL.golden, 0.6],
      [sun.rise + 110 * MIN, PAL.day, 1],
      [sun.set - 100 * MIN, PAL.day, 1],
      [sun.set - 25 * MIN, PAL.golden2, 0.65],
      [sun.set + 20 * MIN, PAL.dusk, 0.2],
      [sun.set + 75 * MIN, PAL.night, 0],
    ];
    if (now <= A[0][0] || now >= A[A.length - 1][0]) return { pal: PAL.night, light: 0 };
    for (let i = 0; i < A.length - 1; i++) {
      if (now < A[i + 1][0]) {
        const t = smooth((now - A[i][0]) / (A[i + 1][0] - A[i][0]));
        return { pal: A[i][1].map((c, j) => mixc(c, A[i + 1][1][j], t)), light: lerp(A[i][2], A[i + 1][2], t) };
      }
    }
    return { pal: PAL.night, light: 0 };
  }

  function weatherTint(pal, cloud, wet, light) {
    const k = clamp((cloud - 30) / 70, 0, 1) * 0.8 + wet * 0.12;
    const dark = 1 - wet * 0.3 - clamp((cloud - 60) / 40, 0, 1) * 0.08 * light;
    return pal.map((c) => {
      const l = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
      const g = [l * 0.97 + 3, l + 5, l * 1.05 + 9];
      return mixc(c, g, clamp(k, 0, 0.92)).map((v) => v * dark);
    });
  }

  function moonPhase(t) {
    const syn = 29.530588853 * 86400e3;
    const ref = Date.UTC(2000, 0, 6, 18, 14);
    return (((t - ref) % syn) + syn) % syn / syn;
  }

  class Scene {
    constructor(canvas) {
      this.c = canvas;
      this.x = canvas.getContext('2d');
      this.root = document.documentElement;
      this.reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const d0 = new Date();
      d0.setHours(6, 15, 0, 0);
      this.sun = { rise: d0.getTime(), set: d0.getTime() + 10.3 * 3600e3 };
      this.w = { kind: 'clear', intensity: 0, cloud: 10, wind: 3, windDir: 270 };
      this.timeOffset = 0;
      this.flash = 0;
      this.bolt = null;
      this.nextBolt = 3;
      this.shownPal = null;
      this.light = 0.5;
      this.colorTimer = 0;
      this.cloudTint = null;
      this.sunPos = { x: 0.3, y: 0.2, vis: 0 };
      this.resize();
      addEventListener('resize', () => this.resize());
      this.stars = Array.from({ length: 240 }, () => ({ x: Math.random(), y: Math.random() * 0.78, r: rand(0.3, 1.25), p: rand(0, 6.28), s: rand(0.4, 1.6) }));
      this.drops = [];
      this.flakes = [];
      this.beads = [];
      this.runners = [];
      this.trail = [];
      this.clouds = [];
      this.fog = Array.from({ length: 7 }, (_, i) => ({ x: Math.random(), y: 0.25 + (i / 7) * 0.8, r: rand(0.35, 0.6), v: rand(0.004, 0.012) * (Math.random() < 0.5 ? -1 : 1) }));
      this.runnerTimer = 0;
      this._populate();
    }

    resize() {
      this.dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      this.W = innerWidth;
      this.H = innerHeight;
      this.c.width = Math.round(this.W * this.dpr);
      this.c.height = Math.round(this.H * this.dpr);
      this.x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.area = clamp((this.W * this.H) / (1440 * 900), 0.35, 1.6);
    }

    now() {
      return Date.now() + this.timeOffset;
    }

    setSun(rise, set) {
      if (rise && set) this.sun = { rise, set };
    }

    setWeather(w) {
      const prevKind = this.w.kind;
      this.w = Object.assign({}, this.w, w);
      if (prevKind !== this.w.kind) {
        this.beads = [];
        this.runners = [];
        this.trail = [];
      }
      this._populate();
    }

    _populate() {
      const { kind, intensity, cloud } = this.w;
      const k = this.reduce ? 0.4 : 1;
      const a = this.area;
      const wet = kind === 'rain' || kind === 'storm' || kind === 'drizzle';
      const nDrops = wet ? Math.round((kind === 'drizzle' ? 260 : 180 + 620 * intensity) * a * k) : 0;
      const nFlakes = kind === 'snow' ? Math.round((90 + 360 * intensity) * a * k) : 0;
      while (this.drops.length < nDrops) this.drops.push(this._drop(true));
      this.drops.length = nDrops;
      while (this.flakes.length < nFlakes) this.flakes.push(this._flake(true));
      this.flakes.length = nFlakes;
      const nClouds = Math.round(clamp(cloud, 0, 100) / 100 * 11);
      while (this.clouds.length < nClouds) this.clouds.push(this._cloud(true));
      this.clouds.length = nClouds;
    }

    _drop(anywhere) {
      const z = Math.pow(Math.random(), 1.6);
      return { x: rand(-0.2, 1.1) * this.W, y: anywhere ? rand(-0.1, 1) * this.H : rand(-0.25, -0.02) * this.H, z };
    }

    _flake(anywhere) {
      const z = Math.pow(Math.random(), 1.4);
      return { x: Math.random() * this.W, y: anywhere ? Math.random() * this.H : -10, z, p: rand(0, 6.28), f: rand(0.6, 1.6) };
    }

    _cloud(anywhere) {
      const s = rand(0.55, 1.35);
      return { x: anywhere ? Math.random() : -0.4, y: rand(0.02, 0.5), s, seed: Math.floor(rand(0, 6)), v: rand(0.6, 1.2) };
    }

    _makeCloudSprites(color) {
      this.sprites = [];
      for (let n = 0; n < 6; n++) {
        const w = 600,
          h = 300;
        const cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        const g = cv.getContext('2d');
        let seed = n * 9301 + 49297;
        const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
        for (let i = 0; i < 26; i++) {
          const px = w * (0.3 + 0.4 * rnd());
          const py = h * (0.5 + (rnd() - 0.5) * 0.2);
          const r = h * (0.1 + 0.1 * rnd()) * (1.25 - Math.abs(px / w - 0.5) * 1.5);
          const gr = g.createRadialGradient(px, py - r * 0.2, 0, px, py, r * 1.6);
          gr.addColorStop(0, rgba(color, 0.5));
          gr.addColorStop(0.5, rgba(color, 0.2));
          gr.addColorStop(1, rgba(color, 0));
          g.fillStyle = gr;
          g.fillRect(0, 0, w, h);
        }
        this.sprites.push(cv);
      }
    }

    _updateColors(dt) {
      const now = this.now();
      const { kind, intensity, cloud } = this.w;
      const wet = kind === 'rain' || kind === 'storm' ? intensity : kind === 'drizzle' ? intensity * 0.6 : kind === 'snow' ? 0.15 : kind === 'fog' ? 0.1 : 0;
      const base = paletteAt(now, this.sun);
      let target = weatherTint(base.pal, cloud, wet, base.light);
      if (kind === 'fog') target = target.map((c) => mixc(c, [150, 155, 162].map((v) => v * (0.25 + base.light * 0.7)), 0.45 * this.w.intensity));
      if (kind === 'snow') target = target.map((c) => mixc(c, [190, 198, 210].map((v) => v * (0.2 + base.light * 0.72)), 0.25));
      const t = this.shownPal ? 1 - Math.pow(0.02, dt) : 1;
      this.shownPal = this.shownPal ? this.shownPal.map((c, i) => mixc(c, target[i], t)) : target;
      this.light = lerp(this.light, base.light * (1 - clamp(cloud / 100, 0, 1) * 0.55), t);

      const p = this.shownPal;
      const s = this.root.style;
      s.setProperty('--sky-1', rgb(p[0]));
      s.setProperty('--sky-2', rgb(p[1]));
      s.setProperty('--sky-3', rgb(p[2]));
      s.setProperty('--glow', rgb(mixc(p[2], [255, 244, 228], 0.35)));
      s.setProperty('--light', this.light.toFixed(3));
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.content = rgb(p[0]);

      const ctint = mixc(p[2], [255, 255, 255], 0.35 + base.light * 0.5).map((v) => v * (0.55 + base.light * 0.45));
      if (!this.cloudTint || Math.abs(this.cloudTint[0] - ctint[0]) + Math.abs(this.cloudTint[2] - ctint[2]) > 10) {
        this.cloudTint = ctint;
        this._makeCloudSprites(ctint);
      }

      // sun / moon arc
      const { rise, set } = this.sun;
      const day = 86400e3;
      if (now > rise && now < set) {
        const q = (now - rise) / (set - rise);
        this.sunPos = { x: 0.1 + 0.8 * q, y: 0.82 - 0.62 * Math.sin(Math.PI * q), vis: clamp(Math.sin(Math.PI * q) * 3, 0, 1), body: 'sun' };
      } else {
        const s0 = now >= set ? set : set - day;
        const r1 = now >= set ? rise + day : rise;
        const q = clamp((now - s0) / (r1 - s0), 0, 1);
        this.sunPos = { x: 0.12 + 0.76 * q, y: 0.78 - 0.56 * Math.sin(Math.PI * q), vis: clamp(Math.sin(Math.PI * q) * 3, 0, 1), body: 'moon' };
      }
    }

    frame(dt) {
      dt = Math.min(dt, 0.05);
      this.colorTimer -= dt;
      if (this.colorTimer <= 0) {
        this._updateColors(Math.max(0.1, -this.colorTimer + 0.1));
        this.colorTimer = 0.1;
      }
      const x = this.x,
        W = this.W,
        H = this.H;
      x.clearRect(0, 0, W, H);
      const { kind, intensity, cloud, wind, windDir } = this.w;
      const cover = clamp(cloud / 100, 0, 1);
      const night = this.sunPos.body === 'moon';
      const t = performance.now() / 1000;

      // stars
      if (night && cover < 0.85) {
        const a0 = (1 - cover) * this.sunPos.vis * (1 - this.light * 2);
        if (a0 > 0.02) {
          for (const s of this.stars) {
            const tw = 0.55 + 0.45 * Math.sin(t * s.s + s.p);
            x.fillStyle = `rgba(235,240,255,${(a0 * tw * 0.85).toFixed(3)})`;
            x.fillRect(s.x * W, s.y * H, s.r, s.r);
          }
        }
      }

      // sun or moon
      this._drawSunMoon(cover);

      // clouds
      if (this.sprites && this.clouds.length) {
        const windX = Math.cos(((windDir + 90) * Math.PI) / 180) * -1;
        const dir = Math.sign(-Math.sin((windDir * Math.PI) / 180)) || 1;
        x.globalAlpha = 0.55 + cover * 0.45;
        for (const c of this.clouds) {
          c.x += dir * dt * (0.004 + wind * 0.0009) * c.v * c.s;
          const sp = this.sprites[c.seed];
          const w = W * 0.95 * c.s,
            h = w * (sp.height / sp.width);
          if (dir > 0 && c.x * W > W + w * 0.1) c.x = -w / W - 0.05;
          if (dir < 0 && c.x * W < -w * 1.1) c.x = 1.05;
          x.drawImage(sp, c.x * W - w * 0.1, c.y * H, w, h);
        }
        x.globalAlpha = 1;
        void windX;
      }

      // fog banks
      if (kind === 'fog') {
        for (const f of this.fog) {
          f.x += f.v * dt;
          if (f.x > 1.4) f.x = -0.4;
          if (f.x < -0.4) f.x = 1.4;
          const R = f.r * Math.max(W, H);
          const g = x.createRadialGradient(f.x * W, f.y * H, 0, f.x * W, f.y * H, R);
          const col = this.cloudTint || [200, 200, 205];
          g.addColorStop(0, rgba(col, 0.2 * intensity));
          g.addColorStop(1, rgba(col, 0));
          x.fillStyle = g;
          x.fillRect(0, 0, W, H);
        }
      }

      // lightning
      if (kind === 'storm') this._lightning(dt);
      else this.flash = Math.max(0, this.flash - dt * 3);

      // rain
      if (this.drops.length) this._rain(dt);
      // snow
      if (this.flakes.length) this._snow(dt, t);
      // beads on the glass
      if (kind === 'rain' || kind === 'storm' || kind === 'drizzle') this._glass(dt);
      else if (this.beads.length) this._glass(dt, true);
    }

    _drawSunMoon(cover) {
      const x = this.x,
        W = this.W,
        H = this.H;
      const sp = this.sunPos;
      if (sp.vis <= 0) return;
      const px = sp.x * W,
        py = sp.y * H;
      const m = Math.min(W, H);
      if (sp.body === 'sun') {
        const a = sp.vis * (1 - cover * 0.85);
        const g = x.createRadialGradient(px, py, 0, px, py, m * 0.55);
        g.addColorStop(0, `rgba(255,246,226,${0.55 * a})`);
        g.addColorStop(0.08, `rgba(255,236,200,${0.32 * a})`);
        g.addColorStop(0.4, `rgba(255,220,180,${0.08 * a})`);
        g.addColorStop(1, 'rgba(255,220,180,0)');
        x.fillStyle = g;
        x.fillRect(0, 0, W, H);
        if (cover < 0.7) {
          x.fillStyle = `rgba(255,250,238,${0.9 * a * (1 - cover)})`;
          x.beginPath();
          x.arc(px, py, m * 0.028, 0, Math.PI * 2);
          x.fill();
        }
      } else {
        const a = sp.vis * (1 - cover * 0.9);
        if (a < 0.02) return;
        const r = m * 0.026;
        const g = x.createRadialGradient(px, py, r, px, py, m * 0.3);
        g.addColorStop(0, `rgba(210,220,255,${0.16 * a})`);
        g.addColorStop(1, 'rgba(210,220,255,0)');
        x.fillStyle = g;
        x.fillRect(0, 0, W, H);
        const ph = moonPhase(this.now());
        x.save();
        x.translate(px, py);
        x.fillStyle = `rgba(200,210,240,${0.07 * a})`;
        x.beginPath();
        x.arc(0, 0, r, 0, Math.PI * 2);
        x.fill();
        const waxing = ph < 0.5;
        const k = Math.cos(2 * Math.PI * ph);
        x.fillStyle = `rgba(244,240,228,${0.95 * a})`;
        x.beginPath();
        if (waxing) {
          x.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
          x.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0);
        } else {
          x.arc(0, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false);
          x.ellipse(0, 0, Math.abs(k) * r, r, 0, -Math.PI / 2, Math.PI / 2, k > 0);
        }
        x.fill();
        x.restore();
      }
    }

    _rain(dt) {
      const x = this.x,
        W = this.W,
        H = this.H;
      const { kind, intensity, wind, windDir } = this.w;
      const drizzle = kind === 'drizzle';
      const dir = -Math.sin((windDir * Math.PI) / 180);
      const slant = clamp(wind / 14, 0, 0.55) * dir + 0.04;
      const layers = [[], [], []];
      for (const d of this.drops) {
        const v = (drizzle ? 420 : 900) + (drizzle ? 380 : 1500) * d.z;
        d.y += v * dt;
        d.x += v * slant * dt;
        if (d.y > H + 40) Object.assign(d, this._drop(false));
        layers[d.z < 0.33 ? 0 : d.z < 0.7 ? 1 : 2].push(d);
      }
      const col = this.cloudTint ? mixc(this.cloudTint, [230, 238, 250], 0.5) : [210, 220, 235];
      layers.forEach((L, i) => {
        const len = drizzle ? 6 + i * 4 : 14 + i * 16;
        x.strokeStyle = rgba(col, (drizzle ? 0.14 : 0.1) + i * (drizzle ? 0.08 : 0.12) * (0.6 + intensity * 0.5));
        x.lineWidth = drizzle ? 0.6 + i * 0.3 : 0.6 + i * 0.55;
        x.beginPath();
        for (const d of L) {
          x.moveTo(d.x, d.y);
          x.lineTo(d.x - slant * len, d.y - len);
        }
        x.stroke();
      });
    }

    _snow(dt, t) {
      const x = this.x,
        W = this.W,
        H = this.H;
      const { wind, windDir } = this.w;
      const dir = -Math.sin((windDir * Math.PI) / 180);
      const drift = clamp(wind, 0, 12) * 6 * dir;
      x.fillStyle = 'rgba(255,255,255,0.9)';
      for (const f of this.flakes) {
        const v = 22 + 70 * f.z;
        f.y += v * dt;
        f.x += (Math.sin(t * f.f + f.p) * (12 + 18 * f.z) + drift * (0.4 + f.z)) * dt;
        if (f.y > H + 6) Object.assign(f, this._flake(false));
        if (f.x > W + 10) f.x = -10;
        if (f.x < -10) f.x = W + 10;
        const r = 0.7 + f.z * 2.8;
        x.globalAlpha = 0.35 + f.z * 0.55;
        x.beginPath();
        x.arc(f.x, f.y, r, 0, Math.PI * 2);
        x.fill();
      }
      x.globalAlpha = 1;
    }

    _lightning(dt) {
      const { intensity } = this.w;
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) {
        this.nextBolt = rand(4, 11) / (0.6 + intensity * 0.5);
        this.flashSeq = [0, 0.09, 0.2].map((d) => d + rand(0, 0.04));
        this.flashT = 0;
        if (Math.random() < 0.75) this.bolt = { pts: this._boltPath(), life: 0.32 };
      }
      if (this.flashSeq) {
        this.flashT += dt;
        for (const s of this.flashSeq) if (this.flashT >= s && this.flashT - dt < s) this.flash = Math.max(this.flash, rand(0.55, 1));
        if (this.flashT > 0.3) this.flashSeq = null;
      }
      this.flash = Math.max(0, this.flash - dt * 4.5);
      if (this.bolt) {
        this.bolt.life -= dt;
        if (this.bolt.life <= 0) this.bolt = null;
        else {
          const x = this.x;
          const a = clamp(this.bolt.life / 0.32, 0, 1);
          x.save();
          x.strokeStyle = `rgba(235,240,255,${0.9 * a})`;
          x.shadowColor = 'rgba(190,205,255,0.9)';
          x.shadowBlur = 18;
          x.lineWidth = 1.6;
          x.beginPath();
          this.bolt.pts.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])));
          x.stroke();
          x.restore();
        }
      }
    }

    _boltPath() {
      const W = this.W,
        H = this.H;
      let px = rand(0.1, 0.9) * W,
        py = -10;
      const pts = [[px, py]];
      const end = rand(0.35, 0.7) * H;
      while (py < end) {
        py += rand(12, 34);
        px += rand(-26, 26);
        pts.push([px, py]);
      }
      return pts;
    }

    _glass(dt, drying) {
      const x = this.x,
        W = this.W,
        H = this.H;
      const { intensity, kind } = this.w;
      const max = drying ? 0 : Math.round((kind === 'drizzle' ? 140 : 90 + 160 * intensity) * this.area * (this.reduce ? 0.5 : 1));
      if (this.beads.length < max && Math.random() < 0.6) {
        const r = Math.pow(Math.random(), 2.4) * 3.6 + 0.8;
        this.beads.push({ x: Math.random() * W, y: Math.random() * H, r, a: 0 });
      }
      if (drying) for (const b of this.beads) b.a -= dt * 0.2;
      this.beads = this.beads.filter((b) => b.a > -0.01 || !drying);
      if (drying) this.beads = this.beads.filter((b) => b.a > 0);

      // runners
      this.runnerTimer -= dt;
      if (!drying && this.runnerTimer <= 0 && !this.reduce) {
        this.runnerTimer = rand(0.6, 2.2) / (0.5 + intensity);
        this.runners.push({ x: Math.random() * W, y: rand(-0.1, 0.5) * H, r: rand(2.6, 4.6), v: 0, stop: 0 });
      }
      for (const R of this.runners) {
        if (R.stop > 0) R.stop -= dt;
        else {
          R.v = Math.min(R.v + dt * 260, 120 + R.r * 30);
          R.y += R.v * dt;
          R.x += Math.sin(R.y * 0.05) * 0.25;
          if (Math.random() < dt * 0.9) {
            R.stop = rand(0.1, 0.7);
            R.v = 0;
          }
          if (Math.random() < dt * 22) this.trail.push({ x: R.x + rand(-1, 1), y: R.y - R.r, r: rand(0.6, 1.4), a: 1 });
          for (const b of this.beads) if (b.a > 0 && Math.abs(b.x - R.x) < R.r + b.r && Math.abs(b.y - R.y) < R.r + b.r) {
            b.a = 0;
            b.y = -999;
            R.r = Math.min(R.r + b.r * 0.08, 6);
          }
        }
      }
      this.runners = this.runners.filter((R) => R.y < H + 20);
      for (const tr of this.trail) tr.a -= dt * 0.16;
      this.trail = this.trail.filter((tr) => tr.a > 0);
      this.beads = this.beads.filter((b) => b.y > -900);

      const light = this.cloudTint || [220, 225, 235];
      const drawBead = (bx, by, r, a, tall) => {
        if (a <= 0) return;
        const ry = tall ? r * 1.25 : r;
        x.fillStyle = `rgba(0,0,0,${0.16 * a})`;
        x.beginPath();
        x.ellipse(bx, by + r * 0.22, r, ry, 0, 0, Math.PI * 2);
        x.fill();
        const g = x.createRadialGradient(bx - r * 0.25, by - r * 0.35, r * 0.1, bx, by, r);
        g.addColorStop(0, rgba(light, 0.06 * a));
        g.addColorStop(0.75, rgba(light, 0.18 * a));
        g.addColorStop(1, rgba(light, 0.38 * a));
        x.fillStyle = g;
        x.beginPath();
        x.ellipse(bx, by, r, ry, 0, 0, Math.PI * 2);
        x.fill();
        x.fillStyle = `rgba(255,255,255,${0.55 * a})`;
        x.beginPath();
        x.arc(bx - r * 0.35, by - r * 0.4, Math.max(0.45, r * 0.22), 0, Math.PI * 2);
        x.fill();
      };
      for (const b of this.beads) {
        if (!drying) b.a = Math.min(1, b.a + dt * 1.5);
        drawBead(b.x, b.y, b.r, b.a);
      }
      for (const tr of this.trail) drawBead(tr.x, tr.y, tr.r, tr.a * 0.8);
      for (const R of this.runners) drawBead(R.x, R.y, R.r, 1, true);
    }
  }

  FC.Scene = Scene;
})();
