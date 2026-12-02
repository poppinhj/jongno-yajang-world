// 종로 야장 월드 - 불꽃놀이 + 새해 카운트다운 (광장 전광판, 0시 축하 연출)
import * as THREE from 'three';
import { newYearTarget } from '../../shared/layout.js';
import * as UI from './ui.js';

const FONT = '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';

function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.4, 'rgba(255,255,255,0.6)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

// ------------------------------------------------------------
// 불꽃놀이
// ------------------------------------------------------------
export class Fireworks {
  constructor(scene, { quality = 'high', audio } = {}) {
    this.scene = scene;
    this.audio = audio;
    this.count = quality === 'high' ? 140 : 80;
    this.tex = dotTexture();
    this.rockets = [];
    this.bursts = [];
    this.queue = [];
  }

  /** 시드가 같으면 모든 접속자에게 같은 모양으로 터진다 */
  show({ seed = Math.random() * 1e9, count = 4, center = { x: 0, z: -50 }, spread = 9, interval = 0.55 } = {}) {
    const rand = seeded(seed);
    for (let i = 0; i < count; i++) {
      this.queue.push({
        delay: i * interval + rand() * 0.3,
        x: center.x + (rand() - 0.5) * spread * 2,
        z: center.z + (rand() - 0.5) * spread,
        h: 11 + rand() * 6,
        hue: rand(),
        hue2: rand(),
        seed: Math.floor(rand() * 1e9)
      });
    }
  }

  launch(o) {
    const mat = new THREE.SpriteMaterial({ map: this.tex, color: 0xffd9a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
    const s = new THREE.Sprite(mat);
    s.scale.set(0.6, 0.6, 1);
    s.position.set(o.x, 0.5, o.z);
    this.scene.add(s);
    this.rockets.push({ sprite: s, o, vy: 18, life: 0 });
    this.audio?.sfx('launch');
  }

  burst(o, pos) {
    const rand = seeded(o.seed);
    const n = this.count;
    const positions = new Float32Array(n * 3);
    const colors = new Float32Array(n * 3);
    const vel = [];
    const c1 = new THREE.Color().setHSL(o.hue, 1, 0.6);
    const c2 = new THREE.Color().setHSL(o.hue2, 1, 0.65);
    for (let i = 0; i < n; i++) {
      const th = rand() * Math.PI * 2;
      const ph = Math.acos(2 * rand() - 1);
      const sp = 7 + rand() * 3;
      vel.push(new THREE.Vector3(Math.sin(ph) * Math.cos(th) * sp, Math.cos(ph) * sp, Math.sin(ph) * Math.sin(th) * sp));
      positions.set([pos.x, pos.y, pos.z], i * 3);
      const c = i % 3 === 0 ? c2 : c1;
      colors.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.7,
      map: this.tex,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.scene.add(pts);
    const light = new THREE.PointLight(c1, 60, 40, 2);
    light.position.copy(pos);
    this.scene.add(light);
    this.bursts.push({ pts, vel, life: 0, light });
    this.audio?.sfx('boom');
  }

  update(dt) {
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const q = this.queue[i];
      q.delay -= dt;
      if (q.delay <= 0) {
        this.queue.splice(i, 1);
        this.launch(q);
      }
    }
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life += dt;
      r.sprite.position.y += r.vy * dt;
      r.sprite.position.x += Math.sin(r.life * 20) * 0.02;
      if (r.sprite.position.y >= r.o.h) {
        this.burst(r.o, r.sprite.position.clone());
        this.scene.remove(r.sprite);
        r.sprite.material.dispose();
        this.rockets.splice(i, 1);
      }
    }
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life += dt;
      const arr = b.pts.geometry.attributes.position.array;
      for (let k = 0; k < b.vel.length; k++) {
        const v = b.vel[k];
        v.multiplyScalar(1 - dt * 1.4);
        v.y -= 3.2 * dt;
        arr[k * 3] += v.x * dt;
        arr[k * 3 + 1] += v.y * dt;
        arr[k * 3 + 2] += v.z * dt;
      }
      b.pts.geometry.attributes.position.needsUpdate = true;
      b.pts.material.opacity = Math.max(0, 1 - b.life / 2.4);
      b.light.intensity = Math.max(0, 60 * (1 - b.life / 0.6));
      if (b.life > 2.4) {
        this.scene.remove(b.pts);
        this.scene.remove(b.light);
        b.pts.geometry.dispose();
        b.pts.material.dispose();
        this.bursts.splice(i, 1);
      }
    }
  }

  clear() {
    for (const r of this.rockets) this.scene.remove(r.sprite);
    for (const b of this.bursts) {
      this.scene.remove(b.pts);
      this.scene.remove(b.light);
    }
    this.rockets = [];
    this.bursts = [];
    this.queue = [];
  }
}

