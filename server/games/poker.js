import { createDeck, evaluateHoldem, compareHandScore } from './cards.js';
import { getFairPlayCap, canUseAllInOverride, describeStreakBadge } from './fairPlay.js';

const MAX_SEATS = 6;
const SB_AMOUNT = 10;
const BB_AMOUNT = 20;
const TURN_MS = 30_000;
const START_DELAY_MS = 1_500;
const RUNOUT_STEP_MS = 800;
const SHOWDOWN_MS = 4_200;

const tables = new Map(); // channelId -> Table
const socketSeat = new Map(); // socketId -> { channelId, seatIdx }

let ioRef = null;
let storeRef = null;
let onPresenceChange = null;

export function getPokerPlayers(channelId) {
  const table = tables.get(channelId);
  if (!table) return [];
  return table.seats
    .filter(Boolean)
    .map((s) => ({ id: s.userId, username: s.username, avatar: s.avatar || null }));
}

function getOrCreateTable(channelId) {
  if (!tables.has(channelId)) {
    tables.set(channelId, {
      channelId,
      deck: [],
      phase: 'waiting', // waiting | preflop | flop | turn | river | showdown
      seats: Array(MAX_SEATS).fill(null),
      board: [],
      dealerIdx: -1,
      sbIdx: -1,
      bbIdx: -1,
      turnIdx: -1,
      currentBet: 0,
      minRaise: BB_AMOUNT,
      handCap: 0,
      revealAllIn: false,
      deadline: null,
      timer: null,
      message: 'Siéntate para empezar (mínimo 2 jugadores).',
      winnersInfo: [],
      roundSummary: [],
      savedChips: new Map(), // userId -> chips al levantarse
    });
  }
  return tables.get(channelId);
}

function clearTimer(table) {
  if (table.timer) {
    clearTimeout(table.timer);
    table.timer = null;
  }
  table.deadline = null;
}

function activeSeatsWithChips(table) {
  const out = [];
  for (let i = 0; i < MAX_SEATS; i++) {
    const s = table.seats[i];
    if (s && !s.leaving && s.chips > 0) out.push(i);
  }
  return out;
}

function nextIndex(table, fromIdx, predicate) {
  for (let step = 1; step <= MAX_SEATS; step++) {
    const idx = (fromIdx + step + MAX_SEATS) % MAX_SEATS;
    if (predicate(table.seats[idx], idx)) return idx;
  }
  return -1;
}

function totalPot(table) {
  return table.seats.reduce((acc, s) => acc + (s ? s.totalBet : 0), 0);
}

function serializeForViewer(table, viewerUserId) {
  const pot = totalPot(table);
  const viewerIdx = table.seats.findIndex((s) => s?.userId === viewerUserId);
  const viewerSeat = viewerIdx !== -1 ? table.seats[viewerIdx] : null;

  let myHandName = null;
  if (viewerSeat && viewerSeat.inHand && !viewerSeat.folded && viewerSeat.cards.length === 2 && table.board.length >= 3) {
    myHandName = evaluateHoldem([...viewerSeat.cards, ...table.board]).name;
  }

  return {
    phase: table.phase,
    board: table.board,
    pot,
    dealerIdx: table.dealerIdx,
    sbIdx: table.sbIdx,
    bbIdx: table.bbIdx,
    turnIdx: table.turnIdx,
    currentBet: table.currentBet,
    minRaise: table.minRaise,
    bigBlind: BB_AMOUNT,
    smallBlind: SB_AMOUNT,
    fairPlay: {
      cap: table.handCap || getFairPlayCap(table.seats.filter(Boolean).map((s) => s.chips + (s.totalBet || 0)), BB_AMOUNT),
      active: true,
    },
    deadline: table.deadline,
    message: table.message,
    myHandName,
    winnersInfo: table.winnersInfo,
    roundSummary: table.roundSummary || [],
    seats: table.seats.map((s) => {
      if (!s) return null;
      const showCards =
        s.userId === viewerUserId ||
        (s.inHand && !s.folded && (table.phase === 'showdown' || table.revealAllIn));
      const baseCap = table.handCap || getFairPlayCap(table.seats.filter(Boolean).map((x) => x.chips + (x.totalBet || 0)), BB_AMOUNT);
      const canAllIn = canUseAllInOverride(s.startingChips ?? (s.chips + s.totalBet), s.loanAllInAvailable);
      const maxTotalBet = s.maxTotalBet || (canAllIn ? s.chips + s.totalBet : Math.min(s.chips + s.totalBet, baseCap));

      return {
        userId: s.userId,
        username: s.username,
        avatar: s.avatar,
        elo: s.elo,
        chips: s.chips,
        streak: s.streak || 0,
        streakBadge: describeStreakBadge(s.streak || 0),
        loanAllInAvailable: Boolean(s.loanAllInAvailable),
        canAllIn,
        maxTotalBet,
        inHand: s.inHand,
        folded: s.folded,
        allIn: s.allIn,
        streetBet: s.streetBet,
        totalBet: s.totalBet,
        leaving: s.leaving,
        lastAction: s.lastAction,
        lastResult: s.lastResult,
        cards: s.cards.length ? (showCards ? s.cards : [null, null]) : [],
        handName:
          showCards && s.inHand && !s.folded && s.cards.length === 2 && table.board.length === 5
            ? evaluateHoldem([...s.cards, ...table.board]).name
            : null,
      };
    }),
  };
}

