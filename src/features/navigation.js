export function initNavigation(reveal) {
  const views = new Map(
    Array.from(document.querySelectorAll('.page-view'), view => [view.id.slice('page-'.length), view])
  );
  const tabs = document.querySelectorAll('.nav-tab');
  const menu = document.getElementById('navTabs');
  const progress = document.getElementById('scroll-progress');
  const pageFromHash = () => location.hash.slice(1);
  let currentPage;

  function showPage(requestedPage, addHistory = false) {
    const page = views.has(requestedPage) ? requestedPage : 'home';
    menu.classList.remove('open');

    if (page === currentPage) {
      if (addHistory) window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const firstEntry = currentPage === undefined;
    const view = views.get(page);
    if (firstEntry) {
      view.classList.add('initial-entry');
      reveal.observe(document.querySelectorAll(`#${view.id} .fade-module, footer.fade-module`));
    } else {
      views.get(currentPage).classList.remove('initial-entry');
      reveal.finish();
    }

    currentPage = page;
    for (const [name, element] of views) element.classList.toggle('active', name === page);
    for (const tab of tabs) tab.classList.toggle('active', tab.dataset.page === page);
    window.scrollTo(0, 0);
    progress.style.width = '0%';

    if (addHistory && pageFromHash() !== page) history.pushState({ pageId: page }, '', `#${page}`);
    window.dispatchEvent(new CustomEvent('fiveweapons:pagechange', { detail: { page } }));
  }

  for (const link of document.querySelectorAll('[data-page]')) {
    link.addEventListener('click', () => showPage(link.dataset.page, true));
  }
  document.querySelector('.mobile-menu-btn').addEventListener('click', () => menu.classList.toggle('open'));
  window.addEventListener('hashchange', () => showPage(pageFromHash()));
  window.addEventListener('scroll', () => {
    const { scrollHeight, clientHeight, scrollTop } = document.documentElement;
    const max = scrollHeight - clientHeight;
    progress.style.width = `${max > 0 ? (scrollTop / max) * 100 : 0}%`;
  }, { passive: true });

  showPage(pageFromHash());
}
