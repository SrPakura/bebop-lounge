import { createDeck, bjHandValue } from './cards.js';

const MAX_SEATS = 5;
const JOIN_BONUS = 1000;
const BET_WINDOW_MS = 16_000;
const TURN_MS = 30_000;
const DEALER_STEP_MS = 560;
const PAYOUT_SHOW_MS = 4_800;

const tables = new Map(); // channelId -> Table
const socketSeat = new Map(); // socketId -> { channelId, seatIdx }

let ioRef = null;
let storeRef = null;

function getOrCreateTable(channelId) {
  if (!tables.has(channelId)) {
    tables.set(channelId, {
      channelId,
      shoe: createDeck(6),
      phase: 'betting', // betting | playing | dealer | payout
      seats: Array(MAX_SEATS).fill(null),
      dealer: { cards: [], hideHole: true },
      turnSeat: -1,
      turnHand: 0,
      deadline: null,
      timer: null,
      roundMessage: 'Sitúate en un asiento para empezar.',
      roundSeq: 0,
      savedChips: new Map(), // userId -> chips al levantarse (evita farmeo salir/entrar)
    });
  }
  return tables.get(channelId);
}

function draw(table) {
  if (table.shoe.length < 60) table.shoe = createDeck(6);
  return table.shoe.pop();
}

function clearTimer(table) {
  if (table.timer) {
    clearTimeout(table.timer);
    table.timer = null;
  }
  table.deadline = null;
}

function serializeTable(table) {
  const dealerInfo = table.dealer.hideHole && table.dealer.cards.length >= 2
    ? {
        cards: [table.dealer.cards[0], null],
        value: bjHandValue([table.dealer.cards[0]]).total,
        hideHole: true,
      }
    : {
        cards: table.dealer.cards,
        value: table.dealer.cards.length ? bjHandValue(table.dealer.cards).total : 0,
        hideHole: false,
      };

  return {
    phase: table.phase,
    dealer: dealerInfo,
    turnSeat: table.turnSeat,
    turnHand: table.turnHand,
    deadline: table.deadline,
    message: table.roundMessage,
    shoeLeft: table.shoe.length,
    seats: table.seats.map((s) => {
      if (!s) return null;
      return {
        userId: s.userId,
        username: s.username,
        avatar: s.avatar,
        elo: s.elo,
        chips: s.chips,
        pendingBet: s.pendingBet,
        betLocked: s.betLocked,
        leaving: s.leaving,
        lastOutcome: s.lastOutcome,
        hands: s.hands.map((h) => {
          const val = bjHandValue(h.cards);
          return {
            cards: h.cards,
            bet: h.bet,
            total: val.total,
            soft: val.soft,
            isBlackjack: val.isBlackjack,
            isBust: val.isBust,
            done: h.done,
            result: h.result,
            canDouble: !h.done && h.cards.length === 2 && !h.isSplitAce && s.chips >= h.bet,
            canSplit: !h.done && h.cards.length === 2 && s.hands.length < 2 && h.cards[0].r === h.cards[1].r && s.chips >= h.bet,
          };
        }),
      };
    }),
  };
}

function broadcast(table) {
  ioRef?.to(`bj:${table.channelId}`).emit('bj:state', serializeTable(table));
}

function seatedPlayers(table) {
  return table.seats.filter(Boolean);
}

function findNextPlayable(table, startSeat, startHand) {
  for (let si = startSeat; si < MAX_SEATS; si++) {
    const s = table.seats[si];
    if (!s || !s.hands.length) continue;
    const hFrom = si === startSeat ? startHand : 0;
    for (let hi = hFrom; hi < s.hands.length; hi++) {
      if (!s.hands[hi].done) return { seatIdx: si, handIdx: hi };
    }
  }
  return null;
}

function startBetting(table) {
  clearTimer(table);
  table.phase = 'betting';
  table.dealer = { cards: [], hideHole: true };
  table.turnSeat = -1;
  table.turnHand = 0;

  for (let i = 0; i < MAX_SEATS; i++) {
    const s = table.seats[i];
    if (!s) continue;
    if (s.leaving) {
      table.savedChips.set(s.userId, s.chips);
      table.seats[i] = null;
      continue;
    }
    s.hands = [];
    s.betLocked = false;
    s.pendingBet = 0;
    s.roundWagered = 0;
  }

  const count = seatedPlayers(table).length;
  table.roundMessage = count ? 'Haz tu apuesta para empezar.' : 'Sitúate en un asiento para empezar.';
  broadcast(table);
}

