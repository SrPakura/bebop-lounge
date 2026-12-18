import { Chess } from 'chess.js';
import { getPieceSvg } from '../chessPieces.js';
import { sounds } from '../sounds.js';
import { ICONS } from '../icons.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const START_COUNTS = { p: 8, n: 2, b: 2, r: 2, q: 1 };

const SPRITE_W = 683;
const SPRITE_H = 611;
const SPRITE_SCALE = 0.5;

const CAPTURED_SPRITES = {
  b: {
    p: {
      1: { x: 1, y: 355, w: 24, h: 31 },
      2: { x: 1, y: 305, w: 38, h: 31 },
      3: { x: 1, y: 255, w: 52, h: 31 },
      4: { x: 1, y: 205, w: 66, h: 31 },
      5: { x: 1, y: 155, w: 80, h: 31 },
      6: { x: 1, y: 105, w: 94, h: 31 },
      7: { x: 1, y: 50, w: 108, h: 36 },
      8: { x: 1, y: 0, w: 122, h: 36 },
    },
    b: { 1: { x: 135, y: 50, w: 28, h: 36 }, 2: { x: 135, y: 0, w: 43, h: 36 } },
    n: { 1: { x: 190, y: 50, w: 29, h: 36 }, 2: { x: 190, y: 0, w: 43, h: 36 } },
    r: { 1: { x: 241, y: 50, w: 28, h: 36 }, 2: { x: 241, y: 0, w: 43, h: 36 } },
    q: { 1: { x: 289, y: 0, w: 35, h: 36 } },
  },
  w: {
    p: {
      1: { x: 360, y: 355, w: 25, h: 31 },
      2: { x: 360, y: 305, w: 39, h: 31 },
      3: { x: 360, y: 255, w: 53, h: 31 },
      4: { x: 360, y: 205, w: 67, h: 31 },
      5: { x: 360, y: 155, w: 81, h: 31 },
      6: { x: 360, y: 105, w: 95, h: 31 },
      7: { x: 360, y: 50, w: 109, h: 36 },
      8: { x: 360, y: 0, w: 123, h: 36 },
    },
    b: { 1: { x: 495, y: 50, w: 27, h: 36 }, 2: { x: 495, y: 0, w: 43, h: 36 } },
    n: { 1: { x: 549, y: 50, w: 30, h: 36 }, 2: { x: 549, y: 0, w: 44, h: 36 } },
    r: { 1: { x: 601, y: 50, w: 28, h: 36 }, 2: { x: 601, y: 0, w: 43, h: 36 } },
    q: { 1: { x: 649, y: 0, w: 34, h: 36 } },
  },
};

function capturedSpriteHtml(capturedColor, counts) {
  const sheet = CAPTURED_SPRITES[capturedColor];
  if (!sheet || !counts) return '';
  const parts = [];
  for (const type of ['p', 'b', 'n', 'r', 'q']) {
    let n = counts[type] || 0;
    if (n <= 0) continue;
    const maxKey = type === 'p' ? 8 : type === 'q' ? 1 : 2;
    while (n > 0) {
      const take = Math.min(n, maxKey);
      const r = sheet[type][take];
      if (!r) break;
      const w = (r.w * SPRITE_SCALE).toFixed(1);
      const h = (r.h * SPRITE_SCALE).toFixed(1);
      const bx = -(r.x * SPRITE_SCALE).toFixed(1);
      const by = -(r.y * SPRITE_SCALE).toFixed(1);
      const bw = (SPRITE_W * SPRITE_SCALE).toFixed(1);
      const bh = (SPRITE_H * SPRITE_SCALE).toFixed(1);
      parts.push(
        `<span class="ch-cap-spr ${capturedColor === 'b' ? 'blk' : 'wht'}" style="width:${w}px;height:${h}px;background-position:${bx}px ${by}px;background-size:${bw}px ${bh}px;"></span>`
      );
      n -= take;
    }
  }
  return parts.join('');
}

