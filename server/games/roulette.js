import { generateSeed, resolveRouletteSeed, payoutMultiplier, getNumberColor } from '../../src/shared/rouletteSeed.js';
import { getFairPlayCap, canUseAllInOverride, describeStreakBadge } from './fairPlay.js';

const BET_WINDOW_MS = 14_000;
const PAYOUT_SHOW_MS = 4_200;
const MAX_HISTORY = 14;

const tables = new Map(); // channelId -> Table
let ioRef = null;
let storeRef = null;
let onPresenceChange = null;

function getOrCreateTable(channelId) {
  if (!tables.has(channelId)) {
    tables.set(channelId, {
      channelId,
      phase: 'betting', // betting | spinning | payout
      seed: null,
      spinStartedAt: null,
      winningNumber: null,
      winningColor: null,
      players: new Map(), // userId -> { userId, username, avatar, socketIds: Set, bets: [], totalBet: 0, locked: false, lastResult: null }
      history: [],
      results: [],
      deadline: null,
      timer: null,
      message: 'Haz tus apuestas en la mesa.',
    });
  }
  return tables.get(channelId);
}

export function getRoulettePlayers(channelId) {
  const table = tables.get(channelId);
  if (!table) return [];
  return Array.from(table.players.values()).map((p) => ({
    id: p.userId,
    username: p.username,
    avatar: p.avatar || null,
  }));
}

function clearTimer(table) {
  if (table.timer) {
    clearTimeout(table.timer);
    table.timer = null;
  }
  table.deadline = null;
}

function getTableCap(table) {
  const balances = Array.from(table.players.values())
    .map((p) => (p.balance || 0) + (p.locked ? p.totalBet : 0))
    .filter((b) => b > 0);
  return getFairPlayCap(balances, 5);
}

function serializeTable(table, viewerUserId = null) {
  const me = viewerUserId ? table.players.get(viewerUserId) : null;
  const tableCap = getTableCap(table);
  const myBalance = me?.balance ?? 0;
  const myCanAllIn = canUseAllInOverride(myBalance, me?.loanAllInAvailable);
  const myMaxBet = myCanAllIn ? myBalance : Math.min(myBalance, tableCap);
  return {
    phase: table.phase,
    seed: table.seed,
    spinStartedAt: table.spinStartedAt,
    spinElapsedMs: table.spinStartedAt ? Math.max(0, Date.now() - table.spinStartedAt) : 0,
    winningNumber: table.winningNumber,
    winningColor: table.winningColor,
    history: table.history,
    deadline: table.deadline,
    message: table.message,
    results: table.results,
    myBets: me?.bets || [],
    myLocked: Boolean(me?.locked),
    myTotalBet: me?.totalBet || 0,
    fairPlay: {
      cap: tableCap,
      myMaxBet,
      canAllIn: myCanAllIn,
      loanAllInAvailable: Boolean(me?.loanAllInAvailable),
      active: true,
    },
    players: Array.from(table.players.values()).map((p) => ({
      userId: p.userId,
      username: p.username,
      avatar: p.avatar || null,
      balance: p.balance || 0,
      streak: p.streak || 0,
      streakBadge: describeStreakBadge(p.streak || 0),
      totalBet: p.totalBet,
      locked: p.locked,
      betsCount: p.bets.length,
      lastResult: p.lastResult,
    })),
  };
}

function broadcast(table) {
  if (!ioRef) return;
  const room = ioRef.sockets.adapter.rooms.get(`rl:${table.channelId}`);
  if (!room) return;
  for (const sid of room) {
    const sock = ioRef.sockets.sockets.get(sid);
    if (!sock) continue;
    sock.emit('rl:state', serializeTable(table, sock.data?.userId || null));
  }
}

