// 종로 야장 월드 - 클라이언트 진입점
import './style.css';
import { createWorld, detectQuality } from './world.js';
import { AVATARS, avatarById, colorHex, Avatar, LocalPlayer, RemotePlayer } from './player.js';
import { Network } from './network.js';
import { VoiceChat } from './voice.js';
import * as UI from './ui.js';

const ROOM_RE = /^[A-Za-z0-9]{4,12}$/;
const STORAGE = { nickname: 'jyw:nickname', avatar: 'jyw:avatar' };

const net = new Network();
const state = {
  world: null,
  local: null,
  remotes: new Map(),
  players: new Map(), // id -> { id, nickname, avatar, mic }
  seatOwners: new Map(), // seatId -> playerId
  selfId: null,
  selfNickname: '',
  roomId: null,
  maxPlayers: 3,
  avatarId: localStorage.getItem(STORAGE.avatar) || 'santa',
  inGame: false,
  loopStarted: false,
  runToggle: false,
  nearest: null,
  lastTime: performance.now(),
  elapsed: 0,
  speaking: new Map()
};

const voice = new VoiceChat(net, {
  onPeerState: () => renderPlayers(),
  onSpeaking: (id, active) => {
    state.speaking.set(id === 'self' ? state.selfId : id, active);
    renderPlayers();
  },
  onNeedUnlock: () => UI.show('#btn-audio-unlock'),
  onError: (msg) => UI.toast(msg, 'error', 6000)
});

// ============================================================
// 로비
// ============================================================
function initLobby() {
  const list = UI.$('#avatar-list');
  for (const a of AVATARS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'avatar-option';
    btn.setAttribute('role', 'radio');
    btn.dataset.id = a.id;
    const sw = document.createElement('span');
    sw.className = 'avatar-swatch';
    sw.style.background = colorHex(a.body);
    const label = document.createElement('span');
    label.textContent = a.name;
    btn.append(sw, label);
    btn.addEventListener('click', () => selectAvatar(a.id));
    list.appendChild(btn);
  }
  selectAvatar(avatarById(state.avatarId).id);

  const nick = UI.$('#nickname');
  nick.value = localStorage.getItem(STORAGE.nickname) || '';

  const params = new URLSearchParams(location.search);
  const invited = params.get('room');
  if (invited && ROOM_RE.test(invited)) {
    const code = invited.toUpperCase();
    UI.$('#room-code').value = code;
    UI.$('#invite-room-code').textContent = code;
    UI.show('#invite-info');
    UI.$('#btn-join').classList.add('primary');
    UI.$('#btn-join').textContent = '초대받은 방 입장';
    UI.$('#btn-create').classList.remove('primary');
  }

  if (!window.isSecureContext) UI.show('#secure-warning');

  UI.$('#btn-create').addEventListener('click', async () => {
    if (!validateNickname()) return;
    setLobbyBusy(true);
    try {
      const { roomId } = await Network.createRoom();
      await enterRoom(roomId);
    } catch (err) {
      showLobbyError(err.message || '방을 만들지 못했습니다.');
    } finally {
      setLobbyBusy(false);
    }
  });

  const joinHandler = async () => {
    if (!validateNickname()) return;
    const code = UI.$('#room-code').value.trim().toUpperCase();
    if (!ROOM_RE.test(code)) {
      showLobbyError('방 코드는 영문/숫자 4~12자입니다.');
      return;
    }
    setLobbyBusy(true);
    try {
      await enterRoom(code);
    } catch (err) {
      showLobbyError(err.message || '입장하지 못했습니다.');
    } finally {
      setLobbyBusy(false);
    }
  };
  UI.$('#btn-join').addEventListener('click', joinHandler);
  UI.$('#room-code').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinHandler();
  });
  nick.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') (invited ? joinHandler : () => UI.$('#btn-create').click())();
  });
}

function selectAvatar(id) {
  state.avatarId = id;
  localStorage.setItem(STORAGE.avatar, id);
  document.querySelectorAll('.avatar-option').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.id === id)));
}

function validateNickname() {
  const v = UI.$('#nickname').value.trim();
  if (!v) {
    showLobbyError('닉네임을 입력해 주세요.');
    UI.$('#nickname').focus();
    return false;
  }
  if (v.length > 12) {
    showLobbyError('닉네임은 12자 이하로 입력해 주세요.');
    return false;
  }
  localStorage.setItem(STORAGE.nickname, v);
  showLobbyError('');
  return true;
}