function scheduleBetCountdown(table) {
  if (table.phase !== 'betting') return;
  const active = seatedPlayers(table);
  const locked = active.filter((s) => s.betLocked);
  const readyToBet = active.filter((s) => s.chips > 0 || s.betLocked);

  if (!locked.length) {
    clearTimer(table);
    table.roundMessage = active.length ? 'Haz tu apuesta para empezar.' : 'Sitúate en un asiento para empezar.';
    return;
  }

  // Si todos los jugadores con saldo ya apostaron, repartimos rápido
  if (locked.length >= readyToBet.length) {
    clearTimer(table);
    table.timer = setTimeout(() => startRound(table), 450);
    return;
  }

  if (!table.timer) {
    table.deadline = Date.now() + BET_WINDOW_MS;
    table.roundMessage = 'Esperando apuestas...';
    table.timer = setTimeout(() => startRound(table), BET_WINDOW_MS);
  }
}

function startRound(table) {
  clearTimer(table);
  const participants = table.seats.filter((s) => s && s.betLocked && s.pendingBet > 0);
  if (!participants.length) {
    return startBetting(table);
  }

  table.roundSeq++;
  table.phase = 'playing';
  table.dealer = { cards: [draw(table), draw(table)], hideHole: true };

  for (const s of table.seats) {
    if (!s) continue;
    s.lastOutcome = null;
    if (s.betLocked && s.pendingBet > 0) {
      const c1 = draw(table);
      const c2 = draw(table);
      const val = bjHandValue([c1, c2]);
      s.roundWagered = s.pendingBet;
      s.hands = [{ cards: [c1, c2], bet: s.pendingBet, done: val.isBlackjack, isSplitAce: false, result: null }];
    } else {
      s.hands = [];
      s.roundWagered = 0;
    }
  }

  // Comprobar si la banca tiene blackjack natural
  const dealerBj = bjHandValue(table.dealer.cards).isBlackjack;
  if (dealerBj) {
    table.dealer.hideHole = false;
    table.roundMessage = 'La banca tiene Blackjack.';
    return resolvePayouts(table);
  }

  advanceTurn(table, 0, 0);
}

function advanceTurn(table, fromSeat, fromHand) {
  clearTimer(table);
  const next = findNextPlayable(table, fromSeat, fromHand);
  if (!next) {
    return startDealerPhase(table);
  }

  table.turnSeat = next.seatIdx;
  table.turnHand = next.handIdx;
  const seat = table.seats[next.seatIdx];
  table.roundMessage = `Turno de ${seat.username}`;
  table.deadline = Date.now() + TURN_MS;

  table.timer = setTimeout(() => {
    const cur = table.seats[next.seatIdx];
    const h = cur?.hands[next.handIdx];
    if (h && !h.done) {
      h.done = true;
      advanceTurn(table, next.seatIdx, next.handIdx + 1);
    }
  }, TURN_MS);

  broadcast(table);
}

function startDealerPhase(table) {
  clearTimer(table);
  table.phase = 'dealer';
  table.turnSeat = -1;
  table.dealer.hideHole = false;

  const anyAlive = table.seats.some((s) => s && s.hands.some((h) => !bjHandValue(h.cards).isBust && !bjHandValue(h.cards).isBlackjack));
  if (!anyAlive) {
    return resolvePayouts(table);
  }

  table.roundMessage = 'Juega la banca...';
  broadcast(table);

  function step() {
    const dVal = bjHandValue(table.dealer.cards);
    if (dVal.total < 17) {
      table.dealer.cards.push(draw(table));
      broadcast(table);
      table.timer = setTimeout(step, DEALER_STEP_MS);
    } else {
      resolvePayouts(table);
    }
  }

  table.timer = setTimeout(step, DEALER_STEP_MS);
}

