import { Chess } from 'chess.js';
import { getPieceSvg } from '../chessPieces.js';
import { sounds } from '../sounds.js';
import { ICONS } from '../icons.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const START_COUNTS = { p: 8, n: 2, b: 2, r: 2, q: 1 };

const TIME_GROUPS = [
  {
    category: 'bullet',
    title: 'Bala',
    icon: ICONS.bullet,
    options: [
      { key: 'bullet1', label: '1 min', shortLabel: '1+0', baseMs: 60_000 },
      { key: 'bullet1_1', label: '1 + 1', shortLabel: '1+1', baseMs: 60_000 },
      { key: 'bullet2_1', label: '2 + 1', shortLabel: '2+1', baseMs: 120_000 },
    ],
  },
  {
    category: 'blitz',
    title: 'Blitz',
    icon: ICONS.blitz,
    options: [
      { key: 'blitz3', label: '3 min', shortLabel: '3+0', baseMs: 180_000 },
      { key: 'blitz3_2', label: '3 + 2', shortLabel: '3+2', baseMs: 180_000 },
      { key: 'blitz5', label: '5 min', shortLabel: '5+0', baseMs: 300_000 },
    ],
  },
  {
    category: 'rapid',
    title: 'Rápida',
    icon: ICONS.rapid,
    options: [
      { key: 'rapid10', label: '10 min', shortLabel: '10+0', baseMs: 600_000 },
      { key: 'rapid10_5', label: '10 + 5', shortLabel: '10+5', baseMs: 600_000 },
      { key: 'classic15_10', label: '15 + 10', shortLabel: '15+10', baseMs: 900_000 },
    ],
  },
  {
    category: 'unlimited',
    title: 'Sin reloj',
    icon: ICONS.unlimited,
    options: [
      { key: 'unlimited', label: 'Sin reloj', shortLabel: 'Sin reloj', baseMs: 0 },
    ],
  },
];

const ALL_TIME_OPTIONS = TIME_GROUPS.flatMap((g) =>
  g.options.map((o) => ({ ...o, category: g.category, groupTitle: g.title, icon: g.icon }))
);

function getTimeMeta(key) {
  return ALL_TIME_OPTIONS.find((o) => o.key === key) || ALL_TIME_OPTIONS.find((o) => o.key === 'blitz5');
}

function getCategoryIcon(category) {
  if (category === 'bullet') return ICONS.bullet;
  if (category === 'rapid') return ICONS.rapid;
  if (category === 'unlimited') return ICONS.unlimited;
  return ICONS.blitz;
}

const REASON_LABEL = {
  checkmate: 'Jaque mate',
  timeout: 'Tiempo agotado',
  resign: 'Por abandono',
  agreement: 'Tablas por acuerdo',
  stalemate: 'Rey ahogado',
  insufficient: 'Material insuficiente',
  repetition: 'Triple repetición',
  draw: 'Regla de 50 mov.',
};

const ARROW_COLORS = {
  green: 'rgba(130, 195, 65, 0.85)',
  red: 'rgba(235, 87, 87, 0.85)',
  blue: 'rgba(56, 189, 248, 0.85)',
  amber: 'rgba(245, 176, 65, 0.88)',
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

function formatClock(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (ms > 0 && ms < 10_000) {
    const tenths = Math.floor((ms % 1000) / 100);
    return `0:${String(s).padStart(2, '0')}.${tenths}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function avatarHtml(user, fallback = '?') {
  const uid = user?.userId || user?.id;
  const init = escapeHtml((user?.username || fallback)[0].toUpperCase());
  if (user?.avatar && uid && !String(uid).startsWith('guest_')) {
    const url = `https://cdn.discordapp.com/avatars/${uid}/${user.avatar}.png?size=64`;
    return `<div class="ch-avatar"><img src="${url}" alt="" onerror="this.remove()" /><span>${init}</span></div>`;
  }
  return `<div class="ch-avatar"><span>${init}</span></div>`;
}

function replayToPly(history, ply) {
  const chess = new Chess();
  let lastMove = null;
  for (let i = 0; i < ply; i++) {
    const mv = chess.move(history[i]);
    if (mv) lastMove = { from: mv.from, to: mv.to };
  }
  return { chess, lastMove };
}

function computeMaterial(chess) {
  const alive = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0 },
  };
  let sw = 0;
  let sb = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.type === 'k') continue;
      alive[cell.color][cell.type]++;
      if (cell.color === 'w') sw += PIECE_VALUES[cell.type];
      else sb += PIECE_VALUES[cell.type];
    }
  }
  const byW = [];
  const byB = [];
  for (const t of ['q', 'r', 'b', 'n', 'p']) {
    for (let i = 0; i < Math.max(0, START_COUNTS[t] - alive.b[t]); i++) byW.push(t);
    for (let i = 0; i < Math.max(0, START_COUNTS[t] - alive.w[t]); i++) byB.push(t);
  }
  return { byW, byB, diff: sw - sb };
}

function findKingSq(chess, color) {
  const b = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = b[r][c];
      if (cell && cell.type === 'k' && cell.color === color) return cell.square;
    }
  }
  return null;
}

function sqToCoords(sq, isFlipped) {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankNum = Number(sq[1]);
  const col = isFlipped ? 7 - fileIdx : fileIdx;
  const row = isFlipped ? rankNum - 1 : 8 - rankNum;
  return { x: (col + 0.5) * 12.5, y: (row + 0.5) * 12.5 };
}

function getArrowColorKey(e) {
  if (e.shiftKey) return 'red';
  if (e.ctrlKey || e.metaKey) return 'blue';
  if (e.altKey) return 'amber';
  return 'green';
}

