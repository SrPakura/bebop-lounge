import { io } from 'socket.io-client';
import { DiscordSDK } from '@discord/embedded-app-sdk';
import { ICONS } from './icons.js';
import { sounds } from './sounds.js';
import { mountChessView } from './views/chess.js';
import { mountCasinoView } from './views/casino.js';
import { mountBlackjackView } from './views/blackjack.js';
import { mountPokerView } from './views/poker.js';
import { mountRouletteView } from './views/roulette.js';
import { mountBombpartyView } from './views/bombparty.js';
import { mountFutbolinView } from './views/futbolin.js';
import { mountJengaView } from './views/jenga.js';
import { mountProfileView } from './views/profile.js';
import './style.css';

const appEl = document.getElementById('app');

let socket = null;
let discordSdk = null;
let currentUser = null;
let channelId = 'local-lobby';
let onlineUsers = [];
let activeTab = 'chess'; // chess | blackjack | poker | profile
let activeView = null;
let panelEl = null;
let toastStackEl = null;

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function getGuestUser(customName) {
  let id = sessionStorage.getItem('bebop_guest_id');
  if (!id) {
    id = 'guest_' + Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem('bebop_guest_id', id);
  }
  const username = customName || sessionStorage.getItem('bebop_guest_name') || `User_${id.slice(-3)}`;
  sessionStorage.setItem('bebop_guest_name', username);
  return { id, username, avatar: null };
}

async function initIdentity() {
  const insideDiscord = new URLSearchParams(window.location.search).has('frame_id');
  if (!insideDiscord) {
    return { user: getGuestUser(), channelId: 'local-lobby' };
  }

  const cfgRes = await fetch('/api/config');
  const { discordClientId } = await cfgRes.json();
  if (!discordClientId) throw new Error('Falta DISCORD_CLIENT_ID');

  const sdk = new DiscordSDK(discordClientId);
  await sdk.ready();
  discordSdk = sdk;

  const { code } = await sdk.commands.authorize({
    client_id: discordClientId,
    response_type: 'code',
    state: '',
    prompt: 'none',
    scope: ['identify'],
  });

  const tokRes = await fetch('/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  const { access_token } = await tokRes.json();
  if (!access_token) throw new Error('Sin access_token');

  const auth = await sdk.commands.authenticate({ access_token });
  const u = auth.user;
  return {
    user: {
      id: u.id,
      username: u.global_name || u.username,
      avatar: u.avatar || null,
    },
    channelId: sdk.channelId || sdk.guildId || 'discord-global',
  };
}

function renderAvatarContent(user) {
  const initial = escapeHtml((user?.username || '?')[0].toUpperCase());
  if (user?.avatar && user?.id && !user.id.startsWith('guest_')) {
    const url = `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128`;
    return `<img src="${url}" alt="" onerror="this.remove()" /><span>${initial}</span>`;
  }
  return `<span>${initial}</span>`;
}

function renderShell() {
  appEl.innerHTML = `
    <div class="shell">
      <nav class="rail" aria-label="Navegación principal">
        <div class="rail-top">
          <button class="rail-btn" data-tab="chess" title="Ajedrez">${ICONS.chess}</button>
          <button class="rail-btn" data-tab="casino" title="Casino">${ICONS.casino}</button>
          <button class="rail-btn" data-tab="bombparty" title="BombParty">${ICONS.bomb}</button>
          <button class="rail-btn" data-tab="futbolin" title="Futbolín 3D">${ICONS.futbolin}</button>
          <button class="rail-btn" data-tab="jenga" title="Jenga 3D">${ICONS.jenga}</button>
        </div>
        <div class="rail-bottom" style="display:flex;flex-direction:column;align-items:center;gap:8px;">
          <button class="rail-btn" id="railInviteBtn" title="Invitar al canal">${ICONS.userPlus}</button>
          <button class="rail-avatar" data-tab="profile" id="railAvatar" title="Perfil">
            ${renderAvatarContent(currentUser)}
          </button>
        </div>
      </nav>
      <main class="panel">
        <div id="viewMount" style="height:100%;width:100%;"></div>
        <div class="toast-stack" id="toastStack"></div>
      </main>
    </div>
  `;

  panelEl = appEl.querySelector('#viewMount');
  toastStackEl = appEl.querySelector('#toastStack');

  appEl.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.onclick = () => navigate(btn.dataset.tab);
  });
  appEl.querySelector('#railInviteBtn').onclick = () => openDiscordInvite();
}

const TAB_LABELS = {
  chess: 'Ajedrez',
  casino: 'Casino',
  blackjack: 'Blackjack',
  poker: 'Poker',
  roulette: 'Ruleta',
  bombparty: 'BombParty',
  futbolin: 'Futbolín 3D',
  jenga: 'Jenga 3D',
  profile: 'Bebop Lounge',
};

