import { renderHand, renderCard, renderChipStack } from '../components/cardsView.js';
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

const HAND_RANKINGS_GUIDE = [
  { rank: 1, name: 'Escalera real', desc: '10, J, Q, K y A del mismo palo. ¡Imbatible!', cards: [{ r: 'T', s: 's' }, { r: 'J', s: 's' }, { r: 'Q', s: 's' }, { r: 'K', s: 's' }, { r: 'A', s: 's' }] },
  { rank: 2, name: 'Escalera de color', desc: '5 cartas seguidas del mismo palo.', cards: [{ r: '5', s: 'h' }, { r: '6', s: 'h' }, { r: '7', s: 'h' }, { r: '8', s: 'h' }, { r: '9', s: 'h' }] },
  { rank: 3, name: 'Póker', desc: '4 cartas del mismo número/letra.', cards: [{ r: 'K', s: 's' }, { r: 'K', s: 'h' }, { r: 'K', s: 'd' }, { r: 'K', s: 'c' }, { r: '3', s: 's' }] },
  { rank: 4, name: 'Full house', desc: 'Un trío + una pareja a la vez.', cards: [{ r: 'Q', s: 's' }, { r: 'Q', s: 'h' }, { r: 'Q', s: 'd' }, { r: '7', s: 'c' }, { r: '7', s: 's' }] },
  { rank: 5, name: 'Color', desc: '5 cartas cualesquiera del mismo palo.', cards: [{ r: '2', s: 'd' }, { r: '5', s: 'd' }, { r: '8', s: 'd' }, { r: 'J', s: 'd' }, { r: 'K', s: 'd' }] },
  { rank: 6, name: 'Escalera', desc: '5 cartas seguidas de distintos palos (el As vale como 1 en A-2-3-4-5).', cards: [{ r: '4', s: 's' }, { r: '5', s: 'c' }, { r: '6', s: 'h' }, { r: '7', s: 'd' }, { r: '8', s: 's' }] },
  { rank: 7, name: 'Trío', desc: '3 cartas del mismo número/letra.', cards: [{ r: '9', s: 's' }, { r: '9', s: 'h' }, { r: '9', s: 'd' }, { r: 'Q', s: 'c' }, { r: '2', s: 's' }] },
  { rank: 8, name: 'Doble pareja', desc: 'Dos parejas diferentes.', cards: [{ r: 'J', s: 's' }, { r: 'J', s: 'd' }, { r: '4', s: 'h' }, { r: '4', s: 'c' }, { r: 'A', s: 's' }] },
  { rank: 9, name: 'Pareja', desc: '2 cartas iguales.', cards: [{ r: 'A', s: 'h' }, { r: 'A', s: 'c' }, { r: '8', s: 's' }, { r: '5', s: 'd' }, { r: '2', s: 'h' }] },
  { rank: 10, name: 'Carta alta', desc: 'Si no tienes nada, gana quien tenga la carta más alta.', cards: [{ r: 'A', s: 's' }, { r: 'J', s: 'h' }, { r: '9', s: 'd' }, { r: '6', s: 'c' }, { r: '3', s: 's' }] },
];

const SUIT_GUIDE = [
  { s: 's', name: 'Picas', color: 'blk' },
  { s: 'h', name: 'Corazones', color: 'red' },
  { s: 'd', name: 'Diamantes', color: 'red' },
  { s: 'c', name: 'Tréboles', color: 'blk' },
];

