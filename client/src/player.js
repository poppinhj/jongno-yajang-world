// 종로 야장 월드 - 플레이어 (아바타 모델, 내 캐릭터 이동/카메라, 다른 플레이어 보간)
import * as THREE from 'three';
import { mergeChildren } from './world.js';
import { SCARVES } from '../../shared/layout.js';

const FONT = '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';

export const AVATARS = [
  { id: 'santa', name: '산타', body: 0xc62828, legs: 0x2a2a2a, skin: 0xffd8b5, accent: 0xffffff },
  { id: 'rudolph', name: '루돌프', body: 0x8d5a3b, legs: 0x5a3a24, skin: 0xd4a06a, accent: 0xd32f2f },
  { id: 'padding', name: '롱패딩', body: 0x1f2430, legs: 0x111111, skin: 0xffd8b5, accent: 0xe8e8e8 },
  { id: 'office', name: '직장인', body: 0x22324f, legs: 0x1a1f2a, skin: 0xffd8b5, accent: 0xd84343 },
  { id: 'student', name: '대학생', body: 0x2f8f5f, legs: 0x2b3a55, skin: 0xffd8b5, accent: 0xf0c040 },
  { id: 'snowman', name: '눈사람', body: 0xf2f5fa, legs: 0xdfe5ee, skin: 0xffffff, accent: 0x151515 }
];

// 종업원 NPC 외형 (로비에서는 선택 불가)
export const NPC_LOOKS = [
  { id: 'imo', name: '포차 이모', body: 0x8e44ad, legs: 0x3a2a40, skin: 0xffd8b5, accent: 0xff7043, apron: 0xf5f5f5 },
  { id: 'boss', name: '사장님', body: 0x37474f, legs: 0x222831, skin: 0xe8b98f, accent: 0xffffff, apron: 0x1e3a5f },
  { id: 'alba', name: '알바생', body: 0xe65100, legs: 0x263238, skin: 0xffd8b5, accent: 0xd32f2f, apron: 0x212121 }
];

export function avatarById(id) {
  return AVATARS.find((a) => a.id === id) || NPC_LOOKS.find((a) => a.id === id) || AVATARS[0];
}

export function colorHex(n) {
  return `#${n.toString(16).padStart(6, '0')}`;
}

const sharedGeo = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(0.5, 14, 10),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
  cone: new THREE.ConeGeometry(0.5, 1, 12),
  torso: new THREE.CylinderGeometry(0.26, 0.31, 1, 14)
};

// 아바타 하나 안에서 같은 색 재질을 공유해 병합(드로우콜 절감)이 가능하도록 한다.
let currentMats = new Map();
function part(geo, color, parent, { pos, scale, rot, emissive } = {}) {
  const key = `${color}|${emissive ?? 0}`;
  if (!currentMats.has(key)) currentMats.set(key, new THREE.MeshLambertMaterial({ color, emissive: emissive ?? 0x000000 }));
  const m = new THREE.Mesh(geo, currentMats.get(key));
  if (pos) m.position.set(...pos);
  if (scale) m.scale.set(...scale);
  if (rot) m.rotation.set(...rot);
  parent.add(m);
  return m;
}

function textSprite(text, { self = false, npc = false } = {}) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d');
  g.font = `700 30px ${FONT}`;
  const w = Math.min(244, g.measureText(text).width + 32);
  g.fillStyle = self ? 'rgba(20,60,110,0.78)' : npc ? 'rgba(120,60,0,0.8)' : 'rgba(0,0,0,0.6)';
  const x = (256 - w) / 2;
  g.beginPath();
  g.moveTo(x + 14, 6);
  g.arcTo(x + w, 6, x + w, 58, 14);
  g.arcTo(x + w, 58, x, 58, 14);
  g.arcTo(x, 58, x, 6, 14);
  g.arcTo(x, 6, x + w, 6, 14);
  g.fill();
  g.fillStyle = self ? '#bfe3ff' : npc ? '#ffe08a' : '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 33, 230);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false, depthWrite: false }));
  s.scale.set(1.6, 0.4, 1);
  s.renderOrder = 10;
  return s;
}

