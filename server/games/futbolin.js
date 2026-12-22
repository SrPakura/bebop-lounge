const HALF_L = 2.20;      // Largo total 4.4 m (X)
const HALF_W = 1.35;      // Ancho total 2.7 m (Z)
const GOAL_HALF_W = 0.42; // Ancho portería 0.84 m
const GOAL_H = 0.36;      // Alto portería
const WALL_H = 0.27;      // Si el balón pasa por encima de esto y sale -> FALTA
const BALL_R = 0.085;
const ROD_Y = 0.245;
const FOOT_LEN = 0.215;
const GRAVITY = 15.5;
const WIN_SCORE = 5;
const TICK_HZ = 60;
const DT = 1 / TICK_HZ;
const MAX_SPEED = 4.6;
const STILL_TIMEOUT_MS = 10_000;

const ROD_DEFS = [
  { id: 0, team: 'red',  role: 'def', side: 'left',  x: -1.96, offsets: [0],               maxSlide: 0.44 },
  { id: 1, team: 'red',  role: 'def', side: 'right', x: -1.36, offsets: [-0.46, 0.46],     maxSlide: 0.56 },
  { id: 2, team: 'blue', role: 'att', side: 'right', x: -0.76, offsets: [-0.68, 0, 0.68],  maxSlide: 0.44 },
  { id: 3, team: 'red',  role: 'att', side: 'left',  x: -0.24, offsets: [-0.68, 0, 0.68],  maxSlide: 0.44 },
  { id: 4, team: 'blue', role: 'att', side: 'left',  x:  0.24, offsets: [-0.68, 0, 0.68],  maxSlide: 0.44 },
  { id: 5, team: 'red',  role: 'att', side: 'right', x:  0.76, offsets: [-0.68, 0, 0.68],  maxSlide: 0.44 },
  { id: 6, team: 'blue', role: 'def', side: 'right', x:  1.36, offsets: [-0.46, 0.46],     maxSlide: 0.56 },
  { id: 7, team: 'blue', role: 'def', side: 'left',  x:  1.96, offsets: [0],               maxSlide: 0.44 },
];

const SLOTS = ['red_def', 'red_att', 'blue_def', 'blue_att'];

const rooms = new Map(); // channelId -> Room
let ioRef = null;
let storeRef = null;

function createRoom(channelId) {
  const rods = ROD_DEFS.map((d) => ({
    ...d,
    z: 0,
    vz: 0,
    angle: 0,   // radianes: 0 = abajo vertical, + = inclinado hacia +X, - = hacia -X
    omega: 0,
  }));

  return {
    channelId,
    phase: 'lobby', // lobby | playing | goal | foul | ended
    score: { red: 0, blue: 0 },
    seats: {
      red_def: null,  // { userId, username, avatar, socketIds: Set }
      red_att: null,
      blue_def: null,
      blue_att: null,
    },
    inputs: {
      // slot -> { left: { move: -1..1, rot: -1..1 }, right: { move: -1..1, rot: -1..1 } }
      red_def:  { left: { move: 0, rot: 0 }, right: { move: 0, rot: 0 } },
      red_att:  { left: { move: 0, rot: 0 }, right: { move: 0, rot: 0 } },
      blue_def: { left: { move: 0, rot: 0 }, right: { move: 0, rot: 0 } },
      blue_att: { left: { move: 0, rot: 0 }, right: { move: 0, rot: 0 } },
    },
    rods,
    ball: { x: 0, y: BALL_R, z: 0, vx: 0, vy: 0, vz: 0 },
    stillSince: null,
    lastTouchTeam: 'red',
    foulTeam: null,
    foulDeadline: null,
    goalTeam: null,
    goalTimer: null,
    winnerTeam: null,
    results: [],
    message: 'Elige tu puesto en el campo para empezar.',
    tickTimer: null,
    tickCount: 0,
  };
}

function getOrCreateRoom(channelId) {
  if (!rooms.has(channelId)) rooms.set(channelId, createRoom(channelId));
  return rooms.get(channelId);
}

