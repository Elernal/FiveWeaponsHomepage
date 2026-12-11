const HOVER_COLLAPSE_DELAY = 320;
const TOUCH_IDLE_COLLAPSE_DELAY = 4000;
// 开场斩击约 2 秒结束，之后再完整展示约 2.6 秒，提示访客这里有音乐。
const INITIAL_PEEK_DURATION = 4600;
const VOLUME_WHEEL_STEP = 0.06;
const GESTURE_UNLOCK_EVENTS = ['touchstart', 'touchend', 'pointerdown', 'click', 'keydown'];

function formatTime(seconds) {
  const wholeSeconds = Math.floor(seconds);
  const minutes = Math.floor(wholeSeconds / 60);
  const remainder = String(wholeSeconds % 60).padStart(2, '0');
  return `${minutes}:${remainder}`;
}

export function initBackgroundMusic({ requireTrustedGesture = true, deferAutoPlay = false } = {}) {
  const audio = document.getElementById('background-music');
  const player = document.getElementById('background-music-player');
  const toggle = document.getElementById('background-music-toggle');
  const mute = document.getElementById('background-music-mute');
  const seek = document.getElementById('background-music-seek');
  const time = document.getElementById('background-music-time');
  const playerExpansion = initPlayerExpansion(player, audio, { deferInitialCollapse: deferAutoPlay });

  let userPaused = false;
  let unlockListenersAttached = false;
  let playAttemptInFlight = false;
  let hasRequestedLoad = false;

  function updatePlayback() {
    const label = audio.paused ? '播放音乐' : '暂停音乐';
    player.classList.toggle('is-playing', !audio.paused);
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
  }

  function updateMute() {
    const label = audio.muted ? '取消静音' : '静音';
    player.classList.toggle('is-muted', audio.muted);
    mute.setAttribute('aria-pressed', String(audio.muted));
    mute.setAttribute('aria-label', label);
    mute.title = label;
  }

  function updateProgress() {
    const hasDuration = Number.isFinite(audio.duration) && audio.duration > 0;
    const position = formatTime(audio.currentTime);
    const duration = hasDuration ? formatTime(audio.duration) : '--:--';

    seek.disabled = !hasDuration;
    seek.max = hasDuration ? Math.ceil(audio.duration) : 0;
    seek.value = Math.floor(audio.currentTime);
    seek.style.setProperty('--progress', `${hasDuration ? (audio.currentTime / audio.duration) * 100 : 0}%`);
    seek.setAttribute('aria-valuetext', `${position}，总时长 ${duration}`);
    time.textContent = `${position} / ${duration}`;
  }

  function detachGestureUnlock() {
    if (!unlockListenersAttached) return;
    unlockListenersAttached = false;
    for (const type of GESTURE_UNLOCK_EVENTS) {
      document.removeEventListener(type, handleGestureUnlock, true);
    }
  }

  function attachGestureUnlock() {
    if (unlockListenersAttached || userPaused || !audio.paused) return;
    unlockListenersAttached = true;
    for (const type of GESTURE_UNLOCK_EVENTS) {
      document.addEventListener(type, handleGestureUnlock, { capture: true, passive: true });
    }
  }

  function play({ ensureLoaded = false, force = false } = {}) {
    if (!force && playAttemptInFlight) return;
    if (ensureLoaded && !hasRequestedLoad && audio.readyState === 0 && typeof audio.load === 'function') {
      hasRequestedLoad = true;
      try { audio.load(); } catch {}
    }

    playAttemptInFlight = true;
    let result;
    try {
      result = audio.play();
    } catch {
      playAttemptInFlight = false;
      updatePlayback();
      return;
    }

    if (result && typeof result.then === 'function') {
      result.then(() => {
        playAttemptInFlight = false;
        detachGestureUnlock();
        updatePlayback();
      }, () => {
        playAttemptInFlight = false;
        updatePlayback();
        if (!userPaused) attachGestureUnlock();
      });
    } else {
      playAttemptInFlight = false;
      if (!audio.paused) detachGestureUnlock();
      updatePlayback();
    }
  }

  function tryAutoPlay({ ensureLoaded = false, force = false } = {}) {
    if (userPaused || audio.muted || !audio.paused) return;
    play({ ensureLoaded, force });
  }

  /**
   * 仅在 audio.play() 真正成功后才解绑；避免安卓微信 XWeb 拦截 touchstart 后把后续 touchend/click 一并误解绑。
   */
  function handleGestureUnlock(event) {
    if ((requireTrustedGesture && !event.isTrusted) || userPaused || audio.muted) return;
    if (event.target instanceof Element && event.target.closest('#background-music-toggle, #background-music-mute, #intro-curtain')) {
      return;
    }
    if (!audio.paused) {
      detachGestureUnlock();
      return;
    }
    play({ ensureLoaded: true });
  }

  /**
   * 电脑端开场探测：尝试自动起播一次，快速判断当前浏览器是放行自动播放（playing/pending）
   * 还是因 Autoplay Policy 拦截（blocked），以便被拦截时自动切到「点击屏幕 · 拔剑入阵」。
   */
  function probeAutoPlay(timeoutMs = 240) {
    if (userPaused || audio.muted) return Promise.resolve('blocked');
    if (!audio.paused) return Promise.resolve('playing');

    let result;
    try {
      playAttemptInFlight = true;
      result = audio.play();
    } catch {
      playAttemptInFlight = false;
      updatePlayback();
      return Promise.resolve('blocked');
    }

    if (!result || typeof result.then !== 'function') {
      playAttemptInFlight = false;
      updatePlayback();
      return Promise.resolve(audio.paused ? 'blocked' : 'playing');
    }

    return new Promise((resolve) => {
      let settled = false;
      const done = (status) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(status);
      };

      const timer = setTimeout(() => {
        done(audio.paused ? 'pending' : 'playing');
      }, timeoutMs);

      result.then(() => {
        playAttemptInFlight = false;
        detachGestureUnlock();
        updatePlayback();
        done('playing');
      }, () => {
        playAttemptInFlight = false;
        updatePlayback();
        if (!userPaused) attachGestureUnlock();
        done('blocked');
      });
    });
  }

  /**
   * 供「轻触/点击拔剑入阵」等显式用户手势直接同步起播，并重置播放器初次展示收起计时。
   */
  function playFromGesture() {
    userPaused = false;
    if (audio.muted) audio.muted = false;
    playerExpansion.peek();
    play({ ensureLoaded: true, force: true });
  }

  function startInitialPeek() {
    playerExpansion.peek();
  }

  /**
   * 微信内置浏览器自动播放通道：
   * 通过 WeixinJSBridgeReady 与 getNetworkType 回调放行音频播放（对 iOS 微信与部分安卓微信有效）。
   */
  function triggerWeixinAutoPlay() {
    if (userPaused || audio.muted || !audio.paused) return;
    const bridge = window.WeixinJSBridge;
    if (bridge && typeof bridge.invoke === 'function') {
      try {
        bridge.invoke('getNetworkType', {}, () => {
          tryAutoPlay({ ensureLoaded: true, force: true });
        });
      } catch {}
    }
    tryAutoPlay({ ensureLoaded: true, force: true });
  }

  function initWeixinBridgeHook() {
    if (typeof window.WeixinJSBridge !== 'undefined') {
      triggerWeixinAutoPlay();
      return;
    }
    document.addEventListener('WeixinJSBridgeReady', triggerWeixinAutoPlay, { once: true });
    document.addEventListener('YixinJSBridgeReady', triggerWeixinAutoPlay, { once: true });
  }

  audio.addEventListener('play', () => {
    userPaused = false;
    detachGestureUnlock();
    updatePlayback();
  });
  audio.addEventListener('playing', () => {
    detachGestureUnlock();
    updatePlayback();
  });
  audio.addEventListener('pause', updatePlayback);
  audio.addEventListener('volumechange', updateMute);
  audio.addEventListener('durationchange', updateProgress);
  audio.addEventListener('timeupdate', updateProgress);
  audio.addEventListener('canplay', () => {
    // 微信刚就绪时若音频尚未缓冲完，待 canplay 就绪再补播一次
    if (typeof window.WeixinJSBridge !== 'undefined') {
      tryAutoPlay();
    }
  }, { once: true });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      tryAutoPlay();
    }
  });

  seek.addEventListener('input', () => {
    audio.currentTime = Math.min(seek.valueAsNumber, audio.duration);
    updateProgress();
  });
  mute.addEventListener('click', () => { audio.muted = !audio.muted; });
  player.addEventListener('wheel', (event) => {
    if (!player.classList.contains('is-expanded')) return;
    event.preventDefault();
    const delta = event.deltaY < 0 ? VOLUME_WHEEL_STEP : -VOLUME_WHEEL_STEP;
    const currentVolume = Number.isFinite(audio.volume) ? audio.volume : 1;
    const nextVolume = Math.max(0, Math.min(1, currentVolume + delta));
    audio.volume = nextVolume;
    if (nextVolume > 0 && audio.muted) audio.muted = false;
    const pct = Math.round(nextVolume * 100);
    mute.title = audio.muted ? '取消静音' : `静音（滚轮调音：${pct}%）`;
  }, { passive: false });
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key.toLowerCase() !== 'm') return;
    const tag = event.target instanceof Element ? event.target.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    audio.muted = !audio.muted;
  });
  toggle.addEventListener('click', () => {
    if (playerExpansion.expandInsteadOfToggle()) return;
    if (audio.paused) {
      userPaused = false;
      if (audio.muted) audio.muted = false;
      play({ ensureLoaded: true, force: true });
    } else {
      userPaused = true;
      detachGestureUnlock();
      audio.pause();
    }
  });

  if (!deferAutoPlay) {
    initWeixinBridgeHook();
    tryAutoPlay();
    if (audio.paused) attachGestureUnlock();
  }
  updatePlayback();
  updateMute();
  updateProgress();

  return { playFromGesture, probeAutoPlay, startInitialPeek };
}

