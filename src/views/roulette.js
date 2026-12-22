import { renderPokerChipSvg } from '../components/cardsView.js';
import { createNoirStage3D } from '../components/noirStage3d.js';
import { sounds } from '../sounds.js';
import { getNumberColor, resolveRouletteSeed } from '../shared/rouletteSeed.js';

const CHIP_AMOUNTS = [5, 10, 25, 50, 100];
const MAX_SEATS = 5;

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

export function mountRouletteView({ container, socket, user, navigate }) {
  let state = null;
  let account = { balance: 0, debt: 0, elo: 1000 };
  let seatedIdx = -1; // -1 = de pie viendo la mesa 3D; 0..4 = sentado en POV
  let selectedChip = 25;
  let draftBets = [];
  let timerId = null;
  let toastErrTimer = null;
  let lastSeedSeen = null;
  let seatEls = [];

  container.innerHTML = `
    <div class="casino-stage rl-noir-stage noir-3d-stage">
      <div class="noir-3d-mount" id="rlStage3d"></div>

      <div class="noir-overlay-layer" id="rlOverlay">
        <div id="rlSeats"></div>
      </div>

      <!-- Historial discreto arriba (solo visible cuando hay tiradas o estás sentado) -->
      <div class="rl-top-float" id="rlTopFloat">
        <div class="rl-history" id="rlHistory"></div>
        <div class="rl-top-right">
          <span class="rl-seed hidden" id="rlSeed"></span>
          <span class="casino-timer hidden" id="rlTimer"></span>
        </div>
      </div>

      <div class="rl-result-banner hidden" id="rlResult"></div>
      <div class="cas-inline-err hidden" id="rlErr"></div>

      <!-- Dock inferior: aviso si estás de pie, tablero completo si estás sentado -->
      <div class="rl-dock-wrap" id="rlDockWrap"></div>
    </div>
  `;

  const stageMount = container.querySelector('#rlStage3d');
  const seatsEl = container.querySelector('#rlSeats');
  const historyEl = container.querySelector('#rlHistory');
  const seedEl = container.querySelector('#rlSeed');
  const timerEl = container.querySelector('#rlTimer');
  const resultEl = container.querySelector('#rlResult');
  const errEl = container.querySelector('#rlErr');
  const dockWrapEl = container.querySelector('#rlDockWrap');

  function showErr(msg) {
    if (!msg) return;
    errEl.textContent = msg;
    errEl.classList.remove('hidden');
    clearTimeout(toastErrTimer);
    toastErrTimer = setTimeout(() => errEl.classList.add('hidden'), 3200);
  }

  const stage3d = createNoirStage3D(stageMount, {
    mode: 'roulette',
    onProject(proj) {
      for (let i = 0; i < seatEls.length; i++) {
        const el = seatEls[i];
        const p = proj.seats[i];
        if (!el || !p) continue;
        const hideSelf = i === seatedIdx && proj.inPov;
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

  function draftTotal() {
    return draftBets.reduce((s, b) => s + b.amount, 0);
  }

  function betKey(type, value) {
    return `${type}:${Array.isArray(value) ? value.join(',') : String(value)}`;
  }

  function amountOn(type, value) {
    const list = state?.myLocked ? state.myBets || [] : draftBets;
    const key = betKey(type, value);
    return list
      .filter((b) => betKey(b.type, b.value) === key)
      .reduce((s, b) => s + b.amount, 0);
  }

  function addBet(type, value) {
    if (seatedIdx < 0 || !state || state.phase !== 'betting' || state.myLocked) return;
    const maxBet = Number.isFinite(state?.fairPlay?.myMaxBet) ? state.fairPlay.myMaxBet : account.balance;
    if (draftTotal() + selectedChip > maxBet) {
      showErr(`Fair Play: el máximo de esta ronda es ${maxBet} €.`);
      return;
    }
    if (account.balance - draftTotal() < selectedChip) {
      showErr('Saldo insuficiente para esa ficha.');
      return;
    }
    sounds.chip();
    const normVal = type === 'corner'
      ? (Array.isArray(value) ? value : String(value).split(',')).map(Number).sort((a, b) => a - b)
      : value;
    const key = betKey(type, normVal);
    const existing = draftBets.find((b) => betKey(b.type, b.value) === key);
    if (existing) existing.amount += selectedChip;
    else draftBets.push({ type, value: normVal, amount: selectedChip });
    renderDock();
  }

  function renderChipTag(amt) {
    return amt > 0 ? `<span class="rl-bet-chip">${amt}</span>` : '';
  }

  function renderSeats() {
    const players = state?.players || [];
    const amSeated = seatedIdx >= 0;
    const html = [];

    for (let idx = 0; idx < MAX_SEATS; idx++) {
      // Asignar jugadores remotos a los asientos que no ocupa el usuario
      const p = idx === seatedIdx
        ? players.find((x) => x.userId === user.id)
        : players.filter((x) => x.userId !== user.id)[idx > seatedIdx && amSeated ? idx - 1 : idx];

      if (!p) {
        if (amSeated) {
          html.push(`<div class="noir-seat-anchor empty" data-seat-anchor="${idx}"></div>`);
        } else {
          html.push(`
            <div class="noir-seat-anchor empty" data-seat-anchor="${idx}">
              <button class="noir-join-btn" data-join="${idx}">
                <span>+ Unirse</span>
                <small>Usar saldo</small>
              </button>
            </div>
          `);
        }
        continue;
      }

      const badge = p.locked
        ? `<span class="noir-badge blind">${p.totalBet} €</span>`
        : `<span class="noir-badge act">${state?.phase === 'spinning' ? 'Girando...' : 'Apostando...'}</span>`;

      const sb = p.streakBadge
        ? `<span class="fp-streak ${p.streakBadge.kind}">${escapeHtml(p.streakBadge.label)}</span>`
        : '';

      html.push(`
        <div class="noir-seat-anchor filled ${idx === seatedIdx ? 'me' : ''}" data-seat-anchor="${idx}">
          <div class="noir-tag">
            <strong>${escapeHtml(p.username)}</strong>
            ${sb}
          </div>
          ${badge}
        </div>
      `);
    }

    seatsEl.innerHTML = html.join('');
    seatEls = Array.from(seatsEl.querySelectorAll('[data-seat-anchor]'));
    seatsEl.querySelectorAll('[data-join]').forEach((b) => {
      b.onclick = () => {
        sounds.chip();
        seatedIdx = Number(b.dataset.join);
        stage3d.setSeatedSeat(seatedIdx);
        renderSeats();
        renderDock();
      };
    });
  }

  function renderBoardHtml() {
    const rows = [];
    for (let r = 3; r >= 1; r--) {
      const cells = [];
      for (let c = 0; c < 12; c++) {
        const num = c * 3 + r;
        const col = getNumberColor(num);
        const amt = amountOn('number', num);
        const isWin = state?.phase === 'payout' && state.winningNumber === num;
        cells.push(
          `<button class="rl-cell ${col} ${isWin ? 'winner' : ''}" data-btype="number" data-bval="${num}">
             <span>${num}</span>${renderChipTag(amt)}
           </button>`
        );
      }
      rows.push(`<div class="rl-grid-row">${cells.join('')}</div>`);
    }
    const zeroAmt = amountOn('number', 0);
    const zeroWin = state?.phase === 'payout' && state.winningNumber === 0;

    // Bloques de 4 (Corners 2×2, paga 8:1)
    const corners = [];
    for (let r = 1; r <= 2; r++) {
      for (let c = 0; c < 11; c++) {
        const quad = [c * 3 + r, c * 3 + r + 1, (c + 1) * 3 + r, (c + 1) * 3 + r + 1];
        const amt = amountOn('corner', quad);
        corners.push(
          `<button class="rl-corner-btn ${amt > 0 ? 'has' : ''}" data-btype="corner" data-bval="${quad.join(',')}" title="Bloque ${quad.join('-')} (8:1)">
             ${amt > 0 ? amt : '+'}
           </button>`
        );
      }
    }

    return `
      <div class="rl-table">
        <button class="rl-cell green rl-zero ${zeroWin ? 'winner' : ''}" data-btype="number" data-bval="0">
          <span>0</span>${renderChipTag(zeroAmt)}
        </button>
        <div class="rl-grid">${rows.join('')}</div>
      </div>
      <div class="rl-corners-row">
        <small>Bloques de 4 (8:1):</small>
        <div class="rl-corners-grid">${corners.join('')}</div>
      </div>
      <div class="rl-outside">
        <button class="rl-out" data-btype="dozen" data-bval="1">1–12 ${renderChipTag(amountOn('dozen', 1))}</button>
        <button class="rl-out" data-btype="dozen" data-bval="2">13–24 ${renderChipTag(amountOn('dozen', 2))}</button>
        <button class="rl-out" data-btype="dozen" data-bval="3">25–36 ${renderChipTag(amountOn('dozen', 3))}</button>
      </div>
      <div class="rl-outside six">
        <button class="rl-out" data-btype="half" data-bval="low">1–18 ${renderChipTag(amountOn('half', 'low'))}</button>
        <button class="rl-out" data-btype="parity" data-bval="even">Par ${renderChipTag(amountOn('parity', 'even'))}</button>
        <button class="rl-out red-btn" data-btype="color" data-bval="red">Rojo ${renderChipTag(amountOn('color', 'red'))}</button>
        <button class="rl-out blk-btn" data-btype="color" data-bval="black">Negro ${renderChipTag(amountOn('color', 'black'))}</button>
        <button class="rl-out" data-btype="parity" data-bval="odd">Impar ${renderChipTag(amountOn('parity', 'odd'))}</button>
        <button class="rl-out" data-btype="half" data-bval="high">19–36 ${renderChipTag(amountOn('half', 'high'))}</button>
      </div>
    `;
  }

  function renderDock() {
    if (seatedIdx < 0) {
      dockWrapEl.innerHTML = `
        <div class="casino-dock noir-dock">
          <span class="casino-dock-hint">Pulsa <strong>+ Unirse</strong> en cualquier asiento de la mesa 3D para sentarte con tu saldo (${account.balance} €).</span>
          <button class="cbtn ghost" id="rlToLobby">Lobby</button>
        </div>
      `;
      dockWrapEl.querySelector('#rlToLobby').onclick = () => navigate('casino');
      return;
    }

    const phase = state?.phase || 'betting';
    const locked = Boolean(state?.myLocked);
    const total = draftTotal();
    const canLeave = phase === 'betting' && !locked;

    let controlsHtml = '';
    if (account.balance < 5 && !locked && phase === 'betting') {
      controlsHtml = `
        <span class="casino-dock-hint">Sin saldo suficiente para apostar.</span>
        <div class="casino-actions">
          <button class="cbtn primary" id="rlGoLoan">Pedir préstamo</button>
          <button class="cbtn ghost" id="rlLeave">Levantarse</button>
        </div>
      `;
    } else if (phase === 'betting' && !locked) {
      const fp = state?.fairPlay;
      const maxBet = Number.isFinite(fp?.myMaxBet) ? fp.myMaxBet : account.balance;
      const capLabel = fp?.canAllIn
        ? (fp.loanAllInAvailable ? 'All-in préstamo' : 'All-in bajo saldo')
        : `Máx. ${maxBet} €`;
      controlsHtml = `
        <div class="bj-chips">
          ${CHIP_AMOUNTS.map((amt) => `
            <button class="casino-chip-btn ${selectedChip === amt ? 'sel' : ''}" data-pick="${amt}" title="Ficha de ${amt} €">
              ${renderPokerChipSvg(amt)}
            </button>
          `).join('')}
          <button class="pchip-btn ghost" id="rlClear">Limpiar</button>
        </div>
        <div class="casino-actions">
          <span class="fp-cap-chip ${fp?.canAllIn ? 'allin' : ''}">${capLabel}</span>
          <span class="rl-bal-inline">${account.balance} €</span>
          <button class="cbtn primary" id="rlConfirm" ${total < 5 ? 'disabled' : ''}>Apostar ${total} €</button>
          <button class="cbtn ghost" id="rlLeave">Levantarse</button>
        </div>
      `;
    } else if (phase === 'betting' && locked) {
      controlsHtml = `
        <span class="casino-dock-hint">Apuesta confirmada: <strong>${state.myTotalBet} €</strong></span>
        <button class="cbtn primary" id="rlSpinNow">Girar ahora</button>
      `;
    } else {
      controlsHtml = `<span class="casino-dock-hint">${escapeHtml(state?.message || 'Girando...')}</span>`;
    }

    dockWrapEl.innerHTML = `
      <div class="rl-board-dock">
        <div class="rl-board">${renderBoardHtml()}</div>
        <div class="rl-controls">${controlsHtml}</div>
      </div>
    `;

    dockWrapEl.querySelectorAll('[data-btype]').forEach((btn) => {
      btn.onclick = () => addBet(btn.dataset.btype, btn.dataset.bval);
    });
    dockWrapEl.querySelectorAll('[data-pick]').forEach((b) => {
      b.onclick = () => { selectedChip = Number(b.dataset.pick); renderDock(); };
    });
    dockWrapEl.querySelector('#rlClear')?.addEventListener('click', () => {
      draftBets = [];
      renderDock();
    });
    dockWrapEl.querySelector('#rlConfirm')?.addEventListener('click', () => {
      if (!draftBets.length) return;
      socket.emit('rl:bet', { bets: draftBets.slice() }, (res) => {
        if (res?.ok) {
          draftBets = [];
          if (Number.isFinite(res.balance)) account.balance = res.balance;
          sounds.chip();
          renderDock();
        } else {
          showErr(res?.error || 'No se pudo apostar.');
        }
      });
    });
    dockWrapEl.querySelector('#rlSpinNow')?.addEventListener('click', () => {
      socket.emit('rl:spinNow', null, (res) => { if (res?.error) showErr(res.error); });
    });
    dockWrapEl.querySelector('#rlGoLoan')?.addEventListener('click', () => navigate('casino'));
    const leaveBtn = dockWrapEl.querySelector('#rlLeave');
    if (leaveBtn && canLeave) {
      leaveBtn.onclick = () => {
        seatedIdx = -1;
        draftBets = [];
        stage3d.setSeatedSeat(-1);
        renderSeats();
        renderDock();
      };
    }
  }

  function renderTopAndResult() {
    const hist = state?.history || [];
    historyEl.innerHTML = hist
      .map((h) => `<span class="rl-hist-dot ${h.color}" title="Semilla #${h.seed}">${h.num}</span>`)
      .join('');

    if (state?.seed) {
      seedEl.classList.remove('hidden');
      seedEl.textContent = `Semilla #${state.seed}`;
    } else {
      seedEl.classList.add('hidden');
    }

    if (state?.phase === 'payout' && state.winningNumber !== null) {
      const colLabel = state.winningColor === 'red' ? 'Rojo' : state.winningColor === 'black' ? 'Negro' : 'Verde';
      const rows = state.results || [];
      resultEl.classList.remove('hidden');
      resultEl.innerHTML = `
        <div class="rl-res-head">
          <span class="rl-res-num ${state.winningColor}">${state.winningNumber}</span>
          <div>
            <strong>Ha salido el ${state.winningNumber} ${colLabel}</strong>
            <small>Semilla #${state.seed}</small>
          </div>
        </div>
        ${rows.length
          ? `<div class="pk-sb-rows">
               ${rows.map((r) => `
                 <div class="pk-sb-row ${r.won ? 'win' : r.netEuro < 0 ? 'loss' : ''}">
                   <span class="pk-sb-name">${escapeHtml(r.username)}</span>
                   <span class="pk-sb-euro">${r.netEuro >= 0 ? '+' : ''}${r.netEuro} €${r.tax ? ` <em class="fp-tax">(-${r.tax}€)</em>` : r.cashback ? ` <em class="fp-cb">(+${r.cashback}€)</em>` : ''}</span>
                   <span class="pk-sb-elo">${r.eloDelta >= 0 ? '+' : ''}${r.eloDelta} ELO</span>
                 </div>
               `).join('')}
             </div>`
          : ''}
      `;
    } else {
      resultEl.classList.add('hidden');
    }
  }

  function updateTimer() {
    if (!state?.deadline) {
      timerEl.classList.add('hidden');
      return;
    }
    const left = Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000));
    timerEl.classList.remove('hidden');
    timerEl.textContent = `${left}s`;
    timerEl.classList.toggle('low', left <= 4);
  }

  function onState(next) {
    state = next;

    if (next.phase === 'spinning' && next.seed && next.seed !== lastSeedSeen) {
      lastSeedSeen = next.seed;
      const resolved = resolveRouletteSeed(next.seed);
      // Usar reloj local menos elapsed del servidor (evita desfase de reloj entre PCs!)
      const elapsed = Math.max(0, Math.min(resolved.durationMs, Number(next.spinElapsedMs) || 0));
      stage3d.setRouletteSpin({ ...resolved, startedAt: Date.now() - elapsed });
      stage3d.setMood('dealing', 1200);
    }

    if (next.phase === 'payout') {
      const mine = (next.results || []).find((r) => r.userId === user.id);
      if (mine && Number.isFinite(mine.balance)) account.balance = mine.balance;
      stage3d.setMood(mine?.won ? 'jackpot' : 'smirk', 3000);
    }

    if (next.phase === 'betting') {
      lastSeedSeen = null;
      stage3d.setRouletteSpin(null);
      stage3d.setMood('smirk');
    }

    // Sincronizar avatares de otros jugadores en la mesa 3D
    const seatArr = Array(MAX_SEATS).fill(null);
    const others = (next.players || []).filter((x) => x.userId !== user.id);
    let oi = 0;
    for (let i = 0; i < MAX_SEATS; i++) {
      if (i === seatedIdx) continue;
      if (oi < others.length) seatArr[i] = others[oi++];
    }
    stage3d.syncRoulettePlayers(seatArr, seatedIdx);

    renderTopAndResult();
    renderSeats();
    renderDock();
    updateTimer();
  }

  socket.on('rl:state', onState);
  socket.emit('casino:get', null, (res) => {
    if (res?.ok && res.account) {
      account = res.account;
      renderDock();
    }
  });
  socket.emit('rl:watch', null, (res) => {
    if (res?.ok && res.state) onState(res.state);
  });

  timerId = setInterval(updateTimer, 250);

  return {
    destroy() {
      clearInterval(timerId);
      clearTimeout(toastErrTimer);
      stage3d.destroy();
      socket.off('rl:state', onState);
      socket.emit('rl:unwatch');
    },
  };
}