function wrapLines(g, text, maxWidth, maxLines) {
  const lines = [];
  let cur = '';
  for (const ch of [...text]) {
    const test = cur + ch;
    if (g.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = ch;
      if (lines.length === maxLines) break;
    } else {
      cur = test;
    }
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines && lines.join('').length < [...text].length) {
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…';
  }
  return lines;
}

function bubbleSprite(text) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 200;
  const g = c.getContext('2d');
  g.font = `600 34px ${FONT}`;
  const lines = wrapLines(g, text, 440, 3);
  const lineH = 42;
  const boxH = lines.length * lineH + 30;
  const boxW = Math.min(500, Math.max(...lines.map((l) => g.measureText(l).width)) + 44);
  const x = (512 - boxW) / 2;
  const y = 200 - boxH - 22;
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.beginPath();
  g.moveTo(x + 18, y);
  g.arcTo(x + boxW, y, x + boxW, y + boxH, 18);
  g.arcTo(x + boxW, y + boxH, x, y + boxH, 18);
  g.arcTo(x, y + boxH, x, y, 18);
  g.arcTo(x, y, x + boxW, y, 18);
  g.fill();
  g.beginPath();
  g.moveTo(236, y + boxH - 1);
  g.lineTo(256, 198);
  g.lineTo(276, y + boxH - 1);
  g.fill();
  g.fillStyle = '#1b1b24';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, 256, y + 15 + lineH / 2 + i * lineH));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false, depthWrite: false }));
  s.scale.set(2.6, 1.02, 1);
  s.renderOrder = 11;
  return s;
}

