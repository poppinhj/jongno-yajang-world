// 종로 야장 월드 - 멀티플레이 자동 검증 스크립트
// 사용법: (서버 실행 후) npm run test:bots            → http://127.0.0.1:3000 검사
//         node scripts/bot-test.js https://내도메인     → 배포 서버 검사
// 가상 친구 3명(안산/인천/거제)이 같은 방에 들어가 위치·채팅·시그널링을 주고받는지 확인한다.
import { io } from 'socket.io-client';

const BASE = (process.argv[2] || process.env.TEST_URL || `http://127.0.0.1:${process.env.PORT || 3000}`).replace(/\/$/, '');
const results = [];

function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function connectBot(name) {
  return new Promise((resolve, reject) => {
    const socket = io(BASE, { path: '/socket.io', transports: ['websocket'], forceNew: true, reconnection: false, timeout: 8000 });
    const inbox = [];
    socket.onAny((event, data) => inbox.push({ event, data }));
    socket.on('connect', () => resolve({ name, socket, inbox }));
    socket.on('connect_error', (err) => reject(new Error(`${name} 연결 실패: ${err.message}`)));
  });
}

function join(bot, roomId, avatar) {
  return new Promise((resolve) => {
    bot.socket.timeout(8000).emit('room:join', { roomId, nickname: bot.name, avatar }, (err, res) => {
      resolve(err ? { ok: false, message: 'timeout' } : res);
    });
  });
}

function received(bot, event, pred = () => true) {
  return bot.inbox.some((m) => m.event === event && pred(m.data));
}

async function main() {
  console.log(`\n종로 야장 월드 멀티플레이 검증 → ${BASE}\n`);

  // 1. 서버 실행 확인
  let health;
  try {
    const r = await fetch(`${BASE}/health`);
    health = await r.json();
  } catch (err) {
    check('1. 서버가 정상 실행된다 (/health)', false, err.message);
    return finish();
  }
  check('1. 서버가 정상 실행된다 (/health)', health.ok === true, `maxPlayers=${health.maxPlayers}`);

  // 2. 방 생성 + 초대 링크 코드
  const created = await (await fetch(`${BASE}/api/rooms`, { method: 'POST' })).json();
  check('2. 방 생성 API 가 방 코드를 돌려준다', /^[A-Z0-9]{6}$/.test(created.roomId || ''), created.roomId);
  const inviteUrl = `${BASE}/?room=${created.roomId}`;
  console.log(`      초대 링크 예시: ${inviteUrl}`);

  // 3. 친구 3명 동시 입장
  const [a, b, c] = await Promise.all([connectBot('안산친구'), connectBot('인천친구'), connectBot('거제친구')]);
  const ra = await join(a, created.roomId, 'santa');
  const rb = await join(b, created.roomId, 'rudolph');
  const rc = await join(c, created.roomId, 'student');
  check('3. 친구 3명이 같은 방에 동시 입장', ra.ok && rb.ok && rc.ok, `${ra.roomId}/${rb.roomId}/${rc.roomId}`);
  check('   초대 코드로 입장한 방이 모두 동일', ra.roomId === created.roomId && rb.roomId === created.roomId && rc.roomId === created.roomId);
  check('   마지막 입장자는 기존 2명의 정보를 받는다', rc.players?.length === 2, rc.players?.map((p) => p.nickname).join(','));

  await wait(300);
  check('4. 서로의 입장 알림을 받는다 (아바타 표시)', received(a, 'player:joined', (d) => d.nickname === '인천친구') && received(a, 'player:joined', (d) => d.nickname === '거제친구') && received(b, 'player:joined', (d) => d.nickname === '거제친구'));

  // 최대 인원까지 채운 뒤, 한 명 더는 거절되는지 확인
  const max = Number(health.maxPlayers) || 3;
  const extras = [];
  let extraOk = true;
  for (let i = 4; i <= max; i++) {
    const e = await connectBot(`친구${i}`);
    const re = await join(e, created.roomId, 'office');
    extraOk = extraOk && re.ok;
    extras.push(e);
  }
  if (max > 3) check(`   ${max}명까지 입장 가능`, extraOk);
  const d = await connectBot('초과인원');
  const rd = await join(d, created.roomId, 'office');
  check(`   최대 ${max}명 제한 (${max + 1}번째 입장 거절)`, rd.ok === false && rd.error === 'ROOM_FULL', rd.message);
  d.socket.disconnect();
  extras.forEach((e) => e.socket.disconnect());
  await wait(200);

  // 5. 위치 동기화
  a.socket.emit('player:state', { x: 1.5, y: 0, z: 10.25, ry: 1.2, anim: 'walk' });
  await wait(300);
  const posOk = [b, c].every((bot) => received(bot, 'player:state', (s) => s.id === a.socket.id && s.x === 1.5 && s.z === 10.25 && s.anim === 'walk'));
  check('5. 이동 위치가 다른 2명에게 실시간 반영', posOk);

  // 6. 채팅
  b.socket.emit('chat:send', { text: '종로에서 만나자!' });
  await wait(300);
  const chatOk = [a, b, c].every((bot) => received(bot, 'chat:message', (m) => m.text === '종로에서 만나자!' && m.nickname === '인천친구'));
  check('6. 채팅이 3명 모두에게 전달', chatOk);

  // 7. 음성 시그널링 중계 (WebRTC offer/candidate)
  c.socket.emit('rtc:signal', { to: a.socket.id, data: { description: { type: 'offer', sdp: 'v=0\r\n' } } });
  c.socket.emit('rtc:signal', { to: a.socket.id, data: { candidate: { candidate: 'candidate:1 1 udp 1 1.2.3.4 5 typ host', sdpMid: '0' } } });
  await wait(300);
  const sigOk = received(a, 'rtc:signal', (m) => m.from === c.socket.id && m.data.description?.type === 'offer') && received(a, 'rtc:signal', (m) => m.from === c.socket.id && m.data.candidate);
  const notLeaked = !received(b, 'rtc:signal');
  check('7. WebRTC 시그널이 대상에게만 중계', sigOk && notLeaked);
  const ice = await (await fetch(`${BASE}/api/ice?id=test`)).json();
  check('   ICE 서버(STUN/TURN) 설정 제공', Array.isArray(ice.iceServers) && ice.iceServers.length > 0, ice.iceServers.map((s) => [].concat(s.urls)[0]).join(', '));

  // 8. 의자 앉기 충돌 처리
  const sitA = await new Promise((r) => a.socket.emit('seat:sit', { seatId: 'seat-stall-1-0' }, r));
  const sitB = await new Promise((r) => b.socket.emit('seat:sit', { seatId: 'seat-stall-1-0' }, r));
  check('8. 의자 앉기 (같은 자리 중복 방지)', sitA.ok === true && sitB.ok === false, sitB.message);

  // 9. 퇴장 시 제거
  c.socket.disconnect();
  await wait(400);
  check('9. 접속 종료 시 다른 사람 화면에서 제거', received(a, 'player:left', (m) => m.nickname === '거제친구') && received(b, 'player:left', (m) => m.nickname === '거제친구'));

  a.socket.disconnect();
  b.socket.disconnect();
  finish();
}

function finish() {
  const fail = results.filter((r) => !r.ok).length;
  console.log(`\n결과: ${results.length - fail}/${results.length} 통과${fail ? ` (실패 ${fail}건)` : ''}\n`);
  process.exit(fail ? 1 : 0);
}

main().catch((err) => {
  console.error('검증 중 오류:', err.message);
  process.exit(1);
});
