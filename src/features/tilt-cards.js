export function initTiltCards(isTouch) {
  if (isTouch) return;

  document.querySelectorAll('.tilt-card').forEach(card => {
    card.addEventListener('mouseenter', () => {
      if (!card.classList.contains('reveal-pending')) {
        card.style.transitionDelay = '0ms';
        card.classList.add('tilting');
      }
    });
    card.addEventListener('mousemove', (e) => {
      if (card.classList.contains('reveal-pending')) return;
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left, y = e.clientY - rect.top;
      const ry = ((x / rect.width) - 0.5) * 9, rx = ((y / rect.height) - 0.5) * -9;
      card.style.setProperty('--mx', x + 'px');
      card.style.setProperty('--my', y + 'px');
      card.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) translateY(-4px)`;
    });
    card.addEventListener('mouseleave', () => {
      card.classList.remove('tilting');
      card.style.transform = '';
    });
  });
}
