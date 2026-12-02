// 종로 야장 월드 - 주문 / 테이블 음식 / 먹기 / 계산 / 지갑
import { MENU, tableById, formatWon } from '../../shared/layout.js';
import * as UI from './ui.js';

const ORDER_STATUS = {
  ordered: '종업원 부르는 중',
  taking: '종업원이 주문 받으러 오는 중',
  accepted: '주문 접수 완료',
  cooking: '조리 중',
  serving: '서빙 중'
};

export class Dining {
  /**
   * @param {{ world: any, net: import('./network.js').Network, getSelfName: () => string }} opts
   */
  constructor({ world, net, getSelfName, onMoney, audio }) {
    this.world = world;
    this.net = net;
    this.getSelfName = getSelfName;
    this.onMoney = onMoney;
    this.audio = audio;
    this.tables = new Map();
    this.meshes = new Map();
    this.money = 0;
    this.currentTable = null;
    this.openModal = null; // { type: 'menu'|'bill', tableId }
  }

  load(snapshot) {
    this.clear();
    for (const t of snapshot?.tables || []) this.apply(t);
    this.setMoney(snapshot?.money ?? 0);
  }

  apply(t) {
    this.tables.set(t.tableId, t);
    this.renderDishes(t);
    if (t.tableId === this.currentTable) this.renderBar();
    if (this.openModal?.type === 'bill' && this.openModal.tableId === t.tableId && UI.isModalOpen()) this.openBill(t.tableId);
  }

  setMoney(money) {
    this.money = money;
    const el = UI.$('#wallet-amount');
    if (el) el.textContent = formatWon(money);
    this.onMoney?.(money);
  }

  dishCount(tableId) {
    return this.tables.get(tableId)?.dishes.length || 0;
  }

  billTotal(tableId) {
    return this.tables.get(tableId)?.total || 0;
  }

