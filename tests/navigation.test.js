import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { initNavigation } from '../src/features/navigation.js';
import { createReveal } from '../src/features/reveal.js';

test('tab changes finish initial animations and browser history restores the correct page', async () => {
  const template = readFileSync('index.html', 'utf8');
  document.body.innerHTML = template.match(/<body>([\s\S]*)<\/body>/)[1]
    .replace(/<!-- page:(\w+) -->/g, (_, page) => readFileSync(`src/pages/${page}.html`, 'utf8'));
  window.history.replaceState(null, '', '/FiveWeaponsHomepage/');
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

  const showTab = (page) => document.querySelector(`.nav-tab[data-page="${page}"]`).click();
  const currentPage = () => document.querySelector('.page-view.active').id;
  const moveHistory = async (direction) => {
    const changed = new Promise(resolve => window.addEventListener('hashchange', resolve, { once: true }));
    window.history[direction]();
    await changed;
  };

  try {
    initNavigation(createReveal());
    expect(currentPage()).toBe('page-home');
    expect(document.querySelector('.initial-entry').id).toBe('page-home');
    expect(document.querySelector('#page-home .reveal-pending')).not.toBeNull();

    showTab('equipment');
    expect(currentPage()).toBe('page-equipment');
    expect(window.location.hash).toBe('#equipment');
    expect(document.querySelector('.initial-entry, .reveal-pending')).toBeNull();

    await moveHistory('back');
    expect(window.location.hash).toBe('');
    expect(currentPage()).toBe('page-home');
    await moveHistory('forward');
    expect(currentPage()).toBe('page-equipment');

    showTab('culture');
    expect(currentPage()).toBe('page-culture');
    showTab('gallery');
    expect(currentPage()).toBe('page-gallery');
    showTab('home');
    expect(currentPage()).toBe('page-home');
    expect(document.querySelector('.initial-entry, .reveal-pending')).toBeNull();
  } finally {
    vi.unstubAllGlobals();
    scroll.mockRestore();
  }
});
