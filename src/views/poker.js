import { renderHand } from '../components/cardsView.js';
import { sounds } from '../sounds.js';
import { ICONS } from '../icons.js';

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

export function mountPokerView({ container, socket, user }) {
  let state = null;
  let raiseDraft = null;
  let prevBoardLen = 0;
  let timerId = null;

  container.innerHTML = `
    <div class="felt-view pk-view">
      <div class="felt-top">
        <div class="felt-title">
          <strong>Poker Hold'em</strong>
          <span class="felt-msg" id="pkMsg">Cargando mesa...</span>
        </div>
        <div class="felt-top-r">
          <span class="pk-blinds">Ciegas 10 / 20 €</span>
          <span class="felt-timer hidden" id="pkTimer"></span>
          <button class="bj-top-btn" id="pkMute" title="Sonido">${sounds.isMuted() ? ICONS.volumeOff : ICONS.volumeOn}</button>
        </div>
      </div>

      <div class="felt-table pk-table">
        <div class="pk-row" id="pkTopRow"></div>

        <div class="pk-center">
          <div class="pk-pot" id="pkPot">BOTE · 0 €</div>
          <div class="pk-board" id="pkBoard"></div>
          <div class="pk-my-hand-name" id="pkHandName"></div>
        </div>

        <div class="pk-row" id="pkBotRow"></div>
      </div>

      <div class="felt-dock" id="pkDock"></div>
    </div>
  `;

  container.querySelector('#pkMute').onclick = (e) => {
    e.currentTarget.innerHTML = sounds.toggleMute() ? ICONS.volumeOff : ICONS.volumeOn;
  };

  function mySeatIdx() {
    if (!state) return -1;
    return state.seats.findIndex((s) => s?.userId === user.id);
  }

  function renderSeatCard(s, idx) {
    if (!s) {
      return `
        <div class="bj-seat empty pk-seat">
          <button class="bj-join-btn" data-join="${idx}">
            <span>Unirse</span>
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

    return `
      <div class="bj-seat filled pk-seat ${isMe ? 'me' : ''} ${isTurn ? 'turn' : ''} ${s.folded ? 'folded' : ''}">
        ${res
          ? `<div class="bj-outcome ${res.netEuro > 0 ? 'win' : res.netEuro < 0 ? 'loss' : 'push'}">
               ${res.netEuro >= 0 ? '+' : ''}${res.netEuro} € · ${res.eloDelta >= 0 ? '+' : ''}${res.eloDelta} ELO
             </div>`
          : ''}

        <div class="pk-badges">
          ${isD ? '<span class="pk-chip dealer">D</span>' : ''}
          ${isSB ? '<span class="pk-chip sb">SB</span>' : ''}
          ${isBB ? '<span class="pk-chip bb">BB</span>' : ''}
          ${s.streetBet > 0 ? `<span class="pk-bet-pill">${s.streetBet} €</span>` : ''}
        </div>

        <div class="pk-cards">
          ${s.cards.length
            ? renderHand(s.cards, { small: true })
            : `<span class="bj-wait-tag">${s.inHand ? '' : 'Esperando mano'}</span>`}
        </div>

        ${s.handName
          ? `<div class="pk-hand-tag">${escapeHtml(s.handName)}</div>`
          : s.lastAction
            ? `<div class="pk-act-tag">${escapeHtml(s.lastAction)}</div>`
            : ''}

        <div class="bj-seat-foot">
          ${avatarHtml(s)}
          <div class="bj-seat-meta">
            <strong>${escapeHtml(s.username)}</strong>
            <span>${s.chips} € · ${s.elo}</span>
          </div>
        </div>
      </div>
    `;
  }

  function renderBoard() {
    container.querySelector('#pkPot').textContent = `BOTE · ${state.pot} €`;
    const boardEl = container.querySelector('#pkBoard');
    boardEl.innerHTML = state.board.length
      ? renderHand(state.board)
      : `<div class="bj-dealer-empty">Texas Hold'em</div>`;
    container.querySelector('#pkHandName').textContent = state.myHandName ? `Tu jugada: ${state.myHandName}` : '';
  }

  function renderSeats() {
    const topEl = container.querySelector('#pkTopRow');
    const botEl = container.querySelector('#pkBotRow');
    topEl.innerHTML = [0, 1, 2].map((i) => renderSeatCard(state.seats[i], i)).join('');
    botEl.innerHTML = [5, 4, 3].map((i) => renderSeatCard(state.seats[i], i)).join('');

    container.querySelectorAll('[data-join]').forEach((b) => {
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
      dock.innerHTML = `<span class="bj-dock-hint">Pulsa <strong>Unirse</strong> en cualquier asiento libre para entrar con <strong>+1000 €</strong>.</span>`;
      return;
    }

    const s = state.seats[idx];

    if (s.chips === 0 && !s.inHand) {
      dock.innerHTML = `
        <span class="bj-dock-hint">Te quedaste sin fichas.</span>
        <button class="bj-btn primary" id="pkRebuy">Recargar +1000 €</button>
        <button class="bj-btn ghost" id="pkLeave">Levantarse</button>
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
          <div class="bj-dock-actions">
            <button class="bj-btn danger-soft" id="pkFold">Retirarse</button>
            ${toCall === 0
              ? `<button class="bj-btn" id="pkCheck">Pasar</button>`
              : `<button class="bj-btn" id="pkCall">${s.chips <= toCall ? `All-in ${s.chips} €` : `Igualar ${toCall} €`}</button>`}
            ${canRaise
              ? `<button class="bj-btn primary" id="pkRaise">${raiseDraft >= maxTotal ? `All-in ${maxTotal} €` : state.currentBet === 0 ? `Apostar ${raiseDraft} €` : `Subir a ${raiseDraft} €`}</button>`
              : ''}
          </div>
          ${canRaise && maxTotal > minTotal
            ? `<div class="pk-raise-bar">
                 <input type="range" id="pkSlider" min="${minTotal}" max="${maxTotal}" step="10" value="${raiseDraft}" />
                 <button class="chip-btn" id="pkHalf">½</button>
                 <button class="chip-btn" id="pkFull">Bote</button>
                 <button class="chip-btn" id="pkAllIn">All-in</button>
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
          rse.textContent = raiseDraft >= maxTotal ? `All-in ${maxTotal} €` : state.currentBet === 0 ? `Apostar ${raiseDraft} €` : `Subir a ${raiseDraft} €`;
        };
        dock.querySelector('#pkHalf').onclick = () => { raiseDraft = halfPot; renderDock(); };
        dock.querySelector('#pkFull').onclick = () => { raiseDraft = fullPot; renderDock(); };
        dock.querySelector('#pkAllIn').onclick = () => { raiseDraft = maxTotal; renderDock(); };
      }
      return;
    }

    dock.innerHTML = `
      <span class="bj-dock-hint">${s.leaving ? 'Saldrás al terminar la mano.' : state.phase === 'waiting' ? 'Esperando rival...' : 'Esperando tu turno...'}</span>
      ${!s.leaving ? `<button class="bj-btn ghost" id="pkLeave">Levantarse</button>` : ''}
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
    if (state && next.board.length > prevBoardLen) sounds.card();
    prevBoardLen = next.board.length;
    if (!state || next.turnIdx !== state.turnIdx) raiseDraft = null;
    state = next;

    container.querySelector('#pkMsg').textContent = state.message || '';
    renderBoard();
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
      socket.off('pk:state', onState);
      socket.emit('pk:unwatch');
    },
  };
}
