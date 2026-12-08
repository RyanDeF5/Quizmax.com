import { reducedMotion } from "./prefs.js";
// Small feedback effects for study modes: synthesized sound cues and a
// confetti burst. Both respect the system's reduced-motion preference.
let context;
const reduced = reducedMotion;
function tone(ctx, freq, start, length, { type = "sine", gain = 0.12 } = {}) {
  const osc = ctx.createOscillator(),
    amp = ctx.createGain(),
    t = ctx.currentTime + start;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + length + 0.05);
}
const cues = {
  correct: [
    [659.25, 0, 0.16],
    [987.77, 0.08, 0.28],
  ],
  streak: [
    [659.25, 0, 0.14],
    [830.61, 0.07, 0.14],
    [987.77, 0.14, 0.14],
    [1318.5, 0.21, 0.32],
  ],
  incorrect: [
    [233.08, 0, 0.2, { type: "triangle", gain: 0.1 }],
    [196, 0.1, 0.26, { type: "triangle", gain: 0.08 }],
  ],
  complete: [
    [523.25, 0, 0.18],
    [659.25, 0.1, 0.18],
    [783.99, 0.2, 0.18],
    [1046.5, 0.3, 0.5],
  ],
};
export function sound(kind) {
  try {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    context ??= new AC();
    if (context.state === "suspended") context.resume();
    for (const [freq, start, length, opts] of cues[kind] || [])
      tone(context, freq, start, length, opts);
  } catch {}
}
const colors = ["#4255ff", "#ffcd1f", "#59e8b5", "#ff7873", "#e372ff", "#51cfff"];
export function confetti({ count = 140, origin = 0.35 } = {}) {
  if (reduced() || typeof document === "undefined") return;
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d"),
    dpr = Math.min(2, globalThis.devicePixelRatio || 1),
    w = innerWidth,
    h = innerHeight;
  if (!ctx) return;
  canvas.className = "confetti-canvas";
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.scale(dpr, dpr);
  document.body.append(canvas);
  const pieces = Array.from({ length: count }, (_, i) => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.9,
      speed = 7 + Math.random() * 9;
    return {
      x: w / 2 + (Math.random() - 0.5) * w * 0.25,
      y: h * origin,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 5 + Math.random() * 6,
      spin: (Math.random() - 0.5) * 0.35,
      turn: Math.random() * Math.PI,
      color: colors[i % colors.length],
      round: Math.random() < 0.3,
    };
  });
  const startAt = performance.now();
  function frame(now) {
    const t = now - startAt;
    ctx.clearRect(0, 0, w, h);
    for (const p of pieces) {
      p.vy += 0.32;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.turn += p.spin;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t / 2200);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.turn);
      ctx.fillStyle = p.color;
      if (p.round) {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
        ctx.fill();
      } else ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
    if (t < 2200) requestAnimationFrame(frame);
    else canvas.remove();
  }
  requestAnimationFrame(frame);
}
