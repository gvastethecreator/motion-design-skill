import { comp, f, beat, readTime, timeline, onSeek, wait, start, rand, noise, spring, timeWarp, hitStop, plan } from './motion.js';
import { reveal, leave, slam, impacts, beatWords, whip, wipe, counter, push } from './moves.js';

// Demo of the energy arc from references/craft.md on a 120 BPM grid (clock seconds):
// calm open → readable hold → near-still anticipation → slam with a hit-stop → kinetic words on beats
// → whip → still end card. Replace the content; keep the idioms.
const BPM = 120;
const HIT = beat(7, BPM);
const S = timeWarp(hitStop([{ at: HIT, hold: f(4) }]));
plan([
  { name: 'open', at: 0, profile: 'elegant' },
  { name: 'hit', at: 3.2, profile: 'aggressive' },
  { name: 'kinetic', at: 4.2, profile: 'dynamic' },
  { name: 'land', at: 6.6, profile: 'subtle' },
]);

gsap.registerPlugin(SplitText);
wait(document.fonts.load('750 148px Manrope'));
wait(document.fonts.load('64px "DM Serif Display"'));
await document.fonts.ready;

// Split after fonts load, at the final stage size, so line breaks match the render.
const kicker = SplitText.create('.kicker', { type: 'lines', mask: 'lines' });
const title = SplitText.create('.title', { type: 'lines', mask: 'lines' });
const sub = SplitText.create('.sub', { type: 'lines', mask: 'lines' });

const fx = impacts({ camera: '.impact', flash: '.flash' });
const tl = timeline();

// Push the particle field behind the headline so the type holds still after its reveal.
push(tl, '.field', 0, S(HIT), { scale: 1.035 });
reveal(tl, kicker.lines, f(6), { duration: 0.6 });
const titleIn = reveal(tl, title.lines, 0.2, { duration: 0.9, stagger: f(6) });

// Hold for reading time, clear the frame, and leave a quarter second of near-stillness before the hit.
leave(tl, [...kicker.lines, ...title.lines], Math.max(titleIn + readTime('Every frame is a decision.'), 2.9));
const contact = slam(tl, '.now', S(HIT) - 0.2);
fx.hit(HIT, 0.6);

// Kinetic: words land on beats; each gets a small impact without a flash.
const wordBeats = [9, 10, 11].map((n) => beat(n, BPM));
beatWords(tl, '.words span', wordBeats.map(S));
wordBeats.forEach((t) => fx.hit(t, 0.15, { flash: false }));

// Whip on beat 12 into the end card, which then builds and holds still to the last frame.
const landed = whip(tl, '.act2', '.end', S(beat(12, BPM)));
wipe(tl, '.rule', landed + f(4), { duration: 0.5 });
counter('.num', landed - f(4), 0.9, 60, { format: n => String(Math.round(n)).padStart(2, '0') });
reveal(tl, sub.lines, landed + f(10), { duration: 0.7 });

// Particles: converge with a spring, contract as anticipation, burst on the contact frame, then drift.
const canvas = document.querySelector('.field');
const ctx = canvas.getContext('2d');
const COUNT = 600;
const inOut = gsap.parseEase('power2.inOut');
const easeIn = gsap.parseEase('power2.in');
const burst = gsap.parseEase('expo.out');
onSeek((t) => {
  const pre = Math.min(Math.max((t - (contact - 0.5)) / 0.5, 0), 1);
  const blast = burst(Math.min(Math.max((t - contact) / 1.4, 0), 1));
  const cx = 1340 + (960 - 1340) * inOut(pre);
  const cy = 520 + (450 - 520) * inOut(pre);
  ctx.clearRect(0, 0, comp.width, comp.height);
  for (let i = 0; i < COUNT; i++) {
    const delay = 0.1 + rand(7, i) * 0.6;
    const settle = spring(t - delay, { stiffness: 120, damping: 15 });
    const angle = (i / COUNT) * Math.PI * 2 + t * 0.12 + noise(11, i * 0.37 + t * 0.6) * 0.05;
    const ring = 300 + (rand(7, i, 1) - 0.5) * 70 + noise(13, i * 0.21 + t * 0.8) * 10;
    const startR = 900 + rand(7, i, 2) * 600;
    const r = (startR + (ring - startR) * settle) * (1 - 0.45 * easeIn(pre)) + blast * (700 + rand(7, i, 3) * 900);
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r * 0.62;
    const alpha = Math.min(1, Math.max(0, t - delay) * 3) * (1 - 0.7 * blast);
    ctx.fillStyle = i % 9 === 0 ? `rgba(255,90,54,${alpha})` : `rgba(243,239,230,${alpha * 0.55})`;
    ctx.beginPath();
    ctx.arc(x, y, i % 9 === 0 ? 3.2 : 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
});

start();
