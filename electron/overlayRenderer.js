const ICONS = {
      power_outage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
      battery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="16" height="10" rx="2" ry="2"/><line x1="22" y1="11" x2="22" y2="13"/><line x1="6" y1="10" x2="6" y2="14"/><line x1="10" y1="10" x2="10" y2="14"/></svg>',
      info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
      warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
      critical: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>'
    };

    const DEVICE_ICONS = {
      mouse: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 7v4"/></svg>',
      keyboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 8h.01"/><path d="M10 8h.01"/><path d="M14 8h.01"/><path d="M18 8h.01"/><path d="M8 12h.01"/><path d="M12 12h.01"/><path d="M16 12h.01"/><path d="M7 16h10"/></svg>',
      headset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/></svg>',
      microphone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>',
      battery: ICONS.battery,
      other: ICONS.battery
    };

    const stageEl = document.getElementById('stage');
    const bannerEl = document.getElementById('banner');
    const iconEl = document.getElementById('iconBadge');
    const titleEl = document.getElementById('title');
    const subtitleEl = document.getElementById('subtitle');
    const progressBarEl = document.getElementById('progressBar');

    let audioCtx = null;
    let hideTimer = null;
    let doneTimer = null;
    let enterAnimTimer = null;
    let activeId = null;

    function playSoftChime(type) {
      try {
        const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextCtor) return;
        if (!audioCtx) {
          audioCtx = new AudioContextCtor();
        }
        if (audioCtx.state === 'suspended') {
          audioCtx.resume().catch(() => {});
        }

        const now = audioCtx.currentTime;
        const patterns = {
          info: [
            { freq: 587.33, start: 0, dur: 0.11, vol: 0.07, wave: 'sine' },
            { freq: 880.0, start: 0.08, dur: 0.14, vol: 0.06, wave: 'sine' }
          ],
          power_outage: [
            { freq: 523.25, start: 0, dur: 0.12, vol: 0.085, wave: 'triangle' },
            { freq: 659.25, start: 0.1, dur: 0.16, vol: 0.075, wave: 'sine' }
          ],
          battery: [
            { freq: 493.88, start: 0, dur: 0.11, vol: 0.08, wave: 'sine' },
            { freq: 659.25, start: 0.09, dur: 0.14, vol: 0.07, wave: 'sine' }
          ],
          warning: [
            { freq: 587.33, start: 0, dur: 0.11, vol: 0.09, wave: 'triangle' },
            { freq: 523.25, start: 0.12, dur: 0.14, vol: 0.08, wave: 'triangle' }
          ],
          critical: [
            { freq: 740.0, start: 0, dur: 0.11, vol: 0.1, wave: 'triangle' },
            { freq: 554.37, start: 0.12, dur: 0.11, vol: 0.095, wave: 'triangle' },
            { freq: 740.0, start: 0.24, dur: 0.15, vol: 0.09, wave: 'sine' }
          ]
        };

        const notes = patterns[type] || patterns.info;
        for (const n of notes) {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = n.wave;
          osc.frequency.setValueAtTime(n.freq, now + n.start);

          gain.gain.setValueAtTime(0.0001, now + n.start);
          gain.gain.linearRampToValueAtTime(n.vol, now + n.start + 0.018);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);

          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(now + n.start);
          osc.stop(now + n.start + n.dur + 0.02);
        }
      } catch {
        // Ignore audio errors when audio device is unavailable
      }
    }

    function clearTimers() {
      if (hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }
      if (doneTimer) {
        clearTimeout(doneTimer);
        doneTimer = null;
      }
      if (enterAnimTimer) {
        clearTimeout(enterAnimTimer);
        enterAnimTimer = null;
      }
    }

    function beginHide(id) {
      clearTimers();
      bannerEl.classList.add('animating');
      bannerEl.classList.remove('visible');
      bannerEl.classList.add('leaving');
      doneTimer = setTimeout(() => {
        bannerEl.classList.remove('leaving', 'animating');
        if (window.overlayAPI && typeof window.overlayAPI.notifyAnimationDone === 'function') {
          window.overlayAPI.notifyAnimationDone(id);
        }
      }, 240);
    }

    function renderNotification(payload) {
      clearTimers();
      const id = payload.id;
      activeId = id;
      const type = ICONS[payload.type] ? payload.type : 'info';
      const duration = typeof payload.duration === 'number' ? payload.duration : 4200;

      stageEl.className = payload.position === 'top-right' ? 'stage pos-top-right' : 'stage';
      bannerEl.className = `banner animating type-${type}`;
      iconEl.innerHTML = (payload.icon && DEVICE_ICONS[payload.icon]) ? DEVICE_ICONS[payload.icon] : ICONS[type];
      titleEl.textContent = payload.title || 'Industrial Hub';
      subtitleEl.textContent = payload.subtitle || '';

      progressBarEl.getAnimations().forEach((a) => a.cancel());

      // Force reflow so enter animation always replays cleanly
      void bannerEl.offsetWidth;

      requestAnimationFrame(() => {
        bannerEl.classList.add('visible');
        progressBarEl.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration, easing: 'linear', fill: 'forwards' });
        enterAnimTimer = setTimeout(() => {
          bannerEl.classList.remove('animating');
          enterAnimTimer = null;
        }, 260);
      });

      if (payload.sound !== false) {
        playSoftChime(type);
      }

      hideTimer = setTimeout(() => {
        if (activeId === id) {
          beginHide(id);
        }
      }, duration);
    }

    if (window.overlayAPI) {
      window.overlayAPI.onShow((payload) => {
        renderNotification(payload || {});
      });
      window.overlayAPI.onHide(() => {
        beginHide(activeId);
      });
    }
