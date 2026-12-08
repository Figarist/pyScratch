// Decorative falling snow for the Christmas season. Remove or set
// <html data-snow="off"> to disable. Pure CSS animation, no JS loop.
(() => {
  const SNOW_UNTIL = '2027-01-10';
  const d = new Date();
  const today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  if (today > SNOW_UNTIL) return;
  if (document.documentElement.dataset.snow === 'off') return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const rnd = (a, b) => a + Math.random() * (b - a);
  const glyphs = ['❄', '❅', '•'];
  const count = window.innerWidth < 600 ? 14 : 26;
  const box = document.createElement('div');
  box.className = 'snow';
  box.setAttribute('aria-hidden', 'true');

  for (let i = 0; i < count; i++) {
    const f = document.createElement('span');
    const dur = rnd(9, 18);
    f.textContent = glyphs[i % glyphs.length];
    f.style.left = rnd(0, 100).toFixed(1) + '%';
    f.style.fontSize = Math.round(rnd(10, 22)) + 'px';
    f.style.opacity = rnd(0.25, 0.55).toFixed(2);
    f.style.animationDuration = dur.toFixed(1) + 's';
    f.style.animationDelay = (-rnd(0, dur)).toFixed(1) + 's';
    f.style.setProperty('--sway', Math.round(rnd(-30, 30)) + 'px');
    box.appendChild(f);
  }

  const pause = () => box.classList.toggle('snow-paused', document.hidden);
  document.addEventListener('visibilitychange', pause);
  pause();
  document.body.appendChild(box);
})();