function showLobbyError(msg) {
  UI.$('#lobby-error').textContent = msg;
}

function setLobbyBusy(busy) {
  UI.$('#btn-create').disabled = busy;
  UI.$('#btn-join').disabled = busy;
}

// ============================================================
// 입장 / 퇴장
// ============================================================
function nextFrame() {
  return new Promise((r) => requestAnimationFrame(() => r()));
}

async function enterRoom(roomId) {
  voice.unlockAudio(); // 반드시 사용자 클릭 안에서 호출
  UI.hide('#lobby');
  UI.show('#loading');
  UI.$('#loading-text').textContent = '종로 야장 거리로 이동 중...';
  await nextFrame();

  try {
    if (!state.world) {
      UI.show('#game'); // 캔버스 크기 계산을 위해 먼저 표시
      state.world = createWorld(UI.$('#canvas-wrap'), { quality: detectQuality() });
      UI.hide('#game');
    }
  } catch (err) {
    console.error(err);
    UI.hide('#loading');
    UI.show('#lobby');
    throw new Error('3D 화면을 만들 수 없습니다. 브라우저의 WebGL(하드웨어 가속) 설정을 확인하세요.');
  }

  net.connect();
  let res;
  try {
    res = await net.join({ roomId, nickname: UI.$('#nickname').value.trim(), avatar: state.avatarId });
  } catch (err) {
    UI.hide('#loading');
    UI.show('#lobby');
    throw err;
  }
  if (!res?.ok) {
    UI.hide('#loading');
    UI.show('#lobby');
    throw new Error(res?.message || '입장하지 못했습니다.');
  }
  await voice.loadIceServers(res.self.id);
  onJoined(res, false);
}

function clearRemotes() {
  for (const r of state.remotes.values()) r.dispose();
  state.remotes.clear();
  state.players.clear();
  state.speaking.clear();
}

function onJoined(res, isRejoin) {
  const world = state.world;
  clearRemotes();
  voice.closeAll();

  state.selfId = res.self.id;
  state.selfNickname = res.self.nickname;
  state.roomId = res.roomId;
  state.maxPlayers = res.maxPlayers;
  state.seatOwners = new Map(Object.entries(res.seats || {}));

  // 내 아바타
  if (state.local) state.local.avatar.dispose();
  const avatar = new Avatar(res.self.avatar, res.self.nickname, { self: true });
  world.scene.add(avatar.root);
  const prev = state.local;
  state.local = new LocalPlayer(avatar, world);
  if (isRejoin && prev) {
    state.local.pos.copy(prev.pos);
    state.local.yaw = prev.yaw;
    state.local.camYaw = prev.camYaw;
    state.local.camPitch = prev.camPitch;
  } else {
    state.local.setSpawn(res.self.x, res.self.z, res.self.ry);
    world.camera.position.set(res.self.x, 3, res.self.z + 6);
  }
  state.players.set(state.selfId, { id: state.selfId, nickname: res.self.nickname, avatar: res.self.avatar, mic: voice.micOn });

  for (const p of res.players) addRemote(p);

  // 음성: 내가 늦게 들어왔으므로 기존 사람들에게 연결 시작
  for (const p of res.players) voice.connectTo(p.id);
  if (voice.micOn) net.mic(true);

  history.replaceState(null, '', `${location.pathname}?room=${encodeURIComponent(res.roomId)}`);
  UI.$('#room-label').textContent = res.roomId;
  UI.$('#topbar .room-badge').classList.remove('offline');
  UI.hide('#loading');
  UI.hide('#lobby');
  UI.show('#game');
  world.resize();
  state.inGame = true;
  renderPlayers();

  if (!isRejoin) {
    UI.clearChat();
    UI.addChatLine({ system: true, text: `방 ${res.roomId} 에 입장했습니다. 상단 '초대 링크'로 친구를 불러보세요!` });
    if (res.players.length) {
      UI.addChatLine({ system: true, text: `현재 접속 중: ${res.players.map((p) => p.nickname).join(', ')}` });
    }
    if (res.self.nickname !== UI.$('#nickname').value.trim()) {
      UI.toast(`같은 닉네임이 있어 '${res.self.nickname}'(으)로 입장했어요.`, 'warn');
    }
  } else {
    UI.toast('다시 연결되었습니다.');
  }

  if (!state.loopStarted) {
    state.loopStarted = true;
    state.lastTime = performance.now();
    requestAnimationFrame(frame);
  }
}

