/**
 * 纯 Web Audio API 物理建模兵击声景引擎（零外部音频文件）
 * 借鉴 FLORA // MORPH 的双空间混响、母带饱和压缩、防连点独立总线与侧链闪避思路：
 * - 斩屏剑气（斜斩 / 十字连斩 / 中线突刺）三套差异化金属与破空合成
 * - 页面空白处点击火星的轻盈音阶锁调铁刃清响（随页签切换调式）
 * - 与全站背景音乐静音状态同步，并在斩屏瞬间自动触发 BGM 轻微侧链闪避
 */

// 各页签对应的和声锁调频率表（Hz），用于点击火星时的轻金属微响
export const THEME_SCALES = {
  home: [1174.66, 1396.91, 1567.98, 1760.0, 2093.0],       // D 小调五声（炽焰寒钢）
  culture: [1174.66, 1318.51, 1479.98, 1760.0, 1975.53],   // D 东方五声（衣冠玉磬）
  equipment: [1046.5, 1174.66, 1244.51, 1567.98, 1760.0],  // C Dorian（精密冷钢）
  gallery: [987.77, 1174.66, 1318.51, 1479.98, 1760.0]     // G 羽/宫调（演武暖灯）
};

// 真实弹性钢刃的非谐模态泛音比
const STEEL_MODAL_RATIOS = [1, 2.756, 5.404, 8.93];
const MIN_SPARK_INTERVAL_MS = 45;

/**
 * 生成模拟磁带/金属饱和曲线，避免峰值削波并增加厚重质感。
 */
function createSaturationCurve(drive = 1.65) {
  const samples = 1024;
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  return curve;
}

/**
 * 程序化生成双声道指数衰减混响脉冲响应（IR）。
 */
function createReverbImpulse(ctx, durationSec, decayPower, highCutHz) {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * durationSec));
  const impulse = ctx.createBuffer(2, length, rate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    const rc = 1 / (2 * Math.PI * highCutHz);
    const dt = 1 / rate;
    const alpha = dt / (rc + dt);

    for (let i = 0; i < length; i++) {
      const progress = i / length;
      const env = Math.pow(1 - progress, decayPower);
      const raw = (Math.random() * 2 - 1) * env;
      lp += alpha * (raw - lp);
      // 保留少量极早期反射瞬态，使金属空间更通透
      data[i] = i < rate * 0.015 ? raw * 0.65 + lp * 0.35 : lp;
    }
  }
  return impulse;
}

/**
 * 创建缓存的立体声白噪声缓冲，供破空风声与拔剑摩擦复用。
 */
function createNoiseBuffer(ctx, durationSec = 2.0) {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * durationSec);
  const buffer = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }
  return buffer;
}

function getAudioContextCtor() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

