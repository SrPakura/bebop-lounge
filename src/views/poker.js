import { renderHand, renderChipStack } from '../components/cardsView.js';
import { createDealerCharacter } from '../components/dealerCharacter.js';
import { sounds } from '../sounds.js';
import { ICONS } from '../icons.js';

// Coordenadas normalizadas (-1..1) para que el crupier mire a cada uno de los 6 asientos
const PK_SEAT_LOOK = [
  [-0.95, -0.15], // 0: arriba izquierda
  [-0.95, 0.42],  // 1: abajo izquierda
  [-0.45, 0.85],  // 2: abajo centro-izq
  [0.45, 0.85],   // 3: abajo centro-der
  [0.95, 0.42],   // 4: abajo derecha
  [0.95, -0.15],  // 5: arriba derecha
];

const PK_SEAT_SIDE = ['left', 'left', 'left', 'right', 'right', 'right'];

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

export function mountPokerView({ container, socket, user }) {
  let state = null;
  let raiseDraft = null;
  let prevBoardLen = 0;
  let prevSeatCardLens = new Map();
  let prevPhase = null;
  let timerId = null;

  container.innerHTML = `
    <div class="casino-stage pk-stage">
      <div class="casino-hud">
        <div class="casino-hud-l">
          <span class="casino-pill-title">Poker Hold'em</span>
          <span class="casino-hud-msg" id="pkMsg">Cargando mesa...</span>
        </div>
        <div class="casino-hud-r">
          <span class="pk-blinds">Ciegas 10 / 20 €</span>
          <span class="casino-timer hidden" id="pkTimer"></span>
          <button class="bj-top-btn" id="pkMute" title="Sonido">${sounds.isMuted() ? ICONS.volumeOff : ICONS.volumeOn}</button>
        </div>
      </div>

      <div class="oval-arena">
        <div class="oval-table pk-oval">
          <div class="oval-felt">
            <div class="pk-center-stage">
              <div class="pk-phase-tag" id="pkPhaseTag"></div>
              <div class="pk-pot-wrap">
                <div class="pk-pot-label">BOTE</div>
                <div class="pk-pot-pill" id="pkPot">${renderChipStack(0)}<span>0 €</span></div>
              </div>
              <div class="pk-board" id="pkBoard"></div>
              <div class="pk-my-hand-name" id="pkHandName"></div>
            </div>
          </div>

          <div class="crupier-anchor" id="pkCrupier"></div>
          <div class="oval-seats-layer" id="pkSeats"></div>
        </div>
      </div>

      <div class="casino-dock" id="pkDock"></div>
    </div>
  `;

  const stageEl = container.querySelector('.casino-stage');
  const crupier = createDealerCharacter(container.querySelector('#pkCrupier'), stageEl);

  container.querySelector('#pkMute').onclick = (e) => {
    e.currentTarget.innerHTML = sounds.toggleMute() ? ICONS.volumeOff : ICONS.volumeOn;
  };

  function mySeatIdx() {
    if (!state) return -1;
    return state.seats.findIndex((s) => s?.userId === user.id);
  }

  function updateDealerMood(next, dealtBoard) {
    const prev = prevPhase;
    prevPhase = next.phase;

    if (next.phase === 'showdown') {
      crupier.setMood('happy', 3000);
      crupier.lookAt(0, 0.4, 2500);
      return;
    }

    if (next.phase === 'waiting') {
      crupier.setMood('idle');
      return;
    }

    const anyAllIn = next.seats.some((s) => s?.lastAction && /all-in/i.test(s.lastAction));
    if (dealtBoard) {
      crupier.setMood('dealing', 900);
      crupier.lookAt(0, 0.2, 1000);
    } else if (anyAllIn && prev === next.phase) {
      crupier.setMood('shock', 1800);
    }

    if (next.turnIdx !== null && next.turnIdx >= 0) {
      const look = PK_SEAT_LOOK[next.turnIdx] || [0, 0.5];
      crupier.lookAt(look[0], look[1], 2400);
      if (!dealtBoard && !anyAllIn) crupier.setMood('thinking');
    }
  }

  function renderBoard() {
    const phaseLabels = {
      waiting: 'ESPERANDO JUGADORES',
      preflop: 'PRE-FLOP',
      flop: 'FLOP',
      turn: 'TURN',
      river: 'RIVER',
      showdown: 'SHOWDOWN',
    };
    container.querySelector('#pkPhaseTag').textContent = phaseLabels[state.phase] || '';
    container.querySelector('#pkPot').innerHTML = `${renderChipStack(state.pot)}<span>${state.pot} €</span>`;

    const boardEl = container.querySelector('#pkBoard');
    boardEl.innerHTML = state.board.length
      ? renderHand(state.board, { animateFrom: prevBoardLen })
      : '';
    container.querySelector('#pkHandName').textContent = state.myHandName ? `Tu jugada: ${state.myHandName}` : '';
  }

  function renderSeats() {
    const el = container.querySelector('#pkSeats');
    const nextLens = new Map();

    el.innerHTML = state.seats
      .map((s, idx) => {
        const posCls = `pk-pos-${idx}`;
        const side = PK_SEAT_SIDE[idx] || 'left';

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

        const isMe = s.userId === user.id;
        const isTurn = state.turnIdx === idx && state.phase !== 'showdown' && state.phase !== 'waiting';
        const isD = state.dealerIdx === idx;
        const isSB = state.sbIdx === idx && state.phase !== 'waiting';
        const isBB = state.bbIdx === idx && state.phase !== 'waiting';
        const res = s.lastResult;

        const prevLen = prevSeatCardLens.get(idx) ?? 0;
        nextLens.set(idx, s.cards.length);

        const bottomBadge = s.handName
          ? `<div class="ov-action-badge hand">${escapeHtml(s.handName)}</div>`
          : s.lastAction
            ? `<div class="ov-action-badge act">${escapeHtml(s.lastAction)}${s.streetBet > 0 ? ` ${s.streetBet} €` : ''}</div>`
            : isSB && s.streetBet > 0
              ? `<div class="ov-action-badge blind">SMALL BLIND ${s.streetBet} €</div>`
              : isBB && s.streetBet > 0
                ? `<div class="ov-action-badge blind">BIG BLIND ${s.streetBet} €</div>`
                : s.streetBet > 0
                  ? `<div class="ov-action-badge blind">${s.streetBet} €</div>`
                  : '';

        return `
          <div class="ov-seat ${posCls} side-${side} filled ${isMe ? 'me' : ''} ${isTurn ? 'turn' : ''} ${s.folded ? 'folded' : ''}">
            ${res
              ? `<div class="ov-outcome ${res.netEuro > 0 ? 'win' : res.netEuro < 0 ? 'loss' : 'push'}">
                   ${res.netEuro >= 0 ? '+' : ''}${res.netEuro} € · ${res.eloDelta >= 0 ? '+' : ''}${res.eloDelta} ELO
                 </div>`
              : ''}

            <div class="ov-cards-above pk-hole-cards">
              ${s.cards.length
                ? renderHand(s.cards, { small: !isMe, fan: true, animateFrom: prevLen })
                : ''}
            </div>

            <div class="ov-pill-wrap">
              ${avatarHtml(s)}
              <div class="ov-pill">
                <strong class="ov-name">${escapeHtml(s.username)}</strong>
                <span class="ov-stack">${s.chips} €</span>
              </div>
              ${isD ? '<span class="ov-dealer-btn">D</span>' : ''}
            </div>

            ${bottomBadge}
          </div>
        `;
      })
      .join('');

    prevSeatCardLens = nextLens;

    el.querySelectorAll('[data-join]').forEach((b) => {
      b.onclick = () => {
        sounds.chip();
        socket.emit('pk:join', { seatIdx: Number(b.dataset.join) });
      };
    });
  }

  function renderDock() {
    const dock = container.querySelector('#pkDock');
    const idx = mySeatIdx();

    if (idx === -1) {
      dock.innerHTML = `<span class="casino-dock-hint">Pulsa <strong>Unirse</strong> en cualquier asiento libre para entrar con <strong>+1000 €</strong>.</span>`;
      return;
    }

    const s = state.seats[idx];

    if (s.chips === 0 && !s.inHand) {
      dock.innerHTML = `
        <span class="casino-dock-hint">Te quedaste sin fichas.</span>
        <button class="cbtn primary" id="pkRebuy">Recargar +1000 €</button>
        <button class="cbtn ghost" id="pkLeave">Levantarse</button>
      `;
      dock.querySelector('#pkRebuy').onclick = () => {
        sounds.chip();
        socket.emit('pk:join', { seatIdx: idx });
      };
      dock.querySelector('#pkLeave').onclick = () => socket.emit('pk:leave');
      return;
    }

    if (state.turnIdx === idx && state.phase !== 'waiting' && state.phase !== 'showdown') {
      const toCall = Math.max(0, state.currentBet - s.streetBet);
      const maxTotal = s.streetBet + s.chips;
      const minTotal = Math.min(maxTotal, state.currentBet + state.minRaise);
      const canRaise = maxTotal > state.currentBet;

      if (raiseDraft === null || raiseDraft < minTotal || raiseDraft > maxTotal) {
        raiseDraft = minTotal;
      }

      const halfPot = Math.min(maxTotal, Math.max(minTotal, Math.round((state.currentBet + state.pot * 0.5) / 10) * 10));
      const fullPot = Math.min(maxTotal, Math.max(minTotal, state.currentBet + state.pot));

      dock.innerHTML = `
        <div class="pk-actions-wrap">
          <div class="casino-actions">
            ${toCall === 0
              ? `<button class="cbtn" id="pkCheck">Pasar</button>`
              : `<button class="cbtn" id="pkCall">${s.chips <= toCall ? `All-in (${s.chips} €)` : `Igualar (${toCall} €)`}</button>`}
            <button class="cbtn danger-soft" id="pkFold">Retirarse</button>
            ${canRaise
              ? `<button class="cbtn primary" id="pkRaise">${raiseDraft >= maxTotal ? `All-in (${maxTotal} €)` : state.currentBet === 0 ? `Apostar ${raiseDraft} €` : `Subir a ${raiseDraft} €`}</button>`
              : ''}
          </div>
          ${canRaise && maxTotal > minTotal
            ? `<div class="pk-raise-bar">
                 <input type="range" id="pkSlider" min="${minTotal}" max="${maxTotal}" step="10" value="${raiseDraft}" />
                 <button class="pchip-btn" id="pkHalf">½</button>
                 <button class="pchip-btn" id="pkFull">Bote</button>
                 <button class="pchip-btn" id="pkAllIn">All-in</button>
               </div>`
            : ''}
        </div>
      `;

      dock.querySelector('#pkFold').onclick = () => socket.emit('pk:action', { action: 'fold' });
      const chk = dock.querySelector('#pkCheck');
      if (chk) chk.onclick = () => socket.emit('pk:action', { action: 'check' });
      const cll = dock.querySelector('#pkCall');
      if (cll) cll.onclick = () => { sounds.chip(); socket.emit('pk:action', { action: 'call' }); };
      const rse = dock.querySelector('#pkRaise');
      if (rse) rse.onclick = () => {
        sounds.chip();
        const amt = raiseDraft;
        raiseDraft = null;
        socket.emit('pk:action', { action: 'raise', amount: amt });
      };

      const slider = dock.querySelector('#pkSlider');
      if (slider) {
        slider.oninput = () => {
          raiseDraft = Number(slider.value);
          rse.textContent = raiseDraft >= maxTotal ? `All-in (${maxTotal} €)` : state.currentBet === 0 ? `Apostar ${raiseDraft} €` : `Subir a ${raiseDraft} €`;
        };
        dock.querySelector('#pkHalf').onclick = () => { raiseDraft = halfPot; renderDock(); };
        dock.querySelector('#pkFull').onclick = () => { raiseDraft = fullPot; renderDock(); };
        dock.querySelector('#pkAllIn').onclick = () => { raiseDraft = maxTotal; renderDock(); };
      }
      return;
    }

    dock.innerHTML = `
      <span class="casino-dock-hint">${s.leaving ? 'Saldrás al terminar la mano.' : state.phase === 'waiting' ? 'Esperando rival...' : 'Esperando tu turno...'}</span>
      ${!s.leaving ? `<button class="cbtn ghost" id="pkLeave">Levantarse</button>` : ''}
    `;
    const lv = dock.querySelector('#pkLeave');
    if (lv) lv.onclick = () => socket.emit('pk:leave');
  }

  function updateTimer() {
    const el = container.querySelector('#pkTimer');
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
    const dealtBoard = Boolean(state && next.board.length > prevBoardLen);
    if (dealtBoard) sounds.card();
    if (!state || next.turnIdx !== state.turnIdx) raiseDraft = null;
    state = next;

    container.querySelector('#pkMsg').textContent = state.message || '';
    updateDealerMood(next, dealtBoard);
    renderBoard();
    prevBoardLen = next.board.length;
    renderSeats();
    renderDock();
    updateTimer();
  }

  socket.on('pk:state', onState);
  socket.emit('pk:watch', null, (res) => {
    if (res?.ok && res.state) onState(res.state);
  });

  timerId = setInterval(updateTimer, 250);

  return {
    destroy() {
      clearInterval(timerId);
      crupier.destroy();
      socket.off('pk:state', onState);
      socket.emit('pk:unwatch');
    },
  };
}