function broadcast(table) {
  if (!ioRef) return;
  const room = ioRef.sockets.adapter.rooms.get(`pk:${table.channelId}`);
  if (!room) return;
  for (const sid of room) {
    const sock = ioRef.sockets.sockets.get(sid);
    if (!sock) continue;
    const viewerId = sock.data?.userId || null;
    sock.emit('pk:state', serializeForViewer(table, viewerId));
  }
}

function scheduleNextHand(table, delay = START_DELAY_MS) {
  clearTimer(table);
  // Eliminar jugadores marcados como leaving
  for (let i = 0; i < MAX_SEATS; i++) {
    if (table.seats[i]?.leaving) {
      table.savedChips.set(table.seats[i].userId, table.seats[i].chips);
      table.seats[i] = null;
    }
  }

  const ready = activeSeatsWithChips(table);
  if (ready.length < 2) {
    table.phase = 'waiting';
    table.board = [];
    table.turnIdx = -1;
    table.revealAllIn = false;
    table.winnersInfo = [];
    table.roundSummary = [];
    for (const s of table.seats) {
      if (!s) continue;
      s.cards = [];
      s.inHand = false;
      s.folded = false;
      s.allIn = false;
      s.streetBet = 0;
      s.totalBet = 0;
      s.lastAction = null;
    }
    table.message = ready.length === 1 ? 'Esperando al menos 1 rival con fichas.' : 'Siéntate para empezar (mínimo 2 jugadores).';
    broadcast(table);
    return;
  }

  table.deadline = Date.now() + delay;
  table.timer = setTimeout(() => startHand(table), delay);
  broadcast(table);
}

function postBlind(seat, amount) {
  const paid = Math.min(seat.chips, amount);
  seat.chips -= paid;
  seat.streetBet = paid;
  seat.totalBet = paid;
  if (seat.chips === 0) seat.allIn = true;
  return paid;
}

