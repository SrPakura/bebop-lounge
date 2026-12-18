import { randomUUID } from 'crypto';
import { Chess } from 'chess.js';

const TIME_CONTROLS = {
  bullet1: { key: 'bullet1', label: '1 min', shortLabel: '1+0', category: 'bullet', baseMs: 60_000, incMs: 0 },
  bullet1_1: { key: 'bullet1_1', label: '1 + 1', shortLabel: '1+1', category: 'bullet', baseMs: 60_000, incMs: 1_000 },
  bullet2_1: { key: 'bullet2_1', label: '2 + 1', shortLabel: '2+1', category: 'bullet', baseMs: 120_000, incMs: 1_000 },
  blitz3: { key: 'blitz3', label: '3 min', shortLabel: '3+0', category: 'blitz', baseMs: 180_000, incMs: 0 },
  blitz3_2: { key: 'blitz3_2', label: '3 + 2', shortLabel: '3+2', category: 'blitz', baseMs: 180_000, incMs: 2_000 },
  blitz5: { key: 'blitz5', label: '5 min', shortLabel: '5+0', category: 'blitz', baseMs: 300_000, incMs: 0 },
  rapid10: { key: 'rapid10', label: '10 min', shortLabel: '10+0', category: 'rapid', baseMs: 600_000, incMs: 0 },
  rapid10_5: { key: 'rapid10_5', label: '10 + 5', shortLabel: '10+5', category: 'rapid', baseMs: 600_000, incMs: 5_000 },
  classic15_10: { key: 'classic15_10', label: '15 + 10', shortLabel: '15+10', category: 'rapid', baseMs: 900_000, incMs: 10_000 },
  unlimited: { key: 'unlimited', label: 'Sin reloj', shortLabel: 'Sin reloj', category: 'unlimited', baseMs: 0, incMs: 0 },
};

const tables = new Map(); // tableId -> Table
const socketTable = new Map(); // socketId -> tableId

let ioRef = null;
let storeRef = null;
let tickTimer = null;

function sanitizePlayer(p) {
  if (!p) return null;
  return {
    userId: p.userId,
    username: p.username,
    avatar: p.avatar || null,
    elo: p.elo ?? 1000,
    connected: p.connected,
  };
}

function getEffectiveClocks(table, now = Date.now()) {
  const clocks = { w: table.clocks.w, b: table.clocks.b, running: false };
  if (table.timeControl.baseMs > 0 && table.status === 'playing' && table.clocks.lastTick !== null) {
    const turn = table.chess.turn();
    clocks[turn] = Math.max(0, clocks[turn] - Math.max(0, now - table.clocks.lastTick));
    clocks.running = true;
  }
  return clocks;
}

function serializeSummary(table) {
  return {
    id: table.id,
    timeControl: table.timeControl,
    status: table.status,
    white: sanitizePlayer(table.white),
    black: sanitizePlayer(table.black),
    spectatorCount: table.spectators.size,
    moves: table.chess.history().length,
    result: table.result,
  };
}

function serializeState(table) {
  return {
    id: table.id,
    timeControl: table.timeControl,
    status: table.status,
    white: sanitizePlayer(table.white),
    black: sanitizePlayer(table.black),
    spectators: Array.from(table.spectators.values()).map((u) => ({
      userId: u.id,
      username: u.username,
      avatar: u.avatar || null,
    })),
    fen: table.chess.fen(),
    turn: table.chess.turn(),
    inCheck: table.chess.inCheck(),
    history: table.chess.history(),
    lastMove: table.lastMove,
    clocks: getEffectiveClocks(table),
    result: table.result,
    eloChanges: table.eloChanges,
    drawOffer: table.drawOffer,
    rematchVotes: Array.from(table.rematchVotes),
    chat: table.chat,
  };
}

function getChannelSummaries(channelId) {
  const list = [];
  for (const t of tables.values()) {
    if (t.channelId === channelId) list.push(serializeSummary(t));
  }
  const order = { waiting: 0, playing: 1, finished: 2 };
  list.sort((a, b) => order[a.status] - order[b.status]);
  return list;
}

function broadcastChannelTables(channelId) {
  ioRef?.to(`channel:${channelId}`).emit('chess:tables', getChannelSummaries(channelId));
}

function broadcastTable(table) {
  ioRef?.to(`chess:${table.id}`).emit('chess:state', serializeState(table));
  broadcastChannelTables(table.channelId);
}

function addSystem(table, text) {
  table.chat.push({ system: true, text, ts: Date.now() });
  if (table.chat.length > 60) table.chat.shift();
}

