// 종로 야장 월드 - 파티 기능 (아바타 꾸미기/인벤토리, 산타 선물 이벤트, 오늘의 영수증 랭킹,
// 포차 다트, 베스킨라빈스 31, 눈치게임)
import {
  HATS,
  SCARVES,
  isFreeHat,
  DARTBOARD,
  dartPrize,
  SANTA_FLIGHT_MS,
  santaSlot,
  GIFT_REWARDS,
  MAX_SAVED_MONEY,
  tableById,
  tableIdFromSeat
} from '../shared/layout.js';

export function initParty(game) {
  game.stats = new Map(); // nickname → 통계
  game.inventory = new Map(); // nickname → Set(모자 id)
  game.gifts = new Map(); // giftId → 선물
  game.lastSantaSlot = null;
  game.santaCalledAt = 0;
  game.br31 = new Map(); // tableId → 게임
  game.nunchi = new Map(); // tableId → 게임
  game.dartsAt = new Map();
}

// ------------------------------------------------------------
// 통계 (오늘의 영수증)
// ------------------------------------------------------------
const EMPTY_STATS = { bites: 0, drinks: 0, paid: 0, orders: 0, karaoke: 0, snowHits: 0, gifts: 0, darts: 0, rpsWins: 0, shots: 0, br31Loss: 0, nunchiLoss: 0 };

export function stat(game, nick, key, value = 1, mode = 'add') {
  if (!game?.stats || !nick) return;
  if (!game.stats.has(nick)) game.stats.set(nick, { ...EMPTY_STATS });
  const s = game.stats.get(nick);
  if (mode === 'max') s[key] = Math.max(s[key] || 0, value);
  else s[key] = (s[key] || 0) + value;
}

// ------------------------------------------------------------
// 인벤토리 / 꾸미기
// ------------------------------------------------------------
export function restoreInventory(game, nick, saved) {
  if (game.inventory.has(nick)) return;
  const set = new Set();
  if (Array.isArray(saved)) {
    for (const id of saved.slice(0, 20)) if (HATS.some((h) => h.id === id && !h.free)) set.add(id);
  }
  game.inventory.set(nick, set);
}

export function inventoryOf(game, nick) {
  return [...(game.inventory.get(nick) || [])];
}

export function sanitizeLook(game, nick, look) {
  const hat = String(look?.hat || 'none');
  const scarf = String(look?.scarf || 'red');
  const owned = game.inventory.get(nick) || new Set();
  return {
    hat: HATS.some((h) => h.id === hat) && (isFreeHat(hat) || owned.has(hat)) ? hat : 'none',
    scarf: SCARVES[scarf] ? scarf : 'red'
  };
}

export function partySnapshot(room, player) {
  const game = room.game;
  const now = Date.now();
  return {
    inventory: inventoryOf(game, player.nickname),
    gifts: [...game.gifts.values()].filter((g) => g.expires > now).map(publicGift),
    br31: [...game.br31.values()].map(br31Public),
    nunchi: [...game.nunchi.values()].map(nunchiPublic)
  };
}

// ------------------------------------------------------------
// 산타 선물
// ------------------------------------------------------------
function publicGift(g) {
  return { id: g.id, x: g.x, z: g.z, dropAt: g.dropAt };
}

function pickReward() {
  const total = GIFT_REWARDS.reduce((s, r) => s + r.weight, 0);
  let n = Math.random() * total;
  for (const r of GIFT_REWARDS) {
    n -= r.weight;
    if (n <= 0) return r;
  }
  return GIFT_REWARDS[0];
}

export function startSanta(io, room, by = null) {
  const game = room.game;
  const now = Date.now();
  const startAt = now + 2500;
  const gifts = [];
  for (let i = 0; i < 8; i++) {
    const t = 0.08 + 0.85 * (i / 7);
    const z = 30 - 92 * t;
    const x = z < -41 ? (Math.random() - 0.5) * 20 : (Math.random() - 0.5) * 4.4;
    const g = {
      id: `g${game.seq++}`,
      x: Math.round(x * 100) / 100,
      z: Math.round(z * 100) / 100,
      dropAt: startAt + Math.round(t * SANTA_FLIGHT_MS),
      expires: startAt + SANTA_FLIGHT_MS + 15 * 60 * 1000
    };
    game.gifts.set(g.id, g);
    gifts.push(publicGift(g));
  }
  io.to(room.id).emit('santa:start', { startAt, duration: SANTA_FLIGHT_MS, gifts, by });
}

