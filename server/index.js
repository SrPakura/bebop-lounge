import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';
import { Server } from 'socket.io';
import { store } from './store.js';
import { registerChess } from './games/chess.js';
import { registerBlackjack, getBlackjackPlayers } from './games/blackjack.js';
import { registerPoker, getPokerPlayers } from './games/poker.js';
import { registerRoulette, getRoulettePlayers } from './games/roulette.js';
import { registerBombparty } from './games/bombparty.js';
import { registerFutbolin } from './games/futbolin.js';
import { registerJenga } from './games/jenga.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true, credentials: true },
  pingInterval: 15000,
  pingTimeout: 20000,
});

app.use(express.json());

// Los GLB se cargan directamente desde R2 en el navegador (o mediante el proxy
// de Discord). Esta ruta estática solo se usa como fallback si R2 no está disponible.
app.use('/models', express.static(path.join(__dirname, '../dist/models'), {
  maxAge: '24h',
}));
app.use(express.static(path.join(__dirname, '../dist')));

const PORT = process.env.PORT || 3000;
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || '';
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || '';

app.get('/health', (_req, res) => res.json({ ok: true, uptime: Math.round(process.uptime()) }));
app.get('/api/config', (_req, res) => res.json({ discordClientId: DISCORD_CLIENT_ID }));

app.post('/api/token', async (req, res) => {
  const { code } = req.body || {};
  if (!code || !DISCORD_CLIENT_ID || !DISCORD_CLIENT_SECRET) {
    return res.status(400).json({ error: 'Falta code o configuración OAuth2' });
  }
  try {
    const response = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: DISCORD_CLIENT_ID,
        client_secret: DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code,
      }),
    });
    const data = await response.json();
    if (!response.ok || !data.access_token) {
      return res.status(response.status || 400).json({ error: 'Error OAuth2', details: data });
    }
    res.json({ access_token: data.access_token });
  } catch (err) {
    console.error('OAuth error:', err);
    res.status(500).json({ error: 'Error interno OAuth2' });
  }
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, '../dist/index.html'));
});

/* ========================
   Presencia, invitaciones y perfil
   ======================== */

const socketMeta = new Map(); // socketId -> { user, channelId }
const channelUsers = new Map(); // channelId -> Map<userId, { user, socketIds: Set }>