function startHand(table) {
  clearTimer(table);
  for (let i = 0; i < MAX_SEATS; i++) {
    if (table.seats[i]?.leaving) {
      table.savedChips.set(table.seats[i].userId, table.seats[i].chips);
      table.seats[i] = null;
    }
  }

  const ready = activeSeatsWithChips(table);
  if (ready.length < 2) return scheduleNextHand(table);

  table.deck = createDeck(1);
  table.board = [];
  table.phase = 'preflop';
  table.revealAllIn = false;
  table.winnersInfo = [];
  table.roundSummary = [];
  table.currentBet = BB_AMOUNT;
  table.minRaise = BB_AMOUNT;
  table.handCap = getFairPlayCap(ready.map((i) => table.seats[i].chips), BB_AMOUNT);

  for (const s of table.seats) {
    if (!s) continue;
    s.lastResult = null;
    s.lastAction = null;
    s.streetBet = 0;
    s.totalBet = 0;
    s.acted = false;
    s.allIn = false;
    s.startingChips = s.chips;
    const allowAllIn = canUseAllInOverride(s.chips, s.loanAllInAvailable);
    s.maxTotalBet = allowAllIn ? s.chips : Math.min(s.chips, table.handCap);
    s.usedLoanAllIn = false;
    if (s.chips > 0 && !s.leaving) {
      s.inHand = true;
      s.folded = false;
      s.cards = [table.deck.pop(), table.deck.pop()];
    } else {
      s.inHand = false;
      s.folded = false;
      s.cards = [];
    }
  }

  // Botón dealer
  table.dealerIdx = nextIndex(table, table.dealerIdx, (s) => s && s.inHand);

  if (ready.length === 2) {
    // Heads-up: Dealer = SB, otro = BB
    table.sbIdx = table.dealerIdx;
    table.bbIdx = nextIndex(table, table.sbIdx, (s) => s && s.inHand);
  } else {
    table.sbIdx = nextIndex(table, table.dealerIdx, (s) => s && s.inHand);
    table.bbIdx = nextIndex(table, table.sbIdx, (s) => s && s.inHand);
  }

  const sbPaid = postBlind(table.seats[table.sbIdx], SB_AMOUNT);
  const bbPaid = postBlind(table.seats[table.bbIdx], BB_AMOUNT);
  table.seats[table.sbIdx].lastAction = `SB ${sbPaid} €`;
  table.seats[table.bbIdx].lastAction = `BB ${bbPaid} €`;
  table.currentBet = Math.max(sbPaid, bbPaid);

  const firstToAct = ready.length === 2
    ? table.sbIdx
    : nextIndex(table, table.bbIdx, (s) => s && s.inHand && !s.folded && !s.allIn);

  table.message = 'Preflop';
  setTurn(table, firstToAct);
}

function alivePlayers(table) {
  return table.seats.filter((s) => s && s.inHand && !s.folded);
}

function canActPlayers(table) {
  return table.seats.filter((s) => s && s.inHand && !s.folded && !s.allIn);
}

function isStreetDone(table) {
  const alive = alivePlayers(table);
  if (alive.length <= 1) return true;
  const actors = canActPlayers(table);
  if (actors.length === 0) return true;
  if (actors.length === 1 && actors[0].streetBet >= table.currentBet) return true;
  return actors.every((s) => s.acted && s.streetBet === table.currentBet);
}

function setTurn(table, idx) {
  clearTimer(table);
  if (isStreetDone(table)) {
    return advanceStreet(table);
  }
  if (idx === -1) {
    return advanceStreet(table);
  }
  const seat = table.seats[idx];
  if (!seat || !seat.inHand || seat.folded || seat.allIn) {
    const next = nextIndex(table, idx, (s) => s && s.inHand && !s.folded && !s.allIn);
    return setTurn(table, next);
  }

  table.turnIdx = idx;
  table.deadline = Date.now() + TURN_MS;
  table.message = `Turno de ${seat.username}`;
  table.timer = setTimeout(() => {
    const cur = table.seats[idx];
    if (!cur || table.turnIdx !== idx) return;
    const toCall = Math.max(0, table.currentBet - cur.streetBet);
    applyAction(table, idx, toCall === 0 ? 'check' : 'fold');
  }, TURN_MS);

  broadcast(table);
}