// ------------------------------------------------------------
// 베스킨라빈스 31
// ------------------------------------------------------------
function br31Public(g) {
  const cur = g.order[g.turn];
  return {
    roundId: g.id,
    tableId: g.tableId,
    tableName: tableById(g.tableId)?.name || g.tableId,
    order: g.order.map((p) => p.name),
    turnId: cur?.id,
    turnName: cur?.name,
    count: g.count,
    last: g.last,
    deadline: g.deadline
  };
}

function br31Say(io, room, g, player, n) {
  const nums = [];
  for (let i = 1; i <= n && g.count < 31; i++) nums.push(++g.count);
  g.last = { name: player.name, nums };
  if (g.count >= 31) {
    room.game.br31.delete(g.tableId);
    stat(room.game, player.name, 'br31Loss');
    io.to(room.id).emit('br31:end', { tableId: g.tableId, loser: player.name, last: g.last });
    return;
  }
  g.turn = (g.turn + 1) % g.order.length;
  g.deadline = Date.now() + 12000;
  io.to(room.id).emit('br31:state', br31Public(g));
}

// ------------------------------------------------------------
// 눈치게임
// ------------------------------------------------------------
function nunchiPublic(g) {
  return {
    roundId: g.id,
    tableId: g.tableId,
    tableName: tableById(g.tableId)?.name || g.tableId,
    players: [...g.players.values()],
    called: g.called,
    startsAt: g.startsAt,
    endsAt: g.endsAt
  };
}

function nunchiEnd(io, room, g, losers, reason) {
  room.game.nunchi.delete(g.tableId);
  for (const n of losers) stat(room.game, n, 'nunchiLoss');
  io.to(room.id).emit('nunchi:end', { tableId: g.tableId, losers, reason, called: g.called });
}

// ------------------------------------------------------------
// 틱 (서버 게임 루프에서 호출)
// ------------------------------------------------------------
export function tickParty(io, room, now) {
  const game = room.game;
  // 크리스마스 이브 자동 산타
  const slot = santaSlot(now);
  if (slot !== null && slot !== game.lastSantaSlot) {
    game.lastSantaSlot = slot;
    startSanta(io, room);
  }
  for (const [id, g] of game.gifts) if (g.expires < now) game.gifts.delete(id);
  // 31 게임: 시간 초과 시 자동으로 1개
  for (const g of [...game.br31.values()]) {
    const cur = g.order[g.turn];
    if (!cur || !room.players.has(cur.id)) {
      g.order = g.order.filter((p) => room.players.has(p.id));
      if (g.order.length < 2) {
        game.br31.delete(g.tableId);
        io.to(room.id).emit('br31:end', { tableId: g.tableId, loser: null, last: g.last });
        continue;
      }
      g.turn = g.turn % g.order.length;
      continue;
    }
    if (now > g.deadline) br31Say(io, room, g, cur, 1);
  }
  for (const g of [...game.nunchi.values()]) {
    if (now > g.endsAt) {
      const pressed = new Set(g.called.map((c) => c.id));
      const losers = [...g.players].filter(([id]) => !pressed.has(id)).map(([, n]) => n);
      nunchiEnd(io, room, g, losers, '시간 초과! 끝까지 못 외친 사람');
    }
  }
}

