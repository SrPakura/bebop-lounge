import { renderHand, renderChipStack, renderPokerChipSvg } from '../components/cardsView.js';
import { createDealerCharacter } from '../components/dealerCharacter.js';
import { sounds } from '../sounds.js';
import { ICONS } from '../icons.js';

const CHIP_AMOUNTS = [10, 25, 50, 100, 250];

// Coordenadas normalizadas (-1..1) para que el crupier mire a cada asiento
const BJ_SEAT_LOOK = [
  [-0.95, 0.2],
  [-0.55, 0.68],
  [0, 0.85],
  [0.55, 0.68],
  [0.95, 0.2],
];

// Lado del avatar para cada asiento
const BJ_SEAT_SIDE = ['left', 'left', 'left', 'right', 'right'];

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
    return `<div class="ov-av"><img src="${url}" alt="" onerror="this.remove()" /><span>${init}</span></div>`;
  }
  return `<div class="ov-av"><span>${init}</span></div>`;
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
  let prevDealerLen = 0;
  let prevSeatHandLens = new Map(); // `${seatIdx}-${handIdx}` -> len
  let prevPhase = null;
  let timerId = null;

  container.innerHTML = `
    <div class="casino-stage bj-stage">
      <div class="casino-hud">
        <div class="casino-hud-l">
          <span class="casino-pill-title">Blackjack</span>
          <span class="casino-hud-msg" id="bjMsg">Cargando mesa...</span>
        </div>
        <div class="casino-hud-r">
          <span class="casino-timer hidden" id="bjTimer"></span>
          <button class="bj-top-btn" id="bjMute" title="Sonido">${sounds.isMuted() ? ICONS.volumeOff : ICONS.volumeOn}</button>
        </div>
      </div>

      <div class="oval-arena">
        <div class="oval-table bj-oval">
          <div class="oval-felt">
            <div class="bj-dealer-area" id="bjDealer"></div>
            <div class="oval-center-rules" id="bjRules">BLACKJACK PAGA 3:2 · BANCA SE PLANTA EN 17</div>
          </div>

          <div class="crupier-anchor" id="bjCrupier"></div>
          <div class="oval-seats-layer" id="bjSeats"></div>
        </div>
      </div>

      <div class="casino-dock" id="bjDock"></div>
    </div>
  `;

  const stageEl = container.querySelector('.casino-stage');
  const crupier = createDealerCharacter(container.querySelector('#bjCrupier'), stageEl);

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

  function updateDealerMood(next, dealtNew) {
    const prev = prevPhase;
    prevPhase = next.phase;

    if (next.phase === 'playing' && next.turnSeat !== null && next.turnSeat >= 0) {
      const look = BJ_SEAT_LOOK[next.turnSeat] || [0, 0.7];
      crupier.lookAt(look[0], look[1], 2400);
      if (dealtNew) {
        crupier.setMood('dealing', 900);
      } else {
        crupier.setMood('thinking');
      }
      return;
    }

    if (next.phase === 'betting' || next.phase === 'payout') {
      if (next.phase === 'payout' || (prev && prev !== 'betting')) {
        const anyBj = next.seats.some((s) => s?.hands?.some((h) => h.result === 'blackjack'));
        const anyWin = next.seats.some((s) => s?.lastOutcome?.outcome === 'w');
        const anyBust = next.seats.some((s) => s?.hands?.some((h) => h.result === 'bust'));
        if (anyBj) crupier.setMood('jackpot', 3000);
        else if (anyWin) crupier.setMood('happy', 2600);
        else if (anyBust) crupier.setMood('surprised', 2400);
        else if (next.dealer?.value === 21) crupier.setMood('smirk', 2400);
        else crupier.setMood('idle');
      } else {
        crupier.setMood('idle');
      }
      return;
    }

    if (next.phase === 'dealer' || next.phase === 'resolving') {
      if (next.dealer?.value === 21) {
        crupier.setMood('smirk', 2000);
      } else if (next.dealer?.value > 21) {
        crupier.setMood('shock', 2000);
      } else if (dealtNew) {
        crupier.setMood('dealing', 900);
      } else {
        crupier.setMood('thinking');
      }
    }
  }

  function renderDealer() {
    const el = container.querySelector('#bjDealer');
    const rules = container.querySelector('#bjRules');
    if (!el || !state) return;
    const d = state.dealer;
    if (rules) rules.classList.toggle('hidden', d.cards.length > 0);

    if (!d.cards.length) {
      el.innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="bj-dealer-cards">
        ${renderHand(d.cards, { fan: false, animateFrom: prevDealerLen })}
      </div>
      <div class="bj-dealer-score ${d.value > 21 ? 'bust' : d.value === 21 ? 'bj' : ''}">
        <span>BANCA</span>
        <strong>${d.value}</strong>
      </div>
    `;
  }

  function renderSeats() {
    const el = container.querySelector('#bjSeats');
    if (!el || !state) return;
    const me = mySeatIdx();

    const nextLens = new Map();

    el.innerHTML = state.seats
      .map((s, idx) => {
        const side = BJ_SEAT_SIDE[idx] || 'left';
        const posCls = `bj-pos-${idx}`;

        if (!s) {
          return `
            <div class="ov-seat ${posCls} empty">
              <button class="ov-join-btn" data-join="${idx}">
                <span class="ov-join-plus">+</span>
                <span class="ov-join-txt">Unirse</span>
                <small>+1000 €</small>
              </button>
            </div>
          `;
        }

        const isMe = idx === me;
        const isTurn = state.phase === 'playing' && state.turnSeat === idx;
        const out = s.lastOutcome;

        const handsHtml = s.hands.length
          ? s.hands
              .map((h, hi) => {
                const key = `${idx}-${hi}`;
                const prevLen = prevSeatHandLens.get(key) ?? 0;
                nextLens.set(key, h.cards.length);
                const activeHand = isTurn && state.turnHand === hi;
                const badge = h.result ? HAND_BADGE[h.result] : null;
                const totalTxt = h.soft && h.total < 21 && h.total >= 12 ? `${h.total - 10}/${h.total}` : `${h.total}`;
                return `
                  <div class="ov-bj-hand ${activeHand ? 'cur' : ''}">
                    ${renderHand(h.cards, { small: s.hands.length > 1 || !isMe, fan: true, animateFrom: prevLen })}
                    <div class="ov-bj-meta">
                      <span class="bj-total ${h.isBust ? 'bust' : h.isBlackjack ? 'bj' : ''}">${totalTxt}</span>
                      <span class="bj-bet">${h.bet} €</span>
                    </div>
                    ${badge ? `<span class="ov-badge ${badge.cls}">${badge.txt}</span>` : ''}
                  </div>
                `;
              })
              .join('')
          : s.betLocked
            ? `<div class="ov-chip-bet">${renderChipStack(s.pendingBet)}<span>${s.pendingBet} €</span></div>`
            : `<span class="ov-status-tag">${state.phase === 'betting' ? 'Apostando...' : 'Esperando'}</span>`;

        return `
          <div class="ov-seat ${posCls} side-${side} filled ${isMe ? 'me' : ''} ${isTurn ? 'turn' : ''}">
            ${out
              ? `<div class="ov-outcome ${out.outcome === 'w' ? 'win' : out.outcome === 'l' ? 'loss' : 'push'}">
                   ${out.netEuro >= 0 ? '+' : ''}${out.netEuro} € · ${out.eloDelta >= 0 ? '+' : ''}${out.eloDelta} ELO
                 </div>`
              : ''}

            <div class="ov-cards-above bj-hands-above">
              ${handsHtml}
            </div>

            <div class="ov-pill-wrap">
              ${avatarHtml(s)}
              <div class="ov-pill">
                <strong class="ov-name">${escapeHtml(s.username)}</strong>
                <span class="ov-stack">${s.chips} €</span>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    prevSeatHandLens = nextLens;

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
      dock.innerHTML = `<span class="casino-dock-hint">Pulsa <strong>Unirse</strong> en cualquier asiento de la mesa para entrar con <strong>+1000 €</strong>.</span>`;
      return;
    }

    const s = state.seats[idx];

    if (state.phase === 'betting') {
      if (s.betLocked) {
        dock.innerHTML = `
          <span class="casino-dock-hint">Apuesta fijada: <strong>${s.pendingBet} €</strong></span>
          <button class="cbtn ghost" id="bjLeave">Levantarse</button>
        `;
        dock.querySelector('#bjLeave').onclick = () => socket.emit('bj:leave');
        return;
      }

      if (s.chips < 10) {
        dock.innerHTML = `
          <span class="casino-dock-hint">Sin saldo suficiente.</span>
          <button class="cbtn primary" id="bjRebuy">Recargar +1000 €</button>
          <button class="cbtn ghost" id="bjLeave">Levantarse</button>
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
          ${CHIP_AMOUNTS.map((amt) => `<button class="casino-chip-btn" data-add="${amt}" ${s.chips - draftBet < amt ? 'disabled' : ''} title="Añadir ${amt} €">${renderPokerChipSvg(amt)}</button>`).join('')}
          <button class="pchip-btn" id="bjAllIn">Todo</button>
          <button class="pchip-btn ghost" id="bjClear">Limpiar</button>
        </div>
        <div class="casino-actions">
          <button class="cbtn primary" id="bjBetGo" ${draftBet < 10 ? 'disabled' : ''}>Apostar ${draftBet} €</button>
          <button class="cbtn ghost" id="bjLeave">Levantarse</button>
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
        <div class="casino-actions">
          <button class="cbtn primary" data-act="hit">Pedir</button>
          <button class="cbtn" data-act="stand">Plantarse</button>
          <button class="cbtn" data-act="double" ${h?.canDouble ? '' : 'disabled'}>Doblar</button>
          <button class="cbtn" data-act="split" ${h?.canSplit ? '' : 'disabled'}>Dividir</button>
        </div>
      `;
      dock.querySelectorAll('[data-act]').forEach((b) => {
        b.onclick = () => socket.emit('bj:action', { action: b.dataset.act });
      });
      return;
    }

    dock.innerHTML = `
      <span class="casino-dock-hint">${s.leaving ? 'Saldrás al terminar la mano.' : 'Esperando al resto de la ronda...'}</span>
      ${!s.leaving ? `<button class="cbtn ghost" id="bjLeave">Levantarse</button>` : ''}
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
    const dealtNew = Boolean(state && cCount > prevCardCount);
    if (dealtNew) sounds.card();
    prevCardCount = cCount;
    state = next;

    container.querySelector('#bjMsg').textContent = state.message || '';
    updateDealerMood(next, dealtNew);
    renderDealer();
    prevDealerLen = next.dealer?.cards?.length || 0;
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
      crupier.destroy();
      socket.off('bj:state', onState);
      socket.emit('bj:unwatch');
    },
  };
}
