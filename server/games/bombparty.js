import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DICT_PATH = path.resolve(__dirname, '../../data/es-words.txt');
const BASE_BOMB_MS = 10_000;
const MAX_BOMB_MS = 20_000;
const START_LIVES = 3;
const AUTO_START_MS = 4_000;
const WINNER_SHOW_MS = 4_500;
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';

function normalizeWord(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/ñ/g, '__ENE__')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/__ENE__/g, 'ñ');
}

// Cargar diccionario español y precalcular sílabas justas (>= 40 palabras válidas)
const DICT = new Set();
const SYLLABLES = [];

(function loadDictionary() {
  try {
    const raw = fs.readFileSync(DICT_PATH, 'utf8');
    const subCount = new Map();
    for (const line of raw.split(/\r?\n/)) {
      const w = line.trim();
      if (!w) continue;
      DICT.add(w);
      const seenInWord = new Set();
      for (const len of [2, 3]) {
        for (let i = 0; i <= w.length - len; i++) {
          const s = w.slice(i, i + len);
          if (!seenInWord.has(s)) {
            seenInWord.add(s);
            subCount.set(s, (subCount.get(s) || 0) + 1);
          }
        }
      }
    }
    for (const [s, count] of subCount.entries()) {
      if (s.length === 2 && count >= 60) SYLLABLES.push(s);
      else if (s.length === 3 && count >= 40) SYLLABLES.push(s);
    }
    console.log(`BombParty: ${DICT.size} palabras y ${SYLLABLES.length} sílabas cargadas.`);
  } catch (err) {
    console.error('BombParty: error cargando diccionario:', err.message);
  }
})();

function pickSyllable() {
  if (!SYLLABLES.length) return 'la';
  return SYLLABLES[Math.floor(Math.random() * SYLLABLES.length)];
}

const rooms = new Map(); // channelId -> Room
let ioRef = null;
let storeRef = null;

function getOrCreateRoom(channelId) {
  if (!rooms.has(channelId)) {
    rooms.set(channelId, {
      channelId,
      phase: 'waiting', // waiting | playing | ended
      players: [], // [{ userId, username, avatar, socketIds: Set, lives, maxLives, usedLetters: Set, typing, alive, lastWord }]
      turnIdx: -1,
      syllable: '',
      usedWords: new Set(),
      deadline: null,
      bombDurationMs: BASE_BOMB_MS,
      timer: null,
      lastIncrementMs: 0,
      winner: null,
      results: [],
      message: 'Esperando al menos 2 jugadores...',
      roundNum: 0,
      lastEvent: null, // { type: 'ok'|'boom'|'life', text, userId, ts }
    });
  }
  return rooms.get(channelId);
}

function clearTimer(room) {
  if (room.timer) {
    clearTimeout(room.timer);
    room.timer = null;
  }
  room.deadline = null;
}

function aliveIndices(room) {
  const out = [];
  room.players.forEach((p, idx) => {
    if (p.alive && p.lives > 0) out.push(idx);
  });
  return out;
}

function serialize(room) {
  return {
    phase: room.phase,
    turnIdx: room.turnIdx,
    syllable: room.syllable.toUpperCase(),
    deadline: room.deadline,
    bombDurationMs: room.bombDurationMs,
    lastIncrementMs: room.lastIncrementMs,
    usedCount: room.usedWords.size,
    winner: room.winner,
    results: room.results,
    message: room.message,
    lastEvent: room.lastEvent,
    dictSize: DICT.size,
    players: room.players.map((p) => ({
      userId: p.userId,
      username: p.username,
      avatar: p.avatar || null,
      lives: p.lives,
      maxLives: p.maxLives,
      alive: p.alive,
      typing: p.typing,
      lastWord: p.lastWord,
      usedLetters: Array.from(p.usedLetters),
    })),
  };
}

function broadcast(room) {
  ioRef?.to(`bp:${room.channelId}`).emit('bp:state', serialize(room));
}

function scheduleAutoStart(room) {
  if (room.phase !== 'waiting') return;
  if (room.players.length < 2) {
    clearTimer(room);
    room.message = 'Esperando al menos 2 jugadores...';
    broadcast(room);
    return;
  }
  if (!room.timer) {
    room.deadline = Date.now() + AUTO_START_MS;
    room.message = 'Empezando partida...';
    room.timer = setTimeout(() => startMatch(room), AUTO_START_MS);
  }
  broadcast(room);
}

function setBombTimer(room, durationMs) {
  clearTimer(room);
  const clamped = Math.max(1500, Math.min(MAX_BOMB_MS, Math.round(durationMs)));
  room.bombDurationMs = clamped;
  room.deadline = Date.now() + clamped;
  room.timer = setTimeout(() => onBombExplode(room), clamped);
}