  /** 서 있을 때 가까운 테이블 중 음식이 있는 곳 */
  nearestTableWithDishes(pos, range = 1.9) {
    let best = null;
    let bd = range;
    for (const t of this.world.tables) {
      if (!this.dishCount(t.id)) continue;
      const d = Math.hypot(pos.x - t.x, pos.z - t.z);
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
    return best ? { table: best, dist: bd } : null;
  }

  renderDishes(t) {
    const table = tableById(t.tableId);
    if (!table) return;
    const ids = new Set(t.dishes.map((d) => d.id));
    for (const [id, m] of this.meshes) {
      if (m.userData.tableId === t.tableId && !ids.has(id)) {
        this.world.scene.remove(m);
        m.traverse((o) => o.geometry?.dispose());
        this.meshes.delete(id);
      }
    }
    const n = t.dishes.length;
    t.dishes.forEach((d, i) => {
      let m = this.meshes.get(d.id);
      if (!m) {
        m = this.world.makeFood(d.menuId);
        m.userData.tableId = t.tableId;
        this.world.scene.add(m);
        this.meshes.set(d.id, m);
      }
      const ang = (i / Math.max(1, n)) * Math.PI * 2 + 0.4;
      const r = n === 1 ? 0 : 0.27;
      m.position.set(table.x + Math.cos(ang) * r, 0.75, table.z + Math.sin(ang) * r);
      m.scale.setScalar(0.62 * (0.55 + (0.45 * d.bites) / d.maxBites));
    });
  }

  // ---------- 착석 시 하단 테이블 바 ----------
  setCurrentTable(tableId) {
    this.currentTable = tableId;
    if (tableId) {
      UI.show('#table-bar');
      this.renderBar();
    } else {
      UI.hide('#table-bar');
    }
  }

  renderBar() {
    const id = this.currentTable;
    if (!id) return;
    const table = tableById(id);
    const t = this.tables.get(id) || { dishes: [], total: 0, orders: [] };
    UI.$('#tb-name').textContent = table?.name || id;
    const pending = t.orders || [];
    UI.$('#tb-status').textContent = pending.length
      ? pending.map((o) => `${o.summary} · ${ORDER_STATUS[o.status] || o.status}`).join(' / ')
      : t.dishes.length
        ? `테이블 음식 ${t.dishes.length}접시`
        : '메뉴를 보고 주문해 보세요!';
    UI.$('#tb-eat').textContent = `먹기 (${t.dishes.length})`;
    UI.$('#tb-eat').disabled = t.dishes.length === 0;
    UI.$('#tb-bill').textContent = t.total ? `계산 ${formatWon(t.total)}` : '계산서';
  }

  // ---------- 주문 ----------
  openMenu(tableId) {
    const table = tableById(tableId);
    if (!table) return;
    const cart = new Map();
    this.openModal = { type: 'menu', tableId };
    UI.openModal(`${table.name} 메뉴판`, (body) => {
      const list = document.createElement('ul');
      list.className = 'menu-list order';
      const totalEl = document.createElement('b');
      const refreshTotal = () => {
        let sum = 0;
        let cnt = 0;
        for (const [id, q] of cart) {
          sum += MENU[id].price * q;
          cnt += q;
        }
        totalEl.textContent = cnt ? `${cnt}개 · ${formatWon(sum)}` : '메뉴를 골라 주세요';
      };
      for (const menuId of table.menu) {
        const m = MENU[menuId];
        const li = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = `${m.name}`;
        const price = document.createElement('span');
        price.className = 'price';
        price.textContent = formatWon(m.price);
        const qtyBox = document.createElement('span');
        qtyBox.className = 'qty';
        const minus = document.createElement('button');
        minus.type = 'button';
        minus.textContent = '−';
        const qty = document.createElement('b');
        qty.textContent = '0';
        const plus = document.createElement('button');
        plus.type = 'button';
        plus.textContent = '+';
        const set = (v) => {
          const total = [...cart.values()].reduce((s, q) => s + q, 0) - (cart.get(menuId) || 0);
          const nv = Math.max(0, Math.min(5, v, 6 - total));
          if (nv) cart.set(menuId, nv);
          else cart.delete(menuId);
          qty.textContent = String(nv);
          refreshTotal();
        };
        minus.addEventListener('click', () => set((cart.get(menuId) || 0) - 1));
        plus.addEventListener('click', () => set((cart.get(menuId) || 0) + 1));
        qtyBox.append(minus, qty, plus);
        li.append(name, price, qtyBox);
        list.appendChild(li);
      }
      const foot = document.createElement('div');
      foot.className = 'modal-actions spread';
      refreshTotal();
      const orderBtn = document.createElement('button');
      orderBtn.type = 'button';
      orderBtn.className = 'btn primary';
      orderBtn.textContent = '주문하기';
      orderBtn.addEventListener('click', async () => {
        if (!cart.size) {
          UI.toast('메뉴를 먼저 골라 주세요.', 'warn', 1800);
          return;
        }
        orderBtn.disabled = true;
        const items = [...cart].map(([menuId, qtyN]) => ({ menuId, qty: qtyN }));
        const res = await this.net.request('order:place', { tableId, items });
        orderBtn.disabled = false;
        if (res?.ok) {
          UI.closeModal();
          UI.toast(`주문 완료! ${res.summary} · 종업원이 곧 와요`, 'info', 3000);
        } else {
          UI.toast(res?.message || '주문하지 못했어요.', 'warn', 3500);
        }
      });
      foot.append(totalEl, orderBtn);
      const tip = document.createElement('p');
      tip.className = 'modal-desc small';
      tip.textContent = '종업원이 주문을 받으러 오고, 조리가 끝나면 테이블로 가져다줘요. 계산은 나갈 때 계산서에서!';
      body.append(list, foot, tip);
    });
  }

  // ---------- 계산 ----------
  openBill(tableId) {
    const table = tableById(tableId);
    const t = this.tables.get(tableId) || { bill: [], total: 0 };
    const me = this.getSelfName();
    const mine = t.bill.filter((b) => b.by === me).reduce((s, b) => s + b.price, 0);
    this.openModal = { type: 'bill', tableId };
    UI.openModal(`${table?.name || tableId} 계산서`, (body) => {
      if (!t.bill.length) {
        const p = document.createElement('p');
        p.className = 'modal-desc';
        p.textContent = '아직 계산할 내역이 없어요. 의자에 앉아 메뉴판에서 주문해 보세요!';
        body.appendChild(p);
        return;
      }
      const list = document.createElement('ul');
      list.className = 'menu-list';
      for (const b of t.bill) {
        const li = document.createElement('li');
        const a = document.createElement('span');
        a.textContent = `${b.name} · ${b.by}`;
        const c = document.createElement('span');
        c.textContent = formatWon(b.price);
        li.append(a, c);
        list.appendChild(li);
      }
      const sum = document.createElement('p');
      sum.className = 'bill-sum';
      sum.textContent = `합계 ${formatWon(t.total)}  ·  내 주문 ${formatWon(mine)}  ·  내 지갑 ${formatWon(this.money)}`;
      const actions = document.createElement('div');
      actions.className = 'modal-actions';
      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'btn primary';
      allBtn.textContent = `내가 쏜다! (${formatWon(t.total)})`;
      allBtn.addEventListener('click', () => this.pay(tableId, 'all'));
      actions.appendChild(allBtn);
      if (mine && mine !== t.total) {
        const mineBtn = document.createElement('button');
        mineBtn.type = 'button';
        mineBtn.className = 'btn';
        mineBtn.textContent = `내 것만 (${formatWon(mine)})`;
        mineBtn.addEventListener('click', () => this.pay(tableId, 'mine'));
        actions.appendChild(mineBtn);
      }
      body.append(list, sum, actions);
    });
  }

  async pay(tableId, mode) {
    const res = await this.net.request('bill:pay', { tableId, mode });
    if (res?.ok) {
      this.setMoney(res.money);
      this.audio?.sfx('cash');
      UI.closeModal();
      UI.toast(`${formatWon(res.amount)} 계산 완료! 남은 돈 ${formatWon(res.money)}`, 'info', 3000);
    } else {
      UI.toast(res?.message || '계산하지 못했어요.', 'warn', 4000);
    }
  }

  // ---------- 먹기 ----------
  async eat(tableId, avatar) {
    const res = await this.net.request('table:eat', { tableId });
    if (!res?.ok) {
      UI.toast(res?.message || '먹을 수 없어요.', 'warn', 2200);
      return null;
    }
    const m = MENU[res.menuId];
    avatar.playAction('eat', 1.4);
    avatar.say(res.left > 0 ? `${m.line} (${res.left}/${res.max})` : `${m.name} 다 먹었다! 배부르다~`, 3);
    this.audio?.sfx(m.kind === 'drink' ? 'drink' : 'eat');
    return res;
  }

  clear() {
    for (const m of this.meshes.values()) {
      this.world.scene.remove(m);
      m.traverse((o) => o.geometry?.dispose());
    }
    this.meshes.clear();
    this.tables.clear();
    this.setCurrentTable(null);
  }
}
