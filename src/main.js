import { initBackgroundMusic } from './features/background-music.js';
import { initClipboard } from './features/clipboard.js';
import { initEquipmentFilter } from './features/equipment-filter.js';
import { initGallery } from './features/gallery.js';
import { initImageFallbacks, initLightbox } from './features/photos.js';
import { initIntroGate, playIntroSlash, replayIntroSlash, resolveEntryMode } from './features/intro.js';
import { initNavigation } from './features/navigation.js';
import { initParticles } from './features/particles.js';
import { createReveal } from './features/reveal.js';
import { initTiltCards } from './features/tilt-cards.js';

const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
const reveal = createReveal();
const entryMode = resolveEntryMode();

document.getElementById('year').textContent = new Date().getFullYear();
document.getElementById('replay-slash-btn').addEventListener('click', replayIntroSlash);

initNavigation(reveal);
initEquipmentFilter(reveal);
initGallery();
initTiltCards(isTouch);
initImageFallbacks();
initLightbox();
initClipboard();
const music = initBackgroundMusic({ deferAutoPlay: entryMode !== 'auto' });
initParticles(isTouch);

if (entryMode === 'gate') {
  initIntroGate({ isTouchDevice: isTouch, onEnter: () => music.playFromGesture() });
} else if (entryMode === 'probe') {
  music.probeAutoPlay().then((status) => {
    if (status === 'blocked') {
      initIntroGate({ isTouchDevice: false, onEnter: () => music.playFromGesture() });
    } else {
      music.startInitialPeek();
      playIntroSlash({ initial: true, skipEnterEase: true });
    }
  });
} else {
  playIntroSlash({ initial: true });
}
