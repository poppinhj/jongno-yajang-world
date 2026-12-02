// 종로 야장 월드 - 3D 월드 (종로 골목, 포장마차, 네온사인, 가로등, 연말 장식)
// 모든 클라이언트가 같은 배치를 보도록 시드 고정 난수를 사용한다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MENU, STALLS, OUTDOOR_TABLES, TABLES, ATM, STAGE, FIREWORK_BOX, SNOWMAN, DARTBOARD, formatWon } from '../../shared/layout.js';

export { STALLS };

const FONT = '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';

// 포장마차 / 메뉴 / 테이블 데이터는 shared/layout.js 에서 가져온다. (서버와 공유)
const FOOD_INFO = MENU;

const SHOP_NAMES = [
  '종로포차', '을지로 노가리', '닭한마리', '빈대떡', '골뱅이', '종로 호프',
  '꼼장어', '순대국', '실내포차', '오뎅바', '막걸리', '연탄구이',
  '생맥주', '파전골목', '곱창', '노래연습장', '감자탕', '24시 국밥'
];
const NEON_COLORS = ['#ff4fa3', '#4fe3ff', '#ffd84f', '#ff5a4f', '#6dff8a', '#b57bff', '#ff9a3c'];

// 이동 가능 영역 (골목 + 광장)
const WALK_RECTS = [
  { minX: -7, maxX: 7, minZ: -42, maxZ: 26 },
  { minX: -14, maxX: 14, minZ: -58, maxZ: -40.8 }
];

// ------------------------------------------------------------
// 유틸
// ------------------------------------------------------------
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function detectQuality() {
  const q = new URLSearchParams(location.search).get('quality');
  if (q === 'low' || q === 'high') return q;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const mem = navigator.deviceMemory || 4;
  return coarse || mem <= 4 ? 'low' : 'high';
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function canvasTexture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}

function roundRectPath(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y);
  g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}

function neonTexture(text, color, vertical = false) {
  const w = vertical ? 128 : 512;
  const h = vertical ? 512 : 128;
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(12,8,22,0.94)';
  roundRectPath(g, 4, 4, w - 8, h - 8, 18);
  g.fill();
  g.lineWidth = 6;
  g.strokeStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 16;
  roundRectPath(g, 10, 10, w - 20, h - 20, 14);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (!vertical) {
    let size = 76;
    g.font = `900 ${size}px ${FONT}`;
    while (g.measureText(text).width > w - 60 && size > 28) {
      size -= 4;
      g.font = `900 ${size}px ${FONT}`;
    }
    g.fillStyle = color;
    g.shadowBlur = 26;
    g.fillText(text, w / 2, h / 2 + 4);
    g.fillText(text, w / 2, h / 2 + 4);
    g.shadowBlur = 0;
    g.globalAlpha = 0.6;
    g.fillStyle = '#ffffff';
    g.fillText(text, w / 2, h / 2 + 4);
  } else {
    const chars = [...text.replace(/\s/g, '')];
    const size = Math.min(86, ((h - 50) / chars.length) * 0.92);
    g.font = `900 ${size}px ${FONT}`;
    const total = chars.length * size * 1.05;
    let y = h / 2 - total / 2 + size / 2;
    for (const ch of chars) {
      g.fillStyle = color;
      g.shadowBlur = 24;
      g.fillText(ch, w / 2, y);
      g.shadowBlur = 0;
      g.globalAlpha = 0.6;
      g.fillStyle = '#fff';
      g.fillText(ch, w / 2, y);
      g.globalAlpha = 1;
      y += size * 1.05;
    }
  }
  return canvasTexture(c);
}

