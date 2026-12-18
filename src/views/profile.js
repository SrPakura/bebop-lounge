function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function avatarHtml(u, cls = 'pf-avatar') {
  const init = escapeHtml((u?.username || '?')[0].toUpperCase());
  if (u?.avatar && u?.id && !String(u.id).startsWith('guest_')) {
    const url = `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128`;
    return `<div class="${cls}"><img src="${url}" alt="" onerror="this.remove()" /><span>${init}</span></div>`;
  }
  return `<div class="${cls}"><span>${init}</span></div>`;
}

function winrate(g) {
  const total = g.wins + g.losses + g.draws;
  if (!total) return '—';
  return `${Math.round((g.wins / total) * 100)}%`;
}

function formatEuro(n) {
  const v = Math.round(n || 0);
  return `${v >= 0 ? '+' : ''}${v} €`;
}

function formatTimeAgo(ts) {
  const diff = Math.max(0, Date.now() - (ts || 0));
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min}m`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h}h`;
  return `hace ${Math.floor(h / 24)}d`;
}

const GAME_LABEL = {
  chess: 'Ajedrez',
  blackjack: 'Blackjack',
  poker: 'Poker',
};

const RESULT_META = {
  w: { text: 'V', cls: 'win' },
  l: { text: 'D', cls: 'loss' },
  d: { text: 'E', cls: 'draw' },
};

