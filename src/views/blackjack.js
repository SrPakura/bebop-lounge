import { renderHand } from '../components/cardsView.js';
import { sounds } from '../sounds.js';
import { ICONS } from '../icons.js';

const CHIP_AMOUNTS = [10, 25, 50, 100, 250];

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function avatarHtml(s) {
  const init = escapeHtml((s?.username || '?')[0].toUpperCase());
  if (s?.avatar && s?.userId && !String(s.userId).startsWith('guest_')) {
    const url = `https://cdn.discordapp.com/avatars/${s.userId}/${s.avatar}.png?size=64`;
    return `<div class="bj-av"><img src="${url}" alt="" onerror="this.remove()" /><span>${init}</span></div>`;
  }
  return `<div class="bj-av"><span>${init}</span></div>`;
}

const HAND_BADGE = {
  blackjack: { txt: 'BLACKJACK', cls: 'win' },
  win: { txt: 'GANA', cls: 'win' },
  push: { txt: 'EMPATE', cls: 'push' },
  lose: { txt: 'PIERDE', cls: 'loss' },
  bust: { txt: 'PASADO', cls: 'loss' },
};

export function mountBlackjackView({ container, socket, user }) {
  let state = null;
  let draftBet = 0;
  let prevCardCount = 0;
  let timerId = null;

  container.innerHTML = `
    <div class="felt-view bj-view">
      <div class="felt-top">
        <div class="felt-title">
          <strong>Blackjack</strong>
          <span class="felt-msg" id="bjMsg">Cargando mesa...</span>
        </div>
        <div class="felt-top-r">
          <span class="felt-timer hidden" id="bjTimer"></span>
          <button class="bj-top-btn" id="bjMute" title="Sonido">${sounds.isMuted() ? ICONS.volumeOff : ICONS.volumeOn}</button>
        </div>
      </div>

      <div class="felt-table">
        <div class="bj-dealer" id="bjDealer"></div>
        <div class="bj-seats" id="bjSeats"></div>
      </div>

      <div class="felt-dock" id="bjDock"></div>
    </div>
  `;

  container.querySelector('#bjMute').onclick = (e) => {
    e.currentTarget.innerHTML = sounds.toggleMute() ? ICONS.volumeOff : ICONS.volumeOn;
  };

  function mySeatIdx() {
    if (!state) return -1;
    return state.seats.findIndex((s) => s?.userId === user.id);
  }

  function countCards(st) {
    let n = st.dealer?.cards?.length || 0;
    for (const s of st.seats) {
      if (!s) continue;
      for (const h of s.hands) n += h.cards.length;
    }
    return n;
  }

  function renderDealer() {
    const el = container.querySelector('#bjDealer');
    if (!el || !state) return;
    const d = state.dealer;
    el.innerHTML = `
      <div class="bj-dealer-label">
        <span>Banca</span>
        ${d.cards.length ? `<strong>${d.value}</strong>` : ''}
      </div>
      ${d.cards.length
        ? renderHand(d.cards)
        : `<div class="bj-dealer-empty">3:2 Blackjack · Banca se planta en 17</div>`}
    `;
  }

  function renderSeats() {
    const el = container.querySelector('#bjSeats');
    if (!el || !state) return;
    const me = mySeatIdx();

    el.innerHTML = state.seats
      .map((s, idx) => {
        if (!s) {
          return `
            <div class="bj-seat empty">
              <button class="bj-join-btn" data-join="${idx}">
                <span>Unirse</span>
                <small>+1000 €</small>
              </button>
            </div>
          `;
        }

        const isMe = idx === me;
        const isTurn = state.phase === 'playing' && state.turnSeat === idx;
        const out = s.lastOutcome;

        return `
          <div class="bj-seat filled ${isMe ? 'me' : ''} ${isTurn ? 'turn' : ''}">
            ${out
              ? `<div class="bj-outcome ${out.outcome === 'w' ? 'win' : out.outcome === 'l' ? 'loss' : 'push'}">
                   ${out.netEuro >= 0 ? '+' : ''}${out.netEuro} € · ${out.eloDelta >= 0 ? '+' : ''}${out.eloDelta} ELO
                 </div>`
              : ''}

            <div class="bj-hands-wrap">
              ${s.hands.length
                ? s.hands
                    .map((h, hi) => {
                      const activeHand = isTurn && state.turnHand === hi;
                      const badge = h.result ? HAND_BADGE[h.result] : null;
                      return `
                        <div class="bj-hand-slot ${activeHand ? 'cur' : ''}">
                          ${renderHand(h.cards, { small: s.hands.length > 1 })}
                          <div class="bj-hand-info">
                            <span class="bj-total ${h.isBust ? 'bust' : h.isBlackjack ? 'bj' : ''}">${h.total}</span>
                            <span class="bj-bet">${h.bet} €</span>
                            ${badge ? `<span class="bj-badge ${badge.cls}">${badge.txt}</span>` : ''}
                          </div>
                        </div>
                      `;
                    })
                    .join('')
                : s.betLocked
                  ? `<div class="bj-bet-chip">${s.pendingBet} €</div>`
                  : `<div class="bj-wait-tag">${state.phase === 'betting' ? 'Apostando' : 'Esperando'}</div>`}
            </div>

            <div class="bj-seat-foot">
              ${avatarHtml(s)}
              <div class="bj-seat-meta">
                <strong>${escapeHtml(s.username)}</strong>
                <span>${s.chips} € · ${s.elo}</span>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    el.querySelectorAll('[data-join]').forEach((b) => {
      b.onclick = () => {
        sounds.chip();
        socket.emit('bj:join', { seatIdx: Number(b.dataset.join) });
      };
    });
  }

  function renderDock() {
    const dock = container.querySelector('#bjDock');
    if (!dock || !state) return;

    const idx = mySeatIdx();
    if (idx === -1) {
      dock.innerHTML = `<span class="bj-dock-hint">Pulsa <strong>Unirse</strong> en cualquier asiento para entrar con <strong>+1000 €</strong>.</span>`;
      return;
    }

    const s = state.seats[idx];

    if (state.phase === 'betting') {
      if (s.betLocked) {
        dock.innerHTML = `
          <span class="bj-dock-hint">Apuesta fijada: <strong>${s.pendingBet} €</strong></span>
          <button class="bj-btn ghost" id="bjLeave">Levantarse</button>
        `;
        dock.querySelector('#bjLeave').onclick = () => socket.emit('bj:leave');
        return;
      }

      if (s.chips < 10) {
        dock.innerHTML = `
          <span class="bj-dock-hint">Sin saldo suficiente.</span>
          <button class="bj-btn primary" id="bjRebuy">Recargar +1000 €</button>
          <button class="bj-btn ghost" id="bjLeave">Levantarse</button>
        `;
        dock.querySelector('#bjRebuy').onclick = () => {
          sounds.chip();
          socket.emit('bj:join', { seatIdx: idx });
        };
        dock.querySelector('#bjLeave').onclick = () => socket.emit('bj:leave');
        return;
      }

      if (draftBet > s.chips) draftBet = s.chips;

      dock.innerHTML = `
        <div class="bj-chips">
          ${CHIP_AMOUNTS.map((amt) => `<button class="chip-btn" data-add="${amt}" ${s.chips - draftBet < amt ? 'disabled' : ''}>+${amt}</button>`).join('')}
          <button class="chip-btn" id="bjAllIn">Todo</button>
          <button class="chip-btn ghost" id="bjClear">Limpiar</button>
        </div>
        <div class="bj-dock-actions">
          <button class="bj-btn primary" id="bjBetGo" ${draftBet < 10 ? 'disabled' : ''}>Apostar ${draftBet} €</button>
          <button class="bj-btn ghost" id="bjLeave">Levantarse</button>
        </div>
      `;

      dock.querySelectorAll('[data-add]').forEach((b) => {
        b.onclick = () => {
          sounds.chip();
          draftBet = Math.min(s.chips, draftBet + Number(b.dataset.add));
          renderDock();
        };
      });
      dock.querySelector('#bjAllIn').onclick = () => {
        sounds.chip();
        draftBet = s.chips;
        renderDock();
      };
      dock.querySelector('#bjClear').onclick = () => {
        draftBet = 0;
        renderDock();
      };
      dock.querySelector('#bjBetGo').onclick = () => {
        if (draftBet < 10) return;
        const amt = draftBet;
        draftBet = 0;
        socket.emit('bj:bet', { amount: amt });
      };
      dock.querySelector('#bjLeave').onclick = () => socket.emit('bj:leave');
      return;
    }

    if (state.phase === 'playing' && state.turnSeat === idx) {
      const h = s.hands[state.turnHand];
      dock.innerHTML = `
        <div class="bj-dock-actions">
          <button class="bj-btn primary" data-act="hit">Pedir</button>
          <button class="bj-btn" data-act="stand">Plantarse</button>
          <button class="bj-btn" data-act="double" ${h?.canDouble ? '' : 'disabled'}>Doblar</button>
          <button class="bj-btn" data-act="split" ${h?.canSplit ? '' : 'disabled'}>Dividir</button>
        </div>
      `;
      dock.querySelectorAll('[data-act]').forEach((b) => {
        b.onclick = () => socket.emit('bj:action', { action: b.dataset.act });
      });
      return;
    }

    dock.innerHTML = `
      <span class="bj-dock-hint">${s.leaving ? 'Saldrás al terminar la mano.' : 'Esperando al resto de la ronda...'}</span>
      ${!s.leaving ? `<button class="bj-btn ghost" id="bjLeave">Levantarse</button>` : ''}
    `;
    const lv = dock.querySelector('#bjLeave');
    if (lv) lv.onclick = () => socket.emit('bj:leave');
  }

  function updateTimer() {
    const el = container.querySelector('#bjTimer');
    if (!el || !state?.deadline) {
      el?.classList.add('hidden');
      return;
    }
    const left = Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000));
    el.classList.remove('hidden');
    el.textContent = `${left}s`;
    el.classList.toggle('low', left <= 5);
  }

  function onState(next) {
    const cCount = countCards(next);
    if (state && cCount > prevCardCount) sounds.card();
    prevCardCount = cCount;
    state = next;

    container.querySelector('#bjMsg').textContent = state.message || '';
    renderDealer();
    renderSeats();
    renderDock();
    updateTimer();
  }

  socket.on('bj:state', onState);
  socket.emit('bj:watch', null, (res) => {
    if (res?.ok && res.state) onState(res.state);
  });

  timerId = setInterval(updateTimer, 250);

  return {
    destroy() {
      clearInterval(timerId);
      socket.off('bj:state', onState);
      socket.emit('bj:unwatch');
    },
  };
}
