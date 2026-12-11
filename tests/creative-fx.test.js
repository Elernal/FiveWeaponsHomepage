import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import {
  computePolygonMetrics,
  createLogoBasePolygon,
  playIntroSlash,
  replayIntroSlash,
  slicePolygonByLine
} from '../src/features/intro.js';
import { initNavigation } from '../src/features/navigation.js';
import { initParticles, lerpThemePalette, PARTICLE_THEMES } from '../src/features/particles.js';
import { createReveal } from '../src/features/reveal.js';
import { soundFx, THEME_SCALES } from '../src/features/sound-fx.js';

function mountFullDom() {
  const template = readFileSync('index.html', 'utf8');
  document.body.innerHTML = template
    .match(/<body>([\s\S]*)<\/body>/)[1]
    .replace(/<!-- page:(\w+) -->/g, (_, page) => readFileSync(`src/pages/${page}.html`, 'utf8'));
}

function stubCanvas2d() {
  const ctx = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    clip: vi.fn(),
    drawImage: vi.fn(),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    fillRect: vi.fn(),
    stroke: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    measureText: vi.fn(() => ({ width: 120 }))
  };
  return vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  soundFx.attachBackgroundAudio(null);
});

test('三连斩多边形裁剪将正式徽标精准切分为 2 -> 4 -> 8 块并保持总面积守恒', () => {
  const size = 186;
  const base = createLogoBasePolygon(size);
  const totalArea = computePolygonMetrics(base).area;
  expect(totalArea).toBeCloseTo(size * size, 3);

  // 一斩：斜斩 -> 2 块
  const after1 = slicePolygonByLine(base, 0, 0, -0.42, 'diagonal').map((p) => p.poly);
  expect(after1).toHaveLength(2);
  expect(after1.every((poly) => poly.some((v) => v.edgeCut === 'diagonal'))).toBe(true);

  // 二斩：十字反斩 -> 4 块
  const after2 = after1.flatMap((poly) => slicePolygonByLine(poly, 0, 0, 0.45, 'cross').map((p) => p.poly));
  expect(after2).toHaveLength(4);

  // 三斩：中线突刺 + 竖向应力崩裂 -> 8 块，且总面积严格守恒
  const after3a = after2.flatMap((poly) => slicePolygonByLine(poly, 0, 0, 0, 'thrust').map((p) => p.poly));
  const after3b = after3a.flatMap((poly) => slicePolygonByLine(poly, size * 0.05, 0, Math.PI * 0.46, 'thrust').map((p) => p.poly));
  expect(after3b).toHaveLength(8);

  const areaSum = after3b.reduce((sum, poly) => sum + computePolygonMetrics(poly).area, 0);
  expect(areaSum).toBeCloseTo(totalArea, 1);
});

test('开场帷幕使用正式 Logo 且三连碎徽斩支持中途打断重播并干净收尾', () => {
  vi.useFakeTimers();
  mountFullDom();
  stubCanvas2d();
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());

  const introLogos = document.querySelectorAll('#intro-curtain .intro-logo-mark');
  expect(introLogos).toHaveLength(2);
  for (const img of introLogos) {
    expect(img.getAttribute('src')).toBe('assets/logo-mark.png');
  }

  const curtain = document.getElementById('intro-curtain');
  expect(playIntroSlash({ initial: true })).toBe('shatter');
  expect(curtain.classList.contains('mode-shatter')).toBe(true);
  expect(curtain.classList.contains('canvas-stage')).toBe(true);

  vi.advanceTimersByTime(950);
  expect(curtain.classList.contains('slip')).toBe(true);

  // 中途连点重播应立刻重置帷幕状态，不残留 slip/split/done
  expect(replayIntroSlash()).toBe('shatter');
  expect(curtain.classList.contains('slip')).toBe(false);
  expect(curtain.classList.contains('split')).toBe(false);
  expect(curtain.classList.contains('done')).toBe(false);

  vi.advanceTimersByTime(1100);
  expect(curtain.classList.contains('split')).toBe(true);

  vi.advanceTimersByTime(1000);
  expect(curtain.classList.contains('done')).toBe(true);
});

