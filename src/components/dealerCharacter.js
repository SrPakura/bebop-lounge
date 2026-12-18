/**
 * Crupier animado SVG (sin gorro) con seguimiento de mirada, parpadeo y expresiones.
 * Moods: 'idle' | 'dealing' | 'thinking' | 'happy' | 'shock' | 'sad' | 'smirk'
 */
export function createDealerCharacter(mountEl, stageEl) {
  mountEl.innerHTML = `
    <div class="crupier mood-idle" role="img" aria-label="Crupier">
      <svg class="crupier-svg" viewBox="0 0 120 120">
        <defs>
          <radialGradient id="crBodyGrad" cx="38%" cy="30%" r="68%">
            <stop offset="0%" stop-color="#39445c" />
            <stop offset="55%" stop-color="#1e2433" />
            <stop offset="100%" stop-color="#121620" />
          </radialGradient>
          <linearGradient id="crGoldRing" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#fbe79b" />
            <stop offset="48%" stop-color="#d9a84e" />
            <stop offset="100%" stop-color="#9e6d24" />
          </linearGradient>
          <clipPath id="crHeadClip">
            <circle cx="60" cy="60" r="46" />
          </clipPath>
        </defs>

        <!-- Halo exterior dorado -->
        <circle class="cr-ring" cx="60" cy="60" r="54" fill="#171b24" stroke="url(#crGoldRing)" stroke-width="5.5" />
        <circle cx="60" cy="60" r="49" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1.5" />

        <!-- Cabeza (sin gorro) -->
        <g class="cr-head">
          <circle cx="60" cy="60" r="46" fill="url(#crBodyGrad)" />

          <!-- Reflejo suave en la frente -->
          <ellipse cx="44" cy="30" rx="18" ry="8" fill="rgba(255,255,255,0.08)" transform="rotate(-18 44 30)" />
          <circle cx="31" cy="39" r="3" fill="rgba(255,255,255,0.07)" />

          <!-- Mejillas -->
          <ellipse class="cr-cheek" cx="34" cy="70" rx="7" ry="4.5" fill="#ff7b93" opacity="0.24" />
          <ellipse class="cr-cheek" cx="86" cy="70" rx="7" ry="4.5" fill="#ff7b93" opacity="0.24" />

          <!-- Grupo facial que se mueve ligeramente al mirar -->
          <g class="cr-face">
            <!-- Cejas -->
            <path class="cr-brow cr-brow-l" d="M32 48 Q39 44 46 47" fill="none" stroke="#f7e8b5" stroke-width="2.6" stroke-linecap="round" />
            <path class="cr-brow cr-brow-r" d="M74 47 Q81 44 88 48" fill="none" stroke="#f7e8b5" stroke-width="2.6" stroke-linecap="round" />

            <!-- Ojos normales (con pupila y parpadeo) -->
            <g class="cr-eyes-open">
              <g class="cr-eye-l">
                <ellipse class="cr-eyeball" cx="40" cy="59" rx="6.2" ry="7.2" fill="#fff6d6" />
                <circle class="cr-pupil" cx="40" cy="59.5" r="3.4" fill="#171b24" />
                <circle class="cr-glint" cx="38.5" cy="57.2" r="1.4" fill="#ffffff" />
              </g>
              <g class="cr-eye-r">
                <ellipse class="cr-eyeball" cx="80" cy="59" rx="6.2" ry="7.2" fill="#fff6d6" />
                <circle class="cr-pupil" cx="80" cy="59.5" r="3.4" fill="#171b24" />
                <circle class="cr-glint" cx="78.5" cy="57.2" r="1.4" fill="#ffffff" />
              </g>
            </g>

            <!-- Ojos felices (^ ^) -->
            <g class="cr-eyes-happy">
              <path d="M32.5 61 Q40 50.5 47.5 61" fill="none" stroke="#fff6d6" stroke-width="4" stroke-linecap="round" />
              <path d="M72.5 61 Q80 50.5 87.5 61" fill="none" stroke="#fff6d6" stroke-width="4" stroke-linecap="round" />
            </g>

            <!-- Párpados para parpadeo -->
            <g class="cr-eyes-closed">
              <path d="M33 60 Q40 63 47 60" fill="none" stroke="#fff6d6" stroke-width="3.2" stroke-linecap="round" />
              <path d="M73 60 Q80 63 87 60" fill="none" stroke="#fff6d6" stroke-width="3.2" stroke-linecap="round" />
            </g>

            <!-- Bocas por expresión -->
            <path class="cr-mouth m-idle" d="M51 74 Q60 81 69 74" fill="none" stroke="#fff6d6" stroke-width="3" stroke-linecap="round" />
            <path class="cr-mouth m-dealing" d="M53 75 Q60 77 67 74" fill="none" stroke="#fff6d6" stroke-width="3" stroke-linecap="round" />
            <path class="cr-mouth m-thinking" d="M55 75 L66 74.5" fill="none" stroke="#fff6d6" stroke-width="3" stroke-linecap="round" />
            <path class="cr-mouth m-happy" d="M47 72 Q60 87 73 72 Z" fill="#fff6d6" stroke="#fff6d6" stroke-width="1.5" stroke-linejoin="round" />
            <ellipse class="cr-mouth m-shock" cx="60" cy="76.5" rx="6" ry="7.2" fill="#fff6d6" />
            <path class="cr-mouth m-sad" d="M51 79 Q60 72 69 79" fill="none" stroke="#fff6d6" stroke-width="3" stroke-linecap="round" />
            <path class="cr-mouth m-smirk" d="M52 75.5 Q61 78 70 72" fill="none" stroke="#fff6d6" stroke-width="3" stroke-linecap="round" />
          </g>
        </g>

        <!-- Pequeño lazo/cuello de crupier en la parte inferior del aro -->
        <g class="cr-bowtie">
          <polygon points="48,104 60,110 48,116" fill="#d94255" stroke="#14161e" stroke-width="1.8" stroke-linejoin="round" />
          <polygon points="72,104 60,110 72,116" fill="#d94255" stroke="#14161e" stroke-width="1.8" stroke-linejoin="round" />
          <circle cx="60" cy="110" r="3.4" fill="#fbe79b" stroke="#14161e" stroke-width="1.5" />
        </g>
      </svg>
    </div>
  `;

  const root = mountEl.querySelector('.crupier');
  const faceEl = mountEl.querySelector('.cr-face');
  const pupils = mountEl.querySelectorAll('.cr-pupil');
  const glints = mountEl.querySelectorAll('.cr-glint');

  let currentMood = 'idle';
  let moodResetTimer = null;
  let lookX = 0; // -1..1
  let lookY = 0; // -1..1
  let targetX = 0;
  let targetY = 0;
  let lockTarget = null; // { x, y } | null (cuando mira a un jugador)
  let lockUntil = 0;
  let rafId = null;
  let blinkTimer = null;
  let destroyed = false;

  function applyLook() {
    if (destroyed) return;
    lookX += (targetX - lookX) * 0.16;
    lookY += (targetY - lookY) * 0.16;

    const fx = lookX * 3.8;
    const fy = lookY * 2.6;
    faceEl.style.transform = `translate(${fx.toFixed(2)}px, ${fy.toFixed(2)}px)`;

    const px = lookX * 2.3;
    const py = lookY * 2.0;
    pupils.forEach((p) => {
      p.style.transform = `translate(${px.toFixed(2)}px, ${py.toFixed(2)}px)`;
    });
    glints.forEach((g) => {
      g.style.transform = `translate(${(px * 0.55).toFixed(2)}px, ${(py * 0.55).toFixed(2)}px)`;
    });

    if (lockTarget && performance.now() > lockUntil) {
      lockTarget = null;
    }
    rafId = requestAnimationFrame(applyLook);
  }

  function scheduleBlink() {
    if (destroyed) return;
    const wait = 2600 + Math.random() * 3200;
    blinkTimer = setTimeout(() => {
      if (destroyed) return;
      if (currentMood !== 'happy') {
        root.classList.add('blinking');
        setTimeout(() => {
          root?.classList.remove('blinking');
          // Parpadeo doble ocasional
          if (!destroyed && Math.random() < 0.22 && currentMood !== 'happy') {
            setTimeout(() => {
              root?.classList.add('blinking');
              setTimeout(() => root?.classList.remove('blinking'), 110);
            }, 130);
          }
        }, 125);
      }
      scheduleBlink();
    }, wait);
  }

  function onPointerMove(e) {
    if (destroyed || lockTarget) return;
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
      lockTarget = { x: targetX, y: targetY };
      lockUntil = performance.now() + holdMs;
    },
    destroy() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (blinkTimer) clearTimeout(blinkTimer);
      if (moodResetTimer) clearTimeout(moodResetTimer);
      listenerTarget.removeEventListener('pointermove', onPointerMove);
    },
  };
}