const TIME_GROUPS = [
  {
    category: 'bullet',
    title: 'Bala',
    icon: ICONS.bullet,
    options: [
      { key: 'bullet1', label: '1', shortLabel: '1+0', baseMs: 60_000 },
      { key: 'bullet1_1', label: '1+1', shortLabel: '1+1', baseMs: 60_000 },
      { key: 'bullet2_1', label: '2+1', shortLabel: '2+1', baseMs: 120_000 },
    ],
  },
  {
    category: 'blitz',
    title: 'Blitz',
    icon: ICONS.blitz,
    options: [
      { key: 'blitz3', label: '3', shortLabel: '3+0', baseMs: 180_000 },
      { key: 'blitz3_2', label: '3+2', shortLabel: '3+2', baseMs: 180_000 },
      { key: 'blitz5', label: '5', shortLabel: '5+0', baseMs: 300_000 },
    ],
  },
  {
    category: 'rapid',
    title: 'Clásico',
    icon: ICONS.rapid,
    options: [
      { key: 'rapid10', label: '10', shortLabel: '10+0', baseMs: 600_000 },
      { key: 'rapid10_5', label: '10+5', shortLabel: '10+5', baseMs: 600_000 },
      { key: 'unlimited', label: 'Sin tiempo', shortLabel: 'Sin reloj', baseMs: 0 },
    ],
  },
];

const ALL_TIME_OPTIONS = TIME_GROUPS.flatMap((g) =>
  g.options.map((o) => ({ ...o, category: g.category, groupTitle: g.title, icon: g.icon }))
);

function getTimeMeta(key) {
  return ALL_TIME_OPTIONS.find((o) => o.key === key) || ALL_TIME_OPTIONS.find((o) => o.key === 'rapid10');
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
  const byW = { p: 0, b: 0, n: 0, r: 0, q: 0 };
  const byB = { p: 0, b: 0, n: 0, r: 0, q: 0 };
  for (const t of ['p', 'b', 'n', 'r', 'q']) {
    byW[t] = Math.max(0, START_COUNTS[t] - alive.b[t]);
    byB[t] = Math.max(0, START_COUNTS[t] - alive.w[t]);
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

function sqToFR(sq) {
  return { f: FILES.indexOf(sq[0]), r: Number(sq[1]) - 1 };
}

function frToSq(f, r) {
  if (f < 0 || f > 7 || r < 0 || r > 7) return null;
  return FILES[f] + (r + 1);
}

/**
 * Calcula destinos pseudo-legales para premoves (estilo Chess.com/Lichess).
 */
function getPremoveTargets(chess, sq, color) {
  const cell = chess.get(sq);
  if (!cell || cell.color !== color) return [];
  const { f, r } = sqToFR(sq);
  const out = [];
  const add = (nf, nr, flags = 'n', promotion = false) => {
    const to = frToSq(nf, nr);
    if (!to || to === sq) return;
    if (promotion) {
      out.push({ from: sq, to, flags, promotion: 'q' });
    } else {
      out.push({ from: sq, to, flags });
    }
  };

  if (cell.type === 'p') {
    const dir = color === 'w' ? 1 : -1;
    const startRank = color === 'w' ? 1 : 6;
    const promoRank = color === 'w' ? 7 : 0;
    const nr1 = r + dir;
    if (nr1 >= 0 && nr1 <= 7) {
      const isPromo = nr1 === promoRank;
      add(f, nr1, 'n', isPromo);
      if (r === startRank) add(f, r + dir * 2, 'b', false);
      add(f - 1, nr1, 'c', isPromo);
      add(f + 1, nr1, 'c', isPromo);
    }
    return out;
  }

  if (cell.type === 'n') {
    const jumps = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
    for (const [df, dr] of jumps) add(f + df, r + dr);
    return out;
  }

  if (cell.type === 'k') {
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df === 0 && dr === 0) continue;
        add(f + df, r + dr);
      }
    }
    // Enroques (si el rey está en su casilla inicial)
    const homeRank = color === 'w' ? 0 : 7;
    if (f === 4 && r === homeRank) {
      add(6, homeRank, 'k');
      add(2, homeRank, 'q');
      add(7, homeRank, 'k');
      add(0, homeRank, 'q');
    }
    return out;
  }

  const dirs = [];
  if (cell.type === 'b' || cell.type === 'q') dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
  if (cell.type === 'r' || cell.type === 'q') dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
  for (const [df, dr] of dirs) {
    let nf = f + df;
    let nr = r + dr;
    while (nf >= 0 && nf <= 7 && nr >= 0 && nr <= 7) {
      add(nf, nr);
      nf += df;
      nr += dr;
    }
  }
  return out;
}

function getCastlingRookMove(lastMove, chess) {
  if (!lastMove) return null;
  const { from, to } = lastMove;
  const moved = chess.get(to);
  if (!moved || moved.type !== 'k') return null;
  if (from === 'e1' && to === 'g1') return { from: 'h1', to: 'f1' };
  if (from === 'e1' && to === 'c1') return { from: 'a1', to: 'd1' };
  if (from === 'e8' && to === 'g8') return { from: 'h8', to: 'f8' };
  if (from === 'e8' && to === 'c8') return { from: 'a8', to: 'd8' };
  return null;
}