function angleLerp(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// ------------------------------------------------------------
// 아바타 (3D 캐릭터)
// ------------------------------------------------------------
export class Avatar {
  constructor(avatarId, nickname, { self = false, npc = false, look = null } = {}) {
    this.def = avatarById(avatarId);
    this.nickname = nickname;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.anim = 'idle';
    this.walkPhase = 0;
    this.action = null;
    this.actionUntil = 0;
    this.bubble = null;
    this.bubbleUntil = 0;
    this.time = 0;
    this.carry = null;
    this.dk = 0; // 취기 0~10
    this.look = null;
    this.customHat = null;
    this.build();
    this.nameTag = textSprite(nickname, { self, npc });
    this.nameTag.position.set(0, 2.2, 0);
    this.root.add(this.nameTag);
    if (look) this.setLook(look);
  }

  /** 꾸미기 적용: { hat, scarf } */
  setLook(look) {
    if (!look) return;
    const key = `${look.hat}|${look.scarf}`;
    if (this.lookKey === key) return;
    this.lookKey = key;
    this.look = look;
    const sc = SCARVES[look.scarf];
    if (sc) {
      this.scarf.material.color.setHex(sc.color);
      this.scarf.visible = true;
    }
    if (this.customHat) {
      this.body.remove(this.customHat);
      this.customHat.traverse((o) => o.material?.dispose());
      this.customHat = null;
    }
    const hat = look.hat || 'none';
    this.headwear.visible = hat === 'none';
    if (hat === 'none') return;
    const g = new THREE.Group();
    const add = (geo, color, opts) => {
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, emissive: opts?.emissive ?? 0 }));
      if (opts?.pos) m.position.set(...opts.pos);
      if (opts?.scale) m.scale.set(...opts.scale);
      if (opts?.rot) m.rotation.set(...opts.rot);
      g.add(m);
    };
    switch (hat) {
      case 'beanie':
        add(sharedGeo.sphere, 0xc62828, { pos: [0, 1.8, -0.02], scale: [0.48, 0.32, 0.48] });
        add(sharedGeo.cyl, 0xffffff, { pos: [0, 1.72, 0], scale: [0.48, 0.07, 0.48] });
        add(sharedGeo.sphere, 0xffffff, { pos: [0, 2.0, -0.02], scale: [0.13, 0.13, 0.13] });
        break;
      case 'cap':
        add(sharedGeo.sphere, 0x1e63c6, { pos: [0, 1.81, -0.02], scale: [0.47, 0.26, 0.47] });
        add(sharedGeo.box, 0x1e63c6, { pos: [0, 1.79, 0.24], scale: [0.32, 0.03, 0.22] });
        break;
      case 'earmuff':
        add(sharedGeo.sphere, 0xff6fae, { pos: [0.22, 1.68, 0], scale: [0.14, 0.16, 0.12] });
        add(sharedGeo.sphere, 0xff6fae, { pos: [-0.22, 1.68, 0], scale: [0.14, 0.16, 0.12] });
        add(sharedGeo.box, 0x333333, { pos: [0, 1.92, 0], scale: [0.46, 0.04, 0.05] });
        break;
      case 'santa':
        add(sharedGeo.cone, 0xd32f2f, { pos: [0.03, 2.0, -0.02], scale: [0.42, 0.42, 0.42], rot: [-0.2, 0, -0.25] });
        add(sharedGeo.cyl, 0xffffff, { pos: [0, 1.84, 0], scale: [0.46, 0.08, 0.46] });
        add(sharedGeo.sphere, 0xffffff, { pos: [0.11, 2.18, -0.07], scale: [0.11, 0.11, 0.11] });
        break;
      case 'antlers':
        for (const s of [-1, 1]) {
          add(sharedGeo.cyl, 0x6b4226, { pos: [s * 0.13, 1.98, 0], scale: [0.04, 0.32, 0.04], rot: [0, 0, s * -0.4] });
          add(sharedGeo.cyl, 0x6b4226, { pos: [s * 0.24, 2.06, 0], scale: [0.03, 0.18, 0.03], rot: [0, 0, s * -1.1] });
        }
        add(sharedGeo.sphere, 0xff1a1a, { pos: [0, 1.66, 0.23], scale: [0.09, 0.09, 0.09], emissive: 0x660000 });
        break;
      case 'crown':
        add(sharedGeo.cyl, 0xffc83d, { pos: [0, 1.9, 0], scale: [0.36, 0.14, 0.36], emissive: 0x3a2a00 });
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          add(sharedGeo.cone, 0xffc83d, { pos: [Math.sin(a) * 0.16, 2.02, Math.cos(a) * 0.16], scale: [0.07, 0.14, 0.07], emissive: 0x3a2a00 });
        }
        add(sharedGeo.sphere, 0xff2a5a, { pos: [0, 1.9, 0.18], scale: [0.06, 0.06, 0.03], emissive: 0x400010 });
        break;
      case 'party':
        add(sharedGeo.cone, 0x7b4dff, { pos: [0, 2.03, 0], scale: [0.26, 0.42, 0.26], rot: [0, 0, 0.12] });
        add(sharedGeo.sphere, 0xffd84f, { pos: [-0.03, 2.25, 0], scale: [0.09, 0.09, 0.09] });
        break;
      default:
        break;
    }
    this.customHat = g;
    this.body.add(g);
  }

  build() {
    currentMats = new Map();
    this.buildParts();
    // 팔/다리 피벗은 애니메이션을 위해 그대로 두고, 각 그룹 안의 메시만 합친다.
    this.glass.userData.keep = true;
    this.mic.userData.keep = true;
    this.scarf.userData.keep = true;
    for (const g of [this.body, this.legL, this.legR, this.armL, this.armR, this.headwear]) mergeChildren(g);
  }

  buildParts() {
    const d = this.def;
    const b = this.body;
    const longCoat = d.id === 'padding';
    // 기본 모자류 (꾸미기 모자를 쓰면 숨김)
    const hw = new THREE.Group();
    this.headwear = hw;
    b.add(hw);

    // 다리
    this.legL = new THREE.Group();
    this.legR = new THREE.Group();
    this.legL.position.set(0.12, 0.8, 0);
    this.legR.position.set(-0.12, 0.8, 0);
    for (const leg of [this.legL, this.legR]) {
      part(sharedGeo.box, d.legs, leg, { pos: [0, -0.4, 0], scale: [0.17, 0.8, 0.19] });
      part(sharedGeo.box, 0x1a1a1a, leg, { pos: [0, -0.76, 0.05], scale: [0.19, 0.1, 0.3] });
      b.add(leg);
    }
    // 몸통
    if (longCoat) {
      part(sharedGeo.torso, d.body, b, { pos: [0, 0.98, 0], scale: [1.12, 0.95, 1.12] });
    } else {
      part(sharedGeo.torso, d.body, b, { pos: [0, 1.12, 0], scale: [1, 0.66, 1] });
    }
    // 팔
    this.armL = new THREE.Group();
    this.armR = new THREE.Group();
    this.armL.position.set(0.36, 1.42, 0);
    this.armR.position.set(-0.36, 1.42, 0);
    for (const arm of [this.armL, this.armR]) {
      part(sharedGeo.box, d.body, arm, { pos: [0, -0.28, 0], scale: [0.13, 0.58, 0.15] });
      part(sharedGeo.sphere, d.skin, arm, { pos: [0, -0.6, 0], scale: [0.13, 0.13, 0.13] });
      b.add(arm);
    }
    // 건배용 잔 (평소엔 숨김)
    this.glass = part(sharedGeo.cyl, 0x2f9e4f, this.armR, { pos: [0, -0.68, 0.05], scale: [0.09, 0.14, 0.09], emissive: 0x0a3a14 });
    this.glass.visible = false;
    // 노래방 마이크 (평소엔 숨김)
    this.mic = part(sharedGeo.sphere, 0x222222, this.armR, { pos: [0, -0.72, 0.08], scale: [0.11, 0.13, 0.11], emissive: 0x050505 });
    this.mic.visible = false;

    // 머리
    part(sharedGeo.sphere, d.skin, b, { pos: [0, 1.68, 0], scale: [0.44, 0.44, 0.44] });
    part(sharedGeo.sphere, 0x111111, b, { pos: [0.08, 1.71, 0.19], scale: [0.05, 0.06, 0.05] });
    part(sharedGeo.sphere, 0x111111, b, { pos: [-0.08, 1.71, 0.19], scale: [0.05, 0.06, 0.05] });
    part(sharedGeo.sphere, 0xff9a9a, b, { pos: [0.13, 1.63, 0.16], scale: [0.06, 0.03, 0.03] });
    part(sharedGeo.sphere, 0xff9a9a, b, { pos: [-0.13, 1.63, 0.16], scale: [0.06, 0.03, 0.03] });

    // 목도리 (겨울 분위기, 꾸미기로 색 변경)
    const scarfColor = d.id === 'snowman' ? 0xd32f2f : d.id === 'santa' ? 0x2e7d32 : d.accent;
    this.scarf = new THREE.Mesh(sharedGeo.cyl, new THREE.MeshLambertMaterial({ color: scarfColor }));
    this.scarf.position.set(0, 1.47, 0);
    this.scarf.scale.set(0.5, 0.1, 0.5);
    this.scarf.visible = d.id !== 'office';
    b.add(this.scarf);

    switch (d.id) {
      case 'santa':
        part(sharedGeo.cone, 0xd32f2f, hw, { pos: [0.03, 2.0, -0.02], scale: [0.42, 0.42, 0.42], rot: [-0.2, 0, -0.25] });
        part(sharedGeo.cyl, 0xffffff, hw, { pos: [0, 1.84, 0], scale: [0.46, 0.08, 0.46] });
        part(sharedGeo.sphere, 0xffffff, hw, { pos: [0.11, 2.18, -0.07], scale: [0.11, 0.11, 0.11] });
        part(sharedGeo.sphere, 0xffffff, b, { pos: [0, 1.55, 0.12], scale: [0.36, 0.26, 0.24] });
        part(sharedGeo.box, 0x111111, b, { pos: [0, 0.98, 0], scale: [0.62, 0.08, 0.62] });
        break;
      case 'rudolph':
        part(sharedGeo.sphere, 0xff1a1a, b, { pos: [0, 1.66, 0.23], scale: [0.1, 0.1, 0.1], emissive: 0x660000 });
        for (const s of [-1, 1]) {
          part(sharedGeo.cyl, 0x6b4226, hw, { pos: [s * 0.13, 1.98, 0], scale: [0.04, 0.32, 0.04], rot: [0, 0, s * -0.4] });
          part(sharedGeo.cyl, 0x6b4226, hw, { pos: [s * 0.24, 2.06, 0], scale: [0.03, 0.18, 0.03], rot: [0, 0, s * -1.1] });
        }
        break;
      case 'padding':
        part(sharedGeo.sphere, 0x111318, hw, { pos: [0, 1.78, -0.02], scale: [0.47, 0.32, 0.47] });
        part(sharedGeo.sphere, 0xe8e8e8, hw, { pos: [0, 1.98, -0.02], scale: [0.12, 0.12, 0.12] });
        break;
      case 'office':
        part(sharedGeo.box, d.accent, b, { pos: [0, 1.22, 0.27], scale: [0.07, 0.36, 0.02] });
        part(sharedGeo.box, 0xffffff, b, { pos: [0, 1.38, 0.25], scale: [0.18, 0.08, 0.03] });
        part(sharedGeo.sphere, 0x2a1c12, b, { pos: [0, 1.79, -0.03], scale: [0.46, 0.26, 0.46] });
        break;
      case 'student':
        part(sharedGeo.box, 0x34495e, b, { pos: [0, 1.15, -0.32], scale: [0.4, 0.46, 0.18] });
        part(sharedGeo.sphere, d.accent, hw, { pos: [0, 1.8, -0.02], scale: [0.47, 0.3, 0.47] });
        break;
      case 'imo':
        part(sharedGeo.box, d.apron, b, { pos: [0, 1.0, 0.27], scale: [0.5, 0.62, 0.04] });
        part(sharedGeo.box, 0xff8a80, b, { pos: [0, 0.98, 0.295], scale: [0.18, 0.12, 0.01] });
        for (const [x, y, z] of [[0, 1.86, -0.02], [0.15, 1.8, -0.05], [-0.15, 1.8, -0.05], [0.1, 1.76, -0.17], [-0.1, 1.76, -0.17]]) {
          part(sharedGeo.sphere, 0x3a2a24, b, { pos: [x, y, z], scale: [0.2, 0.18, 0.2] });
        }
        break;
      case 'boss':
        part(sharedGeo.box, d.apron, b, { pos: [0, 1.0, 0.27], scale: [0.5, 0.62, 0.04] });
        part(sharedGeo.sphere, 0x1d1d1d, b, { pos: [0, 1.79, -0.03], scale: [0.46, 0.25, 0.46] });
        part(sharedGeo.cyl, 0xffffff, b, { pos: [0, 1.8, 0], scale: [0.47, 0.07, 0.47] });
        part(sharedGeo.box, 0x1d1d1d, b, { pos: [0, 1.6, 0.2], scale: [0.14, 0.03, 0.03] });
        break;
      case 'alba':
        part(sharedGeo.box, d.apron, b, { pos: [0, 1.0, 0.27], scale: [0.5, 0.62, 0.04] });
        part(sharedGeo.sphere, d.accent, b, { pos: [0, 1.82, -0.02], scale: [0.46, 0.22, 0.46] });
        part(sharedGeo.box, d.accent, b, { pos: [0, 1.79, 0.22], scale: [0.3, 0.03, 0.22] });
        break;
      case 'snowman':
        part(sharedGeo.cone, 0xff8a2a, b, { pos: [0, 1.67, 0.3], scale: [0.07, 0.22, 0.07], rot: [Math.PI / 2, 0, 0] });
        part(sharedGeo.cyl, 0x151515, hw, { pos: [0, 2.02, 0], scale: [0.32, 0.3, 0.32] });
        part(sharedGeo.cyl, 0x151515, hw, { pos: [0, 1.88, 0], scale: [0.5, 0.03, 0.5] });
        for (const y of [1.25, 1.1, 0.95]) part(sharedGeo.sphere, 0x151515, b, { pos: [0, y, 0.3], scale: [0.06, 0.06, 0.04] });
        break;
      default:
        break;
    }
  }

  setNickname(nickname, self = false) {
    if (nickname === this.nickname) return;
    this.nickname = nickname;
    this.root.remove(this.nameTag);
    this.nameTag.material.map.dispose();
    this.nameTag.material.dispose();
    this.nameTag = textSprite(nickname, { self });
    this.nameTag.position.set(0, 2.2, 0);
    this.root.add(this.nameTag);
  }

  say(text, seconds = 5) {
    if (this.bubble) {
      this.root.remove(this.bubble);
      this.bubble.material.map.dispose();
      this.bubble.material.dispose();
    }
    this.bubble = bubbleSprite(text);
    this.bubble.position.set(0, 2.85, 0);
    this.root.add(this.bubble);
    this.bubbleUntil = this.time + seconds;
  }

  playAction(type, seconds = 1.8) {
    this.action = type;
    this.actionUntil = this.time + seconds;
  }

  /** 쟁반에 음식 들기 (종업원) - makeFood: world.makeFood */
  setCarrying(menuId, makeFood) {
    if ((this.carry?.menuId || null) === (menuId || null)) return;
    if (this.carry) {
      this.body.remove(this.carry.group);
      this.carry = null;
    }
    if (!menuId || !makeFood) return;
    const group = new THREE.Group();
    const tray = new THREE.Mesh(sharedGeo.cyl, new THREE.MeshLambertMaterial({ color: 0xb0b6bf }));
    tray.scale.set(0.55, 0.03, 0.55);
    group.add(tray);
    const food = makeFood(menuId);
    food.scale.setScalar(0.7);
    food.position.y = 0.02;
    group.add(food);
    group.position.set(0, 1.12, 0.45);
    this.body.add(group);
    this.carry = { menuId, group };
  }

  update(dt) {
    this.time += dt;
    const k = Math.min(1, dt * 12);
    const moving = this.anim === 'walk' || this.anim === 'run';
    const sitting = this.anim === 'sit';
    if (moving) this.walkPhase += dt * (this.anim === 'run' ? 13 : 9);

    const swing = moving ? Math.sin(this.walkPhase) * (this.anim === 'run' ? 0.85 : 0.55) : 0;
    let legL = swing;
    let legR = -swing;
    let armLx = -swing * 0.8;
    let armRx = swing * 0.8;
    let armRz = 0;
    let armLz = 0;

    if (sitting) {
      legL = -1.45;
      legR = -1.45;
      armLx = -0.5;
      armRx = -0.5;
    }

    if (this.anim === 'jump') {
      legL = -0.7;
      legR = 0.25;
      armLx = -0.4;
      armRx = -0.4;
      armLz = 0.9;
      armRz = -0.9;
    }
    if (this.carry) {
      armLx = -1.35;
      armRx = -1.35;
    }

    if (this.action && this.time > this.actionUntil) this.action = null;
    this.glass.visible = this.action === 'cheers';
    this.mic.visible = this.action === 'sing';
    let bodySpin = 0;
    let lean = 0;
    if (this.action === 'sing') {
      armRx = -2.25 + Math.sin(this.time * 3) * 0.08;
      armRz = 0.35;
      armLx = -1.6 + Math.sin(this.time * 4) * 0.5;
      armLz = 0.5;
      bodySpin = Math.sin(this.time * 1.8) * 0.25;
    } else if (this.action === 'dance') {
      armLx = -2.7 + Math.sin(this.time * 9) * 0.5;
      armRx = -2.7 + Math.cos(this.time * 9) * 0.5;
      armLz = 0.3;
      armRz = -0.3;
      legL = Math.max(0, Math.sin(this.time * 9)) * -0.6;
      legR = Math.max(0, -Math.sin(this.time * 9)) * -0.6;
      bodySpin = Math.sin(this.time * 5) * 0.6;
    } else if (this.action === 'hit') {
      lean = -0.35 + Math.sin(this.time * 30) * 0.08;
      armLz = 1.2;
      armRz = -1.2;
    } else if (this.action === 'throw') {
      const p = 1 - Math.max(0, this.actionUntil - this.time) / 0.6;
      armRx = p < 0.4 ? -2.9 : -2.9 + (p - 0.4) * 4.5;
    } else if (this.action === 'wave') {
      armRz = -2.6 + Math.sin(this.time * 14) * 0.35;
      armRx = 0;
    } else if (this.action === 'cheers') {
      armRx = -2.3 + Math.sin(this.time * 8) * 0.1;
    } else if (this.action === 'eat') {
      armRx = -2.0 + Math.abs(Math.sin(this.time * 9)) * 0.4;
      armRz = 0.35;
    } else if (this.action === 'look') {
      armLx = -1.0;
      armRx = -1.0;
    }

    this.legL.rotation.x += (legL - this.legL.rotation.x) * k;
    this.legR.rotation.x += (legR - this.legR.rotation.x) * k;
    this.armL.rotation.x += (armLx - this.armL.rotation.x) * k;
    this.armR.rotation.x += (armRx - this.armR.rotation.x) * k;
    this.armR.rotation.z += (armRz - this.armR.rotation.z) * k;
    this.armL.rotation.z += (armLz - this.armL.rotation.z) * k;

    const targetY = sitting ? -0.33 : moving ? Math.abs(Math.sin(this.walkPhase)) * 0.05 : this.action === 'dance' ? Math.abs(Math.sin(this.time * 9)) * 0.12 : Math.sin(this.time * 2) * 0.01;
    this.body.position.y += (targetY - this.body.position.y) * k;
    this.body.rotation.y += (bodySpin - this.body.rotation.y) * k;
    this.body.rotation.x += (lean - this.body.rotation.x) * k;
    // 취하면 비틀비틀
    const sway = this.dk >= 2 ? Math.sin(this.time * 2.1) * this.dk * 0.028 : 0;
    this.body.rotation.z += (sway - this.body.rotation.z) * k;

    if (this.bubble && this.time > this.bubbleUntil) {
      this.root.remove(this.bubble);
      this.bubble.material.map.dispose();
      this.bubble.material.dispose();
      this.bubble = null;
    }
  }

  dispose() {
    const shared = new Set(Object.values(sharedGeo));
    this.root.traverse((o) => {
      if (o.geometry && !shared.has(o.geometry)) o.geometry.dispose();
      if (o.material) {
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      }
    });
    this.root.parent?.remove(this.root);
  }
}

