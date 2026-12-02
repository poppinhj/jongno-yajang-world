// 종로 야장 월드 - 크리스마스 이브 산타 썰매 + 선물 상자
import * as THREE from 'three';

function buildSleigh() {
  const g = new THREE.Group();
  const red = new THREE.MeshLambertMaterial({ color: 0xc62828, emissive: 0x300000 });
  const gold = new THREE.MeshLambertMaterial({ color: 0xffc83d, emissive: 0x302000 });
  const brown = new THREE.MeshLambertMaterial({ color: 0x7a4a2a });
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const skin = new THREE.MeshLambertMaterial({ color: 0xffd8b5 });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const sphere = new THREE.SphereGeometry(0.5, 12, 8);
  const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
  const cone = new THREE.ConeGeometry(0.5, 1, 10);
  const add = (geo, mat, pos, scale, rot) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.scale.set(...scale);
    if (rot) m.rotation.set(...rot);
    g.add(m);
    return m;
  };
  // 썰매 (진행 방향 = -z)
  add(box, red, [0, 0.4, 0], [1.2, 0.6, 2]);
  add(box, gold, [0.62, 0.05, 0], [0.08, 0.08, 2.4]);
  add(box, gold, [-0.62, 0.05, 0], [0.08, 0.08, 2.4]);
  add(box, red, [0, 0.85, 0.8], [1.2, 0.6, 0.3]);
  // 선물 자루
  add(sphere, new THREE.MeshLambertMaterial({ color: 0x8d6e63 }), [0, 1.0, 0.55], [0.8, 0.8, 0.7]);
  // 산타
  add(cyl, red, [0, 1.05, -0.2], [0.6, 0.7, 0.6]);
  add(sphere, skin, [0, 1.6, -0.2], [0.4, 0.4, 0.4]);
  add(sphere, white, [0, 1.48, -0.38], [0.32, 0.24, 0.2]);
  add(cone, red, [0, 1.92, -0.2], [0.36, 0.42, 0.36]);
  add(sphere, white, [0, 2.15, -0.2], [0.12, 0.12, 0.12]);
  // 루돌프 2마리
  for (const [x, z] of [[0, -2.4], [0, -3.8]]) {
    add(sphere, brown, [x, 0.6, z], [0.45, 0.4, 0.9]);
    add(sphere, brown, [x, 1.0, z - 0.5], [0.3, 0.3, 0.35]);
    add(sphere, new THREE.MeshBasicMaterial({ color: z === -3.8 ? 0xff2020 : 0x111111 }), [x, 1.0, z - 0.7], [0.1, 0.1, 0.1]);
    for (const s of [-1, 1]) add(cyl, brown, [x + s * 0.12, 1.3, z - 0.45], [0.04, 0.35, 0.04], [0, 0, s * -0.5]);
    for (const [lx, lz] of [[0.15, 0.25], [-0.15, 0.25], [0.15, -0.25], [-0.15, -0.25]]) add(cyl, brown, [x + lx, 0.2, z + lz], [0.07, 0.45, 0.07]);
  }
  const light = new THREE.PointLight(0xffd090, 25, 18, 2);
  light.position.set(0, 1.5, -1);
  g.add(light);
  return g;
}

function buildGift(seed) {
  const colors = [0xd32f2f, 0x2e7d32, 0x1e63c6, 0xffc83d, 0x8e24aa];
  const g = new THREE.Group();
  const c = colors[seed % colors.length];
  const boxMat = new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.25 });
  const ribbon = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x333333 });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const b = new THREE.Mesh(box, boxMat);
  b.scale.set(0.5, 0.42, 0.5);
  b.position.y = 0.21;
  g.add(b);
  const r1 = new THREE.Mesh(box, ribbon);
  r1.scale.set(0.52, 0.44, 0.08);
  r1.position.y = 0.21;
  g.add(r1);
  const r2 = new THREE.Mesh(box, ribbon);
  r2.scale.set(0.08, 0.44, 0.52);
  r2.position.y = 0.21;
  g.add(r2);
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 6, 12), ribbon);
  bow.position.y = 0.48;
  g.add(bow);
  return g;
}

