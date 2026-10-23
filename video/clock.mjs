// A virtual clock for the page, installed before any of its scripts run.
//
// Every source of time the salon reads is replaced: performance.now, Date.now, timers,
// requestAnimationFrame, CSS animations and transitions, and AudioContext.currentTime.
// While loading, the clock follows real time. Once the recorder takes over, time moves only
// when it calls __vt.step(ms): one film frame at a time, however long that frame takes to
// render and save. So every frame is a perfect 1/30 s after the last, the 3D can be
// supersampled, and the waits on the model shrink by themselves (they run in real time while
// the film's time crawls).
//
// Her voice is logged as the page schedules it (every AudioBufferSourceNode it starts, with
// its samples and the film time it starts at), so the soundtrack is rebuilt sample-exact.
export function virtualClock() {
  const real = {
    now: performance.now.bind(performance),
    dateNow: Date.now,
    setTimeout: window.setTimeout.bind(window),
    setInterval: window.setInterval.bind(window),
    clearInterval: window.clearInterval.bind(window),
    raf: window.requestAnimationFrame.bind(window),
  };
  const DATE0 = real.dateNow() - real.now();
  let vt = real.now();
  let manual = false;
  let seq = 1;
  const timers = new Map(); // id -> { at, fn, args, every }
  let frames = []; // rAF callbacks waiting for the next frame
  const anims = new WeakMap();

  performance.now = () => vt;
  Date.now = () => Math.floor(DATE0 + vt);
  window.setTimeout = (fn, ms = 0, ...args) => {
    const id = seq++;
    timers.set(id, { at: vt + Math.max(0, +ms || 0), fn, args, every: 0 });
    return id;
  };
  window.setInterval = (fn, ms = 0, ...args) => {
    const id = seq++;
    const every = Math.max(1, +ms || 0);
    timers.set(id, { at: vt + every, fn, args, every });
    return id;
  };
  window.clearTimeout = window.clearInterval = (id) => void timers.delete(id);
  window.requestAnimationFrame = (fn) => {
    const id = seq++;
    frames.push({ id, fn });
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    frames = frames.filter((f) => f.id !== id);
  };

  // the audio clock follows film time; real playback is irrelevant (the film is silent here)
  const created = new WeakMap();
  const ctxTime = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, "currentTime");
  Object.defineProperty(BaseAudioContext.prototype, "currentTime", {
    configurable: true,
    get() {
      if (!created.has(this)) created.set(this, vt - ctxTime.get.call(this) * 1000);
      return (vt - created.get(this)) / 1000;
    },
  });
  const voice = [];
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, duration) {
    const b = this.buffer;
    if (b && b.length > 32) {
      const ctx = this.context;
      const now = ctx.currentTime;
      const at = Math.max(when || 0, now);
      voice.push({ vt: created.get(ctx) + at * 1000, rate: b.sampleRate, pcm: b.getChannelData(0).slice(Math.floor(offset * b.sampleRate)), node: this });
    }
    return start.call(this, when, offset, ...(duration === undefined ? [] : [duration]));
  };
  const stop = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.stop = function (when) {
    const v = voice.find((x) => x.node === this);
    if (v) v.stoppedAt = vt; // hushed: cut it there
    return stop.call(this, when);
  };

  function fireTimers(until) {
    for (;;) {
      let next = null;
      for (const [id, t] of timers) if (t.at <= until && (!next || t.at < next[1].at)) next = [id, t];
      if (!next) return;
      const [id, t] = next;
      vt = Math.max(vt, t.at);
      if (t.every) t.at += t.every;
      else timers.delete(id);
      try {
        if (typeof t.fn === "function") t.fn(...t.args);
        else (0, eval)(String(t.fn));
      } catch (e) {
        console.error(e);
      }
    }
  }

  function seekAnimations() {
    for (const a of document.getAnimations()) {
      let s = anims.get(a);
      if (!s) {
        s = { base: a.currentTime ?? 0, vt0: vt };
        anims.set(a, s);
        a.pause();
      }
      a.currentTime = s.base + (vt - s.vt0) * (a.playbackRate || 1);
    }
  }

  async function step(ms) {
    const target = vt + ms;
    // timers due inside this frame, letting promise chains they start settle in between
    for (let guard = 0; guard < 50; guard++) {
      fireTimers(target);
      await new Promise((r) => real.setTimeout(r, 0));
      let due = false;
      for (const t of timers.values()) if (t.at <= target) due = true;
      if (!due) break;
    }
    vt = target;
    const run = frames;
    frames = [];
    for (const f of run) {
      try {
        f.fn(vt);
      } catch (e) {
        console.error(e);
      }
    }
    seekAnimations();
    // let the compositor take the new picture before anyone screenshots it
    await new Promise((r) => real.raf(() => r()));
  }

  // free-running while the page loads
  let last = real.now();
  let stepping = false;
  const free = real.setInterval(() => {
    if (manual || stepping) return;
    const now = real.now();
    stepping = true;
    void step(now - last).finally(() => (stepping = false));
    last = now;
  }, 16);

  window.__vt = {
    step,
    takeOver() {
      manual = true;
      real.clearInterval(free);
    },
    now: () => vt,
    voiceCount: () => voice.length,
    /** her voice since `from` (film ms), as 16-bit PCM in base64, with start times */
    voice(from = 0) {
      return voice
        .filter((v) => v.vt >= from)
        .map((v) => {
          let pcm = v.pcm;
          if (v.stoppedAt !== undefined) pcm = pcm.subarray(0, Math.max(0, Math.floor(((v.stoppedAt - v.vt) / 1000) * v.rate)));
          const i16 = new Int16Array(pcm.length);
          for (let i = 0; i < pcm.length; i++) i16[i] = Math.max(-1, Math.min(1, pcm[i])) * 32767;
          const bytes = new Uint8Array(i16.buffer);
          let bin = "";
          for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          return { t: (v.vt - from) / 1000, rate: v.rate, data: btoa(bin) };
        });
    },
  };
}
