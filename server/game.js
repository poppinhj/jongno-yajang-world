// 종로 야장 월드 - 게임 로직 (종업원 NPC, 주문 → 조리 → 서빙, 먹기, 계산, ATM, 눈싸움, 종업원과 대화)
// 방마다 서버가 상태를 갖고 있고 모든 접속자에게 같은 결과를 보낸다.
import {
  MENU,
  TABLES,
  KITCHENS,
  NPCS,
  PATROL,
  ATM,
  START_MONEY,
  ATM_AMOUNT,
  ATM_COOLDOWN_MS,
  MAX_DISHES_PER_TABLE,
  MAX_ITEMS_PER_ORDER,
  tableById,
  tableIdFromSeat,
  summarizeItems
} from '../shared/layout.js';

const NPC_SPEED = 2.4;
const TICK_MS = 100;
const NPC_BROADCAST_EVERY = 2; // 2틱(200ms)마다 위치 전송

const IDLE_LINES = [
  '어서오세요~ 따뜻한 자리 있어요!',
  '오늘 떡볶이 진짜 맛있게 됐어요~',
  '눈 온다~ 어묵 국물 한 그릇 하세요!',
  '연말엔 역시 종로 야장이죠!',
  '생맥주 시원하게 준비돼 있습니다~',
  '손님, 노가리에 마요네즈 콕 아시죠?'
];
const TALK_LINES = [
  (n) => `${n}님, 오늘은 해물파전 강추예요!`,
  (n) => `${n}님 또 오셨네~ 반가워요!`,
  (n) => `${n}님, 의자에 앉으시면 주문 받아 드릴게요~`,
  (n) => `${n}님, 광장 ATM에서 돈 찾을 수 있어요!`,
  (n) => `${n}님, 눈싸움은 적당히~ 하하`,
  (n) => `${n}님, 붕어빵은 팥이에요 슈크림이에요?`
];
const HIT_LINES = ['아이고 손님~ 장난치지 마세요!', '앗 차가워! 쟁반 떨어뜨릴 뻔!', '에헤이~ 눈덩이 맞으면 서비스 없어요!'];

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function clampLane(x) {
  return Math.max(-1.2, Math.min(1.2, x));
}

