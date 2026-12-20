import { sounds } from '../sounds.js';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function renderAvatar(p, cls = 'bp-av') {
  const initial = escapeHtml((p?.username || '?')[0].toUpperCase());
  if (p?.avatar && p?.userId && !String(p.userId).startsWith('guest_')) {
    const url = `https://cdn.discordapp.com/avatars/${p.userId}/${p.avatar}.png?size=128`;
    return `<span class="${cls}"><img src="${url}" alt="" onerror="this.remove()" /><em>${initial}</em></span>`;
  }
  return `<span class="${cls}"><em>${initial}</em></span>`;
}

function renderHearts(lives, maxLives) {
  let out = '';
  for (let i = 0; i < maxLives; i++) {
    out += `<span class="bp-heart ${i < lives ? 'on' : 'off'}">♥</span>`;
  }
  return out;
}

export function mountBombpartyView({ container, socket, user }) {
  let state = null;
  let timerId = null;
  let feedbackText = '';
  let feedbackType = '';
  let feedbackTimer = null;
  let lastInputVal = '';
  let lastTurnUserId = null;
  let localDeadline = null; // Inmune a desfases de reloj entre PCs y servidor

  container.innerHTML = `
    <div class="bp-stage">
      <header class="bp-top">
        <div class="bp-top-l">
          <span class="bp-badge-title">BombParty</span>
          <span class="bp-rules" id="bpRules">Español · 10s + 0–2s · 3 vidas</span>
        </div>
        <div class="bp-top-r">
          <span class="bp-status" id="bpStatus">Conectando...</span>
        </div>
      </header>

      <div class="bp-event hidden" id="bpEvent"></div>

      <main class="bp-arena" id="bpArena">
        <div class="bp-ring" id="bpRing">
          <div class="bp-arrow" id="bpArrow"></div>
          <div class="bp-bomb" id="bpBomb">
            <div class="bp-fuse"></div>
            <div class="bp-bomb-core">
              <div class="bp-syllable" id="bpSyllable"></div>
              <div class="bp-countdown" id="bpCountdown"></div>
            </div>
          </div>
          <div class="bp-players" id="bpPlayers"></div>
        </div>
      </main>

      <div class="bp-winner hidden" id="bpWinner"></div>

      <footer class="bp-dock" id="bpDock"></footer>
    </div>
  `;

  const rulesEl = container.querySelector('#bpRules');
  const statusEl = container.querySelector('#bpStatus');
  const eventEl = container.querySelector('#bpEvent');
  const arrowEl = container.querySelector('#bpArrow');
  const bombEl = container.querySelector('#bpBomb');
  const syllableEl = container.querySelector('#bpSyllable');
  const countdownEl = container.querySelector('#bpCountdown');
  const playersEl = container.querySelector('#bpPlayers');
  const winnerEl = container.querySelector('#bpWinner');
  const dockEl = container.querySelector('#bpDock');

  function showFeedback(text, type = 'err') {
    feedbackText = text;
    feedbackType = type;
    const fb = dockEl.querySelector('#bpInputFeedback');
    if (fb) {
      fb.textContent = text;
      fb.className = `bp-input-fb ${type}`;
    }
    if (type === 'err') {
      const inp = dockEl.querySelector('#bpInput');
      if (inp) {
        inp.classList.remove('shake');
        void inp.offsetWidth;
        inp.classList.add('shake');
      }
    }
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      feedbackText = '';
      const f = dockEl.querySelector('#bpInputFeedback');
      if (f) f.textContent = '';
    }, 1800);
  }

  function amJoined() {
    return Boolean(state?.players?.some((p) => p.userId === user.id));
  }

  function myPlayer() {
    return state?.players?.find((p) => p.userId === user.id) || null;
  }

  function isMyTurn() {
    if (!state || state.phase !== 'playing') return false;
    const cur = state.players[state.turnIdx];
    return Boolean(cur && cur.userId === user.id);
  }

  function renderArena() {
    if (!state) return;
    if (state.dictSize) {
      rulesEl.textContent = `Encadenadas (${state.dictSize.toLocaleString('es-ES')} palabras) · 15s + 0–3s por turno · 3 vidas`;
    }
    statusEl.textContent = state.message || '';

    // Evento flotante (última palabra o explosión)
    if (state.lastEvent && Date.now() - state.lastEvent.ts < 2800) {
      eventEl.textContent = state.lastEvent.text;
      eventEl.className = `bp-event ${state.lastEvent.type}`;
    } else {
      eventEl.classList.add('hidden');
    }

    // Bomba central y sílaba
    const active = state.phase === 'playing';
    bombEl.classList.toggle('active', active);
    syllableEl.textContent = active ? (state.syllable || 'LIBRE') : (state.players.length < 2 ? '💣' : 'LISTO');

    // Posición circular de los jugadores
    const players = state.players || [];
    const n = players.length;
    const radius = Math.min(205, Math.max(135, n * 30));

    if (active && state.turnIdx >= 0 && n > 0) {
      const angDeg = (state.turnIdx / n) * 360 - 90;
      arrowEl.style.opacity = '1';
      arrowEl.style.transform = `translate(-50%, -50%) rotate(${angDeg}deg)`;
    } else {
      arrowEl.style.opacity = '0';
    }

    playersEl.innerHTML = players.map((p, idx) => {
      const ang = (idx / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(ang) * radius;
      const y = Math.sin(ang) * radius;
      const isTurn = active && idx === state.turnIdx;
      const isMe = p.userId === user.id;
      return `
        <div
          class="bp-player ${isTurn ? 'turn' : ''} ${!p.alive ? 'dead' : ''} ${isMe ? 'me' : ''}"
          data-bp-uid="${escapeHtml(p.userId)}"
          style="transform: translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)"
        >
          ${p.typing && isTurn ? `<div class="bp-typing-bubble">${escapeHtml(p.typing)}</div>` : ''}
          ${renderAvatar(p)}
          <div class="bp-pname">${escapeHtml(p.username)}</div>
          <div class="bp-hearts">${renderHearts(p.lives, p.maxLives)}</div>
        </div>
      `;
    }).join('');

    // Banner de ganador
    if (state.phase === 'ended' && state.winner) {
      winnerEl.classList.remove('hidden');
      winnerEl.innerHTML = `
        <div class="pk-sb-head">
          ${renderAvatar(state.winner, 'pk-win-av')}
          <div>
            <div class="pk-sb-title"><strong>${escapeHtml(state.winner.username)}</strong> ha ganado la partida</div>
            <small>Siguiente ronda en unos segundos...</small>
          </div>
        </div>
        <div class="pk-sb-rows">
          ${(state.results || []).map((r) => `
            <div class="pk-sb-row ${r.won ? 'win' : 'loss'}">
              <span class="pk-sb-name">${escapeHtml(r.username)}</span>
              <span class="pk-sb-hand">${r.won ? 'Campeón' : 'Eliminado'}</span>
              <span class="pk-sb-elo">${r.eloDelta >= 0 ? '+' : ''}${r.eloDelta} ELO</span>
            </div>
          `).join('')}
        </div>
      `;
    } else {
      winnerEl.classList.add('hidden');
    }
  }

  function renderDock() {
    if (!state) return;
    const joined = amJoined();
    const myTurn = isMyTurn();
    const me = myPlayer();

    if (state.phase === 'waiting') {
      if (!joined) {
        dockEl.innerHTML = `
          <span class="casino-dock-hint">Únete a la sala para jugar con tus amigos.</span>
          <button class="cbtn primary" id="bpJoin">Unirse</button>
        `;
        dockEl.querySelector('#bpJoin').onclick = () => {
          sounds.chip();
          socket.emit('bp:join');
        };
      } else {
        dockEl.innerHTML = `
          <span class="casino-dock-hint">¡Estás dentro! ${state.players.length < 2 ? 'Esperando al menos 1 jugador más...' : 'Empezando en breve...'}</span>
          <div class="casino-actions">
            ${state.players.length >= 2 ? `<button class="cbtn primary" id="bpStartNow">Empezar ahora</button>` : ''}
            <button class="cbtn danger-soft" id="bpLeave">Salir del juego</button>
          </div>
        `;
        dockEl.querySelector('#bpStartNow')?.addEventListener('click', () => socket.emit('bp:startNow'));
        dockEl.querySelector('#bpLeave')?.addEventListener('click', () => socket.emit('bp:leave'));
      }
      return;
    }

    if (state.phase === 'playing') {
      const usedSet = new Set((me?.usedLetters || []).map((c) => c.toUpperCase()));
      const alphaHtml = me
        ? `<div class="bp-alpha" title="Usa todas las letras para recuperar +1 vida">
             ${ALPHABET.map((ch) => `<span class="${usedSet.has(ch) ? 'used' : ''}">${ch}</span>`).join('')}
           </div>`
        : '';

      if (myTurn) {
        const curUid = state.players[state.turnIdx]?.userId || null;
        const alreadyRenderedInput = Boolean(dockEl.querySelector('#bpInput'));
        if (!alreadyRenderedInput || lastTurnUserId !== curUid) {
          lastTurnUserId = curUid;
          dockEl.innerHTML = `
            <div class="bp-turn-box">
              <form class="bp-form" id="bpForm">
                <input
                  id="bpInput"
                  class="bp-input"
                  type="text"
                  autocomplete="off"
                  autocapitalize="none"
                  spellcheck="false"
                  placeholder="${state.syllable ? `Empieza por ${escapeHtml(state.syllable)}...` : '¡Escribe cualquier palabra!'}"
                  value="${escapeHtml(lastInputVal)}"
                />
                <button class="cbtn primary" type="submit">Enviar</button>
              </form>
              <div class="bp-input-fb ${feedbackType}" id="bpInputFeedback">${escapeHtml(feedbackText)}</div>
              ${alphaHtml}
            </div>
          `;
          const inp = dockEl.querySelector('#bpInput');
          const form = dockEl.querySelector('#bpForm');
          inp.focus();
          inp.oninput = () => {
            lastInputVal = inp.value;
            socket.emit('bp:typing', { text: inp.value });
          };
          form.onsubmit = (e) => {
            e.preventDefault();
            const val = inp.value.trim();
            if (!val) return;
            socket.emit('bp:submit', { word: val }, (res) => {
              if (res?.ok) {
                lastInputVal = '';
                inp.value = '';
                sounds.chip();
              } else {
                showFeedback(res?.error || 'Palabra no válida', 'err');
              }
            });
          };
        } else {
          // Actualizar placeholder sin perder el foco del input
          const inp = dockEl.querySelector('#bpInput');
          if (inp) inp.placeholder = state.syllable ? `Empieza por ${state.syllable}...` : '¡Escribe cualquier palabra!';
        }
        return;
      }

      lastTurnUserId = null;
      lastInputVal = '';
      const curName = state.players[state.turnIdx]?.username || '';
      dockEl.innerHTML = `
        <div class="bp-wait-box">
          <span class="casino-dock-hint">Turno de <strong>${escapeHtml(curName)}</strong> · ${state.syllable ? `Empieza por: <strong class="bp-syl-inline">${escapeHtml(state.syllable)}</strong>` : 'Cualquier palabra'}</span>
          ${alphaHtml}
        </div>
      `;
      return;
    }

    lastTurnUserId = null;
    lastInputVal = '';
    dockEl.innerHTML = `<span class="casino-dock-hint">Preparando siguiente ronda...</span>`;
  }

  function updateCountdown() {
    if (!localDeadline || state?.phase === 'ended') {
      countdownEl.textContent = '';
      bombEl.classList.remove('danger');
      return;
    }
    const leftMs = Math.max(0, localDeadline - Date.now());
    const leftSec = (leftMs / 1000).toFixed(1);
    countdownEl.textContent = `${leftSec}s`;
    bombEl.classList.toggle('danger', state.phase === 'playing' && leftMs <= 3000);
  }

  function onTyping({ userId, text }) {
    if (!state) return;
    const p = state.players.find((x) => x.userId === userId);
    if (p) p.typing = text;
    const el = playersEl.querySelector(`[data-bp-uid="${CSS.escape(userId)}"]`);
    if (!el) return;
    let bubble = el.querySelector('.bp-typing-bubble');
    if (!text) {
      bubble?.remove();
      return;
    }
    if (!bubble) {
      bubble = document.createElement('div');
      bubble.className = 'bp-typing-bubble';
      el.prepend(bubble);
    }
    bubble.textContent = text;
  }

  function onState(next) {
    const prevEventTs = state?.lastEvent?.ts;
    state = next;
    // Calcular deadline relativo al reloj LOCAL del cliente usando remainingMs del servidor
    localDeadline = next.remainingMs > 0 ? Date.now() + next.remainingMs : null;
    if (next.lastEvent && next.lastEvent.ts !== prevEventTs) {
      if (next.lastEvent.type === 'boom') sounds.capture?.();
    }
    renderArena();
    renderDock();
    updateCountdown();
  }

  socket.on('bp:state', onState);
  socket.on('bp:typing', onTyping);
  socket.emit('bp:watch', null, (res) => {
    if (res?.ok && res.state) onState(res.state);
  });

  timerId = setInterval(updateCountdown, 100);

  return {
    destroy() {
      clearInterval(timerId);
      clearTimeout(feedbackTimer);
      socket.off('bp:state', onState);
      socket.off('bp:typing', onTyping);
      socket.emit('bp:unwatch');
    },
  };
}
