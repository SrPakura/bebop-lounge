import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { calcElo1v1, calcEloVsHouse, calcEloMultiplayer } from './elo.js';
import { d1Enabled, d1Query } from './d1.js';
import {
  INITIAL_CASINO_BALANCE,
  LOAN_ELIGIBLE_BALANCE_THRESHOLD,
  currentMonthKey,
  applyFairPlaySettlement,
} from './games/fairPlay.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '../data');
const DATA_FILE = path.join(DATA_DIR, 'stats.json');
const MAX_RECENT = 30;
const MAX_CHESS_HISTORY = 200;
const LOAN_AMOUNT = 1000;
const LOAN_PENALTY_ELO = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

function emptyGame(withEuro = false) {
  const base = { elo: 1000, wins: 0, losses: 0, draws: 0, streak: 0, bestStreak: 0 };
  return withEuro ? { ...base, netEuro: 0, joins: 0 } : base;
}

function emptyCasino() {
  return {
    balance: INITIAL_CASINO_BALANCE,
    debt: 0,
    elo: 1000,
    wins: 0,
    losses: 0,
    draws: 0,
    streak: 0,
    bestStreak: 0,
    loansTaken: 0,
    loanAllInAvailable: false,
    lastLoanPenaltyAt: Date.now(),
    lastResetMonth: currentMonthKey(),
  };
}

function ensureCasinoShape(profile) {
  if (!profile.casino) {
    const bjElo = profile.games?.blackjack?.elo ?? 1000;
    const pkElo = profile.games?.poker?.elo ?? 1000;
    const avgElo = Math.round((bjElo + pkElo) / 2);
    profile.casino = {
      ...emptyCasino(),
      elo: avgElo || 1000,
    };
  }
  const c = profile.casino;
  if (!Number.isFinite(c.balance)) c.balance = INITIAL_CASINO_BALANCE;
  if (!Number.isFinite(c.debt) || c.debt < 0) c.debt = 0;
  if (!Number.isFinite(c.elo)) c.elo = 1000;
  if (!Number.isFinite(c.wins)) c.wins = 0;
  if (!Number.isFinite(c.losses)) c.losses = 0;
  if (!Number.isFinite(c.draws)) c.draws = 0;
  if (!Number.isFinite(c.streak)) c.streak = 0;
  if (!Number.isFinite(c.bestStreak)) c.bestStreak = 0;
  if (!Number.isFinite(c.loansTaken)) c.loansTaken = 0;
  if (typeof c.loanAllInAvailable !== 'boolean') c.loanAllInAvailable = false;
  if (!Number.isFinite(c.lastLoanPenaltyAt)) c.lastLoanPenaltyAt = Date.now();
  if (typeof c.lastResetMonth !== 'string' || !/^\d{4}-\d{2}$/.test(c.lastResetMonth)) {
    c.lastResetMonth = currentMonthKey();
  }
  return c;
}

function applyMonthlyReset(profile, now = Date.now()) {
  const c = ensureCasinoShape(profile);
  const month = currentMonthKey(now);
  if (c.lastResetMonth === month) return false;

  const prevBalance = c.balance;
  const prevDebt = c.debt;
  c.balance = INITIAL_CASINO_BALANCE;
  c.debt = 0;
  c.loanAllInAvailable = false;
  c.lastLoanPenaltyAt = now;
  c.lastResetMonth = month;

  if (prevBalance !== INITIAL_CASINO_BALANCE || prevDebt > 0) {
    pushRecent(profile, {
      game: 'casino',
      result: 'd',
      eloDelta: 0,
      euroDelta: INITIAL_CASINO_BALANCE - prevBalance,
      opponent: `Reinicio mensual (${month})`,
    });
  }
  return true;
}

function applyDailyLoanPenalty(profile, now = Date.now()) {
  const c = ensureCasinoShape(profile);
  if (c.debt <= 0) {
    c.lastLoanPenaltyAt = now;
    return 0;
  }
  const elapsed = now - c.lastLoanPenaltyAt;
  const days = Math.floor(elapsed / DAY_MS);
  if (days <= 0) return 0;

  const penalty = days * LOAN_PENALTY_ELO;
  const prevElo = c.elo;
  c.elo = Math.max(100, c.elo - penalty);
  const actualDelta = c.elo - prevElo;
  c.lastLoanPenaltyAt += days * DAY_MS;

  pushRecent(profile, {
    game: 'casino',
    result: 'l',
    eloDelta: actualDelta,
    euroDelta: 0,
    opponent: `Préstamo (${days}d sin pagar)`,
  });
  return actualDelta;
}

