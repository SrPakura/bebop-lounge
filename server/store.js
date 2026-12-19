import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { calcElo1v1, calcEloVsHouse, calcEloMultiplayer } from './elo.js';
import { d1Enabled, d1Query } from './d1.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '../data');
const DATA_FILE = path.join(DATA_DIR, 'stats.json');
const MAX_RECENT = 30;
const MAX_CHESS_HISTORY = 200;

function emptyGame(withEuro = false) {
  const base = { elo: 1000, wins: 0, losses: 0, draws: 0, streak: 0, bestStreak: 0 };
  return withEuro ? { ...base, netEuro: 0, joins: 0 } : base;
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
    },
    h2h: {}, // opponentId -> { id, username, avatar, chess: { w, l, d }, poker: { w, l, d } }
    recent: [],
  };
}

let db = { users: {}, chessHistory: [] };

function load() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(DATA_FILE)) {
      db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      if (!db.users) db.users = {};
      if (!Array.isArray(db.chessHistory)) db.chessHistory = [];
    }
  } catch (err) {
    console.error('Error cargando stats.json:', err);
    db = { users: {}, chessHistory: [] };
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
  return db.users[user.id];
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
    const key = ['chess', 'blackjack', 'poker'].includes(game) ? game : 'chess';
    return Object.values(db.users)
      .map((u) => ({
        id: u.id,
        username: u.username,
        avatar: u.avatar,
        ...u.games[key],
      }))
      .sort((a, b) => b.elo - a.elo)
      .slice(0, limit);
  },

  async recordJoinTable(user, game) {
    if (game !== 'blackjack' && game !== 'poker') return null;
    const p = ensureUserSync(user);
    p.games[game].joins++;
    persist();
    return p;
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

  // Blackjack mano contra banca: outcome = 'w' | 'l' | 'd'
  async recordBlackjackHand(user, outcome, euroDelta) {
    const p = ensureUserSync(user);
    const score = outcome === 'w' ? 1 : outcome === 'l' ? 0 : 0.5;
    const { delta, newElo } = calcEloVsHouse(p.games.blackjack.elo, score);

    p.games.blackjack.elo = newElo;
    p.games.blackjack.netEuro += euroDelta;
    applyOutcome(p.games.blackjack, outcome);
    pushRecent(p, { game: 'blackjack', result: outcome, eloDelta: delta, euroDelta, opponent: 'Banca' });

    persist();
    return { elo: newElo, delta };
  },

  // Poker mano multijugador: entries = [{ user, netEuro, rankScore }]
  async recordPokerHand(entries) {
    const players = entries.map((e) => {
      const p = ensureUserSync(e.user);
      return { id: p.id, profile: p, elo: p.games.poker.elo, netEuro: e.netEuro, rankScore: e.rankScore };
    });

    const eloMap = calcEloMultiplayer(players);
    const summary = {};

    for (const pl of players) {
      const eloRes = eloMap.get(pl.id);
      const outcome = pl.netEuro > 0 ? 'w' : pl.netEuro < 0 ? 'l' : 'd';

      pl.profile.games.poker.elo = eloRes.newElo;
      pl.profile.games.poker.netEuro += pl.netEuro;
      applyOutcome(pl.profile.games.poker, outcome);

      for (const other of players) {
        if (other.id === pl.id) continue;
        const hOut = pl.rankScore > other.rankScore ? 'w' : pl.rankScore < other.rankScore ? 'l' : 'd';
        updateH2H(pl.profile, other.profile, 'poker', hOut);
      }

      pushRecent(pl.profile, {
        game: 'poker',
        result: outcome,
        eloDelta: eloRes.delta,
        euroDelta: pl.netEuro,
        opponent: `${players.length - 1} rivales`,
      });

      summary[pl.id] = { elo: eloRes.newElo, delta: eloRes.delta };
    }

    persist();
    return summary;
  },
};
