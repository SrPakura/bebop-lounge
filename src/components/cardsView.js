const SUIT_SVG = {
  s: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.2C9.5 6.3 4 10 4 14.3a4.3 4.3 0 0 0 6.8 3.5c-.4 1.7-1.1 3-2 4h6.4c-.9-1-1.6-2.3-2-4A4.3 4.3 0 0 0 20 14.3c0-4.3-5.5-8-8-12.1Z"/></svg>`,
  h: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 20.8s-8-4.9-8-11.2A4.8 4.8 0 0 1 12 6.2a4.8 4.8 0 0 1 8 3.4c0 6.3-8 11.2-8 11.2Z"/></svg>`,
  d: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5 4.2 12 12 21.5 19.8 12 12 2.5Z"/></svg>`,
  c: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.8a4 4 0 0 0-3.1 6.5A4 4 0 1 0 10.6 17c-.4 1.6-1 3-1.8 4.2h6.4c-.8-1.2-1.4-2.6-1.8-4.2a4 4 0 1 0 1.7-7.7A4 4 0 0 0 12 2.8Z"/></svg>`,
};

const SUIT_COLOR = { s: 'blk', h: 'red', d: 'red', c: 'blk' };

export function displayRank(r) {
  return r === 'T' ? '10' : r;
}

export function renderCard(card, { small = false, dealDelay = null, animate = false } = {}) {
  const sizeCls = small ? 'sm' : '';
  const animCls = animate ? 'is-dealt' : '';
  const delayStyle = animate && dealDelay !== null ? `style="animation-delay:${dealDelay}ms"` : '';

  if (!card) {
    return `<div class="pcard back ${sizeCls} ${animCls}" ${delayStyle} aria-label="Carta oculta"><div class="pcard-pattern"></div></div>`;
  }

  const rank = displayRank(card.r);
  const svg = SUIT_SVG[card.s] || '';
  const col = SUIT_COLOR[card.s] || 'blk';
  const isFace = ['J', 'Q', 'K', 'A'].includes(card.r);
  const isTen = card.r === 'T';

  return `
    <div class="pcard front ${col} ${sizeCls} ${animCls}" ${delayStyle}>
      <span class="pcard-corner top">
        <b class="${isTen ? 'ten' : ''}">${rank}</b>
        <i>${svg}</i>
      </span>
      <span class="pcard-center ${isFace && card.r !== 'A' ? 'face' : 'pip'}">
        ${isFace && card.r !== 'A' ? card.r : svg}
      </span>
      <span class="pcard-corner bot">
        <b class="${isTen ? 'ten' : ''}">${rank}</b>
        <i>${svg}</i>
      </span>
    </div>
  `;
}

export function renderHand(cards, opts = {}) {
  const fanCls = opts.fan ? 'fan' : '';
  const animateFrom = opts.animateFrom ?? null;
  return `<div class="phand ${opts.small ? 'sm' : ''} ${fanCls}">${cards
    .map((c, i) => {
      const shouldAnim = animateFrom !== null ? i >= animateFrom : Boolean(opts.animate);
      const delay = shouldAnim ? (animateFrom !== null ? (i - animateFrom) * 75 : i * 75) : null;
      return renderCard(c, { small: opts.small, animate: shouldAnim, dealDelay: delay });
    })
    .join('')}</div>`;
}

const CHIP_COLORS = {
  10: { main: '#2563eb', dark: '#1e40af', notch: '#dbeafe' },
  25: { main: '#16a34a', dark: '#166534', notch: '#dcfce7' },
  50: { main: '#dc2626', dark: '#991b1b', notch: '#fee2e2' },
  100: { main: '#7c3aed', dark: '#5b21b6', notch: '#ede9fe' },
  250: { main: '#d97706', dark: '#92400e', notch: '#fef3c7' },
};

export function renderPokerChipSvg(amount) {
  const pal = CHIP_COLORS[amount] || { main: '#475569', dark: '#1e293b', notch: '#e2e8f0' };
  let notches = '';
  for (let i = 0; i < 8; i++) {
    const deg = i * 45;
    notches += `<rect x="21" y="1" width="6" height="6" rx="1" fill="${pal.notch}" transform="rotate(${deg} 24 24)"/>`;
  }
  return `
    <svg class="casino-chip-svg" viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="23" fill="${pal.dark}" />
      <circle cx="24" cy="24" r="21.5" fill="${pal.main}" />
      ${notches}
      <circle cx="24" cy="24" r="15.5" fill="${pal.main}" stroke="${pal.notch}" stroke-width="1.6" stroke-dasharray="3.5 2.5" />
      <circle cx="24" cy="24" r="13.5" fill="${pal.dark}" opacity="0.28" />
      <text x="24" y="28.5" text-anchor="middle" fill="#ffffff" font-family="Inter, system-ui, sans-serif" font-weight="900" font-size="${amount >= 100 ? '11.5' : '13'}">${amount}</text>
    </svg>
  `;
}

export function renderChipStack(amount = 0) {
  const layers = Math.max(1, Math.min(5, Math.ceil(amount / 120)));
  const colors = ['#d94255', '#3b82f6', '#eab308', '#22c55e', '#a855f7'];
  let chips = '';
  for (let i = 0; i < layers; i++) {
    const y = 34 - i * 5;
    const fill = colors[i % colors.length];
    chips += `
      <ellipse cx="14" cy="${y + 2}" rx="11" ry="4.6" fill="#1b1d24" opacity="0.45"/>
      <ellipse cx="14" cy="${y}" rx="11" ry="4.6" fill="${fill}" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 3"/>
      <ellipse cx="14" cy="${y}" rx="6.5" ry="2.5" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1"/>
    `;
  }
  return `<svg class="chip-stack-svg" viewBox="0 0 28 42" aria-hidden="true">${chips}</svg>`;
}
