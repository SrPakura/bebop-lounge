const SUIT_SYMBOL = { s: '♠', h: '♥', d: '♦', c: '♣' };
const SUIT_COLOR = { s: 'blk', h: 'red', d: 'red', c: 'blk' };

export function displayRank(r) {
  return r === 'T' ? '10' : r;
}

export function renderCard(card, { small = false } = {}) {
  const sizeCls = small ? 'sm' : '';
  if (!card) {
    return `<div class="pcard back ${sizeCls}" aria-label="Carta oculta"><div class="pcard-pattern"></div></div>`;
  }
  const rank = displayRank(card.r);
  const sym = SUIT_SYMBOL[card.s] || '?';
  const col = SUIT_COLOR[card.s] || 'blk';
  const isFace = ['J', 'Q', 'K', 'A'].includes(card.r);

  return `
    <div class="pcard front ${col} ${sizeCls}">
      <span class="pcard-corner top"><b>${rank}</b><i>${sym}</i></span>
      <span class="pcard-center ${isFace ? 'face' : ''}">${isFace && card.r !== 'A' ? card.r : sym}</span>
      <span class="pcard-corner bot"><b>${rank}</b><i>${sym}</i></span>
    </div>
  `;
}

export function renderHand(cards, opts = {}) {
  return `<div class="phand ${opts.small ? 'sm' : ''}">${cards.map((c) => renderCard(c, opts)).join('')}</div>`;
}
