import * as THREE from 'three';

const CARD_W = 0.086;
const CARD_H = 0.122;
const CARD_THICK = 0.0018;

const CW = 256;
const CH = 360;

const texCache = new Map();
let backMatCache = null;
let sideMatCache = null;
let sharedCardGeo = null;
let sharedChipGeo = null;

function drawSuit(ctx, suit, cx, cy, s, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.translate(cx, cy);
  ctx.beginPath();
  if (suit === 's') {
    // Spade
    ctx.moveTo(0, -s * 0.52);
    ctx.bezierCurveTo(s * 0.18, -s * 0.24, s * 0.48, -s * 0.06, s * 0.44, s * 0.14);
    ctx.bezierCurveTo(s * 0.40, s * 0.32, s * 0.14, s * 0.34, s * 0.06, s * 0.18);
    ctx.lineTo(s * 0.18, s * 0.48);
    ctx.lineTo(-s * 0.18, s * 0.48);
    ctx.lineTo(-s * 0.06, s * 0.18);
    ctx.bezierCurveTo(-s * 0.14, s * 0.34, -s * 0.40, s * 0.32, -s * 0.44, s * 0.14);
    ctx.bezierCurveTo(-s * 0.48, -s * 0.06, -s * 0.18, -s * 0.24, 0, -s * 0.52);
  } else if (suit === 'h') {
    // Heart
    ctx.moveTo(0, s * 0.46);
    ctx.bezierCurveTo(-s * 0.52, s * 0.08, -s * 0.52, -s * 0.40, -s * 0.22, -s * 0.44);
    ctx.bezierCurveTo(-s * 0.06, -s * 0.46, 0, -s * 0.26, 0, -s * 0.20);
    ctx.bezierCurveTo(0, -s * 0.26, s * 0.06, -s * 0.46, s * 0.22, -s * 0.44);
    ctx.bezierCurveTo(s * 0.52, -s * 0.40, s * 0.52, s * 0.08, 0, s * 0.46);
  } else if (suit === 'd') {
    // Diamond
    ctx.moveTo(0, -s * 0.50);
    ctx.lineTo(s * 0.36, 0);
    ctx.lineTo(0, s * 0.50);
    ctx.lineTo(-s * 0.36, 0);
  } else {
    // Club
    const r = s * 0.21;
    ctx.arc(0, -s * 0.22, r, 0, Math.PI * 2);
    ctx.arc(-s * 0.22, s * 0.06, r, 0, Math.PI * 2);
    ctx.arc(s * 0.22, s * 0.06, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-s * 0.08, s * 0.06);
    ctx.lineTo(s * 0.08, s * 0.06);
    ctx.lineTo(s * 0.20, s * 0.48);
    ctx.lineTo(-s * 0.20, s * 0.48);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function makeCardBackTexture() {
  const c = document.createElement('canvas');
  c.width = CW;
  c.height = CH;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#e8e0cc';
  ctx.fillRect(0, 0, CW, CH);

  roundRect(ctx, 6, 6, CW - 12, CH - 12, 16);
  ctx.strokeStyle = '#141016';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.save();
  roundRect(ctx, 16, 16, CW - 32, CH - 32, 10);
  ctx.fillStyle = '#6c121e';
  ctx.fill();
  ctx.clip();

  ctx.lineWidth = 2;
  for (let i = -CH; i < CW + CH; i += 22) {
    ctx.strokeStyle = '#9a2a36';
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + CH, CH);
    ctx.stroke();

    ctx.strokeStyle = '#440a12';
    ctx.beginPath();
    ctx.moveTo(i + CH, 0);
    ctx.lineTo(i, CH);
    ctx.stroke();
  }
  ctx.restore();

  roundRect(ctx, 16, 16, CW - 32, CH - 32, 10);
  ctx.strokeStyle = '#d4ae58';
  ctx.lineWidth = 4;
  ctx.stroke();

  roundRect(ctx, 25, 25, CW - 50, CH - 50, 7);
  ctx.strokeStyle = 'rgba(232, 212, 152, 0.8)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Center diamond crest
  ctx.save();
  ctx.translate(CW / 2, CH / 2);
  ctx.beginPath();
  ctx.moveTo(0, -60);
  ctx.lineTo(44, 0);
  ctx.lineTo(0, 60);
  ctx.lineTo(-44, 0);
  ctx.closePath();
  ctx.fillStyle = '#160c12';
  ctx.fill();
  ctx.strokeStyle = '#d4ae58';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, -45);
  ctx.lineTo(31, 0);
  ctx.lineTo(0, 45);
  ctx.lineTo(-31, 0);
  ctx.closePath();
  ctx.fillStyle = '#8e1826';
  ctx.fill();
  ctx.strokeStyle = '#e8d498';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  drawSuit(ctx, 's', 0, 0, 32, '#e0ba62');
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeCardFaceTexture(r, s) {
  const rank = r === 'T' ? '10' : String(r);
  const isRed = s === 'h' || s === 'd';
  const color = isRed ? '#a81c2c' : '#14141c';

  const c = document.createElement('canvas');
  c.width = CW;
  c.height = CH;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#eee6d4';
  ctx.fillRect(0, 0, CW, CH);

  roundRect(ctx, 6, 6, CW - 12, CH - 12, 16);
  ctx.strokeStyle = '#141218';
  ctx.lineWidth = 6;
  ctx.stroke();

  roundRect(ctx, 16, 16, CW - 32, CH - 32, 10);
  ctx.strokeStyle = '#c49d4a';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Corners
  const drawCorner = () => {
    ctx.fillStyle = color;
    ctx.font = `900 ${rank.length > 1 ? 36 : 42}px Georgia, "Noto Serif", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(rank, 40, 22);
    drawSuit(ctx, s, 40, 82, 26, color);
  };
  drawCorner();
  ctx.save();
  ctx.translate(CW, CH);
  ctx.rotate(Math.PI);
  drawCorner();
  ctx.restore();

  // Center art
  if (rank === 'A') {
    ctx.strokeStyle = '#c49d4a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(CW / 2, CH / 2, 58, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#141218';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(CW / 2, CH / 2, 50, 0, Math.PI * 2);
    ctx.stroke();
    drawSuit(ctx, s, CW / 2, CH / 2, 86, color);
  } else if (['K', 'Q', 'J'].includes(rank)) {
    roundRect(ctx, 64, 66, CW - 128, CH - 132, 8);
    ctx.fillStyle = '#e5dac2';
    ctx.fill();
    ctx.strokeStyle = '#141218';
    ctx.lineWidth = 3;
    ctx.stroke();
    roundRect(ctx, 72, 74, CW - 144, CH - 148, 5);
    ctx.strokeStyle = '#c49d4a';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = '900 84px Georgia, "Noto Serif", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(rank, CW / 2, CH / 2);
    drawSuit(ctx, s, CW / 2, CH / 2 - 66, 26, color);
    drawSuit(ctx, s, CW / 2, CH / 2 + 66, 26, color);
  } else {
    // Crisp central rank + large suit pip for effortless instant readability in 3D POV
    ctx.fillStyle = color;
    ctx.font = '900 68px Georgia, "Noto Serif", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(rank, CW / 2, CH / 2 - 34);
    drawSuit(ctx, s, CW / 2, CH / 2 + 40, 56, color);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function getCardBackMaterial() {
  if (!backMatCache) {
    backMatCache = new THREE.MeshBasicMaterial({ map: makeCardBackTexture() });
  }
  return backMatCache;
}

export function getCardFaceMaterial(card) {
  if (!card) return getCardBackMaterial();
  const key = `${card.r}${card.s}`;
  if (!texCache.has(key)) {
    const mat = new THREE.MeshBasicMaterial({ map: makeCardFaceTexture(card.r, card.s) });
    texCache.set(key, mat);
  }
  return texCache.get(key);
}

export function createCardMesh(card) {
  if (!sharedCardGeo) {
    // BoxGeometry faces: 0=+x, 1=-x, 2=+y (TOP = front face), 3=-y (BOTTOM = back), 4=+z, 5=-z
    sharedCardGeo = new THREE.BoxGeometry(CARD_W, CARD_THICK, CARD_H);
  }
  if (!sideMatCache) {
    sideMatCache = new THREE.MeshBasicMaterial({ color: 0xe6dec9 });
  }
  const faceMat = card ? getCardFaceMaterial(card) : getCardBackMaterial();
  const backMat = getCardBackMaterial();
  // When card is null (face-down), show back on top too
  const mesh = new THREE.Mesh(sharedCardGeo, [
    sideMatCache,
    sideMatCache,
    faceMat,
    backMat,
    sideMatCache,
    sideMatCache,
  ]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.cardKey = card ? `${card.r}${card.s}` : 'back';
  return mesh;
}

export function updateCardMeshFace(mesh, card) {
  const key = card ? `${card.r}${card.s}` : 'back';
  if (mesh.userData.cardKey === key) return false;
  mesh.userData.cardKey = key;
  mesh.material[2] = card ? getCardFaceMaterial(card) : getCardBackMaterial();
  return true;
}

const CHIP_PALETTE = [0xd8a032, 0xb82036, 0x1e6b58, 0xe8e0cc, 0x264b8c];

export function createChipStackMesh(amount = 0, toonGrad = null) {
  if (!sharedChipGeo) {
    sharedChipGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.0046, 18);
  }
  const group = new THREE.Group();
  const count = Math.max(1, Math.min(10, Math.ceil(amount / 60)));
  for (let i = 0; i < count; i++) {
    const color = CHIP_PALETTE[i % CHIP_PALETTE.length];
    const mat = toonGrad
      ? new THREE.MeshToonMaterial({ color, gradientMap: toonGrad })
      : new THREE.MeshStandardMaterial({ color, roughness: 0.55 });
    const chip = new THREE.Mesh(sharedChipGeo, mat);
    chip.position.set(
      i === 0 ? 0 : Math.sin(i * 2.1) * 0.0018,
      0.0023 + i * 0.0048,
      i === 0 ? 0 : Math.cos(i * 1.7) * 0.0018,
    );
    chip.castShadow = true;
    chip.receiveShadow = true;
    group.add(chip);
  }
  return group;
}

export function createDealerButtonMesh() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e8dfc6';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#181414';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#c49d4a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(64, 64, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#181414';
  ctx.font = '900 22px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DEALER', 64, 65);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.CylinderGeometry(0.030, 0.030, 0.008, 24);
  const side = new THREE.MeshBasicMaterial({ color: 0x181414 });
  const top = new THREE.MeshBasicMaterial({ map: tex });
  return new THREE.Mesh(geo, [side, top, side]);
}

export const CARD_DIMS = { W: CARD_W, H: CARD_H, THICK: CARD_THICK };
