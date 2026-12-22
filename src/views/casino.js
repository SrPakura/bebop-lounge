import { createNoirStage3D } from '../components/noirStage3d.js';
import { sounds } from '../sounds.js';

const LOBBY_GAMES = [
  { id: 'blackjack', title: 'Blackjack', sub: '21 · Banca' },
  { id: 'poker', title: 'Poker', sub: "Hold'em" },
  { id: 'roulette', title: 'Ruleta', sub: 'Europea' },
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

function renderAvatarRow(u) {
  const initial = escapeHtml((u?.username || '?')[0].toUpperCase());
  const name = escapeHtml(u?.username || '');
  const av = u?.avatar && u?.id && !String(u.id).startsWith('guest_')
    ? `<img src="https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64" alt="" onerror="this.remove()" /><em>${initial}</em>`
    : `<em>${initial}</em>`;
  return `
    <div class="cas3d-user-row" title="${name}">
      <span class="cas-mini-av">${av}</span>
      <span class="cas3d-user-name">${name}</span>
    </div>
  `;
}

export function mountCasinoView({ container, socket, navigate }) {
  let account = { balance: 0, debt: 0, elo: 1000, loansTaken: 0 };
  let presence = { blackjack: [], poker: [], roulette: [] };
  let seatEls = [];
  let toastTimer = null;

  container.innerHTML = `
    <div class="casino-stage noir-3d-stage">
      <div class="noir-3d-mount" id="casStage3d"></div>

      <div class="noir-overlay-layer" id="casOverlay">
        <div id="casSeats"></div>
      </div>

      <div class="cas-inline-err hidden" id="casMsg"></div>

      <div class="casino-dock noir-dock cas3d-dock" id="casDock"></div>
    </div>
  `;

  const stageMount = container.querySelector('#casStage3d');
  const seatsEl = container.querySelector('#casSeats');
  const dockEl = container.querySelector('#casDock');
  const msgEl = container.querySelector('#casMsg');

  function showToast(txt, ok = false) {
    msgEl.textContent = txt;
    msgEl.classList.toggle('ok', ok);
    msgEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => msgEl.classList.add('hidden'), 3200);
  }

  const stage3d = createNoirStage3D(stageMount, {
    mode: 'lobby',
    onProject(proj) {
      for (let i = 0; i < seatEls.length; i++) {
        const el = seatEls[i];
        const p = proj.seats[i];
        if (!el || !p) continue;
        if (!p.visible) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        } else {
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
          el.style.transform = `translate(-50%, 0%) translate(${p.x}px, ${p.y - 26}px)`;
        }
      }
    },
  });

  function renderSeats() {
    seatsEl.innerHTML = LOBBY_GAMES.map((g, idx) => {
      const list = presence[g.id] || [];
      return `
        <div class="noir-seat-anchor cas3d-seat" data-seat-anchor="${idx}">
          <button class="noir-join-btn cas3d-btn" data-open-game="${g.id}">
            <span>${g.title}</span>
            <small>${g.sub}</small>
          </button>
          ${list.length
            ? `<div class="cas3d-user-grid">${list.map(renderAvatarRow).join('')}</div>`
            : `<div class="cas3d-empty">Libre</div>`}
        </div>
      `;
    }).join('');

    seatEls = Array.from(seatsEl.querySelectorAll('[data-seat-anchor]'));
    seatsEl.querySelectorAll('[data-open-game]').forEach((btn) => {
      btn.onclick = () => {
        sounds.chip();
        navigate(btn.dataset.openGame);
      };
    });
  }

  function renderDock() {
    const hasDebt = account.debt > 0;
    const canRepay = hasDebt && account.balance > 0;
    const repayAmt = Math.min(account.balance, account.debt);
    const canTakeLoan = account.balance < 200;
    const pool = Number(account.rescuePool) || 0;

    dockEl.innerHTML = `
      <div class="cas3d-wallet">
        <span class="cas3d-pill"><strong>${account.balance} €</strong> <small>Saldo</small></span>
        <span class="cas3d-pill elo"><strong>${account.elo}</strong> <small>ELO</small></span>
        <span class="cas3d-pill fp-pool" title="Bote alimentado por el impuesto a las rachas ganadoras para pagar reembolsos"><strong>${pool} €</strong> <small>Bote Fair Play</small></span>
        ${account.loanAllInAvailable ? `<span class="cas3d-pill fp-allin"><strong>All-in</strong> <small>Rescate listo</small></span>` : ''}
        ${hasDebt ? `<span class="cas3d-pill debt"><strong>-${account.debt} €</strong> <small>Deuda (-5 ELO/d)</small></span>` : ''}
      </div>
      <div class="casino-actions">
        <button class="cbtn ${canTakeLoan ? 'primary' : ''}" id="casTakeLoan" ${canTakeLoan ? '' : 'disabled'} title="${canTakeLoan ? 'Disponible con saldo < 200 €' : 'Solo disponible si tienes menos de 200 €'}">+ Préstamo 1000 €</button>
        ${hasDebt ? `<button class="cbtn primary" id="casRepayLoan" ${canRepay ? '' : 'disabled'}>Pagar ${repayAmt} €</button>` : ''}
      </div>
      <span class="fp-reset-note">Fair Play activo · Reset de saldo y deudas el día 1 de cada mes</span>
    `;

    dockEl.querySelector('#casTakeLoan').onclick = () => {
      if (!canTakeLoan) return;
      sounds.chip();
      socket.emit('casino:loan', { amount: 1000 }, (res) => {
        if (res?.ok) {
          account = res.account;
          renderDock();
          showToast('Préstamo de +1000 € concedido (1 All-in de rescate disponible, -5 ELO/día).', true);
        } else {
          showToast(res?.error || 'No se pudo pedir el préstamo.');
        }
      });
    };

    const repayBtn = dockEl.querySelector('#casRepayLoan');
    if (repayBtn) {
      repayBtn.onclick = () => {
        sounds.chip();
        socket.emit('casino:repay', {}, (res) => {
          if (res?.ok) {
            account = res.account;
            renderDock();
            showToast(`Has devuelto ${res.account.paid || 0} € de tu préstamo.`, true);
          } else {
            showToast(res?.error || 'No se pudo pagar.');
          }
        });
      };
    }
  }

  function onPresence(next) {
    presence = next || { blackjack: [], poker: [], roulette: [] };
    renderSeats();
  }

  socket.on('casino:presence', onPresence);
  socket.emit('casino:get', null, (res) => {
    if (res?.ok) {
      account = res.account || account;
      presence = res.presence || presence;
    }
    renderSeats();
    renderDock();
  });

  renderSeats();
  renderDock();

  return {
    destroy() {
      clearTimeout(toastTimer);
      stage3d.destroy();
      socket.off('casino:presence', onPresence);
    },
  };
}
