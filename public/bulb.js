// Revolve a glass profile around its vertical axis, then project it through a perspective camera.
const canvas = document.querySelector("canvas");
const ctx = canvas.getContext("2d");
const control = document.querySelector(".motion");
const tau = 2 * Math.PI;
const particles = [];
const profile = [
  [-201, 0],
  [-197, 34],
  [-185, 67],
  [-166, 96],
  [-139, 119],
  [-107, 136],
  [-73, 143],
  [-38, 142],
  [-3, 132],
  [30, 114],
  [65, 86],
  [94, 70],
  [115, 67],
  [123, 63],
];
let seed = 71;
function random() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
function ring(y, r, n, size, metal = false) {
  for (let k = 0; k < n; k++) {
    particles.push({
      y,
      r,
      angle: (tau * k) / n + y * 0.011,
      size: size * (0.45 + random()),
      metal,
    });
  }
}
for (let i = 1; i < profile.length; i++) {
  const [y, r] = profile[i - 1],
    [end, r2] = profile[i];
  const steps = Math.ceil(Math.hypot(end - y, r2 - r) / 4.6);
  for (let j = 0; j < steps; j++) {
    const radius = r + ((r2 - r) * j) / steps;
    ring(y + ((end - y) * j) / steps, radius, Math.ceil(radius * 1.32), 1.05);
  }
}
for (let i = 0; i < 4; i++) {
  for (let j = 0; j < 4; j++)
    ring(132 + i * 15 + j * 2.7, 65 - i * 4 + Math.sin(j) * 3, 116, 1.36, true);
}
for (let i = 0; i < 7; i++) ring(194 + i * 3, 45 - i * 4, 80, 1.22, true);
const dust = Array.from({ length: 370 }, () => [
  random() * tau,
  160 + random() * 162,
  random(),
  random(),
]);
let time = 0,
  tilt = 0,
  target = 0,
  last = 0,
  visible = true;
let paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
function point(x, y, z) {
  const depth = z * 0.98 + y * 0.19;
  const scale = 800 / (800 - depth);
  return [x * scale, (y * 0.98 - z * 0.19) * scale];
}
function dot(x, y, r, alpha, surface = ctx) {
  surface.globalAlpha = alpha;
  surface.beginPath();
  surface.arc(x, y, r, 0, tau);
  surface.fill();
}
function orbit(front) {
  ctx.save();
  ctx.rotate(-0.51);
  ctx.strokeStyle = "#fff680";
  ctx.lineWidth = 0.85;
  ctx.globalAlpha = front ? 0.47 : 0.22;
  ctx.beginPath();
  ctx.ellipse(0, 0, 254, 67, 0, front ? 0 : Math.PI, front ? Math.PI : tau);
  ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const a = time * 0.22 + (i * tau) / 5;
    if (Math.sin(a) > 0 !== front) continue;
    ctx.shadowBlur = 14;
    ctx.shadowColor = "#fff320";
    ctx.fillStyle = "#fff976";
    dot(254 * Math.cos(a), 67 * Math.sin(a), i % 2 ? 2.6 : 4.3, 1);
  }
  ctx.restore();
}
const glass = document.createElement("canvas");
let highlights = [];
function draw() {
  if (!glass.width || !canvas.width || !canvas.height) return;
  const { width: w, height: h } = canvas;
  const scale = Math.min(w / 570, h / 555);
  ctx.setTransform(
    scale,
    0,
    0,
    scale,
    w / 2,
    h / 2 + scale * 7 * Math.sin(time),
  );
  ctx.clearRect(-w / scale, -h / scale, (2 * w) / scale, (2 * h) / scale);
  ctx.rotate(0.24 + tilt + 0.04 * Math.sin(time * 0.6));
  ctx.fillStyle = "#fff451";
  for (const [a, r, s, v] of dust) {
    const t = a + time * 0.035 * v;
    dot(Math.cos(t) * r, Math.sin(t) * r, 1.55 * s, 0.14 + v * 0.75);
  }
  orbit(false);
  ctx.globalAlpha = 1;
  ctx.drawImage(glass, -170, -220, 340, 460);
  paintDots(ctx, highlights, time * 0.24 + tilt * 3);
  orbit(true);
}
// Bake the glow, filament and most of the glass at display resolution.
// Rotating highlights, dust, tilt and both sides of the orbit stay live.
function prepareGlass() {
  const density = Math.max(1.5, Math.min(canvas.width / 570, canvas.height / 555));
  glass.width = Math.ceil(340 * density);
  glass.height = Math.ceil(460 * density);
  const ctx = glass.getContext("2d");
  ctx.setTransform(density, 0, 0, density, glass.width / 2, 220 * density);
  const glow = ctx.createRadialGradient(0, -48, 0, 0, -48, 152);
  glow.addColorStop(0, "#ffe10045");
  glow.addColorStop(0.75, "#f8d60009");
  glow.addColorStop(0.92, "#ffea0030");
  glow.addColorStop(1, "#ffdc0000");
  ctx.fillStyle = glow;
  ctx.globalAlpha = 1;
  ctx.fillRect(-155, -205, 310, 318);
  // Warm coiled filament and its two support leads.
  ctx.lineJoin = "round";
  ctx.shadowColor = "#ffdd00";
  for (const width of [9, 3, 1.3]) {
    ctx.strokeStyle =
      width === 9 ? "#ffb60066" : width === 3 ? "#ffec32" : "#fffed9";
    ctx.lineWidth = width;
    ctx.shadowBlur = width * 3;
    ctx.beginPath();
    ctx.moveTo(-18, 122);
    ctx.lineTo(-51, -44);
    for (let j = 0; j <= 240; j++) {
      const t = j / 240;
      ctx.lineTo(
        t * 102 - 51 + 3 * Math.sin(t * tau * 14),
        -44 + 16 * Math.sin(t * Math.PI) - 7 * Math.cos(t * tau * 14),
      );
    }
    ctx.lineTo(18, 122);
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
  const stride = canvas.clientWidth < 450 ? 12 : 8;
  highlights = particles.filter((_, i) => i % stride === 0);
  paintDots(ctx, particles.filter((_, i) => i % stride !== 0), 0);
}
function paintDots(ctx, dots, rotation) {
  ctx.fillStyle = "#ffef3d";
  for (const p of dots) {
    const a = p.angle + rotation;
    const z = p.r * Math.sin(a);
    const [x, y] = point(p.r * Math.cos(a), p.y, z);
    const edge = Math.pow(Math.abs(Math.cos(a)), 8);
    const light = p.metal
      ? 0.65 + 0.29 * Math.cos(a + 1)
      : 0.24 + 0.67 * edge + (z > 0 ? 0.22 : 0);
    dot(x, y, p.size * (1 + edge * 0.36), Math.min(1, light), ctx);
  }
}
function tick(now) {
  if (!paused && visible && now - last >= 32) {
    time += Math.min(60, now - last) / 1000;
    tilt += (target - tilt) * 0.08;
    last = now;
    draw();
  }
  if (!paused && visible) frame = requestAnimationFrame(tick);
}
let frame;
function sync() {
  cancelAnimationFrame(frame);
  control.setAttribute(
    "aria-label",
    paused ? "Play animation" : "Pause animation",
  );
  tick(performance.now());
}
control.onclick = () => {
  paused = !paused;
  sync();
};
canvas.onpointermove = (e) => {
  target = 0.28 * (e.offsetX / canvas.clientWidth - 0.5);
};
canvas.onpointerleave = () => {
  target = 0;
};
new ResizeObserver(() => {
  const ratio = Math.min(devicePixelRatio, 2);
  canvas.width = canvas.clientWidth * ratio;
  canvas.height = canvas.clientHeight * ratio;
  prepareGlass();
  draw();
}).observe(canvas);
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  sync();
}).observe(canvas);
