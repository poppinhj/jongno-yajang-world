// 종로 야장 월드 - 네트워크 (Socket.IO 클라이언트)
import { io } from 'socket.io-client';

const FORWARD_EVENTS = [
  'player:joined',
  'player:left',
  'player:state',
  'chat:message',
  'player:action',
  'seat:update',
  'rtc:signal',
  'rtc:mic',
  'rtc:reset',
  'system:notice',
  'npc:state',
  'npc:say',
  'table:update',
  'order:event',
  'bill:paid',
  'wallet',
  'snow:throw',
  'snow:hit',
  'roulette:result',
  'rps:round',
  'rps:result',
  'karaoke:start',
  'karaoke:end',
  'fireworks',
  'player:look',
  'inventory',
  'santa:start',
  'gift:picked',
  'darts:done',
  'br31:state',
  'br31:end',
  'nunchi:state',
  'nunchi:end',
  'chat:whisper',
  'photo:new'
];

export class Network {
  constructor() {
    this.socket = null;
    this.handlers = new Map();
    this.joinParams = null;
    this.joined = false;
    this.selfId = null;
    this.roomId = null;
    this.lastSentAt = 0;
    this.lastSentKey = '';
  }

  /** 새 방 만들기 (REST) */
  static async createRoom() {
    const res = await fetch('/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
    if (!res.ok) {
      let message = `방을 만들지 못했습니다. (HTTP ${res.status})`;
      try {
        const body = await res.json();
        if (body.message) message = body.message;
      } catch {
        /* 무시 */
      }
      throw new Error(message);
    }
    return res.json();
  }

  on(event, fn) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event).add(fn);
    return () => this.handlers.get(event)?.delete(fn);
  }

  emitLocal(event, data) {
    for (const fn of this.handlers.get(event) || []) {
      try {
        fn(data);
      } catch (err) {
        console.error(`[network] ${event} 처리 오류`, err);
      }
    }
  }

  get id() {
    return this.socket?.id || null;
  }

  get connected() {
    return !!this.socket?.connected;
  }

  connect() {
    if (this.socket) {
      if (!this.socket.connected) this.socket.connect();
      return;
    }
    this.socket = io({
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 800,
      reconnectionDelayMax: 4000,
      timeout: 10000
    });

    for (const evt of FORWARD_EVENTS) {
      this.socket.on(evt, (data) => this.emitLocal(evt, data));
    }

    let everConnected = false;
    this.socket.on('connect', async () => {
      this.emitLocal('connection', { connected: true });
      if (everConnected && this.joinParams && this.joined) {
        // 재연결: 같은 방에 자동으로 다시 입장
        const res = await this.join(this.joinParams).catch((err) => ({ ok: false, message: err.message }));
        this.emitLocal('rejoined', res);
      }
      everConnected = true;
    });

    this.socket.on('disconnect', (reason) => {
      this.emitLocal('connection', { connected: false, reason });
    });

    this.socket.on('connect_error', (err) => {
      this.emitLocal('connect_error', err);
    });
  }

  join({ roomId, nickname, avatar, savedMoney, savedItems, look }) {
    return new Promise((resolve, reject) => {
      if (!this.socket) this.connect();
      this.socket.timeout(12000).emit('room:join', { roomId, nickname, avatar, savedMoney, savedItems, look }, (err, res) => {
        if (err) {
          reject(new Error('서버 응답이 없습니다. 인터넷 연결과 서버 주소를 확인하세요.'));
          return;
        }
        if (res?.ok) {
          this.joinParams = { roomId: res.roomId, nickname, avatar, savedMoney, savedItems, look };
          this.joined = true;
          this.selfId = res.self.id;
          this.roomId = res.roomId;
          this.lastSentKey = '';
        }
        resolve(res);
      });
    });
  }

  leave() {
    if (!this.socket) return;
    this.socket.emit('room:leave');
    this.joined = false;
    this.joinParams = null;
    this.roomId = null;
  }

  /** 위치/방향/애니메이션 전송 - 움직일 때 최대 15Hz, 가만히 있을 때 1초마다 */
  sendState(state) {
    if (!this.joined || !this.connected) return;
    const now = performance.now();
    const key = `${state.x},${state.y},${state.z},${state.ry},${state.anim}`;
    const changed = key !== this.lastSentKey;
    if ((changed && now - this.lastSentAt >= 66) || now - this.lastSentAt >= 1000) {
      this.socket.volatile.emit('player:state', state);
      this.lastSentAt = now;
      this.lastSentKey = key;
    }
  }

  chat(text) {
    if (!this.joined) return;
    this.socket.emit('chat:send', { text });
  }

  action(type, extra = {}) {
    if (!this.joined) return;
    this.socket.emit('player:action', { type, ...extra });
  }

  sit(seatId) {
    return new Promise((resolve) => {
      if (!this.joined) return resolve({ ok: false, message: '방에 접속되어 있지 않습니다.' });
      this.socket.timeout(5000).emit('seat:sit', { seatId }, (err, res) => {
        if (err) resolve({ ok: false, message: '서버 응답이 없습니다.' });
        else resolve(res);
      });
    });
  }

  leaveSeat() {
    if (this.joined) this.socket.emit('seat:leave');
  }

  /** 응답(ack)이 있는 요청: 주문, 먹기, 계산, ATM 등 */
  request(event, data = {}, timeoutMs = 6000) {
    return new Promise((resolve) => {
      if (!this.joined || !this.socket) return resolve({ ok: false, message: '방에 접속되어 있지 않습니다.' });
      this.socket.timeout(timeoutMs).emit(event, data, (err, res) => {
        if (err) resolve({ ok: false, message: '서버 응답이 없습니다. 잠시 후 다시 시도해 주세요.' });
        else resolve(res);
      });
    });
  }

  send(event, data = {}) {
    if (this.joined && this.socket?.connected) this.socket.emit(event, data);
  }

  signal(to, data) {
    if (this.socket?.connected) this.socket.emit('rtc:signal', { to, data });
  }

  mic(on) {
    if (this.joined) this.socket.emit('rtc:mic', { on: !!on });
  }

  resetPeer(to) {
    if (this.joined) this.socket.emit('rtc:reset', { to });
  }
}
