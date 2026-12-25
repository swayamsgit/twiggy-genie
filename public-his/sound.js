/* Christmas track for the site.
 *
 * He asked for it to play on its own: no gate, no prompt, and a control to stop
 * it. So the track is attempted the moment the page loads. Browsers refuse that
 * on a cold first visit, and when they do this file does not pretend otherwise:
 * it arms a single passive listener for the first real gesture anywhere in the
 * document (tap, key, touch, scroll), starts the track on that event, and removes
 * the listener. Nothing reports "playing" until audio is actually running.
 *
 * The choice is remembered in localStorage, so a visitor who stopped it stays
 * stopped across pages and visits, and it does not restart when the opening
 * animation plays again.
 *
 * The track is our own synth recording of the Jingle Bells chorus, published in
 * 1857 and in the public domain: nothing to license, nothing to attribute.
 */
(() => {
  const KEY = 'twiggy.sound';
  const LEVEL = 0.3;   // quiet under the animation
  const DUCK = 0.05;   // under the microphone
  const intro = document.querySelector('#intro');
  const replay = document.querySelector('#replay');

  const read = () => {
    try { return localStorage.getItem(KEY); } catch { return null; }
  };
  const write = (v) => {
    try { localStorage.setItem(KEY, v); } catch { /* private mode: session choice only */ }
  };

  let muted = read() === 'off';
  let el = null;
  let playing = false;
  let ducked = false;
  let fadeRaf = null;
  let armed = false;

  function track() {
    if (el) return el;
    el = new Audio('/assets/jingle-loop.mp3');
    el.loop = true;          // it plays again, for as long as it is wanted
    el.preload = 'auto';
    el.volume = 0;
    el.setAttribute('playsinline', '');
    return el;
  }

  function fadeTo(target, ms = 900) {
    if (!el) return;
    if (fadeRaf) cancelAnimationFrame(fadeRaf);
    const from = el.volume;
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      el.volume = Math.max(0, Math.min(1, from + (target - from) * k));
      if (k < 1) fadeRaf = requestAnimationFrame(step);
    };
    fadeRaf = requestAnimationFrame(step);
  }

  // One attempt, and if the browser says no, arm the first gesture. No retry
  // loops, no silent "playing" state.
  function attempt() {
    if (muted) return Promise.resolve(false);
    const a = track();
    if (!a.paused) { playing = true; return Promise.resolve(true); }
    const p = a.play();
    if (!p || !p.then) { playing = true; return Promise.resolve(true); }
    return p.then(() => {
      playing = true;
      fadeTo(ducked ? DUCK : LEVEL, 1400);
      paint();
      disarm();
      return true;
    }).catch(() => {
      playing = false;
      arm();
      paint();
      return false;
    });
  }

  const GESTURES = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
  function onFirstGesture() {
    attempt();
  }
  function arm() {
    if (armed) return;
    armed = true;
    for (const g of GESTURES) addEventListener(g, onFirstGesture, { passive: true, once: true });
  }
  function disarm() {
    if (!armed) return;
    armed = false;
    for (const g of GESTURES) removeEventListener(g, onFirstGesture);
  }

  function stop() {
    playing = false;
    if (el) fadeTo(0, 500);
  }

  // The stop control is on screen at all times.
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.id = 'sound';

  function paint() {
    pill.innerHTML = muted
      ? '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9h3l4-3v12l-4-3H4z"/><path d="M16 9l5 6M21 9l-5 6"/></svg><span>Music off</span>'
      : '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9h3l4-3v12l-4-3H4z"/><path d="M15 8.5a5 5 0 0 1 0 7M18 6a9 9 0 0 1 0 12"/></svg><span>Music on</span>';
    pill.setAttribute('aria-pressed', muted ? 'false' : 'true');
    pill.setAttribute('aria-label', muted ? 'Play the Christmas music' : 'Stop the Christmas music');
    pill.classList.toggle('off', muted);
  }

  pill.addEventListener('click', (e) => {
    e.stopPropagation();
    muted = !muted;
    write(muted ? 'off' : 'on');
    paint();
    if (muted) stop();
    else attempt();
  });

  function mount() {
    paint();
    (document.body || document.documentElement).appendChild(pill);
    attempt();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();

  // The animation plays again on request, and the music comes back with it, unless
  // the visitor has stopped it.
  if (replay) replay.addEventListener('click', () => { if (!muted) attempt(); });

  // Duck under the microphone so the assistant is never fighting the music.
  setInterval(() => {
    const v = window.TWIGGY && window.TWIGGY.voice;
    let busy = false;
    try {
      const s = v && v.state ? v.state() : null;
      busy = !!(s && (s.listening || s.speaking));
    } catch { busy = false; }
    if (busy === ducked) return;
    ducked = busy;
    if (playing && el && !el.paused) fadeTo(ducked ? DUCK : LEVEL, 350);
  }, 400);

  window.TWIGGY = window.TWIGGY || {};
  window.TWIGGY.sound = {
    state: () => ({ muted, playing: !!(el && !el.paused), ducked, armed }),
    stop: () => { muted = true; write('off'); paint(); stop(); },
    start: () => { muted = false; write('on'); paint(); attempt(); },
  };
})();