function addRemote(p) {
  if (p.id === state.selfId || state.remotes.has(p.id)) return;
  const r = new RemotePlayer(p);
  state.world.scene.add(r.avatar.root);
  state.remotes.set(p.id, r);
  state.players.set(p.id, { id: p.id, nickname: p.nickname, avatar: p.avatar, mic: !!p.mic });
}

function removeRemote(id) {
  const r = state.remotes.get(id);
  if (r) r.dispose();
  state.remotes.delete(id);
  state.players.delete(id);
  state.speaking.delete(id);
  for (const [seatId, owner] of state.seatOwners) if (owner === id) state.seatOwners.delete(seatId);
}

function leaveGame() {
  net.leave();
  voice.closeAll();
  clearRemotes();
  if (state.local) {
    state.local.avatar.dispose();
    state.local = null;
  }
  state.inGame = false;
  UI.closeModal();
  UI.hide('#game');
  UI.show('#lobby');
  UI.$('#room-code').value = state.roomId || '';
}

// ============================================================
// 접속자 목록
// ============================================================
function renderPlayers() {
  if (!state.inGame && !state.players.size) return;
  const list = [...state.players.values()]
    .sort((a, b) => (a.id === state.selfId ? -1 : b.id === state.selfId ? 1 : 0))
    .map((p) => ({
      id: p.id,
      nickname: p.nickname,
      color: colorHex(avatarById(p.avatar).body),
      self: p.id === state.selfId,
      mic: p.id === state.selfId ? voice.micOn : p.mic,
      voice: voice.getPeerState(p.id),
      speaking: !!state.speaking.get(p.id),
      muted: voice.isPeerMuted(p.id)
    }));
  UI.renderPlayerList(list, {
    maxPlayers: state.maxPlayers,
    onToggleMute: (id) => {
      voice.setPeerMuted(id, !voice.isPeerMuted(id));
      renderPlayers();
    }
  });
}

// ============================================================
// 네트워크 이벤트
// ============================================================
net.on('player:joined', (p) => {
  if (!state.inGame) return;
  addRemote(p);
  UI.toast(`${p.nickname}님이 들어왔어요!`);
  UI.addChatLine({ system: true, text: `${p.nickname}님이 입장했습니다.` });
  renderPlayers();
});

net.on('player:left', ({ id, nickname }) => {
  if (!state.inGame) return;
  removeRemote(id);
  voice.removePeer(id);
  UI.toast(`${nickname}님이 나갔어요.`, 'warn');
  UI.addChatLine({ system: true, text: `${nickname}님이 퇴장했습니다.` });
  renderPlayers();
});

net.on('player:state', (s) => {
  state.remotes.get(s.id)?.setState(s);
});

net.on('chat:message', (m) => {
  const self = m.from === state.selfId;
  UI.addChatLine({ nickname: m.nickname, text: m.text, self });
  if (self) state.local?.avatar.say(m.text);
  else state.remotes.get(m.from)?.avatar.say(m.text);
});

net.on('player:action', (a) => {
  const r = state.remotes.get(a.id);
  if (!r) return;
  const world = state.world;
  switch (a.type) {
    case 'wave': {
      r.avatar.playAction('wave');
      const targetName = a.target ? state.players.get(a.target)?.nickname : null;
      r.avatar.say(targetName ? `${targetName}님 안녕!` : '안녕하세요!', 3);
      if (a.target === state.selfId) UI.toast(`${a.nickname}님이 나에게 인사했어요! (인사 버튼으로 답해 보세요)`);
      break;
    }
    case 'cheers':
      r.avatar.playAction('cheers');
      r.avatar.say('건배! 🍻', 3);
      break;
    case 'eat': {
      const food = world.foods.find((f) => f.id === a.item);
      r.avatar.playAction('eat', 1.5);
      if (food) {
        r.avatar.say(food.line, 3);
        world.bounceFood(food, state.elapsed);
      }
      break;
    }
    case 'look': {
      const stall = world.stalls.find((s) => s.id === a.item);
      r.avatar.playAction('look', 2);
      if (stall) r.avatar.say(`${stall.name} 구경 중`, 3);
      break;
    }
    default:
      break;
  }
});