function bannerTexture(text, bg, fg) {
  const c = makeCanvas(512, 96);
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 96);
  g.fillStyle = fg;
  g.font = `900 56px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 52);
  return canvasTexture(c);
}

function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', size = 64) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, inner);
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return canvasTexture(c);
}

function paveTexture() {
  const c = makeCanvas(256, 256);
  const g = c.getContext('2d');
  g.fillStyle = '#34343c';
  g.fillRect(0, 0, 256, 256);
  const rand = mulberry32(7);
  for (let y = 0; y < 256; y += 32) {
    const off = (y / 32) % 2 ? 32 : 0;
    for (let x = -32; x < 256; x += 64) {
      const v = 46 + Math.floor(rand() * 18);
      g.fillStyle = `rgb(${v},${v},${v + 6})`;
      g.fillRect(x + off + 2, y + 2, 60, 28);
    }
  }
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function facadeTextureSet(rand, variant) {
  // 256 x 512 = 가로 8m x 세로 16m (4열 x 4층)
  const walls = ['#4a3f3a', '#3d4250', '#5a4a3a', '#47404f', '#3f4a44'];
  const c = makeCanvas(256, 512);
  const e = makeCanvas(256, 512);
  const g = c.getContext('2d');
  const ge = e.getContext('2d');
  g.fillStyle = walls[variant % walls.length];
  g.fillRect(0, 0, 256, 512);
  g.strokeStyle = 'rgba(0,0,0,0.16)';
  g.lineWidth = 1;
  for (let y = 0; y < 512; y += 10) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(256, y);
    g.stroke();
  }
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, 256, 512);
  for (let floor = 0; floor < 4; floor++) {
    for (let col = 0; col < 4; col++) {
      const x = col * 64 + 14;
      const y = floor * 128 + 28;
      const lit = rand() < 0.5;
      const tv = rand() < 0.18;
      const color = lit ? (tv ? '#8fc4ff' : rand() < 0.5 ? '#ffcf7a' : '#ffb35c') : '#141722';
      g.fillStyle = '#1d2029';
      g.fillRect(x - 4, y - 4, 44, 72);
      g.fillStyle = color;
      g.fillRect(x, y, 36, 64);
      g.fillStyle = 'rgba(0,0,0,0.4)';
      g.fillRect(x + 17, y, 2, 64);
      g.fillRect(x, y + 30, 36, 2);
      if (lit) {
        ge.fillStyle = color;
        ge.fillRect(x, y, 36, 64);
        ge.fillStyle = 'rgba(0,0,0,0.5)';
        ge.fillRect(x + 17, y, 2, 64);
        ge.fillRect(x, y + 30, 36, 2);
      }
    }
  }
  return { map: canvasTexture(c), emissive: canvasTexture(e) };
}

function shopfrontTexture(rand) {
  const c = makeCanvas(256, 128);
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, '#ffd59a');
  grd.addColorStop(1, '#c9773a');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 128);
  // 손님 실루엣
  g.fillStyle = 'rgba(60,30,20,0.55)';
  for (let i = 0; i < 4; i++) {
    const x = 20 + rand() * 216;
    g.beginPath();
    g.arc(x, 70, 10, 0, Math.PI * 2);
    g.fill();
    g.fillRect(x - 12, 80, 24, 48);
  }
  g.fillStyle = 'rgba(40,25,20,0.9)';
  for (let x = 0; x <= 256; x += 64) g.fillRect(x - 3, 0, 6, 128);
  g.fillRect(0, 0, 256, 6);
  g.fillRect(0, 122, 256, 6);
  return canvasTexture(c);
}

// ------------------------------------------------------------
// 월드 생성
// ------------------------------------------------------------
export function createWorld(container, { quality = detectQuality() } = {}) {
  const high = quality === 'high';
  const rand = mulberry32(20261231);

  const renderer = new THREE.WebGLRenderer({ antialias: high, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 2 : 1.5));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1020);
  scene.fog = new THREE.Fog(0x0b1020, 24, 75);

  const camera = new THREE.PerspectiveCamera(
    62,
    (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
    0.1,
    220
  );
  camera.position.set(0, 3, 25);

  const staticRoot = new THREE.Group();
  staticRoot.name = 'static';
  scene.add(staticRoot);

  const colliders = [];
  const tentBoxes = [];
  const tentMats = [];
  const seats = [];
  const foods = [];
  const stalls = [];
  const animated = { steam: [], flicker: [], bounce: [], glows: [] };

  // ---------- 재질 캐시 (같은 재질끼리 병합해 드로우콜을 줄임) ----------
  const matCache = new Map();
  function lambert(color, opts = {}) {
    const key = `L${color}|${JSON.stringify(opts)}`;
    if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, ...opts }));
    return matCache.get(key);
  }
  function basic(color, opts = {}) {
    const key = `B${color}|${JSON.stringify(opts)}`;
    if (!matCache.has(key)) matCache.set(key, new THREE.MeshBasicMaterial({ color, ...opts }));
    return matCache.get(key);
  }

  const geo = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
    cylLow: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
    sphere: new THREE.SphereGeometry(0.5, 14, 10),
    sphereLow: new THREE.SphereGeometry(0.5, 8, 6),
    plane: new THREE.PlaneGeometry(1, 1),
    cone: new THREE.ConeGeometry(0.5, 1, 12)
  };

  function mesh(g, m, parent = staticRoot, { pos, scale, rot } = {}) {
    const o = new THREE.Mesh(g, m);
    if (pos) o.position.set(pos[0], pos[1], pos[2]);
    if (scale) o.scale.set(scale[0], scale[1], scale[2]);
    if (rot) o.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(o);
    return o;
  }

  function addCollider(minX, maxX, minZ, maxZ) {
    colliders.push({ minX, maxX, minZ, maxZ });
  }

  const glowTex = radialTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0)');
  function glow(parent, pos, color, size) {
    const mat = new THREE.SpriteMaterial({
      map: glowTex,
      color,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.55
    });
    const s = new THREE.Sprite(mat);
    s.position.set(pos[0], pos[1], pos[2]);
    s.scale.set(size, size, 1);
    parent.add(s);
    return s;
  }

  // ---------- 조명 ----------
  scene.add(new THREE.AmbientLight(0x7080b8, 1.5));
  scene.add(new THREE.HemisphereLight(0x5a6aa8, 0x2a1a10, 1.3));
  const moon = new THREE.DirectionalLight(0x9fb4ff, 0.7);
  moon.position.set(-20, 40, 15);
  scene.add(moon);

  // ---------- 바닥 ----------
  const pave = paveTexture();
  pave.repeat.set(5, 32);
  const road = mesh(geo.plane, new THREE.MeshLambertMaterial({ map: pave }), staticRoot, {
    pos: [0, 0, -12],
    scale: [16, 110, 1],
    rot: [-Math.PI / 2, 0, 0]
  });
  road.userData.dynamic = true;
  const pave2 = pave.clone();
  pave2.repeat.set(10, 7);
  pave2.needsUpdate = true;
  const plazaFloor = mesh(geo.plane, new THREE.MeshLambertMaterial({ map: pave2 }), staticRoot, {
    pos: [0, 0.005, -50],
    scale: [32, 22, 1],
    rot: [-Math.PI / 2, 0, 0]
  });
  plazaFloor.userData.dynamic = true;
  const roadOut = mesh(geo.plane, lambert(0x1e1e24), staticRoot, {
    pos: [0, -0.01, 32],
    scale: [90, 14, 1],
    rot: [-Math.PI / 2, 0, 0]
  });
  roadOut.userData.dynamic = true;
  // 차선
  for (let x = -40; x <= 40; x += 6) {
    mesh(geo.plane, basic(0xd8d2a0), staticRoot, { pos: [x, 0.0, 32], scale: [3, 0.18, 1], rot: [-Math.PI / 2, 0, 0] });
  }
  // 쌓인 눈 (건물 아래 가장자리)
  const snowMat = lambert(0xe8eef8, { emissive: 0x1a2030 });
  for (const sx of [-1, 1]) {
    mesh(geo.box, snowMat, staticRoot, { pos: [sx * 7.35, 0.06, -8], scale: [0.5, 0.12, 68] });
  }
  for (let i = 0; i < 14; i++) {
    const x = (rand() - 0.5) * 26;
    const z = -42 - rand() * 15;
    const r = 0.6 + rand() * 1.2;
    mesh(geo.sphereLow, snowMat, staticRoot, { pos: [x, 0, z], scale: [r * 2, 0.25, r * 1.6] });
  }

  // ---------- 건물 ----------
  const facadeSets = Array.from({ length: 5 }, (_, i) => facadeTextureSet(rand, i));
  const shopTexes = Array.from({ length: 3 }, () => shopfrontTexture(rand));
  const wallMat = lambert(0x2c2a33);
  const roofMat = lambert(0x1b1c24);
  let shopIndex = 0;

  /**
   * @param cx,cz 건물 중심  @param sx,sz 크기(x, z)  @param h 높이
   * @param face  'px'|'nx'|'pz'|'nz' 골목 쪽을 바라보는 면
   */
  function building(cx, cz, sx, sz, h, face, variant, withShop = true) {
    const set = facadeSets[variant % facadeSets.length];
    const faceWidth = face === 'px' || face === 'nx' ? sz : sx;
    const map = set.map.clone();
    const em = set.emissive.clone();
    for (const t of [map, em]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(faceWidth / 8, h / 16);
      t.offset.set(Math.floor(rand() * 4) / 4, 0);
      t.needsUpdate = true;
    }
    const facadeMat = new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: em, emissiveIntensity: 0.9 });
    // 몸체(병합 가능한 공용 재질) + 골목 쪽 정면 판(건물별 텍스처)으로 나눠 드로우콜을 줄인다.
    mesh(geo.box, wallMat, staticRoot, { pos: [cx, h / 2, cz], scale: [sx, h, sz] });
    mesh(geo.box, roofMat, staticRoot, { pos: [cx, h + 0.15, cz], scale: [sx + 0.2, 0.3, sz + 0.2] });
    const normal = { px: [1, 0], nx: [-1, 0], pz: [0, 1], nz: [0, -1] }[face];
    const rotY = { px: Math.PI / 2, nx: -Math.PI / 2, pz: 0, nz: Math.PI }[face];
    const facade = mesh(geo.plane, facadeMat, staticRoot, {
      pos: [cx + normal[0] * (sx / 2 + 0.01), h / 2, cz + normal[1] * (sz / 2 + 0.01)],
      scale: [faceWidth, h, 1],
      rot: [0, rotY, 0]
    });
    facade.userData.dynamic = true;

    if (!withShop) return;
    // 1층 가게 (유리창 + 네온 간판)
    const fx = cx + normal[0] * (sx / 2 + 0.02);
    const fz = cz + normal[1] * (sz / 2 + 0.02);
    const shopW = Math.min(5.6, faceWidth - 1.2);
    const shopMat = basic(0xffffff, { map: shopTexes[shopIndex % shopTexes.length] });
    mesh(geo.plane, shopMat, staticRoot, { pos: [fx, 1.25, fz], scale: [shopW, 2.3, 1], rot: [0, rotY, 0] });
    // 문틀 / 처마
    mesh(geo.box, lambert(0x2a1d18), staticRoot, {
      pos: [fx + normal[0] * 0.25, 2.55, fz + normal[1] * 0.25],
      scale: normal[0] !== 0 ? [0.5, 0.12, shopW + 0.4] : [shopW + 0.4, 0.12, 0.5]
    });
    const name = SHOP_NAMES[shopIndex % SHOP_NAMES.length];
    const color = NEON_COLORS[shopIndex % NEON_COLORS.length];
    const signMat = new THREE.MeshBasicMaterial({ map: neonTexture(name, color), transparent: true });
    const sign = mesh(geo.plane, signMat, staticRoot, {
      pos: [fx + normal[0] * 0.06, 3.35, fz + normal[1] * 0.06],
      scale: [Math.min(4.4, shopW), 1.05, 1],
      rot: [0, rotY, 0]
    });
    sign.userData.dynamic = true;
    if (shopIndex % 5 === 2) animated.flicker.push(signMat);
    // 세로 돌출 간판 (골목 방향으로 보이도록)
    if (shopIndex % 2 === 0 && (face === 'px' || face === 'nx')) {
      const vColor = NEON_COLORS[(shopIndex + 3) % NEON_COLORS.length];
      const vMat = new THREE.MeshBasicMaterial({ map: neonTexture(name, vColor, true), transparent: true, side: THREE.DoubleSide });
      const v = mesh(geo.plane, vMat, staticRoot, {
        pos: [cx + normal[0] * (sx / 2 + 0.55), 5.6, cz + (rand() - 0.5) * 3],
        scale: [0.75, 3, 1]
      });
      v.userData.dynamic = true;
    }
    shopIndex++;
  }

  // 골목 양쪽 건물
  for (let i = 0; i < 9; i++) {
    const cz = 22.3 - i * 7.4;
    building(-11.5, cz, 7.8, 7.2, 7 + Math.floor(rand() * 9), 'px', i);
    building(11.5, cz, 7.8, 7.2, 7 + Math.floor(rand() * 9), 'nx', i + 2);
  }
  // 광장 건물
  for (const [i, x] of [-10, 0, 10].entries()) building(x, -62.5, 9.6, 7, 9 + Math.floor(rand() * 8), 'pz', i + 1);
  for (const sx of [-1, 1]) {
    building(sx * 18.5, -45, 7, 8.6, 8 + Math.floor(rand() * 6), sx < 0 ? 'px' : 'nx', 3);
    building(sx * 18.5, -54, 7, 8.6, 8 + Math.floor(rand() * 6), sx < 0 ? 'px' : 'nx', 4);
  }
  // 입구 건너편 (큰길 너머)
  for (let i = 0; i < 6; i++) building(-25 + i * 10, 42, 9.4, 7, 10 + Math.floor(rand() * 12), 'nz', i, i % 2 === 0);

  // ---------- 입구 아치 ----------
  const archMat = lambert(0x6b1e1a, { emissive: 0x220806 });
  mesh(geo.box, archMat, staticRoot, { pos: [-6.6, 2.8, 24.5], scale: [0.5, 5.6, 0.5] });
  mesh(geo.box, archMat, staticRoot, { pos: [6.6, 2.8, 24.5], scale: [0.5, 5.6, 0.5] });
  mesh(geo.box, archMat, staticRoot, { pos: [0, 5.7, 24.5], scale: [14, 0.7, 0.6] });
  addCollider(-6.9, -6.3, 24.2, 24.8);
  addCollider(6.3, 6.9, 24.2, 24.8);
  for (const [dz, ry] of [[-0.32, Math.PI], [0.32, 0]]) {
    const m = new THREE.MeshBasicMaterial({ map: neonTexture('종로 야장 거리', '#ffb347'), transparent: true });
    const s = mesh(geo.plane, m, staticRoot, { pos: [0, 5.7, 24.5 + dz], scale: [6.5, 1.6, 1], rot: [0, ry, 0] });
    s.userData.dynamic = true;
  }

  // ---------- 홍등 (빨간 등) ----------
  const lanternMat = basic(0xff3b2f);
  const capMat = lambert(0xd9a440, { emissive: 0x3a2808 });
  function lantern(x, y, z) {
    mesh(geo.sphere, lanternMat, staticRoot, { pos: [x, y, z], scale: [0.5, 0.62, 0.5] });
    mesh(geo.cylLow, capMat, staticRoot, { pos: [x, y + 0.33, z], scale: [0.24, 0.06, 0.24] });
    mesh(geo.cylLow, capMat, staticRoot, { pos: [x, y - 0.33, z], scale: [0.24, 0.06, 0.24] });
    mesh(geo.cylLow, lambert(0x222222), staticRoot, { pos: [x, y + 0.55, z], scale: [0.02, 0.4, 0.02] });
    animated.glows.push(glow(scene, [x, y, z], 0xff5a3c, 1.5));
  }
  for (const x of [-5, -3, -1, 1, 3, 5]) lantern(x, 4.75, 24.5);

  // ---------- 가로등 ----------
  const poleMat = lambert(0x2b2f36);
  const bulbMat = basic(0xffd9a0);
  const lampDefs = [
    [-6.6, 18], [6.6, 16.5], [-6.6, 6], [6.6, 2], [-6.6, -8], [6.6, -21], [-6.6, -19], [6.6, -34], [-6.6, -36],
    [-12, -42.5], [12, -42.5], [-12, -56], [12, -56]
  ];
  const realLights = high ? new Set([0, 4, 7, 10, 11]) : new Set([4]);
  lampDefs.forEach(([x, z], i) => {
    const dir = x < 0 ? 1 : -1;
    mesh(geo.cyl, poleMat, staticRoot, { pos: [x, 2.1, z], scale: [0.14, 4.2, 0.14] });
    mesh(geo.box, poleMat, staticRoot, { pos: [x + dir * 0.45, 4.2, z], scale: [0.9, 0.08, 0.08] });
    mesh(geo.cone, lambert(0x1c1f25), staticRoot, { pos: [x + dir * 0.85, 4.12, z], scale: [0.55, 0.3, 0.55] });
    mesh(geo.sphereLow, bulbMat, staticRoot, { pos: [x + dir * 0.85, 3.92, z], scale: [0.26, 0.26, 0.26] });
    animated.glows.push(glow(scene, [x + dir * 0.85, 3.9, z], 0xffc070, 2.6));
    if (realLights.has(i)) {
      const l = new THREE.PointLight(0xffc27a, 22, 14, 2);
      l.position.set(x + dir * 0.85, 3.7, z);
      scene.add(l);
    }
    addCollider(x - 0.2, x + 0.2, z - 0.2, z + 0.2);
  });

  // ---------- 포장마차 ----------
  const steamTex = radialTexture('rgba(255,255,255,0.7)', 'rgba(255,255,255,0)');
  const steelMat = lambert(0xb8bcc4);
  const darkSteel = lambert(0x60646c);
  const stoolMats = [lambert(0xd62f2f), lambert(0x2f6fd6)];

  function toWorld(group, x, y, z) {
    return new THREE.Vector3(x, y, z).applyMatrix4(group.matrixWorld);
  }

  function localBox(group, minX, maxX, minZ, maxZ) {
    const pts = [
      toWorld(group, minX, 0, minZ),
      toWorld(group, maxX, 0, minZ),
      toWorld(group, minX, 0, maxZ),
      toWorld(group, maxX, 0, maxZ)
    ];
    addCollider(
      Math.min(...pts.map((p) => p.x)),
      Math.max(...pts.map((p) => p.x)),
      Math.min(...pts.map((p) => p.z)),
      Math.max(...pts.map((p) => p.z))
    );
  }

  function steamEmitter(pos) {
    const parts = [];
    for (let i = 0; i < (high ? 3 : 2); i++) {
      const m = new THREE.SpriteMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: 0 });
      const s = new THREE.Sprite(m);
      s.position.copy(pos);
      scene.add(s);
      parts.push({ sprite: s, phase: i / 3 });
    }
    animated.steam.push({ base: pos.clone(), parts });
  }

  function foodMesh(type, parent) {
    const g = new THREE.Group();
    switch (type) {
      case 'tteokbokki':
        mesh(geo.cyl, darkSteel, g, { pos: [0, 0.04, 0], scale: [0.7, 0.08, 0.7] });
        mesh(geo.cyl, lambert(0xe8381f, { emissive: 0x3a0a04 }), g, { pos: [0, 0.085, 0], scale: [0.62, 0.02, 0.62] });
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          mesh(geo.cylLow, lambert(0xffe6d0), g, { pos: [Math.cos(a) * 0.18, 0.11, Math.sin(a) * 0.18], scale: [0.05, 0.14, 0.05], rot: [Math.PI / 2, a, 0] });
        }
        break;
      case 'odeng':
        mesh(geo.box, steelMat, g, { pos: [0, 0.1, 0], scale: [0.62, 0.2, 0.34] });
        mesh(geo.box, lambert(0xc9a46a), g, { pos: [0, 0.2, 0], scale: [0.56, 0.01, 0.28] });
        for (let i = 0; i < 6; i++) {
          const x = -0.22 + i * 0.09;
          mesh(geo.cylLow, lambert(0xe0c08a), g, { pos: [x, 0.33, 0], scale: [0.012, 0.32, 0.012] });
          mesh(geo.box, lambert(0xd9a35f), g, { pos: [x, 0.3, 0], scale: [0.06, 0.16, 0.03] });
        }
        break;
      case 'sundae':
        mesh(geo.cyl, lambert(0xf2f2f2), g, { pos: [0, 0.02, 0], scale: [0.5, 0.03, 0.5] });
        for (let i = 0; i < 6; i++) {
          mesh(geo.cylLow, lambert(0x3a1f2e), g, { pos: [-0.15 + i * 0.06, 0.06, 0], scale: [0.07, 0.04, 0.07], rot: [0, 0, Math.PI / 2] });
        }
        break;
      case 'skewer':
        for (let i = 0; i < 4; i++) {
          const x = -0.18 + i * 0.12;
          mesh(geo.cylLow, lambert(0xe0c08a), g, { pos: [x, 0.05, 0], scale: [0.012, 0.5, 0.012], rot: [Math.PI / 2, 0, 0] });
          for (let k = 0; k < 3; k++) mesh(geo.box, lambert(0xa5521f, { emissive: 0x2a0d02 }), g, { pos: [x, 0.05, -0.1 + k * 0.1], scale: [0.07, 0.07, 0.07] });
        }
        break;
      case 'soju':
        for (let i = 0; i < 3; i++) {
          const x = -0.14 + i * 0.14;
          mesh(geo.cyl, lambert(0x2f9e4f, { emissive: 0x0a2a12, transparent: true, opacity: 0.9 }), g, { pos: [x, 0.11, 0], scale: [0.09, 0.22, 0.09] });
          mesh(geo.cyl, lambert(0x2f9e4f), g, { pos: [x, 0.26, 0], scale: [0.035, 0.08, 0.035] });
        }
        break;
      case 'beer':
        for (let i = 0; i < 2; i++) {
          mesh(geo.cyl, lambert(0xf2a823, { emissive: 0x3a2404, transparent: true, opacity: 0.92 }), g, { pos: [-0.08 + i * 0.16, 0.1, 0], scale: [0.12, 0.2, 0.12] });
          mesh(geo.cyl, lambert(0xffffff), g, { pos: [-0.08 + i * 0.16, 0.215, 0], scale: [0.12, 0.03, 0.12] });
        }
        break;
      case 'pajeon':
        mesh(geo.cyl, lambert(0xf2f2f2), g, { pos: [0, 0.02, 0], scale: [0.56, 0.03, 0.56] });
        mesh(geo.cyl, lambert(0xd39a3c, { emissive: 0x2a1604 }), g, { pos: [0, 0.05, 0], scale: [0.48, 0.03, 0.48] });
        for (let i = 0; i < 6; i++) mesh(geo.box, lambert(0x4a9a3a), g, { pos: [(rand() - 0.5) * 0.3, 0.07, (rand() - 0.5) * 0.3], scale: [0.18, 0.01, 0.02], rot: [0, rand() * 3, 0] });
        break;
      case 'bungeoppang':
        for (let i = 0; i < 4; i++) mesh(geo.sphereLow, lambert(0xc98a3a, { emissive: 0x2a1404 }), g, { pos: [-0.2 + i * 0.13, 0.05, 0], scale: [0.11, 0.05, 0.2] });
        break;
      case 'hotteok':
        for (let i = 0; i < 3; i++) mesh(geo.cyl, lambert(0xb8742c, { emissive: 0x2a1404 }), g, { pos: [-0.16 + i * 0.16, 0.03, 0], scale: [0.14, 0.04, 0.14] });
        break;
      case 'nogari':
        mesh(geo.cyl, lambert(0xf2f2f2), g, { pos: [0, 0.02, 0], scale: [0.5, 0.03, 0.5] });
        for (let i = 0; i < 5; i++) {
          mesh(geo.box, lambert(0xc8a070, { emissive: 0x201408 }), g, { pos: [-0.12 + i * 0.06, 0.05, 0], scale: [0.04, 0.03, 0.3], rot: [0, (i - 2) * 0.15, 0] });
        }
        mesh(geo.cyl, lambert(0xfff3b0), g, { pos: [0.16, 0.05, 0.12], scale: [0.1, 0.04, 0.1] });
        break;
      default:
        mesh(geo.box, lambert(0xffffff), g, { scale: [0.2, 0.2, 0.2] });
    }
    parent.add(g);
    return g;
  }

  function addTable(group, idPrefix, x, z, kind) {
    // kind: 'steel' (포장마차 원형 스텐 테이블) / 'plastic' (야외 플라스틱 테이블)
    if (kind === 'steel') {
      mesh(geo.cyl, steelMat, group, { pos: [x, 0.72, z], scale: [1.0, 0.05, 1.0] });
      mesh(geo.cylLow, darkSteel, group, { pos: [x, 0.36, z], scale: [0.08, 0.72, 0.08] });
      mesh(geo.cylLow, darkSteel, group, { pos: [x, 0.02, z], scale: [0.5, 0.04, 0.5] });
    } else {
      const topMat = lambert(0xf0f0f0);
      mesh(geo.box, topMat, group, { pos: [x, 0.72, z], scale: [0.95, 0.05, 0.95] });
      for (const [dx, dz] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) {
        mesh(geo.box, topMat, group, { pos: [x + dx, 0.36, z + dz], scale: [0.06, 0.72, 0.06] });
      }
      // 노가리 접시 + 맥주병
      mesh(geo.cyl, lambert(0xffffff), group, { pos: [x, 0.76, z], scale: [0.3, 0.02, 0.3] });
      mesh(geo.box, lambert(0xc8a070), group, { pos: [x, 0.78, z], scale: [0.18, 0.02, 0.04] });
      mesh(geo.cyl, lambert(0x6b3a12, { transparent: true, opacity: 0.9 }), group, { pos: [x + 0.25, 0.86, z - 0.2], scale: [0.08, 0.24, 0.08] });
    }
    const offsets = [[-0.88, 0], [0.88, 0], [0, -0.88], [0, 0.88]];
    offsets.forEach(([dx, dz], k) => {
      const sx = x + dx;
      const sz = z + dz;
      const m = stoolMats[(k + (kind === 'steel' ? 0 : 1)) % 2];
      mesh(geo.cyl, m, group, { pos: [sx, 0.22, sz], scale: [0.36, 0.44, 0.36] });
      mesh(geo.cyl, m, group, { pos: [sx, 0.45, sz], scale: [0.4, 0.03, 0.4] });
      const wp = toWorld(group, sx, 0, sz);
      const tc = toWorld(group, x, 0, z);
      seats.push({
        id: `seat-${idPrefix}-${k}`,
        kind: 'seat',
        label: `${m === stoolMats[0] ? '빨간' : '파란'} 플라스틱 의자`,
        position: wp,
        sitY: 0.47,
        yaw: Math.atan2(tc.x - wp.x, tc.z - wp.z),
        table: tc
      });
    });
    localBox(group, x - 0.52, x + 0.52, z - 0.52, z + 0.52);
  }

  for (const def of STALLS) {
    const group = new THREE.Group();
    group.position.set(def.side * 4.7, 0, def.z);
    // 로컬 +z 가 골목 중앙을 향하도록 회전
    group.rotation.y = def.side > 0 ? -Math.PI / 2 : Math.PI / 2;
    staticRoot.add(group);
    group.updateMatrixWorld(true);

    const W = 5;
    const D = 4.4;
    const H = 2.6;
    const tarp = lambert(def.color, { emissive: def.color, emissiveIntensity: 0.32, side: THREE.DoubleSide, transparent: true, opacity: 1 });
    const tarpWall = lambert(def.color, {
      emissive: def.color,
      emissiveIntensity: 0.38,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.82
    });
    for (const m of [tarp, tarpWall]) {
      if (!tentMats.includes(m)) {
        m.userData.baseOpacity = m.opacity;
        tentMats.push(m);
      }
    }
    // 기둥
    for (const [px, pz] of [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2]]) {
      mesh(geo.cylLow, steelMat, group, { pos: [px, H / 2, pz], scale: [0.07, H, 0.07] });
    }
    // 지붕 (양쪽 경사)
    const rise = 0.7;
    const halfD = D / 2 + 0.15;
    const slope = Math.hypot(halfD, rise);
    const a = Math.atan2(rise, halfD);
    mesh(geo.plane, tarp, group, { pos: [0, H + rise / 2, halfD / 2], scale: [W + 0.3, slope, 1], rot: [-Math.PI / 2 + a, 0, 0] });
    mesh(geo.plane, tarp, group, { pos: [0, H + rise / 2, -halfD / 2], scale: [W + 0.3, slope, 1], rot: [Math.PI / 2 - a, 0, 0] });
    // 지붕 삼각 박공
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-halfD, 0, 0, halfD, 0, 0, 0, rise, 0], 3));
    tri.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
    tri.setIndex([0, 1, 2]);
    for (const sx of [-1, 1]) {
      const t = new THREE.Mesh(tri, tarp);
      t.position.set((sx * (W + 0.3)) / 2, H, 0);
      t.rotation.y = Math.PI / 2;
      group.add(t);
    }
    // 옆면 / 뒷면 비닐 천막
    for (const sx of [-1, 1]) {
      mesh(geo.plane, tarpWall, group, { pos: [(sx * W) / 2, H / 2, 0], scale: [D, H, 1], rot: [0, Math.PI / 2, 0] });
    }
    mesh(geo.plane, tarpWall, group, { pos: [0, H / 2, -D / 2], scale: [W, H, 1] });
    // 앞쪽 간판 띠
    const bMat = new THREE.MeshBasicMaterial({ map: bannerTexture(def.name, '#b5201a', '#ffe08a'), side: THREE.DoubleSide });
    const banner = mesh(geo.plane, bMat, group, { pos: [0, H - 0.25, D / 2 + 0.01], scale: [W, 0.5, 1] });
    banner.userData.dynamic = true;
    // 비닐 문 말아 올린 부분
    mesh(geo.cylLow, tarpWall, group, { pos: [-W / 2 + 0.6, H - 0.55, D / 2], scale: [0.18, 1.2, 0.18], rot: [0, 0, Math.PI / 2] });
    mesh(geo.cylLow, tarpWall, group, { pos: [W / 2 - 0.6, H - 0.55, D / 2], scale: [0.18, 1.2, 0.18], rot: [0, 0, Math.PI / 2] });

    // 음식 진열대 (카운터)
    mesh(geo.box, steelMat, group, { pos: [0, 0.45, -D / 2 + 0.5], scale: [W - 0.8, 0.9, 0.7] });
    mesh(geo.box, lambert(0x8a5a3a), group, { pos: [0, 0.92, -D / 2 + 0.5], scale: [W - 0.7, 0.04, 0.8] });
    // 진열 유리
    mesh(geo.plane, lambert(0xaad8ff, { transparent: true, opacity: 0.18, side: THREE.DoubleSide }), group, {
      pos: [0, 1.15, -D / 2 + 0.92],
      scale: [W - 0.9, 0.42, 1]
    });
    {
      const c1 = toWorld(group, -W / 2 - 0.2, 0, -D / 2 - 0.2);
      const c2 = toWorld(group, W / 2 + 0.2, 0, D / 2 + 0.2);
      tentBoxes.push({
        minX: Math.min(c1.x, c2.x),
        maxX: Math.max(c1.x, c2.x),
        minZ: Math.min(c1.z, c2.z),
        maxZ: Math.max(c1.z, c2.z),
        maxY: H + rise + 0.2
      });
    }
    localBox(group, -W / 2 + 0.3, W / 2 - 0.3, -D / 2 + 0.1, -D / 2 + 0.95);
    localBox(group, -W / 2 - 0.1, -W / 2 + 0.1, -D / 2, D / 2);
    localBox(group, W / 2 - 0.1, W / 2 + 0.1, -D / 2, D / 2);

    // 전구 + 조명
    mesh(geo.sphereLow, bulbMat, group, { pos: [0, H - 0.1, 0.4], scale: [0.2, 0.26, 0.2] });
    const light = new THREE.PointLight(0xffa04a, high ? 26 : 22, 11, 2);
    light.position.copy(toWorld(group, 0, H - 0.3, 0.3));
    scene.add(light);
    animated.glows.push(glow(scene, toWorld(group, 0, H - 0.1, 0.4).toArray(), 0xffb060, 1.8));
    // 앞쪽 홍등
    const l1 = toWorld(group, -W / 2 + 0.2, H - 0.2, D / 2 + 0.3);
    const l2 = toWorld(group, W / 2 - 0.2, H - 0.2, D / 2 + 0.3);
    lantern(l1.x, l1.y, l1.z);
    lantern(l2.x, l2.y, l2.z);

    // 음식
    def.display.forEach((type, k) => {
      const fx = -1.45 + k * 1.45;
      const fz = -D / 2 + 0.5;
      const fg = foodMesh(type, group);
      mergeChildren(fg);
      fg.position.set(fx, 0.94, fz);
      fg.userData.dynamic = true;
      const wp = toWorld(group, fx, 0.94, fz);
      const info = FOOD_INFO[type];
      const food = { id: `${def.id}-${type}`, kind: 'food', type, name: info.name, line: info.line, position: wp, mesh: fg, stallId: def.id };
      foods.push(food);
      animated.bounce.push(food);
      if (info.hot) steamEmitter(wp.clone().add(new THREE.Vector3(0, 0.3, 0)));
    });

    // 테이블 + 의자
    addTable(group, def.id, 0, 0.75, 'steel');

    stalls.push({
      id: def.id,
      kind: 'stall',
      name: def.name,
      desc: def.desc,
      menu: def.menu.map((id) => [MENU[id].name, formatWon(MENU[id].price)]),
      position: toWorld(group, 0, 0, D / 2 + 0.2),
      center: toWorld(group, 0, 0, 0)
    });
  }

  // ---------- 야외 야장 테이블 + 난로 ----------
  for (const t of OUTDOOR_TABLES) {
    const group = new THREE.Group();
    staticRoot.add(group);
    group.updateMatrixWorld(true);
    addTable(group, t.id, t.x, t.z, 'plastic');
    // 난로
    const hx = t.x * 0.42;
    const hz = t.z + 1.5;
    mesh(geo.cyl, lambert(0x3a3d44), staticRoot, { pos: [hx, 0.5, hz], scale: [0.4, 1, 0.4] });
    mesh(geo.cyl, basic(0xff6a1a), staticRoot, { pos: [hx, 1.05, hz], scale: [0.34, 0.12, 0.34] });
    animated.glows.push(glow(scene, [hx, 1.1, hz], 0xff7a2a, 1.6));
    addCollider(hx - 0.25, hx + 0.25, hz - 0.25, hz + 0.25);
  }

  // ---------- 광장: 크리스마스 트리 / 눈사람 / 선물 ----------
  const treeGroup = new THREE.Group();
  treeGroup.position.set(0, 0, -50);
  staticRoot.add(treeGroup);
  mesh(geo.cyl, lambert(0x4a2e1a), treeGroup, { pos: [0, 0.6, 0], scale: [0.5, 1.2, 0.5] });
  const treeMat = lambert(0x1f5c35, { emissive: 0x05180c });
  [[3.6, 2.2, 1.8], [3.0, 2.0, 3.2], [2.3, 1.8, 4.5], [1.5, 1.6, 5.7]].forEach(([r, h, y]) => {
    mesh(geo.cone, treeMat, treeGroup, { pos: [0, y, 0], scale: [r, h, r] });
  });
  mesh(geo.sphereLow, basic(0xffe066), treeGroup, { pos: [0, 6.75, 0], scale: [0.5, 0.5, 0.5] });
  animated.glows.push(glow(scene, [0, 6.75, -50], 0xffe066, 3.2));
  if (high) {
    const tl = new THREE.PointLight(0xffe0a0, 18, 14, 2);
    tl.position.set(0, 4.5, -47.5);
    scene.add(tl);
  }
  addCollider(-1.6, 1.6, -51.6, -48.4);
  // 선물 상자
  [[1.8, 0.9, 0xd63a3a], [-1.9, 1.2, 0x3a7ad6], [0.6, 2.0, 0xe0c040], [-0.9, -2.0, 0x40b070]].forEach(([dx, dz, c]) => {
    mesh(geo.box, lambert(c), staticRoot, { pos: [dx, 0.25, -50 + dz], scale: [0.5, 0.5, 0.5], rot: [0, dx, 0] });
    mesh(geo.box, lambert(0xffffff), staticRoot, { pos: [dx, 0.25, -50 + dz], scale: [0.52, 0.52, 0.1], rot: [0, dx, 0] });
  });
  // 눈사람
  const snowman = new THREE.Group();
  snowman.position.set(SNOWMAN.x, 0, SNOWMAN.z);
  staticRoot.add(snowman);
  mesh(geo.sphere, snowMat, snowman, { pos: [0, 0.55, 0], scale: [1.1, 1.1, 1.1] });
  mesh(geo.sphere, snowMat, snowman, { pos: [0, 1.35, 0], scale: [0.75, 0.75, 0.75] });
  mesh(geo.cone, lambert(0xff8a2a), snowman, { pos: [0, 1.38, 0.42], scale: [0.1, 0.3, 0.1], rot: [Math.PI / 2, 0, 0] });
  mesh(geo.cyl, lambert(0x151515), snowman, { pos: [0, 1.82, 0], scale: [0.5, 0.4, 0.5] });
  mesh(geo.cyl, lambert(0x151515), snowman, { pos: [0, 1.64, 0], scale: [0.75, 0.04, 0.75] });
  mesh(geo.box, lambert(0xc0282a), snowman, { pos: [0, 1.05, 0], scale: [0.7, 0.12, 0.7] });
  addCollider(SNOWMAN.x - 0.6, SNOWMAN.x + 0.6, SNOWMAN.z - 0.6, SNOWMAN.z + 0.6);

  // ---------- 노래자랑 무대 ----------
  const stageBeams = [];
  const stageFloorMat = new THREE.MeshBasicMaterial({ color: 0x3a1f6a });
  {
    const { x, z, w, d } = STAGE;
    const floor = mesh(geo.box, stageFloorMat, staticRoot, { pos: [x, 0.03, z], scale: [w, 0.06, d] });
    floor.userData.dynamic = true;
    mesh(geo.box, lambert(0xffd84f, { emissive: 0x4a3a08 }), staticRoot, { pos: [x, 0.07, z + d / 2], scale: [w, 0.04, 0.08] });
    // 뒷벽 + 간판
    mesh(geo.box, lambert(0x1a1428), staticRoot, { pos: [x, 1.8, z - d / 2 - 0.15], scale: [w + 0.6, 3.6, 0.2] });
    const sm = new THREE.MeshBasicMaterial({ map: neonTexture('종로 노래자랑', '#ff4fa3'), transparent: true });
    const sign = mesh(geo.plane, sm, staticRoot, { pos: [x, 3.0, z - d / 2 - 0.04], scale: [3.8, 0.95, 1] });
    sign.userData.dynamic = true;
    animated.flicker.push(sm);
    addCollider(x - w / 2 - 0.3, x + w / 2 + 0.3, z - d / 2 - 0.3, z - d / 2);
    // 스피커
    for (const sx of [-1, 1]) {
      mesh(geo.box, lambert(0x111111), staticRoot, { pos: [x + sx * (w / 2 + 0.1), 0.6, z - d / 2 + 0.4], scale: [0.6, 1.2, 0.5] });
      mesh(geo.cyl, lambert(0x444444), staticRoot, { pos: [x + sx * (w / 2 + 0.1), 0.75, z - d / 2 + 0.66], scale: [0.36, 0.02, 0.36], rot: [Math.PI / 2, 0, 0] });
      addCollider(x + sx * (w / 2 + 0.1) - 0.3, x + sx * (w / 2 + 0.1) + 0.3, z - d / 2 + 0.15, z - d / 2 + 0.65);
    }
    // 마이크 스탠드
    mesh(geo.cylLow, lambert(0x888888), staticRoot, { pos: [x, 0.75, z + 0.4], scale: [0.03, 1.5, 0.03] });
    mesh(geo.sphereLow, lambert(0x222222), staticRoot, { pos: [x, 1.52, z + 0.4], scale: [0.1, 0.12, 0.1] });
    // 조명 트러스 + 조명 빔 (노래 중에만 켜짐)
    mesh(geo.box, lambert(0x333333), staticRoot, { pos: [x, 4.2, z], scale: [w + 0.6, 0.12, 0.12] });
    for (const sx of [-1, 1]) mesh(geo.box, lambert(0x333333), staticRoot, { pos: [x + sx * (w / 2 + 0.3), 2.1, z], scale: [0.12, 4.2, 0.12] });
    const beamGeo = new THREE.ConeGeometry(0.9, 4, 16, 1, true);
    beamGeo.translate(0, -2, 0);
    [0xff4fa3, 0x4fe3ff, 0xffd84f].forEach((c, i) => {
      const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const beam = new THREE.Mesh(beamGeo, m);
      beam.position.set(x + (i - 1) * 1.6, 4.15, z);
      beam.visible = false;
      scene.add(beam);
      stageBeams.push({ mesh: beam, phase: i * 2.1 });
    });
  }
  const stageInfo = { kind: 'stage', name: '노래자랑 무대', position: new THREE.Vector3(STAGE.x, 0, STAGE.z), active: false };
  function setStageActive(on) {
    stageInfo.active = on;
    for (const b of stageBeams) b.mesh.visible = on;
    stageFloorMat.color.set(on ? 0x8a3cff : 0x3a1f6a);
  }

  // ---------- 폭죽 상자 ----------
  {
    const { x, z } = FIREWORK_BOX;
    mesh(geo.box, lambert(0xc0282a), staticRoot, { pos: [x, 0.35, z], scale: [0.9, 0.7, 0.6] });
    for (let i = 0; i < 5; i++) {
      mesh(geo.cylLow, lambert([0xffd84f, 0x4fe3ff, 0xff4fa3][i % 3]), staticRoot, { pos: [x - 0.3 + i * 0.15, 0.95, z], scale: [0.07, 0.5, 0.07] });
    }
    const fm = new THREE.MeshBasicMaterial({ map: neonTexture('폭죽', '#ffd84f'), transparent: true, side: THREE.DoubleSide });
    const fs = mesh(geo.plane, fm, staticRoot, { pos: [x, 1.55, z], scale: [1.1, 0.3, 1] });
    fs.userData.dynamic = true;
    addCollider(x - 0.5, x + 0.5, z - 0.35, z + 0.35);
  }
  const fireworkInfo = { kind: 'fireworks', name: '폭죽 상자', position: new THREE.Vector3(FIREWORK_BOX.x, 0, FIREWORK_BOX.z + 0.6) };

  // ---------- 포차 다트판 (광장 오른쪽 벽) ----------
  {
    const c = makeCanvas(256, 256);
    const g = c.getContext('2d');
    const rings = [
      [128, '#1b5e20'],
      [90, '#f5f0e6'],
      [58, '#c62828'],
      [32, '#f5f0e6'],
      [10, '#c62828']
    ];
    for (const [r, col] of rings) {
      g.beginPath();
      g.arc(128, 128, r, 0, Math.PI * 2);
      g.fillStyle = col;
      g.fill();
    }
    const boardMat = new THREE.MeshBasicMaterial({ map: canvasTexture(c), transparent: true });
    const board = mesh(geo.plane, boardMat, staticRoot, { pos: [DARTBOARD.x - 0.06, DARTBOARD.y, DARTBOARD.z], scale: [1.1, 1.1, 1], rot: [0, -Math.PI / 2, 0] });
    board.userData.dynamic = true;
    mesh(geo.box, lambert(0x3a2a1a), staticRoot, { pos: [DARTBOARD.x - 0.03, DARTBOARD.y, DARTBOARD.z], scale: [0.04, 1.3, 1.3] });
    const dm = new THREE.MeshBasicMaterial({ map: neonTexture('포차 다트 한 판!', '#6dff8a'), transparent: true });
    const ds = mesh(geo.plane, dm, staticRoot, { pos: [DARTBOARD.x - 0.07, DARTBOARD.y + 1.0, DARTBOARD.z], scale: [2.2, 0.55, 1], rot: [0, -Math.PI / 2, 0] });
    ds.userData.dynamic = true;
    // 던지는 선
    mesh(geo.plane, basic(0xffd84f), staticRoot, { pos: [DARTBOARD.throwAt.x - 0.6, 0.02, DARTBOARD.z], scale: [0.08, 1.6, 1], rot: [-Math.PI / 2, 0, 0] });
  }
  const dartInfo = { kind: 'darts', name: '포차 다트', position: new THREE.Vector3(DARTBOARD.throwAt.x, 0, DARTBOARD.throwAt.z) };

  // ---------- 광장 ATM ----------
  const atmInfo = { kind: 'atm', name: 'ATM', position: new THREE.Vector3(ATM.use.x, 0, ATM.use.z) };
  {
    const g = new THREE.Group();
    g.position.set(ATM.x, 0, ATM.z);
    g.rotation.y = Math.PI / 2; // +x(광장 쪽)을 바라봄
    staticRoot.add(g);
    mesh(geo.box, lambert(0x2b5fb3), g, { pos: [0, 1.1, 0], scale: [1.1, 2.2, 0.8] });
    mesh(geo.box, lambert(0x1a1a22), g, { pos: [0, 1.35, 0.41], scale: [0.7, 0.45, 0.02] });
    mesh(geo.box, lambert(0xcfd6e0), g, { pos: [0, 0.95, 0.45], scale: [0.7, 0.08, 0.12] });
    const sm = new THREE.MeshBasicMaterial({ map: neonTexture('ATM 현금인출', '#4fe3ff'), transparent: true });
    const sign = mesh(geo.plane, sm, g, { pos: [0, 2.45, 0.41], scale: [1.4, 0.36, 1] });
    sign.userData.dynamic = true;
    const scr = new THREE.MeshBasicMaterial({ color: 0x55c8ff });
    const screen = mesh(geo.plane, scr, g, { pos: [0, 1.35, 0.43], scale: [0.6, 0.36, 1] });
    screen.userData.dynamic = true;
    addCollider(ATM.x - 0.45, ATM.x + 0.45, ATM.z - 0.6, ATM.z + 0.6);
    animated.glows.push(glow(scene, [ATM.x + 0.5, 2.4, ATM.z], 0x4fe3ff, 1.6));
  }

  // 광장 현수막
  {
    const m = new THREE.MeshBasicMaterial({ map: neonTexture('2026 종로 연말 야장 축제', '#ff4fa3'), transparent: true });
    const s = mesh(geo.plane, m, staticRoot, { pos: [0, 7.5, -58.9], scale: [11, 2.6, 1] });
    s.userData.dynamic = true;
    animated.flicker.push(m);
  }

  // ---------- 줄 조명 (연말 장식) ----------
  const bulbPositions = [];
  const wirePoints = [];
  function strand(a, b, sag, n) {
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = a.clone().lerp(b, t);
      p.y -= Math.sin(Math.PI * t) * sag;
      if (prev) wirePoints.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
      prev = p;
      bulbPositions.push(p.clone().setY(p.y - 0.07));
    }
  }
  for (let z = 22; z > -38; z -= 4.5) {
    strand(new THREE.Vector3(-7.5, 6.3, z), new THREE.Vector3(7.5, 6.3, z - 2.2), 1.0, high ? 30 : 20);
  }
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2;
    strand(new THREE.Vector3(0, 6.6, -50), new THREE.Vector3(Math.cos(ang) * 13, 5.2, -50 + Math.sin(ang) * 7.5), 0.6, high ? 18 : 12);
  }
  const palette = [0xfff1c4, 0xff4040, 0x40ff70, 0xffc040, 0x60a0ff].map((c) => new THREE.Color(c));
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }), bulbPositions.length);
  const baseColors = [];
  const m4 = new THREE.Matrix4();
  bulbPositions.forEach((p, i) => {
    m4.makeTranslation(p.x, p.y, p.z);
    bulbs.setMatrixAt(i, m4);
    const c = palette[i % palette.length];
    baseColors.push(c);
    bulbs.setColorAt(i, c);
  });
  bulbs.instanceMatrix.needsUpdate = true;
  if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
  scene.add(bulbs);
  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wirePoints, 3));
  scene.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x1a1a1a })));

  // ---------- 하늘: 별 / 달 / 눈 ----------
  {
    const starPos = [];
    for (let i = 0; i < 500; i++) {
      const th = rand() * Math.PI * 2;
      const ph = rand() * Math.PI * 0.42;
      const r = 150;
      starPos.push(Math.cos(th) * Math.sin(ph) * r, Math.cos(ph) * r * 0.6 + 20, Math.sin(th) * Math.sin(ph) * r);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 2, sizeAttenuation: false, fog: false })));
    const moonSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: radialTexture('rgba(255,250,230,1)', 'rgba(255,250,230,0)', 128), fog: false, transparent: true })
    );
    moonSprite.position.set(-40, 70, -110);
    moonSprite.scale.set(22, 22, 1);
    scene.add(moonSprite);
  }

  const snowCount = high ? 1400 : 600;
  const snowPos = new Float32Array(snowCount * 3);
  const snowVel = new Float32Array(snowCount);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (rand() - 0.5) * 40;
    snowPos[i * 3 + 1] = rand() * 14;
    snowPos[i * 3 + 2] = 10 + (rand() - 0.5) * 40;
    snowVel[i] = 0.6 + rand() * 0.9;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(
    snowGeo,
    new THREE.PointsMaterial({
      map: radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 32),
      size: 0.14,
      transparent: true,
      depthWrite: false,
      color: 0xffffff
    })
  );
  snow.frustumCulled = false;
  scene.add(snow);

  // ---------- 정적 메시 병합 (모바일 성능 최적화) ----------
  mergeStatic(staticRoot, scene);

  // ------------------------------------------------------------
  // 충돌 / 이동
  // ------------------------------------------------------------
  function isWalkable(x, z, r) {
    return WALK_RECTS.some((w) => x >= w.minX + r && x <= w.maxX - r && z >= w.minZ + r && z <= w.maxZ - r);
  }

  function pushOut(p, r) {
    for (let iter = 0; iter < 2; iter++) {
      for (const b of colliders) {
        const cx = Math.max(b.minX, Math.min(p.x, b.maxX));
        const cz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
        const dx = p.x - cx;
        const dz = p.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          p.x = cx + (dx / d) * r;
          p.z = cz + (dz / d) * r;
        } else {
          const pen = [
            [p.x - b.minX, () => (p.x = b.minX - r)],
            [b.maxX - p.x, () => (p.x = b.maxX + r)],
            [p.z - b.minZ, () => (p.z = b.minZ - r)],
            [b.maxZ - p.z, () => (p.z = b.maxZ + r)]
          ].sort((a1, a2) => a1[0] - a2[0]);
          pen[0][1]();
        }
      }
    }
  }

  /** from → to 로 이동할 때 벽/물체 충돌을 반영한 최종 위치 */
  function moveWithCollision(from, to, r = 0.35) {
    const p = to.clone();
    pushOut(p, r);
    if (isWalkable(p.x, p.z, r)) return p;
    const px = new THREE.Vector3(p.x, to.y, from.z);
    pushOut(px, r);
    if (isWalkable(px.x, px.z, r)) return px;
    const pz = new THREE.Vector3(from.x, to.y, p.z);
    pushOut(pz, r);
    if (isWalkable(pz.x, pz.z, r)) return pz;
    return from.clone();
  }

  // ------------------------------------------------------------
  // 애니메이션
  // ------------------------------------------------------------
  let twinkleTimer = 0;
  let flickerTimer = 0;
  const tmpColor = new THREE.Color();

  function update(dt, t, focus) {
    // 줄 조명 반짝임
    twinkleTimer += dt;
    if (twinkleTimer > 0.12 && bulbs.instanceColor) {
      twinkleTimer = 0;
      for (let k = 0; k < 24; k++) {
        const i = Math.floor(Math.random() * bulbPositions.length);
        tmpColor.copy(baseColors[i]).multiplyScalar(0.25 + Math.random() * 0.75);
        bulbs.setColorAt(i, tmpColor);
      }
      bulbs.instanceColor.needsUpdate = true;
    }
    // 네온 깜빡임
    flickerTimer += dt;
    if (flickerTimer > 0.08) {
      flickerTimer = 0;
      for (const m of animated.flicker) m.opacity = Math.random() < 0.08 ? 0.25 : 1;
    }
    // 증기
    for (const e of animated.steam) {
      for (const p of e.parts) {
        p.phase = (p.phase + dt * 0.35) % 1;
        p.sprite.position.set(e.base.x + Math.sin(t + p.phase * 6) * 0.08, e.base.y + p.phase * 1.1, e.base.z);
        const s = 0.25 + p.phase * 0.6;
        p.sprite.scale.set(s, s, 1);
        p.sprite.material.opacity = Math.sin(p.phase * Math.PI) * 0.35;
      }
    }
    // 음식 상호작용 통통 튀기
    for (const f of animated.bounce) {
      if (!f.bounceUntil) continue;
      const left = f.bounceUntil - t;
      if (left <= 0) {
        f.mesh.scale.setScalar(1);
        f.mesh.position.y = 0.94;
        f.bounceUntil = 0;
      } else {
        const k = Math.abs(Math.sin(left * 10)) * left;
        f.mesh.scale.setScalar(1 + k * 0.25);
        f.mesh.position.y = 0.94 + k * 0.12;
      }
    }
    // 무대 조명 흔들기
    if (stageInfo.active) {
      for (const b of stageBeams) {
        b.mesh.rotation.z = Math.sin(t * 1.3 + b.phase) * 0.5;
        b.mesh.rotation.x = Math.cos(t * 1.1 + b.phase) * 0.35;
      }
    }
    // 가로등 글로우 은은하게
    const pulse = 0.5 + Math.sin(t * 2) * 0.05;
    for (const g of animated.glows) g.material.opacity = pulse;
    // 눈
    const fx = focus ? focus.x : 0;
    const fz = focus ? focus.z : 10;
    const arr = snowGeo.attributes.position.array;
    for (let i = 0; i < snowCount; i++) {
      const ix = i * 3;
      arr[ix + 1] -= snowVel[i] * dt;
      arr[ix] += Math.sin(t * 0.8 + i) * 0.15 * dt;
      if (arr[ix + 1] < 0) {
        arr[ix + 1] = 14;
      }
      if (arr[ix] - fx > 20) arr[ix] -= 40;
      else if (arr[ix] - fx < -20) arr[ix] += 40;
      if (arr[ix + 2] - fz > 20) arr[ix + 2] -= 40;
      else if (arr[ix + 2] - fz < -20) arr[ix + 2] += 40;
    }
    snowGeo.attributes.position.needsUpdate = true;
  }

  function bounceFood(food, t) {
    food.bounceUntil = t + 0.8;
  }

  /** 테이블 위에 올릴 음식(또는 쟁반 위 음식) 모델 */
  function makeFood(type) {
    const holder = new THREE.Group();
    const g = foodMesh(type, holder);
    holder.remove(g);
    mergeChildren(g);
    return g;
  }

  // 카메라와 캐릭터 사이에 포장마차 천막이 있으면 천막을 반투명하게 만들어 시야 확보
  let tentFaded = false;
  function updateTentFade(target, cam) {
    let blocked = false;
    for (let i = 0; i <= 8 && !blocked; i++) {
      const t = i / 8;
      const x = target.x + (cam.x - target.x) * t;
      const y = target.y + (cam.y - target.y) * t;
      const z = target.z + (cam.z - target.z) * t;
      for (const b of tentBoxes) {
        if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && y < b.maxY) {
          blocked = true;
          break;
        }
      }
    }
    if (blocked === tentFaded) return;
    tentFaded = blocked;
    for (const m of tentMats) {
      m.opacity = blocked ? 0.22 : m.userData.baseOpacity;
      m.depthWrite = !blocked;
    }
  }

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function render() {
    renderer.render(scene, camera);
  }

  return {
    quality,
    renderer,
    scene,
    camera,
    colliders,
    seats,
    foods,
    stalls,
    update,
    render,
    resize,
    moveWithCollision,
    isWalkable,
    bounceFood,
    updateTentFade,
    makeFood,
    atm: atmInfo,
    stage: stageInfo,
    fireworkBox: fireworkInfo,
    dartboard: dartInfo,
    setStageActive,
    tables: TABLES
  };
}

// 그룹의 직계 자식 메시를 재질별로 합친다 (그룹 로컬 좌표 유지, 애니메이션 가능한 물체용)
export function mergeChildren(group) {
  const buckets = new Map();
  for (const o of group.children) {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.userData.keep) continue;
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(o);
  }
  for (const [material, meshes] of buckets) {
    if (meshes.length < 2) continue;
    const geos = meshes.map((m) => {
      m.updateMatrix();
      let g = m.geometry.clone();
      for (const name of Object.keys(g.attributes)) {
        if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      }
      if (g.index) g = g.toNonIndexed();
      g.applyMatrix4(m.matrix);
      return g;
    });
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    merged.computeBoundingSphere();
    group.add(new THREE.Mesh(merged, material));
    for (const m of meshes) group.remove(m);
  }
}

// 같은 재질을 쓰는 정적 메시들을 하나로 합쳐 드로우콜을 줄인다.
function mergeStatic(root, scene) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material)) return;
    let p = o;
    while (p && p !== root) {
      if (p.userData.dynamic) return;
      p = p.parent;
    }
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(o);
  });
  for (const [material, meshes] of buckets) {
    if (meshes.length < 2) continue;
    const geos = meshes.map((m) => {
      let g = m.geometry.clone();
      for (const name of Object.keys(g.attributes)) {
        if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      }
      if (g.index) g = g.toNonIndexed();
      g.applyMatrix4(m.matrixWorld);
      return g;
    });
    const ok = geos.every((g) => g.attributes.position && g.attributes.normal && g.attributes.uv);
    if (!ok) continue;
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    merged.computeBoundingSphere();
    const big = new THREE.Mesh(merged, material);
    big.matrixAutoUpdate = false;
    scene.add(big);
    for (const m of meshes) m.parent.remove(m);
  }
}
