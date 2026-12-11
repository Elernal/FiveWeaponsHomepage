import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { initBackgroundMusic } from '../src/features/background-music.js';
import { initIntroGate, resolveEntryMode, shouldUseEntryGate } from '../src/features/intro.js';

function mountMusicDom() {
  const template = readFileSync('index.html', 'utf8');
  document.body.innerHTML = template.match(/<body>([\s\S]*)<\/body>/)[1];
  const audio = document.getElementById('background-music');
  let paused = true;
  Object.defineProperty(audio, 'paused', {
    configurable: true,
    get: () => paused
  });
  return {
    audio,
    setPaused(next) {
      paused = next;
    }
  };
}

function dispatchGesture(target, type) {
  target.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
}

afterEach(() => {
  delete window.WeixinJSBridge;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test('微信 WeixinJSBridgeReady 事件触发 getNetworkType 回调并自动播放音乐', async () => {
  const { audio, setPaused } = mountMusicDom();
  expect(audio.getAttribute('preload')).toBe('auto');
  expect(audio.hasAttribute('playsinline')).toBe(true);

  let attempt = 0;
  const playMock = vi.spyOn(audio, 'play').mockImplementation(() => {
    attempt += 1;
    // 首次普通初始化加载模拟被微信拦截；WeixinJSBridgeReady 放行成功
    if (attempt === 1) return Promise.reject(new Error('NotAllowedError'));
    setPaused(false);
    audio.dispatchEvent(new Event('play'));
    return Promise.resolve();
  });
  const loadMock = vi.spyOn(audio, 'load').mockImplementation(() => {});

  initBackgroundMusic();
  await Promise.resolve();
  expect(audio.paused).toBe(true);

  const invokeSpy = vi.fn((method, _params, cb) => {
    if (method === 'getNetworkType') cb();
  });
  window.WeixinJSBridge = { invoke: invokeSpy };
  document.dispatchEvent(new Event('WeixinJSBridgeReady'));
  await Promise.resolve();

  expect(invokeSpy).toHaveBeenCalledWith('getNetworkType', {}, expect.any(Function));
  expect(loadMock).toHaveBeenCalledTimes(1);
  expect(playMock.mock.calls.length).toBeGreaterThanOrEqual(2);
  expect(audio.paused).toBe(false);
  expect(document.getElementById('background-music-player').classList.contains('is-playing')).toBe(true);
});

test('安卓微信拦截 touchstart 后仍保留监听，并在后续 touchend 解锁播放后自动解绑', async () => {
  const { audio, setPaused } = mountMusicDom();

  let calls = 0;
  const playMock = vi.spyOn(audio, 'play').mockImplementation(() => {
    calls += 1;
    // 第 1 次初始自动播 + 第 2 次 touchstart 均被拦截；第 3 次 touchend 成功
    if (calls <= 2) return Promise.reject(new Error('NotAllowedError'));
    setPaused(false);
    audio.dispatchEvent(new Event('play'));
    return Promise.resolve();
  });
  vi.spyOn(audio, 'load').mockImplementation(() => {});

  initBackgroundMusic({ requireTrustedGesture: false });
  await Promise.resolve();

  dispatchGesture(document.body, 'touchstart');
  await Promise.resolve();
  expect(audio.paused).toBe(true);

  dispatchGesture(document.body, 'touchend');
  await Promise.resolve();
  expect(audio.paused).toBe(false);

  const callsAfterUnlock = playMock.mock.calls.length;
  dispatchGesture(document.body, 'click');
  await Promise.resolve();
  expect(playMock.mock.calls.length).toBe(callsAfterUnlock);
});

test('手机收起态下：暂停时点击菱形播放键应同时展开并起播；播放中点击则仅展开避免误暂停', async () => {
  vi.useFakeTimers();
  const { audio, setPaused } = mountMusicDom();
  const player = document.getElementById('background-music-player');
  const toggle = document.getElementById('background-music-toggle');

  const playMock = vi.spyOn(audio, 'play').mockImplementation(() => {
    setPaused(false);
    audio.dispatchEvent(new Event('play'));
    return Promise.resolve();
  });
  const pauseMock = vi.spyOn(audio, 'pause').mockImplementation(() => {
    setPaused(true);
    audio.dispatchEvent(new Event('pause'));
  });
  vi.spyOn(audio, 'load').mockImplementation(() => {});

  // 初始模拟被浏览器拦截，维持暂停态
  playMock.mockImplementationOnce(() => Promise.reject(new Error('NotAllowedError')));

  initBackgroundMusic();
  await Promise.resolve();

  // 等待播放器自动收起
  vi.advanceTimersByTime(5000);
  expect(player.classList.contains('is-expanded')).toBe(false);
  expect(audio.paused).toBe(true);

  // 模拟手机触控点击收起态的菱形按钮：应直接展开并起播
  const touchDown = new Event('pointerdown', { bubbles: true });
  Object.defineProperty(touchDown, 'pointerType', { value: 'touch' });
  player.dispatchEvent(touchDown);
  toggle.click();
  await Promise.resolve();

  expect(player.classList.contains('is-expanded')).toBe(true);
  expect(audio.paused).toBe(false);

  // 再次等它收起（此时正在播放）
  vi.advanceTimersByTime(4500);
  expect(player.classList.contains('is-expanded')).toBe(false);

  // 播放中触控点击收起态菱形按钮：只展开不误暂停
  player.dispatchEvent(touchDown);
  toggle.click();
  expect(player.classList.contains('is-expanded')).toBe(true);
  expect(pauseMock).not.toHaveBeenCalled();
  expect(audio.paused).toBe(false);
});

test('仅手机端（及 ?gate=1/?wechat=1 调试参数）启用入阵门扉，电脑端跳过，点击后同步启动斩屏与音乐', async () => {
  // 手机端：iPhone 微信、安卓微信、手机 Safari、鸿蒙手机 -> 启用
  expect(shouldUseEntryGate({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 MicroMessenger/8.0.50',
    search: '',
    maxTouchPoints: 5,
    viewportWidth: 390
  })).toBe(true);
  expect(shouldUseEntryGate({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36',
    search: '',
    maxTouchPoints: 5,
    viewportWidth: 412
  })).toBe(true);
  expect(shouldUseEntryGate({
    userAgent: 'Mozilla/5.0 (Phone; OpenHarmony 5.0) HarmonyOS',
    search: '',
    maxTouchPoints: 5,
    viewportWidth: 420
  })).toBe(true);

  // 电脑端：Chrome、Mac 微信、Windows 微信 -> 不启用
  expect(shouldUseEntryGate({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130.0',
    search: '',
    maxTouchPoints: 0,
    viewportWidth: 1440
  })).toBe(false);
  expect(shouldUseEntryGate({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 MicroMessenger/3.9.10 WindowsWechat',
    search: '',
    maxTouchPoints: 0,
    viewportWidth: 1280
  })).toBe(false);

  // 调试参数覆盖
  expect(shouldUseEntryGate({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0',
    search: '?gate=1',
    maxTouchPoints: 0,
    viewportWidth: 1440
  })).toBe(true);
  expect(shouldUseEntryGate({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile',
    search: '?gate=0',
    maxTouchPoints: 5,
    viewportWidth: 390
  })).toBe(false);

  vi.useFakeTimers();
  const { audio, setPaused } = mountMusicDom();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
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
  });
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());

  const playMock = vi.spyOn(audio, 'play').mockImplementation(() => {
    setPaused(false);
    audio.dispatchEvent(new Event('play'));
    return Promise.resolve();
  });
  vi.spyOn(audio, 'load').mockImplementation(() => {});

  const music = initBackgroundMusic({ deferAutoPlay: true });
  initIntroGate({ onEnter: () => music.playFromGesture() });

  const curtain = document.getElementById('intro-curtain');
  const prompt = document.getElementById('intro-entry-prompt');
  expect(curtain.classList.contains('await-entry')).toBe(true);
  expect(prompt.getAttribute('aria-hidden')).toBe('false');
  expect(playMock).not.toHaveBeenCalled();

  // 点击入阵：同步解锁音乐并切入三连碎徽斩，且重复点击不会双触发
  curtain.click();
  curtain.click();
  await Promise.resolve();

  expect(curtain.classList.contains('await-entry')).toBe(false);
  expect(curtain.classList.contains('canvas-stage')).toBe(true);
  expect(prompt.getAttribute('aria-hidden')).toBe('true');
  expect(playMock).toHaveBeenCalledTimes(1);
  expect(audio.paused).toBe(false);

  vi.advanceTimersByTime(2100);
  expect(curtain.classList.contains('done')).toBe(true);
  vi.unstubAllGlobals();
});

