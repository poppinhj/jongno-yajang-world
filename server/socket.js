// 종로 야장 월드 - 멀티플레이 방 / 플레이어 상태 동기화 (Socket.IO)
import crypto from 'node:crypto';
import { registerSignaling } from './webrtc.js';
import { createGame, gameSnapshot, onPlayerJoin, onPlayerLeave, registerGame, startGameLoop } from './game.js';
import { sanitizeLook } from './party.js';

function clampInt(value, def, min, max) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

export const MAX_PLAYERS = clampInt(process.env.MAX_PLAYERS, 4, 1, 8);
const ROOM_TTL_MS = clampInt(process.env.ROOM_TTL_MINUTES, 30, 1, 1440) * 60_000;

export const AVATARS = ['santa', 'rudolph', 'padding', 'office', 'student', 'snowman'];
const ANIMS = new Set(['idle', 'walk', 'run', 'sit', 'jump']);
const ACTIONS = new Set(['wave', 'cheers', 'eat', 'look', 'dance', 'emote', 'photo', 'pet', 'feed']);
const CHAT_HISTORY = 30;
const MAX_PHOTOS = 30;
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_ID_RE = /^[A-Z0-9]{4,12}$/;
const SEAT_ID_RE = /^seat-[a-z0-9-]{1,24}$/;
const ITEM_ID_RE = /^[a-z0-9-]{1,32}$/;
const WORLD_LIMIT = 80;

/** @type {Map<string, {id:string, players:Map<string, any>, seats:Map<string,string>, createdAt:number, emptySince:number|null}>} */
const rooms = new Map();

export function isValidRoomId(id) {
  return typeof id === 'string' && ROOM_ID_RE.test(id);
}

function randomRoomId(len = 6) {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  return out;
}

function makeRoom(id) {
  const room = {
    id,
    players: new Map(),
    seats: new Map(),
    createdAt: Date.now(),
    emptySince: Date.now(),
    game: createGame(),
    chat: [],
    photos: []
  };
  rooms.set(id, room);
  return room;
}

export function createRoom() {
  let id = randomRoomId();
  while (rooms.has(id)) id = randomRoomId();
  return makeRoom(id);
}

export function getRoom(id) {
  return rooms.get(id) || null;
}

// ---------- 사진 앨범 (서버 메모리, 방마다 최근 30장) ----------
export function addPhoto(roomId, { by, buf }) {
  const room = rooms.get(roomId);
  if (!room) return null;
  const photo = { id: crypto.randomUUID().slice(0, 12), by: cleanText(by, 12) || '익명', ts: Date.now(), buf };
  room.photos.push(photo);
  while (room.photos.length > MAX_PHOTOS) room.photos.shift();
  return photo;
}

export function listPhotos(roomId) {
  const room = rooms.get(roomId);
  return room ? room.photos.map((p) => ({ id: p.id, by: p.by, ts: p.ts })).reverse() : [];
}

export function getPhoto(roomId, photoId) {
  return rooms.get(roomId)?.photos.find((p) => p.id === photoId) || null;
}

export function getRoomSummary(id) {
  const room = rooms.get(id);
  if (!room) return { exists: false, roomId: id, players: 0, maxPlayers: MAX_PLAYERS };
  return {
    exists: true,
    roomId: id,
    players: room.players.size,
    maxPlayers: MAX_PLAYERS,
    nicknames: [...room.players.values()].map((p) => p.nickname)
  };
}

// 오래 비어 있는 방 정리
setInterval(() => {
  const now = Date.now();
  for (const [id, room] of rooms) {
    if (room.players.size === 0 && room.emptySince && now - room.emptySince > ROOM_TTL_MS) {
      rooms.delete(id);
    }
  }
}, 60_000).unref();

