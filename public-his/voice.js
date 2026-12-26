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
  var provider = { stt: false, tts: false, checked: false };
  async function checkProvider() {
    if (provider.checked) return provider;
    try {
      var res = await fetch((window.TWIGGY && window.TWIGGY.base ? window.TWIGGY.base() : '') + '/api/voice/status', { cache: 'no-store' });
      if (res.ok) {
        var body = await res.json();
        provider.stt = Boolean(body.stt);
        provider.tts = Boolean(body.tts);
      }
    } catch (e) { /* no provider: browser speech */ }
    provider.checked = true;
    return provider;
  }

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
    asking: 'Waiting for the microphone…',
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
      // A failure line explains itself once, then gets out of the way.
      if (hint._t) { clearTimeout(hint._t); hint._t = null; }
      if (SAY[mode] && ['denied', 'unavailable', 'nomic', 'network', 'silent'].indexOf(mode) !== -1) {
        hint._t = setTimeout(function () { hint.hidden = true; }, 6000);
      }
    }
  }

  function mount() {
    var form = document.querySelector('#ask');
    if (!form) return;
    // Ask the server once whether Gnani is available, so the microphone and the
    // reply use it instead of whatever the browser happens to ship.
    checkProvider();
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
      // Hold to talk, tap to toggle: both feel right, and a hold that lasts less
      // than a click still opens the mic for a moment.
      var pressedAt = 0;
      mic.addEventListener('pointerdown', function (event) {
        if (event.pointerType === 'touch') return;
        pressedAt = Date.now();
        event.preventDefault();
        if (!state.listening) start();
      });
      mic.addEventListener('pointerup', function (event) {
        if (event.pointerType === 'touch') return;
        event.preventDefault();
        var held = Date.now() - pressedAt;
        if (state.listening && held > 250) stop();
      });
      mic.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        if (state.listening) stop();
        else start();
      });
    }
    if (!SR) setState('unsupported');
  }

  async function startViaGnani() {
    var base = window.TWIGGY && window.TWIGGY.base ? window.TWIGGY.base() : '';
    if (!navigator.mediaDevices || !window.MediaRecorder) { setState('unavailable'); return; }
    // A permission prompt can sit there unanswered. Say what is happening, and stop
    // claiming to listen if nothing arrives.
    setState('asking');
    var answered = false;
    var watchdog = setTimeout(function () {
      if (!answered) setState('denied');
    }, 6000);
    try {
      var stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      answered = true;
      clearTimeout(watchdog);
      var chunks = [];
      var rec = new MediaRecorder(stream);
      state.recorder = rec;
      rec.ondataavailable = function (event) { if (event.data && event.data.size) chunks.push(event.data); };
      rec.onstop = async function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        setState('thinking');
        try {
          var blob = new Blob(chunks, { type: chunks[0] ? chunks[0].type : 'audio/webm' });
          var res = await fetch(base + '/api/voice/stt?lang=' + encodeURIComponent(state.lang), { method: 'POST', headers: { 'content-type': blob.type }, body: blob });
          if (!res.ok) { setState('unavailable'); return; }
          var body = await res.json();
          var text = (body.transcript || body.text || body.result || '').toString().trim();
          if (!text) { setState('silent'); return; }
          var input = document.querySelector('#ask input');
          if (input) input.value = text;
          deliver(text);
        } catch (e) { setState('unavailable'); }
      };
      rec.start();
      state.listening = true;
      setState('listening');
    } catch (err) {
      answered = true;
      clearTimeout(watchdog);
      state.listening = false;
      if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) setState('denied');
      else if (err && err.name === 'NotFoundError') setState('nomic');
      else setState('unavailable');
    }
  }

  async function start(options) {
    options = options || {};
    if (!provider.checked) { try { await checkProvider(); } catch (e) { /* browser fallback */ } }
    // Gnani first when the deployment has it; the browser API otherwise.
    if (provider.stt && !options.forceBrowser) { startViaGnani(); return; }
    if (!SR) { setState('unsupported'); return; }
    if (state.listening) return;
    if (synth) synth.cancel();
    if (state.audio) { try { state.audio.pause(); } catch (e) { /* already stopped */ } state.speaking = false; }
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
    if (state.recorder && state.recorder.state === 'recording') {
      try { state.recorder.stop(); } catch (e) { /* already stopped */ }
      state.listening = false;
      return;
    }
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

  async function speakViaGnani(text) {
    var base = window.TWIGGY && window.TWIGGY.base ? window.TWIGGY.base() : '';
    try {
      setState('speaking');
      state.speaking = true;
      var res = await fetch(base + '/api/voice/tts?lang=' + encodeURIComponent(state.lang), {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: text,
      });
      if (!res.ok) { state.speaking = false; setState('idle'); return false; }
      var blob = await res.blob();
      var audio = new Audio(URL.createObjectURL(blob));
      state.audio = audio;
      audio.onended = function () { state.speaking = false; setState('idle'); };
      await audio.play();
      return true;
    } catch (e) {
      state.speaking = false;
      setState('idle');
      return false;
    }
  }

  // Speech reads a cleaned copy: rupee signs become words, markdown goes, and the
  // sentence stops at a sensible length.
  function speakable(text) {
    return String(text)
      .replace(/₹\s?(\d[\d,]*)/g, '$1 rupees')
      .replace(/[#*_`>]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 420);
  }

  function speak(text) {
    if (!state.voiceOn || !text) return;
    var said = speakable(text);
    if (!said) return;
    if (provider.tts) { speakViaGnani(said).then(function (ok) { if (!ok) speakBrowser(said); }); return; }
    if (!provider.checked) checkProvider();
    speakBrowser(said);
  }

  function speakBrowser(text) {
    if (!synth || !text) return;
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
