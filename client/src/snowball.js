// 종로 야장 월드 - 눈싸움 (눈덩이 던지기 / 명중 판정 / 눈 튀는 효과)
import * as THREE from 'three';

const GRAVITY = -9.8;
const SPEED = 15;

export class SnowballSystem {
  constructor(scene) {
    this.scene = scene;
    this.geo = new THREE.SphereGeometry(0.12, 10, 8);
    this.mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x6a7490 });
    this.puffGeo = new THREE.SphereGeometry(0.05, 6, 4);
    this.balls = [];
    this.puffs = [];
  }

  /** 카메라가 바라보는 방향으로 던질 때의 시작점/방향 계산 */
  static aim(playerPos, camYaw, camPitch) {
    const pitch = Math.max(-0.2, Math.min(0.6, 0.28 - camPitch * 0.35));
    const d = new THREE.Vector3(-Math.sin(camYaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(camYaw) * Math.cos(pitch)).normalize();
    const o = new THREE.Vector3(playerPos.x, playerPos.y + 1.55, playerPos.z).addScaledVector(d, 0.45);
    return { o: o.toArray().map((n) => Math.round(n * 1000) / 1000), d: d.toArray().map((n) => Math.round(n * 1000) / 1000) };
  }

  spawn({ o, d, ownerId, local }) {
    const mesh = new THREE.Mesh(this.geo, this.mat);
    mesh.position.set(o[0], o[1], o[2]);
    this.scene.add(mesh);
    this.balls.push({
      mesh,
      vel: new THREE.Vector3(d[0], d[1], d[2]).multiplyScalar(SPEED),
      ownerId,
      local,
      life: 2.5
    });
  }

  splash(pos) {
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(this.puffGeo, this.mat);
      m.position.copy(pos);
      this.scene.add(m);
      this.puffs.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3),
        life: 0.5
      });
    }
  }

  /**
   * @param {number} dt
   * @param {{ targets: Array<{id:string, position:THREE.Vector3}>, isBlocked: (x:number,z:number)=>boolean, onHit: (id:string)=>void }} opts
   */
  update(dt, { targets = [], isBlocked, onHit } = {}) {
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      b.vel.y += GRAVITY * dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      b.life -= dt;
      const p = b.mesh.position;
      let done = b.life <= 0 || p.y <= 0.05 || (isBlocked && isBlocked(p.x, p.z));
      if (!done) {
        for (const t of targets) {
          if (t.id === b.ownerId) continue;
          const dy = p.y - t.position.y;
          if (dy < 0 || dy > 2.0) continue;
          if (Math.hypot(p.x - t.position.x, p.z - t.position.z) < 0.45) {
            done = true;
            if (b.local) onHit?.(t.id);
            break;
          }
        }
      }
      if (done) {
        this.splash(p);
        this.scene.remove(b.mesh);
        this.balls.splice(i, 1);
      }
    }
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const f = this.puffs[i];
      f.vel.y += GRAVITY * dt;
      f.mesh.position.addScaledVector(f.vel, dt);
      f.life -= dt;
      if (f.life <= 0) {
        this.scene.remove(f.mesh);
        this.puffs.splice(i, 1);
      }
    }
  }

  clear() {
    for (const b of this.balls) this.scene.remove(b.mesh);
    for (const f of this.puffs) this.scene.remove(f.mesh);
    this.balls = [];
    this.puffs = [];
  }
}
