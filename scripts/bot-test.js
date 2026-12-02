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

  // 10. 종업원 / 주문 / 서빙 / 먹기 / 계산 / ATM / 눈싸움
  check('10. 종업원 NPC 위치가 실시간 전송된다', received(a, 'npc:state', (list) => Array.isArray(list) && list.length >= 3));
  check('    입장 시 지갑/테이블/종업원 정보를 받는다', ra.game?.money > 0 && ra.game?.tables?.length >= 8 && ra.game?.npcs?.length >= 3, `지갑 ${ra.game?.money}원`);
  const emit = (bot, ev, data) => new Promise((r) => bot.socket.timeout(5000).emit(ev, data, (err, res) => r(err ? { ok: false, message: 'timeout' } : res)));
  const notSeated = await emit(b, 'order:place', { tableId: 'stall-1', items: [{ menuId: 'tteokbokki', qty: 1 }] });
  check('    앉지 않으면 주문 불가', notSeated.ok === false, notSeated.message);
  const order = await emit(a, 'order:place', { tableId: 'stall-1', items: [{ menuId: 'tteokbokki', qty: 1 }, { menuId: 'soju', qty: 1 }] });
  check('11. 의자에 앉아 주문하기', order.ok === true, order.summary || order.message);
  console.log('      종업원이 주문을 받고 조리해서 가져오는 중... (최대 60초)');
  const t0 = Date.now();
  while (Date.now() - t0 < 60000 && !received(b, 'order:event', (e) => e.type === 'served' && e.tableId === 'stall-1')) await wait(500);
  const served = received(b, 'order:event', (e) => e.type === 'served' && e.tableId === 'stall-1');
  const npcSaid = a.inbox.filter((m) => m.event === 'npc:say').map((m) => m.data.text);
  check('12. 종업원이 주문 접수 → 조리 → 서빙', served, `${Math.round((Date.now() - t0) / 1000)}초, 대사 ${npcSaid.length}개`);
  const lastTable = [...a.inbox].reverse().find((m) => m.event === 'table:update' && m.data.tableId === 'stall-1')?.data;
  check('    테이블에 음식이 놓이고 계산서가 쌓인다', lastTable?.dishes?.length === 2 && lastTable?.total === 10000, `접시 ${lastTable?.dishes?.length}, 합계 ${lastTable?.total}`);
  const eat = await emit(a, 'table:eat', { tableId: 'stall-1' });
  check('13. 음식 먹기 (한 입씩 줄어듦)', eat.ok === true && eat.left === eat.max - 1, `${eat.menuId} ${eat.left}/${eat.max}`);
  await wait(200);
  check('    다른 사람에게 먹는 모습 전달', received(b, 'player:action', (x) => x.type === 'eat' && x.id === a.socket.id));
  const payFar = await emit(b, 'bill:pay', { tableId: 'stall-1', mode: 'all' });
  check('    멀리서는 계산 불가', payFar.ok === false, payFar.message);
  const pay = await emit(a, 'bill:pay', { tableId: 'stall-1', mode: 'all' });
  check('14. 계산하기 (내가 쏜다)', pay.ok === true && pay.amount === 10000 && pay.money === (ra.game?.money || 0) - 10000, `${pay.amount}원 결제, 잔액 ${pay.money}`);
  await wait(200);
  check('    계산 알림이 모두에게 전달', received(b, 'bill:paid', (x) => x.payer === '안산친구' && x.amount === 10000));
  const atmFar = await emit(a, 'atm:withdraw', {});
  check('    ATM 은 광장 ATM 앞에서만', atmFar.ok === false, atmFar.message);
  b.socket.emit('player:state', { x: -12.3, y: 0, z: -47, ry: 0, anim: 'idle' });
  await wait(150);
  const atm = await emit(b, 'atm:withdraw', {});
  check('15. ATM 에서 돈 찾기', atm.ok === true && atm.amount > 0, `+${atm.amount}원, 잔액 ${atm.money}`);
  a.socket.emit('snow:throw', { o: [0, 1.5, 0], d: [0, 0.2, -1] });
  a.socket.emit('snow:hit', { target: b.socket.id });
  await wait(300);
  check('16. 눈싸움 (던지기 + 명중 전달)', received(b, 'snow:throw', (x) => x.id === a.socket.id) && received(b, 'snow:hit', (x) => x.target === b.socket.id && x.fromName === '안산친구'));
  a.socket.emit('player:state', { x: 1, y: 1.2, z: 5, ry: 0, anim: 'jump' });
  await wait(250);
  check('17. 점프 동기화', received(b, 'player:state', (s) => s.id === a.socket.id && s.anim === 'jump' && s.y === 1.2));

  // 18. 누가 쏘나 룰렛 / 가위바위보 (같은 테이블 2명)
  const solo = await emit(a, 'table:roulette', { tableId: 'stall-1' });
  check('18. 혼자서는 룰렛 불가', solo.ok === false, solo.message);
  await new Promise((r) => b.socket.emit('seat:sit', { seatId: 'seat-stall-1-1' }, r));
  const rl = await emit(a, 'table:roulette', { tableId: 'stall-1' });
  await wait(250);
  const rlEvt = b.inbox.find((m) => m.event === 'roulette:result')?.data;
  check('    누가 쏘나 룰렛 (2명 중 1명 당첨)', rl.ok === true && rlEvt && rlEvt.names.length === 2 && rlEvt.names.includes(rlEvt.winner), rlEvt?.winner);
  const rps = await emit(b, 'rps:start', { tableId: 'stall-1' });
  await wait(200);
  const round = a.inbox.find((m) => m.event === 'rps:round')?.data;
  await emit(a, 'rps:pick', { roundId: round?.roundId, pick: 'rock' });
  await emit(b, 'rps:pick', { roundId: round?.roundId, pick: 'scissors' });
  await wait(250);
  const rpsRes = a.inbox.find((m) => m.event === 'rps:result')?.data;
  check('19. 가위바위보 (바위 vs 가위 → 바위 승)', rps.ok && rpsRes && !rpsRes.draw && rpsRes.winners[0] === '안산친구' && rpsRes.losers[0] === '인천친구');

  // 20. 노래방
  const kFar = await emit(a, 'karaoke:start', { songId: 'jingle' });
  check('20. 무대 밖에서는 노래 불가', kFar.ok === false, kFar.message);
  a.socket.emit('player:state', { x: 9, y: 0, z: -55, ry: 0, anim: 'idle' });
  await wait(150);
  const k = await emit(a, 'karaoke:start', { songId: 'jingle' });
  await wait(200);
  const kEvt = b.inbox.find((m) => m.event === 'karaoke:start')?.data;
  check('    노래방 시작 (모두에게 같은 시작 시각 전달)', k.ok === true && kEvt?.songId === 'jingle' && kEvt.duration > 20000, `${kEvt?.title} ${Math.round((kEvt?.duration || 0) / 1000)}초`);
  a.socket.emit('karaoke:stop');
  await wait(250);
  const kEnd = b.inbox.find((m) => m.event === 'karaoke:end')?.data;
  check('    노래 끝 → 점수 발표', typeof kEnd?.score === 'number', `${kEnd?.score}점 ${kEnd?.comment}`);

  // 21. 폭죽
  a.socket.emit('player:state', { x: -3.5, y: 0, z: -44, ry: 0, anim: 'idle' });
  await wait(150);
  const fw = await emit(a, 'fireworks:launch', {});
  await wait(200);
  check('21. 폭죽 터뜨리기 (모두에게 같은 불꽃)', fw.ok === true && received(b, 'fireworks', (f) => f.by === '안산친구' && typeof f.seed === 'number'));

  // 22. 이모티콘 / 취기 동기화
  a.socket.emit('player:action', { type: 'emote', item: 'heart' });
  await wait(150);
  // 위치 패킷은 volatile(밀리면 버림) 이라 실제 게임처럼 여러 번 보낸다
  for (let i = 0; i < 3; i++) {
    a.socket.emit('player:state', { x: 0, y: 0, z: 0, ry: 0, anim: 'idle', dk: 6 });
    await wait(100);
  }
  await wait(150);
  check('22. 이모티콘 동기화', received(b, 'player:action', (x) => x.type === 'emote' && x.item === 'heart'));
  check('    취기 동기화', received(b, 'player:state', (s) => s.id === a.socket.id && s.dk === 6), JSON.stringify([...b.inbox].reverse().find((m) => m.event === 'player:state')?.data));

  // 23. 지갑 복원 (서버 재시작 후에도 기기에 저장된 금액 유지)
  const room2 = await (await fetch(`${BASE}/api/rooms`, { method: 'POST' })).json();
  const e2 = await connectBot('복원테스트');
  const r2 = await new Promise((resolve) => e2.socket.emit('room:join', { roomId: room2.roomId, nickname: '복원테스트', avatar: 'santa', savedMoney: 123456 }, resolve));
  check('23. 지갑 복원 (저장된 123,456원)', r2.ok && r2.game?.money === 123456 && typeof r2.serverTime === 'number', `${r2.game?.money}원`);
  e2.socket.disconnect();

  // 24. 채팅 기록 / 귓속말
  const late = await connectBot('늦게온친구');
  const rl2 = await new Promise((resolve) => late.socket.emit('room:join', { roomId: created.roomId, nickname: '늦게온친구', avatar: 'office', look: { hat: 'crown', scarf: 'pink' }, savedItems: ['crown'] }, resolve));
  check('24. 늦게 온 친구도 채팅 기록을 받는다', rl2.ok && rl2.chat?.some((m) => m.text === '종로에서 만나자!'), `${rl2.chat?.length}개`);
  check('    꾸미기 (저장된 왕관 + 분홍 목도리)', rl2.self?.look?.hat === 'crown' && rl2.self?.look?.scarf === 'pink', JSON.stringify(rl2.self?.look));
  const fake = await new Promise((resolve) => b.socket.emit('player:equip', { hat: 'crown', scarf: 'blue' }, resolve));
  check('    없는 아이템은 착용 불가 (왕관 → 없음)', fake.ok && fake.look.hat === 'none' && fake.look.scarf === 'blue');
  const w = await emit(a, 'chat:whisper', { to: '늦게온친구', text: '비밀이야' });
  await wait(250);
  check('25. 귓속말 (받는 사람만)', w.ok && received(late, 'chat:whisper', (m) => m.text === '비밀이야') && !received(b, 'chat:whisper'));

  // 26. 산타 선물
  const sc = await emit(a, 'santa:call', {});
  await wait(200);
  const santa = b.inbox.find((m) => m.event === 'santa:start')?.data;
  check('26. 산타 썰매 + 선물 8개', sc.ok && santa?.gifts?.length === 8);
  const g0 = santa?.gifts?.[0];
  if (g0) {
    await wait(Math.max(0, g0.dropAt - Date.now() + 1100));
    a.socket.emit('player:state', { x: g0.x, y: 0, z: g0.z, ry: 0, anim: 'idle' });
    await wait(200);
    const pick = await emit(a, 'gift:pick', { giftId: g0.id });
    const again = await emit(b, 'gift:pick', { giftId: g0.id });
    check('    선물 줍기 (먼저 주운 사람만)', pick.ok && pick.reward?.label && again.ok === false, pick.reward?.label);
  }

  // 27. 다트
  a.socket.emit('player:state', { x: 12.2, y: 0, z: -47.5, ry: 0, anim: 'idle' });
  await wait(200);
  const dt = await emit(a, 'darts:result', { score: 125 });
  check('27. 포차 다트 (125점 → 상금)', dt.ok && dt.prize === 10000, `상금 ${dt.prize}`);

  // 28. 베스킨라빈스 31 (a, b 는 stall-1 에 앉아 있음)
  const brs = await emit(a, 'br31:start', { tableId: 'stall-1' });
  await wait(200);
  let st = [...b.inbox].reverse().find((m) => m.event === 'br31:state')?.data;
  let guard = 0;
  while (st && guard++ < 40 && !received(a, 'br31:end')) {
    const who = st.turnId === a.socket.id ? a : b;
    await emit(who, 'br31:say', { roundId: st.roundId, n: 3 });
    await wait(80);
    st = [...b.inbox].reverse().find((m) => m.event === 'br31:state')?.data;
  }
  const brEnd = a.inbox.find((m) => m.event === 'br31:end')?.data;
  check('28. 베스킨라빈스 31 (31 외친 사람 패배)', brs.ok && brEnd?.loser && brEnd.last.nums.includes(31), `${brEnd?.loser} 패배`);

  // 29. 눈치게임
  const ns = await emit(a, 'nunchi:start', { tableId: 'stall-1' });
  await wait(200);
  const nst = b.inbox.find((m) => m.event === 'nunchi:state')?.data;
  await wait(Math.max(0, nst.startsAt - Date.now() + 200));
  await emit(a, 'nunchi:press', { roundId: nst.roundId });
  await wait(300);
  const nEnd = b.inbox.find((m) => m.event === 'nunchi:end')?.data;
  check('29. 눈치게임 (2명 중 못 외친 사람 패배)', ns.ok && nEnd?.losers?.[0] === '인천친구', `${nEnd?.losers} / ${nEnd?.reason}`);

  // 30. 오늘의 영수증
  const stats = await emit(a, 'stats:get', {});
  const mine = stats.rows?.find((r) => r.nickname === '안산친구');
  check('30. 오늘의 영수증 기록', stats.ok && mine?.paid === 10000 && mine?.darts === 125 && mine?.gifts >= 1, `결제 ${mine?.paid}, 다트 ${mine?.darts}, 선물 ${mine?.gifts}`);

  // 31. 사진 앨범
  const tinyJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';
  const up = await (await fetch(`${BASE}/api/rooms/${created.roomId}/photos`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ by: '안산친구', data: tinyJpeg }) })).json();
  const list = await (await fetch(`${BASE}/api/rooms/${created.roomId}/photos`)).json();
  const img = await fetch(`${BASE}/api/rooms/${created.roomId}/photos/${up.id}.jpg`);
  await wait(200);
  check('31. 사진 앨범 (올리기/목록/보기/알림)', up.ok && list.photos?.[0]?.id === up.id && img.status === 200 && received(b, 'photo:new', (x) => x.id === up.id));
  late.socket.disconnect();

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