test('电脑端 probeAutoPlay 探测被拦截时返回 blocked 并切换桌面端「点击屏幕 · 拔剑入阵」文案', async () => {
  expect(resolveEntryMode({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
    search: '',
    maxTouchPoints: 0,
    viewportWidth: 1440
  })).toBe('probe');

  const { audio, setPaused } = mountMusicDom();
  vi.spyOn(audio, 'load').mockImplementation(() => {});
  const playMock = vi.spyOn(audio, 'play')
    .mockImplementationOnce(() => Promise.reject(new Error('NotAllowedError')))
    .mockImplementationOnce(() => {
      setPaused(false);
      audio.dispatchEvent(new Event('play'));
      return Promise.resolve();
    });

  const music = initBackgroundMusic({ deferAutoPlay: true });
  const status = await music.probeAutoPlay();
  expect(status).toBe('blocked');

  initIntroGate({ isTouchDevice: false, onEnter: () => music.playFromGesture() });
  const promptCn = document.querySelector('#intro-entry-prompt .intro-entry-cn');
  expect(promptCn.textContent).toBe('点击屏幕 · 拔剑入阵');

  // 放行场景下 probeAutoPlay 应直接返回 playing
  const allowedStatus = await music.probeAutoPlay();
  expect(allowedStatus).toBe('playing');
  expect(playMock).toHaveBeenCalledTimes(2);
});