function startMatch(room) {
  clearTimer(room);
  if (room.players.length < 2) {
    room.phase = 'waiting';
    room.message = 'Esperando al menos 2 jugadores...';
    broadcast(room);
    return;
  }

  room.phase = 'playing';
  room.usedWords.clear();
  room.winner = null;
  room.results = [];
  room.roundNum = 0;
  room.lastIncrementMs = 0;
  room.lastEvent = null;

  for (const p of room.players) {
    p.lives = START_LIVES;
    p.maxLives = START_LIVES;
    p.alive = true;
    p.typing = '';
    p.lastWord = '';
    p.usedLetters = new Set();
  }

  room.turnIdx = Math.floor(Math.random() * room.players.length);
  room.syllable = pickSyllable();
  room.message = `Turno de ${room.players[room.turnIdx].username}`;
  setBombTimer(room, BASE_BOMB_MS);
  broadcast(room);
}

function nextAliveFrom(room, fromIdx) {
  const n = room.players.length;
  for (let step = 1; step <= n; step++) {
    const idx = (fromIdx + step) % n;
    if (room.players[idx].alive && room.players[idx].lives > 0) return idx;
  }
  return -1;
}

function onBombExplode(room) {
  clearTimer(room);
  const p = room.players[room.turnIdx];
  if (!p) return;

  p.lives = Math.max(0, p.lives - 1);
  p.typing = '';
  if (p.lives === 0) p.alive = false;

  room.lastEvent = {
    type: 'boom',
    text: p.lives === 0 ? `¡${p.username} eliminado!` : `¡BOOM! ${p.username} pierde 1 vida`,
    userId: p.userId,
    ts: Date.now(),
  };

  const alive = aliveIndices(room);
  if (alive.length <= 1) {
    return finishMatch(room, alive[0] ?? -1);
  }

  room.turnIdx = nextAliveFrom(room, room.turnIdx);
  room.syllable = pickSyllable();
  room.lastIncrementMs = 0;
  room.message = `Turno de ${room.players[room.turnIdx].username}`;
  // Tras explosión, la bomba vuelve limpia a 10 s
  setBombTimer(room, BASE_BOMB_MS);
  broadcast(room);
}

async function finishMatch(room, winnerIdx) {
  clearTimer(room);
  room.phase = 'ended';
  room.turnIdx = -1;
  const winner = winnerIdx >= 0 ? room.players[winnerIdx] : null;
  room.winner = winner
    ? { userId: winner.userId, username: winner.username, avatar: winner.avatar || null }
    : null;
  room.message = winner ? `¡${winner.username} ha ganado!` : 'Partida finalizada.';

  const entries = room.players.map((p) => ({
    user: { id: p.userId, username: p.username, avatar: p.avatar },
    won: Boolean(winner && p.userId === winner.userId),
  }));

  try {
    const eloMap = await storeRef.recordBombpartyMatch(entries);
    room.results = room.players.map((p) => ({
      userId: p.userId,
      username: p.username,
      avatar: p.avatar || null,
      won: Boolean(winner && p.userId === winner.userId),
      eloDelta: eloMap[p.userId]?.delta ?? 0,
      elo: eloMap[p.userId]?.elo ?? 1000,
    })).sort((a, b) => (b.won ? 1 : 0) - (a.won ? 1 : 0));
  } catch (err) {
    console.error('Error guardando BombParty:', err);
  }

  broadcast(room);
  room.timer = setTimeout(() => {
    room.phase = 'waiting';
    room.winner = null;
    room.results = [];
    room.syllable = '';
    room.lastEvent = null;
    for (const p of room.players) {
      p.lives = START_LIVES;
      p.alive = true;
      p.typing = '';
      p.lastWord = '';
      p.usedLetters = new Set();
    }
    scheduleAutoStart(room);
  }, WINNER_SHOW_MS);
}

function removeSocket(socket) {
  for (const room of rooms.values()) {
    const idx = room.players.findIndex((p) => p.socketIds.has(socket.id));
    if (idx === -1) continue;
    const p = room.players[idx];
    p.socketIds.delete(socket.id);
    if (p.socketIds.size > 0) continue;

    if (room.phase === 'waiting' || room.phase === 'ended') {
      room.players.splice(idx, 1);
      scheduleAutoStart(room);
    } else {
      p.alive = false;
      p.lives = 0;
      const alive = aliveIndices(room);
      if (alive.length <= 1) {
        finishMatch(room, alive[0] ?? -1);
      } else if (room.turnIdx === idx) {
        room.turnIdx = nextAliveFrom(room, idx);
        room.syllable = pickSyllable();
        setBombTimer(room, BASE_BOMB_MS);
        broadcast(room);
      } else {
        broadcast(room);
      }
    }
  }
}