function cleanText(str, max = 64) {
  return String(str || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function getOnlineList(channelId) {
  const map = channelUsers.get(channelId);
  if (!map) return [];
  return Array.from(map.values())
    .map((entry) => entry.user)
    .filter((u) => !u.bot && !String(u.id || '').startsWith('bot_'));
}

function broadcastPresence(channelId) {
  io.to(`channel:${channelId}`).emit('presence:users', getOnlineList(channelId));
}

function removePresence(socketId) {
  const meta = socketMeta.get(socketId);
  if (!meta) return;
  const map = channelUsers.get(meta.channelId);
  if (map) {
    const entry = map.get(meta.user.id);
    if (entry) {
      entry.socketIds.delete(socketId);
      if (entry.socketIds.size === 0) map.delete(meta.user.id);
    }
    if (map.size === 0) channelUsers.delete(meta.channelId);
  }
  broadcastPresence(meta.channelId);
}

function getCasinoPresence(channelId) {
  return {
    blackjack: getBlackjackPlayers(channelId),
    poker: getPokerPlayers(channelId),
    roulette: getRoulettePlayers(channelId),
  };
}

function broadcastCasinoPresence(channelId) {
  io.to(`channel:${channelId}`).emit('casino:presence', getCasinoPresence(channelId));
}

const ctx = {
  io,
  store,
  socketMeta,
  cleanText,
  getOnlineList,
  broadcastCasinoPresence,
  emitToUser(channelId, userId, event, payload) {
    const entry = channelUsers.get(channelId)?.get(userId);
    if (!entry) return false;
    for (const sid of entry.socketIds) io.to(sid).emit(event, payload);
    return true;
  },
};

io.on('connection', (socket) => {
  socket.on('user:hello', async ({ channelId, user }, cb) => {
    if (!user?.id || !user?.username) return cb?.({ error: 'Usuario inválido' });

    const safeChannel = cleanText(channelId || 'global', 64) || 'global';
    const safeUser = {
      id: cleanText(user.id, 64),
      username: cleanText(user.username, 32),
      avatar: cleanText(user.avatar || '', 256) || null,
      bot: Boolean(user.bot),
    };

    const prev = socketMeta.get(socket.id);
    if (prev) {
      removePresence(socket.id);
      socket.leave(`channel:${prev.channelId}`);
    }

    socketMeta.set(socket.id, { user: safeUser, channelId: safeChannel });
    socket.join(`channel:${safeChannel}`);

    if (!channelUsers.has(safeChannel)) channelUsers.set(safeChannel, new Map());
    const map = channelUsers.get(safeChannel);
    if (!map.has(safeUser.id)) map.set(safeUser.id, { user: safeUser, socketIds: new Set() });
    map.get(safeUser.id).user = safeUser;
    map.get(safeUser.id).socketIds.add(socket.id);

    const profile = await store.ensureUser(safeUser);
    broadcastPresence(safeChannel);
    cb?.({ ok: true, profile });
  });

  socket.on('profile:get', async ({ userId } = {}, cb) => {
    const meta = socketMeta.get(socket.id);
    const targetId = userId || meta?.user.id;
    if (!targetId) return cb?.({ error: 'Sin usuario' });
    const profile = await store.getProfile(targetId);
    cb?.({ ok: true, profile });
  });

  socket.on('leaderboard:get', async ({ game } = {}, cb) => {
    const list = await store.getLeaderboard(game || 'chess');
    cb?.({ ok: true, list });
  });

  socket.on('players:list', async (_payload, cb) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return cb?.({ ok: false, players: [] });
    const all = await store.getAllUsers();
    const onlineIds = new Set(getOnlineList(meta.channelId).map((u) => u.id));
    // Ensure currently connected users are included even if not yet persisted
    const seen = new Set(all.map((u) => u.id));
    for (const u of getOnlineList(meta.channelId)) {
      if (!seen.has(u.id)) {
        all.push({ id: u.id, username: u.username, avatar: u.avatar || null, elo: 1000 });
        seen.add(u.id);
      }
    }
    const players = all
      .filter((u) => !u.bot && !String(u.id || '').startsWith('bot_'))
      .map((u) => ({
        id: u.id,
        username: u.username,
        avatar: u.avatar || null,
        elo: u.elo ?? 1000,
        online: onlineIds.has(u.id),
      }))
      .sort((a, b) => {
        if (a.online !== b.online) return a.online ? -1 : 1;
        return a.username.localeCompare(b.username);
      });
    cb?.({ ok: true, players });
  });

  socket.on('invite:send', ({ toUserId, game, tableId, label }, cb) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return cb?.({ error: 'No identificado' });
    const delivered = ctx.emitToUser(meta.channelId, toUserId, 'invite:received', {
      id: randomUUID().slice(0, 8),
      from: meta.user,
      game,
      tableId: tableId || null,
      label: cleanText(label || '', 60),
      ts: Date.now(),
    });
    cb?.({ ok: delivered, error: delivered ? null : 'Ese jugador no está conectado' });
  });

  // Casino unificado: estado, préstamos y presencia por juego
  socket.on('casino:get', async (_payload, cb) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return cb?.({ error: 'No identificado' });
    const account = await store.getCasinoState(meta.user);
    cb?.({ ok: true, account, presence: getCasinoPresence(meta.channelId) });
  });

  socket.on('casino:loan', async ({ amount } = {}, cb) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return cb?.({ error: 'No identificado' });
    const res = await store.takeLoan(meta.user, amount || 1000);
    if (res.error) return cb?.({ error: res.error, account: res });
    cb?.({ ok: true, account: res });
  });

  socket.on('casino:repay', async ({ amount } = {}, cb) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return cb?.({ error: 'No identificado' });
    const res = await store.repayLoan(meta.user, amount);
    if (res.error) return cb?.({ error: res.error, account: res });
    cb?.({ ok: true, account: res });
  });

  // Hooks de juegos
  registerChess(socket, ctx);
  registerBlackjack(socket, ctx);
  registerPoker(socket, ctx);
  registerRoulette(socket, ctx);
  registerBombparty(socket, ctx);
  registerFutbolin(socket, ctx);
  registerJenga(socket, ctx);

  socket.on('disconnect', () => {
    removePresence(socket.id);
    socketMeta.delete(socket.id);
  });
});

// Comprobación horaria de reinicio mensual (día 1) y penalización diaria por préstamos impagados (-5 ELO / día)
store.applyAllMonthlyResets().catch(() => {});
setInterval(() => {
  store.applyAllMonthlyResets().catch(() => {});
  store.applyAllLoanPenalties().catch(() => {});
}, 60 * 60 * 1000);

server.listen(PORT, () => {
  console.log(`Bebop Lounge en http://localhost:${PORT}`);
});