export function mountChessView({ container, socket, user, onlineUsers, params }) {
  // Estado general de UI: pregame | game
  let screen = 'pregame';
  let preTab = 'invite'; // invite | history

  // Datos de pre-partida
  let tables = [];
  let users = (onlineUsers || []).filter((u) => !u.bot && !String(u.id || '').startsWith('bot_'));
  let allPlayers = [];
  let serverHistory = [];
  let historySearch = '';
  let timePref = 'rapid10';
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
  let drag = null;
  let hoverSq = null;
  let premove = null; // { from, to, promotion? }
  let premoveMode = false;
  let confirmResign = false;
  let confirmResignTimer = null;
  let lastAnimatedMoveKey = null;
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

  function canPremove() {
    const c = myColor();
    return Boolean(c && state?.status === 'playing' && isLive() && state.turn !== c);
  }

  function resetConfirmResign() {
    if (confirmResignTimer) {
      clearTimeout(confirmResignTimer);
      confirmResignTimer = null;
    }
    confirmResign = false;
  }

  function updateHoverSq(nextSq) {
    if (hoverSq === nextSq) return;
    const boardEl = container.querySelector('#chBoard');
    if (hoverSq && boardEl) {
      boardEl.querySelector(`[data-sq="${hoverSq}"]`)?.classList.remove('drag-over');
    }
    hoverSq = nextSq;
    if (hoverSq && boardEl && drag?.active) {
      boardEl.querySelector(`[data-sq="${hoverSq}"]`)?.classList.add('drag-over');
    }
  }

  function clearAnnotations() {
    if (!arrows.length && !highlights.size && !rightDrag) return;
    arrows = [];
    highlights.clear();
    rightDrag = null;
    renderArrows();
  }

  /* ====================
     SHELL PERSISTENTE: TABLERO FULL-HEIGHT IZQUIERDA + PANEL DERECHA
     ==================== */

  function mountShell() {
    container.innerHTML = `
      <div class="ch-game theme-${boardTheme}" id="chGameRoot">
        <div class="ch-board-col">
          <div class="ch-board-wrap" id="chBoardWrap">
            <div class="ch-board" id="chBoard"></div>
            <svg class="ch-arrows" id="chArrows" viewBox="0 0 100 100" aria-hidden="true"></svg>
            <div class="ch-overlay hidden" id="chPromo"></div>
            <div class="ch-overlay hidden" id="chResult"></div>
          </div>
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

  function renderBoard(animateMove = false) {
    const boardEl = container.querySelector('#chBoard');
    if (!boardEl) return;

    const isPre = screen === 'pregame' || !state;
    const isFlipped = isPre ? false : flipped;
    const { chess, lastMove } = getDisplayedPosition();
    const board = chess.board();
    const checkSq = !isPre && chess.inCheck() ? findKingSq(chess, chess.turn()) : null;
    const targets = new Map(isPre ? [] : legalTargets.map((m) => [m.to, m]));
    const myCol = isPre ? null : myColor();
    const canInteract = !isPre && myCol && state.status === 'playing' && isLive();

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
        if (!isPre && premove && (premove.from === sq || premove.to === sq)) cls.push('premove');
        if (!isPre && selectedSq === sq) cls.push('sel');
        if (checkSq === sq) cls.push('check');
        if (canInteract && cell && cell.color === myCol) cls.push('movable');
        if (drag?.active && hoverSq === sq) cls.push('drag-over');
        const mv = targets.get(sq);
        if (mv) {
          const isCapture = Boolean(cell) || (typeof mv.flags === 'string' && mv.flags.includes('e'));
          cls.push(premoveMode ? 'pm-dot' : (isCapture ? 'cap' : 'dot'));
          if (premoveMode && isCapture) cls.push('pm-cap');
        }

        html += `
          <div class="${cls.join(' ')}" data-sq="${sq}">
            ${ci === 0 ? `<span class="coord r">${8 - r}</span>` : ''}
            ${ri === 7 ? `<span class="coord f">${FILES[c]}</span>` : ''}
            ${cell ? `<div class="piece${!isPre && selectedSq === sq ? ' piece-selected' : ''}">${getPieceSvg(cell.color, cell.type)}</div>` : ''}
          </div>
        `;
      }
    }
    boardEl.innerHTML = html;

    // Animación FLIP suave de la última jugada (y de la torre en enroque)
    if (animateMove && !isPre && lastMove) {
      const rect = boardEl.getBoundingClientRect();
      const sqSize = rect.width / 8;
      if (sqSize > 0) {
        const slidePiece = (fromSq, toSq) => {
          const el = boardEl.querySelector(`[data-sq="${toSq}"] .piece`);
          if (!el) return;
          const p1 = sqToFR(fromSq);
          const p2 = sqToFR(toSq);
          const c1 = isFlipped ? 7 - p1.f : p1.f;
          const r1 = isFlipped ? p1.r : 7 - p1.r;
          const c2 = isFlipped ? 7 - p2.f : p2.f;
          const r2 = isFlipped ? p2.r : 7 - p2.r;
          const dx = (c1 - c2) * sqSize;
          const dy = (r1 - r2) * sqSize;
          el.style.transition = 'none';
          el.style.transform = `translate(${dx}px, ${dy}px)`;
          el.style.zIndex = '6';
          void el.offsetWidth;
          el.style.transition = 'transform 165ms cubic-bezier(0.22, 1, 0.36, 1)';
          el.style.transform = 'translate(0, 0)';
        };
        slidePiece(lastMove.from, lastMove.to);
        const rookMove = getCastlingRookMove(lastMove, chess);
        if (rookMove) slidePiece(rookMove.from, rookMove.to);
      }
    }

    renderArrows();
  }

  function renderArrows() {
    const svg = container.querySelector('#chArrows');
    if (!svg) return;
    const isFlipped = screen === 'pregame' || !state ? false : flipped;

    let inner = '';

    for (const [sq, colorKey] of highlights.entries()) {
      const pt = sqToCoords(sq, isFlipped);
      const col = ARROW_COLORS[colorKey] || ARROW_COLORS.green;
      inner += `<circle cx="${pt.x}" cy="${pt.y}" r="5.3" fill="none" stroke="${col}" stroke-width="0.95" />`;
    }

    const list = rightDrag && rightDrag.from !== rightDrag.to ? [...arrows, rightDrag] : arrows;
    for (const a of list) {
      const p1 = sqToCoords(a.from, isFlipped);
      const p2 = sqToCoords(a.to, isFlipped);
      const fr1 = sqToFR(a.from);
      const fr2 = sqToFR(a.to);
      const df = Math.abs(fr2.f - fr1.f);
      const dr = Math.abs(fr2.r - fr1.r);
      const isKnightL = (df === 1 && dr === 2) || (df === 2 && dr === 1);
      const col = ARROW_COLORS[a.color] || ARROW_COLORS.green;

      const startOffset = 2.6;
      const headLen = 4.2;
      const headHalf = 2.5;
      const shaftWidth = 1.9;

      if (isKnightL) {
        // Flecha en L: tramo largo primero, codo de 90° redondeado, tramo corto hacia la punta
        const elbow = df === 2 ? { x: p2.x, y: p1.y } : { x: p1.x, y: p2.y };
        const d1x = elbow.x - p1.x;
        const d1y = elbow.y - p1.y;
        const l1 = Math.hypot(d1x, d1y);
        const u1x = d1x / l1;
        const u1y = d1y / l1;

        const d2x = p2.x - elbow.x;
        const d2y = p2.y - elbow.y;
        const l2 = Math.hypot(d2x, d2y);
        const u2x = d2x / l2;
        const u2y = d2y / l2;

        const sx = p1.x + u1x * startOffset;
        const sy = p1.y + u1y * startOffset;
        const tipX = p2.x - u2x * 0.4;
        const tipY = p2.y - u2y * 0.4;
        const bx = tipX - u2x * headLen;
        const by = tipY - u2y * headLen;

        const px = -u2y;
        const py = u2x;

        const pts = [
          `${tipX},${tipY}`,
          `${bx + px * headHalf},${by + py * headHalf}`,
          `${bx - px * headHalf},${by - py * headHalf}`,
        ].join(' ');

        inner += `
          <polyline points="${sx},${sy} ${elbow.x},${elbow.y} ${bx},${by}" fill="none" stroke="${col}" stroke-width="${shaftWidth}" stroke-linejoin="round" stroke-linecap="butt" />
          <polygon points="${pts}" fill="${col}" />
        `;
      } else {
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const len = Math.hypot(dx, dy);
        if (len < 1) continue;

        const ux = dx / len;
        const uy = dy / len;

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
    }

    svg.innerHTML = inner;
  }

  /* ====================
     ESTADO 1: PRE-PARTIDA (2 PESTAÑAS: INVITAR + HISTORIAL)
     ==================== */

  function renderPreSide() {
    const side = container.querySelector('#chSide');
    if (!side) return;
    side.className = 'ch-side';

    side.innerHTML = `
      <div class="ch-pre-tabs cols-2">
        <button type="button" class="${preTab === 'invite' ? 'active' : ''}" data-ptab="invite">
          <span class="ch-ic">${ICONS.plusSquare}</span>
          <span>Invitar</span>
        </button>
        <button type="button" class="${preTab === 'history' ? 'active' : ''}" data-ptab="history">
          <span class="ch-ic">${ICONS.history}</span>
          <span>Historial</span>
        </button>
      </div>
      <div class="ch-pre-body" id="chPreBody"></div>
    `;

    side.querySelectorAll('[data-ptab]').forEach((btn) => {
      btn.onclick = () => {
        preTab = btn.dataset.ptab;
        renderPreSide();
        if (preTab === 'history') fetchHistory();
        if (preTab === 'invite') fetchPlayers();
      };
    });

    if (preTab === 'invite') renderPreInvite();
    else renderPreHistory();
  }

  function buildPlayersMap() {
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
    return map;
  }

  function renderPrePlayersList() {
    const el = container.querySelector('#chPrePlayers');
    if (!el) return;

    const map = buildPlayersMap();
    const list = Array.from(map.values())
      .filter((p) => p.id !== user.id)
      .sort((a, b) => {
        if (a.online !== b.online) return a.online ? -1 : 1;
        return a.username.localeCompare(b.username);
      });

    if (!list.length) {
      el.innerHTML = `<div class="ch-empty-center">No hay más jugadores en el servidor todavía.</div>`;
      return;
    }

    el.innerHTML = list
      .map((p) => {
        const isSel = selectedOpponent?.id === p.id;
        return `
          <button
            type="button"
            class="ch-inv-player ${isSel ? 'selected' : ''} ${p.online ? '' : 'offline'}"
            data-pick="${escapeHtml(p.id)}"
            ${p.online ? '' : 'disabled'}
            title="${p.online ? 'Seleccionar para retar' : 'Desconectado'}"
          >
            <div class="ch-row-user">
              ${avatarHtml(p)}
              <span class="ch-pname">${escapeHtml(p.username)}</span>
              <span class="ch-dim">(${p.elo ?? 1000})</span>
            </div>
            <span class="ch-status-dot ${p.online ? 'on' : 'off'}"></span>
          </button>
        `;
      })
      .join('');

    el.querySelectorAll('[data-pick]').forEach((btn) => {
      btn.onclick = () => {
        const p = map.get(btn.dataset.pick);
        if (!p || !p.online) return;
        selectedOpponent = selectedOpponent?.id === p.id ? null : p;
        renderPrePlayersList();
        const cta = container.querySelector('#btnCreate');
        if (cta) cta.textContent = selectedOpponent ? `Retar a ${selectedOpponent.username}` : 'Crear partida';
      };
    });
  }

  function renderPreInvite() {
    const body = container.querySelector('#chPreBody');
    if (!body) return;

    const myOpen = tables.find(
      (t) => t.status !== 'finished' && (t.white?.userId === user.id || t.black?.userId === user.id)
    );

    body.innerHTML = `
      <div class="ch-pre-invite-layout">
        ${myOpen ? `
          <button class="ch-resume" id="btnResume">
            <span>${myOpen.status === 'waiting' ? 'Mesa esperando rival' : 'Partida en curso'}</span>
            <strong>Volver</strong>
          </button>
        ` : ''}

        <div class="ch-pre-players-section">
          <div class="ch-section-head">
            <span class="ch-label">Jugadores</span>
          </div>
          <div class="ch-inv-players-list" id="chPrePlayers"></div>
        </div>

        <div class="ch-open-tables-slot" id="chOpenTablesSlot"></div>

        <div class="ch-pre-controls-bottom">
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

          <button class="ch-cta" id="btnCreate">
            ${selectedOpponent ? `Retar a ${escapeHtml(selectedOpponent.username)}` : 'Crear partida'}
          </button>
        </div>
      </div>
    `;

    const resumeBtn = body.querySelector('#btnResume');
    if (resumeBtn && myOpen) resumeBtn.onclick = () => joinTable(myOpen.id, false);

    body.querySelectorAll('[data-time]').forEach((b) => {
      b.onclick = () => {
        timePref = b.dataset.time;
        body.querySelectorAll('[data-time]').forEach((x) => x.classList.toggle('active', x === b));
      };
    });

    body.querySelector('#btnCreate').onclick = () => {
      if (selectedOpponent) challengeUser(selectedOpponent.id);
      else createAndEnter();
    };

    renderPrePlayersList();
    renderTablesList();
  }

  function renderTablesList() {
    const slot = container.querySelector('#chOpenTablesSlot');
    if (!slot) return;
    if (!tables.length) {
      slot.innerHTML = '';
      return;
    }
    slot.innerHTML = `
      <div class="ch-open-tables">
        <span class="ch-label">Partidas activas</span>
        <div class="ch-list">
          ${tables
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
            .join('')}
        </div>
      </div>
    `;

    slot.querySelectorAll('[data-join]').forEach((b) => {
      b.onclick = () => joinTable(b.dataset.join, false);
    });
    slot.querySelectorAll('[data-watch]').forEach((b) => {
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

  function enterPregame(refresh = true) {
    screen = 'pregame';
    activeTableId = null;
    state = null;
    viewPly = null;
    selectedSq = null;
    legalTargets = [];
    premove = null;
    premoveMode = false;
    pendingPromo = null;
    resultDismissed = false;
    lastAnimatedMoveKey = null;
    resetConfirmResign();
    clearAnnotations();
    stopClock();
    clearDrag();

    container.querySelector('#chPromo')?.classList.add('hidden');
    container.querySelector('#chResult')?.classList.add('hidden');

    renderPreSide();
    renderBoard();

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
        if (screen === 'pregame' && preTab === 'invite') renderPrePlayersList();
      }
    });
  }

  function createAndEnter(onCreated) {
    socket.emit('chess:create', { timeControlKey: timePref, colorPref: 'random' }, (res) => {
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
     ESTADO 2: PARTIDA (RIVAL ARRIBA + PANEL MEDIO + TÚ ABAJO)
     ==================== */

  function mountGameSide() {
    const side = container.querySelector('#chSide');
    if (!side) return;
    side.className = 'ch-side in-game';

    side.innerHTML = `
      <div class="ch-side-player" id="chTopPlayer"></div>

      <div class="ch-mid-card">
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

        <div class="ch-moves-head">Jugadas</div>

        <div class="ch-panel-body" id="chTabMoves">
          <div class="ch-moves" id="chMoves"></div>
          <div class="ch-nav">
            <button id="navFirst" title="Inicio">${ICONS.chevronsLeft}</button>
            <button id="navPrev" title="Anterior">${ICONS.chevronLeft}</button>
            <button id="navNext" title="Siguiente">${ICONS.chevronRight}</button>
            <button id="navLast" title="En vivo">${ICONS.chevronsRight}</button>
          </div>
        </div>

        <div class="ch-controls" id="chControls"></div>
      </div>

      <div class="ch-side-player" id="chBottomPlayer"></div>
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
      renderSidePlayers();
    };

    side.querySelector('#btnMute').onclick = (e) => {
      e.currentTarget.innerHTML = sounds.toggleMute() ? ICONS.volumeOff : ICONS.volumeOn;
    };

    side.querySelector('#btnDrawYes').onclick = () => socket.emit('chess:draw_response', { accept: true });
    side.querySelector('#btnDrawNo').onclick = () => socket.emit('chess:draw_response', { accept: false });

    side.querySelector('#navFirst').onclick = () => setPly(0);
    side.querySelector('#navPrev').onclick = () => setPly(Math.max(0, currentPly() - 1));
    side.querySelector('#navNext').onclick = () => setPly(Math.min(state.history.length, currentPly() + 1));
    side.querySelector('#navLast').onclick = () => setPly(null);
  }

  function renderSidePlayers() {
    if (screen !== 'game' || !state) return;
    const topEl = container.querySelector('#chTopPlayer');
    const botEl = container.querySelector('#chBottomPlayer');
    if (!topEl || !botEl) return;

    const pos = getDisplayedPosition();
    const mat = computeMaterial(pos.chess);
    const topColor = flipped ? 'w' : 'b';
    const botColor = flipped ? 'b' : 'w';

    function paint(el, color) {
      const p = color === 'w' ? state.white : state.black;
      const active = state.status === 'playing' && state.turn === color;
      const clockMs = getClockMs(color);
      const capturedCounts = color === 'w' ? mat.byW : mat.byB;
      const capturedColor = color === 'w' ? 'b' : 'w';
      const adv = color === 'w' ? mat.diff : -mat.diff;
      const eloCh = p && state.eloChanges?.[p.userId];
      const deltaHtml = eloCh
        ? `<span class="ch-delta ${eloCh.delta >= 0 ? 'pos' : 'neg'}">${eloCh.delta >= 0 ? '+' : ''}${eloCh.delta}</span>`
        : '';
      const spriteHtml = capturedSpriteHtml(capturedColor, capturedCounts);

      el.className = `ch-side-player ${active ? 'turn' : ''}`;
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
              ${spriteHtml ? `<span class="ch-cap-group">${spriteHtml}</span>` : ''}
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
    premove = null;
    premoveMode = false;
    pendingPromo = null;
    resultDismissed = false;
    lastAnimatedMoveKey = null;
    resetConfirmResign();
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
    renderSidePlayers();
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

    const controls = container.querySelector('#chControls');
    if (c && state.status === 'playing') {
      if (confirmResign) {
        controls.innerHTML = `
          <button class="ch-ctrl-btn danger-solid" id="btnResignConfirm">
            <span class="ch-ic sm">${ICONS.flag}</span>
            <span>¿Confirmar rendición?</span>
          </button>
          <button class="ch-ctrl-btn compact" id="btnResignCancel" title="Cancelar">
            <span class="ch-ic sm">${ICONS.x}</span>
          </button>
        `;
        controls.querySelector('#btnResignConfirm').onclick = () => {
          resetConfirmResign();
          socket.emit('chess:resign');
        };
        controls.querySelector('#btnResignCancel').onclick = () => {
          resetConfirmResign();
          renderSide();
        };
      } else {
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
          confirmResign = true;
          confirmResignTimer = setTimeout(() => {
            confirmResign = false;
            renderSide();
          }, 4000);
          renderSide();
        };
      }
    } else if (c && state.status === 'finished') {
      resetConfirmResign();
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

  function renderGameAll(animateMove = false) {
    renderBoard(animateMove);
    renderSidePlayers();
    renderSide();
  }

  /* ====================
     MOVIMIENTOS, PREMOVES Y FLECHAS
     ==================== */

  function queuePremove(from, to, promotion) {
    premove = { from, to, promotion: promotion || undefined };
    selectedSq = null;
    legalTargets = [];
    premoveMode = false;
    clearAnnotations();
    renderBoard();
  }

  function sendMove(from, to, promotion) {
    selectedSq = null;
    legalTargets = [];
    premoveMode = false;
    premove = null;
    clearAnnotations();
    renderBoard();
    socket.emit('chess:move', { from, to, promotion });
  }

  function openPromo(from, to, color, isPremove = false) {
    const promoEl = container.querySelector('#chPromo');
    pendingPromo = { from, to, isPremove };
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
        if (!mv) return;
        if (mv.isPremove) queuePremove(mv.from, mv.to, b.dataset.p);
        else sendMove(mv.from, mv.to, b.dataset.p);
      };
    });
  }

  function cancelSelectionOrPremove() {
    let changed = false;
    if (drag) {
      clearDrag();
      changed = true;
    }
    if (pendingPromo) {
      pendingPromo = null;
      container.querySelector('#chPromo')?.classList.add('hidden');
      changed = true;
    }
    if (selectedSq !== null || legalTargets.length) {
      selectedSq = null;
      legalTargets = [];
      premoveMode = false;
      changed = true;
    } else if (premove) {
      premove = null;
      changed = true;
    }
    if (changed) renderBoard();
    return changed;
  }

  function handleSquareClick(sq) {
    const myTurn = isMyTurn();
    const pmTurn = canPremove();
    if (!myTurn && !pmTurn) return;
    const chess = new Chess(state.fen);
    const cell = chess.get(sq);
    const color = myColor();

    if (selectedSq) {
      const hits = legalTargets.filter((m) => m.to === sq);
      if (hits.length) {
        if (hits.some((m) => m.promotion)) return openPromo(selectedSq, sq, color, !myTurn);
        if (myTurn) return sendMove(selectedSq, sq);
        return queuePremove(selectedSq, sq);
      }
    }

    if (cell && cell.color === color) {
      selectedSq = sq;
      premoveMode = !myTurn;
      legalTargets = myTurn ? chess.moves({ square: sq, verbose: true }) : getPremoveTargets(chess, sq, color);
    } else {
      selectedSq = null;
      legalTargets = [];
      premoveMode = false;
      if (pmTurn && premove) premove = null;
    }
    renderBoard();
  }

  function onPointerDown(e) {
    const sqEl = e.target.closest('[data-sq]');
    if (!sqEl) return;
    const sq = sqEl.dataset.sq;

    if (e.button === 2) {
      e.preventDefault();
      // Click derecho con pieza seleccionada, drag, promoción o premove => cancelar primero
      if (cancelSelectionOrPremove()) return;
      rightDrag = { from: sq, to: sq, color: getArrowColorKey(e) };
      renderArrows();
      return;
    }

    if (e.button !== 0 && e.pointerType === 'mouse') return;

    clearAnnotations();

    if (screen !== 'game') return;
    const myTurn = isMyTurn();
    const pmTurn = canPremove();
    if (!myTurn && !pmTurn) return;

    const promoEl = container.querySelector('#chPromo');
    if (promoEl && !promoEl.classList.contains('hidden')) return;

    const chess = new Chess(state.fen);
    const cell = chess.get(sq);
    const color = myColor();

    if (cell && cell.color === color) {
      selectedSq = sq;
      premoveMode = !myTurn;
      legalTargets = myTurn ? chess.moves({ square: sq, verbose: true }) : getPremoveTargets(chess, sq, color);
      renderBoard();
      const boardEl = container.querySelector('#chBoard');
      const src = boardEl.querySelector(`[data-sq="${sq}"] .piece`);
      if (!src) return;
      drag = { from: sq, x: e.clientX, y: e.clientY, active: false, ghost: null, src, color, type: cell.type, isPremove: !myTurn };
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
      drag.src.style.opacity = '0.22';
      container.querySelector('#chBoard')?.classList.add('is-dragging');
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
      const targetSq = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-sq]')?.dataset.sq || null;
      updateHoverSq(targetSq);
    }
  }

  function clearDrag() {
    if (!drag) return;
    if (drag.ghost) drag.ghost.remove();
    if (drag.src) drag.src.style.opacity = '';
    container.querySelector('#chBoard')?.classList.remove('is-dragging');
    updateHoverSq(null);
    drag = null;
  }

  function onPointerUp(e) {
    if (rightDrag) {
      const { from, to, color } = rightDrag;
      const finalSq = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-sq]')?.dataset.sq || to;
      rightDrag = null;
      if (finalSq === from) {
        if (highlights.get(from) === color) highlights.delete(from);
        else highlights.set(from, color);
      } else {
        const idx = arrows.findIndex((a) => a.from === from && a.to === finalSq && a.color === color);
        if (idx >= 0) arrows.splice(idx, 1);
        else {
          const sameIdx = arrows.findIndex((a) => a.from === from && a.to === finalSq);
          if (sameIdx >= 0) arrows.splice(sameIdx, 1);
          arrows.push({ from, to: finalSq, color });
        }
      }
      renderArrows();
      return;
    }

    if (!drag) return;
    const { from, active, color, isPremove } = drag;
    clearDrag();
    if (!active) return;

    const targetSq = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-sq]')?.dataset.sq;
    if (targetSq && targetSq !== from) {
      const hits = legalTargets.filter((m) => m.to === targetSq);
      if (hits.length) {
        if (hits.some((m) => m.promotion)) openPromo(from, targetSq, color, isPremove);
        else if (isPremove) queuePremove(from, targetSq);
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
    fetchHistory();
  }

  function onState(newState) {
    if (screen !== 'game' || newState.id !== activeTableId) return;
    state = newState;
    syncedAt = performance.now();

    if (!flippedManual && myColor() === 'b') flipped = true;

    if (lastStatus === 'finished' && newState.status === 'playing') {
      resultDismissed = false;
      premove = null;
      lastAnimatedMoveKey = null;
      resetConfirmResign();
      clearAnnotations();
    }

    const hadNewMove = newState.history.length > lastHistLen && lastHistLen >= 0;
    const moveKey = newState.lastMove ? `${newState.history.length}:${newState.lastMove.from}-${newState.lastMove.to}` : null;
    const shouldAnimate = Boolean(hadNewMove && moveKey && moveKey !== lastAnimatedMoveKey && isLive());
    if (moveKey) lastAnimatedMoveKey = moveKey;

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

    if (newState.status !== 'playing') {
      premove = null;
      resetConfirmResign();
    }

    renderGameAll(shouldAnimate);

    // Ejecutar premove en cola si ya es mi turno
    if (premove && newState.status === 'playing' && newState.turn === myColor()) {
      const pm = premove;
      premove = null;
      try {
        const test = new Chess(newState.fen);
        const mv = test.move({ from: pm.from, to: pm.to, promotion: pm.promotion || undefined });
        if (mv) {
          socket.emit('chess:move', { from: pm.from, to: pm.to, promotion: pm.promotion || undefined });
          return;
        }
      } catch {
        // Premove ilegal tras la jugada rival: se descarta en silencio
      }
      renderBoard();
    }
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
      if (screen === 'pregame' && preTab === 'invite') renderPrePlayersList();
      if (screen === 'game') renderWaitInvite();
    },
    destroy() {
      stopClock();
      resetConfirmResign();
      clearDrag();
      socket.off('chess:tables', onTables);
      socket.off('chess:state', onState);
      socket.off('chess:history:updated', onHistoryUpdated);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    },
  };
}