export function registerBombparty(socket, ctx) {
  ioRef = ctx.io;
  storeRef = ctx.store;

  socket.on('bp:watch', (_payload, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ ok: false });
    const room = getOrCreateRoom(meta.channelId);
    socket.join(`bp:${meta.channelId}`);
    cb?.({ ok: true, state: serialize(room) });
  });

  socket.on('bp:unwatch', () => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    socket.leave(`bp:${meta.channelId}`);
    removeSocket(socket);
  });

  socket.on('bp:join', (_payload, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ error: 'No identificado' });
    const room = getOrCreateRoom(meta.channelId);
    socket.join(`bp:${meta.channelId}`);

    let p = room.players.find((x) => x.userId === meta.user.id);
    if (p) {
      p.socketIds.add(socket.id);
      p.username = meta.user.username;
      p.avatar = meta.user.avatar || p.avatar;
      broadcast(room);
      return cb?.({ ok: true });
    }

    if (room.phase === 'playing') {
      return cb?.({ error: 'Espera a que termine la partida actual para unirte.' });
    }

    room.players.push({
      userId: meta.user.id,
      username: meta.user.username,
      avatar: meta.user.avatar || null,
      socketIds: new Set([socket.id]),
      lives: START_LIVES,
      maxLives: START_LIVES,
      alive: true,
      typing: '',
      lastWord: '',
      usedLetters: new Set(),
    });
    scheduleAutoStart(room);
    cb?.({ ok: true });
  });

  socket.on('bp:leave', (_payload, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.channelId);
    if (!room) return;
    const idx = room.players.findIndex((x) => x.userId === meta.user.id);
    if (idx === -1) return;
    if (room.phase === 'playing' && room.players[idx].alive) {
      return cb?.({ error: 'No puedes salir en mitad de la partida.' });
    }
    room.players.splice(idx, 1);
    scheduleAutoStart(room);
    cb?.({ ok: true });
  });

  socket.on('bp:startNow', (_payload, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.channelId);
    if (!room || room.phase !== 'waiting') return;
    if (room.players.length < 2) return cb?.({ error: 'Hacen falta al menos 2 jugadores.' });
    startMatch(room);
    cb?.({ ok: true });
  });

  socket.on('bp:typing', ({ text } = {}) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.channelId);
    if (!room || room.phase !== 'playing') return;
    const cur = room.players[room.turnIdx];
    if (!cur || cur.userId !== meta.user.id) return;
    cur.typing = String(text || '').slice(0, 26);
    ioRef?.to(`bp:${room.channelId}`).emit('bp:typing', {
      userId: cur.userId,
      text: cur.typing,
    });
  });

  socket.on('bp:submit', ({ word } = {}, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ error: 'No identificado' });
    const room = rooms.get(meta.channelId);
    if (!room || room.phase !== 'playing') return cb?.({ error: 'No hay partida activa.' });

    const cur = room.players[room.turnIdx];
    if (!cur || cur.userId !== meta.user.id) return cb?.({ error: 'No es tu turno.' });

    const norm = normalizeWord(word);
    if (norm.length < 3) return cb?.({ error: 'Demasiado corta.' });
    if (!norm.includes(room.syllable)) {
      return cb?.({ error: `Debe contener "${room.syllable.toUpperCase()}".` });
    }
    if (room.usedWords.has(norm)) {
      return cb?.({ error: 'Esa palabra ya se usó.' });
    }
    if (!DICT.has(norm)) {
      return cb?.({ error: 'No está en el diccionario.' });
    }

    // ¡Palabra válida!
    room.usedWords.add(norm);
    cur.lastWord = norm.toUpperCase();
    cur.typing = '';
    room.roundNum++;

    // Seguimiento de abecedario (A–Z) para vida extra
    let earnedLife = false;
    for (const ch of norm) {
      if (ALPHABET.includes(ch)) cur.usedLetters.add(ch);
    }
    if (cur.usedLetters.size >= ALPHABET.length) {
      cur.usedLetters.clear();
      if (cur.lives < cur.maxLives) {
        cur.lives++;
        earnedLife = true;
      }
    }

    // Bomba: añadir incremento aleatorio de 0 a 2 segundos al tiempo restante
    const incMs = Math.round(Math.random() * 2000);
    const remaining = Math.max(1500, (room.deadline || Date.now()) - Date.now());
    const nextDuration = Math.min(MAX_BOMB_MS, remaining + incMs);
    room.lastIncrementMs = incMs;

    room.lastEvent = {
      type: earnedLife ? 'life' : 'ok',
      text: earnedLife
        ? `${cur.username}: ${norm.toUpperCase()} (+1 vida · +${(incMs / 1000).toFixed(1)}s)`
        : `${cur.username}: ${norm.toUpperCase()} (+${(incMs / 1000).toFixed(1)}s)`,
      userId: cur.userId,
      ts: Date.now(),
    };

    room.turnIdx = nextAliveFrom(room, room.turnIdx);
    room.syllable = pickSyllable();
    room.message = `Turno de ${room.players[room.turnIdx].username}`;
    setBombTimer(room, nextDuration);
    broadcast(room);
    cb?.({ ok: true, incMs, earnedLife });
  });

  socket.on('disconnect', () => {
    removeSocket(socket);
  });
}