function resetBall(room, towardTeam = null) {
  const dir = towardTeam === 'red' ? -1 : towardTeam === 'blue' ? 1 : (Math.random() < 0.5 ? -1 : 1);
  room.ball = {
    x: 0,
    y: 0.24,
    z: (Math.random() - 0.5) * 0.2,
    vx: dir * (0.65 + Math.random() * 0.25),
    vy: 0,
    vz: (Math.random() - 0.5) * 0.5,
  };
  room.stillSince = null;
}

function stopLoop(room) {
  if (room.tickTimer) {
    clearInterval(room.tickTimer);
    room.tickTimer = null;
  }
}

function ensureLoop(room) {
  if (room.tickTimer) return;
  room.tickTimer = setInterval(() => stepPhysics(room), Math.round(1000 / TICK_HZ));
}

function serializeLobby(room) {
  const seats = {};
  for (const k of SLOTS) {
    const s = room.seats[k];
    seats[k] = s ? { userId: s.userId, username: s.username, avatar: s.avatar || null } : null;
  }
  return {
    phase: room.phase,
    score: room.score,
    seats,
    foulTeam: room.foulTeam,
    foulDeadline: room.foulDeadline,
    goalTeam: room.goalTeam,
    winnerTeam: room.winnerTeam,
    results: room.results,
    message: room.message,
  };
}

function broadcastState(room) {
  ioRef?.to(`fb:${room.channelId}`).emit('fb:state', serializeLobby(room));
}

function broadcastSnap(room) {
  const b = room.ball;
  const speed = Math.hypot(b.vx, b.vy, b.vz);
  ioRef?.to(`fb:${room.channelId}`).volatile.emit('fb:snap', {
    b: [round3(b.x), round3(b.y), round3(b.z), round2(speed)],
    r: room.rods.map((rod) => [round3(rod.z), round3(rod.angle)]),
  });
}