async function resolvePayouts(table) {
  clearTimer(table);
  table.phase = 'payout';
  table.dealer.hideHole = false;
  table.turnSeat = -1;

  const dVal = bjHandValue(table.dealer.cards);
  table.roundMessage = dVal.isBust ? `La banca se pasa (${dVal.total}).` : `La banca se planta en ${dVal.total}.`;

  const recordTasks = [];

  for (const s of table.seats) {
    if (!s || !s.hands.length) continue;
    let totalReturn = 0;

    for (const h of s.hands) {
      const pVal = bjHandValue(h.cards);
      const isNatural = s.hands.length === 1 && pVal.isBlackjack;

      if (pVal.isBust) {
        h.result = 'bust';
      } else if (isNatural && !dVal.isBlackjack) {
        h.result = 'blackjack';
        totalReturn += Math.round(h.bet * 2.5);
      } else if (dVal.isBlackjack && isNatural) {
        h.result = 'push';
        totalReturn += h.bet;
      } else if (dVal.isBlackjack) {
        h.result = 'lose';
      } else if (dVal.isBust || pVal.total > dVal.total) {
        h.result = 'win';
        totalReturn += h.bet * 2;
      } else if (pVal.total === dVal.total) {
        h.result = 'push';
        totalReturn += h.bet;
      } else {
        h.result = 'lose';
      }
    }

    s.chips += totalReturn;
    const netEuro = totalReturn - s.roundWagered;
    const outcome = netEuro > 0 ? 'w' : netEuro < 0 ? 'l' : 'd';

    recordTasks.push(
      storeRef
        .recordBlackjackHand({ id: s.userId, username: s.username, avatar: s.avatar }, outcome, netEuro)
        .then((eloRes) => {
          s.elo = eloRes.elo;
          s.lastOutcome = { outcome, netEuro, eloDelta: eloRes.delta };
        })
        .catch((err) => console.error('Error guardando BJ:', err))
    );
  }

  await Promise.all(recordTasks);
  broadcast(table);

  table.timer = setTimeout(() => startBetting(table), PAYOUT_SHOW_MS);
}

function handleLeave(socket, user, unwatch = false) {
  let ref = socketSeat.get(socket.id);
  socketSeat.delete(socket.id);

  // Fallback si socketSeat se desincronizó pero el usuario sigue sentado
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
  if (unwatch) socket.leave(`bj:${ref.channelId}`);

  const table = tables.get(ref.channelId);
  if (!table) return;

  const s = table.seats[ref.seatIdx];
  if (!s || s.userId !== user?.id) return;

  if (table.phase === 'betting' || table.phase === 'payout' || !s.hands.length) {
    table.savedChips.set(s.userId, s.chips);
    table.seats[ref.seatIdx] = null;
    if (table.phase === 'betting') scheduleBetCountdown(table);
  } else {
    s.leaving = true;
    // Si era su turno, se planta automáticamente
    if (table.phase === 'playing' && table.turnSeat === ref.seatIdx) {
      for (const h of s.hands) h.done = true;
      advanceTurn(table, ref.seatIdx + 1, 0);
      return;
    }
  }
  broadcast(table);
}

