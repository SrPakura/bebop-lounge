import { renderPokerChipSvg } from '../components/cardsView.js';
import { createNoirStage3D } from '../components/noirStage3d.js';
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
  let prevPhase = null;
  let timerId = null;
  let seatEls = [];

  container.innerHTML = `
    <div class="casino-stage bj-stage noir-3d-stage">
      <div class="noir-3d-mount" id="bjStage3d"></div>

      <div class="noir-overlay-layer" id="bjOverlay">
        <div class="noir-dealer-score hidden" id="bjDealerScore"></div>
        <div id="bjSeats"></div>
      </div>

      <div class="casino-hud noir-hud">
        <div class="casino-hud-l">
          <span class="casino-pill-title">Blackjack</span>
          <span class="casino-hud-msg" id="bjMsg">Cargando mesa...</span>
        </div>
        <div class="casino-hud-r">
          <span class="casino-timer hidden" id="bjTimer"></span>
          <button class="bj-top-btn" id="bjMute" title="Sonido">${sounds.isMuted() ? ICONS.volumeOff : ICONS.volumeOn}</button>
        </div>
      </div>

      <div class="noir-pov-hint hidden" id="bjPovHint">Mueve el ratón para mirar la mesa · Abajo: tus cartas</div>
      <div class="noir-hand-badge hidden" id="bjMyScore"></div>

      <div class="casino-dock noir-dock" id="bjDock"></div>
    </div>
  `;

  const stageMount = container.querySelector('#bjStage3d');
  const dealerScoreEl = container.querySelector('#bjDealerScore');
  const seatsEl = container.querySelector('#bjSeats');
  const povHintEl = container.querySelector('#bjPovHint');
  const myScoreEl = container.querySelector('#bjMyScore');

  const stage3d = createNoirStage3D(stageMount, {
    mode: 'blackjack',
    onProject(proj) {
      if (state) {
        const showDealer = (state.dealer?.cards?.length || 0) > 0 && proj.dealer.visible;
        dealerScoreEl.classList.toggle('hidden', !showDealer);
        if (showDealer) {
          dealerScoreEl.style.transform = `translate(-50%, -50%) translate(${proj.dealer.x}px, ${proj.dealer.y}px)`;
        }
      }
      povHintEl.classList.toggle('hidden', !proj.inPov);
      const me = mySeatIdx();
      for (let i = 0; i < seatEls.length; i++) {
        const el = seatEls[i];
        const p = proj.seats[i];
        if (!el || !p) continue;
        const hideSelf = i === me && proj.inPov;
        if (!p.visible || hideSelf) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        } else {
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
          el.style.transform = `translate(-50%, -50%) translate(${p.x}px, ${p.y}px)`;
        }
      }
    },
  });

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
      if (dealtNew) stage3d.setMood('dealing', 900);
      else if (next.turnSeat === mySeatIdx()) stage3d.setMood('smirk');
      else stage3d.setMood('thinking');
      return;
    }
    if (next.phase === 'payout' || (prev && prev !== 'betting' && next.phase === 'betting')) {
      const anyBj = next.seats.some((s) => s?.hands?.some((h) => h.result === 'blackjack'));
      const anyWin = next.seats.some((s) => s?.lastOutcome?.outcome === 'w');
      const anyBust = next.seats.some((s) => s?.hands?.some((h) => h.result === 'bust'));
      if (anyBj) stage3d.setMood('jackpot', 3000);
      else if (anyWin) stage3d.setMood('happy', 2600);
      else if (anyBust) stage3d.setMood('surprised', 2400);
      else if (next.dealer?.value === 21) stage3d.setMood('smirk', 2400);
      else stage3d.setMood('smirk');
      return;
    }
    if (next.phase === 'dealer' || next.phase === 'resolving') {
      if (next.dealer?.value === 21) stage3d.setMood('smirk', 2000);
      else if (next.dealer?.value > 21) stage3d.setMood('shock', 2000);
      else if (dealtNew) stage3d.setMood('dealing', 900);
      else stage3d.setMood('thinking');
      return;
    }
    stage3d.setMood('smirk');
  }

  function renderProjectedUI() {
    const d = state.dealer;
    dealerScoreEl.className = `noir-dealer-score ${d.cards.length ? '' : 'hidden'} ${d.value > 21 ? 'bust' : d.value === 21 ? 'bj' : ''}`;
    dealerScoreEl.innerHTML = d.cards.length ? `<span>BANCA</span><strong>${d.value}</strong>` : '';

    const me = mySeatIdx();
    const mySeat = me >= 0 ? state.seats[me] : null;
    if (mySeat?.hands?.length) {
      const txt = mySeat.hands
        .map((h) => {
          const val = h.soft && h.total < 21 && h.total >= 12 ? `${h.total - 10}/${h.total}` : `${h.total}`;
          const b = h.result ? ` · ${HAND_BADGE[h.result]?.txt || ''}` : '';
          return `${val} (${h.bet} €)${b}`;
        })
        .join('  |  ');
      myScoreEl.classList.remove('hidden');
      myScoreEl.textContent = `Tus manos: ${txt}`;
    } else {
      myScoreEl.classList.add('hidden');
    }

    seatsEl.innerHTML = state.seats
      .map((s, idx) => {
        if (!s) {
          return `
            <div class="noir-seat-anchor empty" data-seat-anchor="${idx}">
              <button class="noir-join-btn" data-join="${idx}">
                <span>+ Unirse</span>
                <small>+1000 €</small>
              </button>
            </div>
          `;
        }

        const isMe = idx === me;
        const isTurn = state.phase === 'playing' && state.turnSeat === idx;
        const out = s.lastOutcome;
        const handMeta = s.hands?.length
          ? s.hands.map((h) => {
              const t = h.soft && h.total < 21 && h.total >= 12 ? `${h.total - 10}/${h.total}` : `${h.total}`;
              const b = h.result ? HAND_BADGE[h.result]?.txt : '';
              return `<span class="noir-badge ${h.isBust ? 'loss' : h.isBlackjack ? 'hand' : 'act'}">${t}${b ? ` · ${b}` : ''}</span>`;
            }).join('')
          : s.betLocked
            ? `<span class="noir-badge blind">${s.pendingBet} €</span>`
            : `<span class="noir-badge act">${state.phase === 'betting' ? 'Apostando...' : 'Esperando'}</span>`;

        return `
          <div class="noir-seat-anchor filled ${isMe ? 'me' : ''} ${isTurn ? 'turn' : ''}" data-seat-anchor="${idx}">
            ${out
              ? `<div class="noir-outcome ${out.outcome === 'w' ? 'win' : out.outcome === 'l' ? 'loss' : 'push'}">
                   ${out.netEuro >= 0 ? '+' : ''}${out.netEuro} € · ${out.eloDelta >= 0 ? '+' : ''}${out.eloDelta} ELO
                 </div>`
              : ''}
            <div class="noir-tag">
              <strong>${escapeHtml(s.username)}</strong>
              <span>${s.chips} €</span>
            </div>
            <div class="noir-badge-row">${handMeta}</div>
          </div>
        `;
      })
      .join('');

    seatEls = Array.from(seatsEl.querySelectorAll('[data-seat-anchor]'));
    seatsEl.querySelectorAll('[data-join]').forEach((b) => {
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
      dock.innerHTML = `<span class="casino-dock-hint">Pulsa <strong>+ Unirse</strong> en cualquier asiento de la mesa 3D para sentarte en POV con <strong>+1000 €</strong>.</span>`;
      return;
    }

    const s = state.seats[idx];

    if (state.phase === 'betting') {
      if (s.betLocked) {
        dock.innerHTML = `
          <span class="casino-dock-hint">Apuesta fijada: <strong>${s.pendingBet} €</strong> · ${s.chips} € restantes</span>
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
      <span class="casino-dock-hint"><strong>${escapeHtml(s.username)}</strong> · ${s.chips} € · ${s.leaving ? 'Saldrás al terminar la mano.' : 'Esperando al resto de la ronda...'}</span>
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
    stage3d.syncBlackjackState(next, mySeatIdx(), dealtNew);
    renderProjectedUI();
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
      stage3d.destroy();
      socket.off('bj:state', onState);
      socket.emit('bj:unwatch');
    },
  };
}