function emptyProfile(user) {
  return {
    id: user.id,
    username: user.username,
    avatar: user.avatar || null,
    games: {
      chess: emptyGame(false),
      blackjack: emptyGame(true),
      poker: emptyGame(true),
      roulette: emptyGame(true),
      bombparty: emptyGame(false),
      futbolin: emptyGame(false),
      jenga: emptyGame(false),
    },
    casino: emptyCasino(),
    h2h: {}, // opponentId -> { id, username, avatar, chess: { w, l, d }, poker: { w, l, d } }
    recent: [],
  };
}

let db = { users: {}, chessHistory: [], casinoMeta: { rescuePool: 0 } };

function ensureCasinoMeta() {
  if (!db.casinoMeta || typeof db.casinoMeta !== 'object') db.casinoMeta = { rescuePool: 0 };
  if (!Number.isFinite(db.casinoMeta.rescuePool) || db.casinoMeta.rescuePool < 0) db.casinoMeta.rescuePool = 0;
  return db.casinoMeta;
}

function applyPoolDelta(tax, cashback) {
  const meta = ensureCasinoMeta();
  if (tax > 0) meta.rescuePool += tax;
  if (cashback > 0) meta.rescuePool = Math.max(0, meta.rescuePool - cashback);
  return meta.rescuePool;
}

function load() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(DATA_FILE)) {
      db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      if (!db.users) db.users = {};
      if (!Array.isArray(db.chessHistory)) db.chessHistory = [];
      ensureCasinoMeta();
    }
  } catch (err) {
    console.error('Error cargando stats.json:', err);
    db = { users: {}, chessHistory: [], casinoMeta: { rescuePool: 0 } };
  }
}

function persist() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmp, DATA_FILE);
  } catch (err) {
    console.error('Error guardando stats.json:', err);
  }
  scheduleD1Flush();
}

/* ========================
   Sincronización con Cloudflare D1
   (stats.json queda como copia local/fallback)
   ======================== */

const syncedUsers = new Map(); // userId -> JSON ya guardado en D1
const syncedChess = new Set(); // ids de partidas ya guardadas en D1
let d1Ready = false;
let flushTimer = null;
let flushing = false;
let flushAgain = false;

function isBotUser(u) {
  return Boolean(u?.bot) || String(u?.id || '').startsWith('bot_');
}

async function loadFromD1() {
  if (!d1Enabled) return;
  try {
    const rows = await d1Query('SELECT id, data FROM users');
    if (rows.length > 0) {
      const users = {};
      for (const r of rows) {
        users[r.id] = JSON.parse(r.data);
        syncedUsers.set(r.id, r.data);
      }
      db.users = users;
      const hist = await d1Query('SELECT id, data FROM chess_history ORDER BY ts DESC LIMIT ?', [MAX_CHESS_HISTORY]);
      db.chessHistory = hist.map((h) => {
        syncedChess.add(h.id);
        return JSON.parse(h.data);
      });
      console.log(`D1: cargados ${rows.length} usuarios y ${hist.length} partidas.`);
    } else {
      console.log('D1 vacía: migrando datos de stats.json...');
    }
    d1Ready = true;
    await flushD1();
  } catch (err) {
    d1Ready = false;
    console.error('D1 no disponible, se usa stats.json local:', err.message);
  }
}

async function flushD1() {
  if (!d1Ready) return;
  if (flushing) {
    flushAgain = true;
    return;
  }
  flushing = true;
  try {
    do {
      flushAgain = false;
      for (const u of Object.values(db.users)) {
        if (isBotUser(u)) continue;
        const json = JSON.stringify(u);
        if (syncedUsers.get(u.id) === json) continue;
        await d1Query(
          `INSERT INTO users (id, username, is_bot, data, updated_at) VALUES (?, ?, 0, ?, ?)
           ON CONFLICT(id) DO UPDATE SET username = excluded.username, data = excluded.data, updated_at = excluded.updated_at`,
          [u.id, u.username || '', json, Date.now()],
        );
        syncedUsers.set(u.id, json);
      }
      for (const h of db.chessHistory || []) {
        if (syncedChess.has(h.id)) continue;
        await d1Query('INSERT OR IGNORE INTO chess_history (id, ts, data) VALUES (?, ?, ?)', [h.id, h.ts || Date.now(), JSON.stringify(h)]);
        syncedChess.add(h.id);
      }
    } while (flushAgain);
  } catch (err) {
    console.error('D1: error sincronizando (se reintentará):', err.message);
    flushTimer = setTimeout(flushD1, 15_000);
  } finally {
    flushing = false;
  }
}