function scheduleSpinCountdown(table) {
  if (table.phase !== 'betting') return;
  const players = Array.from(table.players.values());
  const locked = players.filter((p) => p.locked && p.totalBet > 0);
  if (!locked.length) {
    clearTimer(table);
    table.message = 'Haz tus apuestas en la mesa.';
    return;
  }
  if (!table.timer) {
    table.deadline = Date.now() + BET_WINDOW_MS;
    table.message = 'Girando en breve...';
    table.timer = setTimeout(() => startSpin(table), BET_WINDOW_MS);
  }
}

function startSpin(table) {
  clearTimer(table);
  const participants = Array.from(table.players.values()).filter((p) => p.locked && p.totalBet > 0);
  if (!participants.length) {
    table.phase = 'betting';
    table.message = 'Haz tus apuestas en la mesa.';
    broadcast(table);
    return;
  }

  const seed = generateSeed();
  const resolved = resolveRouletteSeed(seed);
  table.phase = 'spinning';
  table.seed = resolved.seed;
  table.spinStartedAt = Date.now();
  table.winningNumber = null;
  table.winningColor = null;
  table.results = [];
  table.message = `No va más · Semilla #${resolved.seed}`;
  broadcast(table);

  table.timer = setTimeout(() => resolvePayouts(table, resolved), resolved.durationMs);
}

async function resolvePayouts(table, resolved) {
  clearTimer(table);
  table.phase = 'payout';
  table.winningNumber = resolved.number;
  table.winningColor = resolved.color;

  table.history.unshift({ num: resolved.number, color: resolved.color, seed: resolved.seed });
  if (table.history.length > MAX_HISTORY) table.history.length = MAX_HISTORY;

  const colLabel = resolved.color === 'red' ? 'Rojo' : resolved.color === 'black' ? 'Negro' : 'Verde';
  table.message = `¡Ha salido el ${resolved.number} ${colLabel}!`;

  const results = [];
  const tasks = [];

  for (const p of table.players.values()) {
    if (!p.locked || p.totalBet <= 0) {
      p.lastResult = null;
      continue;
    }

    let returned = 0;
    for (const bet of p.bets) {
      const mult = payoutMultiplier(bet, resolved.number);
      if (mult > 0) returned += bet.amount * mult;
    }

    const netEuro = returned - p.totalBet;
    const outcome = netEuro > 0 ? 'w' : netEuro < 0 ? 'l' : 'd';
    const isBigWin = returned >= p.totalBet * 3;

    tasks.push(
      (async () => {
        if (returned > 0) {
          await storeRef.addCasinoBalance({ id: p.userId, username: p.username, avatar: p.avatar }, returned);
        }
        const res = await storeRef.recordRouletteRound(
          { id: p.userId, username: p.username, avatar: p.avatar },
          outcome,
          netEuro,
          isBigWin
        );
        const item = {
          userId: p.userId,
          username: p.username,
          avatar: p.avatar || null,
          totalBet: p.totalBet,
          returned,
          netEuro: res.finalNetEuro ?? netEuro,
          rawNetEuro: netEuro,
          tax: res.tax || 0,
          cashback: res.cashback || 0,
          eloDelta: res.delta,
          balance: res.balance,
          won: (res.finalNetEuro ?? netEuro) > 0,
        };
        p.balance = res.balance;
        p.streak = res.streak ?? 0;
        p.loanAllInAvailable = Boolean(res.loanAllInAvailable);
        p.lastResult = item;
        results.push(item);
      })().catch((err) => console.error('Error guardando Ruleta:', err))
    );
  }

  await Promise.all(tasks);
  results.sort((a, b) => b.netEuro - a.netEuro);
  table.results = results;
  broadcast(table);

  table.timer = setTimeout(() => {
    table.phase = 'betting';
    table.seed = null;
    table.spinStartedAt = null;
    table.results = [];
    table.message = 'Haz tus apuestas en la mesa.';
    for (const p of table.players.values()) {
      p.bets = [];
      p.totalBet = 0;
      p.locked = false;
      p.lastResult = null;
    }
    broadcast(table);
  }, PAYOUT_SHOW_MS);
}

