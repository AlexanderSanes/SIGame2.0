const key = 'sigame:snow';
const toggle = document.querySelector('#snow-toggle');

function renderSnow(enabled) {
  document.documentElement.classList.toggle('snow-off', !enabled);
  toggle?.setAttribute('aria-pressed', String(enabled));
}

renderSnow(localStorage.getItem(key) !== '0');
toggle?.addEventListener('click', () => {
  const enabled = toggle.getAttribute('aria-pressed') !== 'true';
  renderSnow(enabled);
  localStorage.setItem(key, enabled ? '1' : '0');
});
window.addEventListener('storage', event => {
  if (event.key === key) renderSnow(event.newValue !== '0');
});
