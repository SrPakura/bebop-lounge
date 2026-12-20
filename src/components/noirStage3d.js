import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import {
  createCardMesh,
  updateCardMeshFace,
  createChipStackMesh,
  createDealerButtonMesh,
  CARD_DIMS,
} from './cards3d.js';

// R2 evita que los GLB consuman la transferencia de Render. Dentro de Discord,
// /r2-models/ debe estar mapeado en el Developer Portal al dominio público de R2.
const R2_PUBLIC_URL = (import.meta.env.VITE_R2_PUBLIC_URL || '').replace(/\/+$/, '');
const R2_BASE_PATH = R2_PUBLIC_URL ? new URL(R2_PUBLIC_URL).pathname.replace(/\/+$/, '') : '';
const DISCORD_R2_PREFIX = '/r2-models';
const usesDiscordProxy = /(^|\.)discord(?:says|sez)\.com$/.test(window.location.hostname);

function getModelUrl(file) {
  if (!R2_PUBLIC_URL) return `/models/${file}`;
  if (usesDiscordProxy) return `${DISCORD_R2_PREFIX}${R2_BASE_PATH}/${file}`;
  return `${R2_PUBLIC_URL}/${file}`;
}

// Table geometry coordinates in Three.js Y-up space (exported from noir-poker-scene.blend)
const TABLE_CX = 0.0;
const TABLE_CZ = 0.78;
const FELT_Y = 0.902;
const RAIL_Y = 0.960;
const FAYE_Z = -0.03;

// Seat anchors around the stadium oval table (angle in radians around center, 0=+X right, PI/2=+Z front/bottom)
// Ordered cleanly left -> bottom -> right matching existing Poker (6) and Blackjack (5) server indices!
const POKER_SEAT_SPECS = [
  { x: -1.16, z: 0.56 }, // 0: far left upper
  { x: -1.04, z: 1.18 }, // 1: left lower
  { x: -0.44, z: 1.50 }, // 2: bottom center-left
  { x:  0.44, z: 1.50 }, // 3: bottom center-right
  { x:  1.04, z: 1.18 }, // 4: right lower
  { x:  1.16, z: 0.56 }, // 5: far right upper
];

const BJ_SEAT_SPECS = [
  { x: -1.14, z: 0.72 }, // 0: left
  { x: -0.68, z: 1.38 }, // 1: bottom-left
  { x:  0.00, z: 1.52 }, // 2: bottom-center
  { x:  0.68, z: 1.38 }, // 3: bottom-right
  { x:  1.14, z: 0.72 }, // 4: right
];

const LOBBY_SEAT_SPECS = [
  { x: -0.92, z: 0.92 }, // 0: Blackjack
  { x:  0.00, z: 1.48 }, // 1: Poker
  { x:  0.92, z: 0.92 }, // 2: Ruleta
];

// Seat accent colors for minimalist cylinder bodies
const SEAT_COLORS = [0x3c2432, 0x24333d, 0x3b2c22, 0x263831, 0x34243d, 0x3a2626];

// Expression mappings from docs/3d-models.md
const MOOD_TO_EXPR = {
  idle: 'default',
  default: 'default',
  dealing: 'wink',
  wink: 'wink',
  thinking: 'suspicious',
  suspicious: 'suspicious',
  happy: 'happy',
  jackpot: 'jackpot',
  shock: 'surprised',
  surprised: 'surprised',
  sad: 'angry',
  angry: 'angry',
  smirk: 'smirk',
  sleepy: 'sleepy',
};

const EXPR_KEYS = {
  default: {},
  smirk: { Fcl_MTH_Fun: 0.72, Fcl_BRW_Angry: 0.38, Fcl_EYE_Angry: 0.22 },
  happy: { Fcl_ALL_Joy: 1.0 },
  surprised: { Fcl_ALL_Surprised: 1.0 },
  wink: { Fcl_EYE_Close_L: 1.0, Fcl_MTH_Fun: 0.85, Fcl_BRW_Fun: 0.6 },
  angry: { Fcl_ALL_Angry: 0.72 },
  suspicious: { Fcl_EYE_Angry: 0.52, Fcl_BRW_Angry: 0.45, Fcl_MTH_Small: 0.35 },
  jackpot: { Fcl_ALL_Joy: 0.7, Fcl_EYE_Surprised: 0.4, Fcl_MTH_A: 0.55 },
  sleepy: { Fcl_EYE_Close: 0.62, Fcl_BRW_Sorrow: 0.35, Fcl_MTH_Down: 0.3 },
};

