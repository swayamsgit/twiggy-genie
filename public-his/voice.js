/* Voice mode for Twiggy Genie, in the Christmas Express design.
 *
 * Talk instead of typing: the words appear in the composer as they are heard,
 * the turn goes through the same /api/chat stream as typed text, and the reply
 * is spoken back. A spoken "yes" places the previewed order, but only through
 * the same confirmation the buttons use.
 */
(function () {
  'use strict';

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var synth = window.speechSynthesis;
  var state = {
    listening: false,
    speaking: false,
    rec: null,
    voiceOn: localStorage.getItem('twiggy-voice') !== 'off',
    awaitingConfirm: false,
    lang: localStorage.getItem('twiggy-voice-lang') || 'en-IN',
  };
  var SAY = {
    idle: '',
    listening: 'Listening…',
    thinking: 'Thinking…',
    speaking: 'Speaking…',
    denied: 'Microphone blocked. Allow it in the address bar, or type instead.',
    unsupported: 'This browser cannot listen. Typing still works.',
    silent: 'I did not catch that. Tap the mic and try again.',
    nomic: 'No microphone found. Typing still works.',
    network: 'Speech needs a connection. Typing still works.',
    unavailable: 'Speech is not responding in this browser. Typing still works.',
  };

  function el(tag, cls, html) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (html != null) node.innerHTML = html;
    return node;
  }

  function micButton() {
    return document.querySelector('#mic');
  }

  function setState(mode) {
    var mic = micButton();
    var hint = document.querySelector('.voicehint');
    if (mic) {
      mic.classList.toggle('on', mode === 'listening');
      mic.classList.toggle('busy', mode === 'thinking' || mode === 'speaking');
      mic.setAttribute('aria-pressed', mode === 'listening' ? 'true' : 'false');
      mic.setAttribute('aria-label', mode === 'listening' ? 'Stop listening' : 'Speak to Genie');
    }
    var reindeer = document.querySelector('.chatintro i');
    if (reindeer) reindeer.classList.toggle('hearing', mode === 'listening');
    if (hint) {
      hint.textContent = SAY[mode] || '';
      hint.hidden = !SAY[mode];
      hint.dataset.mode = mode;
    }
  }

  function mount() {
    var form = document.querySelector('#ask');
    if (!form) return;
    if (!form.querySelector('#mic')) {
      var mic = el('button', 'send mic', '');
      mic.type = 'button';
      mic.id = 'mic';
      mic.setAttribute('aria-label', 'Speak to Genie');
      mic.setAttribute('aria-pressed', 'false');
      mic.innerHTML = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 4a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V7a3 3 0 0 1 3-3Z"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
      var send = form.querySelector('.send');
      if (send && send.parentNode === form) form.insertBefore(mic, send);
      else form.appendChild(mic);
      var lang = el('button', 'send lang', state.lang === 'hi-IN' ? 'हिं' : 'EN');
      lang.type = 'button';
      lang.id = 'langToggle';
      lang.setAttribute('aria-label', 'Language for speech: English or Hindi');
      form.insertBefore(lang, mic);
    }
    if (!document.querySelector('.voicehint')) {
      var hint = el('div', 'voicehint');
      hint.hidden = true;
      hint.setAttribute('role', 'status');
      hint.setAttribute('aria-live', 'polite');
      form.after(hint);
    }
    var langBtn = document.querySelector('#langToggle');
    if (langBtn && !langBtn.dataset.bound) {
      langBtn.dataset.bound = '1';
      langBtn.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        state.lang = state.lang === 'en-IN' ? 'hi-IN' : 'en-IN';
        localStorage.setItem('twiggy-voice-lang', state.lang);
        langBtn.textContent = state.lang === 'hi-IN' ? 'हिं' : 'EN';
        setState('idle');
      });
    }
    var mic = micButton();
    if (mic && !mic.dataset.bound) {
      mic.dataset.bound = '1';
      mic.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        if (state.listening) stop();
        else start();
      });
    }
    if (!SR) setState('unsupported');
  }

  function start(options) {
    options = options || {};
    if (!SR) { setState('unsupported'); return; }
    if (state.listening) return;
    if (synth) synth.cancel();
    var rec = new SR();
    rec.lang = state.lang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onstart = function () { state.listening = true; setState('listening'); };
    rec.onresult = function (event) {
      var interim = '';
      var final = '';
      for (var i = event.resultIndex; i < event.results.length; i += 1) {
        var chunk = event.results[i][0].transcript;
        if (event.results[i].isFinal) final += chunk;
        else interim += chunk;
      }
      var input = document.querySelector('#ask input');
      if (input) input.value = (final || interim).trim();
      if (final.trim()) {
        state.listening = false;
        rec.stop();
        deliver(final.trim());
      }
    };
    rec.onerror = function (event) {
      state.listening = false;
      var code = event.error;
      if (code === 'not-allowed' || code === 'service-not-allowed') setState('denied');
      else if (code === 'no-speech') setState('silent');
      else if (code === 'audio-capture') setState('nomic');
      else if (code === 'network') setState('network');
      else setState('idle');
    };
    rec.onend = function () {
      state.listening = false;
      if (!state.speaking && !state.awaitingConfirm) setState('idle');
    };
    state.rec = rec;
    // Some browsers expose the API and then never start it (blocked service,
    // no device). Without a watchdog the button looks dead.
    var started = false;
    var watchdog = setTimeout(function () {
      if (!started && !state.listening) setState('unavailable');
    }, 1800);
    var realStart = rec.onstart;
    rec.onstart = function (event) {
      started = true;
      clearTimeout(watchdog);
      realStart(event);
    };
    var realError = rec.onerror;
    rec.onerror = function (event) {
      started = true;
      clearTimeout(watchdog);
      realError(event);
    };
    try {
      setState('listening');
      rec.start();
    } catch (err) {
      clearTimeout(watchdog);
      state.listening = false;
      setState('unavailable');
    }
  }

  function stop() {
    if (state.rec) { try { state.rec.stop(); } catch (e) { /* already stopped */ } }
    state.listening = false;
    setState('idle');
  }

  // A spoken word goes through exactly the same path as a typed one: the form's
  // submit, which the live layer turns into the /api/chat stream.
  function deliver(text) {
    if (state.awaitingConfirm && isAffirmative(text)) {
      var place = document.querySelector('[data-go="place-chat"]') || document.querySelector('[data-go="place"]');
      state.awaitingConfirm = false;
      if (place) { setState('thinking'); place.click(); return; }
    }
    if (state.awaitingConfirm && /^(no|nah|not yet|stop|cancel)\b/i.test(text)) {
      state.awaitingConfirm = false;
      setState('idle');
      return;
    }
    var form = document.querySelector('#ask');
    var input = form && form.querySelector('input');
    if (!form || !input) return;
    input.value = text;
    setState('thinking');
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  function isAffirmative(text) {
    return /\b(yes|yeah|yep|sure|okay|ok|confirm|confirmed|place it|place the order|go ahead|do it|haan|han|ha|theek hai|thik hai|kar do|kardo)\b/i.test(text);
  }

  function speak(text) {
    if (!synth || !state.voiceOn || !text) return;
    try {
      synth.cancel();
      var clean = String(text)
        .replace(/₹\s?(\d+)/g, '$1 rupees ')
        .replace(/[#*_`>]/g, '')
        .replace(/\s+/g, ' ')
        .slice(0, 420);
      var utter = new SpeechSynthesisUtterance(clean);
      utter.lang = state.lang;
      utter.rate = 1.03;
      utter.pitch = 1.04;
      var voices = synth.getVoices() || [];
      var pick = voices.filter(function (v) { return v.lang === state.lang; })[0] ||
        voices.filter(function (v) { return /^en[-_]IN/i.test(v.lang); })[0] ||
        voices.filter(function (v) { return /^en/i.test(v.lang); })[0];
      if (pick) utter.voice = pick;
      utter.onstart = function () { state.speaking = true; setState('speaking'); };
      utter.onend = function () {
        state.speaking = false;
        setState('idle');
        if (state.awaitingConfirm) setTimeout(function () { if (state.awaitingConfirm) start(); }, 250);
      };
      synth.speak(utter);
    } catch (e) {
      state.speaking = false;
      setState('idle');
    }
  }

  // The live layer calls this when a turn finishes, with the reply and whether a
  // preview is on screen waiting for a yes.
  window.TWIGGY = window.TWIGGY || {};
  window.TWIGGY.onTurnEnd = function (turn) {
    if (!turn) return;
    if (turn.text) speak(turn.text);
    state.awaitingConfirm = Boolean(turn.preview);
    if (state.awaitingConfirm && state.voiceOn && !state.speaking) {
      setState('idle');
    } else if (!state.speaking) {
      setState('idle');
    }
  };
  window.__voiceMount = mount;
  window.TWIGGY.voice = {
    start: start,
    stop: stop,
    speak: speak,
    // Exposed so the spoken path can be exercised without a microphone.
    deliver: deliver,
    state: function () { return { listening: state.listening, speaking: state.speaking, awaitingConfirm: state.awaitingConfirm, supported: Boolean(SR), voiceOn: state.voiceOn }; },
  };

  if (synth && typeof synth.getVoices === 'function') synth.getVoices();
  window.addEventListener('load', mount);
})();