function validateBets(rawBets) {
  if (!Array.isArray(rawBets) || !rawBets.length) return { error: 'No hay apuestas válidas.' };
  const valid = [];
  let total = 0;
  for (const b of rawBets.slice(0, 40)) {
    const amount = Math.floor(Number(b?.amount));
    if (!Number.isFinite(amount) || amount < 5) continue;
    const type = String(b?.type || '');
    if (type === 'number') {
      const v = Math.floor(Number(b.value));
      if (!Number.isInteger(v) || v < 0 || v > 36) continue;
      valid.push({ type, value: v, amount });
      total += amount;
    } else if (type === 'corner') {
      const arr = Array.isArray(b.value)
        ? b.value.map((x) => Math.floor(Number(x)))
        : String(b.value || '').split(',').map((x) => Math.floor(Number(x)));
      const uniq = Array.from(new Set(arr)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 36).sort((a, b2) => a - b2);
      if (uniq.length !== 4) continue;
      valid.push({ type, value: uniq, amount });
      total += amount;
    } else if (type === 'color' && (b.value === 'red' || b.value === 'black')) {
      valid.push({ type, value: b.value, amount });
      total += amount;
    } else if (type === 'parity' && (b.value === 'even' || b.value === 'odd')) {
      valid.push({ type, value: b.value, amount });
      total += amount;
    } else if (type === 'half' && (b.value === 'low' || b.value === 'high')) {
      valid.push({ type, value: b.value, amount });
      total += amount;
    } else if (type === 'dozen' && [1, 2, 3].includes(Number(b.value))) {
      valid.push({ type, value: Number(b.value), amount });
      total += amount;
    }
  }
  if (!valid.length || total <= 0) return { error: 'Selecciona al menos una apuesta válida (mín. 5 €).' };

  // Fair Play: evitar apuestas contradictorias para limpiar racha o farmear ELO
  const hasColor = new Set(valid.filter((b) => b.type === 'color').map((b) => b.value));
  if (hasColor.has('red') && hasColor.has('black')) {
    return { error: 'Fair Play: no puedes apostar a Rojo y Negro en la misma tirada.' };
  }
  const hasParity = new Set(valid.filter((b) => b.type === 'parity').map((b) => b.value));
  if (hasParity.has('even') && hasParity.has('odd')) {
    return { error: 'Fair Play: no puedes apostar a Par e Impar en la misma tirada.' };
  }
  const hasHalf = new Set(valid.filter((b) => b.type === 'half').map((b) => b.value));
  if (hasHalf.has('low') && hasHalf.has('high')) {
    return { error: 'Fair Play: no puedes apostar a 1–18 y 19–36 en la misma tirada.' };
  }
  const hasDozen = new Set(valid.filter((b) => b.type === 'dozen').map((b) => b.value));
  if (hasDozen.size >= 3) {
    return { error: 'Fair Play: no puedes cubrir las 3 docenas a la vez.' };
  }

  return { bets: valid, total };
}

function leaveWatcher(socket) {
  for (const table of tables.values()) {
    let changed = false;
    for (const [uid, p] of table.players.entries()) {
      if (p.socketIds.delete(socket.id) && p.socketIds.size === 0) {
        if (!p.locked || table.phase === 'betting') {
          table.players.delete(uid);
          changed = true;
        }
      }
    }
    if (changed) {
      broadcast(table);
      onPresenceChange?.(table.channelId);
    }
  }
}

