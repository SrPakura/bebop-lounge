const MIN_ELO = 100;

export function expectedScore(ratingA, ratingB) {
  return 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
}

export function clampElo(value) {
  return Math.max(MIN_ELO, Math.round(value));
}

// Ajedrez 1v1 (scoreA: 1 = gana A, 0.5 = tablas, 0 = gana B)
export function calcElo1v1(ratingA, ratingB, scoreA, k = 32) {
  const expA = expectedScore(ratingA, ratingB);
  const expB = 1 - expA;
  const scoreB = 1 - scoreA;
  const rawDeltaA = Math.round(k * (scoreA - expA));
  const rawDeltaB = Math.round(k * (scoreB - expB));
  const newA = clampElo(ratingA + rawDeltaA);
  const newB = clampElo(ratingB + rawDeltaB);
  return {
    deltaA: newA - ratingA,
    deltaB: newB - ratingB,
    newA,
    newB,
  };
}

// Blackjack contra banca fija (1000 ELO)
export function calcEloVsHouse(playerElo, score, houseElo = 1000, k = 16) {
  const exp = expectedScore(playerElo, houseElo);
  const rawDelta = Math.round(k * (score - exp));
  const newElo = clampElo(playerElo + rawDelta);
  return { delta: newElo - playerElo, newElo };
}

// Poker multijugador por pares
// players: [{ id, elo, rankScore }]  (rankScore: ej. neto ganado o posición normalizada)
export function calcEloMultiplayer(players, k = 32) {
  const result = new Map();
  const n = players.length;
  if (n < 2) {
    for (const p of players) result.set(p.id, { delta: 0, newElo: p.elo });
    return result;
  }

  for (let i = 0; i < n; i++) {
    const a = players[i];
    let totalDelta = 0;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const b = players[j];
      const score = a.rankScore > b.rankScore ? 1 : a.rankScore < b.rankScore ? 0 : 0.5;
      totalDelta += (k / (n - 1)) * (score - expectedScore(a.elo, b.elo));
    }
    const newElo = clampElo(a.elo + Math.round(totalDelta));
    result.set(a.id, { delta: newElo - a.elo, newElo });
  }

  return result;
}