function round3(n) { return Math.round(n * 1000) / 1000; }
function round2(n) { return Math.round(n * 100) / 100; }

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function stepPhysics(room) {
  if (room.phase !== 'playing' && room.phase !== 'foul') return;

  room.tickCount++;
  const b = room.ball;

  // Foul auto-drop after 5 seconds if rival didn't click
  if (room.phase === 'foul' && room.foulDeadline && Date.now() >= room.foulDeadline) {
    dropBallAt(room, room.foulTeam === 'red' ? -0.9 : 0.9, 0);
  }

  // 1. Update rods (estrictamente jugadores humanos, sin bots)
  for (const rod of room.rods) {
    const slotKey = `${rod.team}_${rod.role}`;
    const hasHuman = Boolean(room.seats[slotKey]);
    let moveCmd = 0;
    let rotCmd = 0;

    if (hasHuman) {
      const inp = room.inputs[slotKey][rod.side];
      moveCmd = clamp(Number(inp?.move) || 0, -1, 1);
      rotCmd = clamp(Number(inp?.rot) || 0, -1, 1);
    }

    const prevZ = rod.z;
    const prevAng = rod.angle;
    const slideSpeed = 2.15;
    rod.z = clamp(rod.z + moveCmd * slideSpeed * DT, -rod.maxSlide, rod.maxSlide);
    rod.vz = (rod.z - prevZ) / DT;

    const maxAng = 1.15; // ~66°
    if (Math.abs(rotCmd) > 0.05) {
      const targetAng = rotCmd * maxAng;
      const angSpeed = 10.5;
      rod.angle = clamp(rod.angle + clamp(targetAng - rod.angle, -angSpeed * DT, angSpeed * DT), -maxAng, maxAng);
    } else {
      rod.angle *= Math.pow(0.06, DT);
    }
    rod.omega = (rod.angle - prevAng) / DT;
  }

  if (room.phase !== 'playing') {
    if (room.tickCount % 2 === 0) broadcastSnap(room);
    return;
  }

  // 2. Ball gravity & movement
  b.vy -= GRAVITY * DT;
  b.x += b.vx * DT;
  b.y += b.vy * DT;
  b.z += b.vz * DT;

  // Ground bounce + heavier rolling friction
  if (b.y < BALL_R) {
    b.y = BALL_R;
    if (b.vy < -0.65) {
      b.vy = -b.vy * 0.40;
    } else {
      b.vy = 0;
    }
    const drag = Math.pow(0.60, DT);
    b.vx *= drag;
    b.vz *= drag;
  } else {
    const air = Math.pow(0.92, DT);
    b.vx *= air;
    b.vz *= air;
  }

  // 3. Rod / player foot 3D collisions (permite toques flojos y tiros fuertes controlables)
  for (const rod of room.rods) {
    const footX = rod.x + Math.sin(rod.angle) * FOOT_LEN;
    const footY = ROD_Y - Math.cos(rod.angle) * FOOT_LEN;
    const footVx = Math.cos(rod.angle) * rod.omega * FOOT_LEN;
    const footVy = Math.sin(rod.angle) * rod.omega * FOOT_LEN;

    for (const off of rod.offsets) {
      const fz = rod.z + off;
      const dx = b.x - footX;
      const dz = b.z - fz;
      const dy = b.y - footY;

      const hitX = BALL_R + 0.055;
      const hitZ = BALL_R + 0.085;
      const hitYUp = 0.14;

      if (Math.abs(dx) < hitX && Math.abs(dz) < hitZ && dy > -0.08 && dy < hitYUp) {
        room.lastTouchTeam = rod.team;
        const signX = dx === 0 ? (rod.team === 'red' ? 1 : -1) : Math.sign(dx);
        b.x = footX + signX * (hitX + 0.004);

        const kickPower = Math.abs(footVx);
        const relVx = b.vx - footVx;
        let newVx;
        if (kickPower > 0.7) {
          // Tiro activo proporcional a la velocidad de rotación de la barra
          newVx = Math.sign(footVx || signX) * Math.min(4.4, kickPower * 1.15 + 0.95);
        } else {
          // Bloqueo / pase flojo suave
          newVx = -relVx * 0.52;
        }
        b.vx = newVx;

        // Efecto lateral suave según deslizamiento de la barra
        b.vz = b.vz * 0.62 + rod.vz * 0.42 + (dz / hitZ) * 0.45;

        // Solo levanta el balón en tiros rápidos y con ángulo (cuesta más sacarlo fuera)
        const scoop = Math.abs(rod.angle) * 0.55 + kickPower * 0.28 + Math.max(0, footVy) * 0.35;
        if (scoop > 1.35) {
          b.vy = Math.max(b.vy, Math.min(2.9, (scoop - 0.85) * 1.35));
        }
      }
    }
  }

  // 4. Clamp max speed
  const spd = Math.hypot(b.vx, b.vy, b.vz);
  if (spd > MAX_SPEED) {
    const k = MAX_SPEED / spd;
    b.vx *= k;
    b.vy *= k;
    b.vz *= k;
  }

  // 5. Side walls (Z) — if ball flies higher than WALL_H -> OUT OF BOUNDS / FOUL!
  if (b.z > HALF_W - BALL_R) {
    if (b.y > WALL_H) {
      if (b.z > HALF_W + 0.16) return triggerFoul(room);
    } else {
      b.z = HALF_W - BALL_R;
      b.vz = -Math.abs(b.vz) * 0.62;
    }
  } else if (b.z < -HALF_W + BALL_R) {
    if (b.y > WALL_H) {
      if (b.z < -HALF_W - 0.16) return triggerFoul(room);
    } else {
      b.z = -HALF_W + BALL_R;
      b.vz = Math.abs(b.vz) * 0.62;
    }
  }

  // 6. End walls (X) & GOALS
  const inGoalMouth = Math.abs(b.z) < GOAL_HALF_W - BALL_R * 0.35 && b.y < GOAL_H;

  if (b.x > HALF_L - BALL_R) {
    if (inGoalMouth) {
      if (b.x > HALF_L + 0.08) return triggerGoal(room, 'red');
    } else if (b.y > WALL_H) {
      if (b.x > HALF_L + 0.18) return triggerFoul(room);
    } else {
      b.x = HALF_L - BALL_R;
      b.vx = -Math.abs(b.vx) * 0.62;
    }
  } else if (b.x < -HALF_L + BALL_R) {
    if (inGoalMouth) {
      if (b.x < -HALF_L - 0.08) return triggerGoal(room, 'blue');
    } else if (b.y > WALL_H) {
      if (b.x < -HALF_L - 0.18) return triggerFoul(room);
    } else {
      b.x = -HALF_L + BALL_R;
      b.vx = Math.abs(b.vx) * 0.62;
    }
  }

  // Anti-deadlock: si la pelota lleva 10s quieta en cualquier sitio, se empuja hacia el centro
  const hSpeed = Math.hypot(b.vx, b.vz);
  if (hSpeed < 0.08 && b.y <= BALL_R + 0.02) {
    if (!room.stillSince) {
      room.stillSince = Date.now();
    } else if (Date.now() - room.stillSince >= STILL_TIMEOUT_MS) {
      const toCx = -b.x;
      const toCz = -b.z;
      const dist = Math.hypot(toCx, toCz);
      const baseAngle = dist > 0.1 ? Math.atan2(toCz, toCx) : Math.random() * Math.PI * 2;
      const angle = baseAngle + (Math.random() - 0.5) * 0.7;
      const kick = 1.9 + Math.random() * 0.5;
      b.vx = Math.cos(angle) * kick;
      b.vz = Math.sin(angle) * kick;
      b.vy = 0.65;
      room.stillSince = null;
    }
  } else {
    room.stillSince = null;
  }

  // Broadcast snapshots at 30 Hz
  if (room.tickCount % 2 === 0) broadcastSnap(room);
}

