import { soundFx } from './sound-fx.js';

/**
 * 各页签全站火星画布的色温氛围配置（沿用同一画布与粒子循环，平滑呼吸过渡）。
 */
export const PARTICLE_THEMES = {
  home: {
    embers: [
      [255, 59, 59],   // 赤焰红
      [243, 198, 95],  // 锻炉金
      [238, 247, 255]  // 寒芒白
    ],
    trail: [235, 246, 255],
    trailGlow: [191, 232, 255],
    sparks: ['#ffffff', '#ffd27d', '#cfefff']
  },
  culture: {
    embers: [
      [217, 56, 41],   // 印泥朱砂
      [240, 201, 110], // 鎏金古韵
      [248, 235, 208]  // 宣纸暖白
    ],
    trail: [248, 232, 194],
    trailGlow: [229, 190, 83],
    sparks: ['#fff7e3', '#f0c96e', '#e86852']
  },
  equipment: {
    embers: [
      [140, 214, 255], // 淬火寒钢蓝
      [255, 112, 67],  // 锻铁火星橙
      [245, 251, 255]  // 锋刃纯白
    ],
    trail: [212, 240, 255],
    trailGlow: [132, 206, 255],
    sparks: ['#ffffff', '#9ce0ff', '#ffad7a']
  },
  gallery: {
    embers: [
      [244, 185, 86],  // 演武暖灯金
      [236, 74, 74],   // 战旗绯红
      [234, 238, 252]  // 月华冷白
    ],
    trail: [246, 234, 206],
    trailGlow: [244, 185, 86],
    sparks: ['#fff9eb', '#f4c76b', '#ff8c7a']
  }
};

function clonePalette(theme) {
  return {
    embers: theme.embers.map((rgb) => rgb.slice()),
    trail: theme.trail.slice(),
    trailGlow: theme.trailGlow.slice()
  };
}

function lerpRgb(current, target, factor) {
  current[0] += (target[0] - current[0]) * factor;
  current[1] += (target[1] - current[1]) * factor;
  current[2] += (target[2] - current[2]) * factor;
}

export function lerpThemePalette(current, target, factor = 0.045) {
  for (let i = 0; i < current.embers.length; i++) {
    lerpRgb(current.embers[i], target.embers[i], factor);
  }
  lerpRgb(current.trail, target.trail, factor);
  lerpRgb(current.trailGlow, target.trailGlow, factor);
}

function rgbString(rgb, alpha) {
  const r = Math.round(rgb[0]);
  const g = Math.round(rgb[1]);
  const b = Math.round(rgb[2]);
  return alpha === undefined ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function detectActivePage() {
  const activeView = document.querySelector('.page-view.active');
  if (activeView && activeView.id.startsWith('page-')) {
    const key = activeView.id.slice('page-'.length);
    if (PARTICLE_THEMES[key]) return key;
  }
  const hashKey = location.hash.slice(1);
  return PARTICLE_THEMES[hashKey] ? hashKey : 'home';
}

export function initParticles(isTouch) {
  const canvas = document.getElementById('fx-canvas');
  const ctx = canvas.getContext('2d');
  let W, H;
  function resize() { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight; }
  resize();
  window.addEventListener('resize', resize);

  let activeThemeName = detectActivePage();
  let targetTheme = PARTICLE_THEMES[activeThemeName] || PARTICLE_THEMES.home;
  const livePalette = clonePalette(targetTheme);

  function setTheme(pageName) {
    const nextKey = PARTICLE_THEMES[pageName] ? pageName : 'home';
    activeThemeName = nextKey;
    targetTheme = PARTICLE_THEMES[nextKey];
  }

  window.addEventListener('fiveweapons:pagechange', (event) => {
    setTheme(event.detail?.page);
  });

  const embers = Array.from({ length: isTouch ? 20 : 42 }, () => createEmber(true));
  function createEmber(randomY) {
    const rand = Math.random();
    return {
      x: Math.random() * W, y: randomY ? Math.random() * H : H + 15,
      r: Math.random() * 2.0 + 0.7, vx: (Math.random() - 0.5) * 0.45,
      vy: -(Math.random() * 0.8 + 0.35), alpha: Math.random() * 0.55 + 0.18,
      tier: rand > 0.55 ? 0 : (rand > 0.2 ? 1 : 2),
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
    if (e.target instanceof Element && e.target.closest('[data-page], #replay-slash-btn, #background-music-player, #intro-curtain')) return;
    const sparkPalette = targetTheme.sparks;
    for (let i = 0; i < 16; i++) {
      const angle = Math.random() * Math.PI * 2, speed = Math.random() * 6.5 + 2.2, r = Math.random();
      sparks.push({
        x: e.clientX, y: e.clientY, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 1.5,
        life: 1, decay: Math.random() * 0.03 + 0.022,
        color: r > 0.45 ? sparkPalette[0] : (r > 0.2 ? sparkPalette[1] : sparkPalette[2])
      });
    }
    soundFx.playSparkClick(e.clientX / Math.max(1, W), activeThemeName);
  });

  function animate() {
    ctx.clearRect(0, 0, W, H);
    lerpThemePalette(livePalette, targetTheme, 0.045);

    const tierColors = [
      rgbString(livePalette.embers[0]),
      rgbString(livePalette.embers[1]),
      rgbString(livePalette.embers[2])
    ];

    for (let i = 0; i < embers.length; i++) {
      const p = embers[i];
      p.swing += 0.025; p.x += p.vx + Math.sin(p.swing) * 0.25; p.y += p.vy;
      if (p.y < -20 || p.x < -20 || p.x > W + 20) { embers[i] = createEmber(false); continue; }
      const color = tierColors[p.tier];
      ctx.save(); ctx.globalAlpha = p.alpha; ctx.fillStyle = color;
      ctx.shadowBlur = 10; ctx.shadowColor = color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    if (trail.length > 1) {
      const trailGlow = rgbString(livePalette.trailGlow);
      for (let i = 1; i < trail.length; i++) {
        const prev = trail[i - 1], curr = trail[i];
        ctx.save(); ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(curr.x, curr.y);
        ctx.strokeStyle = rgbString(livePalette.trail, curr.life * 0.6);
        ctx.lineWidth = curr.life * 2.2; ctx.shadowBlur = 10; ctx.shadowColor = trailGlow;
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

  return { setTheme };
}
