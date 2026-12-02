// 종로 야장 월드 - WebRTC 음성 채팅 지원
// 1) ICE 서버(STUN/TURN) 설정 제공  2) Socket.IO 를 통한 시그널링(offer/answer/candidate) 중계
import crypto from 'node:crypto';

function list(value) {
  return String(value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const DEFAULT_STUN = 'stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302,stun:stun.cloudflare.com:3478';

/**
 * 클라이언트가 RTCPeerConnection 에 넣을 iceServers 배열을 만든다.
 * - STUN_URLS: 쉼표 구분 STUN 주소 (기본: Google / Cloudflare 공개 STUN)
 * - TURN_URLS: 쉼표 구분 TURN 주소 (예: turn:turn.example.com:3478,turns:turn.example.com:5349)
 * - TURN_SECRET: coturn 의 static-auth-secret (시간 제한 자격 증명 자동 생성, 권장)
 * - TURN_USERNAME / TURN_CREDENTIAL: 고정 계정 방식 (Metered 등 외부 TURN 서비스)
 */
// Metered.ca 무료 TURN: METERED_APP(앱 이름) + METERED_API_KEY 만 넣으면 자격 증명을 자동으로 받아온다.
let meteredCache = { at: 0, servers: null };

function meteredHost() {
  const app = String(process.env.METERED_APP || '').trim();
  if (!app) return '';
  return app.includes('.') ? app.replace(/^https?:\/\//, '').replace(/\/.*$/, '') : `${app}.metered.live`;
}

async function meteredServers() {
  const host = meteredHost();
  const key = process.env.METERED_API_KEY;
  if (!host || !key) return [];
  if (meteredCache.servers && Date.now() - meteredCache.at < 10 * 60 * 1000) return meteredCache.servers;
  try {
    const res = await fetch(`https://${host}/api/v1/turn/credentials?apiKey=${encodeURIComponent(key)}`, {
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list = await res.json();
    if (!Array.isArray(list)) throw new Error('응답 형식 오류');
    meteredCache = { at: Date.now(), servers: list };
    return list;
  } catch (err) {
    console.warn('[TURN] Metered 자격 증명을 받지 못했습니다:', err.message);
    return meteredCache.servers || [];
  }
}

/** STUN + 고정 TURN + Metered TURN 을 합친 목록 */
export async function getIceServers(userId = 'guest') {
  return [...getStaticIceServers(userId), ...(await meteredServers())];
}

export function getStaticIceServers(userId = 'guest') {
  const servers = [];
  const stun = list(process.env.STUN_URLS || DEFAULT_STUN);
  if (stun.length) servers.push({ urls: stun });

  const turn = list(process.env.TURN_URLS);
  if (turn.length) {
    if (process.env.TURN_SECRET) {
      const ttl = Number(process.env.TURN_TTL_SECONDS) || 86_400;
      const safeId = String(userId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'guest';
      const username = `${Math.floor(Date.now() / 1000) + ttl}:${safeId}`;
      const credential = crypto.createHmac('sha1', process.env.TURN_SECRET).update(username).digest('base64');
      servers.push({ urls: turn, username, credential });
    } else if (process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL) {
      servers.push({ urls: turn, username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
    } else {
      servers.push({ urls: turn });
    }
  }
  return servers;
}

export function describeIceConfig() {
  const turn = list(process.env.TURN_URLS);
  const stunCount = list(process.env.STUN_URLS || DEFAULT_STUN).length;
  if (meteredHost() && process.env.METERED_API_KEY) {
    return `STUN ${stunCount}개 + Metered TURN (${meteredHost()})${turn.length ? ` + TURN ${turn.length}개` : ''}`;
  }
  if (!turn.length) {
    return `STUN ${stunCount}개, TURN 없음 (LTE/5G 등 일부 망에서는 음성 연결이 실패할 수 있음 → README 의 TURN 설정 참고)`;
  }
  const mode = process.env.TURN_SECRET ? '시간제한 인증(secret)' : process.env.TURN_USERNAME ? '고정 계정' : '인증 없음';
  return `STUN ${stunCount}개, TURN ${turn.length}개 (${mode})`;
}

const SIGNAL_LIMIT_PER_10S = 400;
const MAX_SIGNAL_BYTES = 30_000;

/**
 * 같은 방에 있는 플레이어끼리만 시그널을 중계한다.
 * 클라이언트 → 서버: 'rtc:signal' { to, data: { description? , candidate? } }
 * 서버 → 대상:        'rtc:signal' { from, data }
 */
export function registerSignaling(socket, { getRoom, getSelf }) {
  const times = [];

  socket.on('rtc:signal', (msg) => {
    const room = getRoom();
    if (!room || !msg || typeof msg.to !== 'string' || msg.to === socket.id) return;
    if (!room.players.has(msg.to) || !room.players.has(socket.id)) return;
    const data = msg.data;
    if (!data || typeof data !== 'object') return;

    const hasDescription = data.description && typeof data.description.type === 'string' && typeof data.description.sdp === 'string';
    const hasCandidate = 'candidate' in data;
    if (!hasDescription && !hasCandidate) return;

    let size = 0;
    try {
      size = JSON.stringify(data).length;
    } catch {
      return;
    }
    if (size > MAX_SIGNAL_BYTES) return;

    const now = Date.now();
    while (times.length && now - times[0] > 10_000) times.shift();
    if (times.length >= SIGNAL_LIMIT_PER_10S) return;
    times.push(now);

    socket.to(msg.to).emit('rtc:signal', { from: socket.id, data });
  });

  // 마이크 ON/OFF 상태를 방 전체에 알림 (접속자 목록 표시용)
  socket.on('rtc:mic', (state) => {
    const room = getRoom();
    const self = getSelf();
    if (!room || !self) return;
    self.mic = !!state?.on;
    socket.to(room.id).emit('rtc:mic', { id: socket.id, on: self.mic });
  });

  // 상대방에게 연결을 처음부터 다시 맺자고 요청 (연결 실패 복구용)
  socket.on('rtc:reset', (msg) => {
    const room = getRoom();
    if (!room || typeof msg?.to !== 'string' || !room.players.has(msg.to)) return;
    socket.to(msg.to).emit('rtc:reset', { from: socket.id });
  });
}
