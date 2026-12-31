(function () {
      const canvas = document.getElementById('canvas');
      const ctx = canvas.getContext('2d', { alpha: true });

      const BIN_WIDTH = 6; // CSS px per snowdrift column (smooth quadratic curves, fewer bins)
      const AREA_BASELINE = 1920 * 1080;
      const DEFAULT_TARGET_FPS = 60;
      const VALID_FPS_VALUES = new Set([30, 60, 120]);
      let targetFps = DEFAULT_TARGET_FPS;
      let frameIntervalMs = 1000 / targetFps;
      const DRIFT_PAD_TOP = 4;
      const DRIFT_PAD_BOTTOM = 4;
      const DEPOSIT_KERNEL = [0.16, 0.48, 1.0, 0.48, 0.16];

      let width = window.innerWidth;
      let height = window.innerHeight;

      const state = {
        effectiveEffect: 'none', // 'none' | 'snow' | 'leaves'
        intensity: 60,
        maxSnowHeightPx: 34,
        targetFps: DEFAULT_TARGET_FPS,
        fireworksActive: false,
        fireworksVolume: 70,
        isPrimary: true
      };

      let windows = []; // Sorted front-to-back (zIndex 0 = topmost)
      const driftsByHwnd = new Map(); // hwnd -> drift record with cached offscreen bitmap
      let shedParticles = []; // Falling snow clumps when a window minimizes/closes or shakes
      let snowflakes = [];
      let leaves = [];

      // Fireworks simulation
      let rockets = [];
      let sparks = [];
      let flashes = [];
      let fireworksStartedAt = 0;
      let fireworksDurationMs = 120000;
      let nextRocketAt = 0;

      // Loop & pause state
      let rafId = null;
      let frameTimerId = null;
      let lastFrameTime = 0;
      let elapsedSec = 0;
      let frameCounter = 0;
      let isInteractionPaused = false;
      let isSystemPaused = false;
      let isScreenOccluded = false;
      let canvasIsClean = true;

      // =========================================================================
      // Offscreen Pre-rendered Sprites (Snowflakes, Autumn Leaves & Fireworks)
      // =========================================================================
      const snowSprites = [];
      const leafSprites = [];
      const flashSprites = new Map();
      const sparkSprites = new Map();

      function createSnowSprites() {
        snowSprites.length = 0;
        const sizes = [12, 18, 26];
        for (let i = 0; i < sizes.length; i++) {
          const s = sizes[i];
          const off = document.createElement('canvas');
          off.width = s;
          off.height = s;
          const octx = off.getContext('2d');
          const c = s / 2;
          const grad = octx.createRadialGradient(c, c, 0, c, c, c);
          grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
          grad.addColorStop(0.45, 'rgba(240, 248, 255, 0.92)');
          grad.addColorStop(0.75, 'rgba(215, 236, 255, 0.35)');
          grad.addColorStop(1, 'rgba(215, 236, 255, 0)');
          octx.fillStyle = grad;
          octx.beginPath();
          octx.arc(c, c, c, 0, Math.PI * 2);
          octx.fill();
          snowSprites.push(off);
        }

        // Crisp 6-pointed crystalline snowflake sprite for near-layer flakes
        const cs = 28;
        const crystal = document.createElement('canvas');
        crystal.width = cs;
        crystal.height = cs;
        const cctx = crystal.getContext('2d');
        const cc = cs / 2;
        cctx.translate(cc, cc);
        cctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
        cctx.lineCap = 'round';
        cctx.lineWidth = 1.4;
        for (let arm = 0; arm < 6; arm++) {
          cctx.save();
          cctx.rotate((arm * Math.PI) / 3);
          cctx.beginPath();
          cctx.moveTo(0, 0);
          cctx.lineTo(0, -10.5);
          cctx.moveTo(0, -5.5);
          cctx.lineTo(-2.8, -8.2);
          cctx.moveTo(0, -5.5);
          cctx.lineTo(2.8, -8.2);
          cctx.stroke();
          cctx.restore();
        }
        cctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
        cctx.beginPath();
        cctx.arc(0, 0, 2, 0, Math.PI * 2);
        cctx.fill();
        snowSprites.push(crystal);
      }

      function createLeafSprites() {
        leafSprites.length = 0;
        const palettes = [
          { fill: '#dc2626', accent: '#991b1b', vein: '#fca5a5', maple: true },
          { fill: '#ea580c', accent: '#9a3412', vein: '#fdba74', maple: true },
          { fill: '#d97706', accent: '#92400e', vein: '#fde68a', maple: false },
          { fill: '#eab308', accent: '#a16207', vein: '#fef08a', maple: false },
          { fill: '#b45309', accent: '#78350f', vein: '#fcd34d', maple: true }
        ];

        for (let i = 0; i < palettes.length; i++) {
          const p = palettes[i];
          const s = 44;
          const off = document.createElement('canvas');
          off.width = s;
          off.height = s;
          const octx = off.getContext('2d');
          octx.translate(s / 2, s / 2);

          const grad = octx.createLinearGradient(-14, -14, 14, 14);
          grad.addColorStop(0, p.fill);
          grad.addColorStop(1, p.accent);
          octx.fillStyle = grad;
          octx.strokeStyle = p.accent;
          octx.lineWidth = 1;

          octx.beginPath();
          if (p.maple) {
            // Stylized 5-lobe maple leaf
            octx.moveTo(0, -16);
            octx.lineTo(3.5, -8.5);
            octx.lineTo(13, -10.5);
            octx.lineTo(9.5, -2.5);
            octx.lineTo(16, 2.5);
            octx.lineTo(7.5, 5.5);
            octx.lineTo(9, 12.5);
            octx.lineTo(1.5, 9.5);
            octx.lineTo(0, 14);
            octx.lineTo(-1.5, 9.5);
            octx.lineTo(-9, 12.5);
            octx.lineTo(-7.5, 5.5);
            octx.lineTo(-16, 2.5);
            octx.lineTo(-9.5, -2.5);
            octx.lineTo(-13, -10.5);
            octx.lineTo(-3.5, -8.5);
            octx.closePath();
          } else {
            // Stylized teardrop/birch-oak autumn leaf
            octx.moveTo(0, -16);
            octx.bezierCurveTo(11, -11, 13, 3, 0, 13);
            octx.bezierCurveTo(-13, 3, -11, -11, 0, -16);
            octx.closePath();
          }
          octx.fill();
          octx.stroke();

          // Stem & central veins
          octx.strokeStyle = p.vein;
          octx.lineWidth = 1.1;
          octx.globalAlpha = 0.72;
          octx.beginPath();
          octx.moveTo(0, -11);
          octx.lineTo(0, 16);
          octx.moveTo(0, -4);
          octx.lineTo(6.5, -6.5);
          octx.moveTo(0, -4);
          octx.lineTo(-6.5, -6.5);
          octx.moveTo(0, 2);
          octx.lineTo(7, 0);
          octx.moveTo(0, 2);
          octx.lineTo(-7, 0);
          octx.stroke();

          leafSprites.push(off);
        }
      }

      // =========================================================================
      // Web Audio API Fireworks Synthesizer (100% Offline, Primary Display Only)
      // =========================================================================
      let audioCtx = null;
      let masterGain = null;
      let compressor = null;
      let noiseBuffer = null;

      function ensureAudio() {
        if (!state.isPrimary || state.fireworksVolume <= 0) return null;
        try {
          const Ctor = window.AudioContext || window.webkitAudioContext;
          if (!Ctor) return null;
          if (!audioCtx) {
            audioCtx = new Ctor();
            compressor = audioCtx.createDynamicsCompressor();
            compressor.threshold.setValueAtTime(-14, audioCtx.currentTime);
            compressor.knee.setValueAtTime(18, audioCtx.currentTime);
            compressor.ratio.setValueAtTime(6, audioCtx.currentTime);
            compressor.attack.setValueAtTime(0.004, audioCtx.currentTime);
            compressor.release.setValueAtTime(0.18, audioCtx.currentTime);

            masterGain = audioCtx.createGain();
            masterGain.gain.setValueAtTime((state.fireworksVolume / 100) * 0.75, audioCtx.currentTime);

            compressor.connect(masterGain);
            masterGain.connect(audioCtx.destination);

            // Pre-generate 2 seconds of white noise buffer
            const sampleRate = audioCtx.sampleRate;
            const len = sampleRate * 2;
            noiseBuffer = audioCtx.createBuffer(1, len, sampleRate);
            const data = noiseBuffer.getChannelData(0);
            for (let i = 0; i < len; i++) {
              data[i] = Math.random() * 2 - 1;
            }
          }
          if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
          }
          if (masterGain) {
            masterGain.gain.setTargetAtTime((state.fireworksVolume / 100) * 0.75, audioCtx.currentTime, 0.03);
          }
          return audioCtx;
        } catch {
          return null;
        }
      }

      function suspendAudio() {
        if (!audioCtx) return;
        try {
          if (masterGain) {
            masterGain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.05);
          }
          setTimeout(() => {
            if (!state.fireworksActive && audioCtx && audioCtx.state === 'running') {
              audioCtx.suspend().catch(() => {});
            }
          }, 220);
        } catch {}
      }

      function createPanner(ctxAudio, normX) {
        if (typeof ctxAudio.createStereoPanner === 'function') {
          const pan = ctxAudio.createStereoPanner();
          pan.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, normX * 2 - 1)), ctxAudio.currentTime);
          pan.connect(compressor);
          return pan;
        }
        return compressor;
      }

      function playLaunchSound(normX) {
        const ctxAudio = ensureAudio();
        if (!ctxAudio || !noiseBuffer) return;
        try {
          const now = ctxAudio.currentTime;
          const dest = createPanner(ctxAudio, normX);

          // Filtered whoosh
          const src = ctxAudio.createBufferSource();
          src.buffer = noiseBuffer;
          const bp = ctxAudio.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(600, now);
          bp.frequency.exponentialRampToValueAtTime(1900, now + 0.42);
          bp.Q.setValueAtTime(2.4, now);

          const gain = ctxAudio.createGain();
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.09, now + 0.08);
          gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.45);

          src.connect(bp);
          bp.connect(gain);
          gain.connect(dest);
          src.start(now, Math.random() * 0.8, 0.48);
        } catch {}
      }

      function playBurstSound(normX, kind) {
        const ctxAudio = ensureAudio();
        if (!ctxAudio || !noiseBuffer) return;
        try {
          const now = ctxAudio.currentTime;
          const dest = createPanner(ctxAudio, normX);

          // 1. Sub-bass punch
          const osc = ctxAudio.createOscillator();
          const oscGain = ctxAudio.createGain();
          osc.type = 'triangle';
          const startFreq = 95 + Math.random() * 30;
          osc.frequency.setValueAtTime(startFreq, now);
          osc.frequency.exponentialRampToValueAtTime(30, now + 0.34);

          oscGain.gain.setValueAtTime(0.001, now);
          oscGain.gain.linearRampToValueAtTime(0.42, now + 0.008);
          oscGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.38);

          osc.connect(oscGain);
          oscGain.connect(dest);
          osc.start(now);
          osc.stop(now + 0.4);

          // 2. Main explosion roar (sweeping lowpass noise)
          const roar = ctxAudio.createBufferSource();
          roar.buffer = noiseBuffer;
          const lp = ctxAudio.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(2400 + Math.random() * 800, now);
          lp.frequency.exponentialRampToValueAtTime(180, now + 0.85);

          const roarGain = ctxAudio.createGain();
          roarGain.gain.setValueAtTime(0.001, now);
          roarGain.gain.linearRampToValueAtTime(0.36, now + 0.012);
          roarGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.95);

          roar.connect(lp);
          lp.connect(roarGain);
          roarGain.connect(dest);
          roar.start(now, Math.random() * 0.5, 1.0);

          // 3. Glitter/crackle tail
          const crackleCount = kind === 'crackle' ? 11 : (kind === 'willow' ? 7 : 4);
          for (let i = 0; i < crackleCount; i++) {
            const delay = 0.22 + Math.random() * 0.65;
            const cSrc = ctxAudio.createBufferSource();
            cSrc.buffer = noiseBuffer;
            const hp = ctxAudio.createBiquadFilter();
            hp.type = 'highpass';
            hp.frequency.setValueAtTime(2800 + Math.random() * 2600, now + delay);

            const cGain = ctxAudio.createGain();
            const peak = (kind === 'crackle' ? 0.14 : 0.08) * (0.6 + Math.random() * 0.6);
            cGain.gain.setValueAtTime(0.0008, now + delay);
            cGain.gain.linearRampToValueAtTime(peak, now + delay + 0.004);
            cGain.gain.exponentialRampToValueAtTime(0.0006, now + delay + 0.035);

            cSrc.connect(hp);
            hp.connect(cGain);
            cGain.connect(dest);
            cSrc.start(now + delay, Math.random() * 1.2, 0.045);
          }
        } catch {}
      }

      // =========================================================================
      // Canvas Sizing (Locked to 1x CSS DPR — saves up to 4x GPU fill-rate on 2K/4K)
      // =========================================================================
      function resizeCanvas() {
        width = Math.max(1, window.innerWidth);
        height = Math.max(1, window.innerHeight);
        canvas.width = width;
        canvas.height = height;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        canvasIsClean = true;
        syncParticleCounts();
        recomputeScreenOcclusion();
      }

      window.addEventListener('resize', resizeCanvas);

      // =========================================================================
      // Snowflakes & Leaves Population (In-place Reset — Zero Per-Frame GC Churn)
      // =========================================================================
      function resetSnowflake(f, randomY) {
        const roll = Math.random();
        let layer = 1;
        if (roll < 0.35) layer = 0;
        else if (roll > 0.80) layer = 2;

        const radius = layer === 0
          ? 1.5 + Math.random() * 1.1
          : layer === 1
          ? 2.5 + Math.random() * 1.5
          : 4.0 + Math.random() * 2.2;

        const speedY = layer === 0
          ? 30 + Math.random() * 22
          : layer === 1
          ? 52 + Math.random() * 28
          : 76 + Math.random() * 36;

        const alpha = layer === 0
          ? 0.48 + Math.random() * 0.2
          : layer === 1
          ? 0.72 + Math.random() * 0.18
          : 0.88 + Math.random() * 0.12;

        const spriteIndex = layer === 2 && Math.random() < 0.55 ? 3 : layer;
        const drawSize = radius * 2.4;

        f.x = Math.random() * width;
        f.y = randomY ? Math.random() * height : -radius * 2 - Math.random() * 60;
        f.radius = radius;
        f.drawSize = drawSize;
        f.halfDraw = drawSize * 0.5;
        f.speedY = speedY;
        f.swayAmp = (layer === 0 ? 10 : layer === 1 ? 18 : 26) * (0.6 + Math.random() * 0.7);
        f.swayFreq = 0.6 + Math.random() * 1.1;
        f.phase = Math.random() * Math.PI * 2;
        f.alpha = alpha;
        f.spriteIndex = spriteIndex;
        f.rot = Math.random() * Math.PI * 2;
        f.rotSpeed = (Math.random() - 0.5) * 0.9;
        return f;
      }

      function spawnSnowflake(randomY) {
        return resetSnowflake({}, randomY);
      }

      function resetLeaf(lf, randomY) {
        const size = 18 + Math.random() * 16;
        lf.x = Math.random() * width;
        lf.y = randomY ? Math.random() * height : -size - Math.random() * 80;
        lf.size = size;
        lf.halfSize = size * 0.5;
        lf.speedY = 42 + Math.random() * 34;
        lf.vxBias = 0;
        lf.swayAmp = 34 + Math.random() * 32;
        lf.swayFreq = 0.8 + Math.random() * 0.9;
        lf.phase = Math.random() * Math.PI * 2;
        lf.rot = Math.random() * Math.PI * 2;
        lf.rotSpeed = (Math.random() - 0.5) * 2.2;
        lf.tiltPhase = Math.random() * Math.PI * 2;
        lf.tiltSpeed = 1.4 + Math.random() * 2.0;
        lf.alpha = 0.82 + Math.random() * 0.18;
        lf.spriteIndex = Math.floor(Math.random() * leafSprites.length);
        return lf;
      }

      function spawnLeaf(randomY) {
        return resetLeaf({}, randomY);
      }

      function syncParticleCounts() {
        const areaFactor = Math.max(0.45, Math.min(1.5, (width * height) / AREA_BASELINE));
        const normIntensity = Math.max(0.1, Math.min(1.0, state.intensity / 100));

        if (state.effectiveEffect === 'snow') {
          const targetSnow = Math.round((30 + normIntensity * 130) * areaFactor);
          while (snowflakes.length < targetSnow) snowflakes.push(spawnSnowflake(true));
          if (snowflakes.length > targetSnow) snowflakes.length = targetSnow;
          leaves.length = 0;
        } else if (state.effectiveEffect === 'leaves') {
          const targetLeaves = Math.round((14 + normIntensity * 54) * areaFactor);
          while (leaves.length < targetLeaves) leaves.push(spawnLeaf(true));
          if (leaves.length > targetLeaves) leaves.length = targetLeaves;
          snowflakes.length = 0;
        } else {
          snowflakes.length = 0;
          leaves.length = 0;
        }
      }

      // =========================================================================
      // Snowdrift Management per Window HWND
      // =========================================================================
      function resampleBins(oldBins, newLen) {
        const next = new Float32Array(newLen);
        if (!oldBins || oldBins.length === 0 || newLen === 0) return next;
        const ratio = oldBins.length / newLen;
        for (let i = 0; i < newLen; i++) {
          const srcIdx = Math.min(oldBins.length - 1, Math.floor(i * ratio));
          next[i] = oldBins[srcIdx];
        }
        return next;
      }

      function shedDriftToParticles(drift) {
        if (!drift || !drift.bins) return;
        const bins = drift.bins;
        for (let i = 0; i < bins.length; i += 2) {
          const h = bins[i];
          if (h < 1.2) continue;
          const count = Math.min(3, Math.max(1, Math.round(h / 10)));
          for (let c = 0; c < count; c++) {
            shedParticles.push({
              x: drift.lastLeft + i * BIN_WIDTH + (Math.random() - 0.5) * 6,
              y: drift.lastTop - Math.random() * h,
              vx: (Math.random() - 0.5) * 45,
              vy: 15 + Math.random() * 55,
              radius: 2 + Math.random() * 3.2,
              alpha: 0.9,
              life: 0,
              maxLife: 0.9 + Math.random() * 0.7
            });
          }
        }
        if (shedParticles.length > 420) {
          shedParticles.splice(0, shedParticles.length - 420);
        }
      }

      function disposeDriftCache(drift) {
        if (!drift) return;
        if (drift.cacheCanvas) {
          drift.cacheCanvas.width = 0;
          drift.cacheCanvas.height = 0;
          drift.cacheCanvas = null;
          drift.cacheCtx = null;
        }
        drift.hasBuiltOnce = false;
        drift.dirty = false;
      }

      function clearAllDriftsMap() {
        for (const drift of driftsByHwnd.values()) {
          disposeDriftCache(drift);
        }
        driftsByHwnd.clear();
      }

      function clampAllDrifts() {
        const cap = state.maxSnowHeightPx;
        for (const drift of driftsByHwnd.values()) {
          const bins = drift.bins;
          let changed = false;
          for (let i = 0; i < bins.length; i++) {
            if (bins[i] > cap) {
              bins[i] = cap;
              changed = true;
            }
          }
          if (changed) drift.dirty = true;
        }
      }

      function recomputeScreenOcclusion() {
        let occluded = false;
        for (let i = 0; i < windows.length; i++) {
          const w = windows[i];
          if (w.left <= 2 && w.right >= width - 2 && w.top <= 4 && w.bottom >= height - 2) {
            occluded = true;
            break;
          }
        }
        const wasOccluded = isScreenOccluded;
        isScreenOccluded = occluded;

        if (isScreenOccluded && !hasFireworksOrShedWork()) {
          cancelScheduledFrame();
          lastFrameTime = 0;
          clearCanvasOnce();
        } else if (wasOccluded && !isScreenOccluded && hasActiveWork() && !isPaused()) {
          ensureLoopRunning();
        }
      }

      function syncWindows(nextWindows) {
        const seen = new Set();

        for (let i = 0; i < nextWindows.length; i++) {
          const w = nextWindows[i];
          const winW = Math.max(1, w.right - w.left);
          seen.add(w.hwnd);

          let drift = driftsByHwnd.get(w.hwnd);
          if (!drift) {
            const numBins = Math.max(4, Math.ceil(winW / BIN_WIDTH));
            drift = {
              width: winW,
              bins: new Float32Array(numBins),
              lastLeft: w.left,
              lastTop: w.top,
              hasSnow: false,
              dirty: false,
              hasBuiltOnce: false,
              lastRebuildFrame: -10,
              lastEffectiveMax: 0,
              cacheCanvas: null,
              cacheCtx: null
            };
            driftsByHwnd.set(w.hwnd, drift);
          } else {
            const dx = w.left - drift.lastLeft;
            const dy = w.top - drift.lastTop;
            const dist = Math.hypot(dx, dy);

            // Fast shake spawns a tiny celebratory puff while keeping the snowdrift attached
            if (dist > 45 && drift.hasSnow && state.effectiveEffect === 'snow') {
              const bins = drift.bins;
              for (let k = 0; k < 4; k++) {
                const idx = Math.floor(Math.random() * bins.length);
                if (bins[idx] > 3) {
                  shedParticles.push({
                    x: w.left + idx * BIN_WIDTH,
                    y: w.top - bins[idx],
                    vx: -dx * 0.35 + (Math.random() - 0.5) * 40,
                    vy: -15 - Math.random() * 30,
                    radius: 1.8 + Math.random() * 2.2,
                    alpha: 0.85,
                    life: 0,
                    maxLife: 0.65 + Math.random() * 0.4
                  });
                }
              }
            }

            if (Math.abs(winW - drift.width) >= BIN_WIDTH) {
              const numBins = Math.max(4, Math.ceil(winW / BIN_WIDTH));
              drift.bins = resampleBins(drift.bins, numBins);
              drift.width = winW;
              if (drift.hasSnow) drift.dirty = true;
            }
            drift.lastLeft = w.left;
            drift.lastTop = w.top;
          }
        }

        // Windows that disappeared (minimized / closed) smoothly shed their snowdrifts
        for (const [hwnd, drift] of driftsByHwnd.entries()) {
          if (!seen.has(hwnd)) {
            if (drift.hasSnow && state.effectiveEffect === 'snow') {
              shedDriftToParticles(drift);
            }
            disposeDriftCache(drift);
            driftsByHwnd.delete(hwnd);
          }
        }

        windows = nextWindows;
        recomputeScreenOcclusion();
      }

      function isPointOccludedByHigherWindow(x, y, maxZExclusive) {
        for (let i = 0; i < maxZExclusive; i++) {
          const u = windows[i];
          if (x >= u.left && x <= u.right && y >= u.top && y <= u.bottom) {
            return true;
          }
        }
        return false;
      }

      function depositSnow(w, x, amount) {
        const effectiveMax = Math.min(state.maxSnowHeightPx, Math.max(0, w.top - 2));
        if (effectiveMax < 2) return;

        const drift = driftsByHwnd.get(w.hwnd);
        if (!drift) return;
        const bins = drift.bins;
        const len = bins.length;
        const center = Math.floor((x - w.left) / BIN_WIDTH);
        if (center < 0 || center >= len) return;

        const edgeBins = Math.min(4, Math.floor(len * 0.12));
        let changed = false;

        for (let k = -2; k <= 2; k++) {
          const idx = center + k;
          if (idx < 0 || idx >= len) continue;

          // Taper outer corners for soft pillowy ends
          let edgeScale = 1.0;
          if (edgeBins > 0) {
            const distFromEdge = Math.min(idx, len - 1 - idx);
            if (distFromEdge < edgeBins) {
              const t = (distFromEdge + 0.5) / edgeBins;
              edgeScale = t * t * (3 - 2 * t);
            }
          }
          const localCap = effectiveMax * Math.max(0.25, edgeScale);
          const prevVal = bins[idx];
          const nextVal = prevVal + amount * DEPOSIT_KERNEL[k + 2];
          const clamped = nextVal > localCap ? localCap : nextVal;
          if (clamped !== prevVal) {
            bins[idx] = clamped;
            changed = true;
          }
        }
        drift.hasSnow = true;
        if (changed) drift.dirty = true;
      }

      function relaxDrifts() {
        for (let wi = 0; wi < windows.length; wi++) {
          const w = windows[wi];
          const drift = driftsByHwnd.get(w.hwnd);
          if (!drift || !drift.hasSnow) continue;

          const effectiveMax = Math.min(state.maxSnowHeightPx, Math.max(0, w.top - 2));
          const bins = drift.bins;
          const len = bins.length;
          let maxH = 0;
          let changed = false;

          for (let i = 0; i < len; i++) {
            if (bins[i] > effectiveMax) {
              bins[i] = effectiveMax;
              changed = true;
            }
            if (i + 1 < len) {
              const diff = bins[i] - bins[i + 1];
              if (Math.abs(diff) > 1.6) {
                const shift = diff * 0.14;
                bins[i] -= shift;
                bins[i + 1] += shift;
                changed = true;
              }
            }
            if (bins[i] > maxH) maxH = bins[i];
          }
          drift.hasSnow = maxH > 0.4;
          if (changed) drift.dirty = true;
        }
      }

      function rebuildDriftCache(drift, effectiveMax) {
        const cacheW = Math.max(2, Math.min(8192, Math.ceil(drift.width)));
        const cacheH = Math.ceil(state.maxSnowHeightPx) + DRIFT_PAD_TOP + DRIFT_PAD_BOTTOM;

        if (!drift.cacheCanvas) {
          drift.cacheCanvas = document.createElement('canvas');
          drift.cacheCanvas.width = cacheW;
          drift.cacheCanvas.height = cacheH;
          drift.cacheCtx = drift.cacheCanvas.getContext('2d', { alpha: true });
        } else if (drift.cacheCanvas.width !== cacheW || drift.cacheCanvas.height !== cacheH) {
          drift.cacheCanvas.width = cacheW;
          drift.cacheCanvas.height = cacheH;
        }

        const cctx = drift.cacheCtx;
        cctx.clearRect(0, 0, cacheW, cacheH);

        const bins = drift.bins;
        const len = bins.length;
        if (len < 2) {
          drift.dirty = false;
          drift.hasBuiltOnce = true;
          drift.lastEffectiveMax = effectiveMax;
          drift.lastRebuildFrame = frameCounter;
          return;
        }

        const localTopY = cacheH - DRIFT_PAD_BOTTOM;
        const localBaseY = localTopY + 1.2;

        // Find overall peak across all segments for a single shared vertical gradient
        let globalPeak = 0;
        for (let i = 0; i < len; i++) {
          if (bins[i] > globalPeak) globalPeak = bins[i];
        }
        const cappedPeak = Math.min(effectiveMax, globalPeak);
        if (cappedPeak < 0.6) {
          drift.dirty = false;
          drift.hasBuiltOnce = true;
          drift.lastEffectiveMax = effectiveMax;
          drift.lastRebuildFrame = frameCounter;
          return;
        }

        const grad = cctx.createLinearGradient(0, localTopY - cappedPeak, 0, localBaseY);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
        grad.addColorStop(0.62, 'rgba(236, 246, 255, 0.96)');
        grad.addColorStop(1, 'rgba(196, 219, 242, 0.95)');

        let segStart = -1;
        for (let i = 0; i <= len; i++) {
          const h = i < len ? bins[i] : 0;
          if (h > 0.35 && segStart === -1) {
            segStart = i;
          } else if ((h <= 0.35 || i === len) && segStart !== -1) {
            const segEnd = i - 1;
            let segPeak = 0;
            for (let k = segStart; k <= segEnd; k++) {
              if (bins[k] > segPeak) segPeak = bins[k];
            }
            if (segPeak >= 0.6) {
              const leftX = Math.max(0, segStart * BIN_WIDTH - BIN_WIDTH * 0.5);
              const rightX = Math.min(cacheW, (segEnd + 1) * BIN_WIDTH + BIN_WIDTH * 0.5);

              cctx.beginPath();
              cctx.moveTo(leftX, localBaseY);

              let prevX = leftX;
              let prevY = localTopY;
              for (let k = segStart; k <= segEnd; k++) {
                const px = Math.min(cacheW, (k + 0.5) * BIN_WIDTH);
                const py = localTopY - Math.min(effectiveMax, bins[k]);
                const midX = (prevX + px) * 0.5;
                const midY = (prevY + py) * 0.5;
                cctx.quadraticCurveTo(prevX, prevY, midX, midY);
                prevX = px;
                prevY = py;
              }
              cctx.quadraticCurveTo(prevX, prevY, rightX, localBaseY);
              cctx.closePath();

              // Crisp bottom edge contrast without GPU-expensive shadowBlur Gaussian pass
              cctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
              cctx.lineWidth = 2;
              cctx.stroke();

              cctx.fillStyle = grad;
              cctx.fill();

              // Soft top highlight rim
              cctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
              cctx.lineWidth = 1;
              cctx.stroke();
            }
            segStart = -1;
          }
        }

        drift.dirty = false;
        drift.hasBuiltOnce = true;
        drift.lastEffectiveMax = effectiveMax;
        drift.lastRebuildFrame = frameCounter;
      }

      function drawWindowSnowdrift(w, drift) {
        if (!drift || !drift.hasSnow) return;

        const effectiveMax = Math.min(state.maxSnowHeightPx, Math.max(0, w.top - 2));
        if (effectiveMax < 2) return;

        if (effectiveMax !== drift.lastEffectiveMax) {
          drift.dirty = true;
        }

        if (!drift.hasBuiltOnce || !drift.cacheCanvas || (drift.dirty && (frameCounter - drift.lastRebuildFrame >= 3))) {
          rebuildDriftCache(drift, effectiveMax);
        }

        if (drift.cacheCanvas) {
          const localTopY = drift.cacheCanvas.height - DRIFT_PAD_BOTTOM;
          ctx.drawImage(drift.cacheCanvas, Math.round(w.left), Math.round(w.top - localTopY));
        }
      }

      // =========================================================================
      // Fireworks Physics & Rendering (Transparent-safe individual trails)
      // =========================================================================
      const FW_PALETTES = [
        ['#fef08a', '#facc15', '#f59e0b', '#ffffff'], // Gold
        ['#fda4af', '#f43f5e', '#fb7185', '#fef3c7'], // Crimson Rose
        ['#67e8f9', '#38bdf8', '#818cf8', '#f0f9ff'], // Ice Cyan & Indigo
        ['#6ee7b7', '#10b981', '#a7f3d0', '#fef08a'], // Emerald Gold
        ['#f0abfc', '#d946ef', '#a855f7', '#ffffff'], // Violet Magenta
        ['#fdba74', '#fb923c', '#f43f5e', '#fef08a']  // Sunset Fiesta
      ];

      function createFireworkSprites() {
        flashSprites.clear();
        sparkSprites.clear();
        const uniqueColors = new Set();
        for (let p = 0; p < FW_PALETTES.length; p++) {
          for (let c = 0; c < FW_PALETTES[p].length; c++) {
            uniqueColors.add(FW_PALETTES[p][c]);
          }
        }
        for (const color of uniqueColors) {
          // Pre-rendered radial flash glow sprite (64x64)
          const fs = 64;
          const fOff = document.createElement('canvas');
          fOff.width = fs;
          fOff.height = fs;
          const fctx = fOff.getContext('2d');
          const fc = fs / 2;
          const fg = fctx.createRadialGradient(fc, fc, 0, fc, fc, fc);
          fg.addColorStop(0, color);
          fg.addColorStop(1, 'rgba(255,255,255,0)');
          fctx.fillStyle = fg;
          fctx.beginPath();
          fctx.arc(fc, fc, fc, 0, Math.PI * 2);
          fctx.fill();
          flashSprites.set(color, fOff);

          // Pre-rendered spark dot sprite (12x12)
          const ss = 12;
          const sOff = document.createElement('canvas');
          sOff.width = ss;
          sOff.height = ss;
          const sctx = sOff.getContext('2d');
          const sc = ss / 2;
          sctx.fillStyle = color;
          sctx.beginPath();
          sctx.arc(sc, sc, sc - 1, 0, Math.PI * 2);
          sctx.fill();
          sparkSprites.set(color, sOff);
        }
      }

      function launchRocket() {
        const x = width * (0.12 + Math.random() * 0.76);
        const targetY = height * (0.14 + Math.random() * 0.36);
        const palette = FW_PALETTES[Math.floor(Math.random() * FW_PALETTES.length)];
        const types = ['peony', 'willow', 'ring', 'crackle'];
        const kind = types[Math.floor(Math.random() * types.length)];
        const flightTime = 0.62 + Math.random() * 0.35;
        const vy = -(height - targetY) / flightTime;

        rockets.push({
          x,
          y: height + 10,
          vx: (Math.random() - 0.5) * 70,
          vy,
          targetY,
          palette,
          kind,
          trail: []
        });

        playLaunchSound(x / Math.max(1, width));
      }

      function explodeRocket(r) {
        playBurstSound(r.x / Math.max(1, width), r.kind);

        flashes.push({
          x: r.x,
          y: r.y,
          radius: 12,
          maxRadius: 90 + Math.random() * 50,
          alpha: 0.75,
          color: r.palette[0]
        });

        const count = r.kind === 'ring' ? 56 : (r.kind === 'willow' ? 68 : 82);
        const baseSpeed = r.kind === 'willow' ? 165 : 220;

        for (let i = 0; i < count; i++) {
          let angle;
          let speed;
          if (r.kind === 'ring') {
            const isInner = i % 2 === 0;
            angle = (i / count) * Math.PI * 2;
            speed = isInner ? 125 + Math.random() * 14 : 230 + Math.random() * 18;
          } else {
            angle = Math.random() * Math.PI * 2;
            const radial = Math.pow(Math.random(), 0.45);
            speed = (0.35 + radial * 0.85) * (baseSpeed + Math.random() * 75);
          }

          const color = r.palette[i % r.palette.length];
          const tx = new Float32Array(6);
          const ty = new Float32Array(6);
          tx[0] = r.x;
          ty[0] = r.y;
          sparks.push({
            x: r.x,
            y: r.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            drag: r.kind === 'willow' ? 0.962 : 0.955,
            gravity: r.kind === 'willow' ? 140 : 115,
            life: 0,
            maxLife: (r.kind === 'willow' ? 1.65 : 1.15) + Math.random() * 0.55,
            size: r.kind === 'willow' ? 2.2 : 2.5,
            color,
            twinkle: r.kind === 'crackle' || Math.random() < 0.25,
            tx,
            ty,
            tHead: 0,
            tLen: 1
          });
        }
      }

      function updateFireworks(dt, nowMs) {
        if (state.fireworksActive) {
          const elapsedMs = nowMs - fireworksStartedAt;
          const remainingMs = fireworksDurationMs - elapsedMs;

          // Launch rockets up until 4 seconds before the end so the final burst fades cleanly
          if (remainingMs > 4000 && nowMs >= nextRocketAt) {
            const isFinale = remainingMs < 20000;
            const salvoSize = isFinale
              ? (Math.random() < 0.65 ? 3 : 2)
              : (Math.random() < 0.28 ? 2 : 1);

            for (let s = 0; s < salvoSize; s++) {
              launchRocket();
            }
            const delayMs = isFinale
              ? 320 + Math.random() * 280
              : 650 + Math.random() * 720;
            nextRocketAt = nowMs + delayMs;
          }
        }

        // Update rockets
        for (let i = rockets.length - 1; i >= 0; i--) {
          const r = rockets[i];
          r.trail.push(r.x, r.y);
          if (r.trail.length > 14) r.trail.splice(0, 2);

          r.x += r.vx * dt;
          r.y += r.vy * dt;
          r.vy += 120 * dt;

          if (r.y <= r.targetY || r.vy >= -20) {
            explodeRocket(r);
            rockets.splice(i, 1);
          }
        }

        // Update flashes
        for (let i = flashes.length - 1; i >= 0; i--) {
          const f = flashes[i];
          f.radius += (f.maxRadius - f.radius) * Math.min(1, dt * 11);
          f.alpha -= dt * 2.8;
          if (f.alpha <= 0.01) flashes.splice(i, 1);
        }

        // Update sparks (fixed Float32Array ring buffer — zero per-frame trail allocations)
        const dragStep = dt * 60;
        for (let i = sparks.length - 1; i >= 0; i--) {
          const p = sparks[i];
          p.life += dt;
          if (p.life >= p.maxLife) {
            sparks.splice(i, 1);
            continue;
          }
          const damp = Math.pow(p.drag, dragStep);
          p.vx *= damp;
          p.vy = p.vy * damp + p.gravity * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;

          p.tHead = (p.tHead + 1) % 6;
          p.tx[p.tHead] = p.x;
          p.ty[p.tHead] = p.y;
          if (p.tLen < 6) p.tLen++;
        }
      }

      function drawFireworks() {
        if (rockets.length === 0 && sparks.length === 0 && flashes.length === 0) return;

        ctx.globalCompositeOperation = 'lighter';

        // Soft burst glow flashes via pre-rendered offscreen radial sprites
        for (let i = 0; i < flashes.length; i++) {
          const f = flashes[i];
          const sprite = flashSprites.get(f.color);
          if (!sprite) continue;
          const d = f.radius * 2;
          ctx.globalAlpha = Math.max(0, f.alpha * 0.55);
          ctx.drawImage(sprite, f.x - f.radius, f.y - f.radius, d, d);
        }

        // Rising rockets
        ctx.lineCap = 'round';
        const whiteSpark = sparkSprites.get('#ffffff');
        for (let i = 0; i < rockets.length; i++) {
          const r = rockets[i];
          if (r.trail.length >= 4) {
            ctx.beginPath();
            ctx.moveTo(r.trail[0], r.trail[1]);
            for (let t = 2; t < r.trail.length; t += 2) {
              ctx.lineTo(r.trail[t], r.trail[t + 1]);
            }
            ctx.strokeStyle = '#fde68a';
            ctx.globalAlpha = 0.78;
            ctx.lineWidth = 2.4;
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
          if (whiteSpark) {
            ctx.drawImage(whiteSpark, r.x - 3, r.y - 3, 6, 6);
          }
        }

        // Burst sparks & tails
        for (let i = 0; i < sparks.length; i++) {
          const p = sparks[i];
          const progress = p.life / p.maxLife;
          let alpha = Math.max(0, 1 - progress * progress);
          if (p.twinkle && progress > 0.45 && Math.random() < 0.42) {
            alpha *= 0.22;
          }

          if (p.tLen > 1) {
            const startSlot = (p.tHead - p.tLen + 1 + 6) % 6;
            ctx.beginPath();
            ctx.moveTo(p.tx[startSlot], p.ty[startSlot]);
            for (let t = 1; t < p.tLen; t++) {
              const slot = (startSlot + t) % 6;
              ctx.lineTo(p.tx[slot], p.ty[slot]);
            }
            ctx.strokeStyle = p.color;
            ctx.globalAlpha = alpha * 0.75;
            ctx.lineWidth = Math.max(1, p.size * (1 - progress * 0.5));
            ctx.stroke();
          }

          const sprite = sparkSprites.get(p.color) || whiteSpark;
          if (sprite) {
            const rSize = Math.max(1.6, p.size * 2 * (1 - progress * 0.45));
            ctx.globalAlpha = alpha;
            ctx.drawImage(sprite, p.x - rSize * 0.5, p.y - rSize * 0.5, rSize, rSize);
          }
        }

        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }

      // =========================================================================
      // Main Animation Loop (Strict 30 FPS Cap + Auto-Pause)
      // =========================================================================
      function hasFireworksOrShedWork() {
        return (
          state.fireworksActive ||
          rockets.length > 0 ||
          sparks.length > 0 ||
          flashes.length > 0 ||
          shedParticles.length > 0
        );
      }

      function hasActiveWork() {
        return state.effectiveEffect !== 'none' || hasFireworksOrShedWork();
      }

      function isPaused() {
        return isInteractionPaused || isSystemPaused || document.hidden;
      }

      function clearCanvasOnce() {
        if (!canvasIsClean) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
          ctx.clearRect(0, 0, width, height);
          canvasIsClean = true;
        }
      }

      function cancelScheduledFrame() {
        if (frameTimerId !== null) {
          clearTimeout(frameTimerId);
          frameTimerId = null;
        }
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      }

      function scheduleNextFrame(frameStartMs) {
        if (isPaused() || !hasActiveWork()) return;
        if (isScreenOccluded && !hasFireworksOrShedWork()) return;

        if (targetFps <= 30) {
          const spent = performance.now() - frameStartMs;
          const delay = Math.max(0, frameIntervalMs - spent - 3);
          if (delay >= 4) {
            frameTimerId = setTimeout(() => {
              frameTimerId = null;
              if (!isPaused() && hasActiveWork() && (!isScreenOccluded || hasFireworksOrShedWork())) {
                rafId = requestAnimationFrame(updateAndRender);
              }
            }, delay);
            return;
          }
        }
        rafId = requestAnimationFrame(updateAndRender);
      }

      function updateAndRender(nowMs) {
        rafId = null;

        if (isPaused()) {
          lastFrameTime = 0;
          return;
        }

        if (isScreenOccluded && !hasFireworksOrShedWork()) {
          lastFrameTime = 0;
          clearCanvasOnce();
          return;
        }

        // Hard deltaTime FPS cap guard (never exceeds targetFps even on 144/240Hz monitors)
        if (lastFrameTime > 0 && (nowMs - lastFrameTime) < frameIntervalMs - 1.5) {
          scheduleNextFrame(lastFrameTime);
          return;
        }

        const dt = lastFrameTime > 0
          ? Math.min(0.08, Math.max(0.001, (nowMs - lastFrameTime) / 1000))
          : (1 / targetFps);
        lastFrameTime = nowMs;
        elapsedSec += dt;
        frameCounter++;

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'source-over';
        ctx.clearRect(0, 0, width, height);
        canvasIsClean = false;

        const wind = Math.sin(elapsedSec * 0.26) * 20 + Math.sin(elapsedSec * 0.71) * 7;

        // 1. Update & draw falling snow OR autumn leaves
        if (state.effectiveEffect === 'snow' && !isScreenOccluded) {
          let transformDirty = false;
          for (let i = 0; i < snowflakes.length; i++) {
            const f = snowflakes[i];
            const prevY = f.y;
            const vx = wind + Math.sin(elapsedSec * f.swayFreq + f.phase) * f.swayAmp;
            f.x += vx * dt;
            f.y += f.speedY * dt;
            f.rot += f.rotSpeed * dt;

            // Horizontal wrap
            if (f.x < -16) f.x = width + 16;
            else if (f.x > width + 16) f.x = -16;

            // Check collision with visible windows in Z-order (front -> back)
            let landed = false;
            for (let wi = 0; wi < windows.length; wi++) {
              const w = windows[wi];
              if (f.x < w.left + 2 || f.x > w.right - 2) continue;

              const drift = driftsByHwnd.get(w.hwnd);
              let surfaceY = w.top;
              if (drift && drift.hasSnow) {
                const col = Math.floor((f.x - w.left) / BIN_WIDTH);
                if (col >= 0 && col < drift.bins.length) {
                  surfaceY = w.top - drift.bins[col];
                }
              }

              // Land on the top surface of this unoccluded window
              if (w.top > 4 && prevY <= surfaceY + 8 && f.y >= surfaceY) {
                if (!isPointOccludedByHigherWindow(f.x, surfaceY, wi)) {
                  depositSnow(w, f.x, 0.55 + f.radius * 0.22);
                  landed = true;
                }
                break;
              }

              // Already inside this higher-Z window -> occluded from windows behind it
              if (f.y >= w.top && f.y <= w.bottom) {
                break;
              }
            }

            if (landed || f.y > height + 20) {
              resetSnowflake(f, false);
              continue;
            }

            const sprite = snowSprites[f.spriteIndex] || snowSprites[0];
            ctx.globalAlpha = f.alpha;
            if (f.spriteIndex === 3) {
              const cos = Math.cos(f.rot);
              const sin = Math.sin(f.rot);
              ctx.setTransform(cos, sin, -sin, cos, f.x, f.y);
              ctx.drawImage(sprite, -f.halfDraw, -f.halfDraw, f.drawSize, f.drawSize);
              transformDirty = true;
            } else {
              if (transformDirty) {
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                transformDirty = false;
              }
              ctx.drawImage(sprite, f.x - f.halfDraw, f.y - f.halfDraw, f.drawSize, f.drawSize);
            }
          }
          if (transformDirty) {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
          }

          // Update & draw shed snow clumps using pre-rendered soft snow sprite (zero arc())
          const clumpSprite = snowSprites[0];
          for (let i = shedParticles.length - 1; i >= 0; i--) {
            const sp = shedParticles[i];
            sp.life += dt;
            if (sp.life >= sp.maxLife || sp.y > height + 20) {
              shedParticles.splice(i, 1);
              continue;
            }
            sp.vy += 260 * dt;
            sp.x += (sp.vx + wind * 0.25) * dt;
            sp.y += sp.vy * dt;
            const d = sp.radius * 2.4;
            ctx.globalAlpha = sp.alpha * Math.max(0, 1 - sp.life / sp.maxLife);
            ctx.drawImage(clumpSprite, sp.x - d * 0.5, sp.y - d * 0.5, d, d);
          }
          ctx.globalAlpha = 1;

          if (frameCounter % 3 === 0) {
            relaxDrifts();
          }
        } else if (state.effectiveEffect === 'leaves' && !isScreenOccluded) {
          const dampBias = Math.pow(0.92, dt * 60);
          for (let i = 0; i < leaves.length; i++) {
            const lf = leaves[i];

            // Gentle aerodynamic swirl around top edges of windows
            for (let wi = 0; wi < windows.length; wi++) {
              const w = windows[wi];
              if (lf.x >= w.left - 14 && lf.x <= w.right + 14 && lf.y >= w.top - 28 && lf.y <= w.top + 8) {
                const midX = (w.left + w.right) * 0.5;
                const pushDir = lf.x < midX ? -1 : 1;
                lf.vxBias += pushDir * 140 * dt;
                break;
              }
            }
            lf.vxBias *= dampBias;

            const vx = wind * 1.15 + lf.vxBias + Math.sin(elapsedSec * lf.swayFreq + lf.phase) * lf.swayAmp;
            const vy = lf.speedY + Math.cos(elapsedSec * lf.swayFreq * 1.8 + lf.phase) * 14;
            lf.x += vx * dt;
            lf.y += vy * dt;
            lf.rot += lf.rotSpeed * dt;
            lf.tiltPhase += lf.tiltSpeed * dt;

            if (lf.x < -lf.size) lf.x = width + lf.size;
            else if (lf.x > width + lf.size) lf.x = -lf.size;

            if (lf.y > height + lf.size) {
              resetLeaf(lf, false);
              continue;
            }

            const sprite = leafSprites[lf.spriteIndex] || leafSprites[0];
            const cos = Math.cos(lf.rot);
            const sin = Math.sin(lf.rot);
            const flipScale = 0.35 + Math.abs(Math.cos(lf.tiltPhase)) * 0.65;
            ctx.globalAlpha = lf.alpha;
            ctx.setTransform(cos, sin, -sin * flipScale, cos * flipScale, lf.x, lf.y);
            ctx.drawImage(sprite, -lf.halfSize, -lf.halfSize, lf.size, lf.size);
          }
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = 1;
        }

        // 2. Back-to-front Z-order window cutout + cached snowdrift blit pass
        //    Minimizes composite mode switches and avoids per-window ctx.save/restore
        if (!isScreenOccluded && windows.length > 0 && (state.effectiveEffect === 'snow' || state.effectiveEffect === 'leaves')) {
          const isSnow = state.effectiveEffect === 'snow';
          let currentOp = 'source-over';
          ctx.fillStyle = '#000';

          for (let i = windows.length - 1; i >= 0; i--) {
            const w = windows[i];
            if (currentOp !== 'destination-out') {
              ctx.globalCompositeOperation = 'destination-out';
              currentOp = 'destination-out';
            }
            ctx.fillRect(w.left, w.top, w.right - w.left, w.bottom - w.top);

            if (isSnow && w.top >= 4) {
              const drift = driftsByHwnd.get(w.hwnd);
              if (drift && drift.hasSnow) {
                ctx.globalCompositeOperation = 'source-over';
                currentOp = 'source-over';
                drawWindowSnowdrift(w, drift);
              }
            }
          }

          if (currentOp !== 'source-over') {
            ctx.globalCompositeOperation = 'source-over';
          }
        }

        // 3. New Year's fireworks celebratory layer
        if (state.fireworksActive || rockets.length > 0 || sparks.length > 0 || flashes.length > 0) {
          updateFireworks(dt, nowMs);
          drawFireworks();
        }

        // Keep running only while something is active or fading out
        if (hasActiveWork() && (!isScreenOccluded || hasFireworksOrShedWork())) {
          scheduleNextFrame(nowMs);
        } else {
          lastFrameTime = 0;
          clearCanvasOnce();
        }
      }

      function ensureLoopRunning() {
        if (isPaused() || !hasActiveWork()) return;
        if (isScreenOccluded && !hasFireworksOrShedWork()) return;
        if (rafId === null && frameTimerId === null) {
          lastFrameTime = 0;
          rafId = requestAnimationFrame(updateAndRender);
        }
      }

      function stopLoopImmediate() {
        cancelScheduledFrame();
        lastFrameTime = 0;
        rockets.length = 0;
        sparks.length = 0;
        flashes.length = 0;
        shedParticles.length = 0;
        clearCanvasOnce();
        suspendAudio();
      }

      // Pause immediately whenever Chromium marks the overlay document hidden
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          cancelScheduledFrame();
          lastFrameTime = 0;
        } else if (!isPaused() && hasActiveWork() && (!isScreenOccluded || hasFireworksOrShedWork())) {
          ensureLoopRunning();
        }
      });

      // =========================================================================
      // IPC Wiring
      // =========================================================================
      createSnowSprites();
      createLeafSprites();
      createFireworkSprites();
      resizeCanvas();

      requestAnimationFrame(() => {
        canvas.classList.add('visible');
      });

      if (window.seasonalOverlayAPI) {
        window.seasonalOverlayAPI.onState((next) => {
          if (!next || typeof next !== 'object') return;
          const prevEffect = state.effectiveEffect;
          state.effectiveEffect = next.effectiveEffect || 'none';
          if (typeof next.intensity === 'number') state.intensity = next.intensity;
          if (typeof next.maxSnowHeightPx === 'number') {
            state.maxSnowHeightPx = Math.max(8, Math.min(38, next.maxSnowHeightPx));
            clampAllDrifts();
          }
          if (typeof next.targetFps === 'number' && VALID_FPS_VALUES.has(next.targetFps) && next.targetFps !== targetFps) {
            targetFps = next.targetFps;
            frameIntervalMs = 1000 / targetFps;
            state.targetFps = targetFps;
            lastFrameTime = 0;
            cancelScheduledFrame();
          }
          if (typeof next.fireworksVolume === 'number') {
            state.fireworksVolume = next.fireworksVolume;
            if (masterGain && audioCtx) {
              masterGain.gain.setTargetAtTime((state.fireworksVolume / 100) * 0.75, audioCtx.currentTime, 0.04);
            }
          }
          if (typeof next.isPrimary === 'boolean') {
            state.isPrimary = next.isPrimary;
          }

          if (prevEffect === 'snow' && state.effectiveEffect !== 'snow') {
            clearAllDriftsMap();
            shedParticles.length = 0;
          }

          const wasFireworks = state.fireworksActive;
          state.fireworksActive = Boolean(next.fireworksActive);
          if (state.fireworksActive && !wasFireworks) {
            fireworksStartedAt = performance.now();
            fireworksDurationMs = typeof next.fireworksRemainingMs === 'number' && next.fireworksRemainingMs > 0
              ? next.fireworksRemainingMs
              : 120000;
            nextRocketAt = fireworksStartedAt;
          } else if (!state.fireworksActive && wasFireworks) {
            suspendAudio();
          }

          syncParticleCounts();
          if (hasActiveWork()) {
            ensureLoopRunning();
          } else {
            cancelScheduledFrame();
            clearCanvasOnce();
          }
        });

        window.seasonalOverlayAPI.onWindows((nextWindows) => {
          if (Array.isArray(nextWindows)) {
            syncWindows(nextWindows);
          }
        });

        window.seasonalOverlayAPI.onAction((action) => {
          if (!action || typeof action !== 'object') return;
          if (action.type === 'clear-drifts') {
            for (const drift of driftsByHwnd.values()) {
              if (drift.hasSnow) {
                shedDriftToParticles(drift);
                drift.bins.fill(0);
                drift.hasSnow = false;
                disposeDriftCache(drift);
              }
            }
            if (shedParticles.length > 0) {
              ensureLoopRunning();
            }
          } else if (action.type === 'start-fireworks') {
            state.fireworksActive = true;
            if (typeof action.volume === 'number') state.fireworksVolume = action.volume;
            fireworksStartedAt = performance.now();
            fireworksDurationMs = typeof action.durationMs === 'number' ? action.durationMs : 120000;
            nextRocketAt = fireworksStartedAt;
            ensureAudio();
            ensureLoopRunning();
          } else if (action.type === 'stop-fireworks') {
            state.fireworksActive = false;
            rockets.length = 0;
            sparks.length = 0;
            flashes.length = 0;
            suspendAudio();
          } else if (action.type === 'pause') {
            stopLoopImmediate();
          } else if (action.type === 'pause-interaction') {
            isInteractionPaused = true;
            cancelScheduledFrame();
            lastFrameTime = 0;
            clearCanvasOnce();
          } else if (action.type === 'resume-interaction') {
            isInteractionPaused = false;
            lastFrameTime = 0;
            ensureLoopRunning();
          } else if (action.type === 'pause-system') {
            isSystemPaused = true;
            cancelScheduledFrame();
            lastFrameTime = 0;
            clearCanvasOnce();
            suspendAudio();
          } else if (action.type === 'resume-system') {
            isSystemPaused = false;
            lastFrameTime = 0;
            ensureLoopRunning();
          }
        });
      }
    })();
