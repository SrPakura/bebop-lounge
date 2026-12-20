import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { sounds } from '../sounds.js';

const LAYERS = 18;
const BLOCK_L = 0.27;
const BLOCK_H = 0.054;
const BLOCK_W = 0.088;
const TABLE_Y = 0.90;
const TABLE_R = 0.88;
const PULL_OUT_DIST = 0.39;
const SEAT_RADIUS = 1.32;
const FLAT_WOOD = [0xdeb887, 0xd4a974, 0xe4c496, 0xcf9f67];
const SEAT_COLORS = [0xe11d48, 0x2563eb, 0x059669, 0xd97706, 0x7c3aed, 0x0891b2];

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function createAvatarFaceTexture(player) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((player.username || '?')[0].toUpperCase(), size / 2, size / 2 + 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (player.avatar && player.userId && !String(player.userId).startsWith('guest_')) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, 0, 0, size, size);
      ctx.restore();
      tex.needsUpdate = true;
    };
    img.src = `https://cdn.discordapp.com/avatars/${player.userId}/${player.avatar}.png?size=128`;
  }
  return tex;
}

export function mountJengaView({ container, socket, user }) {
  let state = null;
  let rafId = null;
  let destroyed = false;

  // Cámara libre alrededor de la mesa en primera persona
  const playerPos = new THREE.Vector3(0, 1.54, 1.48);
  let yaw = 0;
  let pitch = -0.18;
  const keysDown = new Set();

  let hoveredBlockId = null;
  let grabbedBlockId = null;
  let grabTargetPos = new THREE.Vector3();
  let grabStartPos = new THREE.Vector3();
  let grabMoved = false;
  let anyMoveHappened = false;
  let pointerLocked = false;
  let lastSyncSentAt = 0;
  let collapseReported = false;
  let showCollapseBanner = false;
  let collapseBannerTimer = null;
  let removingId = null;

  container.innerHTML = `
    <div class="jg-stage bright">
      <div class="jg-3d-mount" id="jg3d"></div>

      <div class="jg-crosshair" id="jgCrosshair"></div>
      <div class="jg-grab-pill hidden" id="jgGrabPill"></div>

      <header class="jg-top bright">
        <div class="jg-top-l">
          <span class="jg-title-b">Jenga 3D</span>
          <span class="jg-status-b" id="jgStatus">Cargando...</span>
        </div>
        <div class="jg-risk-wrap">
          <small>Sacadas: <strong id="jgCount">0</strong></small>
        </div>
      </header>

      <div class="jg-collapse-banner hidden" id="jgBanner"></div>
      <footer class="jg-dock bright" id="jgDock"></footer>
    </div>
  `;

  const mountEl = container.querySelector('#jg3d');
  const crosshairEl = container.querySelector('#jgCrosshair');
  const grabPillEl = container.querySelector('#jgGrabPill');
  const statusEl = container.querySelector('#jgStatus');
  const countEl = container.querySelector('#jgCount');
  const bannerEl = container.querySelector('#jgBanner');
  const dockEl = container.querySelector('#jgDock');

  function amJoined() {
    return Boolean(state?.players?.some((p) => p.userId === user.id));
  }
  function isMyTurn() {
    if (!state || state.phase !== 'playing') return false;
    const cur = state.players[state.turnIdx];
    return Boolean(cur && cur.userId === user.id);
  }
  function isActiveOwner() {
    if (!state || (state.phase !== 'playing' && state.phase !== 'settling')) return false;
    const cur = state.players[state.turnIdx];
    return Boolean(cur && cur.userId === user.id);
  }

  /* =========================
     Física CANNON-ES estable (sin explosiones ni falsos colapsos)
     ========================= */
  const world = new CANNON.World({
    gravity: new CANNON.Vec3(0, -6.5, 0),
  });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.allowSleep = true;
  world.solver.iterations = 24;
  world.solver.tolerance = 0.0005;

  const woodPhysMat = new CANNON.Material('wood');
  const tablePhysMat = new CANNON.Material('table');
  world.addContactMaterial(new CANNON.ContactMaterial(woodPhysMat, woodPhysMat, {
    friction: 0.10,
    restitution: 0.0,
  }));
  world.addContactMaterial(new CANNON.ContactMaterial(woodPhysMat, tablePhysMat, {
    friction: 0.45,
    restitution: 0.0,
  }));

  const tableBody = new CANNON.Body({
    mass: 0,
    material: tablePhysMat,
    shape: new CANNON.Box(new CANNON.Vec3(TABLE_R, 0.04, TABLE_R)),
  });
  tableBody.position.set(0, TABLE_Y - 0.04, 0);
  world.addBody(tableBody);

  const floorBody = new CANNON.Body({ mass: 0, material: tablePhysMat, shape: new CANNON.Plane() });
  floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(floorBody);

  /* =========================
     Escena Flat Style ultraligera (sin sombras, sin paredes, 60fps clavados)
     ========================= */
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = false;
  mountEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf1f5f9); // luminoso, limpio, alegre

  const camera = new THREE.PerspectiveCamera(56, 1, 0.05, 30);
  camera.rotation.order = 'YXZ';

  // Solo 1 luz hemisférica suave para lectura flat limpia
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe2e8f0, 1.35));

  // Mesa redonda flat
  const tableTop = new THREE.Mesh(
    new THREE.CylinderGeometry(TABLE_R, TABLE_R, 0.06, 36),
    new THREE.MeshLambertMaterial({ color: 0xc89a68 })
  );
  tableTop.position.y = TABLE_Y - 0.03;
  scene.add(tableTop);

  const tableBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.30, TABLE_Y - 0.06, 16),
    new THREE.MeshLambertMaterial({ color: 0x9c6e44 })
  );
  tableBase.position.y = (TABLE_Y - 0.06) / 2;
  scene.add(tableBase);

  // Suelo plano sutil
  const floorMesh = new THREE.Mesh(
    new THREE.CircleGeometry(4.2, 32),
    new THREE.MeshBasicMaterial({ color: 0xe2e8f0 })
  );
  floorMesh.rotation.x = -Math.PI / 2;
  scene.add(floorMesh);

  // 54 bloques flat con borde fino (ultra legible y rápido!)
  const blockEntries = [];
  const blockGeo = new THREE.BoxGeometry(BLOCK_L, BLOCK_H, BLOCK_W);
  const edgeGeo = new THREE.EdgesGeometry(blockGeo);
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x5c3d22, transparent: true, opacity: 0.45 });
  const baseMats = FLAT_WOOD.map((col) => new THREE.MeshLambertMaterial({ color: col }));
  const hoverMat = new THREE.MeshLambertMaterial({ color: 0xfde047 });
  const grabMat = new THREE.MeshLambertMaterial({ color: 0xf97316 });
  const blockShape = new CANNON.Box(new CANNON.Vec3(BLOCK_L / 2, BLOCK_H / 2, BLOCK_W / 2));

  let bid = 0;
  for (let layer = 0; layer < LAYERS; layer++) {
    const even = layer % 2 === 0;
    const y = TABLE_Y + BLOCK_H * (layer + 0.5);
    for (let slot = 0; slot < 3; slot++) {
      const sOff = (slot - 1) * (BLOCK_W + 0.0005);
      const initPos = even ? new THREE.Vector3(0, y, sOff) : new THREE.Vector3(sOff, y, 0);
      const initQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, even ? 0 : Math.PI / 2, 0));

      const baseMat = baseMats[(layer * 3 + slot) % baseMats.length];
      const mesh = new THREE.Mesh(blockGeo, baseMat);
      mesh.add(new THREE.LineSegments(edgeGeo, edgeMat));
      mesh.position.copy(initPos);
      mesh.quaternion.copy(initQuat);
      mesh.userData.blockId = bid;
      mesh.userData.layer = layer;
      scene.add(mesh);

      const body = new CANNON.Body({
        mass: 0.5,
        material: woodPhysMat,
        shape: blockShape,
        linearDamping: 0.35,
        angularDamping: 0.50,
        sleepSpeedLimit: 0.12,
        sleepTimeLimit: 0.4,
      });
      body.position.set(initPos.x, initPos.y, initPos.z);
      body.quaternion.set(initQuat.x, initQuat.y, initQuat.z, initQuat.w);
      body.sleep();
      world.addBody(body);

      blockEntries.push({
        id: bid, layer, slot, even,
        initPos, initQuat,
        removed: false, mesh, body, baseMat,
        lastSentPos: initPos.clone(),
      });
      bid++;
    }
  }

  function resetTowerPhysics() {
    grabbedBlockId = null;
    hoveredBlockId = null;
    grabMoved = false;
    anyMoveHappened = false;
    removingId = null;
    collapseReported = false;
    showCollapseBanner = false;
    clearTimeout(collapseBannerTimer);
    grabPillEl.classList.add('hidden');
    for (const be of blockEntries) {
      be.removed = false;
      be.mesh.visible = true;
      be.body.velocity.set(0, 0, 0);
      be.body.angularVelocity.set(0, 0, 0);
      be.body.position.set(be.initPos.x, be.initPos.y, be.initPos.z);
      be.body.quaternion.set(be.initQuat.x, be.initQuat.y, be.initQuat.z, be.initQuat.w);
      be.body.sleep();
      if (!world.bodies.includes(be.body)) world.addBody(be.body);
      be.mesh.position.copy(be.initPos);
      be.mesh.quaternion.copy(be.initQuat);
      be.mesh.material = be.baseMat;
      be.lastSentPos.copy(be.initPos);
    }
  }

  // Avatares cilindro + esfera + foto de perfil (flat)
  const avatarGroup = new THREE.Group();
  scene.add(avatarGroup);
  const avatarMap = new Map();

  function syncAvatars(players) {
    const seen = new Set();
    const list = players || [];
    const n = Math.max(1, list.length);
    list.forEach((p, idx) => {
      if (p.userId === user.id) return;
      seen.add(p.userId);
      const ang = (idx / n) * Math.PI * 2;
      const x = Math.sin(ang) * SEAT_RADIUS;
      const z = Math.cos(ang) * SEAT_RADIUS;
      const aYaw = Math.atan2(-x, -z);
      const key = `${p.userId}|${p.avatar || ''}|${p.username}`;
      let entry = avatarMap.get(p.userId);
      if (!entry || entry.key !== key) {
        if (entry) { avatarGroup.remove(entry.group); entry.tex?.dispose(); }
        const group = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.145, 0.185, 0.70, 16),
          new THREE.MeshBasicMaterial({ color: SEAT_COLORS[idx % SEAT_COLORS.length] })
        );
        body.position.y = 0.85;
        group.add(body);
        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.15, 16, 12),
          new THREE.MeshBasicMaterial({ color: 0xe2e8f0 })
        );
        head.position.y = 1.36;
        const tex = createAvatarFaceTexture(p);
        const face = new THREE.Mesh(
          new THREE.CircleGeometry(0.125, 20),
          new THREE.MeshBasicMaterial({ map: tex, transparent: true })
        );
        face.position.set(0, 0, 0.155);
        head.add(face);
        group.add(head);
        avatarGroup.add(group);
        entry = { group, tex, key };
        avatarMap.set(p.userId, entry);
      }
      entry.group.position.set(x, 0, z);
      entry.group.rotation.y = aYaw;
    });
    for (const [uid, entry] of Array.from(avatarMap.entries())) {
      if (!seen.has(uid)) { avatarGroup.remove(entry.group); entry.tex?.dispose(); avatarMap.delete(uid); }
    }
  }

  function refreshBlockMaterial(be) {
    if (be.id === grabbedBlockId || be.id === state?.activeBlockId) be.mesh.material = grabMat;
    else if (be.id === hoveredBlockId && isMyTurn()) be.mesh.material = hoverMat;
    else be.mesh.material = be.baseMat;
  }

  /* =========================
     Hover por mira central y toggle grab SIN clic fantasma
     ========================= */
  const raycaster = new THREE.Raycaster();
  const centerNdc = new THREE.Vector2(0, 0);

  function updateHoverFromCenter() {
    if (!isMyTurn() || grabbedBlockId !== null || state?.phase !== 'playing') {
      if (hoveredBlockId !== null) {
        const old = blockEntries[hoveredBlockId];
        hoveredBlockId = null;
        if (old) refreshBlockMaterial(old);
      }
      crosshairEl.classList.remove('active');
      crosshairEl.classList.toggle('grabbing', grabbedBlockId !== null);
      return;
    }

    raycaster.setFromCamera(centerNdc, camera);
    const meshes = blockEntries.filter((b) => !b.removed).map((b) => b.mesh);
    const hits = raycaster.intersectObjects(meshes, false);
    const nextId = hits.length && hits[0].object.userData.layer < LAYERS - 1
      ? hits[0].object.userData.blockId
      : null;

    if (nextId !== hoveredBlockId) {
      const prev = hoveredBlockId !== null ? blockEntries[hoveredBlockId] : null;
      hoveredBlockId = nextId;
      if (prev) refreshBlockMaterial(prev);
      if (nextId !== null) refreshBlockMaterial(blockEntries[nextId]);
    }
    crosshairEl.classList.toggle('active', hoveredBlockId !== null);
    crosshairEl.classList.remove('grabbing');
  }

  function applyLookDelta(dx, dy) {
    if (grabbedBlockId !== null) {
      const be = blockEntries[grabbedBlockId];
      if (!be || be.removed) { grabbedBlockId = null; return; }
      const camRight = new THREE.Vector3();
      camera.getWorldDirection(camRight);
      camRight.y = 0;
      camRight.cross(new THREE.Vector3(0, 1, 0)).normalize();

      grabTargetPos.addScaledVector(camRight, dx * 0.0014);
      grabTargetPos.y = Math.max(TABLE_Y + BLOCK_H * 0.45, Math.min(TABLE_Y + 1.35, grabTargetPos.y - dy * 0.0014));
      if (grabTargetPos.distanceTo(grabStartPos) > 0.006) {
        grabMoved = true;
        anyMoveHappened = true;
      }
      return;
    }

    yaw -= dx * 0.0030;
    pitch = Math.max(-1.15, Math.min(0.85, pitch - dy * 0.0030));
  }

  function handleCanvasClick(e) {
    if (e.button !== 0) return;

    // Si aún no está bloqueado el ratón:
    // - Si ya apuntas a un bloque con hover, ¡lo agarra igualmente!
    // - Y activa el Pointer Lock para mirar cómodo con la cámara.
    const wasLocked = pointerLocked;
    if (!wasLocked) {
      renderer.domElement.requestPointerLock?.();
      if (hoveredBlockId === null && grabbedBlockId === null) return;
    }

    if (!state) return;
    if (!amJoined()) {
      socket.emit('jg:join');
      return;
    }
    if (!isMyTurn() || state.phase !== 'playing') return;

    // 2º clic -> soltar pieza donde está (si no la moviste, NO despierta ni tira la torre!)
    if (grabbedBlockId !== null) {
      const be = blockEntries[grabbedBlockId];
      if (be && !grabMoved) {
        be.body.velocity.set(0, 0, 0);
        be.body.angularVelocity.set(0, 0, 0);
        be.body.sleep();
      }
      socket.emit('jg:grab', { blockId: null });
      grabbedBlockId = null;
      grabMoved = false;
      if (be) refreshBlockMaterial(be);
      grabPillEl.classList.add('hidden');
      return;
    }

    // 1er clic sobre bloque marcado -> activar modo mover (NO despierta la torre hasta que muevas!)
    if (hoveredBlockId !== null) {
      const be = blockEntries[hoveredBlockId];
      if (!be || be.removed || be.layer >= LAYERS - 1) return;
      grabbedBlockId = be.id;
      grabMoved = false;
      grabTargetPos.set(be.body.position.x, be.body.position.y, be.body.position.z);
      grabStartPos.copy(grabTargetPos);
      socket.emit('jg:grab', { blockId: be.id });
      refreshBlockMaterial(be);
      grabPillEl.textContent = 'Agarrando pieza · Mueve el ratón · Clic para soltar';
      grabPillEl.classList.remove('hidden');
    }
  }

  function onMouseMove(e) {
    if (pointerLocked) applyLookDelta(e.movementX || 0, e.movementY || 0);
  }
  function onPointerLockChange() {
    pointerLocked = document.pointerLockElement === renderer.domElement;
  }
  function onWheel(e) {
    e.preventDefault();
    playerPos.y = Math.max(1.02, Math.min(2.2, playerPos.y - e.deltaY * 0.001));
  }
  function onKeyDown(e) { keysDown.add(e.code); }
  function onKeyUp(e) { keysDown.delete(e.code); }

  renderer.domElement.addEventListener('mousedown', handleCanvasClick);
  window.addEventListener('mousemove', onMouseMove);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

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
     Render & Physics Loop
     ========================= */
  let lastFrameAt = performance.now();
  function animate(now) {
    if (destroyed) return;
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.033, (now - lastFrameAt) / 1000);
    lastFrameAt = now;

    // Caminar libremente alrededor de la mesa con WASD / Flechas
    const fwd = (keysDown.has('KeyW') || keysDown.has('ArrowUp') ? 1 : 0)
              - (keysDown.has('KeyS') || keysDown.has('ArrowDown') ? 1 : 0);
    const str = (keysDown.has('KeyD') || keysDown.has('ArrowRight') ? 1 : 0)
              - (keysDown.has('KeyA') || keysDown.has('ArrowLeft') ? 1 : 0);
    if (fwd !== 0 || str !== 0) {
      const speed = 1.7;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      const len = Math.hypot(fwd, str) || 1;
      let nx = playerPos.x + ((fx * fwd + rx * str) / len) * speed * dt;
      let nz = playerPos.z + ((fz * fwd + rz * str) / len) * speed * dt;
      const dTable = Math.hypot(nx, nz);
      const minD = TABLE_R + 0.28;
      if (dTable < minD && dTable > 0.001) { nx = (nx / dTable) * minD; nz = (nz / dTable) * minD; }
      playerPos.x = Math.max(-3.0, Math.min(3.0, nx));
      playerPos.z = Math.max(-3.0, Math.min(3.0, nz));
    }
    if (keysDown.has('KeyE')) playerPos.y = Math.min(2.2, playerPos.y + 0.9 * dt);
    if (keysDown.has('KeyQ')) playerPos.y = Math.max(1.02, playerPos.y - 0.9 * dt);

    camera.position.copy(playerPos);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');

    // Simular física real mientras eres el dueño del turno (incluido el settling de 3s) o en colapso
    if (isActiveOwner() || state?.phase === 'collapsed') {
      if (grabbedBlockId !== null && grabMoved) {
        const be = blockEntries[grabbedBlockId];
        if (be && !be.removed) {
          be.body.wakeUp();
          const dx = grabTargetPos.x - be.body.position.x;
          const dy = grabTargetPos.y - be.body.position.y;
          const dz = grabTargetPos.z - be.body.position.z;
          const k = 6.5;
          const maxV = 1.6;
          be.body.velocity.set(
            Math.max(-maxV, Math.min(maxV, dx * k)),
            Math.max(-maxV, Math.min(maxV, dy * k)),
            Math.max(-maxV, Math.min(maxV, dz * k))
          );

          const distOut = Math.hypot(be.body.position.x, be.body.position.z);
          if (distOut > PULL_OUT_DIST && removingId !== be.id) {
            removingId = be.id;
            grabbedBlockId = null;
            grabMoved = false;
            grabPillEl.classList.add('hidden');
            be.removed = true;
            be.mesh.visible = false;
            world.removeBody(be.body);
            sounds.chip();
            socket.emit('jg:removed', { blockId: be.id }, () => { removingId = null; });
          }
        }
      }

      world.step(1 / 120, dt, 3);

      const deltas = [];
      let fallenCount = 0;
      for (const be of blockEntries) {
        if (be.removed) continue;
        be.mesh.position.set(be.body.position.x, be.body.position.y, be.body.position.z);
        be.mesh.quaternion.set(be.body.quaternion.x, be.body.quaternion.y, be.body.quaternion.z, be.body.quaternion.w);

        if (be.mesh.position.distanceTo(be.lastSentPos) > 0.005) {
          be.lastSentPos.copy(be.mesh.position);
          deltas.push([
            be.id,
            round3(be.body.position.x), round3(be.body.position.y), round3(be.body.position.z),
            round3(be.body.quaternion.x), round3(be.body.quaternion.y), round3(be.body.quaternion.z), round3(be.body.quaternion.w),
          ]);
        }

        if (be.id !== grabbedBlockId && anyMoveHappened) {
          const drop = be.initPos.y - be.body.position.y;
          const horiz = Math.hypot(be.body.position.x - be.initPos.x, be.body.position.z - be.initPos.z);
          if (drop > 0.16 || horiz > 0.24) fallenCount++;
        }
      }

      if (deltas.length && isActiveOwner() && now - lastSyncSentAt > 80) {
        lastSyncSentAt = now;
        socket.emit('jg:sync', { deltas });
      }
      if (fallenCount >= 4 && isActiveOwner() && !collapseReported && (state?.phase === 'playing' || state?.phase === 'settling')) {
        collapseReported = true;
        grabbedBlockId = null;
        grabPillEl.classList.add('hidden');
        if (document.pointerLockElement === renderer.domElement) document.exitPointerLock?.();
        socket.emit('jg:collapsed');
        // 3 segundos viendo cómo se derrumba la torre antes de mostrar el cartel
        showCollapseBanner = false;
        clearTimeout(collapseBannerTimer);
        collapseBannerTimer = setTimeout(() => {
          showCollapseBanner = true;
          renderUI();
        }, 3000);
      }
    }

    updateHoverFromCenter();
    renderer.render(scene, camera);
  }
  rafId = requestAnimationFrame(animate);

  function round3(n) { return Math.round(n * 1000) / 1000; }

  function renderUI() {
    if (!state) return;
    statusEl.textContent = state.message || '';
    countEl.textContent = String(state.pulledCount || 0);

    if (state.phase === 'collapsed' && showCollapseBanner) {
      bannerEl.classList.remove('hidden');
      bannerEl.innerHTML = `
        <div class="fb-banner-txt">${escapeHtml(state.message)}</div>
        <small>Bloques sacados: ${state.pulledCount}</small>
        <div class="pk-sb-rows">
          ${(state.results || []).map((r) => `
            <div class="pk-sb-row ${r.won ? 'win' : 'loss'}">
              <span class="pk-sb-name">${escapeHtml(r.username)}</span>
              <span class="pk-sb-hand">${r.pulled} bloques</span>
              <span class="pk-sb-elo">${r.eloDelta >= 0 ? '+' : ''}${r.eloDelta} ELO</span>
            </div>
          `).join('')}
        </div>
      `;
    } else {
      bannerEl.classList.add('hidden');
    }

    const joined = amJoined();
    if (!joined) {
      dockEl.innerHTML = `
        <span class="jg-hint-b">Clic para entrar · <kbd>WASD</kbd> caminar · <kbd>Q/E</kbd> altura</span>
        <button class="cbtn primary" id="jgJoin">Unirse a la mesa</button>
      `;
      dockEl.querySelector('#jgJoin').onclick = () => { sounds.chip(); socket.emit('jg:join'); };
      return;
    }
    if (state.phase === 'collapsed' && showCollapseBanner) {
      dockEl.innerHTML = `
        <span class="jg-hint-b">¿Otra torre?</span>
        <div class="casino-actions">
          <button class="cbtn primary" id="jgRestart">Nueva torre</button>
          <button class="cbtn ghost" id="jgLeave">Salir</button>
        </div>
      `;
      dockEl.querySelector('#jgRestart').onclick = () => { sounds.chip(); socket.emit('jg:restart'); };
      dockEl.querySelector('#jgLeave').onclick = () => socket.emit('jg:leave');
      return;
    }
    dockEl.innerHTML = `
      <span class="jg-hint-b"><kbd>WASD</kbd> caminar · <kbd>Q/E</kbd> altura · <strong>Clic</strong> agarrar/soltar pieza · <kbd>Esc</kbd> soltar ratón</span>
      <div class="casino-actions">
        <button class="cbtn ghost" id="jgRestart">Reiniciar</button>
        <button class="cbtn ghost" id="jgLeave">Salir</button>
      </div>
    `;
    dockEl.querySelector('#jgRestart').onclick = () => socket.emit('jg:restart');
    dockEl.querySelector('#jgLeave').onclick = () => socket.emit('jg:leave');
  }

  function onState(next) {
    const wasCollapsed = state?.phase === 'collapsed';
    const isFresh = next.phase === 'playing' && next.pulledCount === 0 && next.blocks.every((b) => b[1] === 0 && !b[2]);
    state = next;
    syncAvatars(next.players);
    if (next.phase === 'collapsed' && !wasCollapsed && !collapseBannerTimer) {
      showCollapseBanner = false;
      collapseBannerTimer = setTimeout(() => {
        showCollapseBanner = true;
        renderUI();
      }, 3000);
    }
    if (isFresh || (wasCollapsed && next.phase !== 'collapsed')) {
      resetTowerPhysics();
    } else {
      for (const [id, rem, pose] of next.blocks || []) {
        const be = blockEntries[id];
        if (!be) continue;
        if (rem === 1 && !be.removed) {
          be.removed = true;
          be.mesh.visible = false;
          world.removeBody(be.body);
        } else if (pose && id !== grabbedBlockId && !isActiveOwner()) {
          be.body.position.set(pose[0], pose[1], pose[2]);
          be.body.quaternion.set(pose[3], pose[4], pose[5], pose[6]);
          be.mesh.position.set(pose[0], pose[1], pose[2]);
          be.mesh.quaternion.set(pose[3], pose[4], pose[5], pose[6]);
        }
      }
    }
    renderUI();
  }

  function onSync({ deltas }) {
    if (!Array.isArray(deltas) || isActiveOwner()) return;
    for (const d of deltas) {
      const be = blockEntries[d[0]];
      if (!be || be.removed) continue;
      be.body.position.set(d[1], d[2], d[3]);
      be.body.quaternion.set(d[4], d[5], d[6], d[7]);
      be.mesh.position.set(d[1], d[2], d[3]);
      be.mesh.quaternion.set(d[4], d[5], d[6], d[7]);
    }
  }

  function onGrab({ blockId }) {
    if (!state) return;
    state.activeBlockId = blockId;
    for (const be of blockEntries) refreshBlockMaterial(be);
  }

  socket.on('jg:state', onState);
  socket.on('jg:sync', onSync);
  socket.on('jg:grab', onGrab);
  socket.emit('jg:watch', null, (res) => {
    if (res?.ok && res.state) onState(res.state);
  });

  return {
    destroy() {
      destroyed = true;
      clearTimeout(collapseBannerTimer);
      cancelAnimationFrame(rafId);
      if (document.pointerLockElement === renderer.domElement) document.exitPointerLock?.();
      window.removeEventListener('resize', resize);
      renderer.domElement.removeEventListener('mousedown', handleCanvasClick);
      window.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      renderer.domElement.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.dispose();
      socket.off('jg:state', onState);
      socket.off('jg:sync', onSync);
      socket.off('jg:grab', onGrab);
      socket.emit('jg:unwatch');
    },
  };
}
