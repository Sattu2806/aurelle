"use client";

/**
 * The salon's sound: a slow, warm progression played live with WebAudio. A pad of detuned
 * triangles, now and then a soft electric-piano note, all through a synthesised room. No audio
 * files. It starts on the click that opens the doors and ducks whenever the consultant speaks.
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let duck: GainNode | null = null;
let timer: number | null = null;
let on = false;

// Dmaj9 → Bm11 → Gmaj7#11 → A6/9: unhurried, a little cinematic
const CHORDS = [
  [50, 57, 62, 64, 66, 69],
  [47, 54, 59, 61, 64, 66],
  [43, 50, 55, 59, 61, 66],
  [45, 52, 57, 59, 61, 66],
];
const BAR = 7.5; // seconds per chord

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

function room(ac: AudioContext) {
  // a generated impulse response: exponentially decaying noise, darker as it fades
  const len = Math.floor(ac.sampleRate * 3.2);
  const ir = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      lp += (Math.random() * 2 - 1 - lp) * (0.35 - 0.3 * t);
      d[i] = lp * Math.pow(1 - t, 2.6);
    }
  }
  const c = ac.createConvolver();
  c.buffer = ir;
  return c;
}

function pad(ac: AudioContext, dest: AudioNode, notes: number[], at: number) {
  for (const n of notes) {
    for (const det of [-6, 5]) {
      const o = ac.createOscillator();
      o.type = "triangle";
      o.frequency.value = hz(n);
      o.detune.value = det;
      const f = ac.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 900;
      const g = ac.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.022, at + 2.8);
      g.gain.setValueAtTime(0.022, at + BAR - 1.2);
      g.gain.linearRampToValueAtTime(0, at + BAR + 1.6);
      o.connect(f).connect(g).connect(dest);
      o.start(at);
      o.stop(at + BAR + 1.8);
    }
  }
}

function epiano(ac: AudioContext, dest: AudioNode, note: number, at: number, vel = 0.06) {
  // two-operator FM, the bell of a Rhodes
  const car = ac.createOscillator();
  const mod = ac.createOscillator();
  const mg = ac.createGain();
  const g = ac.createGain();
  car.frequency.value = hz(note);
  mod.frequency.value = hz(note) * 14;
  mg.gain.setValueAtTime(hz(note) * 1.8, at);
  mg.gain.exponentialRampToValueAtTime(1, at + 1.2);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vel, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0008, at + 3.8);
  mod.connect(mg).connect(car.frequency);
  car.connect(g).connect(dest);
  car.start(at);
  mod.start(at);
  car.stop(at + 4);
  mod.stop(at + 4);
}

function schedule(ac: AudioContext, dest: AudioNode, startBar: number) {
  let bar = startBar;
  let next = ac.currentTime + 0.1;
  const tick = () => {
    while (next < ac.currentTime + 2 * BAR) {
      const chord = CHORDS[bar % CHORDS.length];
      pad(ac, dest, chord, next);
      // a sparse melody over the top: two or three notes per chord, never the same twice
      const count = 2 + (bar % 2);
      for (let i = 0; i < count; i++) {
        const n = chord[2 + Math.floor(Math.random() * (chord.length - 2))] + 12;
        epiano(ac, dest, n, next + 0.6 + i * (BAR / (count + 0.5)) + Math.random() * 0.4, 0.035 + Math.random() * 0.025);
      }
      next += BAR;
      bar += 1;
    }
  };
  tick();
  timer = window.setInterval(tick, 2000);
}

/** Call from a click. */
export function startAmbience() {
  if (on) return;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx ??= new AC();
  void ctx.resume();
  master = ctx.createGain();
  master.gain.setValueAtTime(0, ctx.currentTime);
  master.gain.linearRampToValueAtTime(0.55, ctx.currentTime + 4);
  duck = ctx.createGain();
  const verb = room(ctx);
  const wet = ctx.createGain();
  wet.gain.value = 0.55;
  const dry = ctx.createGain();
  dry.gain.value = 0.45;
  duck.connect(dry).connect(master);
  duck.connect(verb).connect(wet).connect(master);
  master.connect(ctx.destination);
  schedule(ctx, duck, 0);
  on = true;
}

export function stopAmbience() {
  if (!ctx || !master || !on) return;
  const m = master;
  m.gain.cancelScheduledValues(ctx.currentTime);
  m.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
  if (timer) window.clearInterval(timer);
  timer = null;
  on = false;
  window.setTimeout(() => m.disconnect(), 2000);
}

/** Lower the music under her voice. */
export function duckAmbience(speaking: boolean) {
  if (!ctx || !duck) return;
  duck.gain.setTargetAtTime(speaking ? 0.28 : 1, ctx.currentTime, speaking ? 0.15 : 0.8);
}