function triggerFoul(room) {
  room.phase = 'foul';
  room.foulTeam = room.lastTouchTeam === 'red' ? 'blue' : 'red';
  room.foulDeadline = Date.now() + 5500;
  room.ball = { x: 0, y: 0.45, z: 0, vx: 0, vy: 0, vz: 0 };
  room.stillSince = null;
  const teamLabel = room.foulTeam === 'red' ? 'Rojo' : 'Azul';
  room.message = `¡Balón fuera! Falta a favor del equipo ${teamLabel} (haz clic donde sacarla)`;
  broadcastState(room);
}

function dropBallAt(room, x, z) {
  const safeX = clamp(Number(x) || 0, -HALF_L + 0.35, HALF_L - 0.35);
  const safeZ = clamp(Number(z) || 0, -HALF_W + 0.25, HALF_W - 0.25);
  const dir = room.foulTeam === 'red' ? 1 : -1;
  room.phase = 'playing';
  room.foulTeam = null;
  room.foulDeadline = null;
  room.ball = { x: safeX, y: 0.34, z: safeZ, vx: dir * 1.4, vy: 0, vz: 0 };
  room.stillSince = null;
  room.message = '';
  broadcastState(room);
}

function triggerGoal(room, scoringTeam) {
  if (room.phase !== 'playing') return;
  room.score[scoringTeam] += 1;
  room.goalTeam = scoringTeam;
  room.phase = 'goal';
  const label = scoringTeam === 'red' ? 'Rojo' : 'Azul';
  room.message = `¡GOOOL del equipo ${label}!`;
  broadcastState(room);

  clearTimeout(room.goalTimer);
  if (room.score[scoringTeam] >= WIN_SCORE) {
    room.goalTimer = setTimeout(() => finishMatch(room, scoringTeam), 1600);
  } else {
    room.goalTimer = setTimeout(() => {
      if (room.phase !== 'goal') return;
      room.goalTeam = null;
      room.phase = 'playing';
      room.message = '';
      resetBall(room, scoringTeam === 'red' ? 'blue' : 'red');
      broadcastState(room);
    }, 1700);
  }
}

async function finishMatch(room, winnerTeam) {
  room.phase = 'ended';
  room.winnerTeam = winnerTeam;
  room.message = `¡Victoria del equipo ${winnerTeam === 'red' ? 'Rojo' : 'Azul'}!`;
  stopLoop(room);

  const scoreLabel = `${room.score.red}-${room.score.blue}`;
  const entries = [];
  for (const k of SLOTS) {
    const s = room.seats[k];
    if (!s) continue;
    const team = k.startsWith('red') ? 'red' : 'blue';
    entries.push({
      user: { id: s.userId, username: s.username, avatar: s.avatar },
      won: team === winnerTeam,
      scoreLabel,
    });
  }

  try {
    const eloMap = entries.length ? await storeRef.recordFutbolinMatch(entries) : {};
    room.results = entries.map((e) => ({
      userId: e.user.id,
      username: e.user.username,
      won: e.won,
      eloDelta: eloMap[e.user.id]?.delta ?? 0,
    }));
  } catch (err) {
    console.error('Error guardando Futbolín:', err);
  }

  broadcastState(room);
}