export function mountProfileView({ container, socket, user, updateUserName }) {
  let destroyed = false;
  let viewingId = user.id;
  let profile = null;
  let tab = 'rivals'; // rivals | recent | rank
  let rankGame = 'chess';
  let rankList = [];

  function isMe() {
    return viewingId === user.id;
  }

  function loadProfile(targetId) {
    viewingId = targetId;
    socket.emit('profile:get', { userId: targetId }, (res) => {
      if (destroyed) return;
      profile = res?.profile || null;
      render();
    });
  }

  function loadLeaderboard(game) {
    rankGame = game;
    socket.emit('leaderboard:get', { game }, (res) => {
      if (destroyed) return;
      rankList = res?.list || [];
      if (tab === 'rank') renderBody();
    });
  }

  function renderGameSummary(key, label, g) {
    const hasEuro = key === 'blackjack' || key === 'poker';
    return `
      <div class="pf-game-card">
        <div class="pf-game-top">
          <span class="pf-game-name">${label}</span>
          <span class="pf-elo">${g.elo} <small>ELO</small></span>
        </div>
        <div class="pf-record">
          <span class="win">${g.wins}V</span>
          <span class="loss">${g.losses}D</span>
          <span class="draw">${g.draws}E</span>
          <span class="pf-wr">${winrate(g)}</span>
        </div>
        <div class="pf-sub-row">
          <span>Racha máx: <strong>${g.bestStreak}</strong></span>
          ${hasEuro
            ? `<span class="${g.netEuro >= 0 ? 'win' : 'loss'}"><strong>${formatEuro(g.netEuro)}</strong></span>`
            : `<span>Actual: <strong>${g.streak > 0 ? `+${g.streak}` : g.streak}</strong></span>`}
        </div>
      </div>
    `;
  }

  function renderBody() {
    const body = container.querySelector('#pfBody');
    if (!body || !profile) return;

    if (tab === 'rivals') {
      const rivals = Object.values(profile.h2h || {}).sort((a, b) => {
        const ta = (a.chess?.w || 0) + (a.chess?.l || 0) + (a.chess?.d || 0) + (a.poker?.w || 0) + (a.poker?.l || 0) + (a.poker?.d || 0);
        const tb = (b.chess?.w || 0) + (b.chess?.l || 0) + (b.chess?.d || 0) + (b.poker?.w || 0) + (b.poker?.l || 0) + (b.poker?.d || 0);
        return tb - ta;
      });

      if (!rivals.length) {
        body.innerHTML = `<div class="pf-empty">Aún no te has enfrentado a nadie en Ajedrez o Poker.</div>`;
        return;
      }

      body.innerHTML = `
        <div class="pf-list">
          ${rivals
            .map((r) => {
              const ch = r.chess || { w: 0, l: 0, d: 0 };
              const pk = r.poker || { w: 0, l: 0, d: 0 };
              const hasCh = ch.w + ch.l + ch.d > 0;
              const hasPk = pk.w + pk.l + pk.d > 0;
              return `
                <button class="pf-row clickable" data-open-user="${escapeHtml(r.id)}">
                  <div class="pf-row-l">
                    ${avatarHtml(r, 'pf-avatar sm')}
                    <strong>${escapeHtml(r.username)}</strong>
                  </div>
                  <div class="pf-h2h-tags">
                    ${hasCh ? `<span class="pf-tag">Ajedrez <b>${ch.w}-${ch.l}-${ch.d}</b></span>` : ''}
                    ${hasPk ? `<span class="pf-tag">Poker <b>${pk.w}-${pk.l}-${pk.d}</b></span>` : ''}
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      `;

      body.querySelectorAll('[data-open-user]').forEach((b) => {
        b.onclick = () => loadProfile(b.dataset.openUser);
      });
      return;
    }

    if (tab === 'recent') {
      const list = profile.recent || [];
      if (!list.length) {
        body.innerHTML = `<div class="pf-empty">Sin partidas registradas todavía.</div>`;
        return;
      }

      body.innerHTML = `
        <div class="pf-list">
          ${list
            .map((m) => {
              const rm = RESULT_META[m.result] || RESULT_META.d;
              const delta = m.eloDelta ?? 0;
              return `
                <div class="pf-row">
                  <div class="pf-row-l">
                    <span class="pf-res ${rm.cls}">${rm.text}</span>
                    <div class="pf-recent-meta">
                      <strong>${GAME_LABEL[m.game] || m.game} <span class="pf-dim">vs ${escapeHtml(m.opponent || '—')}</span></strong>
                      <span class="pf-dim">${formatTimeAgo(m.ts)}</span>
                    </div>
                  </div>
                  <div class="pf-row-r">
                    ${m.euroDelta !== undefined ? `<span class="pf-euro ${m.euroDelta >= 0 ? 'win' : 'loss'}">${formatEuro(m.euroDelta)}</span>` : ''}
                    <span class="pf-delta ${delta >= 0 ? 'win' : 'loss'}">${delta >= 0 ? '+' : ''}${delta}</span>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
      return;
    }

    // Ranking
    body.innerHTML = `
      <div class="pf-rank-filter">
        ${['chess', 'blackjack', 'poker']
          .map((g) => `<button data-rgame="${g}" class="${rankGame === g ? 'active' : ''}">${GAME_LABEL[g]}</button>`)
          .join('')}
      </div>
      <div class="pf-list">
        ${rankList.length
          ? rankList
              .map(
                (p, i) => `
              <button class="pf-row clickable ${p.id === viewingId ? 'me' : ''}" data-open-user="${escapeHtml(p.id)}">
                <div class="pf-row-l">
                  <span class="pf-pos">${i + 1}</span>
                  ${avatarHtml(p, 'pf-avatar sm')}
                  <div class="pf-recent-meta">
                    <strong>${escapeHtml(p.username)}</strong>
                    <span class="pf-dim">${p.wins}V · ${p.losses}D · ${p.draws}E (${winrate(p)})</span>
                  </div>
                </div>
                <span class="pf-rank-elo">${p.elo}</span>
              </button>
            `
              )
              .join('')
          : `<div class="pf-empty">Todavía no hay jugadores en este ranking.</div>`}
      </div>
    `;

    body.querySelectorAll('[data-rgame]').forEach((b) => {
      b.onclick = () => loadLeaderboard(b.dataset.rgame);
    });
    body.querySelectorAll('[data-open-user]').forEach((b) => {
      b.onclick = () => loadProfile(b.dataset.openUser);
    });
  }

  function render() {
    if (!profile) {
      container.innerHTML = `<div class="placeholder-view"><p>No se encontró el perfil.</p></div>`;
      return;
    }

    const avgElo = Math.round(
      (profile.games.chess.elo + profile.games.blackjack.elo + profile.games.poker.elo) / 3
    );

    container.innerHTML = `
      <div class="pf-wrap">
        <header class="pf-head">
          <div class="pf-head-l">
            ${!isMe() ? `<button class="pf-back" id="btnPfMe">← Mi perfil</button>` : ''}
            ${avatarHtml(profile, 'pf-avatar lg')}
            <div class="pf-id">
              <div class="pf-name-row">
                <h1>${escapeHtml(profile.username)}</h1>
                ${isMe() && user.id.startsWith('guest_') ? `<button class="pf-rename" id="btnPfRename">Editar nombre</button>` : ''}
              </div>
              <span class="pf-dim">Media global: <strong>${avgElo} ELO</strong></span>
            </div>
          </div>
        </header>

        <section class="pf-games">
          ${renderGameSummary('chess', 'Ajedrez', profile.games.chess)}
          ${renderGameSummary('blackjack', 'Blackjack', profile.games.blackjack)}
          ${renderGameSummary('poker', 'Poker', profile.games.poker)}
        </section>

        <nav class="pf-tabs">
          <button data-ptab="rivals" class="${tab === 'rivals' ? 'active' : ''}">Rivales</button>
          <button data-ptab="recent" class="${tab === 'recent' ? 'active' : ''}">Historial</button>
          <button data-ptab="rank" class="${tab === 'rank' ? 'active' : ''}">Ranking</button>
        </nav>

        <section id="pfBody" class="pf-body"></section>
      </div>
    `;

    const meBtn = container.querySelector('#btnPfMe');
    if (meBtn) meBtn.onclick = () => loadProfile(user.id);

    const renBtn = container.querySelector('#btnPfRename');
    if (renBtn) {
      renBtn.onclick = () => {
        const next = prompt('Nuevo apodo:', user.username);
        if (!next?.trim()) return;
        updateUserName(next);
        setTimeout(() => {
          if (!destroyed) loadProfile(user.id);
        }, 200);
      };
    }

    container.querySelectorAll('[data-ptab]').forEach((b) => {
      b.onclick = () => {
        tab = b.dataset.ptab;
        container.querySelectorAll('[data-ptab]').forEach((x) => x.classList.toggle('active', x === b));
        if (tab === 'rank') loadLeaderboard(rankGame);
        else renderBody();
      };
    });

    renderBody();
  }

  container.innerHTML = `<div class="loading"><div class="spinner"></div></div>`;
  loadProfile(user.id);
  loadLeaderboard('chess');

  return {
    destroy() {
      destroyed = true;
    },
  };
}
