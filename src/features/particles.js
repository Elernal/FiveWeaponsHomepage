export function initParticles(isTouch) {
  const canvas = document.getElementById('fx-canvas');
  const ctx = canvas.getContext('2d');
  let W, H;
  function resize() { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight; }
  resize();
  window.addEventListener('resize', resize);

  const embers = Array.from({ length: isTouch ? 20 : 42 }, () => createEmber(true));
  function createEmber(randomY) {
    const rand = Math.random();
    return {
      x: Math.random() * W, y: randomY ? Math.random() * H : H + 15,
      r: Math.random() * 2.0 + 0.7, vx: (Math.random() - 0.5) * 0.45,
      vy: -(Math.random() * 0.8 + 0.35), alpha: Math.random() * 0.55 + 0.18,
      color: rand > 0.55 ? '#ff3b3b' : (rand > 0.2 ? '#f3c65f' : '#eef7ff'),
      swing: Math.random() * Math.PI * 2
    };
  }

  const trail = [];
  if (!isTouch) {
    window.addEventListener('mousemove', (e) => {
      trail.push({ x: e.clientX, y: e.clientY, life: 1 });
      if (trail.length > 15) trail.shift();
    }, { passive: true });
  }

  const sparks = [];
  window.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('[data-page], #replay-slash-btn')) return;
    for (let i = 0; i < 16; i++) {
      const angle = Math.random() * Math.PI * 2, speed = Math.random() * 6.5 + 2.2, r = Math.random();
      sparks.push({
        x: e.clientX, y: e.clientY, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 1.5,
        life: 1, decay: Math.random() * 0.03 + 0.022,
        color: r > 0.45 ? '#ffffff' : (r > 0.2 ? '#ffd27d' : '#cfefff')
      });
    }
  });

  function animate() {
    ctx.clearRect(0, 0, W, H);
    for (let i = 0; i < embers.length; i++) {
      const p = embers[i];
      p.swing += 0.025; p.x += p.vx + Math.sin(p.swing) * 0.25; p.y += p.vy;
      if (p.y < -20 || p.x < -20 || p.x > W + 20) { embers[i] = createEmber(false); continue; }
      ctx.save(); ctx.globalAlpha = p.alpha; ctx.fillStyle = p.color;
      ctx.shadowBlur = 10; ctx.shadowColor = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    if (trail.length > 1) {
      for (let i = 1; i < trail.length; i++) {
        const prev = trail[i - 1], curr = trail[i];
        ctx.save(); ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(curr.x, curr.y);
        ctx.strokeStyle = `rgba(235, 246, 255, ${curr.life * 0.6})`;
        ctx.lineWidth = curr.life * 2.2; ctx.shadowBlur = 10; ctx.shadowColor = '#bfe8ff';
        ctx.stroke(); ctx.restore(); curr.life -= 0.07;
      }
      while (trail.length && trail[0].life <= 0) trail.shift();
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i], ox = s.x, oy = s.y;
      s.x += s.vx; s.y += s.vy; s.vy += 0.22; s.vx *= 0.96; s.life -= s.decay;
      if (s.life <= 0) { sparks.splice(i, 1); continue; }
      ctx.save(); ctx.globalAlpha = s.life; ctx.strokeStyle = s.color;
      ctx.lineWidth = 2; ctx.shadowBlur = 12; ctx.shadowColor = s.color;
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(s.x, s.y); ctx.stroke(); ctx.restore();
    }
    requestAnimationFrame(animate);
  }
  animate();
}
