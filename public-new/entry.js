'use strict';
/* His landing animation, as the entry to the site.
 * It plays once over the home page and hands over when it finishes or is
 * skipped, fails open if it never loads, is skipped entirely for reduced
 * motion or a group invite, and can be replayed from the hero button. */
(() => {
  const entry = document.getElementById('entry');
  if (!entry) return;
  const frame = document.getElementById('entryFrame');
  const shell = ['header', 'main', 'footer', '#dock'].map((sel) => document.querySelector(sel)).filter(Boolean);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const isGroup = new URLSearchParams(location.search).has('group');
  let closed = false;
  let fallback;

  function lock(on) {
    for (const el of shell) el.inert = on;
    document.body.classList.toggle('intro-lock', on);
  }

  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(fallback);
    lock(false);
    entry.classList.add('leave');
    setTimeout(() => { entry.style.display = 'none'; }, 420);
  }

  function play() {
    closed = false;
    clearTimeout(fallback);
    entry.style.display = '';
    entry.classList.remove('leave');
    if (!entry.isConnected) document.body.append(entry);
    lock(true);
    if (frame) frame.src = frame.getAttribute('src');
    // Never hold the app hostage: whatever happens, the site is usable shortly.
    fallback = setTimeout(close, 15000);
  }

  if (reduced.matches || isGroup) {
    entry.style.display = 'none';
    lock(false);
    document.body.classList.remove('intro-lock');
  } else {
    lock(true);
    fallback = setTimeout(close, 15000);
    window.addEventListener('message', (event) => {
      const data = event.data;
      if (data && data.type === 'twiggy:intro-end') close();
    });
    if (frame) frame.addEventListener('error', close);
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
    reduced.addEventListener('change', close);
  }

  const replay = document.getElementById('replay');
  if (replay) replay.addEventListener('click', () => { play(); });
})();
