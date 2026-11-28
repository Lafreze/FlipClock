/* A synthesized flap click: a short band-passed noise burst plus a low thunk. */
(function () {
  const FC = (window.FC = window.FC || {});

  FC.sound = {
    enabled: false,
    ctx: null,
    buf: null,

    ensure() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
        const len = Math.floor(this.ctx.sampleRate * 0.06);
        this.buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    },

    setEnabled(on) {
      this.enabled = !!on;
      if (on) this.ensure();
    },

    tick(vol = 1) {
      if (!this.enabled || document.hidden) return;
      const c = this.ensure();
      if (!c) return;
      const t = c.currentTime;

      const src = c.createBufferSource();
      src.buffer = this.buf;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2200 + Math.random() * 900;
      bp.Q.value = 1.1;
      const g = c.createGain();
      g.gain.setValueAtTime(0.32 * vol, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.05);
      src.connect(bp).connect(g).connect(c.destination);
      src.start(t);
      src.stop(t + 0.07);

      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(170, t);
      o.frequency.exponentialRampToValueAtTime(60, t + 0.06);
      const g2 = c.createGain();
      g2.gain.setValueAtTime(0.14 * vol, t);
      g2.gain.exponentialRampToValueAtTime(0.0008, t + 0.08);
      o.connect(g2).connect(c.destination);
      o.start(t);
      o.stop(t + 0.09);
    },
  };
})();
