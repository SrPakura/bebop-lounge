import * as THREE from 'three';
import { sounds } from '../sounds.js';

const HALF_L = 2.20;
const HALF_W = 1.35;
const GOAL_HALF_W = 0.42;
const GOAL_H = 0.36;
const WALL_H = 0.27;
const BALL_R = 0.085;
const ROD_Y = 0.245;

const ROD_DEFS = [
  { id: 0, team: 'red',  role: 'def', side: 'left',  x: -1.96, offsets: [0] },
  { id: 1, team: 'red',  role: 'def', side: 'right', x: -1.36, offsets: [-0.46, 0.46] },
  { id: 2, team: 'blue', role: 'att', side: 'right', x: -0.76, offsets: [-0.68, 0, 0.68] },
  { id: 3, team: 'red',  role: 'att', side: 'left',  x: -0.24, offsets: [-0.68, 0, 0.68] },
  { id: 4, team: 'blue', role: 'att', side: 'left',  x:  0.24, offsets: [-0.68, 0, 0.68] },
  { id: 5, team: 'red',  role: 'att', side: 'right', x:  0.76, offsets: [-0.68, 0, 0.68] },
  { id: 6, team: 'blue', role: 'def', side: 'right', x:  1.36, offsets: [-0.46, 0.46] },
  { id: 7, team: 'blue', role: 'def', side: 'left',  x:  1.96, offsets: [0] },
];

