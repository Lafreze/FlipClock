(function () {
  const FC = window.FC;
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* Settings --------------------------------------------------------------- */
  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem('flipclock:' + k);
        return v ? JSON.parse(v) : d;
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem('flipclock:' + k, JSON.stringify(v));
      } catch (e) {}
    },
  };
  const settings = Object.assign({ material: 'graphite', h12: false, seconds: true, sound: false, preview: 'live' }, store.get('settings', {}));
  if (params.get('material')) settings.material = params.get('material');
  if (params.get('weather')) settings.preview = params.get('weather');
  settings.sound = false; // audio needs a fresh user gesture each visit
  let place = store.get('place', null);

  /* Build the object ------------------------------------------------------- */
  const slices = $('#slices');
  const N_SLICES = 12;
  for (let i = 1; i < N_SLICES; i++) {
    const s = document.createElement('div');
    s.className = 'slice';
    s.style.transform = `translateZ(calc(var(--depth) * ${(i / N_SLICES - 0.5).toFixed(3)}))`;
    slices.appendChild(s);
  }

  const hours = new FC.FlipCard($('#hours'), { duration: reduce ? 240 : 760 });
  const minutes = new FC.FlipCard($('#minutes'), { duration: reduce ? 240 : 760 });
  const seconds = new FC.FlipCard($('#seconds'), { duration: reduce ? 200 : 600, soundVolume: 0.55 });
  const board = new FC.Board($('#board'), 20);
  const scene = new FC.Scene($('#weather'), $('#front'));
  if (params.get('hour')) {
    const d = new Date();
    const h = parseFloat(params.get('hour'));
    d.setHours(Math.floor(h), Math.round((h % 1) * 60), 0, 0);
    scene.timeOffset = d.getTime() - Date.now();
  }

  /* Time ------------------------------------------------------------------- */
  const pad = (n) => String(n).padStart(2, '0');
  let last = {};
  function tickClock() {
    const d = new Date();
    let h = d.getHours();
    let mer = '';
    if (settings.h12) {
      mer = h < 12 ? 'AM' : 'PM';
      h = h % 12 || 12;
    }
    const t = { h: settings.h12 ? String(h) : pad(h), m: pad(d.getMinutes()), s: pad(d.getSeconds()), mer };
    const first = !last.m;
    if (!introBusy) {
      if (t.h !== last.h) hours.set(t.h, { instant: first });
      if (t.m !== last.m) minutes.set(t.m, { instant: first });
    }
    if (t.s !== last.s && settings.seconds) seconds.set(t.s, { instant: first });
    if (t.mer !== last.mer) $('#meridiem').textContent = t.mer;
    last = t;
  }
  const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const dateLine = () => {
    const d = new Date();
    return board.compose(`${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`, String(d.getFullYear()));
  };

  /* Weather ------------------------------------------------------------------ */
  let data = null;
  let messages = [];
  let msgIndex = 0;
  const fmtTime = (unix) => {
    const d = new Date(unix * 1000);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const deg = (v) => (v == null || isNaN(v) ? '--' : Math.round(v)) + '°';

  function liveWeather() {
    if (!data) return null;
    const c = data.current;
    const desc = FC.describe(c.weather_code);
    let intensity = desc.intensity;
    if ((desc.kind === 'rain' || desc.kind === 'storm') && c.precipitation != null) intensity = clamp(Math.max(intensity, c.precipitation / 6), 0.25, 1);
    return { kind: desc.kind, intensity, cloud: c.cloud_cover ?? 50, en: desc.en, zh: desc.zh, isDay: !!c.is_day };
  }

  let sceneStarted = false;
  function applyScene() {
    const live = liveWeather();
    const pre = FC.PRESETS[settings.preview];
    const w = pre || live || { kind: 'clear', intensity: 0, cloud: 20 };
    if (!sceneStarted && w.kind === 'snow') snow = 0.4 + w.intensity * 0.6; // already snowing when you arrive
    if (data || pre) sceneStarted = true;
    scene.setWeather({
      kind: w.kind,
      intensity: w.intensity,
      cloud: w.cloud,
      wind: data ? data.current.wind_speed_10m : 3,
      windDir: data ? data.current.wind_direction_10m : 270,
    });
    scene._updateColors(1);
    const isDay = scene.sunPos.body !== 'moon';
    $('#miniIcon').innerHTML = FC.icon(w.kind, isDay, w.cloud);
  }

  function todayIndex() {
    if (!data) return 0;
    const now = Date.now() / 1000;
    const i = data.daily.time.findIndex((t, k) => now >= t && now < (data.daily.time[k + 1] || t + 86400));
    return Math.max(0, i);
  }

  function buildMessages() {
    const placeName = (place && (place.name || place.nameZh)) || 'HERE';
    if (!data) {
      messages = [board.compose(placeName, ''), dateLine(), board.compose('NO WEATHER DATA', '')];
      return;
    }
    const c = data.current;
    const desc = FC.describe(c.weather_code);
    const di = todayIndex();
    const d = data.daily;
    const now = Date.now() / 1000;
    const rise = d.sunrise[di],
      set = d.sunset[di];
    let sunMsg;
    if (now < rise) sunMsg = board.compose('SUNRISE', fmtTime(rise));
    else if (now < set) sunMsg = board.compose('SUNSET', fmtTime(set));
    else sunMsg = board.compose('SUNRISE', fmtTime(d.sunrise[di + 1] || rise + 86400));
    messages = [
      board.compose(placeName, deg(c.temperature_2m)),
      dateLine(),
      board.compose(desc.en, `H${Math.round(d.temperature_2m_max[di])} L${Math.round(d.temperature_2m_min[di])}`),
      board.compose('FEELS LIKE', deg(c.apparent_temperature)),
      sunMsg,
      board.compose('HUMIDITY', Math.round(c.relative_humidity_2m) + '%'),
      board.compose('WIND', c.wind_speed_10m.toFixed(1) + ' M/S'),
    ];
  }

  function showNextMessage(force) {
    if (!messages.length) return;
    if (!force) msgIndex = (msgIndex + 1) % messages.length;
    board.show(messages[msgIndex]);
  }

  function renderForecast() {
    const el = $('#forecast');
    if (!data) {
      el.innerHTML = '<p class="fc-empty">暂时读不到天气。检查网络后，时钟会每 15 分钟自动重试。</p>';
      return;
    }
    const c = data.current;
    const desc = FC.describe(c.weather_code);
    const di = todayIndex();
    const d = data.daily;
    const h = data.hourly;
    const now = Date.now() / 1000;
    const start = Math.max(0, h.time.findIndex((t) => t > now - 1800));
    const cols = [];
    for (let k = 0; k < 8; k++) {
      const i = start + k * 2;
      if (i >= h.time.length) break;
      const hd = FC.describe(h.weather_code[i]);
      const p = h.precipitation_probability ? h.precipitation_probability[i] || 0 : 0;
      const label = k === 0 ? '现在' : `${new Date(h.time[i] * 1000).getHours()}时`;
      cols.push(`<div class="fc-h"><time>${label}</time><span class="ic">${FC.icon(hd.kind, !!h.is_day[i], h.cloud_cover ? h.cloud_cover[i] : 0)}</span><b>${deg(h.temperature_2m[i])}</b><span class="pp" title="降水概率 ${p}%"><i style="height:${p}%"></i></span></div>`);
    }
    const set = d.sunset[di],
      rise = d.sunrise[di];
    const sunLabel = now < rise ? ['日出', fmtTime(rise)] : now < set ? ['日落', fmtTime(set)] : ['日出', fmtTime(d.sunrise[di + 1] || rise + 86400)];
    const placeZh = (place && (place.nameZh || place.name)) || '';
    el.innerHTML = `
      <div class="fc-head">
        <div class="fc-now">
          <div class="fc-temp">${deg(c.temperature_2m)}</div>
          <div><div class="fc-cond">${desc.zh}</div><div class="fc-place">${placeZh}<br>最高 ${deg(d.temperature_2m_max[di])}，最低 ${deg(d.temperature_2m_min[di])}</div></div>
        </div>
        <dl class="fc-stats">
          <div><dt>体感</dt><dd>${deg(c.apparent_temperature)}</dd></div>
          <div><dt>湿度</dt><dd>${Math.round(c.relative_humidity_2m)}%</dd></div>
          <div><dt>风速</dt><dd>${c.wind_speed_10m.toFixed(1)} m/s</dd></div>
          <div><dt>${sunLabel[0]}</dt><dd>${sunLabel[1]}</dd></div>
        </dl>
      </div>
      <div class="fc-hours">${cols.join('')}</div>`;
  }

  function updateSub() {
    const name = (place && (place.nameZh || place.name)) || '';
    if (!data) {
      $('#locCurrent').textContent = name ? `当前位置：${name}，天气暂不可用` : '天气暂不可用';
      return;
    }
    const live = liveWeather();
    $('#locCurrent').textContent = `当前位置：${name}，${live.zh} ${deg(data.current.temperature_2m)}`;
    $('#miniTemp').textContent = deg(data.current.temperature_2m);
  }

  function applyData() {
    if (data) {
      const di = todayIndex();
      scene.setSun(data.daily.sunrise[di] * 1000, data.daily.sunset[di] * 1000);
    }
    applyScene();
    buildMessages();
    renderForecast();
    updateSub();
    showNextMessage(true);
  }

  async function refreshWeather() {
    try {
      if (params.has('demo')) {
        place = place || { name: 'TOKYO', nameZh: '东京', lat: 35.68, lon: 139.69 };
        data = FC.weatherApi.mock(params.get('weather') || 'rain');
      } else {
        if (!place) {
          try {
            place = await FC.weatherApi.locateByNetwork();
          } catch (e) {
            place = { name: 'TOKYO', nameZh: '东京', lat: 35.6762, lon: 139.6503, source: 'default' };
          }
          store.set('place', place);
        }
        data = await FC.weatherApi.forecast(place.lat, place.lon);
      }
    } catch (e) {
      console.warn('[flipclock] weather unavailable', e);
    }
    applyData();
  }

  /* 3D tilt --------------------------------------------------------------------- */
  const rig = $('#rig');
  const object = $('#object');
  const shadow = $('#floorShadow');
  const BASE_X = 7; // look slightly down onto the clock, so its top (and any snow) shows
  let target = { x: BASE_X, y: 0 },
    cur = { x: BASE_X, y: 0 },
    lastMove = -1e9;
  addEventListener('pointermove', (e) => {
    wake();
    if (e.pointerType === 'touch' || reduce) return;
    target.y = (e.clientX / innerWidth - 0.5) * 26;
    target.x = BASE_X - (e.clientY / innerHeight - 0.5) * 14;
    lastMove = performance.now();
  });
  document.addEventListener('pointerleave', () => (lastMove = -1e9));

  let lastT = performance.now();
  function frame(now) {
    const dt = (now - lastT) / 1000;
    lastT = now;
    if (now - lastMove > 5000 && !reduce) {
      target.y = Math.sin(now / 5600) * 8;
      target.x = BASE_X + Math.sin(now / 7900) * 2.5;
    }
    const k = 1 - Math.pow(0.0015, Math.min(dt, 0.1));
    cur.x += (target.x - cur.x) * k;
    cur.y += (target.y - cur.y) * k;
    rig.style.transform = `rotateX(${cur.x.toFixed(2)}deg) rotateY(${cur.y.toFixed(2)}deg)`;
    const sunShift = (0.5 - scene.sunPos.x) * 16 * scene.sunPos.vis * (0.3 + scene.light);
    shadow.style.transform = `translateY(calc(var(--u) * 25)) translateX(calc(var(--u) * ${(-cur.y * 0.35 + sunShift).toFixed(2)})) scaleX(${(1 - Math.abs(cur.y) / 160).toFixed(3)})`;
    shadow.style.opacity = (0.45 + scene.light * 0.45).toFixed(3);

    scene.setParallax(cur.y, cur.x - BASE_X);
    if (++frameNo % 3 === 0) readHousing();
    updateSnow(dt);
    scene.frame(dt);
    // the housing catches light from wherever the sun or moon sits in the window
    const sp = scene.sunPos;
    rs.setProperty('--lx', (sp.x * 100 - cur.y * 2.2).toFixed(1) + '%');
    rs.setProperty('--ly', (sp.y * 100 - 55 + cur.x * 2.5).toFixed(1) + '%');
    rs.setProperty('--flash', scene.flash.toFixed(3));
    rs.setProperty('--ty', cur.y.toFixed(2));
    const lume = Math.round((1 - Math.min(1, scene.light * 1.6)) * 100) / 100;
    if (lume !== lastLume) {
      lastLume = lume;
      rs.setProperty('--lume', lume);
    }
    flashEl.style.opacity = (scene.flash * 0.5).toFixed(3);

    tickClock();
    requestAnimationFrame(frame);
  }
  const flashEl = $('#flash');
  let frameNo = 0;
  let lastLume = -1;

  // where the clock's front top edge is on screen (rain bounces off it, it hides the sun)
  const cornerL = $('#cornerL'),
    cornerR = $('#cornerR'),
    frontFace = $('.face.front');
  function readHousing() {
    if (object.classList.contains('turned')) {
      const r = frontFace.getBoundingClientRect();
      scene.setHousing({ rect: r, p1: { x: r.left + r.width * 0.06, y: r.top }, p2: { x: r.right - r.width * 0.06, y: r.top } });
      return;
    }
    const a = cornerL.getBoundingClientRect(),
      b = cornerR.getBoundingClientRect();
    scene.setHousing({ rect: frontFace.getBoundingClientRect(), p1: { x: a.left, y: a.top }, p2: { x: b.left, y: b.top } });
  }

  // snow settles on the clock while it snows, and melts away after
  var snow = 0;
  const snowPath = $('#snowPath');
  (function buildSnow() {
    const pts = [];
    const N = 34;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const taper = Math.min(1, Math.min(u, 1 - u) / 0.09);
      const h = (0.62 + 0.25 * Math.sin(u * 17.3) * Math.sin(u * 5.1 + 1) + Math.random() * 0.13) * Math.pow(taper, 0.7);
      pts.push([u * 200, 20 - h * 19]);
    }
    let d = 'M0 20 L' + pts[0][0] + ' ' + pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1],
        [x1, y1] = pts[i];
      d += ` Q${x0.toFixed(1)} ${y0.toFixed(1)} ${((x0 + x1) / 2).toFixed(1)} ${((y0 + y1) / 2).toFixed(1)}`;
    }
    d += ' L200 20 Z';
    snowPath.setAttribute('d', d);
  })();
  function updateSnow(dt) {
    const w = scene.w;
    const target = w.kind === 'snow' ? 0.35 + w.intensity * 0.65 : 0;
    const rate = target > snow ? 0.03 + w.intensity * 0.05 : 0.025;
    snow = target > snow ? Math.min(target, snow + rate * dt) : Math.max(target, snow - rate * dt);
    rs.setProperty('--snow', snow.toFixed(3));
  }
  const rs = document.documentElement.style;

  /* Flip to the back --------------------------------------------------------------- */
  function turn() {
    object.classList.toggle('turned');
    const back = object.classList.contains('turned');
    object.setAttribute('aria-label', back ? '翻回时钟' : '翻转时钟，查看天气详情');
    if (FC.sound.enabled) setTimeout(() => FC.sound.tick(0.9), 620);
  }
  object.addEventListener('click', turn);
  object.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      turn();
    }
  });
  $('#flipBtn').addEventListener('click', turn);

  /* Fullscreen ------------------------------------------------------------------------- */
  function toggleFull() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
  }
  $('#fullBtn').addEventListener('click', toggleFull);

  /* Settings panel ----------------------------------------------------------------------- */
  const panel = $('#panel');
  const settingsBtn = $('#settingsBtn');
  function openPanel(open) {
    panel.hidden = !open;
    settingsBtn.setAttribute('aria-expanded', String(open));
  }
  settingsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openPanel(panel.hidden);
  });
  document.addEventListener('pointerdown', (e) => {
    if (!panel.hidden && !panel.contains(e.target) && !settingsBtn.contains(e.target)) openPanel(false);
  });

  function applySettings() {
    document.body.dataset.material = settings.material;
    document.body.classList.toggle('no-seconds', !settings.seconds);
    FC.sound.setEnabled(settings.sound);
    document.querySelectorAll('.seg').forEach((seg) => {
      const v = String(settings[seg.dataset.key]);
      seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
    });
    const save = Object.assign({}, settings);
    delete save.sound;
    store.set('settings', save);
  }
  document.querySelectorAll('.seg').forEach((seg) => {
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const key = seg.dataset.key;
      let v = b.dataset.v;
      if (v === 'true' || v === 'false') v = v === 'true';
      setSetting(key, v);
    });
  });
  function setSetting(key, v) {
    settings[key] = v;
    applySettings();
    if (key === 'h12') last.h = undefined;
    if (key === 'seconds' && v) last.s = undefined;
    if (key === 'preview') {
      applyScene();
      updateSub();
      const pre = FC.PRESETS[v];
      if (pre) board.show(board.compose('WINDOW', pre.en));
      else showNextMessage(true);
    }
  }

  // location search
  const results = $('#results');
  const status = $('#locStatus');
  $('#searchForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = $('#searchInput').value.trim();
    if (!q) return;
    status.textContent = '正在搜索…';
    results.innerHTML = '';
    try {
      const list = await FC.weatherApi.search(q);
      status.textContent = list.length ? '' : `没有找到“${q}”，换个写法试试，比如英文名。`;
      list.forEach((r) => {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        b.innerHTML = `<span></span><small></small>`;
        b.firstChild.textContent = r.nameZh;
        b.lastChild.textContent = r.detail;
        b.addEventListener('click', async () => {
          status.textContent = '正在切换…';
          r.name = await FC.weatherApi.latinName(r);
          setPlace(r);
        });
        li.appendChild(b);
        results.appendChild(li);
      });
    } catch (err) {
      status.textContent = '搜索失败，请检查网络连接。';
    }
  });
  $('#preciseBtn').addEventListener('click', async () => {
    status.textContent = '正在请求位置权限…';
    try {
      setPlace(await FC.weatherApi.locatePrecise());
    } catch (e) {
      status.textContent = e && e.code === 1 ? '浏览器拒绝了定位。可以在地址栏的权限设置里允许，或直接搜索城市。' : '暂时无法获取精确位置，请直接搜索城市。';
    }
  });
  $('#autoBtn').addEventListener('click', async () => {
    status.textContent = '正在按网络定位…';
    try {
      setPlace(await FC.weatherApi.locateByNetwork());
    } catch (e) {
      status.textContent = '网络定位失败，请直接搜索城市。';
    }
  });
  function setPlace(p) {
    place = { lat: p.lat, lon: p.lon, name: p.name || '', nameZh: p.nameZh || p.name || '', id: p.id, source: p.source || 'search' };
    store.set('place', place);
    results.innerHTML = '';
    $('#searchInput').value = '';
    status.textContent = `已切换到 ${place.nameZh}`;
    refreshWeather();
  }

  /* Keyboard and idle ------------------------------------------------------------------------- */
  const MATERIALS = ['graphite', 'porcelain', 'frost'];
  const PREVIEWS = ['live', 'clear', 'clouds', 'rain', 'storm', 'snow', 'fog'];
  addEventListener('keydown', (e) => {
    wake();
    if (e.target.closest && e.target.closest('input')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'f') toggleFull();
    else if (k === 't') turn();
    else if (k === 'm') setSetting('material', MATERIALS[(MATERIALS.indexOf(settings.material) + 1) % MATERIALS.length]);
    else if (k === 'w') setSetting('preview', PREVIEWS[(PREVIEWS.indexOf(settings.preview) + 1) % PREVIEWS.length]);
    else if (k === 's') setSetting('sound', !settings.sound);
    else if (k === 'escape') openPanel(false);
  });
  let idleTimer;
  function wake() {
    document.body.classList.remove('idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (panel.hidden) document.body.classList.add('idle');
    }, 3000);
  }

  window.__flipclock = { hours, minutes, seconds, board, scene }; // handy for tinkering in devtools

  /* Opening: the clock swings in, the cards spin up to the time --------------- */
  function intro() {
    const stage = $('#stage');
    document.body.classList.remove('intro');
    if (reduce) return;
    stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: 'ease-out' });
    object.animate(
      [
        { transform: 'translateY(calc(var(--u) * 14)) translateZ(calc(var(--u) * -60)) rotateX(68deg) rotateY(-24deg)' },
        { transform: 'none' },
      ],
      { duration: 2100, easing: 'cubic-bezier(.16,1,.3,1)' }
    );
    const spin = (card, final, n, delay) => {
      for (let i = 0; i < n; i++) setTimeout(() => card.set(String(Math.floor(Math.random() * 90 + 10)), { duration: 150 }), delay + i * 110);
      setTimeout(() => {
        card.set(final(), { duration: 700 });
      }, delay + n * 110);
    };
    const now = () => {
      const d = new Date();
      let h = d.getHours();
      if (settings.h12) h = h % 12 || 12;
      return { h: settings.h12 ? String(h) : pad(h), m: pad(d.getMinutes()) };
    };
    introBusy = true;
    hours.set('  ', { instant: true });
    minutes.set('  ', { instant: true });
    spin(hours, () => now().h, 7, 500);
    spin(minutes, () => now().m, 9, 650);
    setTimeout(() => {
      introBusy = false;
      last = {};
      last.m = '__';
    }, 650 + 10 * 110 + 760);
  }
  let introBusy = false;

  /* Start ------------------------------------------------------------------------------------ */
  applySettings();
  tickClock();
  intro();
  applyScene();
  buildMessages();
  showNextMessage(true);
  requestAnimationFrame(frame);
  wake();
  refreshWeather();
  setInterval(refreshWeather, 15 * 60e3);
  setInterval(() => {
    buildMessages();
    showNextMessage(false);
  }, 9000);
  setInterval(() => applyScene(), 60e3);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) last = {};
  });
})();
