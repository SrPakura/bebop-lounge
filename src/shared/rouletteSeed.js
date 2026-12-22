// Determinismo compartido para la Ruleta Europea (servidor + clientes)
// Con una sola semilla de 6 dígitos (100000–999999), todos obtienen exactamente el mismo resultado.

export const EURO_NUMBERS = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];

export const RED_NUMBERS = new Set([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);

export function getNumberColor(num) {
  if (num === 0) return 'green';
  return RED_NUMBERS.has(num) ? 'red' : 'black';
}

// Mulberry32 PRNG determinista
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateSeed() {
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    c.getRandomValues(buf);
    return 100000 + (buf[0] % 900000);
  }
  return Math.floor(100000 + Math.random() * 900000);
}

export function resolveRouletteSeed(seed) {
  const safeSeed = Math.max(100000, Math.min(999999, Math.floor(Number(seed) || 100000)));
  const rng = mulberry32(safeSeed);
  const pocketIdx = Math.floor(rng() * EURO_NUMBERS.length);
  const number = EURO_NUMBERS[pocketIdx];
  const rotorTurns = 2.8 + rng() * 1.6; // vueltas horarias del plato
  const ballTurns = 5.5 + rng() * 2.5;  // vueltas antihorarias de la bola
  const ballStartOffset = rng() * Math.PI * 2;
  const durationMs = 5600;
  return {
    seed: safeSeed,
    pocketIdx,
    number,
    color: getNumberColor(number),
    rotorTurns,
    ballTurns,
    ballStartOffset,
    durationMs,
  };
}

// Evaluación de apuestas:
// bet = { type: 'number'|'color'|'parity'|'half'|'dozen', value: ..., amount: number }
export function payoutMultiplier(bet, winningNumber) {
  if (!bet || bet.amount <= 0) return 0;
  const col = getNumberColor(winningNumber);
  switch (bet.type) {
    case 'number':
      return Number(bet.value) === winningNumber ? 36 : 0; // incluye apuesta original (35:1)
    case 'corner':
      return Array.isArray(bet.value) && bet.value.map(Number).includes(winningNumber) ? 9 : 0; // bloque de 4 (8:1)
    case 'color':
      return winningNumber !== 0 && bet.value === col ? 2 : 0;
    case 'parity':
      if (winningNumber === 0) return 0;
      if (bet.value === 'even') return winningNumber % 2 === 0 ? 2 : 0;
      if (bet.value === 'odd') return winningNumber % 2 === 1 ? 2 : 0;
      return 0;
    case 'half':
      if (winningNumber === 0) return 0;
      if (bet.value === 'low') return winningNumber >= 1 && winningNumber <= 18 ? 2 : 0;
      if (bet.value === 'high') return winningNumber >= 19 && winningNumber <= 36 ? 2 : 0;
      return 0;
    case 'dozen':
      if (winningNumber === 0) return 0;
      if (bet.value === 1) return winningNumber >= 1 && winningNumber <= 12 ? 3 : 0;
      if (bet.value === 2) return winningNumber >= 13 && winningNumber <= 24 ? 3 : 0;
      if (bet.value === 3) return winningNumber >= 25 && winningNumber <= 36 ? 3 : 0;
      return 0;
    default:
      return 0;
  }
}