net.on('seat:update', ({ seatId, playerId }) => {
  if (playerId) state.seatOwners.set(seatId, playerId);
  else state.seatOwners.delete(seatId);
});

net.on('rtc:signal', ({ from, data }) => {
  if (state.inGame && state.players.has(from)) voice.handleSignal(from, data);
});

net.on('rtc:mic', ({ id, on }) => {
  const p = state.players.get(id);
  if (p) {
    p.mic = on;
    renderPlayers();
  }
});

net.on('rtc:reset', ({ from }) => voice.handleReset(from));

net.on('system:notice', (n) => UI.toast(n.message, n.type === 'warn' ? 'warn' : 'info'));

net.on('connection', ({ connected }) => {
  if (!state.inGame) return;
  UI.$('#topbar .room-badge').classList.toggle('offline', !connected);
  if (!connected) UI.toast('서버 연결이 끊어졌어요. 다시 연결하는 중...', 'warn', 4000);
});

net.on('rejoined', (res) => {
  if (!state.inGame) return;
  if (res?.ok) onJoined(res, true);
  else {
    UI.toast(res?.message || '다시 입장하지 못했습니다.', 'error', 6000);
    leaveGame();
  }
});

net.on('connect_error', () => {
  if (!state.inGame) showLobbyError('서버에 연결할 수 없습니다. 서버가 실행 중인지, 주소가 맞는지 확인하세요.');
});