function removeSocketFromRoom(socket) {
  for (const room of rooms.values()) {
    let changed = false;
    for (const k of SLOTS) {
      const s = room.seats[k];
      if (!s) continue;
      if (s.socketIds.delete(socket.id) && s.socketIds.size === 0) {
        room.seats[k] = null;
        room.inputs[k] = { left: { move: 0, rot: 0 }, right: { move: 0, rot: 0 } };
        changed = true;
      }
    }
    if (changed) {
      const anySeated = SLOTS.some((k) => Boolean(room.seats[k]));
      if (!anySeated) {
        stopLoop(room);
        clearTimeout(room.goalTimer);
        room.phase = 'lobby';
        room.score = { red: 0, blue: 0 };
        room.results = [];
        room.winnerTeam = null;
      }
      broadcastState(room);
    }
  }
}

export function registerFutbolin(socket, ctx) {
  ioRef = ctx.io;
  storeRef = ctx.store;

  socket.on('fb:watch', (_payload, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ ok: false });
    const room = getOrCreateRoom(meta.channelId);
    socket.join(`fb:${meta.channelId}`);
    cb?.({ ok: true, state: serializeLobby(room) });
  });

  socket.on('fb:unwatch', () => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    socket.leave(`fb:${meta.channelId}`);
    removeSocketFromRoom(socket);
  });

  socket.on('fb:join', ({ slot } = {}, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return cb?.({ error: 'No identificado' });
    if (!SLOTS.includes(slot)) return cb?.({ error: 'Puesto inválido.' });
    const room = getOrCreateRoom(meta.channelId);
    socket.join(`fb:${meta.channelId}`);

    // Quitar de otro puesto si ya estaba sentado
    for (const k of SLOTS) {
      if (room.seats[k]?.userId === meta.user.id) {
        room.seats[k] = null;
      }
    }
    if (room.seats[slot]) return cb?.({ error: 'Ese puesto ya está ocupado.' });

    room.seats[slot] = {
      userId: meta.user.id,
      username: meta.user.username,
      avatar: meta.user.avatar || null,
      socketIds: new Set([socket.id]),
    };
    broadcastState(room);
    cb?.({ ok: true, slot });
  });

  socket.on('fb:leave', () => {
    removeSocketFromRoom(socket);
  });

  socket.on('fb:start', (_payload, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    const room = getOrCreateRoom(meta.channelId);
    const fullCount = SLOTS.filter((k) => Boolean(room.seats[k])).length;
    if (fullCount < 4) return cb?.({ error: `Se necesitan 4 jugadores (${fullCount}/4).` });
    room.score = { red: 0, blue: 0 };
    room.winnerTeam = null;
    room.results = [];
    room.goalTeam = null;
    room.foulTeam = null;
    room.phase = 'playing';
    room.message = '';
    resetBall(room);
    ensureLoop(room);
    broadcastState(room);
    cb?.({ ok: true });
  });

  socket.on('fb:input', ({ left, right } = {}) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.channelId);
    if (!room) return;
    for (const k of SLOTS) {
      if (room.seats[k]?.userId === meta.user.id) {
        if (left) room.inputs[k].left = { move: clamp(Number(left.move) || 0, -1, 1), rot: clamp(Number(left.rot) || 0, -1, 1) };
        if (right) room.inputs[k].right = { move: clamp(Number(right.move) || 0, -1, 1), rot: clamp(Number(right.rot) || 0, -1, 1) };
      }
    }
  });

  socket.on('fb:placeBall', ({ x, z } = {}, cb) => {
    const meta = ctx.socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.channelId);
    if (!room || room.phase !== 'foul') return;
    const myTeam = SLOTS.find((k) => room.seats[k]?.userId === meta.user.id)?.split('_')[0];
    if (myTeam !== room.foulTeam) return cb?.({ error: 'Saca el otro equipo.' });
    dropBallAt(room, x, z);
    cb?.({ ok: true });
  });

  socket.on('disconnect', () => {
    removeSocketFromRoom(socket);
  });
}