function getPlayerColor(table, userId) {
  if (table.white?.userId === userId) return 'w';
  if (table.black?.userId === userId) return 'b';
  return null;
}

async function createSeat(user, socketId) {
  const profile = await storeRef.ensureUser(user);
  return {
    socketId,
    userId: user.id,
    username: user.username,
    avatar: user.avatar || null,
    elo: profile.games.chess.elo,
    connected: true,
    disconnectedAt: null,
  };
}

async function finishGame(table, winner, reason, message) {
  if (table.status === 'finished') return;
  table.status = 'finished';
  table.clocks.lastTick = null;
  table.drawOffer = null;
  table.rematchVotes.clear();
  table.result = { winner, reason };
  if (message) addSystem(table, message);

  if (table.white && table.black) {
    const scoreW = winner === 'w' ? 1 : winner === 'b' ? 0 : 0.5;
    try {
      const changes = await storeRef.recordChessMatch(
        { id: table.white.userId, username: table.white.username, avatar: table.white.avatar },
        { id: table.black.userId, username: table.black.username, avatar: table.black.avatar },
        scoreW,
        reason,
        {
          timeControlKey: table.timeControl.key,
          timeControlLabel: table.timeControl.shortLabel || table.timeControl.label,
          category: table.timeControl.category || 'blitz',
          moves: table.chess.history().length,
        }
      );
      table.eloChanges = changes;
      if (changes[table.white.userId]) table.white.elo = changes[table.white.userId].elo;
      if (changes[table.black.userId]) table.black.elo = changes[table.black.userId].elo;
      ioRef?.to(`channel:${table.channelId}`).emit('chess:history:updated');
    } catch (err) {
      console.error('Error guardando ELO ajedrez:', err);
    }
  }

  broadcastTable(table);
}

function leaveTable(socket, user, explicit = false) {
  const tid = socketTable.get(socket.id);
  if (!tid) return;
  socketTable.delete(socket.id);
  socket.leave(`chess:${tid}`);

  const table = tables.get(tid);
  if (!table) return;

  table.spectators.delete(socket.id);

  const color = user ? getPlayerColor(table, user.id) : null;
  if (color) {
    const slot = color === 'w' ? 'white' : 'black';
    if (table[slot]?.socketId === socket.id) {
      if (table.status === 'waiting' && explicit) {
        table[slot] = null;
        if (!table.white && !table.black) {
          tables.delete(tid);
          broadcastChannelTables(table.channelId);
          return;
        }
      } else {
        table[slot].connected = false;
        table[slot].disconnectedAt = Date.now();
      }
    }
  }

  const anyConnected = table.white?.connected || table.black?.connected || table.spectators.size > 0;
  if (!anyConnected && table.status === 'finished') {
    tables.delete(tid);
    broadcastChannelTables(table.channelId);
    return;
  }

  broadcastTable(table);
}

function ensureTickLoop() {
  if (tickTimer) return;
  tickTimer = setInterval(() => {
    const now = Date.now();
    for (const [id, table] of tables.entries()) {
      if (table.status === 'playing' && table.timeControl.baseMs > 0 && table.clocks.lastTick !== null) {
        const turn = table.chess.turn();
        const remaining = table.clocks[turn] - (now - table.clocks.lastTick);
        if (remaining <= 0) {
          table.clocks[turn] = 0;
          const winner = turn === 'w' ? 'b' : 'w';
          finishGame(table, winner, 'timeout', `Se acabó el tiempo. Ganan ${winner === 'w' ? 'Blancas' : 'Negras'}.`);
        }
      }

      const anyConnected = table.white?.connected || table.black?.connected || table.spectators.size > 0;
      if (!anyConnected) {
        const idle = now - (table.lastActivityAt || table.createdAt);
        const limit = table.status === 'waiting' ? 60_000 : 180_000;
        if (idle > limit) {
          tables.delete(id);
          broadcastChannelTables(table.channelId);
        }
      }
    }
  }, 250);
}

