const EPS = 1e-5;
const MIN_SHARD_AREA = 60;

export const CUT_STYLES = {
  diagonal: { color: '#eef8ff', glow: '#bfe8ff' },
  cross: { color: '#fff3d1', glow: '#ffd27d' },
  thrust: { color: '#ffffff', glow: '#a8e6ff' }
};

/**
 * 创建初始正方形多边形（以徽标中心为原点，边长 size）。
 * 顶点上的 edgeCut 表示从当前顶点到下一个顶点的边是否为剑刃切口。
 */
export function createLogoBasePolygon(size) {
  const r = size * 0.5;
  return [
    { x: -r, y: -r, edgeCut: null },
    { x: r, y: -r, edgeCut: null },
    { x: r, y: r, edgeCut: null },
    { x: -r, y: r, edgeCut: null }
  ];
}

/**
 * 计算凸多边形的面积与质心。
 */
export function computePolygonMetrics(poly) {
  let doubleArea = 0;
  let cx = 0;
  let cy = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const cross = a.x * b.y - b.x * a.y;
    doubleArea += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  const area = Math.abs(doubleArea) * 0.5;
  if (Math.abs(doubleArea) < EPS) {
    const avgX = poly.reduce((sum, p) => sum + p.x, 0) / Math.max(1, n);
    const avgY = poly.reduce((sum, p) => sum + p.y, 0) / Math.max(1, n);
    return { area: 0, cx: avgX, cy: avgY };
  }
  return {
    area,
    cx: cx / (3 * doubleArea),
    cy: cy / (3 * doubleArea)
  };
}

function clipHalfPlane(poly, px, py, nx, ny, side, cutTag) {
  const out = [];
  const n = poly.length;

  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const dA = ((a.x - px) * nx + (a.y - py) * ny) * side;
    const dB = ((b.x - px) * nx + (b.y - py) * ny) * side;
    const inA = dA >= -EPS;
    const inB = dB >= -EPS;

    if (inA && inB) {
      out.push({ x: a.x, y: a.y, edgeCut: a.edgeCut });
    } else if (inA && !inB) {
      out.push({ x: a.x, y: a.y, edgeCut: a.edgeCut });
      const t = dA / (dA - dB);
      out.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        edgeCut: cutTag
      });
    } else if (!inA && inB) {
      const t = dA / (dA - dB);
      out.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        edgeCut: a.edgeCut
      });
    }
  }

  // 合并过近退化顶点，保留新生成的切口标记
  const cleaned = [];
  for (const pt of out) {
    const prev = cleaned[cleaned.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.4) {
      if (pt.edgeCut) prev.edgeCut = pt.edgeCut;
      continue;
    }
    cleaned.push(pt);
  }
  if (cleaned.length > 2) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) < 0.4) {
      if (last.edgeCut && !first.edgeCut) first.edgeCut = last.edgeCut;
      cleaned.pop();
    }
  }

  return cleaned;
}

/**
 * 使用 Sutherland-Hodgman 半平面裁剪，沿过 (px, py) 且方向角为 angle 的直线把单个凸多边形精准一分为二。
 * 返回 1 个（直线未穿过）或 2 个子多边形，且仅真实切口边带有 cutTag。
 */
export function slicePolygonByLine(poly, px, py, angle, cutTag) {
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  const pos = clipHalfPlane(poly, px, py, nx, ny, 1, cutTag);
  const neg = clipHalfPlane(poly, px, py, nx, ny, -1, cutTag);

  const posValid = pos.length >= 3 && computePolygonMetrics(pos).area >= MIN_SHARD_AREA;
  const negValid = neg.length >= 3 && computePolygonMetrics(neg).area >= MIN_SHARD_AREA;

  if (posValid && negValid) {
    return [
      { poly: pos, side: 1 },
      { poly: neg, side: -1 }
    ];
  }
  if (posValid) return [{ poly, side: 1 }];
  if (negValid) return [{ poly, side: -1 }];
  return [{ poly, side: 0 }];
}

let cachedLogoImg = null;
function getLogoImage() {
  if (cachedLogoImg && cachedLogoImg.complete && cachedLogoImg.naturalWidth > 0) {
    return cachedLogoImg;
  }
  const navLogo = document.querySelector('.intro-logo-mark, .brand-logo');
  if (navLogo instanceof HTMLImageElement && navLogo.complete && navLogo.naturalWidth > 0) {
    cachedLogoImg = navLogo;
    return cachedLogoImg;
  }
  if (!cachedLogoImg && typeof Image !== 'undefined') {
    const img = new Image();
    img.src = 'assets/logo-mark.png';
    cachedLogoImg = img;
  }
  return cachedLogoImg;
}