function advanceStreet(table) {
  clearTimer(table);
  table.turnIdx = -1;

  const alive = alivePlayers(table);
  if (alive.length <= 1) {
    return finishHand(table, false);
  }

  for (const s of table.seats) {
    if (!s) continue;
    s.streetBet = 0;
    s.acted = false;
  }
  table.currentBet = 0;
  table.minRaise = BB_AMOUNT;

  if (table.phase === 'preflop') {
    table.phase = 'flop';
    table.board.push(table.deck.pop(), table.deck.pop(), table.deck.pop());
    table.message = 'Flop';
  } else if (table.phase === 'flop') {
    table.phase = 'turn';
    table.board.push(table.deck.pop());
    table.message = 'Turn';
  } else if (table.phase === 'turn') {
    table.phase = 'river';
    table.board.push(table.deck.pop());
    table.message = 'River';
  } else if (table.phase === 'river') {
    return finishHand(table, true);
  }

  // Si todos (o todos menos 1) están all-in, mostramos cartas y repartimos automático
  const actors = canActPlayers(table);
  if (actors.length <= 1) {
    table.revealAllIn = true;
    broadcast(table);
    table.timer = setTimeout(() => advanceStreet(table), RUNOUT_STEP_MS);
    return;
  }

  const first = nextIndex(table, table.dealerIdx, (s) => s && s.inHand && !s.folded && !s.allIn);
  setTurn(table, first);
}

function buildSidePots(table) {
  const contributors = [];
  for (let i = 0; i < MAX_SEATS; i++) {
    const s = table.seats[i];
    if (s && s.inHand && s.totalBet > 0) contributors.push({ idx: i, seat: s, bet: s.totalBet });
  }
  const levels = Array.from(new Set(contributors.map((c) => c.bet))).sort((a, b) => a - b);
  const pots = [];
  let prev = 0;
  for (const lvl of levels) {
    const slice = lvl - prev;
    if (slice <= 0) continue;
    const inSlice = contributors.filter((c) => c.bet >= lvl);
    const eligible = inSlice.filter((c) => !c.seat.folded).map((c) => c.idx);
    pots.push({ amount: slice * inSlice.length, eligible });
    prev = lvl;
  }
  return pots;
}