// ------------------------------------------------------------
// 내 캐릭터 (이동 + 3인칭 카메라)
// ------------------------------------------------------------
export class LocalPlayer {
  constructor(avatar, world) {
    this.avatar = avatar;
    this.world = world;
    this.pos = new THREE.Vector3(0, 0, 19);
    this.yaw = Math.PI;
    this.camYaw = 0;
    this.camPitch = 0.32;
    this.camDist = 6;
    this.anim = 'idle';
    this.seat = null;
    this.vy = 0;
    this.grounded = true;
    this.dk = 0;
    this._t = 0;
    this._target = new THREE.Vector3();
    this._desired = new THREE.Vector3();
  }

  setSpawn(x, z, ry) {
    this.pos.set(x, 0, z);
    this.yaw = ry;
    this.camYaw = ry - Math.PI;
    this.seat = null;
  }

  look(dx, dy) {
    this.camYaw -= dx * 0.0055;
    this.camPitch = Math.min(1.25, Math.max(-0.15, this.camPitch + dy * 0.0045));
  }

  zoom(delta) {
    this.camDist = Math.min(10, Math.max(2.4, this.camDist + delta));
  }

  sitAt(seat) {
    this.seat = seat;
    this.pos.set(seat.position.x, 0, seat.position.z);
    this.yaw = seat.yaw;
    this.anim = 'sit';
  }