export function registerBlackjack(socket, ctx) {
  ioRef = ctx.io;
  storeRef = ctx.store;

  socket.on('bj:watch', (_payload, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ ok: false });
    const table = getOrCreateTable(meta.channelId);
    socket.join(`bj:${meta.channelId}`);
    cb?.({ ok: true, state: serializeTable(table) });
  });

  socket.on('bj:unwatch', () => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    handleLeave(socket, meta.user, true);
    socket.leave(`bj:${meta.channelId}`);
  });

  socket.on('bj:join', async ({ seatIdx } = {}, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ error: 'No identificado' });

    const table = getOrCreateTable(meta.channelId);
    socket.join(`bj:${meta.channelId}`);

    // Si ya está sentado, solo recarga si no tiene saldo suficiente (<10 €) ni apuesta/mano activa
    const existingIdx = table.seats.findIndex((s) => s?.userId === meta.user.id);
    if (existingIdx !== -1) {
      const s = table.seats[existingIdx];
      s.socketId = socket.id;
      s.leaving = false;
      const canRebuy = s.chips < 10 && !s.betLocked && s.hands.length === 0;
      if (canRebuy) {
        s.chips = JOIN_BONUS;
        table.savedChips.delete(meta.user.id);
        await storeRef.recordJoinTable(meta.user, 'blackjack');
      }
      socketSeat.set(socket.id, { channelId: meta.channelId, seatIdx: existingIdx });
      broadcast(table);
      return cb?.({ ok: true, seatIdx: existingIdx, alreadySeated: !canRebuy, rebought: canRebuy });
    }

    const idx = Number.isInteger(seatIdx) && seatIdx >= 0 && seatIdx < MAX_SEATS && !table.seats[seatIdx]
      ? seatIdx
      : table.seats.findIndex((s) => !s);
    if (idx === -1) return cb?.({ error: 'La mesa está llena.' });

    const profile = await storeRef.ensureUser(meta.user);
    const saved = table.savedChips.get(meta.user.id);
    const isFreshBuyIn = !(Number.isFinite(saved) && saved >= 10);
    const startChips = isFreshBuyIn ? JOIN_BONUS : saved;
    table.savedChips.delete(meta.user.id);
    if (isFreshBuyIn) await storeRef.recordJoinTable(meta.user, 'blackjack');

    table.seats[idx] = {
      socketId: socket.id,
      userId: meta.user.id,
      username: meta.user.username,
      avatar: meta.user.avatar || null,
      elo: profile.games.blackjack.elo,
      chips: startChips,
      pendingBet: 0,
      betLocked: false,
      roundWagered: 0,
      hands: [],
      leaving: false,
      lastOutcome: null,
    };

    socketSeat.set(socket.id, { channelId: meta.channelId, seatIdx: idx });
    if (table.phase === 'betting' && seatedPlayers(table).length === 1) {
      table.roundMessage = 'Haz tu apuesta para empezar.';
    }
    broadcast(table);
    cb?.({ ok: true, seatIdx: idx });
  });

  socket.on('bj:leave', () => {
    const meta = ctx.socketMeta.get(socket.id);
    if (meta) handleLeave(socket, meta.user, false);
  });

  socket.on('bj:bet', ({ amount } = {}, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    const ref = socketSeat.get(socket.id);
    if (!meta || !ref) return cb?.({ error: 'No estás sentado.' });

    const table = tables.get(ref.channelId);
    if (!table || table.phase !== 'betting') return cb?.({ error: 'No es momento de apostar.' });

    const s = table.seats[ref.seatIdx];
    if (!s || s.betLocked) return cb?.({ error: 'Ya apostaste esta ronda.' });

    const bet = Math.floor(Number(amount));
    if (!bet || bet < 10 || bet > s.chips) return cb?.({ error: 'Apuesta inválida (mín. 10 €).' });

    s.chips -= bet;
    s.pendingBet = bet;
    s.betLocked = true;
    scheduleBetCountdown(table);
    broadcast(table);
    cb?.({ ok: true });
  });

  socket.on('bj:action', ({ action } = {}, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    const ref = socketSeat.get(socket.id);
    if (!meta || !ref) return cb?.({ error: 'No estás sentado.' });

    const table = tables.get(ref.channelId);
    if (!table || table.phase !== 'playing' || table.turnSeat !== ref.seatIdx) {
      return cb?.({ error: 'No es tu turno.' });
    }

    const s = table.seats[ref.seatIdx];
    const h = s?.hands[table.turnHand];
    if (!s || !h || h.done) return cb?.({ error: 'Mano terminada.' });

    if (action === 'hit') {
      h.cards.push(draw(table));
      const v = bjHandValue(h.cards);
      if (v.isBust || v.total === 21) {
        h.done = true;
        advanceTurn(table, ref.seatIdx, table.turnHand + 1);
      } else {
        table.deadline = Date.now() + TURN_MS;
        broadcast(table);
      }
      return cb?.({ ok: true });
    }

    if (action === 'stand') {
      h.done = true;
      advanceTurn(table, ref.seatIdx, table.turnHand + 1);
      return cb?.({ ok: true });
    }

    if (action === 'double') {
      if (h.cards.length !== 2 || h.isSplitAce || s.chips < h.bet) {
        return cb?.({ error: 'No puedes doblar ahora.' });
      }
      s.chips -= h.bet;
      s.roundWagered += h.bet;
      h.bet *= 2;
      h.cards.push(draw(table));
      h.done = true;
      advanceTurn(table, ref.seatIdx, table.turnHand + 1);
      return cb?.({ ok: true });
    }

    if (action === 'split') {
      if (h.cards.length !== 2 || s.hands.length >= 2 || h.cards[0].r !== h.cards[1].r || s.chips < h.bet) {
        return cb?.({ error: 'No puedes dividir esta mano.' });
      }
      s.chips -= h.bet;
      s.roundWagered += h.bet;
      const isAce = h.cards[0].r === 'A';
      const secondCard = h.cards.pop();
      h.cards.push(draw(table));
      h.isSplitAce = isAce;
      if (isAce || bjHandValue(h.cards).total === 21) h.done = true;

      const newHand = {
        cards: [secondCard, draw(table)],
        bet: h.bet,
        isSplitAce: isAce,
        done: isAce,
        result: null,
      };
      if (bjHandValue(newHand.cards).total === 21) newHand.done = true;
      s.hands.push(newHand);

      if (h.done) advanceTurn(table, ref.seatIdx, table.turnHand + 1);
      else broadcast(table);
      return cb?.({ ok: true });
    }

    cb?.({ error: 'Acción desconocida.' });
  });

  socket.on('disconnect', () => {
    const meta = ctx.socketMeta.get(socket.id);
    if (meta) handleLeave(socket, meta.user, true);
  });
}
