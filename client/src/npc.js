// 종로 야장 월드 - 종업원 NPC 표시 (위치/행동은 서버가 결정하고, 클라이언트는 보간해서 그린다)
import * as THREE from 'three';
import { Avatar } from './player.js';

function angleLerp(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export class NpcManager {
  constructor(world) {
    this.world = world;
    this.npcs = new Map();
  }

  /** 입장 시 전체 목록 */
  load(list = []) {
    this.clear();
    for (const n of list) this.upsert(n, true);
  }

  upsert(n, snap = false) {
    let npc = this.npcs.get(n.id);
    if (!npc) {
      const avatar = new Avatar(n.look, n.name, { npc: true });
      avatar.root.position.set(n.x, 0, n.z);
      avatar.root.rotation.y = n.ry || 0;
      this.world.scene.add(avatar.root);
      npc = { id: n.id, name: n.name, avatar, target: new THREE.Vector3(n.x, 0, n.z), ry: n.ry || 0 };
      this.npcs.set(n.id, npc);
    }
    npc.target.set(n.x, 0, n.z);
    npc.ry = n.ry || 0;
    npc.avatar.anim = n.anim === 'walk' ? 'walk' : 'idle';
    npc.avatar.setCarrying(n.carrying || null, this.world.makeFood);
    if (snap) npc.avatar.root.position.copy(npc.target);
  }

  setStates(list) {
    if (!Array.isArray(list)) return;
    for (const n of list) this.upsert(n);
  }

  say(id, text) {
    this.npcs.get(id)?.avatar.say(text, 4.5);
  }

  hit(id) {
    this.npcs.get(id)?.avatar.playAction('hit', 0.9);
  }

  nearest(pos, maxDist) {
    let best = null;
    let bd = maxDist;
    for (const n of this.npcs.values()) {
      const p = n.avatar.root.position;
      const d = Math.hypot(p.x - pos.x, p.z - pos.z);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best ? { npc: best, dist: bd } : null;
  }

  /** 눈덩이 충돌 판정용 */
  targets() {
    return [...this.npcs.values()].map((n) => ({ id: n.id, position: n.avatar.root.position }));
  }

  update(dt) {
    for (const n of this.npcs.values()) {
      const root = n.avatar.root;
      if (root.position.distanceTo(n.target) > 5) root.position.copy(n.target);
      else root.position.lerp(n.target, 1 - Math.exp(-dt * 8));
      root.rotation.y = angleLerp(root.rotation.y, n.ry, 1 - Math.exp(-dt * 8));
      n.avatar.update(dt);
    }
  }

  clear() {
    for (const n of this.npcs.values()) n.avatar.dispose();
    this.npcs.clear();
  }
}