export function registerChess(socket, ctx) {
  ioRef = ctx.io;
  storeRef = ctx.store;
  ensureTickLoop();

  socket.on('chess:list', (_payload, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ ok: false, list: [] });
    cb?.({ ok: true, list: getChannelSummaries(meta.channelId) });
  });

  socket.on('chess:history', async (_payload, cb) => {
    try {
      const list = await storeRef.getChessHistory(100);
      cb?.({ ok: true, list });
    } catch {
      cb?.({ ok: false, list: [] });
    }
  });

  socket.on('chess:create', async ({ timeControlKey, colorPref } = {}, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ error: 'No identificado' });

    leaveTable(socket, meta.user, true);

    const tc = TIME_CONTROLS[timeControlKey] || TIME_CONTROLS.blitz5;
    const pref = ['w', 'b', 'random'].includes(colorPref) ? colorPref : 'random';
    const id = randomUUID().slice(0, 8);
    const now = Date.now();

    const table = {
      id,
      channelId: meta.channelId,
      timeControl: tc,
      creatorPref: pref,
      status: 'waiting',
      white: null,
      black: null,
      spectators: new Map(),
      chess: new Chess(),
      clocks: { w: tc.baseMs, b: tc.baseMs, lastTick: null },
      lastMove: null,
      result: null,
      eloChanges: null,
      drawOffer: null,
      rematchVotes: new Set(),
      chat: [],
      createdAt: now,
      lastActivityAt: now,
    };

    const seat = await createSeat(meta.user, socket.id);
    if (pref === 'b') table.black = seat;
    else table.white = seat;

    addSystem(table, `${meta.user.username} creó la partida (${tc.label}).`);
    tables.set(id, table);

    socketTable.set(socket.id, id);
    socket.join(`chess:${id}`);
    broadcastTable(table);
    cb?.({ ok: true, tableId: id, state: serializeState(table) });
  });

  socket.on('chess:join', async ({ tableId, asSpectator } = {}, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ error: 'No identificado' });

    const table = tables.get(tableId);
    if (!table) return cb?.({ error: 'Esa partida ya no existe.' });

    leaveTable(socket, meta.user, true);

    socketTable.set(socket.id, tableId);
    table.lastActivityAt = Date.now();
    socket.join(`chess:${tableId}`);

    // Reconexión a su asiento
    const existingColor = getPlayerColor(table, meta.user.id);
    if (existingColor) {
      const slot = existingColor === 'w' ? 'white' : 'black';
      table[slot].socketId = socket.id;
      table[slot].username = meta.user.username;
      table[slot].avatar = meta.user.avatar;
      table[slot].connected = true;
      table[slot].disconnectedAt = null;
      broadcastTable(table);
      return cb?.({ ok: true, tableId, role: existingColor, state: serializeState(table) });
    }

    // Unirse como rival
    if (!asSpectator && table.status === 'waiting' && (!table.white || !table.black)) {
      const seat = await createSeat(meta.user, socket.id);
      if (!table.white) table.white = seat;
      else table.black = seat;

      if (table.creatorPref === 'random' && Math.random() < 0.5) {
        const tmp = table.white;
        table.white = table.black;
        table.black = tmp;
      }

      table.status = 'playing';
      addSystem(table, `${table.white.username} (${table.white.elo}) vs ${table.black.username} (${table.black.elo}).`);
      broadcastTable(table);
      return cb?.({
        ok: true,
        tableId,
        role: getPlayerColor(table, meta.user.id),
        state: serializeState(table),
      });
    }

    // Espectador
    table.spectators.set(socket.id, meta.user);
    broadcastTable(table);
    cb?.({ ok: true, tableId, role: 'spectator', state: serializeState(table) });
  });

  socket.on('chess:leave', ({ explicit = true } = {}) => {
    const meta = ctx.socketMeta.get(socket.id);
    leaveTable(socket, meta?.user, explicit);
  });

  socket.on('chess:move', ({ from, to, promotion } = {}, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    const tid = socketTable.get(socket.id);
    const table = tid ? tables.get(tid) : null;
    if (!meta || !table || table.status !== 'playing') return cb?.({ error: 'No hay partida activa.' });

    const color = getPlayerColor(table, meta.user.id);
    if (!color) return cb?.({ error: 'Estás como espectador.' });
    if (table.chess.turn() !== color) return cb?.({ error: 'No es tu turno.' });

    let move;
    try {
      move = table.chess.move({ from, to, promotion: promotion || undefined });
    } catch {
      return cb?.({ error: 'Movimiento ilegal.' });
    }

    const now = Date.now();
    table.lastActivityAt = now;
    table.lastMove = { from: move.from, to: move.to };
    table.drawOffer = null;

    if (table.timeControl.baseMs > 0) {
      if (table.clocks.lastTick !== null) {
        const elapsed = Math.max(0, now - table.clocks.lastTick);
        table.clocks[color] = Math.max(0, table.clocks[color] - elapsed) + table.timeControl.incMs;
      }
      table.clocks.lastTick = now;
    }

    if (table.chess.isCheckmate()) {
      return finishGame(table, color, 'checkmate', `Jaque mate. Ganan ${color === 'w' ? 'Blancas' : 'Negras'}.`)
        .then(() => cb?.({ ok: true }));
    }
    if (table.chess.isStalemate()) {
      return finishGame(table, null, 'stalemate', 'Tablas por rey ahogado.').then(() => cb?.({ ok: true }));
    }
    if (table.chess.isInsufficientMaterial()) {
      return finishGame(table, null, 'insufficient', 'Tablas por material insuficiente.').then(() => cb?.({ ok: true }));
    }
    if (table.chess.isThreefoldRepetition()) {
      return finishGame(table, null, 'repetition', 'Tablas por triple repetición.').then(() => cb?.({ ok: true }));
    }
    if (table.chess.isDraw()) {
      return finishGame(table, null, 'draw', 'Tablas (regla de 50 movimientos).').then(() => cb?.({ ok: true }));
    }

    broadcastTable(table);
    cb?.({ ok: true });
  });

  socket.on('chess:resign', () => {
    const meta = ctx.socketMeta.get(socket.id);
    const tid = socketTable.get(socket.id);
    const table = tid ? tables.get(tid) : null;
    if (!meta || !table || table.status !== 'playing') return;

    const color = getPlayerColor(table, meta.user.id);
    if (!color) return;

    const winner = color === 'w' ? 'b' : 'w';
    finishGame(table, winner, 'resign', `${meta.user.username} se ha rendido.`);
  });

  socket.on('chess:draw_offer', () => {
    const meta = ctx.socketMeta.get(socket.id);
    const tid = socketTable.get(socket.id);
    const table = tid ? tables.get(tid) : null;
    if (!meta || !table || table.status !== 'playing') return;

    const color = getPlayerColor(table, meta.user.id);
    if (!color || table.drawOffer === color) return;

    if (table.drawOffer && table.drawOffer !== color) {
      finishGame(table, null, 'agreement', 'Tablas por acuerdo.');
      return;
    }

    table.drawOffer = color;
    addSystem(table, `${meta.user.username} ofrece tablas.`);
    broadcastTable(table);
  });

  socket.on('chess:draw_response', ({ accept } = {}) => {
    const meta = ctx.socketMeta.get(socket.id);
    const tid = socketTable.get(socket.id);
    const table = tid ? tables.get(tid) : null;
    if (!meta || !table || table.status !== 'playing' || !table.drawOffer) return;

    const color = getPlayerColor(table, meta.user.id);
    if (!color || table.drawOffer === color) return;

    if (accept) {
      finishGame(table, null, 'agreement', 'Tablas por acuerdo.');
    } else {
      table.drawOffer = null;
      addSystem(table, `${meta.user.username} rechazó las tablas.`);
      broadcastTable(table);
    }
  });

  socket.on('chess:rematch', () => {
    const meta = ctx.socketMeta.get(socket.id);
    const tid = socketTable.get(socket.id);
    const table = tid ? tables.get(tid) : null;
    if (!meta || !table || table.status !== 'finished') return;

    const color = getPlayerColor(table, meta.user.id);
    if (!color) return;

    table.rematchVotes.add(color);
    if (table.rematchVotes.has('w') && table.rematchVotes.has('b')) {
      const oldW = table.white;
      table.white = table.black;
      table.black = oldW;
      table.chess.reset();
      table.status = 'playing';
      table.result = null;
      table.eloChanges = null;
      table.lastMove = null;
      table.drawOffer = null;
      table.rematchVotes.clear();
      table.clocks = { w: table.timeControl.baseMs, b: table.timeControl.baseMs, lastTick: null };
      addSystem(table, 'Revancha iniciada (colores intercambiados).');
      broadcastTable(table);
    } else {
      addSystem(table, `${meta.user.username} quiere revancha.`);
      broadcastTable(table);
    }
  });

  socket.on('chess:chat', ({ text } = {}) => {
    const meta = ctx.socketMeta.get(socket.id);
    const tid = socketTable.get(socket.id);
    const table = tid ? tables.get(tid) : null;
    if (!meta || !table) return;

    const clean = ctx.cleanText(text, 200);
    if (!clean) return;
    table.lastActivityAt = Date.now();
    table.chat.push({ user: meta.user.username, text: clean, ts: Date.now() });
    if (table.chat.length > 60) table.chat.shift();
    broadcastTable(table);
  });

  socket.on('disconnect', () => {
    const meta = ctx.socketMeta.get(socket.id);
    leaveTable(socket, meta?.user, false);
  });
}