// ============================================================
// 상호작용
// ============================================================
function distXZ(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function findNearest() {
  const local = state.local;
  const world = state.world;
  if (!local) return null;
  if (local.seat) return { kind: 'stand', label: '일어나기', prompt: `${local.seat.label}에 앉아 있어요` };
  let best = null;
  let bestScore = Infinity;
  const consider = (item, dist, range, extra) => {
    if (dist > range) return;
    const score = dist / range;
    if (score < bestScore) {
      bestScore = score;
      best = { ...extra, item };
    }
  };
  for (const s of world.seats) {
    const owner = state.seatOwners.get(s.id);
    if (owner && owner !== state.selfId) continue;
    consider(s, distXZ(local.pos, s.position), 1.3, { kind: 'seat', label: '앉기', prompt: `앉기 · ${s.label}` });
  }
  for (const f of world.foods) {
    consider(f, distXZ(local.pos, f.position), 1.9, { kind: 'food', label: '먹기', prompt: `먹기 · ${f.name}` });
  }
  for (const st of world.stalls) {
    consider(st, distXZ(local.pos, st.position), 2.4, { kind: 'stall', label: '구경하기', prompt: `구경하기 · ${st.name}` });
  }
  return best;
}

async function interact() {
  const n = state.nearest;
  const local = state.local;
  if (!n || !local) {
    UI.toast('주변에 상호작용할 대상이 없어요. 의자, 음식, 포장마차 가까이 가 보세요.', 'info', 2200);
    return;
  }
  if (n.kind === 'stand') {
    standUp();
    return;
  }
  if (n.kind === 'seat') {
    const res = await net.sit(n.item.id);
    if (res?.ok) {
      local.sitAt(n.item);
      UI.toast('자리에 앉았어요. 움직이면 일어납니다.', 'info', 1800);
    } else {
      UI.toast(res?.message || '앉을 수 없어요.', 'warn');
    }
    return;
  }
  if (n.kind === 'food') {
    const food = n.item;
    local.avatar.playAction('eat', 1.5);
    local.avatar.say(food.line, 3);
    state.world.bounceFood(food, state.elapsed);
    net.action('eat', { item: food.id });
    return;
  }
  if (n.kind === 'stall') {
    const st = n.item;
    local.avatar.playAction('look', 2);
    net.action('look', { item: st.id });
    UI.openModal(st.name, (body) => {
      const p = document.createElement('p');
      p.className = 'modal-desc';
      p.textContent = st.desc;
      const ul = document.createElement('ul');
      ul.className = 'menu-list';
      for (const [name, price] of st.menu) {
        const li = document.createElement('li');
        const a = document.createElement('span');
        a.textContent = name;
        const b = document.createElement('span');
        b.textContent = price;
        li.append(a, b);
        ul.appendChild(li);
      }
      const tip = document.createElement('p');
      tip.className = 'modal-desc';
      tip.style.marginTop = '10px';
      tip.textContent = '안쪽 진열대 앞에서 상호작용하면 음식을 맛볼 수 있고, 의자에 앉아 친구를 기다릴 수 있어요.';
      body.append(p, ul, tip);
    });
  }
}

function standUp() {
  if (!state.local?.seat) return;
  net.leaveSeat();
  state.local.standUp();
}

function nearestFriend(maxDist = 6) {
  let best = null;
  let bd = maxDist;
  for (const r of state.remotes.values()) {
    const d = distXZ(state.local.pos, r.position);
    if (d < bd) {
      bd = d;
      best = r;
    }
  }
  return best;
}

function wave() {
  if (!state.local) return;
  const friend = nearestFriend();
  state.local.avatar.playAction('wave');
  state.local.avatar.say(friend ? `${friend.info.nickname}님 안녕!` : '안녕하세요!', 3);
  net.action('wave', friend ? { target: friend.id } : {});
}

function cheers() {
  if (!state.local) return;
  state.local.avatar.playAction('cheers');
  state.local.avatar.say('건배! 🍻', 3);
  net.action('cheers');
}

// ============================================================
// 조작 (조이스틱 / 시점 / 키보드 / 버튼)
// ============================================================
const joystick = new UI.Joystick(UI.$('#joystick-zone'), UI.$('#joystick-base'), UI.$('#joystick-knob'));
new UI.LookControl(UI.$('#look-zone'), {
  onLook: (dx, dy) => state.local?.look(dx, dy),
  onZoom: (d) => state.local?.zoom(d)
});
const keyboard = new UI.Keyboard({
  onKey: (e) => {
    if (!state.inGame) return;
    if (e.code === 'KeyE') interact();
    else if (e.code === 'KeyF' || e.code === 'Digit1') wave();
    else if (e.code === 'KeyG' || e.code === 'Digit2') cheers();
    else if (e.code === 'Enter') {
      e.preventDefault();
      UI.openChatInput();
    } else if (e.code === 'KeyM') toggleMic();
    else if (e.code === 'Escape') UI.closeModal();
  }
});

function gatherInput() {
  const k = keyboard.vector();
  const j = joystick.value;
  const x = Math.max(-1, Math.min(1, k.x + j.x));
  const y = Math.max(-1, Math.min(1, k.y + j.y));
  return { x, y, run: k.run || state.runToggle };
}

async function toggleMic() {
  const btn = UI.$('#btn-mic');
  try {
    const on = await voice.setMic(!voice.micOn);
    btn.setAttribute('aria-pressed', String(on));
    btn.querySelector('.lbl').textContent = on ? '마이크 ON' : '마이크 OFF';
    net.mic(on);
    UI.toast(on ? '마이크를 켰어요. 친구들에게 목소리가 전달됩니다.' : '마이크를 껐어요.', 'info', 2000);
    if (on && voice.peers.size === 0) UI.toast('아직 다른 접속자가 없어요. 친구가 들어오면 바로 연결됩니다.', 'info', 3000);
  } catch (err) {
    UI.toast(err.message, 'error', 6000);
  }
  renderPlayers();
}

function bindButtons() {
  UI.$('#btn-interact').addEventListener('click', interact);
  UI.$('#btn-wave').addEventListener('click', wave);
  UI.$('#btn-cheers').addEventListener('click', cheers);
  UI.$('#btn-run').addEventListener('click', () => {
    state.runToggle = !state.runToggle;
    UI.$('#btn-run').setAttribute('aria-pressed', String(state.runToggle));
  });
  UI.$('#btn-mic').addEventListener('click', toggleMic);
  UI.$('#btn-speaker').addEventListener('click', () => {
    const muted = !voice.speakerMuted;
    voice.setSpeakerMuted(muted);
    const b = UI.$('#btn-speaker');
    b.setAttribute('aria-pressed', String(muted));
    b.querySelector('.ico').textContent = muted ? '🔇' : '🔊';
    b.querySelector('.lbl').textContent = muted ? '음소거' : '소리 ON';
  });
  UI.$('#btn-chat').addEventListener('click', () => {
    if (UI.$('#chat-form').classList.contains('hidden')) UI.openChatInput();
    else UI.closeChatInput();
  });
  UI.$('#chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = UI.$('#chat-input');
    const text = input.value.trim();
    if (text) net.chat(text);
    input.value = '';
    if (UI.isTouchDevice()) UI.closeChatInput();
    else input.blur();
  });
  UI.$('#chat-input').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') UI.closeChatInput();
  });
  UI.$('#btn-players').addEventListener('click', () => {
    UI.$('#player-panel').classList.toggle('hidden');
    renderPlayers();
  });
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => UI.hide(`#${b.dataset.close}`)));
  UI.$('#btn-invite').addEventListener('click', showInvite);
  UI.$('#btn-leave').addEventListener('click', () => {
    if (confirm('방에서 나갈까요?')) leaveGame();
  });
  UI.$('#modal-close').addEventListener('click', UI.closeModal);
  UI.$('#modal').addEventListener('click', (e) => {
    if (e.target.id === 'modal') UI.closeModal();
  });
  UI.$('#btn-audio-unlock').addEventListener('click', () => {
    voice.resumeAll();
    UI.hide('#btn-audio-unlock');
  });
  UI.$('#game').addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('resize', () => state.world?.resize());
  window.addEventListener('orientationchange', () => setTimeout(() => state.world?.resize(), 300));
}