/**
 * 若图片尚未解码完成，在离屏画布绘制近似正式 Logo 的兜底矢量徽标，确保零闪烁。
 */
function drawFallbackLogo(sctx, size) {
  const half = size * 0.5;
  const r = size * 0.36;
  sctx.save();
  sctx.translate(half, half);

  // 外灰方框
  sctx.fillStyle = '#8b8b96';
  sctx.strokeStyle = '#09090c';
  sctx.lineWidth = size * 0.035;
  sctx.fillRect(-r, -r, r * 2, r * 2);
  sctx.strokeRect(-r, -r, r * 2, r * 2);

  // 红菱形底
  sctx.save();
  sctx.rotate(Math.PI / 4);
  sctx.fillStyle = '#d92323';
  sctx.strokeStyle = '#ffffff';
  sctx.lineWidth = size * 0.03;
  sctx.fillRect(-r * 0.92, -r * 0.92, r * 1.84, r * 1.84);
  sctx.strokeRect(-r * 0.92, -r * 0.92, r * 1.84, r * 1.84);
  sctx.restore();

  // 居中“闽”字
  sctx.font = `900 ${Math.round(size * 0.52)}px "Songti SC", "STSong", "Noto Serif SC", serif`;
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  sctx.strokeStyle = '#09090c';
  sctx.lineWidth = size * 0.055;
  sctx.strokeText('闽', 0, size * 0.03);
  sctx.fillStyle = '#ffffff';
  sctx.fillText('闽', 0, size * 0.03);
  sctx.restore();
}

let introTimers = [];
let introRAF = null;
let cleanupEntryGate = null;

/**
 * 判定当前环境是否属于手机端强制门扉，或通过 URL 调试参数显式覆盖：
 * - 返回 'gate'：强制走入阵门扉（手机端或 ?gate=1 / ?wechat=1）
 * - 返回 'auto'：强制跳过门扉（?gate=0 / ?wechat=0 / ?entry=auto）
 * - 返回 'probe'：电脑端自动探测浏览器是否允许无交互自动播放，允许则直接进站，被拦则弹出门扉
 */
export function resolveEntryMode({
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  search = typeof location !== 'undefined' ? location.search : '',
  maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
  viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280
} = {}) {
  const params = new URLSearchParams(search);
  if (params.get('gate') === '0' || params.get('wechat') === '0' || params.get('entry') === 'auto') {
    return 'auto';
  }
  if (params.get('gate') === '1' || params.get('wechat') === '1' || params.get('entry') === 'gate') {
    return 'gate';
  }
  if (/Android|iPhone|iPod|Mobile|HarmonyOS/i.test(userAgent)) return 'gate';
  if (maxTouchPoints > 0 && viewportWidth <= 768) return 'gate';
  return 'probe';
}

export function shouldUseEntryGate(options = {}) {
  return resolveEntryMode(options) === 'gate';
}

/**
 * 入阵等待态：展示居中正式 Logo 与「轻触/点击屏幕 · 拔剑入阵」提示，
 * 首次交互后在同一个用户手势栈内同步解锁背景音乐并播放三连破阵碎徽斩。
 */
export function initIntroGate({ onEnter, isTouchDevice = false } = {}) {
  if (cleanupEntryGate) cleanupEntryGate();

  const curtain = document.getElementById('intro-curtain');
  const prompt = document.getElementById('intro-entry-prompt');
  if (!curtain) return () => {};

  introTimers.forEach(clearTimeout);
  introTimers = [];
  if (introRAF) cancelAnimationFrame(introRAF);

  if (prompt) {
    const cnEl = prompt.querySelector('.intro-entry-cn');
    const subEl = prompt.querySelector('.intro-entry-sub');
    if (cnEl) cnEl.textContent = isTouchDevice ? '轻触屏幕 · 拔剑入阵' : '点击屏幕 · 拔剑入阵';
    if (subEl) {
      subEl.textContent = isTouchDevice
        ? 'TAP TO DRAW BLADE · 开启背景配乐'
        : 'CLICK TO DRAW BLADE · 开启背景配乐';
    }
  }

  curtain.className = 'mode-shatter await-entry';
  curtain.dataset.slashMode = 'await-entry';
  curtain.setAttribute('role', 'button');
  curtain.setAttribute('tabindex', '0');
  curtain.setAttribute('aria-label', isTouchDevice ? '轻触屏幕，拔剑入阵并开启背景音乐' : '点击屏幕，拔剑入阵并开启背景音乐');
  if (prompt) prompt.setAttribute('aria-hidden', 'false');

  let entered = false;

  function cleanup() {
    curtain.removeEventListener('touchend', handleTouchEnd);
    curtain.removeEventListener('click', handleEnter);
    curtain.removeEventListener('keydown', handleKeyDown);
    curtain.removeAttribute('role');
    curtain.removeAttribute('tabindex');
    curtain.removeAttribute('aria-label');
    if (prompt) prompt.setAttribute('aria-hidden', 'true');
    if (cleanupEntryGate === cleanup) cleanupEntryGate = null;
  }

  function handleEnter() {
    if (entered) return;
    entered = true;
    cleanup();
    if (typeof onEnter === 'function') onEnter();
    playIntroSlash({ initial: false, skipEnterEase: true });
  }

  function handleTouchEnd(event) {
    if (entered) return;
    if (event.cancelable) event.preventDefault();
    handleEnter();
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleEnter();
    }
  }

  curtain.addEventListener('touchend', handleTouchEnd, { passive: false });
  curtain.addEventListener('click', handleEnter);
  curtain.addEventListener('keydown', handleKeyDown);
  cleanupEntryGate = cleanup;

  return cleanup;
}

