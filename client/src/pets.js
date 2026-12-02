// 종로 야장 월드 - 길냥이 / 강아지 (서버 시간 기준 같은 경로 → 모든 접속자에게 같은 위치)
import * as THREE from 'three';
import { PETS, petState } from '../../shared/layout.js';

function textBubble(text) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.beginPath();
  g.roundRect ? g.roundRect(8, 8, 240, 64, 18) : g.rect(8, 8, 240, 64);
  g.fill();
  g.fillStyle = '#222';
  g.font = '700 34px "Apple SD Gothic Neo","Malgun Gothic",sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 42);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  s.scale.set(1.3, 0.49, 1);
  return s;
}

function buildPet(def) {
  const g = new THREE.Group();
  const body = new THREE.MeshLambertMaterial({ color: def.color });
  const dark = new THREE.MeshLambertMaterial({ color: 0x222222 });
  const pink = new THREE.MeshLambertMaterial({ color: 0xff9aa8 });
  const sphere = new THREE.SphereGeometry(0.5, 12, 8);
  const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const cone = new THREE.ConeGeometry(0.5, 1, 8);
  const add = (geo, mat, pos, scale, rot) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.scale.set(...scale);
    if (rot) m.rotation.set(...rot);
    g.add(m);
    return m;
  };
  const isCat = def.kind === 'cat';
  const s = isCat ? 0.8 : 1;
  add(sphere, body, [0, 0.32 * s, 0], [0.34 * s, 0.3 * s, 0.6 * s]);
  const head = add(sphere, body, [0, 0.52 * s, 0.32 * s], [0.3 * s, 0.28 * s, 0.28 * s]);
  add(sphere, dark, [0.06 * s, 0.56 * s, 0.45 * s], [0.04, 0.05, 0.03]);
  add(sphere, dark, [-0.06 * s, 0.56 * s, 0.45 * s], [0.04, 0.05, 0.03]);
  add(sphere, isCat ? pink : dark, [0, 0.5 * s, 0.47 * s], [0.04, 0.03, 0.03]);
  if (isCat) {
    add(cone, body, [0.08, 0.68 * s, 0.3 * s], [0.08, 0.12, 0.06]);
    add(cone, body, [-0.08, 0.68 * s, 0.3 * s], [0.08, 0.12, 0.06]);
  } else {
    add(sphere, body, [0.13, 0.52, 0.3], [0.08, 0.16, 0.1], [0, 0, 0.4]);
    add(sphere, body, [-0.13, 0.52, 0.3], [0.08, 0.16, 0.1], [0, 0, -0.4]);
    add(sphere, body, [0, 0.47, 0.44], [0.14, 0.1, 0.14]);
  }
  const legs = [];
  for (const [x, z] of [[0.1, 0.18], [-0.1, 0.18], [0.1, -0.18], [-0.1, -0.18]]) {
    legs.push(add(cyl, body, [x * s, 0.1 * s, z * s], [0.07 * s, 0.22 * s, 0.07 * s]));
  }
  const tail = add(cyl, body, [0, 0.4 * s, -0.32 * s], [0.05 * s, 0.35 * s, 0.05 * s], [-0.8, 0, 0]);
  return { group: g, legs, tail, head };
}

export class Pets {
  constructor(scene, serverNow) {
    this.scene = scene;
    this.serverNow = serverNow;
    this.pets = PETS.map((def) => {
      const mesh = buildPet(def);
      scene.add(mesh.group);
      return { def, ...mesh, bubble: null, bubbleUntil: 0, happyUntil: 0, time: 0 };
    });
  }

  get list() {
    return this.pets.map((p) => ({ id: p.def.id, name: p.def.name, kind: p.def.kind, position: p.group.position }));
  }

  nearest(pos, range = 1.8) {
    let best = null;
    let bd = range;
    for (const p of this.pets) {
      const d = Math.hypot(p.group.position.x - pos.x, p.group.position.z - pos.z);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best ? { pet: best, dist: bd } : null;
  }

  react(id, type) {
    const p = this.pets.find((x) => x.def.id === id);
    if (!p) return;
    const isCat = p.def.kind === 'cat';
    const text = type === 'feed' ? (isCat ? '냠냠 ❤️' : '와구와구 ❤️') : isCat ? '야옹~ ❤️' : '멍멍! ❤️';
    if (p.bubble) p.group.remove(p.bubble);
    p.bubble = textBubble(text);
    p.bubble.position.set(0, 1.1, 0);
    p.group.add(p.bubble);
    p.bubbleUntil = p.time + 2.5;
    p.happyUntil = p.time + 2.5;
  }

  update(dt) {
    const now = this.serverNow();
    for (const p of this.pets) {
      p.time += dt;
      const st = petState(p.def, now);
      p.group.position.set(st.x, 0, st.z);
      // 반응 중이면 제자리에서 꼬리 흔들기
      const target = st.ry;
      let d = ((target - p.group.rotation.y + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (d < -Math.PI) d += Math.PI * 2;
      p.group.rotation.y += d * Math.min(1, dt * 6);
      const walk = st.moving ? Math.sin(p.time * 12) * 0.5 : 0;
      p.legs.forEach((l, i) => (l.rotation.x = i % 2 ? walk : -walk));
      const wag = p.happyUntil > p.time ? 14 : 4;
      p.tail.rotation.z = Math.sin(p.time * wag) * 0.5;
      if (p.bubble && p.time > p.bubbleUntil) {
        p.group.remove(p.bubble);
        p.bubble = null;
      }
    }
  }
}
