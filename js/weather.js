/* Weather data: Open-Meteo forecast + geocoding, BigDataCloud for IP / reverse lookup.
   No API keys are needed. */
(function () {
  const FC = (window.FC = window.FC || {});

  // WMO weather interpretation codes → scene kind, intensity, English (board) and Chinese (back face)
  const CODES = {
    0: ['clear', 0, 'CLEAR SKY', '晴'],
    1: ['clear', 0, 'MAINLY CLEAR', '晴间少云'],
    2: ['clouds', 0, 'PARTLY CLOUDY', '多云'],
    3: ['overcast', 0, 'OVERCAST', '阴'],
    45: ['fog', 0.6, 'FOG', '雾'],
    48: ['fog', 0.75, 'RIME FOG', '雾凇'],
    51: ['drizzle', 0.25, 'LIGHT DRIZZLE', '小毛毛雨'],
    53: ['drizzle', 0.38, 'DRIZZLE', '毛毛雨'],
    55: ['drizzle', 0.5, 'DENSE DRIZZLE', '浓毛毛雨'],
    56: ['drizzle', 0.35, 'FREEZING DRIZZLE', '冻毛毛雨'],
    57: ['drizzle', 0.5, 'FREEZING DRIZZLE', '冻毛毛雨'],
    61: ['rain', 0.4, 'LIGHT RAIN', '小雨'],
    63: ['rain', 0.68, 'RAIN', '中雨'],
    65: ['rain', 1, 'HEAVY RAIN', '大雨'],
    66: ['rain', 0.5, 'FREEZING RAIN', '冻雨'],
    67: ['rain', 0.8, 'FREEZING RAIN', '冻雨'],
    71: ['snow', 0.4, 'LIGHT SNOW', '小雪'],
    73: ['snow', 0.68, 'SNOW', '中雪'],
    75: ['snow', 1, 'HEAVY SNOW', '大雪'],
    77: ['snow', 0.3, 'SNOW GRAINS', '米雪'],
    80: ['rain', 0.45, 'LIGHT SHOWERS', '小阵雨'],
    81: ['rain', 0.7, 'SHOWERS', '阵雨'],
    82: ['rain', 1, 'HEAVY SHOWERS', '强阵雨'],
    85: ['snow', 0.6, 'SNOW SHOWERS', '阵雪'],
    86: ['snow', 1, 'SNOW SHOWERS', '强阵雪'],
    95: ['storm', 0.8, 'THUNDERSTORM', '雷阵雨'],
    96: ['storm', 0.9, 'STORM AND HAIL', '雷暴伴冰雹'],
    99: ['storm', 1, 'STORM AND HAIL', '雷暴伴冰雹'],
  };

  FC.describe = function (code) {
    const c = CODES[code] || CODES[3];
    return { kind: c[0], intensity: c[1], en: c[2], zh: c[3] };
  };

  // Presets used by the "weather effect" preview switch
  FC.PRESETS = {
    clear: { kind: 'clear', intensity: 0, cloud: 4, en: 'CLEAR SKY', zh: '晴' },
    clouds: { kind: 'clouds', intensity: 0, cloud: 55, en: 'PARTLY CLOUDY', zh: '多云' },
    rain: { kind: 'rain', intensity: 0.72, cloud: 96, en: 'RAIN', zh: '雨' },
    storm: { kind: 'storm', intensity: 0.92, cloud: 100, en: 'THUNDERSTORM', zh: '雷雨' },
    snow: { kind: 'snow', intensity: 0.7, cloud: 92, en: 'SNOW', zh: '雪' },
    fog: { kind: 'fog', intensity: 0.7, cloud: 85, en: 'FOG', zh: '雾' },
  };

  async function getJSON(url, ms = 9000) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally {
      clearTimeout(t);
    }
  }

  const BDC = 'https://api.bigdatacloud.net/data/reverse-geocode-client';
  const pickName = (d) => d.city || d.locality || d.principalSubdivision || d.countryName || '';

  FC.weatherApi = {
    /* Approximate location from the network address. No permission prompt. */
    async locateByNetwork() {
      const [en, zh] = await Promise.all([getJSON(`${BDC}?localityLanguage=en`), getJSON(`${BDC}?localityLanguage=zh`).catch(() => null)]);
      if (en.latitude == null) throw new Error('no location');
      return { lat: en.latitude, lon: en.longitude, name: pickName(en), nameZh: zh ? pickName(zh) : pickName(en), source: 'network' };
    },

    /* Precise location from the browser (asks for permission). */
    locatePrecise() {
      return new Promise((resolve, reject) => {
        if (!navigator.geolocation) return reject(new Error('unsupported'));
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            const { latitude: lat, longitude: lon } = pos.coords;
            let name = '',
              nameZh = '';
            try {
              const [en, zh] = await Promise.all([
                getJSON(`${BDC}?latitude=${lat}&longitude=${lon}&localityLanguage=en`),
                getJSON(`${BDC}?latitude=${lat}&longitude=${lon}&localityLanguage=zh`).catch(() => null),
              ]);
              name = pickName(en);
              nameZh = zh ? pickName(zh) : name;
            } catch (e) {}
            resolve({ lat, lon, name: name || 'HERE', nameZh: nameZh || '当前位置', source: 'precise' });
          },
          (err) => reject(err),
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 30 * 60e3 }
        );
      });
    },

    async search(q) {
      const zh = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=zh&format=json`);
      return (zh.results || []).map((r) => ({
        id: r.id,
        lat: r.latitude,
        lon: r.longitude,
        nameZh: r.name,
        detail: [r.admin1, r.country].filter(Boolean).join('，'),
      }));
    },

    /* Latin name for the split-flap board */
    async latinName(place) {
      try {
        const en = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place.nameZh)}&count=10&language=en&format=json`);
        const hit = (en.results || []).find((r) => r.id === place.id) || (en.results || [])[0];
        if (hit && /[A-Za-z]/.test(hit.name)) return hit.name;
      } catch (e) {}
      return /[A-Za-z]/.test(place.nameZh) ? place.nameZh : '';
    },

    async forecast(lat, lon) {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
        '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,is_day,precipitation' +
        '&hourly=temperature_2m,weather_code,precipitation_probability,is_day,cloud_cover' +
        '&daily=sunrise,sunset,temperature_2m_max,temperature_2m_min' +
        '&timezone=auto&timeformat=unixtime&forecast_days=3&wind_speed_unit=ms';
      return getJSON(url);
    },

    /* Offline sample data for ?demo */
    mock(kind = 'rain') {
      const now = Math.floor(Date.now() / 1000);
      const day0 = new Date();
      day0.setHours(0, 0, 0, 0);
      const d0 = Math.floor(day0.getTime() / 1000);
      const codeFor = { clear: 0, clouds: 2, rain: 63, storm: 95, snow: 73, fog: 45 }[kind] ?? 63;
      const hourly = { time: [], temperature_2m: [], weather_code: [], precipitation_probability: [], is_day: [], cloud_cover: [] };
      for (let i = 0; i < 72; i++) {
        const t = d0 + i * 3600;
        const h = i % 24;
        hourly.time.push(t);
        hourly.temperature_2m.push(9 + 5 * Math.sin(((h - 9) / 24) * Math.PI * 2) + (i > 30 ? 1 : 0));
        hourly.weather_code.push(i < 20 ? codeFor : [61, 3, 2, 1][Math.floor(i / 6) % 4]);
        hourly.precipitation_probability.push(Math.round(Math.max(0, 80 - Math.abs(i - 16) * 7)));
        hourly.is_day.push(h >= 6 && h < 17 ? 1 : 0);
        hourly.cloud_cover.push(80);
      }
      return {
        utc_offset_seconds: -day0.getTimezoneOffset() * 60,
        current: {
          time: now,
          temperature_2m: 12.4,
          apparent_temperature: 10.1,
          relative_humidity_2m: 82,
          weather_code: codeFor,
          cloud_cover: kind === 'clear' ? 4 : 92,
          wind_speed_10m: 4.2,
          wind_direction_10m: 250,
          is_day: 1,
          precipitation: 1.2,
        },
        hourly,
        daily: {
          time: [d0, d0 + 86400, d0 + 172800],
          sunrise: [d0 + 6 * 3600 + 22 * 60, d0 + 86400 + 6 * 3600 + 23 * 60, d0 + 172800 + 6 * 3600 + 24 * 60],
          sunset: [d0 + 16 * 3600 + 29 * 60, d0 + 86400 + 16 * 3600 + 29 * 60, d0 + 172800 + 16 * 3600 + 28 * 60],
          temperature_2m_max: [14.8, 15.6, 13.2],
          temperature_2m_min: [7.1, 8.0, 6.4],
        },
      };
    },
  };
})();