function scheduleD1Flush() {
  if (!d1Ready || flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushD1();
  }, 1500);
}

async function shutdownFlush() {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  await flushD1();
  process.exit(0);
}
process.on('SIGTERM', shutdownFlush);
process.on('SIGINT', shutdownFlush);

function ensureUserSync(user) {
  if (!db.users[user.id]) {
    db.users[user.id] = emptyProfile(user);
    if (user.bot) db.users[user.id].bot = true;
  } else {
    db.users[user.id].username = user.username || db.users[user.id].username;
    if (user.avatar !== undefined) db.users[user.id].avatar = user.avatar;
    if (user.bot) db.users[user.id].bot = true;
  }
  const p = db.users[user.id];
  if (!p.games) p.games = {};
  if (!p.games.chess) p.games.chess = emptyGame(false);
  if (!p.games.blackjack) p.games.blackjack = emptyGame(true);
  if (!p.games.poker) p.games.poker = emptyGame(true);
  if (!p.games.roulette) p.games.roulette = emptyGame(true);
  if (!p.games.bombparty) p.games.bombparty = emptyGame(false);
  if (!p.games.futbolin) p.games.futbolin = emptyGame(false);
  if (!p.games.jenga) p.games.jenga = emptyGame(false);
  ensureCasinoShape(p);
  applyMonthlyReset(p);
  applyDailyLoanPenalty(p);
  return p;
}

function applyOutcome(stats, outcome) {
  if (outcome === 'w') {
    stats.wins++;
    stats.streak = stats.streak >= 0 ? stats.streak + 1 : 1;
    stats.bestStreak = Math.max(stats.bestStreak, stats.streak);
  } else if (outcome === 'l') {
    stats.losses++;
    stats.streak = stats.streak <= 0 ? stats.streak - 1 : -1;
  } else {
    stats.draws++;
  }
}

function updateH2H(profile, opponent, game, outcome) {
  if (!profile.h2h[opponent.id]) {
    profile.h2h[opponent.id] = {
      id: opponent.id,
      username: opponent.username,
      avatar: opponent.avatar || null,
      chess: { w: 0, l: 0, d: 0 },
      poker: { w: 0, l: 0, d: 0 },
    };
  }
  const entry = profile.h2h[opponent.id];
  entry.username = opponent.username;
  entry.avatar = opponent.avatar || entry.avatar;
  if (!entry[game]) entry[game] = { w: 0, l: 0, d: 0 };
  entry[game][outcome]++;
}

function pushRecent(profile, entry) {
  profile.recent.unshift({ ...entry, ts: Date.now() });
  if (profile.recent.length > MAX_RECENT) profile.recent.length = MAX_RECENT;
}

load();
await loadFromD1();