function makeToonGradient() {
  // Crisp 2-to-3-band anime cel ramp (rich warm-indigo shadow, bright clean lit)
  const data = new Uint8Array([
    108, 92, 128, 255,
    176, 160, 158, 255,
    250, 240, 228, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function makeHairToonGradient() {
  // Vibrant violet anime hair cel ramp (NEVER vanishes into muddy black!)
  const data = new Uint8Array([
    126, 94, 178, 255,
    196, 164, 232, 255,
    255, 242, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function makeSkinToonGradient() {
  // Classic warm peach/rose anime skin cel shading (NO grey/black creepy shadows!)
  const data = new Uint8Array([
    198, 156, 154, 255,
    236, 208, 196, 255,
    255, 244, 234, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function addOutline(mesh, thickness = 0.004, color = 0x06040a) {
  if (!mesh?.isMesh || !mesh.geometry) return null;
  const mat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.BackSide,
  });
  const outline = new THREE.Mesh(mesh.geometry, mat);
  outline.name = `${mesh.name}_outline`;
  outline.scale.setScalar(1 + thickness);
  outline.castShadow = false;
  outline.receiveShadow = false;
  mesh.add(outline);
  return outline;
}

function makeLightConeMesh() {
  const geo = new THREE.CylinderGeometry(0.29, 1.06, 1.08, 40, 1, true);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(0xffd996) },
      uOpacity: { value: 0.24 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float edge = pow(abs(dot(vNormalView, vViewDir)), 1.65);
        float vert = smoothstep(0.0, 0.90, vUv.y);
        float topFade = smoothstep(1.0, 0.95, vUv.y);
        float alpha = edge * vert * topFade * uOpacity;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(TABLE_CX, 1.42, TABLE_CZ);
  mesh.renderOrder = 2;
  return mesh;
}

// Create crisp circular face-portrait texture (undistorted Discord avatar or noir initial!)
function createAvatarFaceTexture(seat) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.44;
  const initial = (seat?.username || '?')[0].toUpperCase();

  const drawFallback = () => {
    ctx.clearRect(0, 0, size, size);
    const grad = ctx.createRadialGradient(cx, cy - r * 0.25, r * 0.08, cx, cy, r);
    grad.addColorStop(0, '#5a436c');
    grad.addColorStop(1, '#1d1626');
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = '#e6be62';
    ctx.lineWidth = 10;
    ctx.stroke();

    ctx.fillStyle = '#fff5dc';
    ctx.font = '900 120px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initial, cx, cy + 8);
  };

  drawFallback();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  if (seat?.avatar && seat?.userId && !String(seat.userId).startsWith('guest_')) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        ctx.clearRect(0, 0, size, size);
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
        ctx.restore();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = '#e6be62';
        ctx.lineWidth = 10;
        ctx.stroke();
        tex.needsUpdate = true;
      } catch (_e) {
        // Keep clean fallback if CORS blocks canvas read
      }
    };
    img.src = `https://cdn.discordapp.com/avatars/${seat.userId}/${seat.avatar}.png?size=256`;
  }

  return tex;
}

// Compute table-rail attachment point in world space (facing center)
function seatToTableTarget(seatPos, inset = 0.25) {
  const dir = new THREE.Vector3(TABLE_CX - seatPos.x, 0, TABLE_CZ - seatPos.z).normalize();
  return new THREE.Vector3(
    seatPos.x + dir.x * inset,
    FELT_Y + 0.01,
    seatPos.z + dir.z * inset,
  );
}

// Compute camera POV position for a seated player
function seatToEyePos(seatPos) {
  const out = new THREE.Vector3(seatPos.x - TABLE_CX, 0, seatPos.z - TABLE_CZ).normalize();
  return new THREE.Vector3(
    seatPos.x + out.x * 0.10,
    1.52,
    seatPos.z + out.z * 0.10,
  );
}

function getBaseYawForSeat(eyePos) {
  // Look toward center of table / slightly toward Faye
  const target = new THREE.Vector3(TABLE_CX * 0.7, 1.30, (TABLE_CZ + FAYE_Z) * 0.35);
  const dx = target.x - eyePos.x;
  const dz = target.z - eyePos.z;
  return Math.atan2(dx, dz);
}

// Smooth shortest-arc world-space bone helper (works regardless of VRoid bone local roll!)
function rotateBoneWorldDelta(bone, qWorld) {
  if (!bone || !bone.parent) return;
  bone.parent.updateWorldMatrix(true, false);
  const curWorldQ = new THREE.Quaternion();
  bone.getWorldQuaternion(curWorldQ);
  const newWorldQ = qWorld.clone().multiply(curWorldQ);
  const parentWorldQ = new THREE.Quaternion();
  bone.parent.getWorldQuaternion(parentWorldQ);
  bone.quaternion.copy(parentWorldQ.invert().multiply(newWorldQ));
  bone.updateMatrixWorld(true);
}

function aimSegmentWorld(bone, childBone, targetDir) {
  if (!bone || !childBone) return;
  bone.updateWorldMatrix(true, true);
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  bone.getWorldPosition(pA);
  childBone.getWorldPosition(pB);
  const curDir = pB.sub(pA).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(curDir, targetDir.clone().normalize());
  rotateBoneWorldDelta(bone, q);
}

export function createNoirStage3D(mountEl, { mode = 'poker', onProject = null } = {}) {
  const seatSpecs = mode === 'lobby'
    ? LOBBY_SEAT_SPECS
    : (mode === 'blackjack' || mode === 'roulette')
      ? BJ_SEAT_SPECS
      : POKER_SEAT_SPECS;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.domElement.className = 'noir-canvas';
  mountEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);

  const camera = new THREE.PerspectiveCamera(46, 1, 0.05, 30);
  camera.position.set(0, 2.15, 3.60);
  camera.lookAt(0, 1.18, 0.62);

  // Gradients for anime cel shading
  const gradMain = makeToonGradient();
  const gradHair = makeHairToonGradient();
  const gradSkin = makeSkinToonGradient();

  // Lighting: Hero overhead ceiling SpotLight + subtle anime noir mood fill & purple/crimson rim (no creepy harsh shadow smears!)
  const spot = new THREE.SpotLight(0xffe1ad, 3.8, 9.0, Math.PI * 0.34, 0.45, 0.9);
  spot.position.set(TABLE_CX, 1.93, TABLE_CZ);
  spot.target.position.set(TABLE_CX, FELT_Y, TABLE_CZ - 0.16);
  spot.castShadow = true;
  spot.shadow.mapSize.set(2048, 2048);
  spot.shadow.camera.near = 0.2;
  spot.shadow.camera.far = 4.5;
  spot.shadow.bias = -0.0008;
  spot.shadow.normalBias = 0.025;
  scene.add(spot);
  scene.add(spot.target);

  // Soft anime hemisphere fill (lavender sky / warm dark burgundy bounce) so faces look clean & expressive
  const hemi = new THREE.HemisphereLight(0x7c6896, 0x2a141c, 0.62);
  scene.add(hemi);

  // Iconic Cowboy Bebop subtle crimson-violet rim light behind Faye (separates hair & shoulders cleanly from pitch black!)
  const rim = new THREE.DirectionalLight(0xc9527a, 0.95);
  rim.position.set(-1.4, 2.2, -1.6);
  rim.castShadow = false;
  scene.add(rim);

  // Ultra-gentle frontal anime beauty fill (zero shadows!) so eyes & smile always read cleanly
  const beautyFill = new THREE.DirectionalLight(0xfff0e0, 0.48);
  beautyFill.position.set(0.3, 1.6, 2.6);
  beautyFill.castShadow = false;
  scene.add(beautyFill);

  // Soft additive light cone under lamp
  const lightCone = makeLightConeMesh();
  scene.add(lightCone);

  // Groups
  const tableGroup = new THREE.Group();
  const avatarGroup = new THREE.Group();
  const cardsGroup = new THREE.Group();
  const chipsGroup = new THREE.Group();
  scene.add(tableGroup, avatarGroup, cardsGroup, chipsGroup);

  const dealerBtnMesh = createDealerButtonMesh();
  dealerBtnMesh.visible = false;
  dealerBtnMesh.position.set(0, FELT_Y + 0.005, TABLE_CZ);
  scene.add(dealerBtnMesh);

  // Active turn glowing ring (subtle halo on the felt right in front of the active player!)
  const turnRingGeo = new THREE.RingGeometry(0.11, 0.145, 32);
  turnRingGeo.rotateX(-Math.PI / 2);
  const turnRingMat = new THREE.MeshBasicMaterial({
    color: 0xf4c458,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
  });
  const turnRing = new THREE.Mesh(turnRingGeo, turnRingMat);
  turnRing.visible = false;
  turnRing.position.y = FELT_Y + 0.004;
  scene.add(turnRing);

  // Loaders with local offline Draco decoder
  const draco = new DRACOLoader();
  draco.setDecoderPath('/draco/');
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);

  function loadModel(file, onLoad, onProgress, onError) {
    const localUrl = `/models/${file}`;
    const primaryUrl = getModelUrl(file);
    const handleError = (err) => {
      if (disposed) return;
      if (primaryUrl === localUrl) {
        onError?.(err);
        return;
      }
      console.warn(`No se pudo cargar ${file} desde R2; usando la copia local.`, err);
      loader.load(localUrl, onLoad, onProgress, onError);
    };
    loader.load(primaryUrl, onLoad, onProgress, handleError);
  }

  // Faye state
  let fayeRoot = null;
  let fayeBones = {};
  let fayeRestQuats = {};
  let fayeFaceMesh = null;
  let fayeMorphDict = {};
  let fayeLoaded = false;

  let currentMood = 'smirk';
  let moodRevertTimer = null;
  const morphCurrent = {};

  // Look-at state (normalized target in world space for Faye)
  const fayeLookWorld = new THREE.Vector3(0, 1.48, 1.5);
  const fayeLookCur = new THREE.Vector3(0, 1.48, 1.5);
  let fayeLookOverrideUntil = 0;

  // Dealing animation timer
  let dealAnim = null; // { start, dur, targetPos: Vector3 }

  // Blink state
  let nextBlinkAt = performance.now() + 2600;
  let blinkStart = 0;

  // Camera & mouse look state
  let mySeatIdx = -1;
  let mouseNX = 0; // -1..1
  let mouseNY = 0; // -1..1
  let smoothMouseX = 0;
  let smoothMouseY = 0;
  const camPosCur = new THREE.Vector3(0, 2.15, 3.60);
  const camLookCur = new THREE.Vector3(0, 1.18, 0.62);
  let isDragging = false;
  let dragYawOffset = 0;
  let dragPitchOffset = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;

  // Player avatars (cylinder + sphere head with profile photo!)
  const avatars = new Map(); // seatIdx -> { group, head, ring, key }
  let activeTurnSeat = -1;

  // Active 3D card pool (keyed by logical slot so we smoothly animate & reuse!)
  const cardSlots = new Map(); // key -> { mesh, fromPos, toPos, fromRot, toRot, start, dur, isHole }
  const holeCardKeys = new Set();
  const potChips = { amount: -1, group: null };
  const seatChipGroups = new Map(); // seatIdx -> { amount, group }

  let disposed = false;
  let rafId = null;
  let lastTime = performance.now();
  let startTime = lastTime;

  // 1. Load Table & Lamp GLB
  loadModel(
    'noir-table-lamp.glb',
    (gltf) => {
      if (disposed) return;
      const root = gltf.scene;
      const meshes = [];
      root.traverse((obj) => {
        if (obj.isMesh) meshes.push(obj);
      });
      for (const obj of meshes) {
        const name = obj.name || '';
        const oldMat = obj.material;
        const mname = oldMat?.name || '';
        const isBulb = name.includes('Bulb');
        const isShade = name.includes('Lamp_Shade');

        if (isBulb) {
          obj.material = new THREE.MeshBasicMaterial({ color: 0xffe4a8 });
          obj.castShadow = false;
          obj.receiveShadow = false;
          continue;
        }

        if (isShade) {
          // Dark emerald enamel outer shell (front faces) + subtle warm cream reflection inside (back/inner!)
          const isInner = mname.includes('Inner');
          obj.material = isInner
            ? new THREE.MeshBasicMaterial({ color: 0xc8a462 })
            : new THREE.MeshToonMaterial({ color: 0x0e211a, gradientMap: gradMain, side: THREE.FrontSide });
          obj.castShadow = true;
          obj.receiveShadow = false;
          addOutline(obj, 0.012, 0x050308);
          continue;
        }

        const toonMat = new THREE.MeshToonMaterial({
          color: oldMat?.color ? oldMat.color.clone() : new THREE.Color(0x555555),
          map: oldMat?.map || null,
          gradientMap: gradMain,
        });
        if (toonMat.map) {
          toonMat.map.colorSpace = THREE.SRGBColorSpace;
          toonMat.map.anisotropy = 4;
          toonMat.color.set(0xffffff);
        }
        obj.material = toonMat;
        obj.castShadow = !name.includes('Felt') && !name.includes('Cord') && !name.includes('Pull') && !name.includes('Canopy') && !name.includes('Socket');
        obj.receiveShadow = true;

        // Crisp subtle ink outline on main silhouettes
        if (name.includes('Rail_Leather') || name.includes('GoldTrim') || name.includes('Apron_Wood')) {
          addOutline(obj, 0.008, 0x050308);
        }
      }
      tableGroup.add(root);
    },
    undefined,
    (err) => console.error('Error cargando noir-table-lamp.glb:', err),
  );

  // 2. Load Faye GLB & apply lean-forward hands-on-rail pose!
  function poseFayeHandsOnRail(rightHandOffset = null) {
    if (!fayeLoaded) return;
    // Restore base rest quaternions first
    for (const [bn, q] of Object.entries(fayeRestQuats)) {
      const b = fayeBones[bn];
      if (b) b.quaternion.copy(q);
    }
    fayeRoot.updateMatrixWorld(true);

    // Lean forward gently over the table rail (Faye faces +Z in Three.js! Rotating +X leans +Y toward +Z!)
    const spine = fayeBones.J_Bip_C_Spine;
    const chest = fayeBones.J_Bip_C_Chest;
    const uchest = fayeBones.J_Bip_C_UpperChest;
    if (spine) rotateBoneWorldDelta(spine, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(7.5)));
    if (chest) rotateBoneWorldDelta(chest, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(8.0)));
    if (uchest) rotateBoneWorldDelta(uchest, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(7.0)));

    // Keep slight breath offset on upper chest
    const t = (performance.now() - startTime) * 0.001;
    const breath = Math.sin(t * 1.45) * 0.012;
    if (uchest) rotateBoneWorldDelta(uchest, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), breath));

    // Counter-tilt neck & head upright so she gazes across the table
    const neck = fayeBones.J_Bip_C_Neck;
    const head = fayeBones.J_Bip_C_Head;
    if (neck) rotateBoneWorldDelta(neck, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(-11)));
    if (head) rotateBoneWorldDelta(head, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(-10.5)));

    // Smooth look-at toward active player / POV camera
    if (head && neck) {
      fayeLookCur.lerp(fayeLookWorld, 0.08);
      const hp = new THREE.Vector3();
      head.getWorldPosition(hp);
      const toT = fayeLookCur.clone().sub(hp);
      if (toT.lengthSq() > 0.01) {
        const yaw = THREE.MathUtils.clamp(Math.atan2(toT.x, toT.z), -0.68, 0.68);
        const horiz = Math.hypot(toT.x, toT.z);
        const pitch = THREE.MathUtils.clamp(-Math.atan2(toT.y, horiz), -0.28, 0.34);
        const qYawNeck = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw * 0.38);
        const qYawHead = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw * 0.62);
        const qPitchHead = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch * 0.65);
        rotateBoneWorldDelta(neck, qYawNeck);
        rotateBoneWorldDelta(head, qYawHead.multiply(qPitchHead));

        // Subtle eye tracking on top of head rotation
        const eyeL = fayeBones.J_Adj_L_FaceEye;
        const eyeR = fayeBones.J_Adj_R_FaceEye;
        const qEye = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * 0.25, yaw * 0.25, 0));
        if (eyeL) rotateBoneWorldDelta(eyeL, qEye);
        if (eyeR) rotateBoneWorldDelta(eyeR, qEye);
      }
    }

    // Solve 2-bone analytic IK for both arms resting on the rail top (y=0.96, z≈0.18 in Three.js Y-up!)
    const solveArm = (side, targetPos, poleDir) => {
      const ua = fayeBones[`J_Bip_${side}_UpperArm`];
      const la = fayeBones[`J_Bip_${side}_LowerArm`];
      const hd = fayeBones[`J_Bip_${side}_Hand`];
      const m1 = fayeBones[`J_Bip_${side}_Middle1`];
      if (!ua || !la || !hd) return;

      ua.updateWorldMatrix(true, true);
      const S = new THREE.Vector3();
      const E0 = new THREE.Vector3();
      const H0 = new THREE.Vector3();
      ua.getWorldPosition(S);
      la.getWorldPosition(E0);
      hd.getWorldPosition(H0);

      const L1 = E0.distanceTo(S);
      const L2 = H0.distanceTo(E0);
      const D = targetPos.clone().sub(S);
      const d = THREE.MathUtils.clamp(D.length(), Math.abs(L1 - L2) + 0.01, (L1 + L2) * 0.992);
      const dirSH = D.clone().normalize();
      const cosA = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
      const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
      const bend = poleDir.clone().sub(dirSH.clone().multiplyScalar(poleDir.dot(dirSH))).normalize();
      const E = S.clone().addScaledVector(dirSH, L1 * cosA).addScaledVector(bend, L1 * sinA);

      aimSegmentWorld(ua, la, E.clone().sub(S));
      aimSegmentWorld(la, hd, targetPos.clone().sub(E));

      // Keep hand flat pointing gently forward onto the burgundy rail (+Z)
      const sgn = side === 'L' ? 1 : -1;
      if (m1) {
        const fingerDir = new THREE.Vector3(sgn * 0.1, -0.04, 0.99).normalize();
        aimSegmentWorld(hd, m1, fingerDir);

        // Align palm flat facing DOWN (-Y)
        const idx = fayeBones[`J_Bip_${side}_Index1`];
        const lit = fayeBones[`J_Bip_${side}_Little1`];
        if (idx && lit) {
          hd.updateWorldMatrix(true, true);
          const pI = new THREE.Vector3();
          const pL = new THREE.Vector3();
          const pH = new THREE.Vector3();
          const pM = new THREE.Vector3();
          idx.getWorldPosition(pI);
          lit.getWorldPosition(pL);
          hd.getWorldPosition(pH);
          m1.getWorldPosition(pM);
          const curF = pM.sub(pH).normalize();
          const across = pI.sub(pL).normalize();
          const desiredAcross = new THREE.Vector3(-sgn, 0, 0);
          const aP = across.sub(curF.clone().multiplyScalar(across.dot(curF))).normalize();
          const dP = desiredAcross.sub(curF.clone().multiplyScalar(desiredAcross.dot(curF))).normalize();
          rotateBoneWorldDelta(hd, new THREE.Quaternion().setFromUnitVectors(aP, dP));
        }
      }
    };

    // Note: Faye faces +Z, so her Left arm is +X!
    solveArm('L', new THREE.Vector3( 0.245, 0.985, 0.175), new THREE.Vector3( 0.85, 0.05, -0.45));
    const rTarget = rightHandOffset
      ? new THREE.Vector3(-0.245, 0.985, 0.175).add(rightHandOffset)
      : new THREE.Vector3(-0.245, 0.985, 0.175);
    solveArm('R', rTarget, new THREE.Vector3(-0.85, 0.05, -0.45));
  }

  loadModel(
    'faye-dealer.glb',
    (gltf) => {
      if (disposed) return;
      fayeRoot = gltf.scene;
      fayeRoot.position.set(0, 0, FAYE_Z);
      fayeRoot.rotation.set(0, 0, 0); // VRoid exports facing +Z in Three.js Y-up!

      const fayeMeshes = [];
      fayeRoot.traverse((obj) => {
        if (obj.isBone) {
          fayeBones[obj.name] = obj;
          fayeRestQuats[obj.name] = obj.quaternion.clone();
        }
        if (obj.isMesh) fayeMeshes.push(obj);
      });
      for (const obj of fayeMeshes) {
        if (obj.name === 'Face' && obj.morphTargetDictionary) {
          fayeFaceMesh = obj;
          fayeMorphDict = obj.morphTargetDictionary;
        }

        const isHair = obj.name.includes('Hair');
        const isFace = obj.name === 'Face';
        const isHeadband = obj.name.includes('Headband');
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const nextMats = mats.map((m) => {
          const mname = m?.name || '';
          const isCutout =
            mname.includes('Hair') ||
            mname.includes('FaceBrow') ||
            mname.includes('FaceEyeline') ||
            mname.includes('EyeHighlight');
          const isEye = mname.includes('EyeIris') || mname.includes('EyeWhite') || mname.includes('EyeHighlight');
          const isSkin = mname.includes('SKIN') || isFace;
          const toon = new THREE.MeshToonMaterial({
            color: m?.color ? m.color.clone() : new THREE.Color(0xffffff),
            map: m?.map || null,
            gradientMap: isHair ? gradHair : isSkin ? gradSkin : gradMain,
            side: isHair || mname.includes('FaceBrow') || mname.includes('FaceEyeline') ? THREE.DoubleSide : THREE.FrontSide,
            transparent: false,
            alphaTest: isCutout && !mname.includes('HairBack') ? 0.35 : 0.0,
          });
          if (toon.map) {
            toon.map.colorSpace = THREE.SRGBColorSpace;
            toon.color.set(0xffffff);
          }
          // Classic anime character glow: keeps eyes bright, skin clean & warm, hair unmistakably violet (zero creepy shadows!)
          if (isEye) {
            toon.emissive = new THREE.Color(0xffffff);
            toon.emissiveMap = toon.map;
            toon.emissiveIntensity = 0.55;
          } else if (mname.includes('Face_00_SKIN') || mname.includes('FaceMouth') || mname.includes('FaceBrow') || mname.includes('FaceEyeline')) {
            toon.emissive = new THREE.Color(0xffffff);
            toon.emissiveMap = toon.map;
            toon.emissiveIntensity = 0.34;
          } else if (isHair || mname.includes('HairBack')) {
            toon.emissive = new THREE.Color(0x523478);
            toon.emissiveMap = toon.map;
            toon.emissiveIntensity = 0.32;
          } else if (mname.includes('Body_00_SKIN')) {
            toon.emissive = new THREE.Color(0xffffff);
            toon.emissiveMap = toon.map;
            toon.emissiveIntensity = 0.22;
          }
          return toon;
        });

        obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
        // REAL ANIME RULE: Hair & Face NEVER cast/receive jagged black self-shadows onto nose/mouth/cheeks!
        obj.castShadow = !isFace && !isHair;
        obj.receiveShadow = false;

        if (isHeadband) {
          addOutline(obj, 0.012, 0x160b1c);
        }
      }

      scene.add(fayeRoot);
      fayeLoaded = true;
      poseFayeHandsOnRail();
    },
    undefined,
    (err) => console.error('Error cargando faye-dealer.glb:', err),
  );

  // 3. Build / sync minimalist cylinder + sphere-face avatars
  function syncAvatars(seats, viewerSeatIdx, turnIdx) {
    activeTurnSeat = turnIdx;
    const seen = new Set();

    seats.forEach((s, idx) => {
      if (!s || idx === viewerSeatIdx) return;
      seen.add(idx);
      const spec = seatSpecs[idx];
      if (!spec) return;

      const key = `${s.userId}|${s.avatar || ''}|${s.username || ''}`;
      let entry = avatars.get(idx);

      if (!entry || entry.key !== key) {
        if (entry) {
          avatarGroup.remove(entry.group);
          entry.headTex?.dispose();
        }
        const group = new THREE.Group();
        group.position.set(spec.x, 0, spec.z);
        // Face directly toward the center of the table
        const yaw = Math.atan2(TABLE_CX - spec.x, TABLE_CZ - spec.z);
        group.rotation.y = yaw;

        const bodyColor = SEAT_COLORS[idx % SEAT_COLORS.length];
        const bodyGeo = new THREE.CylinderGeometry(0.145, 0.19, 0.72, 24);
        const bodyMat = new THREE.MeshToonMaterial({ color: bodyColor, gradientMap: gradMain });
        const body = new THREE.Mesh(bodyGeo, bodyMat);
        body.position.y = 0.86;
        body.castShadow = true;
        body.receiveShadow = true;
        addOutline(body, 0.025, 0x07050b);
        group.add(body);

        // Crisp subtle antique-gold collar ring between cylinder and sphere head
        const collarGeo = new THREE.TorusGeometry(0.125, 0.014, 10, 24);
        collarGeo.rotateX(Math.PI / 2);
        const collarMat = new THREE.MeshToonMaterial({ color: 0xd4ae58, gradientMap: gradMain });
        const collar = new THREE.Mesh(collarGeo, collarMat);
        collar.position.y = 1.225;
        group.add(collar);

        // Sphere head (dark noir shell + crisp undistorted profile-photo medallion facing the table!)
        const headTex = createAvatarFaceTexture(s);
        const headGroup = new THREE.Group();
        headGroup.position.y = 1.38;

        const headGeo = new THREE.SphereGeometry(0.155, 28, 22);
        const headMat = new THREE.MeshToonMaterial({
          color: 0x241c2e,
          emissive: 0x16101e,
          emissiveIntensity: 0.65,
          gradientMap: gradMain,
        });
        const headSphere = new THREE.Mesh(headGeo, headMat);
        headSphere.castShadow = true;
        headSphere.receiveShadow = true;
        addOutline(headSphere, 0.03, 0x050308);
        headGroup.add(headSphere);

        // Undistorted circular face plate mounted cleanly proud of front (+Z) of sphere (r=0.155)
        const faceGeo = new THREE.CircleGeometry(0.128, 32);
        const faceMat = new THREE.MeshBasicMaterial({
          map: headTex,
          transparent: true,
        });
        const faceDisc = new THREE.Mesh(faceGeo, faceMat);
        faceDisc.position.set(0, 0, 0.161);
        headGroup.add(faceDisc);

        group.add(headGroup);

        avatarGroup.add(group);
        entry = { group, head: headGroup, headTex, key, baseY: 0, baseYaw: yaw };
        avatars.set(idx, entry);
      }

      // Slight dimming when folded in Poker
      const isFolded = Boolean(s.folded);
      entry.group.scale.setScalar(isFolded ? 0.94 : 1.0);
    });

    // Remove empty or self avatars
    for (const [idx, entry] of Array.from(avatars.entries())) {
      if (!seen.has(idx)) {
        avatarGroup.remove(entry.group);
        entry.headTex?.dispose();
        avatars.delete(idx);
      }
    }

    // Active turn golden ring placed cleanly on the felt right in front of the active player (zero cylinder clipping!)
    if (turnIdx >= 0 && turnIdx < seatSpecs.length && seats[turnIdx]) {
      const sp = seatSpecs[turnIdx];
      const tPos = seatToTableTarget(sp, 0.34);
      turnRing.visible = true;
      turnRing.position.set(tPos.x, FELT_Y + 0.004, tPos.z);
    } else {
      turnRing.visible = false;
    }
  }

  // 4. Sync 3D cards with parabolic deal-flight animation
  function setCardSlot(key, card, toPos, toRot, { isHole = false, animateFromFaye = false } = {}) {
    let slot = cardSlots.get(key);
    const now = performance.now();

    if (!slot) {
      const mesh = createCardMesh(card);
      const startPos = animateFromFaye
        ? new THREE.Vector3(-0.22, 1.04, 0.24)
        : toPos.clone();
      mesh.position.copy(startPos);
      mesh.rotation.copy(toRot);
      cardsGroup.add(mesh);
      slot = {
        mesh,
        fromPos: startPos.clone(),
        toPos: toPos.clone(),
        fromRot: new THREE.Euler(0, 0, 0),
        toRot: toRot.clone(),
        start: animateFromFaye ? now : now - 1000,
        dur: 420,
        isHole,
        basePos: toPos.clone(),
        baseRot: toRot.clone(),
      };
      cardSlots.set(key, slot);
    } else {
      const changed = updateCardMeshFace(slot.mesh, card);
      if (changed && card) {
        // Subtle hop-flip when revealed!
        slot.fromPos.copy(slot.mesh.position);
        slot.toPos.copy(toPos);
        slot.fromRot.set(slot.mesh.rotation.x, slot.mesh.rotation.y, slot.mesh.rotation.z + Math.PI);
        slot.toRot.copy(toRot);
        slot.start = now;
        slot.dur = 320;
      } else if (slot.basePos.distanceToSquared(toPos) > 0.0001) {
        slot.fromPos.copy(slot.mesh.position);
        slot.toPos.copy(toPos);
        slot.fromRot.copy(slot.mesh.rotation);
        slot.toRot.copy(toRot);
        slot.start = now;
        slot.dur = 280;
      }
      slot.isHole = isHole;
      slot.basePos.copy(toPos);
      slot.baseRot.copy(toRot);
    }
    if (isHole) holeCardKeys.add(key);
    else holeCardKeys.delete(key);
  }

  function pruneCards(keepKeys) {
    for (const [k, slot] of Array.from(cardSlots.entries())) {
      if (!keepKeys.has(k)) {
        cardsGroup.remove(slot.mesh);
        cardSlots.delete(k);
        holeCardKeys.delete(k);
      }
    }
  }

  function syncPotChips(amount) {
    if (potChips.amount === amount) return;
    if (potChips.group) chipsGroup.remove(potChips.group);
    potChips.amount = amount;
    if (amount > 0) {
      const g = createChipStackMesh(amount, gradMain);
      g.position.set(-0.22, FELT_Y, TABLE_CZ - 0.14);
      chipsGroup.add(g);
      potChips.group = g;
    } else {
      potChips.group = null;
    }
  }

  function syncSeatChip(idx, amount) {
    const prev = seatChipGroups.get(idx);
    if (prev && prev.amount === amount) return;
    if (prev?.group) chipsGroup.remove(prev.group);
    if (amount > 0 && seatSpecs[idx]) {
      const g = createChipStackMesh(amount, gradMain);
      const t = seatToTableTarget(seatSpecs[idx], 0.34);
      g.position.set(t.x + 0.08, FELT_Y, t.z - 0.02);
      chipsGroup.add(g);
      seatChipGroups.set(idx, { amount, group: g });
    } else {
      seatChipGroups.set(idx, { amount: 0, group: null });
    }
  }

  function syncPokerState(state, viewerSeatIdx, dealtNew = false) {
    if (!state) return;
    mySeatIdx = viewerSeatIdx;
    syncAvatars(state.seats, viewerSeatIdx, state.phase !== 'waiting' && state.phase !== 'showdown' ? state.turnIdx : -1);
    syncPotChips(state.pot || 0);

    // Dealer button on table
    if (state.dealerIdx >= 0 && seatSpecs[state.dealerIdx]) {
      const p = seatToTableTarget(seatSpecs[state.dealerIdx], 0.32);
      dealerBtnMesh.visible = true;
      dealerBtnMesh.position.set(p.x - 0.10, FELT_Y + 0.005, p.z);
    } else {
      dealerBtnMesh.visible = false;
    }

    const keep = new Set();

    // Community board cards (centered along table felt X axis)
    const board = state.board || [];
    const spacing = CARD_DIMS.W + 0.018;
    board.forEach((c, i) => {
      const key = `board-${i}`;
      keep.add(key);
      const x = (i - (board.length - 1) / 2) * spacing;
      const toPos = new THREE.Vector3(x, FELT_Y + 0.003 + i * 0.0004, TABLE_CZ + 0.02);
      const toRot = new THREE.Euler(0, 0, Math.sin(i * 3.1) * 0.025);
      setCardSlot(key, c, toPos, toRot, { animateFromFaye: dealtNew });
    });

    // Each seat's 2 hole cards + street bet chip stack
    state.seats.forEach((s, idx) => {
      if (!s) {
        syncSeatChip(idx, 0);
        return;
      }
      syncSeatChip(idx, s.streetBet || 0);
      const spec = seatSpecs[idx];
      if (!spec || !s.cards?.length) return;

      const isMe = idx === viewerSeatIdx;
      const yaw = Math.atan2(TABLE_CX - spec.x, TABLE_CZ - spec.z);
      const inDir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const rightDir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));

      s.cards.forEach((c, ci) => {
        const key = `pk-s${idx}-${ci}`;
        keep.add(key);
        const offset = (ci - 0.5) * 0.068;

        if (isMe) {
          // Your own hole cards raised & angled right in front of your POV!
          const pBase = new THREE.Vector3(spec.x, RAIL_Y + 0.14, spec.z)
            .addScaledVector(inDir, 0.25)
            .addScaledVector(rightDir, offset * 1.15);
          pBase.y += ci * 0.004;
          const rot = new THREE.Euler(0, yaw + (ci === 0 ? 0.14 : -0.14), 0, 'YXZ');
          rot.x = -1.08; // Tilt card faces cleanly toward your POV eyes!
          setCardSlot(key, c, pBase, rot, { isHole: true, animateFromFaye: true });
        } else {
          // Opponent cards laid flat on the felt in front of their cylinder/sphere
          const p = new THREE.Vector3(spec.x, FELT_Y + 0.003 + ci * 0.0014, spec.z)
            .addScaledVector(inDir, 0.34)
            .addScaledVector(rightDir, offset * 0.9);
          const rot = new THREE.Euler(0, yaw + (ci === 0 ? 0.08 : -0.08), 0);
          setCardSlot(key, c, p, rot, { isHole: false, animateFromFaye: true });
        }
      });
    });

    pruneCards(keep);
    if (dealtNew) triggerDeal(state.turnIdx);
  }

  function syncBlackjackState(state, viewerSeatIdx, dealtNew = false) {
    if (!state) return;
    mySeatIdx = viewerSeatIdx;
    dealerBtnMesh.visible = false;
    syncPotChips(0);
    syncAvatars(state.seats, viewerSeatIdx, state.phase === 'playing' ? state.turnSeat : -1);

    const keep = new Set();

    // Dealer cards right in front of Faye!
    const dCards = state.dealer?.cards || [];
    const dStep = 0.072;
    dCards.forEach((c, i) => {
      const key = `bj-d-${i}`;
      keep.add(key);
      const x = (i - (dCards.length - 1) / 2) * dStep;
      const toPos = new THREE.Vector3(x, FELT_Y + 0.003 + i * 0.0005, 0.44);
      const toRot = new THREE.Euler(0, Math.sin(i * 2.4) * 0.03, 0);
      setCardSlot(key, c, toPos, toRot, { animateFromFaye: dealtNew });
    });

    // Player hands
    state.seats.forEach((s, idx) => {
      if (!s) {
        syncSeatChip(idx, 0);
        return;
      }
      const betShown = s.hands?.length
        ? s.hands.reduce((acc, h) => acc + (h.bet || 0), 0)
        : (s.betLocked ? s.pendingBet : 0);
      syncSeatChip(idx, betShown);

      const spec = seatSpecs[idx];
      if (!spec || !s.hands?.length) return;
      const isMe = idx === viewerSeatIdx;
      const yaw = Math.atan2(TABLE_CX - spec.x, TABLE_CZ - spec.z);
      const inDir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const rightDir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));

      s.hands.forEach((h, hi) => {
        const handOffset = s.hands.length > 1 ? (hi - 0.5) * 0.16 : 0;
        h.cards.forEach((c, ci) => {
          const key = `bj-s${idx}-h${hi}-c${ci}`;
          keep.add(key);
          const fanOff = (ci - (h.cards.length - 1) / 2) * 0.044;
          if (isMe) {
            const p = new THREE.Vector3(spec.x, FELT_Y + 0.06 + ci * 0.003, spec.z)
              .addScaledVector(inDir, 0.34)
              .addScaledVector(rightDir, handOffset + fanOff * 1.15);
            const rot = new THREE.Euler(-0.62, yaw + fanOff * 0.9, 0, 'YXZ');
            setCardSlot(key, c, p, rot, { isHole: true, animateFromFaye: dealtNew });
          } else {
            const p = new THREE.Vector3(spec.x, FELT_Y + 0.003 + ci * 0.0018, spec.z)
              .addScaledVector(inDir, 0.34)
              .addScaledVector(rightDir, handOffset + fanOff * 0.9);
            const rot = new THREE.Euler(0, yaw + fanOff * 0.5, 0);
            setCardSlot(key, c, p, rot, { isHole: false, animateFromFaye: dealtNew });
          }
        });
      });
    });

    pruneCards(keep);
    if (dealtNew) triggerDeal(state.turnSeat);
  }

  function triggerDeal(targetSeatIdx = -1) {
    const tPos = targetSeatIdx >= 0 && seatSpecs[targetSeatIdx]
      ? seatToTableTarget(seatSpecs[targetSeatIdx], 0.25)
      : new THREE.Vector3(0, FELT_Y + 0.04, TABLE_CZ);
    dealAnim = { start: performance.now(), dur: 520, targetPos: tPos };
  }

  function setMood(mood, revertMs = null) {
    currentMood = MOOD_TO_EXPR[mood] || 'default';
    if (moodRevertTimer) {
      clearTimeout(moodRevertTimer);
      moodRevertTimer = null;
    }
    if (revertMs) {
      moodRevertTimer = setTimeout(() => {
        currentMood = 'smirk';
      }, revertMs);
    }
  }

  function lookAtNormalized(nx, ny, holdMs = 2000) {
    fayeLookWorld.set(nx * 1.15, 1.38 - ny * 0.16, 0.72 + ny * 0.78);
    fayeLookOverrideUntil = performance.now() + holdMs;
  }

  // Pointer & touch look controls (zero Pointer Lock needed -> works smoothly inside Discord!)
  function onPointerMove(e) {
    if (!isDragging) return;
    const rect = mountEl.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    mouseNX = THREE.MathUtils.clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    mouseNY = THREE.MathUtils.clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
    dragYawOffset = THREE.MathUtils.clamp(dragYawOffset - (e.clientX - lastPointerX) * 0.004, -0.75, 0.75);
    dragPitchOffset = THREE.MathUtils.clamp(dragPitchOffset - (e.clientY - lastPointerY) * 0.003, -0.45, 0.25);
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  }
  function onPointerDown(e) {
    if (e.target !== renderer.domElement) return;
    isDragging = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  }
  function onPointerUp() {
    isDragging = false;
    mouseNX = smoothMouseX;
    mouseNY = smoothMouseY;
  }
  function onPointerLeave() {
    isDragging = false;
    mouseNX = smoothMouseX;
    mouseNY = smoothMouseY;
  }

  mountEl.addEventListener('pointermove', onPointerMove);
  mountEl.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  mountEl.addEventListener('pointerleave', onPointerLeave);

  function resize() {
    const w = mountEl.clientWidth || 1;
    const h = mountEl.clientHeight || 1;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(mountEl);

  // Main render & animation loop
  const projVec = new THREE.Vector3();

  // Optional 3D European roulette wheel placed on top of the table felt
  let rouletteRotor = null;
  let rouletteBall = null;
  let rouletteSpin = null;
  let rouletteIdleAng = 0;

  if (mode === 'roulette') {
    const rLoader = new GLTFLoader();
    rLoader.setDRACOLoader(draco);
    rLoader.load(
      getModelUrl('roulette.glb'),
      (gltf) => {
        if (disposed) return;
        const wheel = gltf.scene;
        wheel.position.set(TABLE_CX, FELT_Y + 0.001, TABLE_CZ - 0.14);
        wheel.scale.setScalar(1.06);
        scene.add(wheel);
        rouletteRotor = wheel.getObjectByName('Roulette_Rotor') || null;
        rouletteBall = wheel.getObjectByName('Roulette_Ball') || null;
      },
      undefined,
      () => {
        rLoader.load('/models/roulette.glb', (gltf) => {
          if (disposed) return;
          const wheel = gltf.scene;
          wheel.position.set(TABLE_CX, FELT_Y + 0.001, TABLE_CZ - 0.14);
          wheel.scale.setScalar(1.06);
          scene.add(wheel);
          rouletteRotor = wheel.getObjectByName('Roulette_Rotor') || null;
          rouletteBall = wheel.getObjectByName('Roulette_Ball') || null;
        });
      }
    );
  }

  function setRouletteSpin(spinData) {
    rouletteSpin = spinData || null;
  }

  function setSeatedSeat(idx) {
    mySeatIdx = Number.isInteger(idx) ? idx : -1;
  }

  function syncRoulettePlayers(playersList, viewerSeatIdx) {
    mySeatIdx = Number.isInteger(viewerSeatIdx) ? viewerSeatIdx : -1;
    const seatArr = seatSpecs.map((_sp, idx) => (playersList && playersList[idx]) || null);
    syncAvatars(seatArr, mySeatIdx);
  }

  function animate(now) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) * 0.001);
    lastTime = now;
    const t = (now - startTime) * 0.001;

    // Smooth mouse look
    smoothMouseX += (mouseNX - smoothMouseX) * Math.min(1, dt * 6.5);
    smoothMouseY += (mouseNY - smoothMouseY) * Math.min(1, dt * 6.5);

    // 1. Update camera (POV when seated, wide noir overview when spectating!)
    const targetPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();

    if (mySeatIdx >= 0 && seatSpecs[mySeatIdx]) {
      const sp = seatSpecs[mySeatIdx];
      const eye = seatToEyePos(sp);
      const baseYaw = getBaseYawForSeat(eye);
      // Mouse X pans left/right to see opponents & Faye; Mouse Y tilts down to peek at your own cards!
      const yaw = baseYaw - smoothMouseX * 0.62 + dragYawOffset;
      const pitch = -0.14 - smoothMouseY * 0.44 + dragPitchOffset;
      const dir = new THREE.Vector3(
        Math.sin(yaw) * Math.cos(pitch),
        Math.sin(pitch),
        Math.cos(yaw) * Math.cos(pitch),
      );
      targetPos.copy(eye);
      targetLook.copy(eye).addScaledVector(dir, 1.8);
    } else {
      // Wide noir elevated overview (+10 deg picada matching Blender render!)
      targetPos.set(smoothMouseX * 0.28, 2.18 - smoothMouseY * 0.14, 3.62);
      targetLook.set(smoothMouseX * 0.08, 1.18, 0.56);
    }

    camPosCur.lerp(targetPos, Math.min(1, dt * 4.5));
    camLookCur.lerp(targetLook, Math.min(1, dt * 5.2));
    camera.position.copy(camPosCur);
    camera.lookAt(camLookCur);

    // 2. Faye eye/head target: watch active player, or gaze directly at YOU when seated/idle!
    if (now > fayeLookOverrideUntil) {
      if (mySeatIdx >= 0 && seatSpecs[mySeatIdx] && (activeTurnSeat === -1 || activeTurnSeat === mySeatIdx)) {
        fayeLookWorld.copy(camPosCur);
      } else if (activeTurnSeat >= 0 && seatSpecs[activeTurnSeat]) {
        const sp = seatSpecs[activeTurnSeat];
        fayeLookWorld.set(sp.x, 1.42, sp.z);
      } else {
        fayeLookWorld.copy(camPosCur);
      }
    }

    // 3. Faye dealing hand gesture
    let rOff = null;
    if (dealAnim) {
      const p = (now - dealAnim.start) / dealAnim.dur;
      if (p >= 1) {
        dealAnim = null;
      } else {
        const s = Math.sin(p * Math.PI);
        const dir = dealAnim.targetPos.clone().sub(new THREE.Vector3(-0.24, 0.98, 0.18)).normalize();
        rOff = new THREE.Vector3(dir.x * 0.16 * s, 0.09 * s, dir.z * 0.20 * s);
      }
    }

    poseFayeHandsOnRail(rOff);

    // 4. Faye expressions + auto blinking
    if (fayeFaceMesh?.morphTargetInfluences) {
      const targetWeights = EXPR_KEYS[currentMood] || {};
      let blinkVal = 0;
      if (now >= nextBlinkAt) {
        if (!blinkStart) blinkStart = now;
        const bp = (now - blinkStart) / 170;
        if (bp >= 1) {
          blinkStart = 0;
          nextBlinkAt = now + 2800 + Math.random() * 2800;
        } else {
          blinkVal = Math.sin(bp * Math.PI);
        }
      }
      const skipBlink = currentMood === 'wink' || currentMood === 'sleepy';
      for (const [k, idx] of Object.entries(fayeMorphDict)) {
        let tgt = targetWeights[k] || 0;
        if (k === 'Fcl_EYE_Close' && !skipBlink) tgt = Math.max(tgt, blinkVal);
        morphCurrent[k] = (morphCurrent[k] || 0) + (tgt - (morphCurrent[k] || 0)) * Math.min(1, dt * 10);
        fayeFaceMesh.morphTargetInfluences[idx] = morphCurrent[k];
      }
    }

    // 5. Minimalist player avatars idle breathing + gentle look toward center/turn
    for (const [idx, entry] of avatars.entries()) {
      const isTurn = idx === activeTurnSeat;
      const bob = Math.sin(t * 1.9 + idx * 1.1) * (isTurn ? 0.012 : 0.006);
      entry.group.position.y = entry.baseY + bob;
      entry.head.rotation.y = Math.sin(t * 0.7 + idx) * 0.14;
    }

    // Subtle pulsing turn ring
    if (turnRing.visible) {
      const pulse = 1 + Math.sin(t * 4.5) * 0.08;
      turnRing.scale.setScalar(pulse);
      turnRingMat.opacity = 0.65 + Math.sin(t * 4.5) * 0.25;
    }

    // 6. Subtle lamp sway (ultra moody illegal backroom feeling!)
    lightCone.material.uniforms.uOpacity.value = 0.23 + Math.sin(t * 2.1) * 0.015;

      // 7. Animate 3D cards (deal flight + smooth lift when peeking down at your hole cards!)
    const peekFactor = mySeatIdx >= 0 ? THREE.MathUtils.clamp((smoothMouseY - 0.18) / 0.65, 0, 1) : 0;
    for (const slot of cardSlots.values()) {
      const p = Math.min(1, Math.max(0, (now - slot.start) / slot.dur));
      const ease = 1 - Math.pow(1 - p, 3);
      slot.mesh.position.lerpVectors(slot.fromPos, slot.toPos, ease);
      if (p < 1) {
        slot.mesh.position.y += Math.sin(p * Math.PI) * 0.065;
      }
      slot.mesh.rotation.set(
        THREE.MathUtils.lerp(slot.fromRot.x, slot.toRot.x, ease),
        THREE.MathUtils.lerp(slot.fromRot.y, slot.toRot.y, ease),
        THREE.MathUtils.lerp(slot.fromRot.z, slot.toRot.z, ease),
      );
      if (slot.isHole && p >= 1 && peekFactor > 0.01) {
        slot.mesh.position.y += peekFactor * 0.055;
      }
    }

    if (rouletteRotor) {
      if (rouletteSpin && rouletteBall) {
        const elapsed = Date.now() - rouletteSpin.startedAt;
        const t = Math.max(0, Math.min(1, elapsed / rouletteSpin.durationMs));
        const rotorVal = t < 0.08
          ? 0.04 * ((t / 0.08) ** 2)
          : 0.04 + 0.96 * (1 - (1 - (t - 0.08) / 0.92) ** 2.4);
        const cwRotor = rotorVal * rouletteSpin.rotorTurns * Math.PI * 2;
        rouletteIdleAng = cwRotor;
        rouletteRotor.rotation.y = -cwRotor;

        const STEP_ANG = (Math.PI * 2) / 37;
        const targetLocalCw = rouletteSpin.pocketIdx * STEP_ANG;
        const landT = 0.80;
        const finalRotorCwAtLand =
          (0.04 + 0.96 * (1 - (1 - (landT - 0.08) / 0.92) ** 2.4)) * rouletteSpin.rotorTurns * Math.PI * 2;
        const landBallCw = finalRotorCwAtLand + targetLocalCw;
        const startBallCw = landBallCw + rouletteSpin.ballTurns * Math.PI * 2;
        const BALL_R = 0.0095;

        let cwBall;
        let rr;
        let yy;
        if (t <= landT) {
          const u = t / landT;
          const dec = 1 - (1 - u) ** 2.7;
          cwBall = startBallCw + (landBallCw - startBallCw) * dec;
          if (u <= 0.65) {
            rr = 0.290;
            yy = 0.088 + BALL_R;
          } else if (u <= 0.86) {
            const v = (u - 0.65) / 0.21;
            const sv = v * v * (3 - 2 * v);
            rr = 0.290 + (0.212 - 0.290) * sv;
            yy = 0.088 + (0.056 - 0.088) * sv + BALL_R;
            rr += Math.sin(sv * Math.PI * 3) * 0.005 * (1 - Math.abs(2 * sv - 1));
            yy += Math.abs(Math.sin(sv * Math.PI * 3)) * 0.008 * (1 - sv * 0.5);
          } else {
            const v = (u - 0.86) / 0.14;
            const vs = 1 - (1 - v) ** 3;
            rr = 0.212 + (0.178 - 0.212) * vs;
            const baseY = 0.056 + (0.045 - 0.056) * vs + BALL_R;
            yy = baseY + Math.abs(Math.sin(v * Math.PI * 2.5)) * 0.014 * ((1 - v) ** 1.6);
          }
        } else {
          cwBall = cwRotor + targetLocalCw;
          rr = 0.178;
          yy = 0.045 + BALL_R;
        }
        rouletteBall.position.set(rr * Math.sin(cwBall), yy, -rr * Math.cos(cwBall));
      } else {
        rouletteIdleAng += 0.0018;
        rouletteRotor.rotation.y = -rouletteIdleAng;
      }
    }

    renderer.render(scene, camera);

    // 8. Project 3D anchors to 2D screen coordinates for crisp HTML seat/join/pot overlays!
    if (onProject) {
      const w = mountEl.clientWidth || 1;
      const h = mountEl.clientHeight || 1;
      const project = (vec) => {
        projVec.copy(vec).project(camera);
        return {
          x: (projVec.x * 0.5 + 0.5) * w,
          y: (-projVec.y * 0.5 + 0.5) * h,
          visible: projVec.z < 1 && projVec.x > -1.25 && projVec.x < 1.25 && projVec.y > -1.25 && projVec.y < 1.25,
        };
      };

      const seats = seatSpecs.map((sp, idx) => {
        const occupied = avatars.has(idx);
        const anchorY = occupied ? 1.66 : 1.04;
        return project(new THREE.Vector3(sp.x, anchorY, sp.z));
      });
      const pot = project(new THREE.Vector3(TABLE_CX, FELT_Y + 0.08, TABLE_CZ - 0.14));
      const dealer = project(new THREE.Vector3(0, FELT_Y + 0.14, 0.44));
      onProject({ seats, pot, dealer, inPov: mySeatIdx >= 0 });
    }
  }

  rafId = requestAnimationFrame(animate);

  return {
    syncPokerState,
    syncBlackjackState,
    syncRoulettePlayers,
    setRouletteSpin,
    setSeatedSeat,
    triggerDeal,
    setMood,
    lookAt: lookAtNormalized,
    resetLook() {
      dragYawOffset = 0;
      dragPitchOffset = 0;
      mouseNX = 0;
      mouseNY = 0;
    },
    destroy() {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (moodRevertTimer) clearTimeout(moodRevertTimer);
      ro.disconnect();
      mountEl.removeEventListener('pointermove', onPointerMove);
      mountEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      mountEl.removeEventListener('pointerleave', onPointerLeave);
      draco.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mountEl) {
        mountEl.removeChild(renderer.domElement);
      }
    },
  };
}