const RANK_ORDER = [
  { r: '2', label: '2' }, { r: '3', label: '3' }, { r: '4', label: '4' },
  { r: '5', label: '5' }, { r: '6', label: '6' }, { r: '7', label: '7' },
  { r: '8', label: '8' }, { r: '9', label: '9' }, { r: 'T', label: '10' },
  { r: 'J', label: 'J (Sota)' }, { r: 'Q', label: 'Q (Reina)' }, { r: 'K', label: 'K (Rey)' },
  { r: 'A', label: 'A (As)' },
];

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
  let helpOpen = false;
  let helpTab = 'how'; // how | hands | cards

  container.innerHTML = `
    <div class="casino-stage pk-stage">
      <div class="casino-hud">
        <div class="casino-hud-l">
          <span class="casino-pill-title">Poker Hold'em</span>
          <span class="casino-hud-msg" id="pkMsg">Cargando mesa...</span>
        </div>
        <div class="casino-hud-r">
          <span class="pk-blinds" title="Apuestas obligatorias para empezar cada mano">Ciegas 10 / 20 €</span>
          <span class="casino-timer hidden" id="pkTimer"></span>
          <button class="pk-help-btn" id="pkHelpBtn" title="Cómo jugar y combinaciones">
            <span class="pk-help-ic">${ICONS.helpCircle}</span>
            <span>Ayuda</span>
          </button>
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

      <div class="casino-dock pk-dock" id="pkDock"></div>

      <div class="pk-help-overlay hidden" id="pkHelpOverlay"></div>
    </div>
  `;

  const stageEl = container.querySelector('.casino-stage');
  const crupier = createDealerCharacter(container.querySelector('#pkCrupier'), stageEl);

  container.querySelector('#pkMute').onclick = (e) => {
    e.currentTarget.innerHTML = sounds.toggleMute() ? ICONS.volumeOff : ICONS.volumeOn;
  };

  container.querySelector('#pkHelpBtn').onclick = () => {
    helpOpen = !helpOpen;
    renderHelpModal();
  };

  function onKeyDown(e) {
    if (e.key === 'Escape' && helpOpen) {
      helpOpen = false;
      renderHelpModal();
    }
  }
  window.addEventListener('keydown', onKeyDown);

  function renderHelpModal() {
    const overlay = container.querySelector('#pkHelpOverlay');
    if (!overlay) return;
    overlay.classList.toggle('hidden', !helpOpen);
    if (!helpOpen) return;

    const myHand = (state?.myHandName || '').toLowerCase();

    let bodyHtml = '';
    if (helpTab === 'how') {
      bodyHtml = `
        <div class="pk-guide-section">
          <h4>Objetivo en 1 frase</h4>
          <p>Consigue la <strong>mejor jugada de 5 cartas</strong> juntando tus <strong>2 cartas secretas</strong> con las <strong>5 cartas del centro</strong> (que comparten todos).</p>
        </div>

        <div class="pk-guide-section">
          <h4>Las 4 rondas de una mano</h4>
          <ol class="pk-guide-steps">
            <li><strong>Pre-flop:</strong> solo tienes tus 2 cartas. Empieza la primera apuesta.</li>
            <li><strong>Flop:</strong> salen <strong>3 cartas</strong> al centro.</li>
            <li><strong>Turn:</strong> sale <strong>1 carta más</strong> (4 en total).</li>
            <li><strong>River:</strong> sale la <strong>última carta</strong> (5 en total).</li>
            <li><strong>Showdown:</strong> los que siguen muestran sus cartas y <strong>gana el bote la mejor combinación</strong>.</li>
          </ol>
        </div>

        <div class="pk-guide-section">
          <h4>¿Qué hace cada botón?</h4>
          <div class="pk-guide-grid">
            <div class="pk-guide-chip"><strong>Pasar</strong><span>No pones dinero y sigues jugando (solo si nadie ha apostado).</span></div>
            <div class="pk-guide-chip"><strong>Igualar</strong><span>Pones exactamente lo mismo que la apuesta actual para seguir dentro.</span></div>
            <div class="pk-guide-chip"><strong>Apostar / Subir</strong><span>Pones más dinero que el resto. Si no igualan, te llevas el bote.</span></div>
            <div class="pk-guide-chip"><strong>Retirarse</strong><span>Abandonas esta mano. Pierdes lo ya apostado, pero no arriesgas más.</span></div>
            <div class="pk-guide-chip"><strong>All-in</strong><span>Apuestas todo tu dinero.</span></div>
          </div>
        </div>

        <div class="pk-guide-section">
          <h4>¿Qué son D, SB y BB?</h4>
          <div class="pk-guide-roles">
            <div><span class="pk-role-dot d">D</span> <strong>Repartidor (Dealer):</strong> solo marca el orden de turno (va rotando cada mano).</div>
            <div><span class="pk-role-dot sb">SB</span> <strong>Ciega pequeña (10 €):</strong> apuesta obligatoria inicial del primero a la izquierda de D.</div>
            <div><span class="pk-role-dot bb">BB</span> <strong>Ciega grande (20 €):</strong> apuesta obligatoria doble del siguiente. Hace que siempre haya bote.</div>
          </div>
        </div>
      `;
    } else if (helpTab === 'hands') {
      bodyHtml = `
        <p class="pk-guide-intro">Ordenadas de <strong>la más fuerte (#1)</strong> a <strong>la más débil (#10)</strong>. Si tu mano actual coincide con una, se resalta en azul.</p>
        <div class="pk-hand-list">
          ${HAND_RANKINGS_GUIDE.map((h) => {
            const isMine = myHand && myHand.includes(h.name.toLowerCase());
            return `
              <div class="pk-hand-item ${isMine ? 'mine' : ''}">
                <div class="pk-hand-meta">
                  <span class="pk-hand-num">#${h.rank}</span>
                  <div>
                    <strong>${h.name}${isMine ? ' · TU MANO' : ''}</strong>
                    <small>${h.desc}</small>
                  </div>
                </div>
                <div class="pk-hand-cards">
                  ${h.cards.map((c) => renderCard(c, { small: true })).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="pk-guide-section">
          <h4>Orden de valor (de menor a mayor)</h4>
          <p class="pk-guide-intro">Las cartas valen de izquierda (más baja) a derecha (más alta):</p>
          <div class="pk-rank-strip">
            ${RANK_ORDER.map((x) => `
              <div class="pk-rank-pill">
                <b>${x.r === 'T' ? '10' : x.r}</b>
                <span>${x.label}</span>
              </div>
            `).join('')}
          </div>
          <p class="pk-guide-note"><strong>Truco del As:</strong> es la carta más alta, pero también puede valer como <strong>1</strong> para hacer la escalera más baja (<code>A - 2 - 3 - 4 - 5</code>).</p>
        </div>

        <div class="pk-guide-section">
          <h4>Los 4 palos (valen todos lo mismo)</h4>
          <p class="pk-guide-intro">En Texas Hold'em <strong>ningún palo gana a otro</strong>. Solo importan para hacer <em>Color</em> o <em>Escalera de color</em> (5 del mismo palo).</p>
          <div class="pk-suit-grid">
            ${SUIT_GUIDE.map((x) => `
              <div class="pk-suit-card ${x.color}">
                ${renderCard({ r: 'A', s: x.s }, { small: true })}
                <strong>${x.name}</strong>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    overlay.innerHTML = `
      <div class="pk-help-modal" role="dialog" aria-label="Guía de Poker">
        <div class="pk-help-head">
          <div class="pk-help-title">
            <span class="pk-help-ic">${ICONS.helpCircle}</span>
            <h3>Guía rápida de Poker</h3>
          </div>
          <button type="button" class="ch-icon-btn" id="pkHelpClose" title="Cerrar">${ICONS.x}</button>
        </div>

        <div class="pk-help-tabs">
          <button type="button" class="${helpTab === 'how' ? 'active' : ''}" data-htab="how">¿Cómo se juega?</button>
          <button type="button" class="${helpTab === 'hands' ? 'active' : ''}" data-htab="hands">Combinaciones</button>
          <button type="button" class="${helpTab === 'cards' ? 'active' : ''}" data-htab="cards">Cartas y palos</button>
        </div>

        <div class="pk-help-body">${bodyHtml}</div>
      </div>
    `;

    overlay.onclick = (e) => {
      if (e.target === overlay) {
        helpOpen = false;
        renderHelpModal();
      }
    };
    overlay.querySelector('#pkHelpClose').onclick = () => {
      helpOpen = false;
      renderHelpModal();
    };
    overlay.querySelectorAll('[data-htab]').forEach((b) => {
      b.onclick = () => {
        helpTab = b.dataset.htab;
        renderHelpModal();
      };
    });
  }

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
      preflop: 'PRE-FLOP · Apuesta inicial',
      flop: 'FLOP · 3 cartas en mesa',
      turn: 'TURN · 4ª carta',
      river: 'RIVER · Última carta',
      showdown: 'SHOWDOWN · Se muestran cartas',
    };
    container.querySelector('#pkPhaseTag').textContent = phaseLabels[state.phase] || '';
    container.querySelector('#pkPot').innerHTML = `${renderChipStack(state.pot)}<span>${state.pot} €</span>`;

    const boardEl = container.querySelector('#pkBoard');
    boardEl.innerHTML = state.board.length
      ? renderHand(state.board, { animateFrom: prevBoardLen })
      : '';
    container.querySelector('#pkHandName').textContent = state.myHandName ? `Tu mejor jugada ahora: ${state.myHandName}` : '';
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
              ? `<div class="ov-action-badge blind" title="Ciega pequeña obligatoria">CIEGA PEQ. ${s.streetBet} €</div>`
              : isBB && s.streetBet > 0
                ? `<div class="ov-action-badge blind" title="Ciega grande obligatoria">CIEGA GRANDE ${s.streetBet} €</div>`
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
              ${isD ? '<span class="ov-dealer-btn" title="Repartidor (marca el orden)">D</span>' : ''}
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
      dock.innerHTML = `<span class="casino-dock-hint">Pulsa <strong>Unirse</strong> en un asiento para entrar con <strong>+1000 €</strong>. Si no sabes jugar, pulsa <strong>Ayuda</strong> arriba.</span>`;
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

      const helperMsg = toCall === 0
        ? `Tu turno: puedes <strong>Pasar gratis</strong> para ver la siguiente carta, o <strong>Apostar</strong>.`
        : `Tu turno: pon <strong>${toCall} €</strong> para seguir jugando (Igualar), sube la apuesta o retírate.`;

      const raiseLabel = () => (raiseDraft >= maxTotal
        ? `All-in (${maxTotal} €)`
        : state.currentBet === 0
          ? `Apostar ${raiseDraft} €`
          : `Subir a ${raiseDraft} €`);

      dock.innerHTML = `
        <div class="pk-actions-wrap">
          <div class="pk-helper-bar">${helperMsg}</div>
          <div class="casino-actions">
            ${toCall === 0
              ? `<button class="cbtn with-sub" id="pkCheck"><span>Pasar</span><small>Gratis</small></button>`
              : `<button class="cbtn with-sub" id="pkCall"><span>${s.chips <= toCall ? `All-in ${s.chips} €` : `Igualar ${toCall} €`}</span><small>Seguir en la mano</small></button>`}
            <button class="cbtn danger-soft with-sub" id="pkFold"><span>Retirarse</span><small>No arriesgar más</small></button>
            ${canRaise
              ? `<button class="cbtn primary with-sub" id="pkRaise"><span id="pkRaiseTxt">${raiseLabel()}</span><small>Poner más</small></button>`
              : ''}
          </div>
          ${canRaise && maxTotal > minTotal
            ? `<div class="pk-raise-bar">
                 <input type="range" id="pkSlider" min="${minTotal}" max="${maxTotal}" step="10" value="${raiseDraft}" />
                 <button class="pchip-btn" id="pkHalf">½ Bote</button>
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
          const lbl = dock.querySelector('#pkRaiseTxt');
          if (lbl) lbl.textContent = raiseLabel();
        };
        dock.querySelector('#pkHalf').onclick = () => { raiseDraft = halfPot; renderDock(); };
        dock.querySelector('#pkFull').onclick = () => { raiseDraft = fullPot; renderDock(); };
        dock.querySelector('#pkAllIn').onclick = () => { raiseDraft = maxTotal; renderDock(); };
      }
      return;
    }

    dock.innerHTML = `
      <span class="casino-dock-hint">${s.leaving ? 'Saldrás al terminar la mano.' : state.phase === 'waiting' ? 'Esperando al menos 2 jugadores para empezar...' : 'Esperando tu turno...'}</span>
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
    if (helpOpen && helpTab === 'hands') renderHelpModal();
  }

  socket.on('pk:state', onState);
  socket.emit('pk:watch', null, (res) => {
    if (res?.ok && res.state) onState(res.state);
  });

  timerId = setInterval(updateTimer, 250);

  return {
    destroy() {
      clearInterval(timerId);
      window.removeEventListener('keydown', onKeyDown);
      crupier.destroy();
      socket.off('pk:state', onState);
      socket.emit('pk:unwatch');
    },
  };
}