function createSoundEngine() {
  let ctx = null;
  let masterInput = null;
  let chamberSend = null;
  let hallSend = null;
  let noiseBuffer = null;
  let activeSlashBus = null;

  let backgroundAudio = null;
  let baseMusicVolume = 1;
  let duckRAF = 0;
  let lastSparkTime = 0;
  let sparkNoteIndex = 0;

  function isMuted() {
    return Boolean(backgroundAudio && backgroundAudio.muted);
  }

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }

    const AudioCtx = getAudioContextCtor();
    if (!AudioCtx) return null;

    try {
      ctx = new AudioCtx();
    } catch {
      return null;
    }

    // 母带链：32Hz 高通 -> 11.5kHz 低通 -> 轻微饱和 -> 动态压缩 -> 主输出
    masterInput = ctx.createGain();
    masterInput.gain.value = 1;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 32;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 11500;

    const shaper = ctx.createWaveShaper();
    shaper.curve = createSaturationCurve(1.65);
    shaper.oversample = '2x';

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 3.5;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.16;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.72;

    masterInput.connect(hp);
    hp.connect(lp);
    lp.connect(shaper);
    shaper.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    // 双空间并行混响：0.65s 紧致金属室 + 2.1s 幽暗演武厅
    chamberSend = ctx.createGain();
    chamberSend.gain.value = 0.24;
    const chamberConv = ctx.createConvolver();
    chamberConv.buffer = createReverbImpulse(ctx, 0.65, 2.4, 5200);
    chamberSend.connect(chamberConv);
    chamberConv.connect(masterInput);

    hallSend = ctx.createGain();
    hallSend.gain.value = 0.3;
    const hallConv = ctx.createConvolver();
    hallConv.buffer = createReverbImpulse(ctx, 2.1, 3.0, 2600);
    hallSend.connect(hallConv);
    hallConv.connect(masterInput);

    noiseBuffer = createNoiseBuffer(ctx, 2.0);
    return ctx;
  }

  /**
   * 为单次斩屏分配独立总线；连点重播时平滑淡出旧总线（防爆音与叠加浑浊）。
   */
  function allocateSlashBus(audioCtx) {
    const now = audioCtx.currentTime;
    if (activeSlashBus) {
      const stale = activeSlashBus;
      try {
        stale.gain.cancelScheduledValues(now);
        stale.gain.setValueAtTime(Math.max(0.0001, stale.gain.value), now);
        stale.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
        setTimeout(() => {
          try { stale.disconnect(); } catch {}
        }, 180);
      } catch {}
    }

    const bus = audioCtx.createGain();
    bus.gain.setValueAtTime(1, now);
    bus.connect(masterInput);
    bus.connect(chamberSend);
    bus.connect(hallSend);
    activeSlashBus = bus;
    return bus;
  }

  function createPanner(audioCtx, panValue, destination) {
    if (typeof audioCtx.createStereoPanner === 'function') {
      const panner = audioCtx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, panValue)), audioCtx.currentTime);
      panner.connect(destination);
      return panner;
    }
    return destination;
  }

  /**
   * 合成一段扫频破空风声 / 拔剑摩擦声。
   */
  function triggerNoiseSweep(audioCtx, dest, {
    start,
    duration,
    freqStart,
    freqPeak,
    freqEnd,
    q = 2.4,
    gain = 0.35,
    attack = 0.04,
    panStart = 0,
    panEnd = 0
  }) {
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(q, start);
    filter.frequency.setValueAtTime(freqStart, start);
    filter.frequency.exponentialRampToValueAtTime(freqPeak, start + duration * 0.42);
    filter.frequency.exponentialRampToValueAtTime(freqEnd, start + duration);

    const env = audioCtx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(gain, start + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(env);

    if (typeof audioCtx.createStereoPanner === 'function') {
      const panner = audioCtx.createStereoPanner();
      panner.pan.setValueAtTime(panStart, start);
      panner.pan.linearRampToValueAtTime(panEnd, start + duration);
      env.connect(panner);
      panner.connect(dest);
    } else {
      env.connect(dest);
    }

    src.start(start, Math.random() * 0.6);
    src.stop(start + duration + 0.05);
  }

  /**
   * 合成弹性钢剑非谐模态剑鸣（多泛音金属共鸣）。
   */
  function triggerSteelRing(audioCtx, dest, {
    start,
    baseFreq,
    duration = 1.25,
    gain = 0.16,
    pan = 0,
    brightness = 1
  }) {
    const out = createPanner(audioCtx, pan, dest);
    STEEL_MODAL_RATIOS.forEach((ratio, index) => {
      const freq = baseFreq * ratio;
      if (freq > 11000) return;

      const osc = audioCtx.createOscillator();
      osc.type = index === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq * 1.015, start);
      osc.frequency.exponentialRampToValueAtTime(freq, start + 0.06);

      const partialGain = (gain / Math.pow(index + 1, 1.35)) * (index > 1 ? brightness : 1);
      const partialDecay = duration / Math.pow(index + 1, 0.58);

      const env = audioCtx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(partialGain, start + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, start + partialDecay);

      osc.connect(env);
      env.connect(out);
      osc.start(start);
      osc.stop(start + partialDecay + 0.04);
    });
  }

  /**
   * 电影级低频冲击（斩击命中时的胸腔压迫感）。
   */
  function triggerSubImpact(audioCtx, dest, { start, freqStart = 120, freqEnd = 38, duration = 0.34, gain = 0.32 }) {
    const osc = audioCtx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqStart, start);
    osc.frequency.exponentialRampToValueAtTime(freqEnd, start + duration);

    const env = audioCtx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(gain, start + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(env);
    env.connect(dest);
    osc.start(start);
    osc.stop(start + duration + 0.04);
  }

  /**
   * 触发背景音乐短暂侧链闪避（平滑压低音量再缓慢回升）。
   */
  function duckBackgroundMusic(holdMs = 240, recoverMs = 880, minFactor = 0.35) {
    if (!backgroundAudio || backgroundAudio.paused || backgroundAudio.muted) return;
    if (typeof requestAnimationFrame !== 'function') return;

    if (duckRAF) cancelAnimationFrame(duckRAF);
    const startTime = performance.now();
    const attackMs = 95;
    const targetBase = baseMusicVolume;

    function step(now) {
      if (!backgroundAudio) return;
      const elapsed = now - startTime;
      let factor = 1;
      if (elapsed < attackMs) {
        const t = elapsed / attackMs;
        factor = 1 - (1 - minFactor) * t;
      } else if (elapsed < attackMs + holdMs) {
        factor = minFactor;
      } else if (elapsed < attackMs + holdMs + recoverMs) {
        const t = (elapsed - attackMs - holdMs) / recoverMs;
        const eased = 1 - Math.pow(1 - t, 3);
        factor = minFactor + (1 - minFactor) * eased;
      } else {
        backgroundAudio.volume = Math.max(0, Math.min(1, targetBase));
        duckRAF = 0;
        return;
      }

      backgroundAudio.volume = Math.max(0, Math.min(1, targetBase * factor));
      duckRAF = requestAnimationFrame(step);
    }

    duckRAF = requestAnimationFrame(step);
  }

  /**
   * 在首次用户交互时解锁音频上下文（静默无感知）。
   */
  function unlock() {
    if (isMuted()) return;
    ensureContext();
  }

  /**
   * 关联背景音乐元素，同步静音状态并跟踪用户设定的基础音量。
   */
  function attachBackgroundAudio(audio) {
    backgroundAudio = audio || null;
    if (!backgroundAudio) return;
    baseMusicVolume = Number.isFinite(backgroundAudio.volume) ? backgroundAudio.volume : 1;
  }

  /**
   * 更新背景音乐基础音量（供播放器滚轮调音调用）。
   */
  function setBaseMusicVolume(volume) {
    baseMusicVolume = Math.max(0, Math.min(1, volume));
    if (backgroundAudio && !duckRAF) {
      backgroundAudio.volume = baseMusicVolume;
    }
    return baseMusicVolume;
  }

  function getBaseMusicVolume() {
    return baseMusicVolume;
  }

  function scheduleBladeSlash(audioCtx, mode, elapsedSec = 0) {
    const bus = allocateSlashBus(audioCtx);
    const now = audioCtx.currentTime;
    const at = (sec) => now + Math.max(0, sec - elapsedSec);

    if (mode === 'shatter') {
      // 三连破阵碎徽斩：斜斩(340ms) -> 十字反斩(590ms) -> 聚势吸气 -> 中线突刺碎徽(840ms)
      duckBackgroundMusic(Math.max(120, Math.round(760 - elapsedSec * 1000)), 960, 0.3);

      // 一斩：斜斩 · Fendente
      triggerNoiseSweep(audioCtx, bus, {
        start: at(0.18),
        duration: 0.16,
        freqStart: 1500,
        freqPeak: 4200,
        freqEnd: 2200,
        q: 4.4,
        gain: 0.13,
        attack: 0.04,
        panStart: -0.55,
        panEnd: -0.15
      });
      triggerNoiseSweep(audioCtx, bus, {
        start: at(0.31),
        duration: 0.24,
        freqStart: 320,
        freqPeak: 2550,
        freqEnd: 460,
        q: 2.5,
        gain: 0.36,
        attack: 0.025,
        panStart: -0.7,
        panEnd: 0.6
      });
      triggerSubImpact(audioCtx, bus, {
        start: at(0.34),
        freqStart: 118,
        freqEnd: 44,
        duration: 0.22,
        gain: 0.22
      });
      triggerSteelRing(audioCtx, bus, {
        start: at(0.34),
        baseFreq: 739.99, // F#5
        duration: 0.85,
        gain: 0.15,
        pan: -0.25,
        brightness: 0.95
      });

      // 二斩：十字反斩 · Doppio Colpo
      triggerNoiseSweep(audioCtx, bus, {
        start: at(0.56),
        duration: 0.25,
        freqStart: 520,
        freqPeak: 3300,
        freqEnd: 620,
        q: 3.0,
        gain: 0.4,
        attack: 0.02,
        panStart: 0.65,
        panEnd: -0.6
      });
      triggerSubImpact(audioCtx, bus, {
        start: at(0.59),
        freqStart: 132,
        freqEnd: 42,
        duration: 0.24,
        gain: 0.26
      });
      triggerSteelRing(audioCtx, bus, {
        start: at(0.59),
        baseFreq: 880.0, // A5
        duration: 0.95,
        gain: 0.17,
        pan: 0.25,
        brightness: 1.15
      });
      triggerSteelRing(audioCtx, bus, {
        start: at(0.6),
        baseFreq: 1318.51, // E6 交叉铁鸣
        duration: 0.72,
        gain: 0.095,
        pan: -0.15,
        brightness: 1.1
      });

      // 终结三斩：聚势吸气 -> 中线突刺贯穿 -> 正式徽标震碎飞散
      triggerNoiseSweep(audioCtx, bus, {
        start: at(0.66),
        duration: 0.18,
        freqStart: 420,
        freqPeak: 1750,
        freqEnd: 4600,
        q: 4.5,
        gain: 0.2,
        attack: 0.15,
        panStart: 0,
        panEnd: 0
      });
      triggerNoiseSweep(audioCtx, bus, {
        start: at(0.83),
        duration: 0.32,
        freqStart: 1300,
        freqPeak: 5800,
        freqEnd: 820,
        q: 4.6,
        gain: 0.46,
        attack: 0.014,
        panStart: 0,
        panEnd: 0
      });
      triggerSubImpact(audioCtx, bus, {
        start: at(0.84),
        freqStart: 168,
        freqEnd: 34,
        duration: 0.48,
        gain: 0.42
      });
      triggerSteelRing(audioCtx, bus, {
        start: at(0.84),
        baseFreq: 1174.66, // D6 剑尖穿透清鸣
        duration: 1.65,
        gain: 0.18,
        pan: 0,
        brightness: 1.25
      });

      // 碎片崩飞的立体声晶体/钢片级联清响
      const shardNotes = [1760, 2093, 1567.98, 2349.32, 1396.91, 2637.02];
      const shardPans = [-0.72, 0.68, -0.45, 0.52, -0.25, 0.35];
      shardNotes.forEach((freq, idx) => {
        const t = at(0.855 + idx * 0.048);
        const out = createPanner(audioCtx, shardPans[idx], bus);
        const osc = audioCtx.createOscillator();
        osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq * 1.02, t);
        osc.frequency.exponentialRampToValueAtTime(freq, t + 0.04);

        const env = audioCtx.createGain();
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.068 * (1 - idx * 0.09), t + 0.003);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);

        osc.connect(env);
        env.connect(out);
        osc.start(t);
        osc.stop(t + 0.38);
      });
      return;
    }

    duckBackgroundMusic(mode === 'cross' ? 380 : 280, 900, 0.34);

    if (mode === 'cross') {
      // 十字连斩：330ms 第一刀（左上→右下）+ 500ms 第二刀反斩与中心交锋铁鸣
      triggerNoiseSweep(audioCtx, bus, {
        start: at(0.31),
        duration: 0.24,
        freqStart: 420,
        freqPeak: 2450,
        freqEnd: 520,
        q: 2.8,
        gain: 0.34,
        attack: 0.028,
        panStart: -0.65,
        panEnd: 0.55
      });
      triggerSteelRing(audioCtx, bus, {
        start: at(0.35),
        baseFreq: 659.25, // E5
        duration: 0.95,
        gain: 0.14,
        pan: -0.35,
        brightness: 0.9
      });

      // 第二刀反斩与中心交击
      triggerNoiseSweep(audioCtx, bus, {
        start: at(0.48),
        duration: 0.32,
        freqStart: 560,
        freqPeak: 3500,
        freqEnd: 620,
        q: 3.1,
        gain: 0.44,
        attack: 0.022,
        panStart: 0.65,
        panEnd: -0.55
      });
      triggerSubImpact(audioCtx, bus, {
        start: at(0.51),
        freqStart: 138,
        freqEnd: 40,
        duration: 0.38,
        gain: 0.34
      });
      triggerSteelRing(audioCtx, bus, {
        start: at(0.51),
        baseFreq: 880.0, // A5
        duration: 1.5,
        gain: 0.19,
        pan: 0.18,
        brightness: 1.2
      });
      triggerSteelRing(audioCtx, bus, {
        start: at(0.52),
        baseFreq: 1318.51, // E6 高泛音交击火花
        duration: 0.95,
        gain: 0.095,
        pan: -0.15,
        brightness: 1.15
      });
      return;
    }

    if (mode === 'thrust') {
      // 中线突刺：220ms 聚势反向吸气 -> 490ms 破空针刺贯穿 -> 迅捷剑尖清冽颤鸣
      triggerNoiseSweep(audioCtx, bus, {
        start: at(0.22),
        duration: 0.26,
        freqStart: 360,
        freqPeak: 1450,
        freqEnd: 4200,
        q: 4.2,
        gain: 0.19,
        attack: 0.21,
        panStart: 0,
        panEnd: 0
      });
      triggerNoiseSweep(audioCtx, bus, {
        start: at(0.48),
        duration: 0.28,
        freqStart: 1200,
        freqPeak: 5400,
        freqEnd: 920,
        q: 5.5,
        gain: 0.42,
        attack: 0.015,
        panStart: 0,
        panEnd: 0
      });
      triggerSubImpact(audioCtx, bus, {
        start: at(0.5),
        freqStart: 155,
        freqEnd: 44,
        duration: 0.32,
        gain: 0.3
      });
      triggerSteelRing(audioCtx, bus, {
        start: at(0.5),
        baseFreq: 1174.66, // D6 细长剑条高鸣
        duration: 1.55,
        gain: 0.17,
        pan: 0,
        brightness: 1.25
      });
      return;
    }

    // 默认 diagonal：经典斜斩 · Fendente（280ms 寒芒出鞘 -> 470ms 破空重斩 -> 510ms 寒钢余韵）
    triggerNoiseSweep(audioCtx, bus, {
      start: at(0.28),
      duration: 0.18,
      freqStart: 1400,
      freqPeak: 4200,
      freqEnd: 2200,
      q: 4.5,
      gain: 0.15,
      attack: 0.05,
      panStart: -0.5,
      panEnd: -0.1
    });
    triggerNoiseSweep(audioCtx, bus, {
      start: at(0.47),
      duration: 0.34,
      freqStart: 280,
      freqPeak: 2700,
      freqEnd: 420,
      q: 2.3,
      gain: 0.44,
      attack: 0.028,
      panStart: -0.7,
      panEnd: 0.7
    });
    triggerSubImpact(audioCtx, bus, {
      start: at(0.51),
      freqStart: 124,
      freqEnd: 38,
      duration: 0.36,
      gain: 0.32
    });
    triggerSteelRing(audioCtx, bus, {
      start: at(0.52),
      baseFreq: 739.99, // F#5
      duration: 1.5,
      gain: 0.17,
      pan: 0.22,
      brightness: 1.05
    });
  }

  /**
   * 播放与斩屏剑路精确同步的程序化剑气音效。
   * - 电脑端首次自动开场（allowUnlock=false）也会主动尝试创建/唤醒 AudioContext：
   *   若浏览器允许自动发声（running 或极速 resume 成功），立刻按补偿时差同步出声；
   *   若浏览器严格禁音保持 suspended，则放弃排程，绝不积压到后续点击延迟误响。
   * @param {'shatter' | 'diagonal' | 'cross' | 'thrust'} mode
   * @param {{ allowUnlock?: boolean }} options
   */
  function playBladeSlash(mode = 'shatter', { allowUnlock = true } = {}) {
    if (isMuted()) return false;

    const audioCtx = ensureContext();
    if (!audioCtx) return false;

    if (audioCtx.state === 'running' || allowUnlock) {
      scheduleBladeSlash(audioCtx, mode, 0);
      return true;
    }

    const triggerAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let settled = false;
    const expireTimer = setTimeout(() => { settled = true; }, 220);

    if (typeof audioCtx.resume === 'function') {
      audioCtx.resume().then(() => {
        clearTimeout(expireTimer);
        if (settled || isMuted() || audioCtx.state !== 'running') return;
        settled = true;
        const elapsedSec = ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - triggerAt) / 1000;
        scheduleBladeSlash(audioCtx, mode, elapsedSec);
      }).catch(() => {
        clearTimeout(expireTimer);
        settled = true;
      });
    }
    return false;
  }

  /**
   * 页面空白处点击溅射火星时的轻盈金属微响（和声锁调，随页签变调）。
   */
  function playSparkClick(xRatio = 0.5, theme = 'home') {
    if (isMuted()) return false;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - lastSparkTime < MIN_SPARK_INTERVAL_MS) return false;
    lastSparkTime = nowMs;

    const audioCtx = ensureContext();
    if (!audioCtx) return false;

    const scale = THEME_SCALES[theme] || THEME_SCALES.home;
    const freq = scale[sparkNoteIndex % scale.length];
    sparkNoteIndex += 1;

    const now = audioCtx.currentTime;
    const pan = (Math.max(0, Math.min(1, xRatio)) - 0.5) * 1.1;
    const out = createPanner(audioCtx, pan, masterInput);

    // 轻触铁刃微鸣 + 极短火花爆裂瞬态
    const osc = audioCtx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    const overtone = audioCtx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2.756, now);

    const env = audioCtx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.085, now + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    const overtoneEnv = audioCtx.createGain();
    overtoneEnv.gain.setValueAtTime(0.0001, now);
    overtoneEnv.gain.linearRampToValueAtTime(0.032, now + 0.002);
    overtoneEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    osc.connect(env);
    overtone.connect(overtoneEnv);
    env.connect(out);
    overtoneEnv.connect(out);
    env.connect(chamberSend);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 0.25);
    overtone.stop(now + 0.12);

    // 极轻火花碎响
    triggerNoiseSweep(audioCtx, out, {
      start: now,
      duration: 0.055,
      freqStart: 3200,
      freqPeak: 6800,
      freqEnd: 2400,
      q: 3.2,
      gain: 0.06,
      attack: 0.003,
      panStart: pan,
      panEnd: pan
    });

    return true;
  }

  return {
    unlock,
    attachBackgroundAudio,
    setBaseMusicVolume,
    getBaseMusicVolume,
    playBladeSlash,
    playSparkClick,
    isMuted
  };
}

export const soundFx = createSoundEngine();
