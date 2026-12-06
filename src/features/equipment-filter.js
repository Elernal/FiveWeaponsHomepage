export function initEquipmentFilter(reveal) {
  const page = document.getElementById('page-equipment');
  const filters = page.querySelectorAll('[data-filter]');
  const cards = page.querySelectorAll('.equip-card');

  for (const filter of filters) {
    filter.addEventListener('click', () => {
      for (const button of filters) button.classList.toggle('active', button === filter);

      const visible = [];
      const category = filter.dataset.filter;
      for (const card of cards) {
        const match = category === 'all' || card.dataset.cat === category;
        card.classList.toggle('hidden', !match);
        if (!match) continue;
        card.classList.remove('tilting');
        card.dataset.delay = `${(visible.length % 3) * 130}ms`;
        visible.push(card);
      }
      reveal.observe(visible);
    });
  }
}
