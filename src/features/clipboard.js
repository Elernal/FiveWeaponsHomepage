export function initClipboard() {
  const qq = '644071300';
  const toast = document.getElementById('toast');
  let toastTimer;

  function showToast() {
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
  }

  function fallbackCopy() {
    const input = document.createElement('input');
    input.value = qq;
    document.body.append(input);
    input.select();
    document.execCommand('copy');
    input.remove();
    showToast();
  }

  for (const button of document.querySelectorAll('[data-copy-qq]')) {
    button.addEventListener('click', () => {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(qq).then(showToast).catch(fallbackCopy);
      } else {
        fallbackCopy();
      }
    });
  }
}