export const store = {
  async ensureUser(user) {
    const p = ensureUserSync(user);
    persist();
    return p;
  },

  async getProfile(userId) {
    return db.users[userId] || null;
  },

  async getAllUsers() {
    return Object.values(db.users)
      .filter((u) => !u.bot && !String(u.id || '').startsWith('bot_'))
      .map((u) => ({
        id: u.id,
        username: u.username,
        avatar: u.avatar || null,
        elo: u.games?.chess?.elo ?? 1000,
      }));
  },

  async getChessHistory(limit = 100) {
    return (db.chessHistory || []).slice(0, limit);
  },

  async getLeaderboard(game = 'chess', limit = 20) {
    if (game === 'casino') {
      return Object.values(db.users)
        .filter((u) => !isBotUser(u))
        .map((u) => {
          const c = ensureCasinoShape(u);
          return {
            id: u.id,
            username: u.username,
            avatar: u.avatar,
            ...c,
          };
        })
        .sort((a, b) => b.elo - a.elo)
        .slice(0, limit);
    }
    const key = ['chess', 'blackjack', 'poker', 'roulette', 'bombparty', 'futbolin', 'jenga'].includes(game) ? game : 'chess';
    return Object.values(db.users)
      .filter((u) => !isBotUser(u))
      .map((u) => ({
        id: u.id,
        username: u.username,
        avatar: u.avatar,
        ...(u.games?.[key] || emptyGame(key !== 'chess')),
      }))
      .sort((a, b) => b.elo - a.elo)
      .slice(0, limit);
  },

  async recordJoinTable(user, game) {
    if (game !== 'blackjack' && game !== 'poker' && game !== 'roulette') return null;
    const p = ensureUserSync(user);
    p.games[game].joins++;
    persist();
    return p;
  },

  async getCasinoState(user) {
    const p = ensureUserSync(user);
    const c = ensureCasinoShape(p);
    const meta = ensureCasinoMeta();
    return {
      balance: c.balance,
      debt: c.debt,
      elo: c.elo,
      wins: c.wins,
      losses: c.losses,
      draws: c.draws,
      streak: c.streak,
      bestStreak: c.bestStreak,
      loansTaken: c.loansTaken,
      loanAllInAvailable: Boolean(c.loanAllInAvailable),
      lastLoanPenaltyAt: c.lastLoanPenaltyAt,
      lastResetMonth: c.lastResetMonth,
      rescuePool: meta.rescuePool,
    };
  },

  async getCasinoPool() {
    return ensureCasinoMeta().rescuePool;
  },

  async consumeLoanAllIn(user) {
    const p = ensureUserSync(user);
    const c = ensureCasinoShape(p);
    if (!c.loanAllInAvailable) return false;
    c.loanAllInAvailable = false;
    persist();
    return true;
  },

  async setCasinoBalance(user, newBalance) {
    const p = ensureUserSync(user);
    const c = ensureCasinoShape(p);
    c.balance = Math.max(0, Math.round(Number(newBalance) || 0));
    persist();
    return { balance: c.balance, debt: c.debt, elo: c.elo };
  },

  async addCasinoBalance(user, delta) {
    const p = ensureUserSync(user);
    const c = ensureCasinoShape(p);
    c.balance = Math.max(0, Math.round(c.balance + (Number(delta) || 0)));
    persist();
    return { balance: c.balance, debt: c.debt, elo: c.elo };
  },

  async takeLoan(user, amount = LOAN_AMOUNT) {
    const p = ensureUserSync(user);
    const c = ensureCasinoShape(p);
    if (c.balance >= LOAN_ELIGIBLE_BALANCE_THRESHOLD) {
      return {
        error: `Solo puedes pedir un préstamo cuando tienes menos de ${LOAN_ELIGIBLE_BALANCE_THRESHOLD} €.`,
        balance: c.balance,
        debt: c.debt,
        elo: c.elo,
        loansTaken: c.loansTaken,
        loanAllInAvailable: Boolean(c.loanAllInAvailable),
        rescuePool: ensureCasinoMeta().rescuePool,
      };
    }
    const loan = Math.max(100, Math.min(5000, Math.round(Number(amount) || LOAN_AMOUNT)));
    if (c.debt === 0) c.lastLoanPenaltyAt = Date.now();
    c.balance += loan;
    c.debt += loan;
    c.loansTaken += 1;
    c.loanAllInAvailable = true;
    pushRecent(p, { game: 'casino', result: 'd', eloDelta: 0, euroDelta: loan, opponent: 'Préstamo solicitado' });
    persist();
    return {
      balance: c.balance,
      debt: c.debt,
      elo: c.elo,
      loansTaken: c.loansTaken,
      loanAllInAvailable: true,
      rescuePool: ensureCasinoMeta().rescuePool,
    };
  },

  async repayLoan(user, rawAmount) {
    const p = ensureUserSync(user);
    const c = ensureCasinoShape(p);
    if (c.debt <= 0) return { error: 'No tienes ningún préstamo pendiente.', balance: c.balance, debt: c.debt, elo: c.elo };
    if (c.balance <= 0) return { error: 'No tienes saldo suficiente para pagar.', balance: c.balance, debt: c.debt, elo: c.elo };
    const req = rawAmount ? Math.floor(Number(rawAmount)) : Math.min(c.balance, c.debt);
    const pay = Math.max(0, Math.min(req, c.balance, c.debt));
    if (pay <= 0) return { error: 'Cantidad inválida.', balance: c.balance, debt: c.debt, elo: c.elo };
    c.balance -= pay;
    c.debt -= pay;
    if (c.debt === 0) {
      c.lastLoanPenaltyAt = Date.now();
      c.loanAllInAvailable = false;
    }
    pushRecent(p, { game: 'casino', result: 'w', eloDelta: 0, euroDelta: -pay, opponent: c.debt === 0 ? 'Préstamo liquidado' : 'Abono a préstamo' });
    persist();
    return {
      paid: pay,
      balance: c.balance,
      debt: c.debt,
      elo: c.elo,
      loansTaken: c.loansTaken,
      loanAllInAvailable: Boolean(c.loanAllInAvailable),
      rescuePool: ensureCasinoMeta().rescuePool,
    };
  },

  async applyAllLoanPenalties() {
    let changed = false;
    for (const u of Object.values(db.users)) {
      if (isBotUser(u)) continue;
      if (applyMonthlyReset(u)) changed = true;
      if (applyDailyLoanPenalty(u) !== 0) changed = true;
    }
    if (changed) persist();
    return changed;
  },

  async applyAllMonthlyResets() {
    let changed = false;
    const now = Date.now();
    for (const u of Object.values(db.users)) {
      if (isBotUser(u)) continue;
      if (applyMonthlyReset(u, now)) changed = true;
    }
    if (changed) {
      ensureCasinoMeta().rescuePool = 0;
      persist();
    }
    return changed;
  },

  // Ajedrez 1v1: scoreA = 1 | 0.5 | 0
  async recordChessMatch(userA, userB, scoreA, reason = '', meta = {}) {
    const a = ensureUserSync(userA);
    const b = ensureUserSync(userB);
    const prevEloA = a.games.chess.elo;
    const prevEloB = b.games.chess.elo;
    const { deltaA, deltaB, newA, newB } = calcElo1v1(prevEloA, prevEloB, scoreA);

    a.games.chess.elo = newA;
    b.games.chess.elo = newB;

    const outA = scoreA === 1 ? 'w' : scoreA === 0 ? 'l' : 'd';
    const outB = scoreA === 1 ? 'l' : scoreA === 0 ? 'w' : 'd';

    applyOutcome(a.games.chess, outA);
    applyOutcome(b.games.chess, outB);

    updateH2H(a, b, 'chess', outA);
    updateH2H(b, a, 'chess', outB);

    pushRecent(a, { game: 'chess', result: outA, eloDelta: deltaA, opponent: b.username, reason });
    pushRecent(b, { game: 'chess', result: outB, eloDelta: deltaB, opponent: a.username, reason });

    if (!Array.isArray(db.chessHistory)) db.chessHistory = [];
    db.chessHistory.unshift({
      id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      white: { id: a.id, username: a.username, avatar: a.avatar || null, elo: prevEloA, delta: deltaA },
      black: { id: b.id, username: b.username, avatar: b.avatar || null, elo: prevEloB, delta: deltaB },
      result: scoreA === 1 ? '1-0' : scoreA === 0 ? '0-1' : '½-½',
      winner: scoreA === 1 ? 'w' : scoreA === 0 ? 'b' : null,
      reason,
      timeControlKey: meta.timeControlKey || 'blitz5',
      timeControlLabel: meta.timeControlLabel || '5+0',
      category: meta.category || 'blitz',
      moves: meta.moves ?? 0,
      ts: Date.now(),
    });
    if (db.chessHistory.length > MAX_CHESS_HISTORY) db.chessHistory.length = MAX_CHESS_HISTORY;

    persist();
    return {
      [a.id]: { elo: newA, delta: deltaA },
      [b.id]: { elo: newB, delta: deltaB },
    };
  },

  // Blackjack mano contra banca: outcome = 'w' | 'l' | 'd' (ELO unificado + Fair Play por racha)
  async recordBlackjackHand(user, outcome, euroDelta, isBlackjack = false) {
    const p = ensureUserSync(user);
    const c = ensureCasinoShape(p);
    const rawDelta = outcome === 'w' ? (isBlackjack ? 5 : 3) : outcome === 'l' ? -3 : 0;
    const fp = applyFairPlaySettlement({
      rawNetEuro: euroDelta,
      rawEloDelta: rawDelta,
      currentStreak: c.streak,
      outcome,
    });

    if (fp.tax > 0) c.balance = Math.max(0, Math.round(c.balance - fp.tax));
    if (fp.cashback > 0) c.balance = Math.max(0, Math.round(c.balance + fp.cashback));
    const rescuePool = applyPoolDelta(fp.tax, fp.cashback);

    const prevElo = c.elo;
    c.elo = Math.max(100, c.elo + fp.finalEloDelta);
    const actualDelta = c.elo - prevElo;

    p.games.blackjack.elo = c.elo;
    p.games.blackjack.netEuro += fp.finalNetEuro;
    applyOutcome(p.games.blackjack, outcome);
    applyOutcome(c, outcome);
    pushRecent(p, {
      game: 'blackjack',
      result: outcome,
      eloDelta: actualDelta,
      euroDelta: fp.finalNetEuro,
      opponent: 'Banca',
    });

    persist();
    return {
      elo: c.elo,
      delta: actualDelta,
      balance: c.balance,
      debt: c.debt,
      streak: c.streak,
      tax: fp.tax,
      cashback: fp.cashback,
      finalNetEuro: fp.finalNetEuro,
      loanAllInAvailable: Boolean(c.loanAllInAvailable),
      rescuePool,
    };
  },

  // Ruleta europea contra banca: outcome = 'w' | 'l' | 'd' (ELO unificado + Fair Play por racha)
  async recordRouletteRound(user, outcome, euroDelta, isBigWin = false) {
    const p = ensureUserSync(user);
    const c = ensureCasinoShape(p);
    const rawDelta = outcome === 'w' ? (isBigWin ? 5 : 3) : outcome === 'l' ? -3 : 0;
    const fp = applyFairPlaySettlement({
      rawNetEuro: euroDelta,
      rawEloDelta: rawDelta,
      currentStreak: c.streak,
      outcome,
    });

    if (fp.tax > 0) c.balance = Math.max(0, Math.round(c.balance - fp.tax));
    if (fp.cashback > 0) c.balance = Math.max(0, Math.round(c.balance + fp.cashback));
    const rescuePool = applyPoolDelta(fp.tax, fp.cashback);

    const prevElo = c.elo;
    c.elo = Math.max(100, c.elo + fp.finalEloDelta);
    const actualDelta = c.elo - prevElo;

    p.games.roulette.elo = c.elo;
    p.games.roulette.netEuro += fp.finalNetEuro;
    applyOutcome(p.games.roulette, outcome);
    applyOutcome(c, outcome);
    pushRecent(p, {
      game: 'roulette',
      result: outcome,
      eloDelta: actualDelta,
      euroDelta: fp.finalNetEuro,
      opponent: 'Ruleta',
    });

    persist();
    return {
      elo: c.elo,
      delta: actualDelta,
      balance: c.balance,
      debt: c.debt,
      streak: c.streak,
      tax: fp.tax,
      cashback: fp.cashback,
      finalNetEuro: fp.finalNetEuro,
      loanAllInAvailable: Boolean(c.loanAllInAvailable),
      rescuePool,
    };
  },

  // Jenga 3D: +1 ELO por pieza quitada, -5 ELO si tiras la torre (necesitas 5 piezas para no perder)
  async recordJengaMatch(entries) {
    const summary = {};
    const multi = entries.length >= 2;
    for (const e of entries) {
      const p = ensureUserSync(e.user);
      const g = p.games.jenga;
      const pulled = Number(e.pulled) || 0;
      const lost = !e.won;
      const outcome = lost ? 'l' : 'w';
      const rawDelta = pulled - (lost ? 5 : 0);
      const prev = g.elo;
      g.elo = Math.max(100, g.elo + rawDelta);
      const actualDelta = g.elo - prev;
      applyOutcome(g, outcome);
      pushRecent(p, {
        game: 'jenga',
        result: outcome,
        eloDelta: actualDelta,
        opponent: multi ? `${entries.length - 1} rivales` : `Solo (${pulled} bloques)`,
      });
      summary[p.id] = { elo: g.elo, delta: actualDelta };
    }
    persist();
    return summary;
  },

  // Futbolín 3D 2v2: entries = [{ user, won }]
  async recordFutbolinMatch(entries) {
    const summary = {};
    for (const e of entries) {
      if (!e.user || !e.user.id || String(e.user.id).startsWith('bot_')) continue;
      const p = ensureUserSync(e.user);
      const g = p.games.futbolin;
      const outcome = e.won ? 'w' : 'l';
      const rawDelta = e.won ? 10 : -6;
      const prev = g.elo;
      g.elo = Math.max(100, g.elo + rawDelta);
      const actualDelta = g.elo - prev;
      applyOutcome(g, outcome);
      pushRecent(p, {
        game: 'futbolin',
        result: outcome,
        eloDelta: actualDelta,
        opponent: e.scoreLabel || 'Partido 2v2',
      });
      summary[p.id] = { elo: g.elo, delta: actualDelta };
    }
    persist();
    return summary;
  },

  // BombParty multijugador: entries = [{ user, won }]
  async recordBombpartyMatch(entries) {
    const summary = {};
    for (const e of entries) {
      const p = ensureUserSync(e.user);
      const g = p.games.bombparty;
      const outcome = e.won ? 'w' : 'l';
      const rawDelta = e.won ? 8 : -4;
      const prev = g.elo;
      g.elo = Math.max(100, g.elo + rawDelta);
      const actualDelta = g.elo - prev;
      applyOutcome(g, outcome);
      pushRecent(p, {
        game: 'bombparty',
        result: outcome,
        eloDelta: actualDelta,
        opponent: `${entries.length - 1} rivales`,
      });
      summary[p.id] = { elo: g.elo, delta: actualDelta };
    }
    persist();
    return summary;
  },

  // Poker mano multijugador: entries = [{ user, netEuro, rankScore }] (ELO unificado + Fair Play por racha)
  async recordPokerHand(entries) {
    const players = entries.map((e) => {
      const p = ensureUserSync(e.user);
      const c = ensureCasinoShape(p);
      return { id: p.id, profile: p, casino: c, netEuro: e.netEuro, rankScore: e.rankScore };
    });

    const summary = {};

    for (const pl of players) {
      const outcome = pl.netEuro > 0 ? 'w' : pl.netEuro < 0 ? 'l' : 'd';
      const rawDelta = pl.rankScore === 1 ? 5 : pl.netEuro < 0 ? -3 : 0;
      const fp = applyFairPlaySettlement({
        rawNetEuro: pl.netEuro,
        rawEloDelta: rawDelta,
        currentStreak: pl.casino.streak,
        outcome,
      });

      if (fp.tax > 0) pl.casino.balance = Math.max(0, Math.round(pl.casino.balance - fp.tax));
      if (fp.cashback > 0) pl.casino.balance = Math.max(0, Math.round(pl.casino.balance + fp.cashback));
      const rescuePool = applyPoolDelta(fp.tax, fp.cashback);

      const prevElo = pl.casino.elo;
      pl.casino.elo = Math.max(100, pl.casino.elo + fp.finalEloDelta);
      const actualDelta = pl.casino.elo - prevElo;

      pl.profile.games.poker.elo = pl.casino.elo;
      pl.profile.games.poker.netEuro += fp.finalNetEuro;
      applyOutcome(pl.profile.games.poker, outcome);
      applyOutcome(pl.casino, outcome);

      for (const other of players) {
        if (other.id === pl.id) continue;
        const hOut = pl.rankScore > other.rankScore ? 'w' : pl.rankScore < other.rankScore ? 'l' : 'd';
        updateH2H(pl.profile, other.profile, 'poker', hOut);
      }

      pushRecent(pl.profile, {
        game: 'poker',
        result: outcome,
        eloDelta: actualDelta,
        euroDelta: fp.finalNetEuro,
        opponent: `${players.length - 1} rivales`,
      });

      summary[pl.id] = {
        elo: pl.casino.elo,
        delta: actualDelta,
        balance: pl.casino.balance,
        debt: pl.casino.debt,
        streak: pl.casino.streak,
        tax: fp.tax,
        cashback: fp.cashback,
        finalNetEuro: fp.finalNetEuro,
        loanAllInAvailable: Boolean(pl.casino.loanAllInAvailable),
        rescuePool,
      };
    }

    persist();
    return summary;
  },
};