test('火星画布主题插值平滑过渡，导航切换触发变调且跳过导航点击爆发', () => {
  mountFullDom();
  stubCanvas2d();
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

  const current = {
    embers: PARTICLE_THEMES.home.embers.map((rgb) => rgb.slice()),
    trail: PARTICLE_THEMES.home.trail.slice(),
    trailGlow: PARTICLE_THEMES.home.trailGlow.slice()
  };
  const before = current.embers[0].slice();
  lerpThemePalette(current, PARTICLE_THEMES.equipment, 0.25);
  expect(current.embers[0][0]).toBeLessThan(before[0]);
  expect(current.embers[0][2]).toBeGreaterThan(before[2]);

  const sparkSpy = vi.spyOn(soundFx, 'playSparkClick');
  const pageEvents = [];
  window.addEventListener('fiveweapons:pagechange', (event) => pageEvents.push(event.detail.page));

  initNavigation(createReveal());
  initParticles(false);

  // 点击导航页签：切换主题事件，不触发点击火星音效
  document.querySelector('.nav-tab[data-page="culture"]').click();
  expect(pageEvents.at(-1)).toBe('culture');
  expect(sparkSpy).not.toHaveBeenCalled();

  // 点击正文空白区域：触发火星与当前页签调式音效
  document.getElementById('page-culture').click();
  expect(sparkSpy).toHaveBeenCalledTimes(1);
  expect(sparkSpy.mock.calls[0][1]).toBe('culture');
});

test('Web Audio 声景引擎遵循静音状态并具备全页签调式映射与音量边界保护', () => {
  expect(Object.keys(THEME_SCALES).sort()).toEqual(['culture', 'equipment', 'gallery', 'home']);

  const mockAudio = { muted: true, volume: 0.8, paused: true };
  soundFx.attachBackgroundAudio(mockAudio);
  expect(soundFx.isMuted()).toBe(true);
  expect(soundFx.playBladeSlash('shatter')).toBe(false);
  expect(soundFx.playSparkClick(0.5, 'home')).toBe(false);

  expect(soundFx.setBaseMusicVolume(1.5)).toBe(1);
  expect(soundFx.setBaseMusicVolume(-0.2)).toBe(0);
  expect(soundFx.setBaseMusicVolume(0.65)).toBe(0.65);
  expect(mockAudio.volume).toBe(0.65);
});

test('电脑端首次自动开场（allowUnlock=false）在浏览器允许自动播时主动唤醒并播放剑鸣', () => {
  const startSpy = vi.fn();
  const makeParam = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn()
  });
  const makeNode = () => ({
    connect: vi.fn(),
    disconnect: vi.fn(),
    gain: makeParam(),
    frequency: makeParam(),
    Q: makeParam(),
    pan: makeParam(),
    threshold: makeParam(),
    knee: makeParam(),
    ratio: makeParam(),
    attack: makeParam(),
    release: makeParam(),
    start: startSpy,
    stop: vi.fn()
  });
  class MockAudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 0;
      this.sampleRate = 44100;
      this.destination = makeNode();
    }
    createGain() { return makeNode(); }
    createBiquadFilter() { return makeNode(); }
    createWaveShaper() { return makeNode(); }
    createDynamicsCompressor() { return makeNode(); }
    createConvolver() { return makeNode(); }
    createStereoPanner() { return makeNode(); }
    createOscillator() { return makeNode(); }
    createBufferSource() { return makeNode(); }
    createBuffer(channels, length) {
      return { getChannelData: () => new Float32Array(length) };
    }
    resume() { return Promise.resolve(); }
  }

  vi.stubGlobal('AudioContext', MockAudioContext);
  soundFx.attachBackgroundAudio({ muted: false, volume: 1, paused: true });

  expect(soundFx.playBladeSlash('shatter', { allowUnlock: false })).toBe(true);
  expect(startSpy).toHaveBeenCalled();
});
