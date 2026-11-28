/* The window around the clock.
   Back canvas  (behind the clock): sky light, stars, shooting stars, sun / moon, god rays,
                clouds, fog, lightning, rain, snow, beads on the glass, splashes off the clock.
   Front canvas (in front, out of focus): close raindrops, bokeh snow, fog wisps,
                sunlit dust, lens flare.
   Both layers shift against each other with the clock's tilt (parallax). */
(function () {
  const FC = (window.FC = window.FC || {});

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mixc = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  const rgb = (c) => `rgb(${c.map((v) => Math.round(clamp(v, 0, 255))).join(',')})`;
  const rgba = (c, a) => `rgba(${c.map((v) => Math.round(clamp(v, 0, 255))).join(',')},${clamp(a, 0, 1).toFixed(3)})`;
  const TAU = Math.PI * 2;

  // [zenith, middle, horizon]
  const PAL = {
    night: ['#050816', '#0b1230', '#1a1f48'],
    dawn: ['#1b2350', '#574b82', '#e38f74'],
    golden: ['#3866ad', '#8fa5cd', '#f3c493'],
    day: ['#2963b4', '#679bd8', '#c2d8ee'],
    golden2: ['#33529a', '#ac7a8d', '#f4a66a'],
    dusk: ['#16194a', '#47356c', '#ab586c'],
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
    return ((((t - ref) % syn) + syn) % syn) / syn;
  }

  // lens-flare ghosts: position along sun→centre, radius (× min side), colour, strength, ring?
  const GHOSTS = [
    [0.32, 0.028, [255, 214, 160], 0.16, false],
    [0.52, 0.065, [140, 210, 255], 0.07, true],
    [0.7, 0.016, [255, 236, 200], 0.2, false],
    [1.08, 0.1, [190, 150, 255], 0.05, true],
    [1.32, 0.036, [150, 255, 220], 0.09, false],
    [1.62, 0.16, [255, 200, 150], 0.04, true],
  ];

  class Scene {
    constructor(back, front) {
      this.c = back;
      this.x = back.getContext('2d');
      this.fc = front;
      this.fx = front.getContext('2d');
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
      this.dayLight = 0.5;
      this.colorTimer = 0;
      this.cloudTint = null;
      this.sunPos = { x: 0.3, y: 0.2, vis: 0, body: 'sun' };
      this.sunScreen = { x: 0, y: 0 };
      this.par = { y: 0, x: 0 };
      this.housing = null;
      this.occ = 0;
      this.resize();
      addEventListener('resize', () => this.resize());

      this.stars = Array.from({ length: 280 }, () => ({ x: Math.random() * 1.1 - 0.05, y: Math.random() * 0.8, r: rand(0.3, 1.3), p: rand(0, TAU), s: rand(0.4, 1.6) }));
      this.rays = Array.from({ length: 18 }, (_, i) => ({ a: (i / 18) * TAU + rand(-0.1, 0.1), w: rand(0.025, 0.09) }));
      this.drops = [];
      this.flakes = [];
      this.beads = [];
      this.runners = [];
      this.trail = [];
      this.clouds = [];
      this.splashes = [];
      this.meteors = [];
      this.nextMeteor = rand(3, 8);
      this.fdrops = [];
      this.fflakes = [];
      this.motes = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), r: rand(0.8, 2.6), vx: rand(-0.006, 0.006), vy: rand(-0.012, -0.003), p: rand(0, TAU) }));
      this.fog = Array.from({ length: 7 }, (_, i) => ({ x: Math.random(), y: 0.25 + (i / 7) * 0.8, r: rand(0.35, 0.6), v: rand(0.004, 0.012) * (Math.random() < 0.5 ? -1 : 1) }));
      this.wisps = Array.from({ length: 4 }, () => ({ x: Math.random() * 1.6 - 0.3, y: rand(0.15, 0.95), w: rand(0.5, 0.9), h: rand(0.12, 0.26), v: rand(0.012, 0.03) }));
      this.runnerTimer = 0;
      this._populate();
    }

    resize() {
      this.dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      this.W = innerWidth;
      this.H = innerHeight;
      for (const [cv, cx] of [
        [this.c, this.x],
        [this.fc, this.fx],
      ]) {
        cv.width = Math.round(this.W * this.dpr);
        cv.height = Math.round(this.H * this.dpr);
        cx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      }
      this.area = clamp((this.W * this.H) / (1440 * 900), 0.35, 1.6);
      this.milky = null;
      this.ppd = (Math.min(this.W, this.H) / 900) * 2.4; // parallax pixels per degree of tilt
    }

    now() {
      return Date.now() + this.timeOffset;
    }

    setSun(rise, set) {
      if (rise && set) this.sun = { rise, set };
    }

    /* ty / tx: the clock's tilt in degrees */
    setParallax(ty, tx) {
      this.par.y = ty;
      this.par.x = tx;
    }

    /* housing: { rect, p1, p2 } in screen pixels; p1 / p2 = top-left / top-right of the front edge */
    setHousing(h) {
      this.housing = h;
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
      const heavy = kind === 'rain' || kind === 'storm';
      const fit = (arr, n, make) => {
        while (arr.length < n) arr.push(make(true));
        arr.length = n;
      };
      fit(this.drops, wet ? Math.round((kind === 'drizzle' ? 260 : 180 + 620 * intensity) * a * k) : 0, (any) => this._drop(any));
      fit(this.flakes, kind === 'snow' ? Math.round((90 + 360 * intensity) * a * k) : 0, (any) => this._flake(any));
      fit(this.clouds, Math.round((clamp(cloud, 0, 100) / 100) * 11), (any) => this._cloud(any));
      fit(this.fdrops, heavy ? Math.round((8 + 22 * intensity) * a * k) : 0, (any) => this._fdrop(any));
      fit(this.fflakes, kind === 'snow' ? Math.round((8 + 16 * intensity) * a * k) : 0, (any) => this._fflake(any));
    }

    _drop(anywhere) {
      const z = Math.pow(Math.random(), 1.6);
      return { x: rand(-0.2, 1.1) * this.W, y: anywhere ? rand(-0.1, 1) * this.H : rand(-0.25, -0.02) * this.H, z };
    }
    _flake(anywhere) {
      const z = Math.pow(Math.random(), 1.4);
      return { x: Math.random() * this.W, y: anywhere ? Math.random() * this.H : -10, z, p: rand(0, TAU), f: rand(0.6, 1.6) };
    }
    _cloud(anywhere) {
      return { x: anywhere ? Math.random() : -0.4, y: rand(0.02, 0.5), s: rand(0.55, 1.35), seed: Math.floor(rand(0, 6)), v: rand(0.6, 1.2) };
    }
    _fdrop(anywhere) {
      return { x: rand(-0.15, 1.1) * this.W, y: anywhere ? rand(-0.3, 1) * this.H : rand(-0.6, -0.2) * this.H, z: Math.random() };
    }
    _fflake(anywhere) {
      return { x: Math.random() * this.W, y: anywhere ? Math.random() * this.H : -30, z: Math.random(), p: rand(0, TAU), f: rand(0.4, 1.1) };
    }

    /* a faint Milky Way band, drawn once per window size */
    _makeMilky() {
      const W = Math.round(this.W * 1.2),
        H = Math.round(this.H * 1.2);
      const cv = document.createElement('canvas');
      cv.width = W;
      cv.height = H;
      const g = cv.getContext('2d');
      const ax = 0,
        ay = H * 0.86,
        bx = W,
        by = H * 0.02;
      const len = Math.hypot(bx - ax, by - ay);
      const nx = -(by - ay) / len,
        ny = (bx - ax) / len;
      const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
      const spread = Math.min(W, H) * 0.11;
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 46; i++) {
        const t = Math.random(),
          o = gauss() * spread * 0.6;
        const px = lerp(ax, bx, t) + nx * o,
          py = lerp(ay, by, t) + ny * o;
        const r = spread * rand(0.6, 1.6);
        const col = Math.random() < 0.5 ? [150, 160, 255] : [220, 170, 230];
        const gr = g.createRadialGradient(px, py, 0, px, py, r);
        gr.addColorStop(0, rgba(col, 0.075));
        gr.addColorStop(1, rgba(col, 0));
        g.fillStyle = gr;
        g.fillRect(px - r, py - r, r * 2, r * 2);
      }
      for (let i = 0; i < 4200; i++) {
        const t = Math.random(),
          o = gauss() * spread;
        const px = lerp(ax, bx, t) + nx * o,
          py = lerp(ay, by, t) + ny * o;
        g.fillStyle = `rgba(230,236,255,${rand(0.08, 0.5).toFixed(2)})`;
        const r = Math.random() < 0.95 ? 0.6 : 1.1;
        g.fillRect(px, py, r, r);
      }
      this.milky = cv;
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
        const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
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
      if (kind === 'fog') target = target.map((c) => mixc(c, [150, 155, 162].map((v) => v * (0.25 + base.light * 0.7)), 0.45 * intensity));
      if (kind === 'snow') target = target.map((c) => mixc(c, [190, 198, 210].map((v) => v * (0.2 + base.light * 0.72)), 0.25));
      const t = this.shownPal ? 1 - Math.pow(0.02, dt) : 1;
      this.shownPal = this.shownPal ? this.shownPal.map((c, i) => mixc(c, target[i], t)) : target;
      this.light = lerp(this.light, base.light * (1 - clamp(cloud / 100, 0, 1) * 0.55), t);
      this.dayLight = base.light;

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

      const { rise, set } = this.sun;
      const day = 86400e3;
      if (now > rise && now < set) {
        const q = (now - rise) / (set - rise);
        this.sunPos = { x: 0.1 + 0.8 * q, y: 0.82 - 0.66 * Math.sin(Math.PI * q), vis: clamp(Math.sin(Math.PI * q) * 3, 0, 1), body: 'sun' };
      } else {
        const s0 = now >= set ? set : set - day;
        const r1 = now >= set ? rise + day : rise;
        const q = clamp((now - s0) / (r1 - s0), 0, 1);
        this.sunPos = { x: 0.12 + 0.76 * q, y: 0.78 - 0.6 * Math.sin(Math.PI * q), vis: clamp(Math.sin(Math.PI * q) * 3, 0, 1), body: 'moon' };
      }
    }

    /* offset for a layer at parallax factor f (negative = in front of the clock) */
    _off(f) {
      return [-this.par.y * this.ppd * f, this.par.x * this.ppd * f * 0.6];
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
      this.fx.clearRect(0, 0, W, H);
      const { kind, wind, windDir } = this.w;
      const cover = clamp(this.w.cloud / 100, 0, 1);
      const night = this.sunPos.body === 'moon';
      const t = performance.now() / 1000;
      const layer = (f, fn) => {
        const [ox, oy] = this._off(f);
        x.save();
        x.translate(ox, oy);
        fn();
        x.restore();
      };

      // where the sun / moon sits on screen, and whether the clock hides it
      const [sox, soy] = this._off(0.35);
      this.sunScreen = { x: this.sunPos.x * W + sox, y: this.sunPos.y * H + soy };
      let occT = 0;
      if (this.housing) {
        const r = this.housing.rect;
        const m = 12;
        if (this.sunScreen.x > r.left - m && this.sunScreen.x < r.right + m && this.sunScreen.y > r.top - m && this.sunScreen.y < r.bottom + m) occT = 1;
      }
      this.occ = lerp(this.occ, occT, Math.min(1, dt * 7));

      if (night && cover < 0.85) {
        const a0 = (1 - cover) * this.sunPos.vis * (1 - this.light * 2);
        if (a0 > 0.02)
          layer(0.15, () => {
            if (!this.milky) this._makeMilky();
            x.globalAlpha = Math.min(1, a0 * 1.15);
            x.drawImage(this.milky, -W * 0.1, -H * 0.1);
            x.globalAlpha = 1;
            for (const s of this.stars) {
              const tw = 0.55 + 0.45 * Math.sin(t * s.s + s.p);
              x.fillStyle = `rgba(235,240,255,${(a0 * tw * 0.9).toFixed(3)})`;
              x.fillRect(s.x * W, s.y * H, s.r, s.r);
            }
            if (cover < 0.5 && !this.reduce) this._meteors(dt, a0);
          });
      }

      layer(0.35, () => this._drawSunMoon(cover, t));

      if (this.sprites && this.clouds.length) {
        const dir = Math.sign(-Math.sin((windDir * Math.PI) / 180)) || 1;
        x.globalAlpha = 0.55 + cover * 0.45;
        for (const c of this.clouds) {
          c.x += dir * dt * (0.004 + wind * 0.0009) * c.v * c.s;
          const sp = this.sprites[c.seed];
          const w = W * 0.95 * c.s,
            h = w * (sp.height / sp.width);
          if (dir > 0 && c.x * W > W + w * 0.1) c.x = -w / W - 0.05;
          if (dir < 0 && c.x * W < -w * 1.1) c.x = 1.05;
          const [ox, oy] = this._off(0.4 + c.s * 0.5);
          x.drawImage(sp, c.x * W - w * 0.1 + ox, c.y * H + oy, w, h);
        }
        x.globalAlpha = 1;
      }

      if (kind === 'fog') layer(0.9, () => this._fogBanks(dt));

      if (kind === 'storm') layer(0.5, () => this._lightning(dt));
      else this.flash = Math.max(0, this.flash - dt * 3);

      if (this.drops.length) this._rain(dt);
      if (this.flakes.length) this._snow(dt, t);
      if (kind === 'rain' || kind === 'storm' || kind === 'drizzle') layer(0.8, () => this._glass(dt));
      else if (this.beads.length) layer(0.8, () => this._glass(dt, true));

      this._splashes(dt);
      this._front(dt, t, cover);
    }

    _drawSunMoon(cover, t) {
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
        // god rays, strongest when the clock stands in front of the sun
        const ra = sp.vis * clamp(1 - cover / 0.8, 0, 1) * (0.55 + this.occ * 0.6);
        if (ra > 0.02 && !this.reduce) {
          const R = Math.hypot(W, H);
          x.save();
          x.globalCompositeOperation = 'lighter';
          const g = x.createRadialGradient(px, py, m * 0.02, px, py, R * 0.9);
          g.addColorStop(0, `rgba(255,236,204,${0.13 * ra})`);
          g.addColorStop(0.35, `rgba(255,226,190,${0.05 * ra})`);
          g.addColorStop(1, 'rgba(255,220,180,0)');
          x.fillStyle = g;
          const rot = t * 0.012;
          x.beginPath();
          for (const r of this.rays) {
            const a0 = r.a + rot + Math.sin(t * 0.3 + r.a * 3) * 0.02;
            const w = r.w * (0.8 + 0.2 * Math.sin(t * 0.5 + r.a));
            x.moveTo(px, py);
            x.lineTo(px + Math.cos(a0 - w) * R, py + Math.sin(a0 - w) * R);
            x.lineTo(px + Math.cos(a0 + w) * R, py + Math.sin(a0 + w) * R);
            x.closePath();
          }
          x.fill();
          x.restore();
        }
        const g = x.createRadialGradient(px, py, 0, px, py, m * 0.6);
        g.addColorStop(0, `rgba(255,248,232,${0.6 * a})`);
        g.addColorStop(0.07, `rgba(255,236,200,${0.34 * a})`);
        g.addColorStop(0.4, `rgba(255,220,180,${0.08 * a})`);
        g.addColorStop(1, 'rgba(255,220,180,0)');
        x.fillStyle = g;
        x.fillRect(-W, -H, W * 3, H * 3);
        if (cover < 0.7) {
          x.fillStyle = `rgba(255,251,240,${0.95 * a * (1 - cover)})`;
          x.beginPath();
          x.arc(px, py, m * 0.026, 0, TAU);
          x.fill();
        }
      } else {
        const a = sp.vis * (1 - cover * 0.9);
        if (a < 0.02) return;
        const r = m * 0.026;
        const g = x.createRadialGradient(px, py, r, px, py, m * 0.34);
        g.addColorStop(0, `rgba(205,218,255,${0.2 * a})`);
        g.addColorStop(1, 'rgba(205,218,255,0)');
        x.fillStyle = g;
        x.fillRect(-W, -H, W * 3, H * 3);
        const ph = moonPhase(this.now());
        x.save();
        x.translate(px, py);
        x.fillStyle = `rgba(200,210,240,${0.08 * a})`;
        x.beginPath();
        x.arc(0, 0, r, 0, TAU);
        x.fill();
        const waxing = ph < 0.5;
        const k = Math.cos(TAU * ph);
        x.fillStyle = `rgba(246,242,230,${0.96 * a})`;
        x.shadowColor = 'rgba(220,228,255,0.8)';
        x.shadowBlur = r * 0.8;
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

    _meteors(dt, a0) {
      const x = this.x,
        W = this.W,
        H = this.H;
      this.nextMeteor -= dt;
      if (this.nextMeteor <= 0) {
        this.nextMeteor = rand(5, 14);
        const dir = Math.random() < 0.5 ? -1 : 1;
        const ang = rand(0.3, 0.6);
        const sp = rand(700, 1100);
        this.meteors.push({ x: rand(0.15, 0.85) * W, y: rand(0.02, 0.3) * H, vx: Math.cos(ang) * dir * sp, vy: Math.sin(ang) * sp, life: 1, len: rand(90, 180) });
      }
      for (const m of this.meteors) {
        m.life -= dt * 1.25;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        const sp = Math.hypot(m.vx, m.vy);
        const tx = m.x - (m.vx / sp) * m.len,
          ty = m.y - (m.vy / sp) * m.len;
        const g = x.createLinearGradient(m.x, m.y, tx, ty);
        const a = Math.sin(clamp(m.life, 0, 1) * Math.PI) * a0;
        g.addColorStop(0, `rgba(255,255,255,${(0.95 * a).toFixed(3)})`);
        g.addColorStop(1, 'rgba(200,215,255,0)');
        x.strokeStyle = g;
        x.lineWidth = 1.4;
        x.beginPath();
        x.moveTo(m.x, m.y);
        x.lineTo(tx, ty);
        x.stroke();
      }
      this.meteors = this.meteors.filter((m) => m.life > 0);
    }

    _fogBanks(dt) {
      const x = this.x,
        W = this.W,
        H = this.H;
      for (const f of this.fog) {
        f.x += f.v * dt;
        if (f.x > 1.4) f.x = -0.4;
        if (f.x < -0.4) f.x = 1.4;
        const R = f.r * Math.max(W, H);
        const g = x.createRadialGradient(f.x * W, f.y * H, 0, f.x * W, f.y * H, R);
        const col = this.cloudTint || [200, 200, 205];
        g.addColorStop(0, rgba(col, 0.2 * this.w.intensity));
        g.addColorStop(1, rgba(col, 0));
        x.fillStyle = g;
        x.fillRect(-W, -H, W * 3, H * 3);
      }
    }

    _rain(dt) {
      const x = this.x,
        H = this.H;
      const { kind, intensity, wind, windDir } = this.w;
      const drizzle = kind === 'drizzle';
      const dir = -Math.sin((windDir * Math.PI) / 180);
      const slant = clamp(wind / 14, 0, 0.55) * dir + 0.04;
      this.slant = slant;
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
        const [ox, oy] = this._off(0.6 + i * 0.5);
        x.strokeStyle = rgba(col, (drizzle ? 0.14 : 0.1) + i * (drizzle ? 0.08 : 0.12) * (0.6 + intensity * 0.5) + this.flash * 0.2);
        x.lineWidth = drizzle ? 0.6 + i * 0.3 : 0.6 + i * 0.55;
        x.beginPath();
        for (const d of L) {
          x.moveTo(d.x + ox, d.y + oy);
          x.lineTo(d.x + ox - slant * len, d.y + oy - len);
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
        const [ox, oy] = this._off(0.5 + f.z * 1.4);
        const r = 0.7 + f.z * 2.8;
        x.globalAlpha = 0.35 + f.z * 0.55;
        x.beginPath();
        x.arc(f.x + ox, f.y + oy, r, 0, TAU);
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
        if (Math.random() < 0.8) this.bolt = { paths: this._boltPath(), life: 0.34 };
      }
      if (this.flashSeq) {
        this.flashT += dt;
        for (const s of this.flashSeq) if (this.flashT >= s && this.flashT - dt < s) this.flash = Math.max(this.flash, rand(0.6, 1));
        if (this.flashT > 0.3) this.flashSeq = null;
      }
      this.flash = Math.max(0, this.flash - dt * 4);
      if (this.bolt) {
        this.bolt.life -= dt;
        if (this.bolt.life <= 0) this.bolt = null;
        else {
          const x = this.x;
          const a = clamp(this.bolt.life / 0.34, 0, 1);
          x.save();
          x.strokeStyle = `rgba(240,244,255,${(0.95 * a).toFixed(3)})`;
          x.shadowColor = 'rgba(180,200,255,1)';
          x.shadowBlur = 22;
          x.lineJoin = 'round';
          for (const path of this.bolt.paths) {
            x.lineWidth = path.w;
            x.beginPath();
            path.p.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])));
            x.stroke();
          }
          x.restore();
        }
      }
    }

    _boltPath() {
      const W = this.W,
        H = this.H;
      const paths = [];
      const grow = (px, py, end, w, depth) => {
        const p = [[px, py]];
        while (py < end) {
          py += rand(10, 30);
          px += rand(-24, 24);
          p.push([px, py]);
          if (depth < 2 && Math.random() < 0.12) grow(px, py, py + rand(40, 140), w * 0.5, depth + 1);
        }
        paths.push({ p, w });
      };
      grow(rand(0.1, 0.9) * W, -10, rand(0.4, 0.75) * H, 2.2, 0);
      return paths;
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
      if (drying) {
        for (const b of this.beads) b.a -= dt * 0.2;
        this.beads = this.beads.filter((b) => b.a > 0);
      }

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
          for (const b of this.beads)
            if (b.a > 0 && Math.abs(b.x - R.x) < R.r + b.r && Math.abs(b.y - R.y) < R.r + b.r) {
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
        x.fillStyle = `rgba(0,0,0,${(0.16 * a).toFixed(3)})`;
        x.beginPath();
        x.ellipse(bx, by + r * 0.22, r, ry, 0, 0, TAU);
        x.fill();
        const g = x.createRadialGradient(bx - r * 0.25, by - r * 0.35, r * 0.1, bx, by, r);
        g.addColorStop(0, rgba(light, 0.06 * a));
        g.addColorStop(0.75, rgba(light, 0.18 * a));
        g.addColorStop(1, rgba(light, 0.38 * a));
        x.fillStyle = g;
        x.beginPath();
        x.ellipse(bx, by, r, ry, 0, 0, TAU);
        x.fill();
        x.fillStyle = `rgba(255,255,255,${(0.55 * a).toFixed(3)})`;
        x.beginPath();
        x.arc(bx - r * 0.35, by - r * 0.4, Math.max(0.45, r * 0.22), 0, TAU);
        x.fill();
      };
      for (const b of this.beads) {
        if (!drying) b.a = Math.min(1, b.a + dt * 1.5);
        drawBead(b.x, b.y, b.r, b.a);
      }
      for (const tr of this.trail) drawBead(tr.x, tr.y, tr.r, tr.a * 0.8);
      for (const R of this.runners) drawBead(R.x, R.y, R.r, 1, true);
    }

    /* rain bouncing off the clock's top edge */
    _splashes(dt) {
      const x = this.x;
      const { kind, intensity } = this.w;
      const h = this.housing;
      if (h && (kind === 'rain' || kind === 'storm') && !this.reduce) {
        const len = Math.hypot(h.p2.x - h.p1.x, h.p2.y - h.p1.y);
        let n = (len / 1000) * (24 + 80 * intensity) * dt;
        while (n > 0) {
          if (Math.random() < n) {
            const u = Math.random();
            const px = lerp(h.p1.x, h.p2.x, u),
              py = lerp(h.p1.y, h.p2.y, u) - 1;
            const k = 2 + Math.floor(Math.random() * 3);
            for (let i = 0; i < k; i++) this.splashes.push({ x: px, y: py, vx: rand(-70, 70) + (this.slant || 0) * 80, vy: rand(-170, -60), life: rand(0.25, 0.45), r: rand(0.6, 1.5) });
          }
          n -= 1;
        }
      }
      if (!this.splashes.length) return;
      const col = this.cloudTint ? mixc(this.cloudTint, [240, 245, 255], 0.6) : [230, 236, 245];
      for (const s of this.splashes) {
        s.life -= dt;
        s.vy += 900 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        x.fillStyle = rgba(col, Math.min(1, s.life * 3) * 0.75);
        x.beginPath();
        x.arc(s.x, s.y, s.r, 0, TAU);
        x.fill();
      }
      this.splashes = this.splashes.filter((s) => s.life > 0);
    }

    /* the out-of-focus layer in front of the clock */
    _front(dt, t, cover) {
      const x = this.fx,
        W = this.W,
        H = this.H;
      const { kind, intensity } = this.w;

      if (this.fdrops.length) {
        const slant = this.slant || 0.04;
        const col = this.cloudTint ? mixc(this.cloudTint, [235, 242, 255], 0.55) : [220, 228, 240];
        x.lineCap = 'round';
        for (const d of this.fdrops) {
          const v = 2000 + 1100 * d.z;
          d.y += v * dt;
          d.x += v * slant * dt;
          if (d.y > H + 260) Object.assign(d, this._fdrop(false));
          const [ox, oy] = this._off(-3 - d.z * 3);
          const len = 110 + d.z * 120;
          x.strokeStyle = rgba(col, 0.06 + d.z * 0.09 + this.flash * 0.25);
          x.lineWidth = 2 + d.z * 2.4;
          x.beginPath();
          x.moveTo(d.x + ox, d.y + oy);
          x.lineTo(d.x + ox - slant * len, d.y + oy - len);
          x.stroke();
        }
      }

      if (this.fflakes.length) {
        const dir = -Math.sin((this.w.windDir * Math.PI) / 180);
        for (const f of this.fflakes) {
          f.y += (70 + 70 * f.z) * dt;
          f.x += (Math.sin(t * f.f + f.p) * 40 + clamp(this.w.wind, 0, 12) * 10 * dir) * dt;
          if (f.y > H + 40) Object.assign(f, this._fflake(false));
          if (f.x > W + 40) f.x = -40;
          if (f.x < -40) f.x = W + 40;
          const [ox, oy] = this._off(-3 - f.z * 3);
          const r = 5 + f.z * 8;
          const cx = f.x + ox,
            cy = f.y + oy;
          const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
          g.addColorStop(0, `rgba(255,255,255,${(0.55 + f.z * 0.2).toFixed(3)})`);
          g.addColorStop(0.55, `rgba(255,255,255,${(0.25 + f.z * 0.1).toFixed(3)})`);
          g.addColorStop(1, 'rgba(255,255,255,0)');
          x.fillStyle = g;
          x.beginPath();
          x.arc(cx, cy, r, 0, TAU);
          x.fill();
        }
      }

      if (kind === 'fog') {
        const col = this.cloudTint || [200, 204, 210];
        for (const w of this.wisps) {
          w.x += w.v * dt;
          if (w.x > 1.4) {
            w.x = -0.6;
            w.y = rand(0.15, 0.95);
          }
          const [ox, oy] = this._off(-4);
          x.save();
          x.translate(w.x * W + ox, w.y * H + oy);
          x.scale(1, w.h / w.w);
          const R = w.w * W * 0.5;
          const g = x.createRadialGradient(0, 0, 0, 0, 0, R);
          g.addColorStop(0, rgba(col, 0.22 * intensity));
          g.addColorStop(1, rgba(col, 0));
          x.fillStyle = g;
          x.beginPath();
          x.arc(0, 0, R, 0, TAU);
          x.fill();
          x.restore();
        }
      }

      // sunlight: dust in the air and a lens flare
      const sp = this.sunPos;
      const sunAmt = sp.body === 'sun' ? sp.vis * Math.pow(1 - cover, 1.4) * this.dayLight : 0;
      const murky = kind === 'rain' || kind === 'storm' || kind === 'drizzle' || kind === 'snow' || kind === 'fog';
      if (sunAmt > 0.04 && !murky) {
        x.save();
        x.globalCompositeOperation = 'lighter';
        const [ox, oy] = this._off(-2.5);
        for (const m of this.motes) {
          m.x += m.vx * dt;
          m.y += m.vy * dt;
          if (m.y < -0.05) m.y = 1.05;
          if (m.x < -0.05) m.x = 1.05;
          if (m.x > 1.05) m.x = -0.05;
          const tw = 0.5 + 0.5 * Math.sin(t * 1.3 + m.p);
          x.fillStyle = `rgba(255,236,200,${(0.5 * sunAmt * tw).toFixed(3)})`;
          x.beginPath();
          x.arc(m.x * W + ox, m.y * H + oy, m.r, 0, TAU);
          x.fill();
        }
        x.restore();
        const a = sunAmt * (1 - this.occ * 0.9);
        if (a > 0.02) this._flare(a);
      }
    }

    _flare(a) {
      const x = this.fx,
        W = this.W,
        H = this.H;
      const m = Math.min(W, H);
      const sx = this.sunScreen.x,
        sy = this.sunScreen.y;
      const cx = W / 2 + this.par.y * this.ppd * 2,
        cy = H / 2;
      const vx = cx - sx,
        vy = cy - sy;
      x.save();
      x.globalCompositeOperation = 'lighter';

      // anamorphic streak
      x.save();
      x.translate(sx, sy);
      x.scale(1, 0.014);
      const R = W * 0.5;
      let g = x.createRadialGradient(0, 0, 0, 0, 0, R);
      g.addColorStop(0, `rgba(190,215,255,${(0.5 * a).toFixed(3)})`);
      g.addColorStop(0.3, `rgba(140,180,255,${(0.14 * a).toFixed(3)})`);
      g.addColorStop(1, 'rgba(120,160,255,0)');
      x.fillStyle = g;
      x.beginPath();
      x.arc(0, 0, R, 0, TAU);
      x.fill();
      x.restore();

      // core bloom
      g = x.createRadialGradient(sx, sy, 0, sx, sy, m * 0.12);
      g.addColorStop(0, `rgba(255,250,236,${(0.55 * a).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,240,210,0)');
      x.fillStyle = g;
      x.beginPath();
      x.arc(sx, sy, m * 0.12, 0, TAU);
      x.fill();

      for (const [k, r0, col, s, ring] of GHOSTS) {
        const gx = sx + vx * k,
          gy = sy + vy * k,
          r = r0 * m;
        g = x.createRadialGradient(gx, gy, 0, gx, gy, r);
        if (ring) {
          g.addColorStop(0, rgba(col, 0));
          g.addColorStop(0.72, rgba(col, s * 0.4 * a));
          g.addColorStop(0.9, rgba(col, s * a));
          g.addColorStop(1, rgba(col, 0));
        } else {
          g.addColorStop(0, rgba(col, s * a));
          g.addColorStop(0.7, rgba(col, s * 0.5 * a));
          g.addColorStop(1, rgba(col, 0));
        }
        x.fillStyle = g;
        x.beginPath();
        x.arc(gx, gy, r, 0, TAU);
        x.fill();
      }
      x.restore();
    }
  }

  FC.Scene = Scene;
})();