// ------------------------------------------------------------
// 새해 카운트다운 (광장 전광판 + 화면 카운트다운 + 0시 축하)
// ------------------------------------------------------------
export class NewYear {
  /**
   * @param {{ scene: THREE.Scene, audio: any, fireworks: Fireworks, serverNow: () => number }} opts
   */
  constructor({ scene, audio, fireworks, serverNow }) {
    this.audio = audio;
    this.fireworks = fireworks;
    this.serverNow = serverNow;
    const test = Number(new URLSearchParams(location.search).get('newyear'));
    this.testTarget = Number.isFinite(test) && test > 0 ? Date.now() + test * 1000 : 0;
    this.lastSec = null;
    this.celebrated = false;
    this.barrageUntil = 0;
    this.barrageTimer = 0;

    // 전광판 (광장 입구, 골목에서 보이도록 양면)
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 160;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, side: THREE.DoubleSide });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.75), mat);
    board.position.set(0, 6.4, -41.3);
    scene.add(board);
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x2b2f36 });
    for (const x of [-2.9, 2.9]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 7.3, 8), poleMat);
      pole.position.set(x, 3.65, -41.3);
      scene.add(pole);
    }
    this.draw(['2027 새해 카운트다운', '준비 중...']);
  }

  target() {
    return this.testTarget || newYearTarget(this.serverNow());
  }

  draw(lines, color = '#ffd84f') {
    const g = this.canvas.getContext('2d');
    g.fillStyle = '#0b0b14';
    g.fillRect(0, 0, 512, 160);
    g.strokeStyle = color;
    g.lineWidth = 6;
    g.strokeRect(6, 6, 500, 148);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = color;
    g.shadowBlur = 14;
    const fit = (text, weight, size) => {
      let s = size;
      g.font = `${weight} ${s}px ${FONT}`;
      while (g.measureText(text).width > 470 && s > 18) {
        s -= 2;
        g.font = `${weight} ${s}px ${FONT}`;
      }
    };
    g.fillStyle = '#ffffff';
    fit(lines[0], 800, 34);
    g.fillText(lines[0], 256, 48);
    g.fillStyle = color;
    fit(lines[1], 900, 52);
    g.fillText(lines[1], 256, 112);
    this.tex.needsUpdate = true;
  }

  update(dt) {
    const now = this.testTarget ? Date.now() : this.serverNow();
    const target = this.target();
    const diff = target - now;
    const sec = Math.ceil(diff / 1000);

    // 0시 이후 축하 불꽃 연속
    if (this.barrageUntil > Date.now()) {
      this.barrageTimer -= dt;
      if (this.barrageTimer <= 0) {
        this.barrageTimer = 1.1;
        this.fireworks.show({ count: 3, interval: 0.3 });
      }
    }

    if (sec === this.lastSec) return;
    this.lastSec = sec;

    if (diff <= 0) {
      if (!this.celebrated && diff > -10 * 60 * 1000) this.celebrate();
      this.draw(['HAPPY NEW YEAR', '2027 새해 복 많이 받으세요!'], '#ff4fa3');
      return;
    }
    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff % 86400000) / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    const pad = (n) => String(n).padStart(2, '0');
    this.draw(['2027 새해까지', d > 0 ? `${d}일 ${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(h)}:${pad(m)}:${pad(s)}`]);

    const big = UI.$('#countdown');
    if (sec <= 10 && sec > 0) {
      big.textContent = String(sec);
      big.classList.remove('hidden', 'pulse');
      void big.offsetWidth;
      big.classList.add('pulse');
      this.audio?.sfx('countdown');
    } else if (sec <= 60 && sec > 10) {
      big.textContent = `새해까지 ${sec}초`;
      big.classList.remove('hidden', 'pulse');
      big.classList.add('small');
    } else {
      big.classList.add('hidden');
    }
    if (sec <= 10) big.classList.remove('small');
  }

  celebrate() {
    this.celebrated = true;
    const big = UI.$('#countdown');
    big.classList.add('hidden');
    const banner = UI.$('#newyear-banner');
    banner.classList.remove('hidden');
    setTimeout(() => banner.classList.add('hidden'), 12000);
    for (let i = 0; i < 3; i++) setTimeout(() => this.audio?.sfx('bell'), i * 2200);
    this.audio?.sfx('fanfare');
    this.barrageUntil = Date.now() + 45000;
    this.barrageTimer = 0;
    UI.addChatLine({ system: true, text: '2027년 새해가 밝았습니다! 새해 복 많이 받으세요!' });
  }
}
