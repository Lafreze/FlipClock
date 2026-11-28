/* FlipCard: a single split-flap card (can hold one or more glyphs).
   Board: a row of single-character cards that step through a character drum. */
(function () {
  const FC = (window.FC = window.FC || {});

  const TEMPLATE = `
    <div class="half top"><span class="glyph"></span><i class="shade"></i></div>
    <div class="half bottom"><span class="glyph"></span><i class="shade"></i></div>
    <div class="flap">
      <div class="half top front"><span class="glyph"></span><i class="shade"></i></div>
      <div class="half bottom back"><span class="glyph"></span><i class="shade"></i></div>
    </div>
    <div class="hinge"></div>`;

  class FlipCard {
    constructor(el, opts = {}) {
      this.el = el;
      this.duration = opts.duration || 700;
      this.soundVolume = opts.soundVolume == null ? 1 : opts.soundVolume;
      this.value = '';
      this.token = 0;
      el.classList.add('flip');
      el.insertAdjacentHTML('afterbegin', TEMPLATE);
      const q = (s) => el.querySelector(s);
      this.flap = q('.flap');
      this.g = {
        top: q(':scope > .half.top .glyph'),
        bottom: q(':scope > .half.bottom .glyph'),
        front: q('.flap .front .glyph'),
        back: q('.flap .back .glyph'),
      };
      this.s = {
        top: q(':scope > .half.top .shade'),
        bottom: q(':scope > .half.bottom .shade'),
        front: q('.flap .front .shade'),
        back: q('.flap .back .shade'),
      };
      this.anims = [];
      this._paint(opts.value == null ? '' : String(opts.value));
    }

    _paint(v) {
      this.g.top.textContent = v;
      this.g.bottom.textContent = v;
      this.g.front.textContent = v;
      this.g.back.textContent = v;
      this.value = v;
    }

    _settle(v) {
      this.anims.forEach((a) => a.cancel());
      this.anims = [];
      clearTimeout(this.tickTimer);
      this.flap.style.visibility = 'hidden';
      this._paint(v);
    }

    set(v, opts = {}) {
      v = String(v);
      if (this.pending != null) this._settle(this.pending);
      if (v === this.value) return;
      const from = this.value;
      const d = opts.duration || this.duration;

      if (opts.instant || d < 60) {
        this.pending = null;
        this._settle(v);
        return;
      }

      const tok = ++this.token;
      this.pending = v;
      this.g.top.textContent = v;
      this.g.bottom.textContent = from;
      this.g.front.textContent = from;
      this.g.back.textContent = v;
      this.flap.style.visibility = 'visible';

      const land = 0.76;
      const o = { duration: d, fill: 'forwards' };
      this.anims = [
        this.flap.animate(
          [
            { transform: 'rotateX(0deg)', easing: 'cubic-bezier(.42,0,.92,.5)' },
            { transform: 'rotateX(-180deg)', offset: land, easing: 'cubic-bezier(.2,.7,.4,1)' },
            { transform: 'rotateX(-163deg)', offset: 0.87, easing: 'cubic-bezier(.6,0,.8,.6)' },
            { transform: 'rotateX(-180deg)', offset: 0.95 },
            { transform: 'rotateX(-180deg)' },
          ],
          o
        ),
        this.s.front.animate([{ opacity: 0 }, { opacity: 0.55, offset: land / 2 }, { opacity: 0.55 }], o),
        this.s.back.animate([{ opacity: 0.6 }, { opacity: 0.6, offset: land / 2 }, { opacity: 0, offset: land }, { opacity: 0.08, offset: 0.87 }, { opacity: 0 }], o),
        this.s.top.animate([{ opacity: 0.5 }, { opacity: 0, offset: 0.55 }, { opacity: 0 }], o),
        this.s.bottom.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 0.42, offset: land - 0.04 }, { opacity: 0, offset: land + 0.04 }, { opacity: 0 }], o),
      ];
      if (FC.sound && this.soundVolume > 0) {
        this.tickTimer = setTimeout(() => FC.sound.tick(this.soundVolume), d * land);
      }
      this.anims[0].onfinish = () => {
        if (tok !== this.token) return;
        this.pending = null;
        this._settle(v);
      };
    }
  }

  const DRUM = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789°%:.-/+';

  class Board {
    constructor(el, n) {
      this.el = el;
      this.n = n;
      this.cells = [];
      for (let i = 0; i < n; i++) {
        const c = document.createElement('div');
        c.className = 'cell';
        el.appendChild(c);
        this.cells.push({ card: new FlipCard(c, { duration: 120, value: ' ', soundVolume: 0 }), ch: ' ', tok: 0 });
      }
    }

    static normalize(text, n) {
      const s = String(text)
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toUpperCase()
        .split('')
        .map((ch) => (DRUM.includes(ch) ? ch : ' '))
        .join('');
      return s.slice(0, n).padEnd(n, ' ');
    }

    /* left text and right text, right-aligned to the end of the row */
    compose(left, right = '') {
      const r = Board.normalize(right, this.n).trimEnd();
      const room = this.n - r.length - (r ? 1 : 0);
      const l = Board.normalize(left, this.n).trimEnd().slice(0, Math.max(0, room));
      return l.padEnd(this.n - r.length, ' ') + r;
    }

    show(text) {
      const t = Board.normalize(text, this.n);
      this.el.setAttribute('aria-label', t.trim().replace(/\s+/g, ' '));
      let lastTick = 0;
      [...t].forEach((target, i) => {
        const cell = this.cells[i];
        const tok = ++cell.tok;
        if (cell.ch === target) return;
        const step = () => {
          if (tok !== cell.tok) return;
          const a = DRUM.indexOf(cell.ch);
          const next = a < 0 ? target : DRUM[(a + 1) % DRUM.length];
          cell.ch = next;
          cell.card.set(next, { duration: 110 });
          const now = performance.now();
          if (FC.sound && now - lastTick > 34) {
            lastTick = now;
            FC.sound.tick(0.22);
          }
          if (next !== target) setTimeout(step, 74);
        };
        setTimeout(step, i * 26);
      });
    }
  }

  FC.FlipCard = FlipCard;
  FC.Board = Board;
})();