  standUp() {
    if (!this.seat) return;
    const s = this.seat;
    const dir = new THREE.Vector3(s.position.x - s.table.x, 0, s.position.z - s.table.z).normalize();
    const out = this.pos.clone().addScaledVector(dir, 0.45);
    this.pos.copy(this.world.isWalkable(out.x, out.z, 0.35) ? out : this.pos);
    this.seat = null;
    this.anim = 'idle';
  }

  /** 점프 (앉아 있거나 공중이면 불가) */
  jump() {
    if (this.seat || !this.grounded) return false;
    this.vy = 5.6;
    this.grounded = false;
    return true;
  }

  /** input: { x: 좌우(-1~1), y: 앞뒤(-1~1), run: bool } */
  update(dt, input) {
    if (this.seat) {
      this.anim = 'sit';
      return;
    }
    // 중력 / 착지
    if (!this.grounded) {
      this.vy -= 16 * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= 0) {
        this.pos.y = 0;
        this.vy = 0;
        this.grounded = true;
      }
    }
    const len = Math.hypot(input.x, input.y);
    if (len < 0.08) {
      this.anim = this.grounded ? 'idle' : 'jump';
      return;
    }
    const mag = Math.min(1, len);
    const speed = (input.run ? 5.6 : 3.2) * mag * (this.dk >= 6 ? 0.8 : 1);
    // 취하면 걸음이 옆으로 쏠림
    this._t += dt;
    if (this.dk >= 3) input = { ...input, x: input.x + Math.sin(this._t * 1.7) * this.dk * 0.05 };
    const fx = -Math.sin(this.camYaw);
    const fz = -Math.cos(this.camYaw);
    const rx = Math.cos(this.camYaw);
    const rz = -Math.sin(this.camYaw);
    let dx = fx * input.y + rx * input.x;
    let dz = fz * input.y + rz * input.x;
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl;
    dz /= dl;
    const next = this.pos.clone();
    next.x += dx * speed * dt;
    next.z += dz * speed * dt;
    this.pos.copy(this.world.moveWithCollision(this.pos, next, 0.35));
    this.yaw = angleLerp(this.yaw, Math.atan2(dx, dz), Math.min(1, dt * 12));
    this.anim = !this.grounded ? 'jump' : input.run ? 'run' : 'walk';
  }

  updateCamera(camera, dt) {
    const headY = this.seat ? 1.25 : 1.55;
    this._target.set(this.pos.x, this.pos.y + headY, this.pos.z);
    const cp = Math.cos(this.camPitch);
    const sp = Math.sin(this.camPitch);
    this._desired.set(
      this._target.x + Math.sin(this.camYaw) * cp * this.camDist,
      Math.max(0.4, this._target.y + sp * this.camDist),
      this._target.z + Math.cos(this.camYaw) * cp * this.camDist
    );
    // 카메라가 건물 속으로 들어가지 않도록 제한
    if (this._desired.z > -41) {
      this._desired.x = Math.min(7.2, Math.max(-7.2, this._desired.x));
    } else {
      this._desired.x = Math.min(14.5, Math.max(-14.5, this._desired.x));
      this._desired.z = Math.max(-58.5, this._desired.z);
    }
    this._desired.z = Math.min(30, this._desired.z);
    camera.position.lerp(this._desired, 1 - Math.exp(-dt * 12));
    camera.lookAt(this._target);
    if (this.dk >= 3) camera.rotateZ(Math.sin(performance.now() / 1100) * this.dk * 0.007);
    this.world.updateTentFade?.(this._target, camera.position);
  }

  syncAvatar(dt) {
    this.avatar.root.position.copy(this.pos);
    this.avatar.root.rotation.y = this.yaw;
    this.avatar.anim = this.anim;
    this.avatar.dk = this.dk;
    this.avatar.update(dt);
  }

  getState() {
    return {
      x: Math.round(this.pos.x * 100) / 100,
      y: Math.round(this.pos.y * 100) / 100,
      z: Math.round(this.pos.z * 100) / 100,
      ry: Math.round(this.yaw * 1000) / 1000,
      anim: this.anim,
      dk: Math.round(this.dk)
    };
  }
}