// 平时只露出菱形播放键；鼠标悬停、键盘聚焦或手机点按时展开完整面板。
function initPlayerExpansion(player, audio, { deferInitialCollapse = false } = {}) {
  let collapseTimer = 0;
  let lastInput = 'mouse';

  const isExpanded = () => player.classList.contains('is-expanded');
  const hasKeyboardFocus = () => player.querySelector(':focus-visible') !== null;
  const isHovered = () => lastInput !== 'touch' && player.matches(':hover');

  function expand() {
    clearTimeout(collapseTimer);
    player.classList.add('is-expanded');
  }

  function collapse() {
    clearTimeout(collapseTimer);
    player.classList.remove('is-expanded');
  }

  function scheduleCollapse(delay) {
    clearTimeout(collapseTimer);
    collapseTimer = setTimeout(() => {
      if (!hasKeyboardFocus() && !isHovered()) collapse();
    }, delay);
  }

  player.addEventListener('pointerdown', (event) => {
    lastInput = event.pointerType;
    if (event.pointerType === 'touch' && isExpanded()) scheduleCollapse(TOUCH_IDLE_COLLAPSE_DELAY);
  });
  player.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'touch') expand();
  });
  player.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'touch') scheduleCollapse(HOVER_COLLAPSE_DELAY);
  });
  player.addEventListener('keydown', (event) => {
    lastInput = 'keyboard';
    if (event.key === 'Escape') collapse();
  });
  player.addEventListener('focusin', () => {
    if (hasKeyboardFocus()) expand();
  });
  player.addEventListener('focusout', (event) => {
    if (!player.contains(event.relatedTarget)) scheduleCollapse(HOVER_COLLAPSE_DELAY);
  });
  player.addEventListener('input', () => {
    if (lastInput === 'touch') scheduleCollapse(TOUCH_IDLE_COLLAPSE_DELAY);
  });
  document.addEventListener('pointerdown', (event) => {
    if (isExpanded() && !player.contains(event.target)) collapse();
  });

  // 页面加载时先完整展示（HTML 自带 is-expanded），稍后自动收起；等待微信入阵时等入阵后再计时收起。
  if (!deferInitialCollapse) {
    scheduleCollapse(INITIAL_PEEK_DURATION);
  }

  // 手机收起态下：若正在播放，点菱形只展开避免误暂停；若当前处于暂停，点菱形同时展开并直接起播。
  return {
    peek() {
      expand();
      scheduleCollapse(INITIAL_PEEK_DURATION);
    },
    expandInsteadOfToggle() {
      if (isExpanded() || lastInput !== 'touch') return false;
      expand();
      scheduleCollapse(TOUCH_IDLE_COLLAPSE_DELAY);
      return !audio.paused;
    }
  };
}
