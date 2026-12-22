import { renderCard } from '../components/cardsView.js';
import { createNoirStage3D } from '../components/noirStage3d.js';
import { sounds } from '../sounds.js';

const HAND_ORDER = [
  { key: 'escalera real', label: 'Escalera real' },
  { key: 'escalera de color', label: 'Escalera de color' },
  { key: 'póker', label: 'Póker' },
  { key: 'full', label: 'Full' },
  { key: 'color', label: 'Color' },
  { key: 'escalera', label: 'Escalera' },
  { key: 'trío', label: 'Trío' },
  { key: 'doble pareja', label: 'Doble pareja' },
  { key: 'pareja', label: 'Pareja' },
  { key: 'carta alta', label: 'Carta alta' },
];

const PHASE_META = {
  waiting: { label: 'ESPERANDO', hint: 'Esperando a otro jugador para repartir' },
  preflop: { label: 'PRE-FLOP', hint: 'Tus 2 cartas privadas' },
  flop: { label: 'FLOP', hint: '3 cartas en el centro' },
  turn: { label: 'TURN', hint: '4ª carta en el centro' },
  river: { label: 'RIVER', hint: 'Última carta en el centro' },
  showdown: { label: 'SHOWDOWN', hint: 'Resolviendo ganador...' },
};

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function renderAvatar(u, size = 44) {
  const initial = escapeHtml((u?.username || '?')[0].toUpperCase());
  if (u?.avatar && u?.userId && !String(u.userId).startsWith('guest_')) {
    const url = `https://cdn.discordapp.com/avatars/${u.userId}/${u.avatar}.png?size=128`;
    return `<span class="pk-win-av" style="width:${size}px;height:${size}px"><img src="${url}" alt="" onerror="this.remove()" /><em>${initial}</em></span>`;
  }
  return `<span class="pk-win-av" style="width:${size}px;height:${size}px"><em>${initial}</em></span>`;
}

function matchHandKey(handName) {
  if (!handName) return '';
  const low = handName.toLowerCase();
  if (low.includes('escalera real')) return 'escalera real';
  if (low.includes('escalera de color')) return 'escalera de color';
  if (low.includes('póker') || low.includes('poker')) return 'póker';
  if (low.includes('full')) return 'full';
  if (low.includes('color')) return 'color';
  if (low.includes('escalera')) return 'escalera';
  if (low.includes('trío') || low.includes('trio')) return 'trío';
  if (low.includes('doble pareja')) return 'doble pareja';
  if (low.includes('pareja')) return 'pareja';
  if (low.includes('carta alta')) return 'carta alta';
  return '';
}