export class Xmas {
  constructor(scene, { serverNow, audio, glowTexture }) {
    this.scene = scene;
    this.serverNow = serverNow;
    this.audio = audio;
    this.sleigh = null;
    this.flight = null;
    this.gifts = new Map(); // id → { group, x, z, dropAt, landed }
    this.trail = [];
  }

  startFlight({ startAt, duration, gifts }) {
    if (!this.sleigh) {
      this.sleigh = buildSleigh();
      this.scene.add(this.sleigh);
    }
    this.sleigh.visible = false;
    this.flight = { startAt, duration };
    let i = 0;
    for (const g of gifts) this.addGift(g, i++);
    this.audio?.sfx('bell');
  }

  addGift(g, seed = 0) {
    if (this.gifts.has(g.id)) return;
    const group = buildGift(seed + g.id.length);
    group.position.set(g.x, 10, g.z);
    group.visible = false;
    this.scene.add(group);
    this.gifts.set(g.id, { group, x: g.x, z: g.z, dropAt: g.dropAt, landed: false });
  }

  removeGift(id) {
    const g = this.gifts.get(id);
    if (!g) return;
    this.scene.remove(g.group);
    this.gifts.delete(id);
  }

  /** 주울 수 있는 가까운 선물 */
  nearestGift(pos, range = 1.8) {
    let best = null;
    let bd = range;
    for (const [id, g] of this.gifts) {
      if (!g.landed) continue;
      const d = Math.hypot(pos.x - g.x, pos.z - g.z);
      if (d < bd) {
        bd = d;
        best = { id, ...g, dist: d };
      }
    }
    return best;
  }

  update(dt, t) {
    const now = this.serverNow();
    if (this.flight && this.sleigh) {
      const k = (now - this.flight.startAt) / this.flight.duration;
      if (k >= 0 && k <= 1.05) {
        this.sleigh.visible = true;
        this.sleigh.position.set(Math.sin(k * 6) * 1.5, 10 + Math.sin(k * 14) * 0.4, 30 - 92 * k);
        this.sleigh.rotation.z = Math.sin(k * 6) * 0.1;
        if (Math.random() < 0.4) this.sparkle(this.sleigh.position);
        if (!this.flight.jingled && k > 0) {
          this.flight.jingled = true;
          this.audio?.sfx('fanfare');
        }
      } else if (k > 1.05) {
        this.sleigh.visible = false;
        this.flight = null;
      }
    }
    for (const g of this.gifts.values()) {
      const since = (now - g.dropAt) / 1000;
      if (since < 0) continue;
      g.group.visible = true;
      if (since < 1) {
        g.group.position.y = 10 * (1 - since * since);
        g.group.rotation.y += dt * 6;
      } else {
        if (!g.landed) {
          g.landed = true;
          g.group.position.y = 0;
        }
        g.group.position.y = Math.abs(Math.sin(t * 3 + g.x)) * 0.12;
        g.group.rotation.y += dt * 0.8;
      }
    }
    for (let i = this.trail.length - 1; i >= 0; i--) {
      const s = this.trail[i];
      s.life -= dt;
      s.sprite.material.opacity = Math.max(0, s.life);
      s.sprite.position.y -= dt * 0.5;
      if (s.life <= 0) {
        this.scene.remove(s.sprite);
        s.sprite.material.dispose();
        this.trail.splice(i, 1);
      }
    }
  }

  sparkle(pos) {
    const m = new THREE.SpriteMaterial({ color: 0xfff3b0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const s = new THREE.Sprite(m);
    s.position.set(pos.x + (Math.random() - 0.5), pos.y + 0.3, pos.z + 1.5 + Math.random());
    s.scale.set(0.18, 0.18, 1);
    this.scene.add(s);
    this.trail.push({ sprite: s, life: 1 });
  }

  clear() {
    for (const id of [...this.gifts.keys()]) this.removeGift(id);
    if (this.sleigh) this.sleigh.visible = false;
    this.flight = null;
  }
}
