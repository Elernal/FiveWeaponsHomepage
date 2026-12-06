let introTimers = [];
let introRAF = null;

export function playIntroSlash() {
  introTimers.forEach(clearTimeout);
  introTimers = [];
  if (introRAF) cancelAnimationFrame(introRAF);

  const curtain = document.getElementById('intro-curtain');
  const canvas = document.getElementById('intro-canvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width = window.innerWidth;
  const H = canvas.height = window.innerHeight;

  curtain.className = '';
  void curtain.offsetWidth;

  const x1 = -0.04 * W, y1 = 0.7376 * H;
  const x2 = 1.04 * W,  y2 = 0.2624 * H;
  const angle = Math.atan2(y2 - y1, x2 - x1);

  const startTime = performance.now();
  const slashSparks = [];
  let sparksSpawned = false;

  function spawnBladeSparks() {
    for (let i = 0; i < 75; i++) {
      const t = Math.random();
      const sx = x1 + (x2 - x1) * t;
      const sy = y1 + (y2 - y1) * t;
      const spread = (Math.random() - 0.5) * 1.35;
      const dir = Math.random() > 0.5 ? angle + spread : angle + Math.PI + spread;
      const speed = Math.random() * 14 + 3.5;
      slashSparks.push({
        x: sx, y: sy,
        vx: Math.cos(dir) * speed, vy: Math.sin(dir) * speed,
        life: 1, decay: Math.random() * 0.025 + 0.018,
        width: Math.random() * 2.2 + 0.8,
        tint: Math.random() > 0.25 ? '#ffffff' : '#bfe8ff'
      });
    }
  }

  function drawGlint(cx, cy, scale, alpha) {
    if (alpha <= 0) return;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#cfefff';
    ctx.shadowBlur = 28;
    ctx.beginPath(); ctx.ellipse(0, 0, 95 * scale, 2.5 * scale, angle, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, 38 * scale, 2 * scale, angle + Math.PI / 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, 8 * scale, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawWhiteSwordBeam(progress, fadeAlpha) {
    if (fadeAlpha <= 0) return;
    const headT = Math.min(1, progress);
    const tailT = Math.max(0, progress - 0.85);
    const hx = x1 + (x2 - x1) * headT, hy = y1 + (y2 - y1) * headT;
    const tx = x1 + (x2 - x1) * tailT, ty = y1 + (y2 - y1) * tailT;
    const mx = (hx + tx) * 0.5, my = (hy + ty) * 0.5;
    const nx = -Math.sin(angle), ny = Math.cos(angle);
    const thickness = (progress < 1 ? 26 : 16 * fadeAlpha) * (W < 600 ? 0.7 : 1);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fadeAlpha;
    ctx.shadowColor = '#d6f0ff'; ctx.shadowBlur = 45;
    ctx.fillStyle = 'rgba(215, 240, 255, 0.55)';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(mx + nx * thickness * 1.4, my + ny * thickness * 1.4, hx, hy);
    ctx.quadraticCurveTo(mx - nx * thickness * 0.9, my - ny * thickness * 0.9, tx, ty);
    ctx.closePath(); ctx.fill();

    ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 22;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(mx + nx * thickness * 0.55, my + ny * thickness * 0.55, hx, hy);
    ctx.quadraticCurveTo(mx - nx * thickness * 0.35, my - ny * thickness * 0.35, tx, ty);
    ctx.closePath(); ctx.fill();

    ctx.strokeStyle = `rgba(255, 255, 255, ${fadeAlpha})`;
    ctx.lineWidth = 2.5 * fadeAlpha;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.restore();
  }

  function render(now) {
    const elapsed = now - startTime;
    ctx.clearRect(0, 0, W, H);

    if (elapsed >= 300 && elapsed < 640) {
      const gt = (elapsed - 300) / 340;
      drawGlint(W * 0.14, H * 0.66, 0.4 + Math.sin(gt * Math.PI) * 1.15, gt < 0.5 ? gt * 2 : (1 - gt) * 2);
    }
    if (elapsed >= 500) {
      const rawT = Math.min(1, (elapsed - 500) / 190);
      const easedT = 1 - Math.pow(1 - rawT, 3);
      if (rawT >= 0.45 && !sparksSpawned) { sparksSpawned = true; spawnBladeSparks(); }
      let beamFade = elapsed > 820 ? Math.max(0, 1 - (elapsed - 820) / 480) : 1;
      drawWhiteSwordBeam(easedT, beamFade);
    }
    for (let i = slashSparks.length - 1; i >= 0; i--) {
      const s = slashSparks[i], px = s.x, py = s.y;
      s.x += s.vx; s.y += s.vy; s.vx *= 0.93; s.vy *= 0.93; s.life -= s.decay;
      if (s.life <= 0) { slashSparks.splice(i, 1); continue; }
      ctx.save(); ctx.globalAlpha = s.life; ctx.strokeStyle = s.tint;
      ctx.lineWidth = s.width * s.life; ctx.shadowBlur = 14; ctx.shadowColor = '#ffffff';
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(s.x - s.vx * 1.4, s.y - s.vy * 1.4); ctx.stroke();
      ctx.restore();
    }
    if (elapsed < 1850) introRAF = requestAnimationFrame(render);
    else ctx.clearRect(0, 0, W, H);
  }
  introRAF = requestAnimationFrame(render);

  introTimers.push(setTimeout(() => curtain.classList.add('flashing', 'shake'), 540));
  introTimers.push(setTimeout(() => curtain.classList.add('slip'), 680));
  introTimers.push(setTimeout(() => curtain.classList.add('split'), 980));
  introTimers.push(setTimeout(() => curtain.classList.add('done'), 1780));
}
