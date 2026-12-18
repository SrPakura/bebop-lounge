/**
 * Crupier animado SVG (sin gorro) con mirada viva, parpadeo, guiños,
 * inclinación de cabeza y expresiones estilo Discord Poker Night.
 * Moods: 'idle' | 'dealing' | 'thinking' | 'happy' | 'shock' | 'sad' | 'smirk'
 */
export function createDealerCharacter(mountEl, stageEl) {
  mountEl.innerHTML = `
    <div class="crupier mood-idle" role="img" aria-label="Crupier">
      <svg class="crupier-svg" viewBox="0 0 132 132">
        <defs>
          <radialGradient id="crBodyGrad" cx="38%" cy="28%" r="70%">
            <stop offset="0%" stop-color="#455372" />
            <stop offset="52%" stop-color="#22293b" />
            <stop offset="100%" stop-color="#11151f" />
          </radialGradient>
          <radialGradient id="crGlow" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stop-color="#fbe79b" stop-opacity="0.2" />
            <stop offset="100%" stop-color="#fbe79b" stop-opacity="0" />
          </radialGradient>
          <linearGradient id="crGoldRing" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#fff0b3" />
            <stop offset="46%" stop-color="#dba94b" />
            <stop offset="100%" stop-color="#8c5c19" />
          </linearGradient>
          <linearGradient id="crShirt" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#ffffff" />
            <stop offset="100%" stop-color="#d5dbe6" />
          </linearGradient>
        </defs>

        <!-- Halo suave exterior -->
        <circle cx="66" cy="66" r="61" fill="url(#crGlow)" />

        <!-- Destellos flotantes (visibles en celebración / reparto) -->
        <g class="cr-sparkles">
          <path class="cr-sp sp1" d="M16 28 L18.5 34 L24.5 36.5 L18.5 39 L16 45 L13.5 39 L7.5 36.5 L13.5 34 Z" fill="#fef08a" />
          <path class="cr-sp sp2" d="M115 24 L117 29 L122 31 L117 33 L115 38 L113 33 L108 31 L113 29 Z" fill="#fef08a" />
          <circle class="cr-sp sp3" cx="22" cy="86" r="3" fill="#fde68a" />
          <circle class="cr-sp sp4" cx="112" cy="82" r="2.6" fill="#fde68a" />
        </g>

        <!-- Aro dorado biselado -->
        <circle class="cr-ring" cx="66" cy="66" r="53" fill="#171b24" stroke="url(#crGoldRing)" stroke-width="6" />
        <circle cx="66" cy="66" r="48.5" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1.4" />

        <!-- Cabeza (sin gorro, con inclinación expresiva) -->
        <g class="cr-head">
          <circle cx="66" cy="66" r="46" fill="url(#crBodyGrad)" />

          <!-- Brillo superior suave -->
          <ellipse cx="48" cy="34" rx="20" ry="8.5" fill="rgba(255,255,255,0.11)" transform="rotate(-20 48 34)" />
          <circle cx="34" cy="45" r="3.4" fill="rgba(255,255,255,0.09)" />

          <!-- Gota de sudor (shock / bust) -->
          <path class="cr-sweat" d="M100 38 C100 38 106 47 106 51.5 A6 6 0 1 1 94 51.5 C94 47 100 38 100 38 Z" fill="#7dd3fc" stroke="#0c4a6e" stroke-width="1.2" />

          <!-- Grupo facial que sigue la mirada -->
          <g class="cr-face">
            <!-- Mejillas sonrojadas -->
            <ellipse class="cr-cheek" cx="37" cy="76" rx="8.5" ry="5" fill="#ff7597" opacity="0.28" />
            <ellipse class="cr-cheek" cx="95" cy="76" rx="8.5" ry="5" fill="#ff7597" opacity="0.28" />

            <!-- Cejas expresivas -->
            <path class="cr-brow cr-brow-l" d="M35 51 Q43 46 51 50" fill="none" stroke="#fff3c4" stroke-width="3" stroke-linecap="round" />
            <path class="cr-brow cr-brow-r" d="M81 50 Q89 46 97 51" fill="none" stroke="#fff3c4" stroke-width="3" stroke-linecap="round" />

            <!-- Ojos abiertos -->
            <g class="cr-eyes-open">
              <g class="cr-eye-l">
                <ellipse class="cr-eyeball" cx="44" cy="64" rx="7.6" ry="8.6" fill="#fff9e2" />
                <circle class="cr-pupil" cx="44" cy="64.5" r="4.2" fill="#141822" />
                <circle class="cr-glint" cx="42" cy="61.5" r="1.9" fill="#ffffff" />
                <circle class="cr-glint-sm" cx="46.2" cy="66.5" r="0.9" fill="#ffffff" opacity="0.85" />
              </g>
              <g class="cr-eye-r">
                <ellipse class="cr-eyeball" cx="88" cy="64" rx="7.6" ry="8.6" fill="#fff9e2" />
                <circle class="cr-pupil" cx="88" cy="64.5" r="4.2" fill="#141822" />
                <circle class="cr-glint" cx="86" cy="61.5" r="1.9" fill="#ffffff" />
                <circle class="cr-glint-sm" cx="90.2" cy="66.5" r="0.9" fill="#ffffff" opacity="0.85" />
              </g>
            </g>

            <!-- Ojo derecho guiñando -->
            <g class="cr-wink-r">
              <path d="M80 65 Q88 57 96 65" fill="none" stroke="#fff9e2" stroke-width="3.6" stroke-linecap="round" />
            </g>

            <!-- Ojos felices (^ ^) -->
            <g class="cr-eyes-happy">
              <path d="M35.5 66 Q44 53 52.5 66" fill="none" stroke="#fff9e2" stroke-width="4.4" stroke-linecap="round" />
              <path d="M79.5 66 Q88 53 96.5 66" fill="none" stroke="#fff9e2" stroke-width="4.4" stroke-linecap="round" />
            </g>

            <!-- Párpados cerrados (parpadeo) -->
            <g class="cr-eyes-closed">
              <path d="M36 65 Q44 69 52 65" fill="none" stroke="#fff9e2" stroke-width="3.4" stroke-linecap="round" />
              <path d="M80 65 Q88 69 96 65" fill="none" stroke="#fff9e2" stroke-width="3.4" stroke-linecap="round" />
            </g>

            <!-- Bocas por expresión -->
            <path class="cr-mouth m-idle" d="M55 79 Q66 88 77 79" fill="none" stroke="#fff9e2" stroke-width="3.4" stroke-linecap="round" />
            <path class="cr-mouth m-dealing" d="M57 81 Q66 85 75 79" fill="none" stroke="#fff9e2" stroke-width="3.4" stroke-linecap="round" />
            <path class="cr-mouth m-thinking" d="M59 82 Q66 80 73 82" fill="none" stroke="#fff9e2" stroke-width="3.2" stroke-linecap="round" />
            <g class="cr-mouth m-happy">
              <path d="M51 77 Q66 96 81 77 Z" fill="#fff9e2" stroke="#fff9e2" stroke-width="1.5" stroke-linejoin="round" />
              <path d="M57 84 Q66 91 75 84 Q66 86 57 84 Z" fill="#fb7185" />
            </g>
            <ellipse class="cr-mouth m-shock" cx="66" cy="82.5" rx="6.8" ry="8.2" fill="#fff9e2" />
            <path class="cr-mouth m-sad" d="M56 85 Q66 76 76 85" fill="none" stroke="#fff9e2" stroke-width="3.4" stroke-linecap="round" />
            <path class="cr-mouth m-smirk" d="M56 81 Q67 84 77 76" fill="none" stroke="#fff9e2" stroke-width="3.4" stroke-linecap="round" />
          </g>
        </g>

        <!-- Cuello de camisa + pajarita elegante de crupier -->
        <g class="cr-bowtie">
          <path d="M46 109 L66 116 L54 123 L41 114 Z" fill="url(#crShirt)" stroke="#14161e" stroke-width="1.6" stroke-linejoin="round" />
          <path d="M86 109 L66 116 L78 123 L91 114 Z" fill="url(#crShirt)" stroke="#14161e" stroke-width="1.6" stroke-linejoin="round" />
          <polygon points="51,109 66,116 51,123" fill="#e14b62" stroke="#14161e" stroke-width="1.8" stroke-linejoin="round" />
          <polygon points="81,109 66,116 81,123" fill="#e14b62" stroke="#14161e" stroke-width="1.8" stroke-linejoin="round" />
          <circle cx="66" cy="116" r="4" fill="#fbe79b" stroke="#14161e" stroke-width="1.6" />
        </g>
      </svg>
    </div>
  `;

  const root = mountEl.querySelector('.crupier');
  const headEl = mountEl.querySelector('.cr-head');
  const faceEl = mountEl.querySelector('.cr-face');
  const pupils = mountEl.querySelectorAll('.cr-pupil');
  const glints = mountEl.querySelectorAll('.cr-glint');
  const glintsSm = mountEl.querySelectorAll('.cr-glint-sm');

  let currentMood = 'idle';
  let moodResetTimer = null;
  let lookX = 0;
  let lookY = 0;
  let targetX = 0;
  let targetY = 0;
  let lockUntil = 0;
  let lastPointerTs = performance.now();
  let rafId = null;
  let blinkTimer = null;
  let idleGlanceTimer = null;
  let destroyed = false;

  function applyLook() {
    if (destroyed) return;
    lookX += (targetX - lookX) * 0.14;
    lookY += (targetY - lookY) * 0.14;

    const tilt = lookX * 5.2;
    headEl.style.transformOrigin = '66px 66px';
    headEl.style.transform = `rotate(${tilt.toFixed(2)}deg)`;

    const fx = lookX * 4.4;
    const fy = lookY * 3.0;
    faceEl.style.transform = `translate(${fx.toFixed(2)}px, ${fy.toFixed(2)}px)`;

    const px = lookX * 2.8;
    const py = lookY * 2.3;
    pupils.forEach((p) => {
      p.style.transform = `translate(${px.toFixed(2)}px, ${py.toFixed(2)}px)`;
    });
    glints.forEach((g) => {
      g.style.transform = `translate(${(px * 0.55).toFixed(2)}px, ${(py * 0.55).toFixed(2)}px)`;
    });
    glintsSm.forEach((g) => {
      g.style.transform = `translate(${(px * 0.4).toFixed(2)}px, ${(py * 0.4).toFixed(2)}px)`;
    });

    rafId = requestAnimationFrame(applyLook);
  }

  function scheduleBlink() {
    if (destroyed) return;
    const wait = 2400 + Math.random() * 2800;
    blinkTimer = setTimeout(() => {
      if (destroyed) return;
      if (currentMood !== 'happy') {
        const doWink = currentMood === 'idle' && Math.random() < 0.22;
        if (doWink) {
          root.classList.add('winking');
          setTimeout(() => root?.classList.remove('winking'), 360);
        } else {
          root.classList.add('blinking');
          setTimeout(() => {
            root?.classList.remove('blinking');
            if (!destroyed && Math.random() < 0.25 && currentMood !== 'happy') {
              setTimeout(() => {
                root?.classList.add('blinking');
                setTimeout(() => root?.classList.remove('blinking'), 105);
              }, 125);
            }
          }, 125);
        }
      }
      scheduleBlink();
    }, wait);
  }

  function scheduleIdleGlance() {
    if (destroyed) return;
    const wait = 2200 + Math.random() * 2600;
    idleGlanceTimer = setTimeout(() => {
      if (destroyed) return;
      const now = performance.now();
      if (now > lockUntil && now - lastPointerTs > 2200 && currentMood === 'idle') {
        targetX = (Math.random() - 0.5) * 1.4;
        targetY = Math.random() * 0.75 - 0.1;
      }
      scheduleIdleGlance();
    }, wait);
  }

  function onPointerMove(e) {
    if (destroyed) return;
    lastPointerTs = performance.now();
    if (lastPointerTs < lockUntil) return;
    const rect = mountEl.getBoundingClientRect();
    if (!rect.width) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = (e.clientX - cx) / 260;
    const dy = (e.clientY - cy) / 200;
    targetX = Math.max(-1, Math.min(1, dx));
    targetY = Math.max(-1, Math.min(1, dy));
  }

  const listenerTarget = stageEl || window;
  listenerTarget.addEventListener('pointermove', onPointerMove, { passive: true });
  rafId = requestAnimationFrame(applyLook);
  scheduleBlink();
  scheduleIdleGlance();

  return {
    setMood(mood, revertAfterMs = 0) {
      if (destroyed) return;
      if (moodResetTimer) {
        clearTimeout(moodResetTimer);
        moodResetTimer = null;
      }
      currentMood = mood || 'idle';
      root.className = `crupier mood-${currentMood}`;
      if (revertAfterMs > 0) {
        moodResetTimer = setTimeout(() => {
          if (!destroyed) {
            currentMood = 'idle';
            root.className = 'crupier mood-idle';
          }
        }, revertAfterMs);
      }
    },
    lookAt(nx, ny, holdMs = 1800) {
      if (destroyed) return;
      targetX = Math.max(-1, Math.min(1, nx));
      targetY = Math.max(-1, Math.min(1, ny));
      lockUntil = performance.now() + holdMs;
    },
    destroy() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (blinkTimer) clearTimeout(blinkTimer);
      if (idleGlanceTimer) clearTimeout(idleGlanceTimer);
      if (moodResetTimer) clearTimeout(moodResetTimer);
      listenerTarget.removeEventListener('pointermove', onPointerMove);
    },
  };
}