function showInvite() {
  const link = `${location.origin}${location.pathname}?room=${encodeURIComponent(state.roomId)}`;
  UI.openModal('친구 초대', (body) => {
    const p = document.createElement('p');
    p.className = 'modal-desc';
    p.textContent = `아래 링크를 카카오톡 등으로 보내면 친구가 같은 방(${state.roomId})에 들어옵니다. 최대 ${state.maxPlayers}명까지 함께할 수 있어요.`;
    const linkBox = document.createElement('div');
    linkBox.className = 'invite-link';
    linkBox.textContent = link;
    const actions = document.createElement('div');
    actions.className = 'modal-actions';
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn primary';
    copyBtn.textContent = '링크 복사';
    copyBtn.addEventListener('click', async () => {
      const ok = await UI.copyText(link);
      UI.toast(ok ? '초대 링크를 복사했어요!' : '복사에 실패했어요. 링크를 길게 눌러 직접 복사해 주세요.', ok ? 'info' : 'warn');
    });
    actions.appendChild(copyBtn);
    if (navigator.share) {
      const shareBtn = document.createElement('button');
      shareBtn.type = 'button';
      shareBtn.className = 'btn';
      shareBtn.textContent = '공유하기';
      shareBtn.addEventListener('click', () => {
        navigator.share({ title: '종로 야장 월드', text: '종로 야장에서 만나자!', url: link }).catch(() => {});
      });
      actions.appendChild(shareBtn);
    }
    body.append(p, linkBox, actions);
    if (/^(localhost|127\.|\[::1\])/.test(location.hostname)) {
      const warn = document.createElement('p');
      warn.className = 'modal-desc';
      warn.style.color = '#ffc861';
      warn.style.marginTop = '10px';
      warn.textContent =
        '지금 주소는 localhost 라서 다른 기기(친구 폰)에서는 열 수 없어요. README 의 "친구 3명이 원격으로 접속하기" (배포 또는 터널) 방법으로 공개 HTTPS 주소를 만드세요.';
      body.appendChild(warn);
    }
  });
}

// ============================================================
// 게임 루프
// ============================================================
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - state.lastTime) / 1000));
  state.lastTime = now;
  state.elapsed += dt;
  const world = state.world;
  if (!world || !state.inGame || !state.local) return;

  const local = state.local;
  const input = gatherInput();
  if (local.seat && Math.hypot(input.x, input.y) > 0.3) standUp();

  local.update(dt, input);
  local.syncAvatar(dt);
  local.updateCamera(world.camera, dt);
  for (const r of state.remotes.values()) r.update(dt);
  world.update(dt, state.elapsed, local.pos);

  state.nearest = findNearest();
  const n = state.nearest;
  const pc = !UI.isTouchDevice();
  UI.setPrompt(n ? `${n.prompt}${pc ? '  [E]' : ''}` : null, n ? n.label : null);

  net.sendState(local.getState());
  world.render();
}

// ============================================================
// 시작
// ============================================================
initLobby();
bindButtons();

// 디버그/테스트용 (브라우저 콘솔에서 상태 확인)
window.__jyw = { state, net, voice };