function showSimpleToast(text) {
  if (!toastStackEl) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<div class="toast-text">${escapeHtml(text)}</div>`;
  toastStackEl.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

async function openDiscordInvite() {
  const gameLabel = TAB_LABELS[activeTab] || 'Bebop Lounge';
  if (discordSdk) {
    try {
      await discordSdk.commands.openInviteDialog();
      return;
    } catch (err) {
      console.warn('openInviteDialog falló, intentando shareLink:', err);
    }
    try {
      await discordSdk.commands.shareLink({
        message: `¡Únete a jugar ${gameLabel} en Bebop Lounge!`,
      });
      return;
    } catch (err) {
      console.warn('shareLink falló:', err);
    }
    showSimpleToast('No se pudo abrir la invitación de Discord.');
    return;
  }

  try {
    await navigator.clipboard.writeText(window.location.href);
    showSimpleToast('Enlace copiado (fuera de Discord no hay tarjeta nativa).');
  } catch {
    showSimpleToast('Abre la app dentro de Discord para enviar invitaciones al canal.');
  }
}

function setActiveRail(tab) {
  const railTab = ['blackjack', 'poker', 'roulette'].includes(tab) ? 'casino' : tab;
  appEl.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === railTab);
  });
}

function showInviteToast(invite) {
  sounds.invite();
  const gameName = invite.game === 'chess' ? 'Ajedrez' : invite.game === 'blackjack' ? 'Blackjack' : invite.game === 'roulette' ? 'Ruleta' : invite.game === 'bombparty' ? 'BombParty' : 'Poker';
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `
    <div class="toast-text">
      <strong>${escapeHtml(invite.from.username)}</strong> te ha invitado a <strong>${gameName}</strong>${invite.label ? ` (${escapeHtml(invite.label)})` : ''}.
    </div>
    <div class="toast-actions">
      <button class="toast-btn" data-dismiss>Cerrar</button>
      <button class="toast-btn primary" data-accept>Aceptar</button>
    </div>
  `;
  toastStackEl.appendChild(el);

  const timer = setTimeout(() => el.remove(), 20_000);
  el.querySelector('[data-dismiss]').onclick = () => { clearTimeout(timer); el.remove(); };
  el.querySelector('[data-accept]').onclick = () => {
    clearTimeout(timer);
    el.remove();
    navigate(invite.game, { joinTableId: invite.tableId });
  };
}

function updateUserName(newName) {
  if (!currentUser.id.startsWith('guest_')) return;
  currentUser = getGuestUser(newName.trim().slice(0, 24));
  appEl.querySelector('#railAvatar').innerHTML = renderAvatarContent(currentUser);
  socket.emit('user:hello', { channelId, user: currentUser });
}

function navigate(tab, params = {}) {
  activeView?.destroy?.();
  activeView = null;
  activeTab = tab;
  setActiveRail(tab);

  const shared = {
    container: panelEl,
    socket,
    user: currentUser,
    channelId,
    onlineUsers,
    params,
    navigate,
    updateUserName,
  };

  if (tab === 'chess') activeView = mountChessView(shared);
  else if (tab === 'casino') activeView = mountCasinoView(shared);
  else if (tab === 'blackjack') activeView = mountBlackjackView(shared);
  else if (tab === 'poker') activeView = mountPokerView(shared);
  else if (tab === 'roulette') activeView = mountRouletteView(shared);
  else if (tab === 'bombparty') activeView = mountBombpartyView(shared);
  else if (tab === 'futbolin') activeView = mountFutbolinView(shared);
  else if (tab === 'jenga') activeView = mountJengaView(shared);
  else if (tab === 'profile') activeView = mountProfileView(shared);
}

async function bootstrap() {
  appEl.innerHTML = `<div class="loading"><div class="spinner"></div></div>`;

  try {
    const idInfo = await initIdentity();
    currentUser = idInfo.user;
    channelId = idInfo.channelId;
  } catch (err) {
    console.warn('Fallback invitado:', err);
    currentUser = getGuestUser();
    channelId = 'local-lobby';
  }

  socket = io({ transports: ['websocket', 'polling'] });

  socket.on('connect', () => {
    socket.emit('user:hello', { channelId, user: currentUser });
  });

  socket.on('presence:users', (list) => {
    onlineUsers = list;
    activeView?.onPresence?.(list);
  });

  socket.on('invite:received', (invite) => showInviteToast(invite));

  setInterval(() => fetch('/health').catch(() => {}), 5 * 60 * 1000);

  renderShell();
  navigate('chess');
}

bootstrap();
