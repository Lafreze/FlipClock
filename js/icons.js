/* Line icons for weather kinds, drawn on a 24px grid. */
(function () {
  const FC = (window.FC = window.FC || {});

  const sunRays = (cx, cy, r1, r2, from = 0, to = 8) =>
    Array.from({ length: to - from }, (_, j) => {
      const i = j + from;
      const a = (i * Math.PI) / 4;
      const f = (n) => n.toFixed(2);
      return `M${f(cx + Math.cos(a) * r1)} ${f(cy + Math.sin(a) * r1)}L${f(cx + Math.cos(a) * r2)} ${f(cy + Math.sin(a) * r2)}`;
    }).join('');

  const P = {
    sun: `<circle cx="12" cy="12" r="4"/><path d="${sunRays(12, 12, 6.6, 9)}"/>`,
    moon: `<path d="M19.5 14.6A7.6 7.6 0 1 1 9.4 4.5a6.1 6.1 0 0 0 10.1 10.1z"/>`,
    cloud: `<path d="M6.6 19h10.8a4.3 4.3 0 0 0 .5-8.57 6.2 6.2 0 0 0-11.9 1.2A3.7 3.7 0 0 0 6.6 19z"/>`,
    partSun: `<circle cx="8.5" cy="8.5" r="3"/><path d="${sunRays(8.5, 8.5, 4.9, 6.4, 3, 8)}"/><path d="M10.4 20h7.2a3.4 3.4 0 0 0 .3-6.78 4.7 4.7 0 0 0-8.9 1.2 2.8 2.8 0 0 0 1.4 5.58z"/>`,
    partMoon: `<path d="M12.3 9.6A4.6 4.6 0 1 1 6.2 3.5a3.7 3.7 0 0 0 6.1 6.1z"/><path d="M10.4 20h7.2a3.4 3.4 0 0 0 .3-6.78 4.7 4.7 0 0 0-8.9 1.2 2.8 2.8 0 0 0 1.4 5.58z"/>`,
    rainCloud: `<path d="M7.2 15h9.4a3.6 3.6 0 0 0 .4-7.18 5.3 5.3 0 0 0-10.2 1A3.1 3.1 0 0 0 7.2 15z"/>`,
    rain: `<path d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3"/>`,
    drizzle: `<path d="M8.5 18l-.4 1.2M12.5 18.5l-.4 1.2M16.5 18l-.4 1.2"/>`,
    snow: `<circle cx="8.5" cy="18.6" r=".9" fill="currentColor"/><circle cx="12.5" cy="20.4" r=".9" fill="currentColor"/><circle cx="16.5" cy="18.6" r=".9" fill="currentColor"/>`,
    bolt: `<path d="M13 15.5l-2.3 3.6h3l-2.2 3.6"/>`,
    fog: `<path d="M4 9h16M6 13h12M4 17h16"/>`,
  };

  FC.icon = function (kind, isDay = true, cloud = 0) {
    let body;
    switch (kind) {
      case 'clear':
        body = cloud > 22 ? (isDay ? P.partSun : P.partMoon) : isDay ? P.sun : P.moon;
        break;
      case 'clouds':
        body = isDay ? P.partSun : P.partMoon;
        break;
      case 'overcast':
        body = P.cloud;
        break;
      case 'fog':
        body = P.fog;
        break;
      case 'drizzle':
        body = P.rainCloud + P.drizzle;
        break;
      case 'rain':
        body = P.rainCloud + P.rain;
        break;
      case 'snow':
        body = P.rainCloud + P.snow;
        break;
      case 'storm':
        body = P.rainCloud + P.bolt;
        break;
      default:
        body = P.cloud;
    }
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  };
})();