// ------------------------------------------------------------
// 다른 플레이어 (네트워크 상태 보간)
// ------------------------------------------------------------
export class RemotePlayer {
  constructor(info) {
    this.id = info.id;
    this.info = { ...info };
    this.avatar = new Avatar(info.avatar, info.nickname, { look: info.look });
    this.target = new THREE.Vector3(info.x || 0, info.y || 0, info.z || 0);
    this.targetYaw = info.ry || 0;
    this.avatar.root.position.copy(this.target);
    this.avatar.root.rotation.y = this.targetYaw;
    this.avatar.anim = info.anim || 'idle';
    this.lastUpdate = performance.now();
  }

  setState(s) {
    this.target.set(s.x, s.y, s.z);
    this.targetYaw = s.ry;
    this.avatar.anim = s.anim || 'idle';
    this.avatar.dk = s.dk || 0;
    this.info.x = s.x;
    this.info.z = s.z;
    this.lastUpdate = performance.now();
  }

  get position() {
    return this.avatar.root.position;
  }

  update(dt) {
    const root = this.avatar.root;
    if (root.position.distanceTo(this.target) > 6) root.position.copy(this.target);
    else root.position.lerp(this.target, 1 - Math.exp(-dt * 10));
    root.rotation.y = angleLerp(root.rotation.y, this.targetYaw, 1 - Math.exp(-dt * 10));
    // 패킷이 끊기면 걷기 애니메이션을 멈춤
    if (performance.now() - this.lastUpdate > 1500 && this.avatar.anim !== 'sit') this.avatar.anim = 'idle';
    this.avatar.update(dt);
  }

  dispose() {
    this.avatar.dispose();
  }
}