async function finishHand(table, isShowdown) {
  clearTimer(table);
  table.phase = 'showdown';
  table.turnIdx = -1;

  const payouts = new Map(); // seatIdx -> amount
  const participants = [];
  for (let i = 0; i < MAX_SEATS; i++) {
    const s = table.seats[i];
    if (s && s.inHand) {
      payouts.set(i, 0);
      participants.push(i);
    }
  }

  const pots = buildSidePots(table);
  const handScores = new Map();
  if (isShowdown) {
    for (const i of participants) {
      const s = table.seats[i];
      if (!s.folded && s.cards.length === 2 && table.board.length === 5) {
        handScores.set(i, evaluateHoldem([...s.cards, ...table.board]));
      }
    }
  }

  const winnersSummary = [];

  for (const pot of pots) {
    if (!pot.eligible.length) continue;

    let bestWinners = [];
    if (!isShowdown || pot.eligible.length === 1) {
      bestWinners = [pot.eligible[0]];
    } else {
      let bestScore = null;
      for (const idx of pot.eligible) {
        const sc = handScores.get(idx);
        if (!bestScore || compareHandScore(sc, bestScore) > 0) {
          bestScore = sc;
          bestWinners = [idx];
        } else if (compareHandScore(sc, bestScore) === 0) {
          bestWinners.push(idx);
        }
      }
    }

    // Orden horario desde después del dealer para la ficha sobrante
    bestWinners.sort((a, b) => {
      const da = (a - table.dealerIdx + MAX_SEATS) % MAX_SEATS;
      const db = (b - table.dealerIdx + MAX_SEATS) % MAX_SEATS;
      return da - db;
    });

    const share = Math.floor(pot.amount / bestWinners.length);
    const rem = pot.amount % bestWinners.length;

    bestWinners.forEach((idx, k) => {
      const gain = share + (k < rem ? 1 : 0);
      payouts.set(idx, (payouts.get(idx) || 0) + gain);
    });

    for (const idx of bestWinners) {
      const sc = handScores.get(idx);
      const ws = table.seats[idx];
      winnersSummary.push({
        userId: ws.userId,
        username: ws.username,
        avatar: ws.avatar || null,
        amount: share,
        handName: sc?.name || 'Todos se retiraron',
      });
    }
  }

  const eloEntries = [];
  for (const idx of participants) {
    const s = table.seats[idx];
    const paid = payouts.get(idx) || 0;
    s.chips += paid;
    const netEuro = paid - s.totalBet;
    eloEntries.push({
      idx,
      user: { id: s.userId, username: s.username, avatar: s.avatar },
      netEuro,
      rankScore: paid > 0 ? 1 : 0,
    });
    // Persistir saldo unificado real en el wallet de casino
    storeRef.setCasinoBalance({ id: s.userId, username: s.username, avatar: s.avatar }, s.chips).catch(() => {});
  }

  const roundSummary = [];
  try {
    if (eloEntries.length >= 2) {
      const eloRes = await storeRef.recordPokerHand(eloEntries);
      for (const e of eloEntries) {
        const s = table.seats[e.idx];
        const er = eloRes[s.userId];
        const sc = handScores.get(e.idx);
        if (er) {
          s.elo = er.elo;
          s.chips = er.balance;
          s.streak = er.streak ?? 0;
          s.loanAllInAvailable = Boolean(er.loanAllInAvailable);
        }
        const finalNetEuro = er?.finalNetEuro ?? e.netEuro;
        s.lastResult = {
          netEuro: finalNetEuro,
          rawNetEuro: e.netEuro,
          tax: er?.tax || 0,
          cashback: er?.cashback || 0,
          eloDelta: er?.delta ?? 0,
          handName: isShowdown && !s.folded ? sc?.name || '' : '',
          won: e.rankScore === 1,
        };
        roundSummary.push({
          userId: s.userId,
          username: s.username,
          avatar: s.avatar || null,
          netEuro: finalNetEuro,
          rawNetEuro: e.netEuro,
          tax: er?.tax || 0,
          cashback: er?.cashback || 0,
          eloDelta: er?.delta ?? 0,
          handName: s.lastResult.handName,
          won: e.rankScore === 1,
        });
      }
      roundSummary.sort((a, b) => b.netEuro - a.netEuro);
    }
  } catch (err) {
    console.error('Error guardando Poker:', err);
  }

  table.winnersInfo = winnersSummary;
  table.roundSummary = roundSummary;
  if (winnersSummary.length) {
    const top = winnersSummary[0];
    table.message = `${top.username} gana (${top.handName}).`;
  } else {
    table.message = 'Mano finalizada.';
  }

  broadcast(table);
  table.timer = setTimeout(() => scheduleNextHand(table, START_DELAY_MS), SHOWDOWN_MS);
}