function cleanText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function num(v, min, max, def = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

function publicPlayer(p) {
  return {
    id: p.id,
    nickname: p.nickname,
    avatar: p.avatar,
    x: p.x,
    y: p.y,
    z: p.z,
    ry: p.ry,
    anim: p.anim,
    dk: p.dk || 0,
    look: p.look,
    seat: p.seat,
    mic: p.mic,
    joinedAt: p.joinedAt
  };
}

function uniqueNickname(room, nickname) {
  const names = new Set([...room.players.values()].map((p) => p.nickname));
  if (!names.has(nickname)) return nickname;
  for (let i = 2; i < 100; i++) {
    const candidate = `${nickname.slice(0, 10)}${i}`;
    if (!names.has(candidate)) return candidate;
  }
  return `${nickname.slice(0, 8)}${Math.floor(Math.random() * 1000)}`;
}

function spawnPoint(index) {
  // 종로 야장 거리 입구 (아치 앞) 에서 나란히 시작
  const offsets = [0, -1.6, 1.6, -3.2, 3.2, -0.8, 0.8, 2.4];
  return { x: offsets[index % offsets.length], y: 0, z: 19, ry: Math.PI };
}

function allowRate(bucket, limit, windowMs) {
  const now = Date.now();
  while (bucket.length && now - bucket[0] > windowMs) bucket.shift();
  if (bucket.length >= limit) return false;
  bucket.push(now);
  return true;
}

export function setupSocket(io) {
  startGameLoop(io, rooms);
  io.on('connection', (socket) => {
    socket.data.roomId = null;
    const chatTimes = [];
    const actionTimes = [];
    const seatTimes = [];

    const getRoom = () => (socket.data.roomId ? rooms.get(socket.data.roomId) : null);
    const getSelf = () => getRoom()?.players.get(socket.id) || null;

    function releaseSeat(room, player) {
      if (!player?.seat) return;
      const seatId = player.seat;
      if (room.seats.get(seatId) === player.id) {
        room.seats.delete(seatId);
        io.to(room.id).emit('seat:update', { seatId, playerId: null });
      }
      player.seat = null;
    }

    function leaveCurrentRoom(reason = 'leave') {
      const room = getRoom();
      if (!room) return;
      const player = room.players.get(socket.id);
      if (player) {
        onPlayerLeave(io, room, player);
        releaseSeat(room, player);
        room.players.delete(socket.id);
        socket.to(room.id).emit('player:left', { id: socket.id, nickname: player.nickname, reason });
      }
      socket.leave(room.id);
      socket.data.roomId = null;
      if (room.players.size === 0) room.emptySince = Date.now();
    }

    // ----- 방 입장 -----
    socket.on('room:join', (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const roomId = String(payload?.roomId || '').toUpperCase().trim();
        if (!isValidRoomId(roomId)) {
          return reply({ ok: false, error: 'INVALID_ROOM_ID', message: '방 코드가 올바르지 않습니다. (영문/숫자 4~12자)' });
        }
        let nickname = cleanText(payload?.nickname, 12);
        if (!nickname) return reply({ ok: false, error: 'INVALID_NICKNAME', message: '닉네임을 입력해 주세요. (1~12자)' });
        const avatar = AVATARS.includes(payload?.avatar) ? payload.avatar : AVATARS[0];

        if (socket.data.roomId) leaveCurrentRoom('switch');

        // 초대 링크가 서버 재시작 후에도 동작하도록, 없는 방이면 같은 코드로 새로 만든다.
        const room = rooms.get(roomId) || makeRoom(roomId);
        if (room.players.size >= MAX_PLAYERS) {
          return reply({
            ok: false,
            error: 'ROOM_FULL',
            message: `방이 가득 찼습니다. (최대 ${MAX_PLAYERS}명)`
          });
        }

        nickname = uniqueNickname(room, nickname);
        const spawn = spawnPoint(room.players.size);
        const player = {
          id: socket.id,
          nickname,
          avatar,
          x: spawn.x,
          y: spawn.y,
          z: spawn.z,
          ry: spawn.ry,
          anim: 'idle',
          seat: null,
          mic: false,
          joinedAt: Date.now()
        };

        const others = [...room.players.values()].map(publicPlayer);
        room.players.set(socket.id, player);
        onPlayerJoin(room, player, payload?.savedMoney, payload?.savedItems);
        player.look = sanitizeLook(room.game, player.nickname, payload?.look);
        room.emptySince = null;
        socket.join(room.id);
        socket.data.roomId = room.id;

        reply({
          ok: true,
          roomId: room.id,
          maxPlayers: MAX_PLAYERS,
          self: publicPlayer(player),
          players: others,
          seats: Object.fromEntries(room.seats),
          game: gameSnapshot(room, player),
          chat: room.chat.slice(-CHAT_HISTORY),
          photos: room.photos.length,
          serverTime: Date.now()
        });
        socket.to(room.id).emit('player:joined', publicPlayer(player));
      } catch (err) {
        console.error('[room:join]', err);
        reply({ ok: false, error: 'SERVER_ERROR', message: '서버 오류가 발생했습니다.' });
      }
    });

    socket.on('room:leave', () => leaveCurrentRoom('leave'));

    // ----- 위치 / 방향 / 애니메이션 동기화 -----
    socket.on('player:state', (s) => {
      const room = getRoom();
      const p = room?.players.get(socket.id);
      if (!p || !s || typeof s !== 'object') return;
      p.x = num(s.x, -WORLD_LIMIT, WORLD_LIMIT, p.x);
      p.y = num(s.y, -2, 6, p.y);
      p.z = num(s.z, -WORLD_LIMIT, WORLD_LIMIT, p.z);
      p.ry = num(s.ry, -Math.PI * 4, Math.PI * 4, p.ry);
      p.anim = ANIMS.has(s.anim) ? s.anim : 'idle';
      p.dk = Math.round(num(s.dk, 0, 10, 0));
      socket.to(room.id).volatile.emit('player:state', {
        id: p.id,
        x: p.x,
        y: p.y,
        z: p.z,
        ry: p.ry,
        anim: p.anim,
        dk: p.dk
      });
    });

    // ----- 텍스트 채팅 -----
    socket.on('chat:send', (msg) => {
      const room = getRoom();
      const p = room?.players.get(socket.id);
      if (!p) return;
      const text = cleanText(typeof msg === 'string' ? msg : msg?.text, 200);
      if (!text) return;
      if (!allowRate(chatTimes, 6, 5000)) {
        socket.emit('system:notice', { type: 'warn', message: '채팅을 너무 빠르게 보내고 있어요. 잠시 후 다시 보내 주세요.' });
        return;
      }
      const message = { id: crypto.randomUUID(), from: p.id, nickname: p.nickname, text, ts: Date.now() };
      room.chat.push(message);
      while (room.chat.length > CHAT_HISTORY) room.chat.shift();
      io.to(room.id).emit('chat:message', message);
    });

    // ----- 귓속말 (받는 사람과 보낸 사람만 보임) -----
    socket.on('chat:whisper', (msg, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      const room = getRoom();
      const p = room?.players.get(socket.id);
      if (!p) return reply({ ok: false });
      const text = cleanText(msg?.text, 200);
      const toKey = cleanText(msg?.to, 40);
      if (!text || !toKey) return reply({ ok: false, message: '받는 사람과 내용을 입력해 주세요.' });
      if (!allowRate(chatTimes, 6, 5000)) return reply({ ok: false, message: '너무 빠르게 보내고 있어요.' });
      const target = room.players.get(toKey) || [...room.players.values()].find((x) => x.nickname === toKey);
      if (!target) return reply({ ok: false, message: `'${toKey}'님을 찾을 수 없어요.` });
      if (target.id === p.id) return reply({ ok: false, message: '나에게는 귓속말을 보낼 수 없어요.' });
      const out = { id: crypto.randomUUID(), from: p.id, fromName: p.nickname, to: target.id, toName: target.nickname, text, ts: Date.now() };
      io.to(target.id).emit('chat:whisper', out);
      socket.emit('chat:whisper', out);
      reply({ ok: true });
    });

    // ----- 상호작용 (인사, 건배, 먹기, 구경) -----
    socket.on('player:action', (a) => {
      const room = getRoom();
      const p = room?.players.get(socket.id);
      if (!p || !a || !ACTIONS.has(a.type)) return;
      if (!allowRate(actionTimes, 8, 3000)) return;
      const out = { id: p.id, nickname: p.nickname, type: a.type };
      if (typeof a.target === 'string' && room.players.has(a.target)) out.target = a.target;
      if (typeof a.item === 'string' && ITEM_ID_RE.test(a.item)) out.item = a.item;
      socket.to(room.id).emit('player:action', out);
    });

    // ----- 의자 앉기 -----
    socket.on('seat:sit', (data, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      const room = getRoom();
      const p = room?.players.get(socket.id);
      const seatId = String(data?.seatId || '');
      if (!p || !SEAT_ID_RE.test(seatId)) return reply({ ok: false, message: '앉을 수 없는 자리입니다.' });
      if (!allowRate(seatTimes, 10, 5000)) return reply({ ok: false, message: '잠시 후 다시 시도해 주세요.' });
      const owner = room.seats.get(seatId);
      if (owner && owner !== p.id) {
        const ownerName = room.players.get(owner)?.nickname || '다른 사람';
        return reply({ ok: false, message: `${ownerName}님이 이미 앉아 있어요.` });
      }
      if (p.seat && p.seat !== seatId) releaseSeat(room, p);
      room.seats.set(seatId, p.id);
      p.seat = seatId;
      io.to(room.id).emit('seat:update', { seatId, playerId: p.id });
      reply({ ok: true, seatId });
    });

    socket.on('seat:leave', () => {
      const room = getRoom();
      const p = room?.players.get(socket.id);
      if (room && p) releaseSeat(room, p);
    });

    // ----- WebRTC 음성 시그널링 -----
    registerSignaling(socket, { getRoom, getSelf });

    // ----- 종업원 / 주문 / 계산 / ATM / 눈싸움 -----
    registerGame(io, socket, { getRoom, getSelf });

    socket.on('disconnect', (reason) => {
      leaveCurrentRoom(reason === 'client namespace disconnect' ? 'leave' : 'disconnect');
    });
  });
}
