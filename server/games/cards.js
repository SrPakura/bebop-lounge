import { randomInt } from 'crypto';

export const SUITS = ['s', 'h', 'd', 'c'];
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
export const RANK_VALUE = {
  '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9,
  T: 10, J: 11, Q: 12, K: 13, A: 14,
};

export function createDeck(numDecks = 1) {
  const deck = [];
  for (let d = 0; d < numDecks; d++) {
    for (const s of SUITS) {
      for (const r of RANKS) {
        deck.push({ r, s });
      }
    }
  }
  return shuffle(deck);
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

/* ====================
   BLACKJACK
   ==================== */

export function bjHandValue(cards) {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    if (c.r === 'A') {
      total += 11;
      aces++;
    } else if (['T', 'J', 'Q', 'K'].includes(c.r)) {
      total += 10;
    } else {
      total += Number(c.r);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return {
    total,
    soft: aces > 0,
    isBlackjack: cards.length === 2 && total === 21,
    isBust: total > 21,
  };
}

/* ====================
   POKER TEXAS HOLD'EM
   (listo para el siguiente paso)
   ==================== */

const HAND_NAMES = [
  'Carta alta',
  'Pareja',
  'Doble pareja',
  'Trío',
  'Escalera',
  'Color',
  'Full house',
  'Póker',
  'Escalera de color',
  'Escalera real',
];

function evalFive(five) {
  const vals = five.map((c) => RANK_VALUE[c.r]).sort((a, b) => b - a);
  const suits = five.map((c) => c.s);
  const isFlush = suits.every((s) => s === suits[0]);

  const counts = new Map();
  for (const v of vals) counts.set(v, (counts.get(v) || 0) + 1);
  const groups = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || b[0] - a[0]);

  // Escalera (incluyendo rueda A-2-3-4-5)
  const uniq = Array.from(new Set(vals)).sort((a, b) => b - a);
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (uniq[0] - uniq[4] === 4) straightHigh = uniq[0];
    else if (uniq[0] === 14 && uniq[1] === 5 && uniq[2] === 4 && uniq[3] === 3 && uniq[4] === 2) {
      straightHigh = 5;
    }
  }

  let cat = 0;
  let tie = vals;

  if (isFlush && straightHigh) {
    cat = straightHigh === 14 ? 9 : 8;
    tie = [straightHigh];
  } else if (groups[0][1] === 4) {
    cat = 7;
    tie = [groups[0][0], groups[1][0]];
  } else if (groups[0][1] === 3 && groups[1][1] === 2) {
    cat = 6;
    tie = [groups[0][0], groups[1][0]];
  } else if (isFlush) {
    cat = 5;
    tie = vals;
  } else if (straightHigh) {
    cat = 4;
    tie = [straightHigh];
  } else if (groups[0][1] === 3) {
    cat = 3;
    tie = [groups[0][0], ...groups.slice(1).map((g) => g[0])];
  } else if (groups[0][1] === 2 && groups[1][1] === 2) {
    cat = 2;
    const pairs = [groups[0][0], groups[1][0]].sort((a, b) => b - a);
    tie = [pairs[0], pairs[1], groups[2][0]];
  } else if (groups[0][1] === 2) {
    cat = 1;
    tie = [groups[0][0], ...groups.slice(1).map((g) => g[0])];
  }

  return { cat, tie, name: HAND_NAMES[cat] };
}

export function compareHandScore(a, b) {
  if (a.cat !== b.cat) return a.cat > b.cat ? 1 : -1;
  const len = Math.max(a.tie.length, b.tie.length);
  for (let i = 0; i < len; i++) {
    const va = a.tie[i] || 0;
    const vb = b.tie[i] || 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

export function evaluateHoldem(cards) {
  const n = cards.length;
  if (n < 5) return { cat: 0, tie: [], name: '—' };
  let best = null;
  for (let a = 0; a < n - 4; a++) {
    for (let b = a + 1; b < n - 3; b++) {
      for (let c = b + 1; c < n - 2; c++) {
        for (let d = c + 1; d < n - 1; d++) {
          for (let e = d + 1; e < n; e++) {
            const score = evalFive([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!best || compareHandScore(score, best) > 0) best = score;
          }
        }
      }
    }
  }
  return best;
}