export function mountChessView({ container, socket, user, onlineUsers, params }) {
  // Estado general de UI: pregame | game
  let screen = 'pregame';
  let preTab = 'invite'; // invite | history | players

  // Datos de pre-partida
  let tables = [];
  let users = (onlineUsers || []).filter((u) => !u.bot && !String(u.id || '').startsWith('bot_'));
  let allPlayers = [];
  let serverHistory = [];
  let historySearch = '';
  let playersSearch = '';
  let timePref = 'blitz5';
  let timeOpen = false;
  let colorPref = 'random';
  let selectedOpponent = null; // { id, username, avatar, elo } | null
  let invitedSet = new Set();

  // Estado de partida
  let state = null;
  let activeTableId = null;
  let syncedAt = performance.now();
  let lastHistLen = -1;
  let lastStatus = null;
  let viewPly = null; // null = en vivo
  let flipped = false;
  let flippedManual = false;
  let selectedSq = null;
  let legalTargets = [];
  let pendingPromo = null;
  let boardTheme = localStorage.getItem('bebop_chess_theme') || 'classic';
  let sideTab = 'moves';
  let drag = null;
  let clockTimer = null;
  let resultDismissed = false;

  // Flechas y marcas (click derecho)
  let arrows = []; // { from, to, color }
  let highlights = new Map(); // sq -> color
  let rightDrag = null; // { from, to, color }

  function myColor() {
    if (!state) return null;
    if (state.white?.userId === user.id) return 'w';
    if (state.black?.userId === user.id) return 'b';
    return null;
  }

  function isLive() {
    return viewPly === null || (state && viewPly >= state.history.length);
  }

  function isMyTurn() {
    const c = myColor();
    return Boolean(c && state?.status === 'playing' && isLive() && state.turn === c);
  }

  function clearAnnotations() {
    if (!arrows.length && !highlights.size && !rightDrag) return;
    arrows = [];
    highlights.clear();
    rightDrag = null;
    renderArrows();
  }

  /* ====================
     SHELL PERSISTENTE: TABLERO IZQUIERDA + MENU DERECHA
     ==================== */

  function mountShell() {
    container.innerHTML = `
      <div class="ch-game theme-${boardTheme}" id="chGameRoot">
        <div class="ch-board-col">
          <div class="ch-player" id="chTopPlayer"></div>
          <div class="ch-board-wrap" id="chBoardWrap">
            <div class="ch-board" id="chBoard"></div>
            <svg class="ch-arrows" id="chArrows" viewBox="0 0 100 100" aria-hidden="true"></svg>
            <div class="ch-overlay hidden" id="chPromo"></div>
            <div class="ch-overlay hidden" id="chResult"></div>
          </div>
          <div class="ch-player" id="chBottomPlayer"></div>
        </div>
        <aside class="ch-side" id="chSide"></aside>
      </div>
    `;

    const boardWrap = container.querySelector('#chBoardWrap');
    boardWrap.addEventListener('contextmenu', (e) => e.preventDefault());
    const boardEl = container.querySelector('#chBoard');
    boardEl.addEventListener('pointerdown', onPointerDown);
  }

  /* ====================
     TABLERO Y FLECHAS
     ==================== */

  function getDisplayedPosition() {
    if (screen === 'pregame' || !state) {
      return { chess: new Chess(), lastMove: null };
    }
    if (isLive()) {
      return { chess: new Chess(state.fen), lastMove: state.lastMove };
    }
    return replayToPly(state.history, viewPly);
  }

  function renderPlayers() {
    const topEl = container.querySelector('#chTopPlayer');
    const botEl = container.querySelector('#chBottomPlayer');
    if (!topEl || !botEl) return;

    if (screen === 'pregame' || !state) {
      const tm = getTimeMeta(timePref);
      const previewClock = tm.baseMs > 0 ? formatClock(tm.baseMs) : '';
      const opp = selectedOpponent;

      topEl.className = 'ch-player';
      topEl.innerHTML = `
        <div class="ch-player-l">
          ${opp ? avatarHtml(opp) : `<div class="ch-avatar ch-avatar-anon">${ICONS.users}</div>`}
          <div class="ch-player-meta">
            <div class="ch-name-row">
              <strong>${opp ? escapeHtml(opp.username) : 'Oponente'}</strong>
              ${opp ? `<span class="ch-elo">(${opp.elo ?? 1000})</span>` : ''}
            </div>
          </div>
        </div>
        ${previewClock ? `<div class="ch-clock">${previewClock}</div>` : ''}
      `;

      const me = allPlayers.find((p) => p.id === user.id);
      botEl.className = 'ch-player';
      botEl.innerHTML = `
        <div class="ch-player-l">
          ${avatarHtml(user)}
          <div class="ch-player-meta">
            <div class="ch-name-row">
              <strong>${escapeHtml(user.username)}</strong>
              ${me ? `<span class="ch-elo">(${me.elo ?? 1000})</span>` : ''}
            </div>
          </div>
        </div>
        ${previewClock ? `<div class="ch-clock">${previewClock}</div>` : ''}
      `;
      return;
    }

    const pos = getDisplayedPosition();
    const mat = computeMaterial(pos.chess);
    const topColor = flipped ? 'w' : 'b';
    const botColor = flipped ? 'b' : 'w';

    function paint(el, color) {
      const p = color === 'w' ? state.white : state.black;
      const active = state.status === 'playing' && state.turn === color;
      const clockMs = getClockMs(color);
      const captured = color === 'w' ? mat.byW : mat.byB;
      const adv = color === 'w' ? mat.diff : -mat.diff;
      const eloCh = p && state.eloChanges?.[p.userId];
      const deltaHtml = eloCh
        ? `<span class="ch-delta ${eloCh.delta >= 0 ? 'pos' : 'neg'}">${eloCh.delta >= 0 ? '+' : ''}${eloCh.delta}</span>`
        : '';

      el.className = `ch-player ${active ? 'turn' : ''}`;
      el.innerHTML = `
        <div class="ch-player-l">
          ${avatarHtml(p, color === 'w' ? 'B' : 'N')}
          <div class="ch-player-meta">
            <div class="ch-name-row">
              <strong>${p ? escapeHtml(p.username) : 'Esperando...'}</strong>
              ${p ? `<span class="ch-elo">(${p.elo})${deltaHtml}</span>` : ''}
              ${p && !p.connected ? `<span class="ch-off">off</span>` : ''}
            </div>
            <div class="ch-caps">
              ${captured.map((t) => `<span class="ch-mini">${getPieceSvg(color === 'w' ? 'b' : 'w', t)}</span>`).join('')}
              ${adv > 0 ? `<span class="ch-adv">+${adv}</span>` : ''}
            </div>
          </div>
        </div>
        ${clockMs !== null ? `<div class="ch-clock ${active ? 'on' : ''} ${clockMs < 15_000 ? 'low' : ''}" data-clk="${color}">${formatClock(clockMs)}</div>` : ''}
      `;
    }

    paint(topEl, topColor);
    paint(botEl, botColor);
  }

  function renderBoard() {
    const boardEl = container.querySelector('#chBoard');
    if (!boardEl) return;

    const isPre = screen === 'pregame' || !state;
    const isFlipped = isPre ? false : flipped;
    const { chess, lastMove } = getDisplayedPosition();
    const board = chess.board();
    const checkSq = !isPre && chess.inCheck() ? findKingSq(chess, chess.turn()) : null;
    const targets = new Map(isPre ? [] : legalTargets.map((m) => [m.to, m]));

    const rows = isFlipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    const cols = isFlipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

    let html = '';
    for (let ri = 0; ri < 8; ri++) {
      const r = rows[ri];
      for (let ci = 0; ci < 8; ci++) {
        const c = cols[ci];
        const sq = FILES[c] + (8 - r);
        const cell = board[r][c];
        const cls = ['sq', (r + c) % 2 === 0 ? 'light' : 'dark'];
        if (lastMove && (lastMove.from === sq || lastMove.to === sq)) cls.push('last');
        if (!isPre && selectedSq === sq) cls.push('sel');
        if (checkSq === sq) cls.push('check');
        const mv = targets.get(sq);
        if (mv) {
          const isCapture = Boolean(cell) || (typeof mv.flags === 'string' && mv.flags.includes('e'));
          cls.push(isCapture ? 'cap' : 'dot');
        }

        html += `
          <div class="${cls.join(' ')}" data-sq="${sq}">
            ${ci === 0 ? `<span class="coord r">${8 - r}</span>` : ''}
            ${ri === 7 ? `<span class="coord f">${FILES[c]}</span>` : ''}
            ${cell ? `<div class="piece">${getPieceSvg(cell.color, cell.type)}</div>` : ''}
          </div>
        `;
      }
    }
    boardEl.innerHTML = html;
    renderArrows();
  }

  function renderArrows() {
    const svg = container.querySelector('#chArrows');
    if (!svg) return;
    const isFlipped = screen === 'pregame' || !state ? false : flipped;

    let inner = '';

    // Highlight rings (right-click single square)
    for (const [sq, colorKey] of highlights.entries()) {
      const pt = sqToCoords(sq, isFlipped);
      const col = ARROW_COLORS[colorKey] || ARROW_COLORS.green;
      inner += `<circle cx="${pt.x}" cy="${pt.y}" r="5.3" fill="none" stroke="${col}" stroke-width="0.95" />`;
    }

    // Drawn arrows (+ live preview while dragging)
    const list = rightDrag && rightDrag.from !== rightDrag.to ? [...arrows, rightDrag] : arrows;
    for (const a of list) {
      const p1 = sqToCoords(a.from, isFlipped);
      const p2 = sqToCoords(a.to, isFlipped);
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;

      const ux = dx / len;
      const uy = dy / len;
      const col = ARROW_COLORS[a.color] || ARROW_COLORS.green;

      const startOffset = 2.6;
      const headLen = 4.2;
      const headHalf = 2.5;
      const shaftWidth = 1.9;

      const sx = p1.x + ux * startOffset;
      const sy = p1.y + uy * startOffset;
      const tipX = p2.x - ux * 0.4;
      const tipY = p2.y - uy * 0.4;
      const bx = tipX - ux * headLen;
      const by = tipY - uy * headLen;

      const px = -uy;
      const py = ux;

      const pts = [
        `${tipX},${tipY}`,
        `${bx + px * headHalf},${by + py * headHalf}`,
        `${bx - px * headHalf},${by - py * headHalf}`,
      ].join(' ');

      inner += `
        <line x1="${sx}" y1="${sy}" x2="${bx}" y2="${by}" stroke="${col}" stroke-width="${shaftWidth}" stroke-linecap="butt" />
        <polygon points="${pts}" fill="${col}" />
      `;
    }

    svg.innerHTML = inner;
  }

  /* ====================
     ESTADO 1: PRE-PARTIDA (3 SUBPESTAÑAS)
     ==================== */

  function renderPreSide() {
    const side = container.querySelector('#chSide');
    if (!side) return;

    side.innerHTML = `
      <div class="ch-pre-tabs">
        <button type="button" class="${preTab === 'invite' ? 'active' : ''}" data-ptab="invite">
          <span class="ch-ic">${ICONS.plusSquare}</span>
          <span>Invitar</span>
        </button>
        <button type="button" class="${preTab === 'history' ? 'active' : ''}" data-ptab="history">
          <span class="ch-ic">${ICONS.history}</span>
          <span>Historial</span>
        </button>
        <button type="button" class="${preTab === 'players' ? 'active' : ''}" data-ptab="players">
          <span class="ch-ic">${ICONS.users}</span>
          <span>Jugadores</span>
        </button>
      </div>
      <div class="ch-pre-body" id="chPreBody"></div>
    `;

    side.querySelectorAll('[data-ptab]').forEach((btn) => {
      btn.onclick = () => {
        preTab = btn.dataset.ptab;
        renderPreSide();
        if (preTab === 'history') fetchHistory();
        if (preTab === 'players') fetchPlayers();
      };
    });

    if (preTab === 'invite') renderPreInvite();
    else if (preTab === 'history') renderPreHistory();
    else renderPrePlayers();
  }

  function renderPreInvite() {
    const body = container.querySelector('#chPreBody');
    if (!body) return;

    const myOpen = tables.find(
      (t) => t.status !== 'finished' && (t.white?.userId === user.id || t.black?.userId === user.id)
    );
    const tm = getTimeMeta(timePref);

    body.innerHTML = `
      <div class="ch-pre-pad">
        ${myOpen ? `
          <button class="ch-resume" id="btnResume">
            <span>${myOpen.status === 'waiting' ? 'Mesa esperando rival' : 'Partida en curso'}</span>
            <strong>Volver</strong>
          </button>
        ` : ''}

        ${selectedOpponent ? `
          <div class="ch-selected-opp">
            <div class="ch-opp-head">
              <span class="ch-ic sm">${ICONS.handshake}</span>
              <span>Jugar contra</span>
              <button type="button" class="ch-icon-btn xs" id="btnClearOpp" title="Quitar rival">${ICONS.x}</button>
            </div>
            <div class="ch-opp-card">
              ${avatarHtml(selectedOpponent)}
              <div>
                <strong>${escapeHtml(selectedOpponent.username)}</strong>
                <span class="ch-dim">(${selectedOpponent.elo ?? 1000})</span>
              </div>
            </div>
          </div>
        ` : ''}

        <div class="ch-group">
          <span class="ch-label">Control de tiempo</span>
          <button type="button" class="ch-tc-toggle" id="btnTcToggle">
            <span class="ch-tc-left">
              <span class="ch-ic tc-${tm.category}">${tm.icon}</span>
              <strong>${escapeHtml(tm.label)} (${escapeHtml(tm.groupTitle)})</strong>
            </span>
            <span class="ch-ic sm ${timeOpen ? 'rot' : ''}">${ICONS.chevronDown}</span>
          </button>
          <div class="ch-tc-drawer ${timeOpen ? '' : 'hidden'}" id="chTcDrawer">
            ${TIME_GROUPS.map((g) => `
              <div class="ch-tc-group">
                <div class="ch-tc-ghead">
                  <span class="ch-ic xs tc-${g.category}">${g.icon}</span>
                  <span>${g.title}</span>
                </div>
                <div class="ch-tc-grid">
                  ${g.options.map((o) => `
                    <button type="button" data-time="${o.key}" class="${o.key === timePref ? 'active' : ''}">${o.label}</button>
                  `).join('')}
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="ch-color-row">
          <span class="ch-label">Juego con</span>
          <div class="ch-color-btns" id="colorPills">
            <button type="button" data-color="w" class="${colorPref === 'w' ? 'active' : ''}" title="Blancas">${ICONS.kingWhite}</button>
            <button type="button" data-color="random" class="${colorPref === 'random' ? 'active' : ''}" title="Aleatorio">${ICONS.kingRandom}</button>
            <button type="button" data-color="b" class="${colorPref === 'b' ? 'active' : ''}" title="Negras">${ICONS.kingBlack}</button>
          </div>
        </div>

        <button class="ch-cta" id="btnCreate">
          ${selectedOpponent ? 'Enviar desafío' : 'Crear partida'}
        </button>

        <div class="ch-section ch-open-tables">
          <span class="ch-label">Partidas activas</span>
          <div class="ch-list" id="tablesList"></div>
        </div>
      </div>
    `;

    const resumeBtn = body.querySelector('#btnResume');
    if (resumeBtn && myOpen) resumeBtn.onclick = () => joinTable(myOpen.id, false);

    const clearOpp = body.querySelector('#btnClearOpp');
    if (clearOpp) {
      clearOpp.onclick = () => {
        selectedOpponent = null;
        renderPreInvite();
        renderPlayers();
      };
    }

    body.querySelector('#btnTcToggle').onclick = () => {
      timeOpen = !timeOpen;
      renderPreInvite();
    };

    body.querySelectorAll('[data-time]').forEach((b) => {
      b.onclick = () => {
        timePref = b.dataset.time;
        timeOpen = false;
        renderPreInvite();
        renderPlayers();
      };
    });

    body.querySelectorAll('#colorPills button').forEach((b) => {
      b.onclick = () => {
        colorPref = b.dataset.color;
        body.querySelectorAll('#colorPills button').forEach((x) => x.classList.toggle('active', x === b));
      };
    });

    body.querySelector('#btnCreate').onclick = () => {
      if (selectedOpponent) {
        challengeUser(selectedOpponent.id);
      } else {
        createAndEnter();
      }
    };

    renderTablesList();
  }

  function renderTablesList() {
    const el = container.querySelector('#tablesList');
    if (!el) return;
    if (!tables.length) {
      el.innerHTML = `<div class="ch-empty">Sin partidas abiertas ahora.</div>`;
      return;
    }
    el.innerHTML = tables
      .map((t) => {
        const w = t.white ? escapeHtml(t.white.username) : 'Libre';
        const b = t.black ? escapeHtml(t.black.username) : 'Libre';
        const status =
          t.status === 'waiting' ? 'Esperando' :
          t.status === 'playing' ? `En juego · ${t.moves}` :
          'Finalizada';
        return `
          <div class="ch-row compact">
            <div class="ch-row-meta">
              <strong>${w} <span class="ch-dim">vs</span> ${b}</strong>
              <span class="ch-dim">${escapeHtml(t.timeControl.shortLabel || t.timeControl.label)} · ${status}</span>
            </div>
            <div class="ch-row-btns">
              ${t.status === 'waiting' ? `<button class="ch-mini-btn accent" data-join="${t.id}">Unirse</button>` : ''}
              <button class="ch-mini-btn" data-watch="${t.id}">${t.status === 'waiting' ? 'Ver' : 'Entrar'}</button>
            </div>
          </div>
        `;
      })
      .join('');

    el.querySelectorAll('[data-join]').forEach((b) => {
      b.onclick = () => joinTable(b.dataset.join, false);
    });
    el.querySelectorAll('[data-watch]').forEach((b) => {
      b.onclick = () => joinTable(b.dataset.watch, true);
    });
  }

  function renderPreHistory() {
    const body = container.querySelector('#chPreBody');
    if (!body) return;

    const q = historySearch.trim().toLowerCase();
    const filtered = q
      ? serverHistory.filter(
          (g) =>
            g.white?.username?.toLowerCase().includes(q) ||
            g.black?.username?.toLowerCase().includes(q)
        )
      : serverHistory;

    body.innerHTML = `
      <div class="ch-search-box">
        <span class="ch-ic sm">${ICONS.search}</span>
        <input id="chHistSearch" placeholder="Buscar por nombre de usuario" value="${escapeHtml(historySearch)}" autocomplete="off" />
      </div>
      <div class="ch-scroll-list">
        ${filtered.length
          ? filtered
              .map((g) => {
                const resCls = g.winner === 'w' ? 'w-win' : g.winner === 'b' ? 'b-win' : 'draw';
                return `
                  <div class="ch-hist-row">
                    <span class="ch-ic sm tc-${g.category || 'blitz'}" title="${escapeHtml(g.timeControlLabel || '')}">${getCategoryIcon(g.category)}</span>
                    <div class="ch-hist-names">
                      <span class="${g.winner === 'w' ? 'strong' : ''}">${escapeHtml(g.white?.username || '?')} <small class="ch-dim">(${g.white?.elo ?? 1000})</small></span>
                      <span class="${g.winner === 'b' ? 'strong' : ''}">${escapeHtml(g.black?.username || '?')} <small class="ch-dim">(${g.black?.elo ?? 1000})</small></span>
                    </div>
                    <span class="ch-hist-res ${resCls}">${escapeHtml(g.result || '½-½')}</span>
                    <span class="ch-hist-tc">${escapeHtml(g.timeControlLabel || '--')}</span>
                  </div>
                `;
              })
              .join('')
          : `<div class="ch-empty pad">No hay partidas registradas en el servidor.</div>`}
      </div>
    `;

    const inp = body.querySelector('#chHistSearch');
    inp.oninput = () => {
      historySearch = inp.value;
      const pos = inp.selectionStart;
      renderPreHistory();
      const next = container.querySelector('#chHistSearch');
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    };
  }

  function renderPrePlayers() {
    const body = container.querySelector('#chPreBody');
    if (!body) return;

    const onlineIds = new Set(users.map((u) => u.id));
    const map = new Map();
    for (const p of allPlayers) {
      if (p.bot || String(p.id || '').startsWith('bot_')) continue;
      map.set(p.id, { ...p, online: onlineIds.has(p.id) });
    }
    for (const u of users) {
      if (u.bot || String(u.id || '').startsWith('bot_')) continue;
      if (!map.has(u.id)) {
        map.set(u.id, { id: u.id, username: u.username, avatar: u.avatar || null, elo: 1000, online: true });
      } else {
        const cur = map.get(u.id);
        cur.online = true;
        cur.username = u.username || cur.username;
        cur.avatar = u.avatar ?? cur.avatar;
      }
    }

    const q = playersSearch.trim().toLowerCase();
    const list = Array.from(map.values()).filter(
      (p) => !q || p.username.toLowerCase().includes(q)
    );
    const connected = list.filter((p) => p.online).sort((a, b) => a.username.localeCompare(b.username));
    const disconnected = list.filter((p) => !p.online).sort((a, b) => a.username.localeCompare(b.username));

    const playerRow = (p, isOnline) => `
      <div class="ch-player-row ${isOnline ? '' : 'offline'}">
        <div class="ch-row-user">
          <div class="ch-av-wrap">
            ${avatarHtml(p)}
            <span class="ch-dot-status ${isOnline ? 'on' : 'off'}"></span>
          </div>
          <div class="ch-player-info">
            <span class="ch-pname">${escapeHtml(p.username)}</span>
            <span class="ch-dim">(${p.elo ?? 1000})</span>
          </div>
        </div>
        ${isOnline && p.id !== user.id
          ? `<button type="button" class="ch-mini-btn accent" data-chal="${escapeHtml(p.id)}">Invitar</button>`
          : ''}
      </div>
    `;

    body.innerHTML = `
      <div class="ch-search-box">
        <span class="ch-ic sm">${ICONS.search}</span>
        <input id="chPlaySearch" placeholder="Buscar por nombre de usuario" value="${escapeHtml(playersSearch)}" autocomplete="off" />
      </div>
      <div class="ch-scroll-list">
        <div class="ch-group-label">Conectados (${connected.length})</div>
        ${connected.length
          ? connected.map((p) => playerRow(p, true)).join('')
          : `<div class="ch-empty pad">Nadie conectado.</div>`}

        <div class="ch-group-label" style="margin-top:10px;">Desconectados (${disconnected.length})</div>
        ${disconnected.length
          ? disconnected.map((p) => playerRow(p, false)).join('')
          : `<div class="ch-empty pad">No hay jugadores desconectados.</div>`}
      </div>
    `;

    const inp = body.querySelector('#chPlaySearch');
    inp.oninput = () => {
      playersSearch = inp.value;
      const pos = inp.selectionStart;
      renderPrePlayers();
      const next = container.querySelector('#chPlaySearch');
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    };

    body.querySelectorAll('[data-chal]').forEach((btn) => {
      btn.onclick = () => {
        const p = map.get(btn.dataset.chal);
        if (!p) return;
        selectedOpponent = p;
        preTab = 'invite';
        renderPreSide();
        renderPlayers();
      };
    });
  }

  function enterPregame(refresh = true) {
    screen = 'pregame';
    activeTableId = null;
    state = null;
    viewPly = null;
    selectedSq = null;
    legalTargets = [];
    pendingPromo = null;
    resultDismissed = false;
    clearAnnotations();
    stopClock();
    clearDrag();

    container.querySelector('#chPromo')?.classList.add('hidden');
    container.querySelector('#chResult')?.classList.add('hidden');

    renderPreSide();
    renderBoard();
    renderPlayers();

    if (refresh) {
      socket.emit('chess:list', null, (res) => {
        if (res?.ok && screen === 'pregame') {
          tables = res.list;
          if (preTab === 'invite') renderTablesList();
        }
      });
      fetchHistory();
      fetchPlayers();
    }
  }

  function fetchHistory() {
    socket.emit('chess:history', null, (res) => {
      if (res?.ok) {
        serverHistory = res.list || [];
        if (screen === 'pregame' && preTab === 'history') renderPreHistory();
      }
    });
  }

  function fetchPlayers() {
    socket.emit('players:list', null, (res) => {
      if (res?.ok) {
        allPlayers = res.players || [];
        if (screen === 'pregame' && preTab === 'players') renderPrePlayers();
        if (screen === 'pregame') renderPlayers();
      }
    });
  }

  function createAndEnter(onCreated) {
    socket.emit('chess:create', { timeControlKey: timePref, colorPref }, (res) => {
      if (!res?.ok) return;
      enterGame(res.state);
      onCreated?.(res.tableId);
    });
  }

  function challengeUser(toUserId) {
    const label = getTimeMeta(timePref).shortLabel || '';
    createAndEnter((tableId) => {
      socket.emit('invite:send', { toUserId, game: 'chess', tableId, label });
      invitedSet.add(toUserId);
      selectedOpponent = null;
    });
  }

  function joinTable(tableId, asSpectator) {
    socket.emit('chess:join', { tableId, asSpectator }, (res) => {
      if (res?.ok && res.state) enterGame(res.state);
    });
  }

  /* ====================
     ESTADO 2: PARTIDA
     ==================== */

  function mountGameSide() {
    const side = container.querySelector('#chSide');
    if (!side) return;

    side.innerHTML = `
      <div class="ch-side-head">
        <button class="ch-icon-btn" id="btnBack" title="Volver">${ICONS.arrowLeft}</button>
        <span class="ch-status" id="chStatus"></span>
        <div class="ch-head-tools">
          <select id="chTheme" class="ch-select" title="Tema">
            <option value="classic">Verde</option>
            <option value="wood">Madera</option>
            <option value="noir">Noir</option>
          </select>
          <button class="ch-icon-btn" id="btnFlip" title="Girar tablero">${ICONS.flip}</button>
          <button class="ch-icon-btn" id="btnMute" title="Sonido">${sounds.isMuted() ? ICONS.volumeOff : ICONS.volumeOn}</button>
        </div>
      </div>

      <div class="ch-wait-invite hidden" id="chWaitInvite"></div>

      <div class="ch-draw-bar hidden" id="chDrawBar">
        <span>Ofrecen tablas</span>
        <div>
          <button class="ch-mini-btn accent" id="btnDrawYes">Aceptar</button>
          <button class="ch-mini-btn" id="btnDrawNo">No</button>
        </div>
      </div>

      <div class="ch-tabs">
        <button class="${sideTab === 'moves' ? 'active' : ''}" data-stab="moves">Jugadas</button>
        <button class="${sideTab === 'chat' ? 'active' : ''}" data-stab="chat">Chat</button>
      </div>

      <div class="ch-panel-body ${sideTab !== 'moves' ? 'hidden' : ''}" id="chTabMoves">
        <div class="ch-moves" id="chMoves"></div>
        <div class="ch-nav">
          <button id="navFirst" title="Inicio">${ICONS.chevronsLeft}</button>
          <button id="navPrev" title="Anterior">${ICONS.chevronLeft}</button>
          <button id="navNext" title="Siguiente">${ICONS.chevronRight}</button>
          <button id="navLast" title="En vivo">${ICONS.chevronsRight}</button>
        </div>
      </div>

      <div class="ch-panel-body ${sideTab !== 'chat' ? 'hidden' : ''}" id="chTabChat">
        <div class="ch-chat" id="chChat"></div>
        <form class="ch-chat-form" id="chChatForm">
          <input id="chChatInput" maxlength="200" placeholder="Mensaje..." autocomplete="off" />
          <button class="ch-icon-btn accent" type="submit" title="Enviar">${ICONS.send}</button>
        </form>
      </div>

      <div class="ch-controls" id="chControls"></div>
    `;

    const root = container.querySelector('#chGameRoot');
    const themeSel = side.querySelector('#chTheme');
    themeSel.value = boardTheme;

    themeSel.onchange = () => {
      root.classList.remove(`theme-${boardTheme}`);
      boardTheme = themeSel.value;
      localStorage.setItem('bebop_chess_theme', boardTheme);
      root.classList.add(`theme-${boardTheme}`);
    };

    side.querySelector('#btnBack').onclick = () => leaveToPregame();

    side.querySelector('#btnFlip').onclick = () => {
      flipped = !flipped;
      flippedManual = true;
      renderBoard();
      renderPlayers();
    };

    side.querySelector('#btnMute').onclick = (e) => {
      e.currentTarget.innerHTML = sounds.toggleMute() ? ICONS.volumeOff : ICONS.volumeOn;
    };

    side.querySelectorAll('[data-stab]').forEach((b) => {
      b.onclick = () => {
        sideTab = b.dataset.stab;
        side.querySelectorAll('[data-stab]').forEach((x) => x.classList.toggle('active', x === b));
        side.querySelector('#chTabMoves').classList.toggle('hidden', sideTab !== 'moves');
        side.querySelector('#chTabChat').classList.toggle('hidden', sideTab !== 'chat');
        if (sideTab === 'chat') {
          const c = side.querySelector('#chChat');
          c.scrollTop = c.scrollHeight;
        }
      };
    });

    side.querySelector('#btnDrawYes').onclick = () => socket.emit('chess:draw_response', { accept: true });
    side.querySelector('#btnDrawNo').onclick = () => socket.emit('chess:draw_response', { accept: false });

    side.querySelector('#chChatForm').onsubmit = (e) => {
      e.preventDefault();
      const inp = side.querySelector('#chChatInput');
      const text = inp.value.trim();
      if (!text) return;
      socket.emit('chess:chat', { text });
      inp.value = '';
    };

    side.querySelector('#navFirst').onclick = () => setPly(0);
    side.querySelector('#navPrev').onclick = () => setPly(Math.max(0, currentPly() - 1));
    side.querySelector('#navNext').onclick = () => setPly(Math.min(state.history.length, currentPly() + 1));
    side.querySelector('#navLast').onclick = () => setPly(null);
  }

  function leaveToPregame() {
    if (state?.status === 'waiting' || state?.status === 'finished') {
      socket.emit('chess:leave', { explicit: true });
    }
    enterPregame(true);
  }

  function enterGame(initialState) {
    screen = 'game';
    activeTableId = initialState.id;
    state = initialState;
    syncedAt = performance.now();
    lastHistLen = initialState.history.length;
    lastStatus = initialState.status;
    viewPly = null;
    flippedManual = false;
    flipped = myColor() === 'b';
    selectedSq = null;
    legalTargets = [];
    pendingPromo = null;
    resultDismissed = false;
    sideTab = 'moves';
    clearAnnotations();

    mountGameSide();
    startClock();
    renderGameAll();
  }

  function currentPly() {
    if (!state) return 0;
    return viewPly === null ? state.history.length : viewPly;
  }

  function setPly(ply) {
    if (!state) return;
    selectedSq = null;
    legalTargets = [];
    clearAnnotations();
    viewPly = ply === null || ply >= state.history.length ? null : ply;
    renderBoard();
    renderPlayers();
    renderMoves();
  }

  function getClockMs(color) {
    if (!state || !state.timeControl.baseMs) return null;
    let ms = state.clocks[color];
    if (state.status === 'playing' && state.clocks.running && state.turn === color) {
      ms = Math.max(0, ms - (performance.now() - syncedAt));
    }
    return ms;
  }

  function renderWaitInvite() {
    const el = container.querySelector('#chWaitInvite');
    if (!el || !state) return;
    if (state.status !== 'waiting' || !myColor()) {
      el.classList.add('hidden');
      return;
    }
    const others = users.filter((u) => u.id !== user.id);
    if (!others.length) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    el.innerHTML = `
      <span class="ch-label">Invitar</span>
      <div class="ch-wait-list">
        ${others
          .map(
            (u) => `
          <button class="ch-mini-btn ${invitedSet.has(u.id) ? '' : 'accent'}" data-winv="${escapeHtml(u.id)}">
            <span>${escapeHtml(u.username)}</span>
            ${invitedSet.has(u.id) ? `<span class="ch-ic xs">${ICONS.check}</span>` : ''}
          </button>
        `
          )
          .join('')}
      </div>
    `;
    el.querySelectorAll('[data-winv]').forEach((b) => {
      b.onclick = () => {
        const uid = b.dataset.winv;
        invitedSet.add(uid);
        socket.emit('invite:send', {
          toUserId: uid,
          game: 'chess',
          tableId: state.id,
          label: state.timeControl.shortLabel || state.timeControl.label,
        });
        renderWaitInvite();
      };
    });
  }

  function renderMoves() {
    const el = container.querySelector('#chMoves');
    if (!el || !state) return;
    const activePly = currentPly();
    let html = '';
    for (let i = 0; i < state.history.length; i += 2) {
      html += `
        <div class="ch-move-row">
          <span class="ch-dim">${i / 2 + 1}.</span>
          <button class="ch-san ${activePly === i + 1 ? 'cur' : ''}" data-ply="${i + 1}">${escapeHtml(state.history[i])}</button>
          ${state.history[i + 1]
            ? `<button class="ch-san ${activePly === i + 2 ? 'cur' : ''}" data-ply="${i + 2}">${escapeHtml(state.history[i + 1])}</button>`
            : '<span></span>'}
        </div>
      `;
    }
    el.innerHTML = html || `<div class="ch-empty">Sin movimientos aún.</div>`;
    el.querySelectorAll('[data-ply]').forEach((b) => {
      b.onclick = () => setPly(Number(b.dataset.ply));
    });
    if (isLive()) el.scrollTop = el.scrollHeight;
  }

  function renderSide() {
    if (!state || screen !== 'game') return;
    const c = myColor();

    const st = container.querySelector('#chStatus');
    if (!st) return;
    if (state.status === 'waiting') st.textContent = 'Esperando rival...';
    else if (state.status === 'playing') {
      st.textContent = `${state.turn === 'w' ? 'Blancas' : 'Negras'}${state.inCheck ? ' · JAQUE' : ''}`;
    } else {
      const w = state.result?.winner;
      st.textContent = w === 'w' ? 'Ganan Blancas' : w === 'b' ? 'Ganan Negras' : 'Tablas';
    }

    renderWaitInvite();

    const showDraw = state.status === 'playing' && c && state.drawOffer && state.drawOffer !== c;
    container.querySelector('#chDrawBar').classList.toggle('hidden', !showDraw);

    renderMoves();

    const chatEl = container.querySelector('#chChat');
    chatEl.innerHTML = state.chat
      .map((m) =>
        m.system
          ? `<div class="ch-msg sys">${escapeHtml(m.text)}</div>`
          : `<div class="ch-msg"><strong>${escapeHtml(m.user)}:</strong> ${escapeHtml(m.text)}</div>`
      )
      .join('');
    if (sideTab === 'chat') chatEl.scrollTop = chatEl.scrollHeight;

    const controls = container.querySelector('#chControls');
    if (c && state.status === 'playing') {
      controls.innerHTML = `
        <button class="ch-ctrl-btn" id="btnDraw" ${state.drawOffer === c ? 'disabled' : ''}>
          <span class="ch-ic sm">${ICONS.handshake}</span>
          <span>${state.drawOffer === c ? 'Ofrecidas' : 'Tablas'}</span>
        </button>
        <button class="ch-ctrl-btn danger" id="btnResign">
          <span class="ch-ic sm">${ICONS.flag}</span>
          <span>Rendirse</span>
        </button>
      `;
      controls.querySelector('#btnDraw').onclick = () => socket.emit('chess:draw_offer');
      controls.querySelector('#btnResign').onclick = () => {
        if (confirm('¿Rendirse en esta partida?')) socket.emit('chess:resign');
      };
    } else if (c && state.status === 'finished') {
      controls.innerHTML = `
        <button class="ch-ctrl-btn accent" id="btnRematch" ${state.rematchVotes.includes(c) ? 'disabled' : ''}>
          <span class="ch-ic sm">${ICONS.refresh}</span>
          <span>${state.rematchVotes.includes(c) ? 'Esperando...' : 'Revancha'}</span>
        </button>
        <button class="ch-ctrl-btn" id="btnExit">
          <span class="ch-ic sm">${ICONS.logOut}</span>
          <span>Salir</span>
        </button>
      `;
      controls.querySelector('#btnRematch').onclick = () => socket.emit('chess:rematch');
      controls.querySelector('#btnExit').onclick = () => leaveToPregame();
    } else {
      controls.innerHTML = `
        <span class="ch-spec-badge">
          <span class="ch-ic sm">${ICONS.eye}</span>
          <span>Espectador (${state.spectators.length})</span>
        </span>
      `;
    }

    const resEl = container.querySelector('#chResult');
    if (state.status === 'finished' && state.result && !resultDismissed) {
      const w = state.result.winner;
      const title = w === 'w' ? 'Ganan Blancas' : w === 'b' ? 'Ganan Negras' : 'Tablas';
      const myEloCh = state.eloChanges?.[user.id];
      resEl.classList.remove('hidden');
      resEl.innerHTML = `
        <div class="ch-result-card">
          <button type="button" class="ch-result-close" id="btnResClose" title="Cerrar">${ICONS.x}</button>
          <h3>${title}</h3>
          <p>${REASON_LABEL[state.result.reason] || ''}</p>
          ${myEloCh ? `<div class="ch-result-elo ${myEloCh.delta >= 0 ? 'pos' : 'neg'}">${myEloCh.elo} ELO (${myEloCh.delta >= 0 ? '+' : ''}${myEloCh.delta})</div>` : ''}
          <div class="ch-result-btns">
            ${c ? `<button class="ch-res-btn accent" id="btnResRematch" ${state.rematchVotes.includes(c) ? 'disabled' : ''}>
              <span class="ch-ic sm">${ICONS.refresh}</span>
              <span>${state.rematchVotes.includes(c) ? 'Esperando...' : 'Revancha'}</span>
            </button>` : ''}
            <button class="ch-res-btn" id="btnResExit">
              <span class="ch-ic sm">${ICONS.logOut}</span>
              <span>Salir</span>
            </button>
          </div>
        </div>
      `;
      resEl.querySelector('#btnResClose').onclick = () => {
        resultDismissed = true;
        resEl.classList.add('hidden');
      };
      resEl.querySelector('#btnResExit').onclick = () => leaveToPregame();
      const rb = resEl.querySelector('#btnResRematch');
      if (rb) rb.onclick = () => socket.emit('chess:rematch');
    } else {
      resEl.classList.add('hidden');
    }
  }

  function renderGameAll() {
    renderBoard();
    renderPlayers();
    renderSide();
  }

  /* ====================
     MOVIMIENTOS Y FLECHAS
     ==================== */

  function sendMove(from, to, promotion) {
    selectedSq = null;
    legalTargets = [];
    clearAnnotations();
    renderBoard();
    socket.emit('chess:move', { from, to, promotion });
  }

  function openPromo(from, to, color) {
    const promoEl = container.querySelector('#chPromo');
    pendingPromo = { from, to };
    promoEl.classList.remove('hidden');
    promoEl.innerHTML = `
      <div class="ch-promo-box">
        ${['q', 'r', 'b', 'n']
          .map((t) => `<button type="button" data-p="${t}">${getPieceSvg(color, t)}</button>`)
          .join('')}
      </div>
    `;
    promoEl.querySelectorAll('[data-p]').forEach((b) => {
      b.onclick = () => {
        promoEl.classList.add('hidden');
        const mv = pendingPromo;
        pendingPromo = null;
        if (mv) sendMove(mv.from, mv.to, b.dataset.p);
      };
    });
  }

  function handleSquareClick(sq) {
    if (!isMyTurn()) return;
    const chess = new Chess(state.fen);
    const cell = chess.get(sq);
    const color = myColor();

    if (selectedSq) {
      const hits = legalTargets.filter((m) => m.to === sq);
      if (hits.length) {
        if (hits.some((m) => m.promotion)) return openPromo(selectedSq, sq, color);
        return sendMove(selectedSq, sq);
      }
    }

    if (cell && cell.color === color) {
      selectedSq = sq;
      legalTargets = chess.moves({ square: sq, verbose: true });
    } else {
      selectedSq = null;
      legalTargets = [];
    }
    renderBoard();
  }

  function onPointerDown(e) {
    const sqEl = e.target.closest('[data-sq]');
    if (!sqEl) return;
    const sq = sqEl.dataset.sq;

    // Click derecho -> dibujar flechas o resaltar casilla
    if (e.button === 2) {
      e.preventDefault();
      rightDrag = { from: sq, to: sq, color: getArrowColorKey(e) };
      renderArrows();
      return;
    }

    if (e.button !== 0 && e.pointerType === 'mouse') return;

    // Click izquierdo limpia flechas y marcas
    clearAnnotations();

    if (screen !== 'game' || !isMyTurn()) return;
    const promoEl = container.querySelector('#chPromo');
    if (promoEl && !promoEl.classList.contains('hidden')) return;

    const chess = new Chess(state.fen);
    const cell = chess.get(sq);
    const color = myColor();

    if (cell && cell.color === color) {
      selectedSq = sq;
      legalTargets = chess.moves({ square: sq, verbose: true });
      renderBoard();
      const boardEl = container.querySelector('#chBoard');
      const src = boardEl.querySelector(`[data-sq="${sq}"] .piece`);
      if (!src) return;
      drag = { from: sq, x: e.clientX, y: e.clientY, active: false, ghost: null, src, color, type: cell.type };
    } else {
      handleSquareClick(sq);
    }
  }

  function onPointerMove(e) {
    if (rightDrag) {
      const targetSq = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-sq]')?.dataset.sq;
      if (targetSq && targetSq !== rightDrag.to) {
        rightDrag.to = targetSq;
        renderArrows();
      }
      return;
    }

    if (!drag) return;
    if (!drag.active && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) {
      drag.active = true;
      drag.src.style.opacity = '0.25';
      const g = document.createElement('div');
      g.className = 'ch-drag-ghost';
      g.innerHTML = getPieceSvg(drag.color, drag.type);
      const sz = container.querySelector('#chBoard').getBoundingClientRect().width / 8;
      g.style.width = `${sz}px`;
      g.style.height = `${sz}px`;
      document.body.appendChild(g);
      drag.ghost = g;
    }
    if (drag.active && drag.ghost) {
      drag.ghost.style.left = `${e.clientX}px`;
      drag.ghost.style.top = `${e.clientY}px`;
    }
  }

  function clearDrag() {
    if (!drag) return;
    if (drag.ghost) drag.ghost.remove();
    if (drag.src) drag.src.style.opacity = '';
    drag = null;
  }

  function onPointerUp(e) {
    if (rightDrag) {
      const { from, to, color } = rightDrag;
      const finalSq = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-sq]')?.dataset.sq || to;
      rightDrag = null;
      if (finalSq === from) {
        // Toggle highlight ring on single square
        if (highlights.get(from) === color) highlights.delete(from);
        else highlights.set(from, color);
      } else {
        // Toggle arrow
        const idx = arrows.findIndex((a) => a.from === from && a.to === finalSq && a.color === color);
        if (idx >= 0) arrows.splice(idx, 1);
        else {
          // Replace arrow with same from/to if different color
          const sameIdx = arrows.findIndex((a) => a.from === from && a.to === finalSq);
          if (sameIdx >= 0) arrows.splice(sameIdx, 1);
          arrows.push({ from, to: finalSq, color });
        }
      }
      renderArrows();
      return;
    }

    if (!drag) return;
    const { from, active, color } = drag;
    clearDrag();
    if (!active) return;

    const targetSq = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-sq]')?.dataset.sq;
    if (targetSq && targetSq !== from) {
      const hits = legalTargets.filter((m) => m.to === targetSq);
      if (hits.length) {
        if (hits.some((m) => m.promotion)) openPromo(from, targetSq, color);
        else sendMove(from, targetSq);
      }
    }
  }

  function startClock() {
    stopClock();
    clockTimer = setInterval(() => {
      if (!state || !state.timeControl.baseMs || state.status !== 'playing' || !state.clocks.running) return;
      const ms = getClockMs(state.turn);
      const el = container.querySelector(`[data-clk="${state.turn}"]`);
      if (el) {
        el.textContent = formatClock(ms);
        el.classList.toggle('low', ms < 15_000);
      }
    }, 100);
  }

  function stopClock() {
    if (clockTimer) clearInterval(clockTimer);
    clockTimer = null;
  }

  /* ====================
     SOCKET EVENTS
     ==================== */

  function onTables(list) {
    tables = list;
    if (screen === 'pregame' && preTab === 'invite') renderTablesList();
  }

  function onHistoryUpdated() {
    if (screen === 'pregame' && preTab === 'history') fetchHistory();
    else fetchHistory();
  }

  function onState(newState) {
    if (screen !== 'game' || newState.id !== activeTableId) return;
    state = newState;
    syncedAt = performance.now();

    if (!flippedManual && myColor() === 'b') flipped = true;

    if (lastStatus === 'finished' && newState.status === 'playing') {
      resultDismissed = false;
      clearAnnotations();
    }

    if (newState.history.length > lastHistLen) {
      viewPly = null;
      const san = newState.history[newState.history.length - 1];
      if (newState.status === 'finished') sounds.gameEnd();
      else if (newState.inCheck) sounds.check();
      else if (san.includes('x')) sounds.capture();
      else sounds.move();
    } else if (lastStatus === 'playing' && newState.status === 'finished') {
      sounds.gameEnd();
    }

    lastHistLen = newState.history.length;
    lastStatus = newState.status;
    renderGameAll();
  }

  socket.on('chess:tables', onTables);
  socket.on('chess:state', onState);
  socket.on('chess:history:updated', onHistoryUpdated);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  mountShell();
  enterPregame(true);

  if (params?.joinTableId) {
    joinTable(params.joinTableId, false);
  }

  return {
    onPresence(list) {
      users = (list || []).filter((u) => !u.bot && !String(u.id || '').startsWith('bot_'));
      if (screen === 'pregame' && preTab === 'players') renderPrePlayers();
      if (screen === 'game') renderWaitInvite();
    },
    destroy() {
      stopClock();
      clearDrag();
      socket.off('chess:tables', onTables);
      socket.off('chess:state', onState);
      socket.off('chess:history:updated', onHistoryUpdated);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    },
  };
}
