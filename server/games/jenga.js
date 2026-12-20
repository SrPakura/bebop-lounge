const LAYERS = 18;
const BLOCKS_PER_LAYER = 3;

const rooms = new Map(); // channelId -> Room
let ioRef = null;
let storeRef = null;

function createTower() {
  const blocks = [];
  let id = 0;
  for (let layer = 0; layer < LAYERS; layer++) {
    for (let slot = 0; slot < BLOCKS_PER_LAYER; slot++) {
      blocks.push({
        id: id++,
        layer,
        slot,
        removed: false,
        pose: null, // [x, y, z, qx, qy, qz, qw] si ha sido movido
      });
    }
  }
  return blocks;
}

function getOrCreateRoom(channelId) {
  if (!rooms.has(channelId)) {
    rooms.set(channelId, {
      channelId,
      phase: 'waiting', // waiting | playing | collapsed
      players: [], // [{ userId, username, avatar, socketIds: Set, pulled }]
      turnIdx: 0,
      blocks: createTower(),
      activeBlockId: null,
      loser: null,
      results: [],
      pulledCount: 0,
      settleTimer: null,
      message: 'Únete a la mesa para empezar (mínimo 1 jugador).',
    });
  }
  return rooms.get(channelId);
}

function serialize(room) {
  return {
    phase: room.phase,
    turnIdx: room.turnIdx,
    activeBlockId: room.activeBlockId,
    loser: room.loser,
    results: room.results,
    pulledCount: room.pulledCount,
    message: room.message,
    blocks: room.blocks.map((b) => [b.id, b.removed ? 1 : 0, b.pose]),
    players: room.players.map((p) => ({
      userId: p.userId,
      username: p.username,
      avatar: p.avatar || null,
      pulled: p.pulled,
    })),
  };
}

function broadcast(room) {
  ioRef?.to(`jg:${room.channelId}`).emit('jg:state', serialize(room));
}

async function triggerCollapse(room, loserPlayer) {
  if (room.phase === 'collapsed') return;
  if (room.settleTimer) {
    clearTimeout(room.settleTimer);
    room.settleTimer = null;
  }
  room.phase = 'collapsed';
  room.activeBlockId = null;
  room.loser = loserPlayer
    ? { userId: loserPlayer.userId, username: loserPlayer.username, avatar: loserPlayer.avatar || null }
    : null;
  room.message = loserPlayer
    ? `¡Se cayó la torre! Pierde ${loserPlayer.username}.`
    : '¡Se cayó la torre!';

  const entries = room.players.map((p) => ({
    user: { id: p.userId, username: p.username, avatar: p.avatar },
    won: loserPlayer ? p.userId !== loserPlayer.userId : false,
    pulled: p.pulled,
  }));

  try {
    const eloMap = entries.length ? await storeRef.recordJengaMatch(entries) : {};
    room.results = room.players.map((p) => ({
      userId: p.userId,
      username: p.username,
      won: loserPlayer ? p.userId !== loserPlayer.userId : false,
      pulled: p.pulled,
      eloDelta: eloMap[p.userId]?.delta ?? 0,
    }));
  } catch (err) {
    console.error('Error guardando Jenga:', err);
  }

  broadcast(room);
}

function resetGame(room) {
  if (room.settleTimer) {
    clearTimeout(room.settleTimer);
    room.settleTimer = null;
  }
  room.blocks = createTower();
  room.activeBlockId = null;
  room.loser = null;
  room.results = [];
  room.pulledCount = 0;
  for (const p of room.players) p.pulled = 0;
  if (room.players.length > 0) {
    room.phase = 'playing';
    room.turnIdx = 0;
    room.message = `Turno de ${room.players[0].username}`;
  } else {
    room.phase = 'waiting';
    room.turnIdx = 0;
    room.message = 'Únete a la mesa para empezar (mínimo 1 jugador).';
  }
  broadcast(room);
}

function removeSocket(socket) {
  for (const room of rooms.values()) {
    const idx = room.players.findIndex((p) => p.socketIds.has(socket.id));
    if (idx === -1) continue;
    const p = room.players[idx];
    p.socketIds.delete(socket.id);
    if (p.socketIds.size > 0) continue;

    room.players.splice(idx, 1);
    if (room.players.length === 0) {
      room.phase = 'waiting';
      room.turnIdx = 0;
      room.blocks = createTower();
      room.message = 'Únete a la mesa para empezar (mínimo 1 jugador).';
    } else if (room.turnIdx >= room.players.length) {
      room.turnIdx = 0;
      if (room.phase === 'playing') room.message = `Turno de ${room.players[room.turnIdx].username}`;
    }
    broadcast(room);
  }
}