/** 골목 중앙 통로를 거쳐 이동하는 경로 */
function routeTo(from, to) {
  const path = [];
  const a = { x: clampLane(from.x), z: from.z };
  const b = { x: clampLane(to.x), z: to.z };
  if (dist(from, a) > 0.3) path.push(a);
  if (dist(a, b) > 0.3) path.push(b);
  path.push({ x: to.x, z: to.z });
  return path;
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function createGame() {
  const now = Date.now();
  return {
    npcs: NPCS.map((d, i) => {
      const k = KITCHENS[d.home].cook;
      return {
        ...d,
        x: k.x,
        z: k.z,
        ry: 0,
        anim: 'idle',
        path: [],
        task: null,
        waitUntil: now + 1500 + i * 1200,
        carrying: null,
        nextChatter: now + 8000 + i * 5000,
        greeted: new Map(),
        talkCooldown: 0
      };
    }),
    tables: new Map(TABLES.map((t) => [t.id, { dishes: [], bill: [] }])),
    orders: [],
    wallets: new Map(), // nickname → 금액 (재접속해도 유지)
    atmTimes: new Map(),
    seq: 1,
    tick: 0
  };
}

function npcPublic(n) {
  return {
    id: n.id,
    name: n.name,
    look: n.look,
    x: Math.round(n.x * 100) / 100,
    z: Math.round(n.z * 100) / 100,
    ry: Math.round(n.ry * 1000) / 1000,
    anim: n.anim,
    carrying: n.carrying
  };
}

function tableState(game, tableId) {
  const t = game.tables.get(tableId);
  const orders = game.orders
    .filter((o) => o.tableId === tableId && o.status !== 'served')
    .map((o) => ({ id: o.id, status: o.status, summary: summarizeItems(o.items), npc: o.npcName || null }));
  return {
    tableId,
    dishes: t.dishes.map((d) => ({ ...d })),
    bill: t.bill.map((b) => ({ ...b })),
    total: t.bill.reduce((s, b) => s + b.price, 0),
    orders
  };
}

export function gameSnapshot(room, player) {
  const game = room.game;
  return {
    npcs: game.npcs.map(npcPublic),
    tables: TABLES.map((t) => tableState(game, t.id)),
    money: game.wallets.get(player.nickname) ?? START_MONEY,
    atm: ATM
  };
}

export function onPlayerJoin(room, player) {
  if (!room.game.wallets.has(player.nickname)) room.game.wallets.set(player.nickname, START_MONEY);
}

function emitTable(io, room, tableId) {
  io.to(room.id).emit('table:update', tableState(room.game, tableId));
}

function say(io, room, npc, text) {
  io.to(room.id).emit('npc:say', { id: npc.id, text });
}

// ------------------------------------------------------------
// NPC 행동
// ------------------------------------------------------------
function arrived(io, room, npc, now) {
  const task = npc.task;
  if (!task) {
    npc.waitUntil = now + 2500 + Math.random() * 4000;
    if (now > npc.nextChatter && Math.random() < 0.45) {
      say(io, room, npc, pick(IDLE_LINES));
      npc.nextChatter = now + 20000 + Math.random() * 20000;
    }
    return;
  }
  const order = task.order;
  const summary = summarizeItems(order.items);
  if (task.phase === 'goTake') {
    say(io, room, npc, `네~ ${summary} 주문 받았습니다!`);
    order.status = 'accepted';
    task.phase = 'goKitchen';
    npc.waitUntil = now + 1500;
    emitTable(io, room, order.tableId);
  } else if (task.phase === 'goKitchen') {
    order.status = 'cooking';
    say(io, room, npc, '금방 만들어 드릴게요~ 지글지글!');
    task.phase = 'cooking';
    npc.waitUntil = now + Math.min(10000, 4000 + order.items.length * 1200);
    emitTable(io, room, order.tableId);
  } else if (task.phase === 'goServe') {
    const t = room.game.tables.get(order.tableId);
    for (const it of order.items) {
      if (t.dishes.length >= MAX_DISHES_PER_TABLE) break;
      const m = MENU[it.menuId];
      t.dishes.push({ id: `d${room.game.seq++}`, menuId: it.menuId, bites: m.bites, maxBites: m.bites, by: it.by });
    }
    order.status = 'served';
    npc.carrying = null;
    say(io, room, npc, `${summary} 나왔습니다~ 맛있게 드세요!`);
    io.to(room.id).emit('order:event', { type: 'served', tableId: order.tableId, summary, npc: npc.name });
    room.game.orders = room.game.orders.filter((o) => o !== order);
    emitTable(io, room, order.tableId);
    npc.task = null;
    npc.waitUntil = now + 1500;
  }
}

function continueTask(io, room, npc) {
  const task = npc.task;
  const order = task.order;
  const table = tableById(order.tableId);
  if (task.phase === 'goKitchen') {
    npc.path = routeTo(npc, KITCHENS[table.kitchen].cook);
  } else if (task.phase === 'cooking') {
    task.phase = 'goServe';
    order.status = 'serving';
    npc.carrying = order.items[0].menuId;
    npc.path = routeTo(npc, table.serve);
    emitTable(io, room, order.tableId);
  }
}

function stepNpc(io, room, npc, dt, now) {
  if (npc.path.length) {
    const t = npc.path[0];
    const dx = t.x - npc.x;
    const dz = t.z - npc.z;
    const d = Math.hypot(dx, dz);
    const step = NPC_SPEED * dt;
    if (d > 0.01) npc.ry = Math.atan2(dx, dz);
    if (d <= step) {
      npc.x = t.x;
      npc.z = t.z;
      npc.path.shift();
    } else {
      npc.x += (dx / d) * step;
      npc.z += (dz / d) * step;
    }
    npc.anim = 'walk';
    if (!npc.path.length) {
      npc.anim = 'idle';
      arrived(io, room, npc, now);
    }
    return;
  }
  npc.anim = 'idle';
  if (now < npc.waitUntil) return;
  if (npc.task) {
    continueTask(io, room, npc);
    return;
  }
  // 한가하면 골목 순찰
  let target = pick(PATROL);
  if (dist(target, npc) < 2) target = pick(PATROL);
  npc.path = routeTo(npc, target);
}

function assignOrders(io, room) {
  const game = room.game;
  for (const order of game.orders) {
    if (order.status !== 'ordered') continue;
    const table = tableById(order.tableId);
    const free = game.npcs.filter((n) => !n.task);
    if (!free.length) return;
    free.sort((a, b) => dist(a, table.serve) - dist(b, table.serve));
    const npc = free[0];
    npc.task = { order, phase: 'goTake' };
    npc.path = routeTo(npc, table.serve);
    npc.waitUntil = 0;
    order.status = 'taking';
    order.npcName = npc.name;
    say(io, room, npc, `${table.name} 손님~ 주문 받으러 갑니다!`);
    emitTable(io, room, order.tableId);
  }
}

function greetPlayers(io, room, now) {
  for (const npc of room.game.npcs) {
    if (npc.task) continue;
    for (const p of room.players.values()) {
      if (Math.hypot(p.x - npc.x, p.z - npc.z) > 2.3) continue;
      const last = npc.greeted.get(p.nickname) || 0;
      if (now - last < 120000) continue;
      npc.greeted.set(p.nickname, now);
      say(io, room, npc, `어서오세요 ${p.nickname}님! 자리 편하게 앉으세요~`);
      break;
    }
  }
}

export function startGameLoop(io, rooms) {
  let last = Date.now();
  const timer = setInterval(() => {
    const now = Date.now();
    const dt = Math.min(0.3, (now - last) / 1000);
    last = now;
    for (const room of rooms.values()) {
      if (!room.game || room.players.size === 0) continue;
      const game = room.game;
      game.tick++;
      assignOrders(io, room);
      for (const npc of game.npcs) stepNpc(io, room, npc, dt, now);
      if (game.tick % 5 === 0) greetPlayers(io, room, now);
      if (game.tick % NPC_BROADCAST_EVERY === 0) {
        io.to(room.id).volatile.emit('npc:state', game.npcs.map(npcPublic));
      }
    }
  }, TICK_MS);
  timer.unref();
  return timer;
}

// ------------------------------------------------------------
// 소켓 이벤트
// ------------------------------------------------------------
function allow(bucket, limit, windowMs) {
  const now = Date.now();
  while (bucket.length && now - bucket[0] > windowMs) bucket.shift();
  if (bucket.length >= limit) return false;
  bucket.push(now);
  return true;
}

function vec3(v) {
  if (!Array.isArray(v) || v.length !== 3) return null;
  const out = v.map(Number);
  if (!out.every((n) => Number.isFinite(n) && Math.abs(n) < 200)) return null;
  return out.map((n) => Math.round(n * 1000) / 1000);
}

function nearTable(p, table, range = 2.4) {
  if (tableIdFromSeat(p.seat) === table.id) return true;
  return Math.hypot(p.x - table.x, p.z - table.z) <= range;
}

export function registerGame(io, socket, { getRoom, getSelf }) {
  const orderTimes = [];
  const eatTimes = [];
  const throwTimes = [];
  const talkTimes = [];

  const ctx = () => {
    const room = getRoom();
    const p = getSelf();
    return room && p && room.game ? { room, p, game: room.game } : null;
  };
  const sendWallet = (game, p) => socket.emit('wallet', { money: game.wallets.get(p.nickname) ?? 0 });

  // 주문: { tableId, items: [{ menuId, qty }] }
  socket.on('order:place', (data, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const c = ctx();
    if (!c) return reply({ ok: false, message: '방에 접속되어 있지 않습니다.' });
    const { room, p, game } = c;
    if (!allow(orderTimes, 4, 10000)) return reply({ ok: false, message: '주문이 너무 빨라요. 잠시 후 다시 해 주세요.' });
    const table = tableById(String(data?.tableId || ''));
    if (!table) return reply({ ok: false, message: '없는 테이블입니다.' });
    if (tableIdFromSeat(p.seat) !== table.id) return reply({ ok: false, message: '이 테이블 의자에 앉아서 주문해 주세요.' });
    const items = [];
    for (const it of Array.isArray(data?.items) ? data.items : []) {
      const menuId = String(it?.menuId || '');
      const qty = Math.max(0, Math.min(5, Math.floor(Number(it?.qty) || 0)));
      if (!table.menu.includes(menuId) || !MENU[menuId]) continue;
      for (let i = 0; i < qty; i++) items.push({ menuId, by: p.nickname });
    }
    if (!items.length) return reply({ ok: false, message: '메뉴를 선택해 주세요.' });
    if (items.length > MAX_ITEMS_PER_ORDER) return reply({ ok: false, message: `한 번에 ${MAX_ITEMS_PER_ORDER}개까지 주문할 수 있어요.` });
    const t = game.tables.get(table.id);
    const pending = game.orders.filter((o) => o.tableId === table.id);
    const pendingItems = pending.reduce((s, o) => s + o.items.length, 0);
    if (pending.length >= 3) return reply({ ok: false, message: '아직 나오지 않은 주문이 많아요. 조금만 기다려 주세요!' });
    if (t.dishes.length + pendingItems + items.length > MAX_DISHES_PER_TABLE) {
      return reply({ ok: false, message: '테이블이 꽉 찼어요! 먼저 드시고 주문해 주세요.' });
    }
    const order = { id: game.seq++, tableId: table.id, items, status: 'ordered', createdAt: Date.now(), by: p.nickname };
    game.orders.push(order);
    for (const it of items) {
      t.bill.push({ id: `b${game.seq++}`, menuId: it.menuId, name: MENU[it.menuId].name, price: MENU[it.menuId].price, by: p.nickname });
    }
    const summary = summarizeItems(items);
    reply({ ok: true, orderId: order.id, summary });
    io.to(room.id).emit('order:event', { type: 'placed', tableId: table.id, by: p.nickname, summary });
    emitTable(io, room, table.id);
  });

  // 먹기: { tableId, dishId? }
  socket.on('table:eat', (data, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const c = ctx();
    if (!c) return reply({ ok: false });
    const { room, p, game } = c;
    if (!allow(eatTimes, 6, 4000)) return reply({ ok: false, message: '천천히 드세요~ 체해요!' });
    const table = tableById(String(data?.tableId || ''));
    if (!table) return reply({ ok: false, message: '없는 테이블입니다.' });
    if (!nearTable(p, table)) return reply({ ok: false, message: '테이블 가까이 가야 먹을 수 있어요.' });
    const t = game.tables.get(table.id);
    const dish = t.dishes.find((d) => d.id === data?.dishId) || t.dishes[0];
    if (!dish) return reply({ ok: false, message: '테이블에 음식이 없어요. 의자에 앉아서 주문해 보세요!' });
    dish.bites -= 1;
    const left = dish.bites;
    if (left <= 0) t.dishes = t.dishes.filter((d) => d !== dish);
    reply({ ok: true, menuId: dish.menuId, left, max: dish.maxBites });
    socket.to(room.id).emit('player:action', { id: p.id, nickname: p.nickname, type: 'eat', item: dish.menuId });
    emitTable(io, room, table.id);
  });

  // 계산: { tableId, mode: 'all' | 'mine' }
  socket.on('bill:pay', (data, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const c = ctx();
    if (!c) return reply({ ok: false });
    const { room, p, game } = c;
    const table = tableById(String(data?.tableId || ''));
    if (!table) return reply({ ok: false, message: '없는 테이블입니다.' });
    if (!nearTable(p, table, 3)) return reply({ ok: false, message: '테이블 가까이에서 계산해 주세요.' });
    const mode = data?.mode === 'mine' ? 'mine' : 'all';
    const t = game.tables.get(table.id);
    const items = mode === 'mine' ? t.bill.filter((b) => b.by === p.nickname) : t.bill.slice();
    const amount = items.reduce((s, b) => s + b.price, 0);
    if (!amount) return reply({ ok: false, message: '계산할 내역이 없어요.' });
    const money = game.wallets.get(p.nickname) ?? 0;
    if (money < amount) {
      return reply({ ok: false, message: `잔액이 부족해요! (지갑 ${money.toLocaleString('ko-KR')}원) 광장 ATM에서 돈을 찾으세요.` });
    }
    game.wallets.set(p.nickname, money - amount);
    const paidIds = new Set(items.map((b) => b.id));
    t.bill = t.bill.filter((b) => !paidIds.has(b.id));
    reply({ ok: true, amount, money: money - amount });
    sendWallet(game, p);
    io.to(room.id).emit('bill:paid', { tableId: table.id, tableName: table.name, payer: p.nickname, amount, mode, count: items.length });
    const npc = game.npcs.slice().sort((a, b) => dist(a, table) - dist(b, table))[0];
    if (npc) say(io, room, npc, mode === 'all' ? `${p.nickname}님이 쏘신대요~ 감사합니다! 또 오세요!` : '감사합니다~ 또 오세요!');
    emitTable(io, room, table.id);
  });

  // ATM 출금
  socket.on('atm:withdraw', (data, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const c = ctx();
    if (!c) return reply({ ok: false });
    const { p, game } = c;
    if (Math.hypot(p.x - ATM.use.x, p.z - ATM.use.z) > 2.6) return reply({ ok: false, message: 'ATM 앞에서 이용해 주세요.' });
    const last = game.atmTimes.get(p.nickname) || 0;
    const wait = ATM_COOLDOWN_MS - (Date.now() - last);
    if (wait > 0) return reply({ ok: false, message: `ATM 처리 중... ${Math.ceil(wait / 1000)}초 뒤에 다시 이용해 주세요.` });
    game.atmTimes.set(p.nickname, Date.now());
    const money = (game.wallets.get(p.nickname) ?? 0) + ATM_AMOUNT;
    game.wallets.set(p.nickname, money);
    reply({ ok: true, amount: ATM_AMOUNT, money });
    sendWallet(game, p);
  });

  // 종업원에게 말 걸기
  socket.on('npc:talk', (data) => {
    const c = ctx();
    if (!c) return;
    const { room, p, game } = c;
    if (!allow(talkTimes, 3, 5000)) return;
    const npc = game.npcs.find((n) => n.id === data?.npcId);
    if (!npc || Math.hypot(p.x - npc.x, p.z - npc.z) > 3.5) return;
    const now = Date.now();
    if (now < npc.talkCooldown) return;
    npc.talkCooldown = now + 2500;
    if (!npc.task && !npc.path.length) npc.ry = Math.atan2(p.x - npc.x, p.z - npc.z);
    say(io, room, npc, pick(TALK_LINES)(p.nickname));
  });

  // 눈싸움: 던지기 { o:[x,y,z], d:[x,y,z] }
  socket.on('snow:throw', (data) => {
    const c = ctx();
    if (!c) return;
    if (!allow(throwTimes, 4, 2000)) return;
    const o = vec3(data?.o);
    const d = vec3(data?.d);
    if (!o || !d) return;
    socket.to(c.room.id).emit('snow:throw', { id: c.p.id, o, d });
  });

  // 눈덩이 명중 { target: 플레이어 id 또는 npc id }
  socket.on('snow:hit', (data) => {
    const c = ctx();
    if (!c) return;
    const { room, p, game } = c;
    const target = String(data?.target || '');
    const player = room.players.get(target);
    const npc = game.npcs.find((n) => n.id === target);
    if (!player && !npc) return;
    if (target === p.id) return;
    io.to(room.id).emit('snow:hit', {
      from: p.id,
      fromName: p.nickname,
      target,
      targetName: player ? player.nickname : npc.name,
      npc: !!npc
    });
    if (npc) say(io, room, npc, pick(HIT_LINES));
  });
}
