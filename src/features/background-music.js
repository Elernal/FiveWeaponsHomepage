import { soundFx } from './sound-fx.js';

const HOVER_COLLAPSE_DELAY = 320;
const TOUCH_IDLE_COLLAPSE_DELAY = 4000;
// 开场斩击约 1.8 秒结束，之后再完整展示约 2.8 秒，提示访客这里有音乐。
const INITIAL_PEEK_DURATION = 4600;
const VOLUME_WHEEL_STEP = 0.06;

function formatTime(seconds) {
  const wholeSeconds = Math.floor(seconds);
  const minutes = Math.floor(wholeSeconds / 60);
  const remainder = String(wholeSeconds % 60).padStart(2, '0');
  return `${minutes}:${remainder}`;
}

export function initBackgroundMusic() {
  const audio = document.getElementById('background-music');
  const player = document.getElementById('background-music-player');
  const toggle = document.getElementById('background-music-toggle');
  const mute = document.getElementById('background-music-mute');
  const seek = document.getElementById('background-music-seek');
  const time = document.getElementById('background-music-time');
  const expandInsteadOfToggle = initPlayerExpansion(player);
  soundFx.attachBackgroundAudio(audio);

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

  function play() {
    audio.play().catch(updatePlayback);
  }

  function playOnFirstClick(event) {
    if (!event.isTrusted) return;
    document.removeEventListener('click', playOnFirstClick);
    if (audio.paused) play();
  }

  audio.addEventListener('play', () => {
    document.removeEventListener('click', playOnFirstClick);
    updatePlayback();
  });
  audio.addEventListener('pause', updatePlayback);
  audio.addEventListener('volumechange', updateMute);
  audio.addEventListener('durationchange', updateProgress);
  audio.addEventListener('timeupdate', updateProgress);
  seek.addEventListener('input', () => {
    audio.currentTime = Math.min(seek.valueAsNumber, audio.duration);
    updateProgress();
  });
  mute.addEventListener('click', () => { audio.muted = !audio.muted; });
  player.addEventListener('wheel', (event) => {
    if (!player.classList.contains('is-expanded')) return;
    event.preventDefault();
    const delta = event.deltaY < 0 ? VOLUME_WHEEL_STEP : -VOLUME_WHEEL_STEP;
    const nextVolume = soundFx.setBaseMusicVolume(soundFx.getBaseMusicVolume() + delta);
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
    if (expandInsteadOfToggle()) return;
    document.removeEventListener('click', playOnFirstClick);
    if (audio.paused) play();
    else audio.pause();
  });

  if (audio.paused) document.addEventListener('click', playOnFirstClick);
  updatePlayback();
  updateMute();
  updateProgress();
}

// 平时只露出菱形播放键；鼠标悬停、键盘聚焦或手机点按时展开完整面板。
function initPlayerExpansion(player) {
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

  // 页面加载时先完整展示（HTML 自带 is-expanded），稍后自动收起。
  scheduleCollapse(INITIAL_PEEK_DURATION);

  // 手机上收起时点菱形只展开，不切换播放，避免误触。
  return function expandInsteadOfToggle() {
    if (isExpanded() || lastInput !== 'touch') return false;
    expand();
    scheduleCollapse(TOUCH_IDLE_COLLAPSE_DELAY);
    return true;
  };
}