export function registerRoulette(socket, ctx) {
  ioRef = ctx.io;
  storeRef = ctx.store;
  onPresenceChange = ctx.broadcastCasinoPresence;

  socket.on('rl:watch', async (_payload, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ ok: false });
    socket.data.userId = meta.user.id;
    const table = getOrCreateTable(meta.channelId);
    socket.join(`rl:${meta.channelId}`);
    const acct = await storeRef.getCasinoState(meta.user);

    if (!table.players.has(meta.user.id)) {
      table.players.set(meta.user.id, {
        userId: meta.user.id,
        username: meta.user.username,
        avatar: meta.user.avatar || null,
        balance: acct.balance,
        streak: acct.streak || 0,
        loanAllInAvailable: Boolean(acct.loanAllInAvailable),
        socketIds: new Set([socket.id]),
        bets: [],
        totalBet: 0,
        locked: false,
        lastResult: null,
      });
    } else {
      const p = table.players.get(meta.user.id);
      p.socketIds.add(socket.id);
      p.username = meta.user.username;
      p.avatar = meta.user.avatar || p.avatar;
      p.balance = acct.balance;
      p.streak = acct.streak || 0;
      p.loanAllInAvailable = Boolean(acct.loanAllInAvailable);
    }

    broadcast(table);
    onPresenceChange?.(meta.channelId);
    cb?.({ ok: true, state: serializeTable(table, meta.user.id) });
  });

  socket.on('rl:unwatch', () => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    socket.leave(`rl:${meta.channelId}`);
    leaveWatcher(socket);
  });

  socket.on('rl:bet', async ({ bets } = {}, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ error: 'No identificado' });
    const table = getOrCreateTable(meta.channelId);
    if (table.phase !== 'betting') return cb?.({ error: 'La ruleta ya está girando.' });

    let p = table.players.get(meta.user.id);
    if (!p) {
      p = {
        userId: meta.user.id,
        username: meta.user.username,
        avatar: meta.user.avatar || null,
        socketIds: new Set([socket.id]),
        bets: [],
        totalBet: 0,
        locked: false,
        lastResult: null,
      };
      table.players.set(meta.user.id, p);
    }
    if (p.locked) return cb?.({ error: 'Ya confirmaste tu apuesta para esta tirada.' });

    const validated = validateBets(bets);
    if (validated.error) return cb?.({ error: validated.error });

    const acct = await storeRef.getCasinoState(meta.user);
    p.balance = acct.balance;
    p.streak = acct.streak || 0;
    p.loanAllInAvailable = Boolean(acct.loanAllInAvailable);
    if (acct.balance < validated.total) {
      return cb?.({ error: 'Saldo insuficiente. Pide un préstamo en el lobby del Casino.', needLoan: true });
    }

    const tableCap = getTableCap(table);
    const canAllIn = canUseAllInOverride(acct.balance, acct.loanAllInAvailable);
    const maxBet = canAllIn ? acct.balance : Math.min(acct.balance, tableCap);
    if (validated.total > maxBet) {
      return cb?.({ error: `Fair Play: el máximo de esta ronda es ${maxBet} € (50% del saldo más bajo).` });
    }
    if (validated.total > tableCap && acct.loanAllInAvailable) {
      p.loanAllInAvailable = false;
      await storeRef.consumeLoanAllIn(meta.user);
    }

    await storeRef.addCasinoBalance(meta.user, -validated.total);
    await storeRef.recordJoinTable(meta.user, 'roulette');
    p.balance = acct.balance - validated.total;
    p.bets = validated.bets;
    p.totalBet = validated.total;
    p.locked = true;

    scheduleSpinCountdown(table);
    broadcast(table);
    onPresenceChange?.(meta.channelId);
    cb?.({ ok: true, balance: acct.balance - validated.total });
  });

  socket.on('rl:spinNow', (_payload, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ error: 'No identificado' });
    const table = getOrCreateTable(meta.channelId);
    if (table.phase !== 'betting') return cb?.({ error: 'Ya está girando.' });
    const locked = Array.from(table.players.values()).filter((p) => p.locked && p.totalBet > 0);
    if (!locked.length) return cb?.({ error: 'Al menos un jugador debe apostar primero.' });
    startSpin(table);
    cb?.({ ok: true });
  });

  socket.on('disconnect', () => {
    leaveWatcher(socket);
  });
}