export function registerJenga(socket, ctx) {
  ioRef = ctx.io;
  storeRef = ctx.store;

  socket.on('jg:watch', (_payload, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ ok: false });
    const room = getOrCreateRoom(meta.channelId);
    socket.join(`jg:${meta.channelId}`);
    cb?.({ ok: true, state: serialize(room) });
  });

  socket.on('jg:unwatch', () => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    socket.leave(`jg:${meta.channelId}`);
    removeSocket(socket);
  });

  socket.on('jg:join', (_payload, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ error: 'No identificado' });
    const room = getOrCreateRoom(meta.channelId);
    socket.join(`jg:${meta.channelId}`);

    let p = room.players.find((x) => x.userId === meta.user.id);
    if (p) {
      p.socketIds.add(socket.id);
      p.username = meta.user.username;
      p.avatar = meta.user.avatar || p.avatar;
      broadcast(room);
      return cb?.({ ok: true });
    }

    room.players.push({
      userId: meta.user.id,
      username: meta.user.username,
      avatar: meta.user.avatar || null,
      socketIds: new Set([socket.id]),
      pulled: 0,
    });

    if (room.phase === 'waiting') {
      room.phase = 'playing';
      room.turnIdx = 0;
      room.message = `Turno de ${room.players[0].username}`;
    }
    broadcast(room);
    cb?.({ ok: true });
  });

  socket.on('jg:leave', () => removeSocket(socket));

  socket.on('jg:restart', () => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.channelId);
    if (!room) return;
    resetGame(room);
  });

  socket.on('jg:grab', ({ blockId } = {}) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.channelId);
    if (!room || room.phase !== 'playing') return;
    const cur = room.players[room.turnIdx];
    if (!cur || cur.userId !== meta.user.id) return;

    if (blockId === null || blockId === undefined) {
      room.activeBlockId = null;
    } else {
      const blk = room.blocks.find((b) => b.id === Number(blockId));
      if (!blk || blk.removed || blk.layer >= LAYERS - 1) return;
      room.activeBlockId = blk.id;
    }
    ioRef?.to(`jg:${room.channelId}`).emit('jg:grab', { blockId: room.activeBlockId });
  });

  // Sync ultra-ligero: solo las piezas que se movieron en la simulación real cannon-es
  socket.on('jg:sync', ({ deltas } = {}) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta || !Array.isArray(deltas) || !deltas.length) return;
    const room = rooms.get(meta.channelId);
    if (!room || room.phase !== 'playing') return;
    const cur = room.players[room.turnIdx];
    if (!cur || cur.userId !== meta.user.id) return;

    for (const d of deltas) {
      const id = Number(d[0]);
      const blk = room.blocks[id];
      if (!blk || blk.removed) continue;
      blk.pose = d.slice(1, 8);
    }
    socket.to(`jg:${room.channelId}`).volatile.emit('jg:sync', { deltas });
  });

  // Una pieza salió completamente de la torre -> esperar 3s para comprobar si cae antes de pasar turno
  socket.on('jg:removed', ({ blockId } = {}, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.channelId);
    if (!room || room.phase !== 'playing') return;
    const cur = room.players[room.turnIdx];
    if (!cur || cur.userId !== meta.user.id) return;

    const blk = room.blocks[Number(blockId)];
    if (!blk || blk.removed) return;

    blk.removed = true;
    blk.pose = null;
    room.activeBlockId = null;
    cur.pulled += 1;
    room.pulledCount += 1;

    room.phase = 'settling';
    room.message = `¡Pieza sacada por ${cur.username}! Esperando 3s a que se estabilice...`;
    broadcast(room);

    clearTimeout(room.settleTimer);
    room.settleTimer = setTimeout(() => {
      room.settleTimer = null;
      if (room.phase !== 'settling' || room.players.length === 0) return;
      room.phase = 'playing';
      room.turnIdx = (room.turnIdx + 1) % room.players.length;
      room.message = `Turno de ${room.players[room.turnIdx].username}`;
      broadcast(room);
    }, 3000);

    cb?.({ ok: true });
  });

  // La torre se cayó de verdad en cannon-es (incluso durante los 3s de settling!)
  socket.on('jg:collapsed', () => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.channelId);
    if (!room || (room.phase !== 'playing' && room.phase !== 'settling')) return;
    const cur = room.players[room.turnIdx];
    triggerCollapse(room, cur);
  });

  socket.on('disconnect', () => removeSocket(socket));
}