function applyAction(table, idx, action, rawAmount) {
  const s = table.seats[idx];
  if (!s || !s.inHand || s.folded || s.allIn) return { error: 'No puedes actuar.' };

  const toCall = Math.max(0, table.currentBet - s.streetBet);

  if (action === 'fold') {
    s.folded = true;
    s.acted = true;
    s.lastAction = 'Retirado';
  } else if (action === 'check') {
    if (toCall > 0) return { error: 'Debes igualar o retirarte.' };
    s.acted = true;
    s.lastAction = 'Pasa';
  } else if (action === 'call') {
    const capRem = Math.max(0, (s.maxTotalBet || (s.totalBet + s.chips)) - s.totalBet);
    const pay = Math.min(s.chips, toCall, capRem);
    s.chips -= pay;
    s.streetBet += pay;
    s.totalBet += pay;
    if (s.totalBet > table.handCap && s.loanAllInAvailable && !s.usedLoanAllIn) {
      s.usedLoanAllIn = true;
      s.loanAllInAvailable = false;
      storeRef.consumeLoanAllIn({ id: s.userId, username: s.username, avatar: s.avatar }).catch(() => {});
    }
    if (s.chips === 0 || (s.maxTotalBet && s.totalBet >= s.maxTotalBet)) s.allIn = true;
    s.acted = true;
    s.lastAction = s.allIn ? `All-in ${s.totalBet} €` : `Iguala ${pay} €`;
  } else if (action === 'raise') {
    const capRem = Math.max(0, (s.maxTotalBet || (s.totalBet + s.chips)) - s.totalBet);
    const maxTotal = s.streetBet + Math.min(s.chips, capRem);
    const minTotal = Math.min(maxTotal, table.currentBet + table.minRaise);
    let target = Math.floor(Number(rawAmount));
    if (!Number.isFinite(target)) target = minTotal;
    target = Math.max(Math.min(target, maxTotal), minTotal);

    const pay = target - s.streetBet;
    if (pay <= 0) return { error: 'Subida inválida o tope Fair Play alcanzado.' };

    const raiseDiff = target - table.currentBet;
    if (raiseDiff >= table.minRaise) table.minRaise = raiseDiff;
    const prevBet = table.currentBet;
    if (target > table.currentBet) table.currentBet = target;

    s.chips -= pay;
    s.streetBet = target;
    s.totalBet += pay;
    if (s.totalBet > table.handCap && s.loanAllInAvailable && !s.usedLoanAllIn) {
      s.usedLoanAllIn = true;
      s.loanAllInAvailable = false;
      storeRef.consumeLoanAllIn({ id: s.userId, username: s.username, avatar: s.avatar }).catch(() => {});
    }
    if (s.chips === 0 || (s.maxTotalBet && s.totalBet >= s.maxTotalBet)) s.allIn = true;
    s.acted = true;
    s.lastAction = s.allIn ? `All-in ${s.totalBet} €` : prevBet === 0 ? `Apuesta ${target} €` : `Sube a ${target} €`;

    // Reabrir acción al resto de jugadores activos
    for (let i = 0; i < MAX_SEATS; i++) {
      const o = table.seats[i];
      if (i !== idx && o && o.inHand && !o.folded && !o.allIn) {
        o.acted = false;
      }
    }
  } else {
    return { error: 'Acción inválida.' };
  }

  const next = nextIndex(table, idx, (o) => o && o.inHand && !o.folded && !o.allIn);
  setTurn(table, next);
  return { ok: true };
}

function handleLeave(socket, user, unwatch = false) {
  let ref = socketSeat.get(socket.id);
  socketSeat.delete(socket.id);

  if (!ref && user?.id) {
    for (const [channelId, t] of tables.entries()) {
      const idx = t.seats.findIndex((seat) => seat?.userId === user.id);
      if (idx !== -1) {
        ref = { channelId, seatIdx: idx };
        break;
      }
    }
  }
  if (!ref) return;
  if (unwatch) socket.leave(`pk:${ref.channelId}`);

  const table = tables.get(ref.channelId);
  if (!table) return;

  const s = table.seats[ref.seatIdx];
  if (!s || s.userId !== user?.id) return;

  if (table.phase === 'waiting' || table.phase === 'showdown' || !s.inHand) {
    storeRef.setCasinoBalance({ id: s.userId, username: s.username, avatar: s.avatar }, s.chips).catch(() => {});
    table.seats[ref.seatIdx] = null;
    broadcast(table);
    onPresenceChange?.(ref.channelId);
    return;
  }

  s.leaving = true;
  if (!s.folded && !s.allIn && table.phase !== 'showdown') {
    if (table.turnIdx === ref.seatIdx) {
      applyAction(table, ref.seatIdx, 'fold');
      return;
    }
    s.folded = true;
    s.acted = true;
    s.lastAction = 'Se marchó';
    if (alivePlayers(table).length <= 1) {
      finishHand(table, false);
      return;
    }
  }
  broadcast(table);
  onPresenceChange?.(ref.channelId);
}