export function mountPokerView({ container, socket, user, navigate }) {
  let state = null;
  let raiseDraft = null;
  let prevBoardLen = 0;
  let prevPhase = null;
  let timerId = null;
  let seatEls = [];
  let showdownBannerTimer = null;
  let showBanner = false;
  let toastErr = '';
  let toastErrTimer = null;

  container.innerHTML = `
    <div class="casino-stage pk-stage noir-3d-stage">
      <div class="noir-3d-mount" id="pkStage3d"></div>

      <div class="noir-overlay-layer" id="pkOverlay">
        <div class="noir-pot-float hidden" id="pkPotFloat"></div>
        <div id="pkSeats"></div>
      </div>

      <!-- Barra superior limpia con jerarquía de jugadas -->
      <div class="pk-rank-bar" id="pkRankBar"></div>

      <!-- Timer discreto arriba a la derecha cuando hay turno activo -->
      <span class="casino-timer pk-corner-timer hidden" id="pkTimer"></span>

      <!-- Cartas 2D en la esquina inferior izquierda -->
      <div class="cas-2d-hand hidden" id="pkMyCards2d"></div>

      <!-- Banner central de ganador y desglose de dinero/ELO -->
      <div class="pk-showdown-banner hidden" id="pkShowdownBanner"></div>

      <!-- Aviso flotante de error -->
      <div class="cas-inline-err hidden" id="pkErr"></div>

      <!-- Dock inferior amigable -->
      <div class="casino-dock pk-dock noir-dock" id="pkDock"></div>
    </div>
  `;

  const stageMount = container.querySelector('#pkStage3d');
  const potFloatEl = container.querySelector('#pkPotFloat');
  const seatsEl = container.querySelector('#pkSeats');
  const rankBarEl = container.querySelector('#pkRankBar');
  const myCards2dEl = container.querySelector('#pkMyCards2d');
  const bannerEl = container.querySelector('#pkShowdownBanner');
  const errEl = container.querySelector('#pkErr');

  function showErr(msg) {
    toastErr = msg || '';
    if (!toastErr) {
      errEl.classList.add('hidden');
      return;
    }
    errEl.textContent = toastErr;
    errEl.classList.remove('hidden');
    clearTimeout(toastErrTimer);
    toastErrTimer = setTimeout(() => errEl.classList.add('hidden'), 3200);
  }

  function mySeatIdx() {
    if (!state) return -1;
    return state.seats.findIndex((s) => s?.userId === user.id);
  }

  const stage3d = createNoirStage3D(stageMount, {
    mode: 'poker',
    onProject(proj) {
      if (state) {
        const showPot = state.pot > 0 && proj.pot.visible;
        potFloatEl.classList.toggle('hidden', !showPot);
        if (showPot) {
          potFloatEl.style.transform = `translate(-50%, -50%) translate(${proj.pot.x}px, ${proj.pot.y}px)`;
        }
      }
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

  function renderRankBar() {
    const activeKey = matchHandKey(state?.myHandName || '');
    rankBarEl.innerHTML = HAND_ORDER
      .map((item, idx) => {
        const isLit = activeKey && activeKey === item.key;
        return `<span class="pk-rb-item ${isLit ? 'active' : ''}">${item.label}</span>${idx < HAND_ORDER.length - 1 ? '<span class="pk-rb-sep">&gt;</span>' : ''}`;
      })
      .join('');
  }

  function renderMyCards2D() {
    const me = mySeatIdx();
    const s = me >= 0 ? state?.seats[me] : null;
    const hasBoard = Boolean(state?.board?.length);
    const hasMine = Boolean(s && s.cards?.length && s.cards[0] !== null);
    if (!hasMine && !hasBoard) {
      myCards2dEl.classList.add('hidden');
      return;
    }

    const revealedOpps = (state?.seats || []).filter(
      (o, idx) => o && idx !== me && o.inHand && !o.folded && o.cards?.length && o.cards[0] !== null
    );

    const oppsHtml = revealedOpps.length
      ? `<div class="cas-2d-opps">
           ${revealedOpps.map((o) => `
             <div class="cas-2d-opp">
               <div class="cas-2d-label">${escapeHtml(o.username)}${o.handName ? ` · ${escapeHtml(o.handName)}` : ''}</div>
               <div class="cas-2d-cards">${o.cards.map((c) => (c ? renderCard(c, { small: true }) : '')).join('')}</div>
             </div>
           `).join('')}
         </div>`
      : '';

    const boardHtml = hasBoard
      ? `<div class="cas-2d-board">
           <div class="cas-2d-label">Mesa</div>
           <div class="cas-2d-cards">${state.board.map((c) => renderCard(c, { small: true })).join('')}</div>
         </div>`
      : '';

    const label = state.myHandName || (s?.folded ? 'Retirado' : 'Tus cartas');
    const mineHtml = hasMine
      ? `<div class="cas-2d-group">
           <div class="cas-2d-label ${state.myHandName ? 'lit' : ''} ${s.folded ? 'folded' : ''}">${escapeHtml(label)}</div>
           <div class="cas-2d-cards">${s.cards.map((c) => (c ? renderCard(c, { small: false }) : '')).join('')}</div>
         </div>`
      : '';

    myCards2dEl.classList.remove('hidden');
    myCards2dEl.innerHTML = `${oppsHtml}${boardHtml}${mineHtml}`;
  }

  function renderShowdownBanner() {
    if (!showBanner || !state?.winnersInfo?.length) {
      bannerEl.classList.add('hidden');
      return;
    }
    const w = state.winnersInfo[0];
    const rows = state.roundSummary || [];
    bannerEl.classList.remove('hidden');
    bannerEl.innerHTML = `
      <div class="pk-sb-head">
        ${renderAvatar(w, 46)}
        <div>
          <div class="pk-sb-title"><strong>${escapeHtml(w.username)}</strong> ha ganado con <span>${escapeHtml(w.handName)}</span></div>
          <small>Bote: ${w.amount} €</small>
        </div>
      </div>
      ${rows.length
        ? `<div class="pk-sb-rows">
             ${rows.map((r) => `
               <div class="pk-sb-row ${r.won ? 'win' : r.netEuro < 0 ? 'loss' : ''}">
                 <span class="pk-sb-name">${escapeHtml(r.username)}</span>
                 <span class="pk-sb-hand">${escapeHtml(r.handName || '')}</span>
                 <span class="pk-sb-euro">${r.netEuro >= 0 ? '+' : ''}${r.netEuro} €${r.tax ? ` <em class="fp-tax">(-${r.tax}€)</em>` : r.cashback ? ` <em class="fp-cb">(+${r.cashback}€)</em>` : ''}</span>
                 <span class="pk-sb-elo">${r.eloDelta >= 0 ? '+' : ''}${r.eloDelta} ELO</span>
               </div>
             `).join('')}
           </div>`
        : ''}
    `;
  }

  function updateDealerMood(next, dealtBoard) {
    const prev = prevPhase;
    prevPhase = next.phase;

    if (next.phase === 'showdown') {
      stage3d.setMood('happy', 3200);
      return;
    }
    if (next.phase === 'waiting') {
      stage3d.setMood('smirk');
      return;
    }
    const anyAllIn = next.seats.some((s) => s?.lastAction && /all-in/i.test(s.lastAction));
    if (dealtBoard) stage3d.setMood('dealing', 950);
    else if (anyAllIn && prev === next.phase) stage3d.setMood('shock', 1800);
    else if (next.turnIdx === mySeatIdx()) stage3d.setMood('smirk');
    else stage3d.setMood('thinking');
  }

  function renderProjectedUI() {
    const pm = PHASE_META[state.phase] || { label: '', hint: '' };
    potFloatEl.innerHTML = `<span class="noir-pot-phase">${pm.label}</span><strong>BOTE ${state.pot} €</strong>`;

    const me = mySeatIdx();
    const amSeated = me !== -1;

    seatsEl.innerHTML = state.seats
      .map((s, idx) => {
        if (!s) {
          // Una vez sentado, NO mostrar botones "+ Unirse" en los demás asientos
          if (amSeated) return `<div class="noir-seat-anchor empty" data-seat-anchor="${idx}"></div>`;
          return `
            <div class="noir-seat-anchor empty" data-seat-anchor="${idx}">
              <button class="noir-join-btn" data-join="${idx}">
                <span>+ Unirse</span>
                <small>Usar saldo</small>
              </button>
            </div>
          `;
        }

        const isMe = idx === me;
        const isTurn = state.turnIdx === idx && state.phase !== 'showdown' && state.phase !== 'waiting';
        const isD = state.dealerIdx === idx;
        const hasAmt = s.lastAction && /€/.test(s.lastAction);
        const badge = s.handName
          ? `<span class="noir-badge hand">${escapeHtml(s.handName)}</span>`
          : s.lastAction
            ? `<span class="noir-badge act">${escapeHtml(s.lastAction)}${!hasAmt && s.streetBet > 0 ? ` ${s.streetBet} €` : ''}</span>`
            : s.streetBet > 0
              ? `<span class="noir-badge blind">${s.streetBet} €</span>`
              : '';

        const sb = s.streakBadge
          ? `<span class="fp-streak ${s.streakBadge.kind}">${escapeHtml(s.streakBadge.label)}</span>`
          : '';

        return `
          <div class="noir-seat-anchor filled ${isMe ? 'me' : ''} ${isTurn ? 'turn' : ''} ${s.folded ? 'folded' : ''}" data-seat-anchor="${idx}">
            <div class="noir-tag">
              <strong>${escapeHtml(s.username)}${isD ? ' <em class="noir-d">D</em>' : ''}</strong>
              <span>${s.chips} €</span>
              ${sb}
            </div>
            ${badge}
          </div>
        `;
      })
      .join('');

    seatEls = Array.from(seatsEl.querySelectorAll('[data-seat-anchor]'));
    seatsEl.querySelectorAll('[data-join]').forEach((b) => {
      b.onclick = () => {
        sounds.chip();
        socket.emit('pk:join', { seatIdx: Number(b.dataset.join) }, (res) => {
          if (res?.error) showErr(res.error);
        });
      };
    });
  }

  function renderDock() {
    const dock = container.querySelector('#pkDock');
    const idx = mySeatIdx();
    const pm = PHASE_META[state.phase] || { label: '', hint: '' };

    if (idx === -1) {
      dock.innerHTML = `
        <span class="pk-phase-chip">${pm.label}</span>
        <span class="casino-dock-hint">Pulsa <strong>+ Unirse</strong> en un asiento libre para entrar con tu saldo del casino.</span>
        <button class="cbtn ghost" id="pkToLobby">Lobby</button>
      `;
      dock.querySelector('#pkToLobby').onclick = () => navigate('casino');
      return;
    }

    const s = state.seats[idx];
    const inActiveHand = s.inHand && !s.folded && state.phase !== 'waiting' && state.phase !== 'showdown';

    if (s.chips < 20 && !s.inHand) {
      dock.innerHTML = `
        <span class="casino-dock-hint">Te quedaste sin saldo suficiente para jugar.</span>
        <button class="cbtn primary" id="pkGoLoan">Pedir préstamo en Casino</button>
        <button class="cbtn ghost" id="pkLeave">Levantarse</button>
      `;
      dock.querySelector('#pkGoLoan').onclick = () => navigate('casino');
      dock.querySelector('#pkLeave').onclick = () => socket.emit('pk:leave');
      return;
    }

    if (state.turnIdx === idx && state.phase !== 'waiting' && state.phase !== 'showdown') {
      const toCall = Math.max(0, state.currentBet - s.streetBet);
      const capRem = Number.isFinite(s.maxTotalBet) ? Math.max(0, s.maxTotalBet - s.totalBet) : s.chips;
      const maxTotal = s.streetBet + Math.min(s.chips, capRem);
      const minTotal = Math.min(maxTotal, state.currentBet + state.minRaise);
      const canRaise = maxTotal > state.currentBet;

      if (raiseDraft === null || raiseDraft < minTotal || raiseDraft > maxTotal) {
        raiseDraft = minTotal;
      }

      const halfPot = Math.min(maxTotal, Math.max(minTotal, Math.round((state.currentBet + state.pot * 0.5) / 10) * 10));
      const fullPot = Math.min(maxTotal, Math.max(minTotal, state.currentBet + state.pot));

      const raiseLabel = () => (raiseDraft >= maxTotal
        ? `All-in (${maxTotal} €)`
        : state.currentBet === 0
          ? `Apostar ${raiseDraft} €`
          : `Subir a ${raiseDraft} €`);

      dock.innerHTML = `
        <div class="pk-actions-wrap">
          <div class="pk-helper-bar">
            <span class="pk-phase-chip">${pm.label}</span>
            <span>${toCall === 0 ? 'Es tu turno · puedes pasar gratis o apostar' : `Es tu turno · <strong>${toCall} €</strong> para seguir`}</span>
          </div>
          <div class="casino-actions">
            ${toCall === 0
              ? `<button class="cbtn with-sub" id="pkCheck"><span>Pasar</span><small>Gratis</small></button>`
              : `<button class="cbtn with-sub" id="pkCall"><span>${s.chips <= toCall ? `All-in ${s.chips} €` : `Igualar ${toCall} €`}</span><small>Seguir</small></button>`}
            ${canRaise
              ? `<button class="cbtn primary with-sub" id="pkRaise"><span id="pkRaiseTxt">${raiseLabel()}</span><small>Subir apuesta</small></button>`
              : ''}
            <button class="cbtn danger-soft with-sub" id="pkFold"><span>Retirarse</span><small>Abandonar mano</small></button>
          </div>
          ${canRaise && maxTotal > minTotal
            ? `<div class="pk-raise-bar">
                 <input type="range" id="pkSlider" min="${minTotal}" max="${maxTotal}" step="10" value="${raiseDraft}" />
                 <button class="pchip-btn" id="pkHalf">½ Bote</button>
                 <button class="pchip-btn" id="pkFull">Bote</button>
                 <button class="pchip-btn" id="pkAllIn">Todo</button>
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
          const lbl = dock.querySelector('#pkRaiseTxt');
          if (lbl) lbl.textContent = raiseLabel();
        };
        dock.querySelector('#pkHalf').onclick = () => { raiseDraft = halfPot; renderDock(); };
        dock.querySelector('#pkFull').onclick = () => { raiseDraft = fullPot; renderDock(); };
        dock.querySelector('#pkAllIn').onclick = () => { raiseDraft = maxTotal; renderDock(); };
      }
      return;
    }

    const statusMsg = state.phase === 'waiting'
      ? (state.message || 'Esperando a al menos 2 jugadores...')
      : state.message || pm.hint;

    dock.innerHTML = `
      <span class="pk-phase-chip">${pm.label}</span>
      <span class="casino-dock-hint"><strong>${s.chips} €</strong> · ${escapeHtml(statusMsg)}</span>
      ${!inActiveHand && !s.leaving
        ? `<button class="cbtn ghost" id="pkLeave">Levantarse</button>`
        : ''}
    `;
    const lv = dock.querySelector('#pkLeave');
    if (lv) lv.onclick = () => socket.emit('pk:leave', null, (res) => { if (res?.error) showErr(res.error); });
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

    const enteredShowdown = next.phase === 'showdown' && prevPhase !== 'showdown' && next.winnersInfo?.length;
    state = next;

    if (enteredShowdown) {
      showBanner = true;
      clearTimeout(showdownBannerTimer);
      showdownBannerTimer = setTimeout(() => {
        showBanner = false;
        renderShowdownBanner();
      }, 3600);
    } else if (next.phase !== 'showdown') {
      showBanner = false;
    }

    updateDealerMood(next, dealtBoard);
    stage3d.syncPokerState(next, mySeatIdx(), dealtBoard);
    renderRankBar();
    renderMyCards2D();
    renderShowdownBanner();
    renderProjectedUI();
    prevBoardLen = next.board.length;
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
      clearTimeout(showdownBannerTimer);
      clearTimeout(toastErrTimer);
      stage3d.destroy();
      socket.off('pk:state', onState);
      socket.emit('pk:unwatch');
    },
  };
}
