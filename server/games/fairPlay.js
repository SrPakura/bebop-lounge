// Reglas compartidas del Modo Fair Play (siempre activo en el Casino)

export const INITIAL_CASINO_BALANCE = 5000;
export const LOW_BALANCE_ALLIN_THRESHOLD = 300;
export const LOAN_ELIGIBLE_BALANCE_THRESHOLD = 200;
export const CASHBACK_CAP = 300;
export const CAP_RATIO = 0.5;

export function currentMonthKey(now = Date.now()) {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Tope máximo por ronda = 50% del saldo del jugador sentado con menos dinero.
 * Nunca baja del mínimo de la mesa.
 */
export function getFairPlayCap(balances, minBet = 10) {
  const positive = (balances || [])
    .map((b) => Math.max(0, Math.floor(Number(b) || 0)))
    .filter((b) => b > 0);
  if (!positive.length) return minBet;
  const lowest = Math.min(...positive);
  return Math.max(minBet, Math.floor(lowest * CAP_RATIO));
}

/**
 * Excepción de All-In: permitido si tienes saldo bajo (< 300 €) o acabas de pedir un préstamo.
 */
export function canUseAllInOverride(balance, loanAllInAvailable = false) {
  return Number(balance) < LOW_BALANCE_ALLIN_THRESHOLD || Boolean(loanAllInAvailable);
}

export function getStreakTaxRate(streak) {
  if (streak >= 6) return 0.4;
  if (streak === 5) return 0.3;
  if (streak === 4) return 0.2;
  if (streak === 3) return 0.1;
  return 0;
}

export function getStreakCashbackRate(streak) {
  if (streak <= -5) return 0.3;
  if (streak === -4) return 0.2;
  if (streak === -3) return 0.1;
  return 0;
}

/**
 * Proyecta cómo quedará la racha tras aplicar outcome ('w' | 'l' | 'd').
 */
export function projectStreak(currentStreak, outcome) {
  const s = Number.isFinite(currentStreak) ? currentStreak : 0;
  if (outcome === 'w') return s >= 0 ? s + 1 : 1;
  if (outcome === 'l') return s <= 0 ? s - 1 : -1;
  return s;
}

/**
 * Devuelve una etiqueta corta para mostrar la racha actual en la mesa.
 */
export function describeStreakBadge(streak) {
  const s = Number.isFinite(streak) ? streak : 0;
  const taxRate = getStreakTaxRate(s);
  if (taxRate > 0) {
    return { kind: 'hot', streak: s, pct: Math.round(taxRate * 100), label: `🔥 x${s} · -${Math.round(taxRate * 100)}%` };
  }
  const cbRate = getStreakCashbackRate(s);
  if (cbRate > 0) {
    return { kind: 'cold', streak: s, pct: Math.round(cbRate * 100), label: `🛡️ x${Math.abs(s)} · +${Math.round(cbRate * 100)}%` };
  }
  return null;
}

/**
 * Aplica el impuesto progresivo (racha de victorias) o cashback/escudo (racha de derrotas)
 * sin trucar nunca las cartas ni la ruleta.
 */
export function applyFairPlaySettlement({ rawNetEuro, rawEloDelta, currentStreak, outcome }) {
  const nextStreak = projectStreak(currentStreak, outcome);
  let tax = 0;
  let cashback = 0;
  let taxRate = 0;
  let cashbackRate = 0;
  let finalEloDelta = rawEloDelta;

  if (rawNetEuro > 0 && outcome === 'w') {
    taxRate = getStreakTaxRate(nextStreak);
    if (taxRate > 0) {
      tax = Math.round(rawNetEuro * taxRate);
      if (rawEloDelta > 1) finalEloDelta = Math.max(1, rawEloDelta - 1);
    }
  } else if (rawNetEuro < 0 && outcome === 'l') {
    cashbackRate = getStreakCashbackRate(nextStreak);
    if (cashbackRate > 0) {
      cashback = Math.min(CASHBACK_CAP, Math.round(Math.abs(rawNetEuro) * cashbackRate));
      if (nextStreak === -3) finalEloDelta = Math.max(rawEloDelta, -2);
      else if (nextStreak === -4) finalEloDelta = Math.max(rawEloDelta, -1);
      else if (nextStreak <= -5) finalEloDelta = 0;
    }
  }

  const finalNetEuro = rawNetEuro - tax + cashback;
  return {
    tax,
    cashback,
    taxRate,
    cashbackRate,
    finalNetEuro,
    finalEloDelta,
    nextStreak,
  };
}
