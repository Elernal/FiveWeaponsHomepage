export function createReveal() {
  const targets = new Set();
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || !targets.has(target)) continue;
      target.style.transitionDelay = target.dataset.delay || '0ms';
      target.classList.remove('reveal-pending');
      observer.unobserve(target);
    }
  }, {
    threshold: 0.06,
    rootMargin: '0px 0px -30px 0px'
  });

  function observe(elements) {
    for (const element of elements) {
      targets.add(element);
      element.style.transitionDelay = '0ms';
      element.classList.add('reveal-pending');
      observer.observe(element);
    }
  }

  function finish() {
    if (targets.size === 0) return;
    observer.disconnect();
    for (const element of targets) {
      element.classList.add('reveal-instant');
      element.classList.remove('reveal-pending');
      element.style.transitionDelay = '';
    }
    // Apply the final styles before enabling hover transitions again.
    void document.body.offsetWidth;
    for (const element of targets) element.classList.remove('reveal-instant');
    targets.clear();
  }

  return { observe, finish };
}