// ------------------------------------------------------------
// 소켓 이벤트
// ------------------------------------------------------------
export function registerParty(io, socket, { getRoom, getSelf, say }) {
  const ctx = () => {
    const room = getRoom();
    const p = getSelf();
    return room && p && room.game ? { room, p, game: room.game } : null;
  };
  const seatedAt = (room, tableId) => [...room.players.values()].filter((x) => tableIdFromSeat(x.seat) === tableId);
  const replyOf = (ack) => (typeof ack === 'function' ? ack : () => {});

  // 꾸미기 변경
  socket.on('player:equip', (data, ack) => {
    const reply = replyOf(ack);
    const c = ctx();
    if (!c) return reply({ ok: false });
    c.p.look = sanitizeLook(c.game, c.p.nickname, data);
    reply({ ok: true, look: c.p.look });
    io.to(c.room.id).emit('player:look', { id: c.p.id, look: c.p.look });
  });

  // 선물 줍기
  socket.on('gift:pick', (data, ack) => {
    const reply = replyOf(ack);
    const c = ctx();
    if (!c) return reply({ ok: false });
    const { room, p, game } = c;
    const g = game.gifts.get(String(data?.giftId || ''));
    if (!g) return reply({ ok: false, message: '이미 누가 가져갔어요!' });
    if (Date.now() < g.dropAt + 900) return reply({ ok: false, message: '아직 떨어지는 중이에요!' });
    if (Math.hypot(p.x - g.x, p.z - g.z) > 2.4) return reply({ ok: false, message: '선물 가까이 가세요.' });
    game.gifts.delete(g.id);
    let reward = pickReward();
    const inv = game.inventory.get(p.nickname) || new Set();
    if (reward.type === 'hat' && inv.has(reward.item)) reward = { type: 'money', amount: 10000 };
    let label;
    if (reward.type === 'money') {
      const money = Math.min(MAX_SAVED_MONEY, (game.wallets.get(p.nickname) ?? 0) + reward.amount);
      game.wallets.set(p.nickname, money);
      label = `용돈 ${reward.amount.toLocaleString('ko-KR')}원`;
      socket.emit('wallet', { money });
    } else {
      inv.add(reward.item);
      game.inventory.set(p.nickname, inv);
      label = `${HATS.find((h) => h.id === reward.item)?.name || reward.item}`;
      socket.emit('inventory', { items: [...inv] });
    }
    stat(game, p.nickname, 'gifts');
    reply({ ok: true, reward: { ...reward, label } });
    io.to(room.id).emit('gift:picked', { giftId: g.id, by: p.nickname, label });
  });

  // 산타 미리 부르기 (테스트용, 방마다 10분에 한 번)
  socket.on('santa:call', (data, ack) => {
    const reply = replyOf(ack);
    const c = ctx();
    if (!c) return reply({ ok: false });
    if (Date.now() - c.game.santaCalledAt < 10 * 60 * 1000) return reply({ ok: false, message: '산타는 10분에 한 번만 부를 수 있어요.' });
    c.game.santaCalledAt = Date.now();
    reply({ ok: true });
    startSanta(io, c.room, c.p.nickname);
  });

  // 오늘의 영수증
  socket.on('stats:get', (data, ack) => {
    const reply = replyOf(ack);
    const c = ctx();
    if (!c) return reply({ ok: false });
    const rows = [...c.game.stats].map(([nickname, s]) => ({ nickname, ...s, money: c.game.wallets.get(nickname) ?? 0 }));
    reply({ ok: true, rows, online: [...c.room.players.values()].map((x) => x.nickname) });
  });

  // 다트 결과 { score }
  socket.on('darts:result', (data, ack) => {
    const reply = replyOf(ack);
    const c = ctx();
    if (!c) return reply({ ok: false });
    const { room, p, game } = c;
    if (Math.hypot(p.x - DARTBOARD.throwAt.x, p.z - DARTBOARD.throwAt.z) > 3) return reply({ ok: false, message: '다트판 앞에서 던져 주세요.' });
    const last = game.dartsAt.get(p.nickname) || 0;
    if (Date.now() - last < 15000) return reply({ ok: false, message: '다트 정리 중... 잠시 후 다시!', cooldown: true });
    game.dartsAt.set(p.nickname, Date.now());
    const score = Math.max(0, Math.min(150, Math.floor(Number(data?.score) || 0)));
    const prize = dartPrize(score);
    const money = Math.min(MAX_SAVED_MONEY, (game.wallets.get(p.nickname) ?? 0) + prize);
    game.wallets.set(p.nickname, money);
    stat(game, p.nickname, 'darts', score, 'max');
    reply({ ok: true, prize, money });
    if (prize) socket.emit('wallet', { money });
    io.to(room.id).emit('darts:done', { by: p.nickname, score, prize });
  });

  // 베스킨라빈스 31
  socket.on('br31:start', (data, ack) => {
    const reply = replyOf(ack);
    const c = ctx();
    if (!c) return reply({ ok: false });
    const { room, p, game } = c;
    const table = tableById(String(data?.tableId || ''));
    if (!table || tableIdFromSeat(p.seat) !== table.id) return reply({ ok: false, message: '테이블에 앉아서 시작해 주세요.' });
    const people = seatedAt(room, table.id);
    if (people.length < 2) return reply({ ok: false, message: '같은 테이블에 2명 이상 앉아야 해요!' });
    if (game.br31.has(table.id) || game.nunchi.has(table.id)) return reply({ ok: false, message: '이미 게임 중이에요!' });
    const order = people.map((x) => ({ id: x.id, name: x.nickname })).sort(() => Math.random() - 0.5);
    const g = { id: game.seq++, tableId: table.id, order, turn: 0, count: 0, last: null, deadline: Date.now() + 12000 };
    game.br31.set(table.id, g);
    reply({ ok: true });
    io.to(room.id).emit('br31:state', br31Public(g));
  });

  socket.on('br31:say', (data, ack) => {
    const reply = replyOf(ack);
    const c = ctx();
    if (!c) return reply({ ok: false });
    const g = [...c.game.br31.values()].find((x) => x.id === Number(data?.roundId));
    if (!g) return reply({ ok: false, message: '진행 중인 게임이 없어요.' });
    const cur = g.order[g.turn];
    if (!cur || cur.id !== c.p.id) return reply({ ok: false, message: '내 차례가 아니에요!' });
    const n = Math.floor(Number(data?.n));
    if (![1, 2, 3].includes(n)) return reply({ ok: false });
    reply({ ok: true });
    br31Say(io, c.room, g, cur, n);
  });

  // 눈치게임
  socket.on('nunchi:start', (data, ack) => {
    const reply = replyOf(ack);
    const c = ctx();
    if (!c) return reply({ ok: false });
    const { room, p, game } = c;
    const table = tableById(String(data?.tableId || ''));
    if (!table || tableIdFromSeat(p.seat) !== table.id) return reply({ ok: false, message: '테이블에 앉아서 시작해 주세요.' });
    const people = seatedAt(room, table.id);
    if (people.length < 2) return reply({ ok: false, message: '같은 테이블에 2명 이상 앉아야 해요!' });
    if (game.br31.has(table.id) || game.nunchi.has(table.id)) return reply({ ok: false, message: '이미 게임 중이에요!' });
    const now = Date.now();
    const g = {
      id: game.seq++,
      tableId: table.id,
      players: new Map(people.map((x) => [x.id, x.nickname])),
      called: [],
      lastAt: 0,
      startsAt: now + 3500,
      endsAt: now + 3500 + 10000
    };
    game.nunchi.set(table.id, g);
    reply({ ok: true });
    io.to(room.id).emit('nunchi:state', nunchiPublic(g));
  });

  socket.on('nunchi:press', (data, ack) => {
    const reply = replyOf(ack);
    const c = ctx();
    if (!c) return reply({ ok: false });
    const { room, p, game } = c;
    const g = [...game.nunchi.values()].find((x) => x.id === Number(data?.roundId));
    if (!g || !g.players.has(p.id)) return reply({ ok: false, message: '참가 중인 게임이 없어요.' });
    if (g.called.some((x) => x.id === p.id)) return reply({ ok: false, message: '이미 외쳤어요!' });
    const now = Date.now();
    reply({ ok: true });
    if (now < g.startsAt) return nunchiEnd(io, room, g, [p.nickname], '부정 출발!');
    if (g.lastAt && now - g.lastAt < 600) {
      const prev = g.called[g.called.length - 1];
      return nunchiEnd(io, room, g, [prev.name, p.nickname], '동시에 외쳤어요!');
    }
    const num = g.called.length + 1;
    g.called.push({ id: p.id, name: p.nickname, num });
    g.lastAt = now;
    io.to(room.id).emit('nunchi:state', nunchiPublic(g));
    if (g.called.length === g.players.size - 1) {
      const pressed = new Set(g.called.map((x) => x.id));
      const losers = [...g.players].filter(([id]) => !pressed.has(id)).map(([, n]) => n);
      nunchiEnd(io, room, g, losers, '마지막까지 못 외침!');
    }
  });
}