export function registerPoker(socket, ctx) {
  ioRef = ctx.io;
  storeRef = ctx.store;
  onPresenceChange = ctx.broadcastCasinoPresence;

  socket.on('pk:watch', (_payload, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ ok: false });
    socket.data.userId = meta.user.id;
    const table = getOrCreateTable(meta.channelId);
    socket.join(`pk:${meta.channelId}`);
    cb?.({ ok: true, state: serializeForViewer(table, meta.user.id) });
  });

  socket.on('pk:unwatch', () => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    handleLeave(socket, meta.user, true);
    socket.leave(`pk:${meta.channelId}`);
  });

  socket.on('pk:join', async ({ seatIdx } = {}, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ error: 'No identificado' });
    socket.data.userId = meta.user.id;

    const table = getOrCreateTable(meta.channelId);
    socket.join(`pk:${meta.channelId}`);

    const existingIdx = table.seats.findIndex((s) => s?.userId === meta.user.id);
    if (existingIdx !== -1) {
      const s = table.seats[existingIdx];
      s.socketId = socket.id;
      s.leaving = false;
      const acct = await storeRef.getCasinoState(meta.user);
      s.chips = acct.balance;
      s.elo = acct.elo;
      s.streak = acct.streak || 0;
      s.loanAllInAvailable = Boolean(acct.loanAllInAvailable);
      socketSeat.set(socket.id, { channelId: meta.channelId, seatIdx: existingIdx });
      if (table.phase === 'waiting') scheduleNextHand(table);
      else broadcast(table);
      onPresenceChange?.(meta.channelId);
      return cb?.({ ok: true, seatIdx: existingIdx, alreadySeated: true, balance: acct.balance });
    }

    const idx = Number.isInteger(seatIdx) && seatIdx >= 0 && seatIdx < MAX_SEATS && !table.seats[seatIdx]
      ? seatIdx
      : table.seats.findIndex((s) => !s);
    if (idx === -1) return cb?.({ error: 'Mesa llena.' });

    const acct = await storeRef.getCasinoState(meta.user);
    if (acct.balance < BB_AMOUNT) {
      return cb?.({ error: `Necesitas al menos ${BB_AMOUNT} €. Pide un préstamo en el lobby del Casino.`, needLoan: true });
    }
    await storeRef.recordJoinTable(meta.user, 'poker');

    table.seats[idx] = {
      socketId: socket.id,
      userId: meta.user.id,
      username: meta.user.username,
      avatar: meta.user.avatar || null,
      elo: acct.elo,
      chips: acct.balance,
      streak: acct.streak || 0,
      loanAllInAvailable: Boolean(acct.loanAllInAvailable),
      cards: [],
      inHand: false,
      folded: false,
      allIn: false,
      acted: false,
      streetBet: 0,
      totalBet: 0,
      leaving: false,
      lastAction: null,
      lastResult: null,
    };

    socketSeat.set(socket.id, { channelId: meta.channelId, seatIdx: idx });
    if (table.phase === 'waiting') scheduleNextHand(table);
    else broadcast(table);
    onPresenceChange?.(meta.channelId);
    cb?.({ ok: true, seatIdx: idx });
  });

  socket.on('pk:leave', (_payload, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    const ref = socketSeat.get(socket.id);
    const table = ref ? tables.get(ref.channelId) : null;
    const s = table && ref ? table.seats[ref.seatIdx] : null;
    if (s && s.inHand && !s.folded && table.phase !== 'waiting' && table.phase !== 'showdown') {
      return cb?.({ error: 'No puedes levantarte en mitad de una mano.' });
    }
    handleLeave(socket, meta.user, false);
    cb?.({ ok: true });
  });

  socket.on('pk:action', ({ action, amount } = {}, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    const ref = socketSeat.get(socket.id);
    if (!meta || !ref) return cb?.({ error: 'No estás sentado.' });

    const table = tables.get(ref.channelId);
    if (!table || table.turnIdx !== ref.seatIdx || table.phase === 'waiting' || table.phase === 'showdown') {
      return cb?.({ error: 'No es tu turno.' });
    }

    const res = applyAction(table, ref.seatIdx, action, amount);
    cb?.(res);
  });

  socket.on('disconnect', () => {
    const meta = ctx.socketMeta.get(socket.id);
    if (meta) handleLeave(socket, meta.user, true);
  });
}
