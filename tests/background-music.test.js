import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { initBackgroundMusic } from '../src/features/background-music.js';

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