const SLOT_META = [
  { key: 'red_def',  label: 'Rojo Def',  sub: 'Portero + Defensa', team: 'red' },
  { key: 'red_att',  label: 'Rojo Ataq', sub: 'Medios + Delantera', team: 'red' },
  { key: 'blue_def', label: 'Azul Def',  sub: 'Portero + Defensa', team: 'blue' },
  { key: 'blue_att', label: 'Azul Ataq', sub: 'Medios + Delantera', team: 'blue' },
];

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function makePitchTexture() {
  const w = 1024;
  const h = 628;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Franjas de césped verde noir
  const stripes = 10;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#11442d' : '#144d33';
    ctx.fillRect((w / stripes) * i, 0, w / stripes + 1, h);
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.78)';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  // Línea de medio campo y círculo central
  ctx.beginPath();
  ctx.moveTo(w / 2, 18);
  ctx.lineTo(w / 2, h - 18);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 82, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 8, 0, Math.PI * 2);
  ctx.fill();

  // Áreas
  ctx.strokeRect(18, h / 2 - 140, 130, 280);
  ctx.strokeRect(w - 148, h / 2 - 140, 130, 280);
  ctx.strokeRect(18, h / 2 - 75, 52, 150);
  ctx.strokeRect(w - 70, h / 2 - 75, 52, 150);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function mountFutbolinView({ container, socket, user }) {
  let state = null;
  let rafId = null;
  let inputTimer = null;
  let destroyed = false;
  let ballPos = new THREE.Vector3(0, BALL_R, 0);
  let targetRods = ROD_DEFS.map(() => ({ z: 0, angle: 0 }));

  const keysDown = new Set();

  container.innerHTML = `
    <div class="fb-stage">
      <div class="fb-3d-mount" id="fb3d"></div>

      <header class="fb-scorebar">
        <div class="fb-team red">
          <span class="fb-dot red"></span>
          <strong>ROJO</strong>
          <span class="fb-pts" id="fbScoreRed">0</span>
        </div>
        <span class="fb-vs">—</span>
        <div class="fb-team blue">
          <span class="fb-pts" id="fbScoreBlue">0</span>
          <strong>AZUL</strong>
          <span class="fb-dot blue"></span>
        </div>
      </header>

      <div class="fb-banner hidden" id="fbBanner"></div>

      <footer class="fb-dock" id="fbDock"></footer>
    </div>
  `;

  const mountEl = container.querySelector('#fb3d');
  const scoreRedEl = container.querySelector('#fbScoreRed');
  const scoreBlueEl = container.querySelector('#fbScoreBlue');
  const bannerEl = container.querySelector('#fbBanner');
  const dockEl = container.querySelector('#fbDock');

  function mySlotKey() {
    if (!state?.seats) return null;
    return Object.keys(state.seats).find((k) => state.seats[k]?.userId === user.id) || null;
  }

  function myTeam() {
    const sk = mySlotKey();
    return sk ? sk.split('_')[0] : 'red';
  }

  /* =========================
     Escena Three.js 3D
     ========================= */
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  mountEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c0910);

  const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 40);
  const camTargetPos = new THREE.Vector3(0, 3.65, 3.25);
  camera.position.copy(camTargetPos);
  camera.lookAt(0, 0, 0);

  // Iluminación noir cálida de salón
  scene.add(new THREE.HemisphereLight(0xffeed6, 0x221628, 0.72));
  const keyLight = new THREE.SpotLight(0xffdfa6, 28, 18, Math.PI * 0.45, 0.45, 1.3);
  keyLight.position.set(0, 6.2, 1.6);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  scene.add(keyLight);

  const rimRed = new THREE.PointLight(0xe11d48, 3.0, 9);
  rimRed.position.set(-3.2, 1.4, -1.6);
  scene.add(rimRed);
  const rimBlue = new THREE.PointLight(0x3b82f6, 3.0, 9);
  rimBlue.position.set(3.2, 1.4, 1.6);
  scene.add(rimBlue);

  // Campo de juego
  const pitchMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(HALF_L * 2, HALF_W * 2),
    new THREE.MeshStandardMaterial({ map: makePitchTexture(), roughness: 0.86, metalness: 0.02 })
  );
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.receiveShadow = true;
  scene.add(pitchMesh);

  // Mesa / Paredes de caoba oscura + detalles de latón
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x3b1a10, roughness: 0.35, metalness: 0.08 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a843, roughness: 0.28, metalness: 0.88 });
  const sideWallGeo = new THREE.BoxGeometry(HALF_L * 2 + 0.24, WALL_H + 0.08, 0.14);
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(sideWallGeo, woodMat);
    w.position.set(0, (WALL_H - 0.04) / 2, s * (HALF_W + 0.07));
    w.castShadow = true;
    w.receiveShadow = true;
    scene.add(w);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(HALF_L * 2 + 0.26, 0.022, 0.155), brassMat);
    trim.position.set(0, WALL_H + 0.01, s * (HALF_W + 0.07));
    scene.add(trim);
  }

  // Paredes de fondo (con hueco de portería)
  const backSegLen = HALF_W - GOAL_HALF_W;
  const backGeo = new THREE.BoxGeometry(0.14, WALL_H + 0.08, backSegLen);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bw = new THREE.Mesh(backGeo, woodMat);
      bw.position.set(sx * (HALF_L + 0.07), (WALL_H - 0.04) / 2, sz * (GOAL_HALF_W + backSegLen / 2));
      bw.castShadow = true;
      bw.receiveShadow = true;
      scene.add(bw);
    }
    // Portería (marco de latón/blanco + red oscura traslúcida)
    const goalGroup = new THREE.Group();
    const postMat = new THREE.MeshStandardMaterial({ color: sx === -1 ? 0xe11d48 : 0x3b82f6, roughness: 0.3, metalness: 0.5 });
    const barGeo = new THREE.BoxGeometry(0.28, GOAL_H, 0.04);
    for (const sz of [-1, 1]) {
      const sideG = new THREE.Mesh(barGeo, postMat);
      sideG.position.set(sx * (HALF_L + 0.14), GOAL_H / 2, sz * GOAL_HALF_W);
      goalGroup.add(sideG);
    }
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, GOAL_HALF_W * 2 + 0.04), postMat);
    cross.position.set(sx * (HALF_L + 0.14), GOAL_H, 0);
    goalGroup.add(cross);
    const net = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, GOAL_H, GOAL_HALF_W * 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.25 })
    );
    net.position.set(sx * (HALF_L + 0.14), GOAL_H / 2, 0);
    goalGroup.add(net);
    scene.add(goalGroup);
  }

  // Barras cromadas y jugadores rectangulares 3D con pie inferior moldeado/plano
  const rodMat = new THREE.MeshStandardMaterial({ color: 0xd4d8de, metalness: 0.92, roughness: 0.2 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xd92b47, roughness: 0.36, metalness: 0.12 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x2b74e8, roughness: 0.36, metalness: 0.12 });
  const redMineMat = new THREE.MeshStandardMaterial({ color: 0xff405f, emissive: 0x6b1224, emissiveIntensity: 0.55, roughness: 0.3 });
  const blueMineMat = new THREE.MeshStandardMaterial({ color: 0x4b92ff, emissive: 0x10356b, emissiveIntensity: 0.55, roughness: 0.3 });
  const handleMat = new THREE.MeshStandardMaterial({ color: 0x1a1518, roughness: 0.72 });

  const rodGroups = ROD_DEFS.map((def) => {
    const g = new THREE.Group();
    g.position.set(def.x, ROD_Y, 0);

    // Barra metálica
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, HALF_W * 2 + 0.65, 14), rodMat);
    bar.rotation.x = Math.PI / 2;
    bar.castShadow = true;
    g.add(bar);

    // Mango negro en el extremo correspondiente
    const handleZ = def.team === 'red' ? HALF_W + 0.32 : -(HALF_W + 0.32);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.26, 14), handleMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = handleZ;
    g.add(handle);

    const playerMeshes = [];
    for (const off of def.offsets) {
      const pGroup = new THREE.Group();
      pGroup.position.set(0, 0, off);

      // Cuerpo superior rectangular 3D
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.19, 0.145), def.team === 'red' ? redMat : blueMat);
      torso.position.y = -0.04;
      torso.castShadow = true;
      torso.receiveShadow = true;
      pGroup.add(torso);

      // Pie/pala inferior más plano y ancho para levantar el balón
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.11, 0.165), def.team === 'red' ? redMat : blueMat);
      foot.position.y = -0.175;
      foot.castShadow = true;
      pGroup.add(foot);

      // Cuello superior dorado sutil
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.116, 0.024, 0.15), brassMat);
      cap.position.y = 0.062;
      pGroup.add(cap);

      g.add(pGroup);
      playerMeshes.push(torso, foot);
    }

    scene.add(g);
    return { def, group: g, playerMeshes };
  });

  // Balón blanco + sombra en el suelo para leer bien la altura 3D
  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_R, 24, 18),
    new THREE.MeshStandardMaterial({ color: 0xfbf7ee, roughness: 0.24, metalness: 0.05 })
  );
  ballMesh.castShadow = true;
  scene.add(ballMesh);

  const shadowMesh = new THREE.Mesh(
    new THREE.CircleGeometry(BALL_R * 1.15, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42 })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.004;
  scene.add(shadowMesh);

  function highlightMyRods() {
    const sk = mySlotKey();
    for (const rg of rodGroups) {
      const isMine = sk && `${rg.def.team}_${rg.def.role}` === sk;
      const mat = rg.def.team === 'red'
        ? (isMine ? redMineMat : redMat)
        : (isMine ? blueMineMat : blueMat);
      for (const m of rg.playerMeshes) m.material = mat;
    }
  }

  function updateCameraTarget() {
    const team = myTeam();
    if (team === 'blue') {
      camTargetPos.set(0, 3.65, -3.25);
    } else {
      camTargetPos.set(0, 3.65, 3.25);
    }
  }

  // Raycaster para elegir dónde sacar la falta en el campo
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  function onCanvasClick(e) {
    if (!state || state.phase !== 'foul') return;
    if (myTeam() !== state.foulTeam) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hit = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(groundPlane, hit)) {
      socket.emit('fb:placeBall', { x: hit.x, z: hit.z });
      sounds.chip();
    }
  }
  renderer.domElement.addEventListener('click', onCanvasClick);

  function resize() {
    const w = mountEl.clientWidth || 1;
    const h = mountEl.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  /* =========================
     Controles WASD + Flechas
     ========================= */
  function readAndSendInput() {
    const sk = mySlotKey();
    if (!sk || !state || (state.phase !== 'playing' && state.phase !== 'foul')) return;

    // Si es equipo Azul, la cámara mira desde -Z (180°), invertimos para que arriba/abajo/izq/der coincidan con pantalla!
    const flip = myTeam() === 'blue' ? -1 : 1;

    // Barra izquierda: W/S mover lateral, A/D rotar atrás/adelante
    const w = keysDown.has('KeyW') ? 1 : 0;
    const s = keysDown.has('KeyS') ? 1 : 0;
    const a = keysDown.has('KeyA') ? 1 : 0;
    const d = keysDown.has('KeyD') ? 1 : 0;

    // Barra derecha: Flechas
    const up = keysDown.has('ArrowUp') ? 1 : 0;
    const dn = keysDown.has('ArrowDown') ? 1 : 0;
    const lf = keysDown.has('ArrowLeft') ? 1 : 0;
    const rt = keysDown.has('ArrowRight') ? 1 : 0;

    socket.emit('fb:input', {
      left: { move: (s - w) * flip, rot: (d - a) * flip },
      right: { move: (dn - up) * flip, rot: (rt - lf) * flip },
    });
  }

  function onKeyDown(e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    keysDown.add(e.code);
  }
  function onKeyUp(e) {
    keysDown.delete(e.code);
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  inputTimer = setInterval(readAndSendInput, 33);

  /* =========================
     Render Loop
     ========================= */
  function animate(now) {
    if (destroyed) return;
    rafId = requestAnimationFrame(animate);

    camera.position.lerp(camTargetPos, 0.08);
    camera.lookAt(0, 0.04, 0);

    // Interpolar balón y barras suavemente
    ballMesh.position.lerp(ballPos, 0.45);
    const heightNorm = Math.max(0.25, 1 - ballMesh.position.y * 0.65);
    shadowMesh.position.set(ballMesh.position.x, 0.004, ballMesh.position.z);
    shadowMesh.scale.setScalar(heightNorm);
    shadowMesh.material.opacity = 0.44 * heightNorm;

    for (let i = 0; i < rodGroups.length; i++) {
      const rg = rodGroups[i];
      const tgt = targetRods[i];
      rg.group.position.z += (tgt.z - rg.group.position.z) * 0.45;
      rg.group.rotation.z += (tgt.angle - rg.group.rotation.z) * 0.45;
    }

    renderer.render(scene, camera);
  }
  rafId = requestAnimationFrame(animate);

  /* =========================
     UI / HUD
     ========================= */
  function renderUI() {
    if (!state) return;
    scoreRedEl.textContent = state.score.red;
    scoreBlueEl.textContent = state.score.blue;

    if (state.message && (state.phase === 'goal' || state.phase === 'foul' || state.phase === 'ended')) {
      bannerEl.classList.remove('hidden');
      let extra = '';
      if (state.phase === 'ended' && state.results?.length) {
        extra = `<div class="pk-sb-rows">${state.results.map((r) => `
          <div class="pk-sb-row ${r.won ? 'win' : 'loss'}">
            <span class="pk-sb-name">${escapeHtml(r.username)}</span>
            <span class="pk-sb-elo">${r.eloDelta >= 0 ? '+' : ''}${r.eloDelta} ELO</span>
          </div>
        `).join('')}</div>`;
      }
      bannerEl.innerHTML = `<div class="fb-banner-txt">${escapeHtml(state.message)}</div>${extra}`;
    } else {
      bannerEl.classList.add('hidden');
    }

    const sk = mySlotKey();
    const seatedCount = SLOT_META.filter((m) => Boolean(state.seats[m.key])).length;
    const isFull = seatedCount === 4;

    if (state.phase === 'lobby' || state.phase === 'ended') {
      dockEl.innerHTML = `
        <div class="fb-slots">
          ${SLOT_META.map((m) => {
            const occ = state.seats[m.key];
            const isMe = occ?.userId === user.id;
            return `
              <button class="fb-slot ${m.team} ${occ ? 'taken' : ''} ${isMe ? 'mine' : ''}" data-slot="${m.key}" ${occ && !isMe ? 'disabled' : ''}>
                <strong>${m.label}</strong>
                <small>${occ ? escapeHtml(occ.username) : m.sub}</small>
              </button>
            `;
          }).join('')}
        </div>
        <div class="fb-dock-actions">
          <button class="cbtn primary" id="fbStart" ${isFull ? '' : 'disabled'}>${isFull ? (state.phase === 'ended' ? 'Revancha' : 'Empezar partido') : `Esperando (${seatedCount}/4)`}</button>
          ${sk ? `<button class="cbtn ghost" id="fbLeave">Salir</button>` : ''}
        </div>
      `;
      dockEl.querySelectorAll('[data-slot]').forEach((b) => {
        b.onclick = () => {
          sounds.chip();
          socket.emit('fb:join', { slot: b.dataset.slot });
        };
      });
      dockEl.querySelector('#fbStart').onclick = () => {
        sounds.chip();
        socket.emit('fb:start');
      };
      dockEl.querySelector('#fbLeave')?.addEventListener('click', () => socket.emit('fb:leave'));
      return;
    }

    dockEl.innerHTML = `
      <div class="fb-legend">
        <span><kbd>W</kbd><kbd>S</kbd> mover · <kbd>A</kbd><kbd>D</kbd> chutar (barra izq.)</span>
        <span><kbd>↑</kbd><kbd>↓</kbd> mover · <kbd>←</kbd><kbd>→</kbd> chutar (barra der.)</span>
      </div>
      <button class="cbtn ghost" id="fbLeave">Salir</button>
    `;
    dockEl.querySelector('#fbLeave').onclick = () => socket.emit('fb:leave');
  }

  function onState(next) {
    state = next;
    updateCameraTarget();
    highlightMyRods();
    renderUI();
  }

  function onSnap(snap) {
    if (!snap) return;
    ballPos.set(snap.b[0], snap.b[1], snap.b[2]);
    if (Array.isArray(snap.r)) {
      snap.r.forEach((pair, i) => {
        if (targetRods[i]) {
          targetRods[i].z = pair[0];
          targetRods[i].angle = pair[1];
        }
      });
    }
  }

  socket.on('fb:state', onState);
  socket.on('fb:snap', onSnap);
  socket.emit('fb:watch', null, (res) => {
    if (res?.ok && res.state) onState(res.state);
  });

  return {
    destroy() {
      destroyed = true;
      clearInterval(inputTimer);
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.domElement.removeEventListener('click', onCanvasClick);
      renderer.dispose();
      socket.off('fb:state', onState);
      socket.off('fb:snap', onSnap);
      socket.emit('fb:unwatch');
    },
  };
}