function createShard(poly, inherited = {}) {
  const metrics = computePolygonMetrics(poly);
  return {
    poly,
    cx: metrics.cx,
    cy: metrics.cy,
    offsetX: inherited.offsetX || 0,
    offsetY: inherited.offsetY || 0,
    targetSlipX: inherited.targetSlipX || 0,
    targetSlipY: inherited.targetSlipY || 0,
    vx: 0,
    vy: 0,
    angle: inherited.angle || 0,
    targetAngle: inherited.targetAngle || 0,
    va: 0,
    scale: 1,
    scaleSpeed: 0,
    alpha: 1,
    flash: inherited.flash || 0,
    edgeGlow: inherited.edgeGlow || 0,
    shattered: false
  };
}

export function playIntroSlash(options = {}) {
  const skipEnterEase = Boolean(options && typeof options === 'object' && options.skipEnterEase);

  if (cleanupEntryGate) cleanupEntryGate();
  introTimers.forEach(clearTimeout);
  introTimers = [];
  if (introRAF) cancelAnimationFrame(introRAF);

  const curtain = document.getElementById('intro-curtain');
  const canvas = document.getElementById('intro-canvas');
  if (!curtain || !canvas) return 'shatter';

  const ctx = canvas.getContext('2d');
  const W = window.innerWidth;
  const H = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  if (typeof ctx.setTransform === 'function') {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  curtain.className = 'mode-shatter canvas-stage';
  curtain.dataset.slashMode = 'shatter';
  void curtain.offsetWidth;

  const isCompact = W < 600;
  const logoSize = isCompact ? 148 : 186;
  const logoRadius = logoSize * 0.5;
  const cx = W * 0.5;
  const logoCy = H * 0.46;
  const logoImg = getLogoImage();

  // 离屏小画布用于把发光剑口精确贴合在透明 PNG 正式 Logo 的不透明像素上
  const scratchCanvas = document.createElement('canvas');
  scratchCanvas.width = Math.round(logoSize * dpr);
  scratchCanvas.height = Math.round(logoSize * dpr);
  const scratchCtx = scratchCanvas.getContext('2d');
  const canUseScratch = Boolean(scratchCtx && typeof scratchCtx.drawImage === 'function');

  let shards = [createShard(createLogoBasePolygon(logoSize))];

  // 三道剑路几何线（均穿过正式 Logo 中心）
  const angle1 = Math.atan2(-0.48 * H, 1.08 * W); // 一斩：左下 -> 右上斜斩
  const angle2 = Math.atan2(0.5 * H, 1.08 * W);   // 二斩：左上 -> 右下十字反斩
  const spanHalf = Math.hypot(W, H) * 0.62;
  const line1 = {
    x1: cx - Math.cos(angle1) * spanHalf,
    y1: logoCy - Math.sin(angle1) * spanHalf,
    x2: cx + Math.cos(angle1) * spanHalf,
    y2: logoCy + Math.sin(angle1) * spanHalf
  };
  const line2 = {
    x1: cx - Math.cos(angle2) * spanHalf,
    y1: logoCy - Math.sin(angle2) * spanHalf,
    x2: cx + Math.cos(angle2) * spanHalf,
    y2: logoCy + Math.sin(angle2) * spanHalf
  };

  let hit1Done = false;
  let hit2Done = false;
  let hit3Done = false;
  const sparks = [];

  function triggerCurtainShake(strong = false) {
    curtain.classList.remove('shake', 'shake-light');
    void curtain.offsetWidth;
    curtain.classList.add(strong ? 'shake' : 'shake-light');
  }

  function spawnLineSparks(x1, y1, x2, y2, count, accent) {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    for (let i = 0; i < count; i++) {
      const t = 0.2 + Math.random() * 0.6;
      const sx = x1 + (x2 - x1) * t;
      const sy = y1 + (y2 - y1) * t;
      const spread = (Math.random() - 0.5) * 1.3;
      const dir = Math.random() > 0.5 ? angle + spread : angle + Math.PI + spread;
      const speed = Math.random() * 14 + 3.5;
      sparks.push({
        x: sx, y: sy,
        vx: Math.cos(dir) * speed, vy: Math.sin(dir) * speed,
        life: 1, decay: Math.random() * 0.025 + 0.019,
        width: Math.random() * 2.1 + 0.8,
        tint: Math.random() > 0.3 ? '#ffffff' : accent
      });
    }
  }

  function spawnBurstSparks(ox, oy, count, palette, horizontalBias = false) {
    for (let i = 0; i < count; i++) {
      const dir = horizontalBias && Math.random() < 0.6
        ? (Math.random() > 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.55
        : Math.random() * Math.PI * 2;
      const speed = (horizontalBias ? 19 : 14) * Math.random() + 4.5;
      sparks.push({
        x: ox + (Math.random() - 0.5) * 26,
        y: oy + (Math.random() - 0.5) * 26,
        vx: Math.cos(dir) * speed,
        vy: Math.sin(dir) * speed,
        life: 1,
        decay: Math.random() * 0.02 + 0.014,
        width: Math.random() * 2.4 + 0.9,
        tint: palette[Math.floor(Math.random() * palette.length)]
      });
    }
  }

  function sliceAllShards(px, py, angle, cutTag, slipDistance, tiltStrength) {
    const tx = Math.cos(angle);
    const ty = Math.sin(angle);
    const nx = -Math.sin(angle);
    const ny = Math.cos(angle);
    const next = [];

    for (const shard of shards) {
      const pieces = slicePolygonByLine(shard.poly, px, py, angle, cutTag);
      for (const piece of pieces) {
        const s = createShard(piece.poly, {
          offsetX: shard.offsetX,
          offsetY: shard.offsetY,
          targetSlipX: shard.targetSlipX + (tx * 0.72 + nx * 0.55) * piece.side * slipDistance,
          targetSlipY: shard.targetSlipY + (ty * 0.72 + ny * 0.55) * piece.side * slipDistance,
          angle: shard.angle,
          targetAngle: shard.targetAngle + piece.side * tiltStrength,
          flash: 1,
          edgeGlow: 1
        });
        next.push(s);
      }
    }
    shards = next;
  }

  function shatterAllShards() {
    // 第三击：中线水平贯穿切 + 微偏竖向应力崩裂 -> 将 4 块裂成 8 块真实几何碎片
    sliceAllShards(0, 0, 0, 'thrust', 0, 0);
    sliceAllShards(logoRadius * 0.1, 0, Math.PI * 0.46, 'thrust', 0, 0);

    for (const shard of shards) {
      const dist = Math.hypot(shard.cx, shard.cy) || 1;
      const dirX = shard.cx / dist;
      const dirY = shard.cy / dist;
      const speed = (isCompact ? 7.2 : 9.8) + Math.random() * 6.5;

      // 叠加水平突刺的贯穿推力，让碎片向四周爆发飞散
      shard.vx = dirX * speed + Math.sign(dirX || (Math.random() - 0.5)) * (2.6 + Math.random() * 3.4);
      shard.vy = dirY * speed - (1.2 + Math.random() * 2.2);
      shard.va = (Math.random() > 0.5 ? 1 : -1) * (0.032 + Math.random() * 0.068);
      shard.scaleSpeed = (Math.random() - 0.35) * 0.008;
      shard.flash = 1;
      shard.edgeGlow = 1;
      shard.shattered = true;
    }
  }

  function drawGlint(gx, gy, scale, alpha, angle, tint = '#cfefff') {
    if (alpha <= 0) return;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = tint;
    ctx.shadowBlur = 26;
    ctx.beginPath(); ctx.ellipse(0, 0, 86 * scale, 2.4 * scale, angle, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, 34 * scale, 1.8 * scale, angle + Math.PI / 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, 7 * scale, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawSwordBeam(x1, y1, x2, y2, progress, fadeAlpha, glowColor, auraColor, widthScale = 1) {
    if (fadeAlpha <= 0 || progress <= 0) return;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headT = Math.min(1, progress);
    const tailT = Math.max(0, progress - 0.82);
    const hx = x1 + (x2 - x1) * headT, hy = y1 + (y2 - y1) * headT;
    const tx = x1 + (x2 - x1) * tailT, ty = y1 + (y2 - y1) * tailT;
    const mx = (hx + tx) * 0.5, my = (hy + ty) * 0.5;
    const nx = -Math.sin(angle), ny = Math.cos(angle);
    const thickness = (progress < 1 ? 24 : 15 * fadeAlpha) * (isCompact ? 0.72 : 1) * widthScale;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fadeAlpha;
    ctx.shadowColor = glowColor; ctx.shadowBlur = 42;
    ctx.fillStyle = auraColor;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(mx + nx * thickness * 1.4, my + ny * thickness * 1.4, hx, hy);
    ctx.quadraticCurveTo(mx - nx * thickness * 0.9, my - ny * thickness * 0.9, tx, ty);
    ctx.closePath(); ctx.fill();

    ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 20;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(mx + nx * thickness * 0.52, my + ny * thickness * 0.52, hx, hy);
    ctx.quadraticCurveTo(mx - nx * thickness * 0.34, my - ny * thickness * 0.34, tx, ty);
    ctx.closePath(); ctx.fill();

    ctx.strokeStyle = `rgba(255, 255, 255, ${fadeAlpha})`;
    ctx.lineWidth = 2.2 * fadeAlpha;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.restore();
  }

  function drawThrustReticle(progress) {
    const inv = 1 - progress;
    const alpha = progress < 0.6 ? progress / 0.6 : 1;
    const reach = (isCompact ? 82 : 118) * inv + 12;
    const diamondR = (isCompact ? 54 : 74) * inv + 9;

    ctx.save();
    ctx.translate(cx, logoCy);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * 0.88;
    ctx.strokeStyle = '#c8f0ff';
    ctx.shadowColor = '#b4ecff';
    ctx.shadowBlur = 16;
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.moveTo(0, -diamondR);
    ctx.lineTo(diamondR, 0);
    ctx.lineTo(0, diamondR);
    ctx.lineTo(-diamondR, 0);
    ctx.closePath();
    ctx.stroke();

    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (reach + 36), Math.sin(a) * (reach + 36));
      ctx.lineTo(Math.cos(a) * reach, Math.sin(a) * reach);
      ctx.stroke();
    }
    ctx.restore();

    drawGlint(cx, logoCy, 0.38 + progress * 1.12, alpha, 0, '#c8f0ff');
  }

  function drawThrustBurst(progress, fadeAlpha) {
    if (fadeAlpha <= 0) return;
    const halfSpan = (W * 0.56) * progress;
    const beamH = (progress < 1 ? 20 : 12 * fadeAlpha) * (isCompact ? 0.72 : 1);
    const ringRadius = (Math.min(W, H) * 0.44) * progress + 14;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fadeAlpha;

    // 水平贯穿破阵剑光
    ctx.shadowColor = '#c8f0ff';
    ctx.shadowBlur = 44;
    ctx.fillStyle = 'rgba(192, 238, 255, 0.58)';
    ctx.beginPath();
    ctx.moveTo(cx - halfSpan, logoCy);
    ctx.quadraticCurveTo(cx, logoCy - beamH * 1.5, cx + halfSpan, logoCy);
    ctx.quadraticCurveTo(cx, logoCy + beamH * 1.5, cx - halfSpan, logoCy);
    ctx.closePath();
    ctx.fill();

    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx - halfSpan, logoCy);
    ctx.quadraticCurveTo(cx, logoCy - beamH * 0.5, cx + halfSpan, logoCy);
    ctx.quadraticCurveTo(cx, logoCy + beamH * 0.5, cx - halfSpan, logoCy);
    ctx.closePath();
    ctx.fill();

    // 环形与菱形钢芒冲击波
    const ringAlpha = Math.max(0, (1 - progress * 0.84) * fadeAlpha);
    ctx.globalAlpha = ringAlpha;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1, 3.2 * (1 - progress * 0.58));
    ctx.beginPath();
    ctx.arc(cx, logoCy, ringRadius * 0.78, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 224, 162, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, logoCy - ringRadius);
    ctx.lineTo(cx + ringRadius * 1.12, logoCy);
    ctx.lineTo(cx, logoCy + ringRadius);
    ctx.lineTo(cx - ringRadius * 1.12, logoCy);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  function drawShard(shard, introScale, introAlpha) {
    if (shard.alpha <= 0.01) return;
    const logoReady = Boolean(logoImg && logoImg.complete && logoImg.naturalWidth > 0);
    const totalScale = introScale * shard.scale;

    if (canUseScratch) {
      if (typeof scratchCtx.setTransform === 'function') {
        scratchCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      scratchCtx.clearRect(0, 0, logoSize, logoSize);

      // 1. 按碎片真实多边形裁切绘制正式 Logo
      scratchCtx.save();
      scratchCtx.beginPath();
      shard.poly.forEach((pt, idx) => {
        const px = pt.x + logoRadius;
        const py = pt.y + logoRadius;
        if (idx === 0) scratchCtx.moveTo(px, py);
        else scratchCtx.lineTo(px, py);
      });
      scratchCtx.closePath();
      scratchCtx.clip();

      if (logoReady) {
        scratchCtx.drawImage(logoImg, 0, 0, logoSize, logoSize);
      } else {
        drawFallbackLogo(scratchCtx, logoSize);
      }

      // 2. 使用 source-atop 仅在不透明 Logo 像素上叠加受击白光与炽热剑口发光边
      scratchCtx.globalCompositeOperation = 'source-atop';
      if (shard.flash > 0.02) {
        scratchCtx.fillStyle = `rgba(255, 255, 255, ${shard.flash * 0.52})`;
        scratchCtx.fillRect(0, 0, logoSize, logoSize);
      }
      if (shard.edgeGlow > 0.02) {
        const n = shard.poly.length;
        for (let i = 0; i < n; i++) {
          const a = shard.poly[i];
          if (!a.edgeCut) continue;
          const b = shard.poly[(i + 1) % n];
          const cutStyle = CUT_STYLES[a.edgeCut] || CUT_STYLES.diagonal;
          scratchCtx.strokeStyle = cutStyle.color;
          scratchCtx.shadowColor = cutStyle.glow;
          scratchCtx.shadowBlur = 14 * shard.edgeGlow;
          scratchCtx.lineWidth = 5.4 * shard.edgeGlow;
          scratchCtx.beginPath();
          scratchCtx.moveTo(a.x + logoRadius, a.y + logoRadius);
          scratchCtx.lineTo(b.x + logoRadius, b.y + logoRadius);
          scratchCtx.stroke();
        }
      }
      scratchCtx.restore();

      // 3. 将带发光切口的碎片按物理位移与自旋绘制到主画布
      ctx.save();
      ctx.globalAlpha = introAlpha * shard.alpha;
      ctx.translate(cx + shard.offsetX + shard.cx * introScale, logoCy + shard.offsetY + shard.cy * introScale);
      ctx.rotate(shard.angle);
      ctx.scale(totalScale, totalScale);
      ctx.shadowColor = shard.shattered ? 'rgba(215, 240, 255, 0.55)' : 'rgba(217, 35, 35, 0.45)';
      ctx.shadowBlur = shard.shattered ? 18 : 24;
      ctx.drawImage(scratchCanvas, -logoRadius - shard.cx, -logoRadius - shard.cy, logoSize, logoSize);
      ctx.restore();
      return;
    }

    // 无离屏画布环境下的直接回退绘制（如测试环境）
    ctx.save();
    ctx.globalAlpha = introAlpha * shard.alpha;
    ctx.translate(cx + shard.offsetX + shard.cx, logoCy + shard.offsetY + shard.cy);
    ctx.rotate(shard.angle);
    ctx.beginPath();
    shard.poly.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x - shard.cx, pt.y - shard.cy);
      else ctx.lineTo(pt.x - shard.cx, pt.y - shard.cy);
    });
    ctx.closePath();
    ctx.fillStyle = '#d92323';
    ctx.fill();
    ctx.restore();
  }

  function drawTitleAndCallout(elapsed) {
    // 1. 徽标下方标题（在第三击震碎时优雅上淡消散）
    let titleAlpha = 1;
    if (!skipEnterEase && elapsed < 260) titleAlpha = elapsed / 260;
    else if (elapsed > 840) titleAlpha = Math.max(0, 1 - (elapsed - 840) / 220);

    if (titleAlpha > 0.01) {
      const titleY = logoCy + logoRadius + (isCompact ? 34 : 42);
      const slide = elapsed > 840 ? (elapsed - 840) * 0.09 : 0;

      ctx.save();
      ctx.globalAlpha = titleAlpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${isCompact ? 22 : 26}px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif`;
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(255, 255, 255, 0.35)';
      ctx.shadowBlur = 16;
      ctx.fillText('福 建 五 兵', cx, titleY + slide);

      ctx.shadowBlur = 0;
      ctx.font = `500 ${isCompact ? 10 : 11}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
      ctx.fillStyle = '#a8b2c4';
      ctx.fillText('F I V E   W E A P O N S   M I L I T I A   B A R R A C K', cx, titleY + (isCompact ? 24 : 28) + slide);
      ctx.restore();
    }

    // 2. 底部三段招式铭签（随每一斩实时递进切换）
    if (elapsed < 310 || elapsed > 1520) return;

    let label = '壹 · 斜斩  FENDENTE';
    let accent = '#bfe8ff';
    let alpha = 0.88;

    if (elapsed >= 835) {
      label = '叁 · 中线突刺  IMBROCCATA';
      accent = '#c8f0ff';
      if (elapsed > 1180) alpha *= Math.max(0, 1 - (elapsed - 1180) / 340);
    } else if (elapsed >= 585) {
      label = '贰 · 十字连斩  DOPPIO COLPO';
      accent = '#ffd68a';
    } else if (elapsed < 410) {
      alpha *= (elapsed - 310) / 100;
    }

    const y = H * 0.86;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `600 ${isCompact ? 11 : 13}px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textWidth = ctx.measureText(label).width;
    const gap = textWidth * 0.5 + 14;
    const wing = isCompact ? 22 : 42;

    ctx.strokeStyle = accent;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - gap - wing, y);
    ctx.lineTo(cx - gap, y);
    ctx.moveTo(cx + gap, y);
    ctx.lineTo(cx + gap + wing, y);
    ctx.stroke();

    ctx.fillStyle = '#f5f8ff';
    ctx.shadowColor = accent;
    ctx.shadowBlur = 12;
    ctx.fillText(label, cx, y);
    ctx.restore();
  }

  const startTime = performance.now();
  let lastFrame = startTime;

  function render(now) {
    const elapsed = now - startTime;
    const dt = Math.min(2.2, Math.max(0.5, (now - lastFrame) / 16.67));
    lastFrame = now;

    ctx.clearRect(0, 0, W, H);

    // 触发三段式几何切分事件
    if (elapsed >= 350 && !hit1Done) {
      hit1Done = true;
      sliceAllShards(0, 0, angle1, 'diagonal', isCompact ? 6 : 8, 0.018);
      spawnLineSparks(line1.x1, line1.y1, line1.x2, line1.y2, 42, '#bfe8ff');
      triggerCurtainShake(false);
    }
    if (elapsed >= 600 && !hit2Done) {
      hit2Done = true;
      sliceAllShards(0, 0, angle2, 'cross', isCompact ? 7 : 10, 0.028);
      spawnLineSparks(line2.x1, line2.y1, line2.x2, line2.y2, 48, '#ffd68a');
      spawnBurstSparks(cx, logoCy, 28, ['#ffffff', '#ffd68a', '#ff5757'], false);
      triggerCurtainShake(false);
    }
    if (elapsed >= 845 && !hit3Done) {
      hit3Done = true;
      shatterAllShards();
      spawnBurstSparks(cx, logoCy, 76, ['#ffffff', '#bfe8ff', '#ff4d4d', '#ffd27d'], true);
      curtain.classList.add('flashing');
      triggerCurtainShake(true);
    }

    // 徽标入场缓动（从微信入阵门扉衔接时直接保持 1.0 尺寸零跳动）
    const enterT = skipEnterEase ? 1 : Math.min(1, elapsed / 260);
    const introEase = 1 - Math.pow(1 - enterT, 3);
    const introScale = 0.84 + 0.16 * introEase;
    const introAlpha = introEase;

    // 徽标背后微弱红白聚光（碎裂后消散）
    if (elapsed < 1050) {
      const auraAlpha = elapsed < 845 ? introAlpha * 0.36 : Math.max(0, (1 - (elapsed - 845) / 205) * 0.42);
      const grad = ctx.createRadialGradient(cx, logoCy, 10, cx, logoCy, logoSize * 0.95);
      grad.addColorStop(0, `rgba(217, 35, 35, ${auraAlpha})`);
      grad.addColorStop(0.55, `rgba(255, 220, 170, ${auraAlpha * 0.25})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, logoCy, logoSize * 0.95, 0, Math.PI * 2);
      ctx.fill();
    }

    // 更新并绘制所有正式 Logo 多边形碎片
    for (const shard of shards) {
      shard.flash = Math.max(0, shard.flash - 0.065 * dt);
      if (!shard.shattered) {
        shard.offsetX += (shard.targetSlipX - shard.offsetX) * 0.26 * dt;
        shard.offsetY += (shard.targetSlipY - shard.offsetY) * 0.26 * dt;
        shard.angle += (shard.targetAngle - shard.angle) * 0.24 * dt;
        shard.edgeGlow = Math.max(0.55, shard.edgeGlow - 0.015 * dt);
      } else {
        shard.offsetX += shard.vx * dt;
        shard.offsetY += shard.vy * dt;
        shard.vx *= Math.pow(0.968, dt);
        shard.vy = shard.vy * Math.pow(0.972, dt) + 0.15 * dt;
        shard.angle += shard.va * dt;
        shard.scale = Math.max(0.45, shard.scale + shard.scaleSpeed * dt);
        shard.edgeGlow = Math.max(0.25, shard.edgeGlow - 0.016 * dt);

        // 碎裂飞行后段优雅淡出，同时偶尔拖出余烬火星
        if (elapsed > 1220) {
          shard.alpha = Math.max(0, 1 - (elapsed - 1220) / 720);
        }
        if (elapsed < 1380 && Math.random() < 0.26) {
          sparks.push({
            x: cx + shard.offsetX + shard.cx,
            y: logoCy + shard.offsetY + shard.cy,
            vx: -shard.vx * 0.18 + (Math.random() - 0.5) * 2.2,
            vy: -shard.vy * 0.18 + (Math.random() - 0.5) * 2.2,
            life: 0.72,
            decay: 0.032,
            width: 1.5,
            tint: Math.random() > 0.45 ? '#ff5757' : '#ffd68a'
          });
        }
      }
      drawShard(shard, introScale, introAlpha);
    }

    // 一斩：斜斩寒芒与剑光
    if (elapsed >= 180 && elapsed < 390) {
      const gt = (elapsed - 180) / 210;
      drawGlint(cx - logoRadius * 1.35, logoCy + logoRadius * 0.72, 0.35 + Math.sin(gt * Math.PI) * 0.95, gt < 0.5 ? gt * 2 : (1 - gt) * 2, angle1, '#cfefff');
    }
    if (elapsed >= 330 && elapsed < 920) {
      const rawT = Math.min(1, (elapsed - 330) / 145);
      const easedT = 1 - Math.pow(1 - rawT, 3);
      const fade = elapsed > 560 ? Math.max(0, 1 - (elapsed - 560) / 360) : 1;
      drawSwordBeam(line1.x1, line1.y1, line1.x2, line1.y2, easedT, fade, '#d6f0ff', 'rgba(215, 240, 255, 0.54)', 0.95);
    }

    // 二斩：十字反斩金芒与交叉星耀
    if (elapsed >= 450 && elapsed < 630) {
      const gt = (elapsed - 450) / 180;
      drawGlint(cx - logoRadius * 1.25, logoCy - logoRadius * 0.72, 0.35 + Math.sin(gt * Math.PI) * 0.9, gt < 0.5 ? gt * 2 : (1 - gt) * 2, angle2, '#ffd68a');
    }
    if (elapsed >= 580 && elapsed < 1080) {
      const rawT = Math.min(1, (elapsed - 580) / 145);
      const easedT = 1 - Math.pow(1 - rawT, 3);
      const fade = elapsed > 780 ? Math.max(0, 1 - (elapsed - 780) / 300) : 1;
      drawSwordBeam(line2.x1, line2.y1, line2.x2, line2.y2, easedT, fade, '#ffe2a8', 'rgba(255, 214, 138, 0.54)', 1.0);

      if (elapsed >= 600 && elapsed < 900) {
        const crossFade = Math.max(0, 1 - (elapsed - 600) / 300);
        drawGlint(cx, logoCy, 0.7 + (1 - crossFade) * 0.55, crossFade * 0.9, angle2, '#ffd68a');
      }
    }

    // 三斩：中线突刺聚势准星 + 贯穿碎徽冲击波
    if (elapsed >= 650 && elapsed < 845) {
      drawThrustReticle((elapsed - 650) / 195);
    }
    if (elapsed >= 838 && elapsed < 1560) {
      const rawT = Math.min(1, (elapsed - 838) / 175);
      const easedT = 1 - Math.pow(1 - rawT, 3);
      const fade = elapsed > 1060 ? Math.max(0, 1 - (elapsed - 1060) / 500) : 1;
      drawThrustBurst(easedT, fade);
    }

    // 剑气火花粒子
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i], px = s.x, py = s.y;
      s.x += s.vx * dt; s.y += s.vy * dt;
      s.vx *= Math.pow(0.935, dt); s.vy *= Math.pow(0.935, dt);
      s.life -= s.decay * dt;
      if (s.life <= 0) { sparks.splice(i, 1); continue; }
      ctx.save(); ctx.globalAlpha = s.life; ctx.strokeStyle = s.tint;
      ctx.lineWidth = s.width * s.life; ctx.shadowBlur = 14; ctx.shadowColor = '#ffffff';
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(s.x - s.vx * 1.4, s.y - s.vy * 1.4); ctx.stroke();
      ctx.restore();
    }

    drawTitleAndCallout(elapsed);

    if (elapsed < 2040) introRAF = requestAnimationFrame(render);
    else ctx.clearRect(0, 0, W, H);
  }

  introRAF = requestAnimationFrame(render);

  introTimers.push(setTimeout(() => curtain.classList.add('slip'), 920));
  introTimers.push(setTimeout(() => curtain.classList.add('split'), 1060));
  introTimers.push(setTimeout(() => curtain.classList.add('done'), 2040));

  return 'shatter';
}

export function replayIntroSlash() {
  return playIntroSlash({ initial: false });
}
