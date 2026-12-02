// 종로 야장 월드 - 클라이언트 진입점
import './style.css';
import { createWorld, detectQuality } from './world.js';
import { AVATARS, avatarById, colorHex, Avatar, LocalPlayer, RemotePlayer } from './player.js';
import { Network } from './network.js';
import { VoiceChat } from './voice.js';
import { NpcManager } from './npc.js';
import { Dining } from './dining.js';
import { SnowballSystem } from './snowball.js';
import { AudioManager } from './audio.js';
import { Fireworks, NewYear } from './fx.js';
import { Games } from './games.js';
import { openSettings, takePhoto, loadPrefs, preferredQuality } from './settings.js';
import { Pets } from './pets.js';
import { Xmas } from './xmas.js';
import { Party, loadLook, loadItems, saveLook } from './party.js';
import { setupPWA, keepScreenOn } from './pwa.js';
import { MENU, EMOTES, formatWon, tableIdFromSeat, tableById, inStage } from '../../shared/layout.js';
import * as UI from './ui.js';

const ROOM_RE = /^[A-Za-z0-9]{4,12}$/;
const STORAGE = { nickname: 'jyw:nickname', avatar: 'jyw:avatar' };

const net = new Network();
const state = {
  world: null,
  npcs: null,
  dining: null,
  snow: null,
  local: null,
  remotes: new Map(),
  players: new Map(), // id -> { id, nickname, avatar, mic }
  seatOwners: new Map(), // seatId -> playerId
  selfId: null,
  selfNickname: '',
  roomId: null,
  maxPlayers: 4,
  avatarId: localStorage.getItem(STORAGE.avatar) || 'santa',
  inGame: false,
  loopStarted: false,
  runToggle: false,
  nearest: null,
  lastTime: performance.now(),
  elapsed: 0,
  speaking: new Map(),
  throwReadyAt: 0,
  fireworks: null,
  newYear: null,
  games: null,
  serverOffset: 0,
  prefs: loadPrefs(),
  proxTimer: 0,
  hiccupTimer: 8,
  pets: null,
  xmas: null,
  party: null,
  petTouch: new Map()
};

const audio = new AudioManager();
const serverNow = () => Date.now() + state.serverOffset;
const moneyKey = (nick) => `jyw:money:${nick}`;

const voice = new VoiceChat(net, {
  onPeerState: () => renderPlayers(),
  onSpeaking: (id, active) => {
    state.speaking.set(id === 'self' ? state.selfId : id, active);
    audio.duck(voice.anySpeaking());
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
  audio.unlock(); // 캐럴 배경음 / 효과음
  UI.hide('#lobby');
  UI.show('#loading');
  UI.$('#loading-text').textContent = '종로 야장 거리로 이동 중...';
  await nextFrame();

  try {
    if (!state.world) {
      UI.show('#game'); // 캔버스 크기 계산을 위해 먼저 표시
      state.world = createWorld(UI.$('#canvas-wrap'), { quality: preferredQuality(detectQuality) });
      state.npcs = new NpcManager(state.world);
      state.dining = new Dining({
        world: state.world,
        net,
        audio,
        getSelfName: () => state.selfNickname,
        onMoney: (m) => state.selfNickname && localStorage.setItem(moneyKey(state.selfNickname), String(m))
      });
      state.snow = new SnowballSystem(state.world.scene);
      state.fireworks = new Fireworks(state.world.scene, { quality: state.world.quality, audio });
      state.newYear = new NewYear({ scene: state.world.scene, audio, fireworks: state.fireworks, serverNow });
      state.pets = new Pets(state.world.scene, serverNow);
      state.xmas = new Xmas(state.world.scene, { serverNow, audio });
      state.party = new Party({
        net,
        audio,
        getRoomId: () => state.roomId,
        getSelfId: () => state.selfId,
        getSelfName: () => state.selfNickname,
        getTableId: () => currentTableId(),
        getDrunk: () => state.local?.dk || 0,
        onLook: (look) => {
          state.local?.avatar.setLook(look);
          if (net.joinParams) net.joinParams.look = look;
        },
        onMoney: (m) => state.dining.setMoney(m),
        onPenalty: () => {
          if (!state.local) return;
          state.local.dk = Math.min(10, state.local.dk + 2);
          state.local.avatar.playAction('cheers', 1.5);
          state.local.avatar.say('벌칙! 원샷~ 칼!', 3);
          audio.sfx('drink');
          updateDrunkChip();
        }
      });
      state.games = new Games({
        net,
        audio,
        world: state.world,
        getSelfId: () => state.selfId,
        getSelfName: () => state.selfNickname,
        getAvatar: (id) => avatarOf(id),
        getAvatarByName: (name) => {
          for (const p of state.players.values()) if (p.nickname === name) return avatarOf(p.id);
          return null;
        }
      });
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
  const nickname = UI.$('#nickname').value.trim();
  const saved = localStorage.getItem(moneyKey(nickname));
  try {
    res = await net.join({
      roomId,
      nickname,
      avatar: state.avatarId,
      savedMoney: saved !== null ? Number(saved) : undefined,
      savedItems: loadItems(),
      look: loadLook()
    });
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
  if (typeof res.serverTime === 'number') state.serverOffset = res.serverTime - Date.now();
  state.roomId = res.roomId;
  state.maxPlayers = res.maxPlayers;
  state.seatOwners = new Map(Object.entries(res.seats || {}));

  // 내 아바타
  if (state.local) state.local.avatar.dispose();
  const avatar = new Avatar(res.self.avatar, res.self.nickname, { self: true, look: res.self.look });
  world.scene.add(avatar.root);
  const prev = state.local;
  state.local = new LocalPlayer(avatar, world);
  if (isRejoin && prev) {
    state.local.pos.set(prev.pos.x, 0, prev.pos.z);
    state.local.yaw = prev.yaw;
    state.local.camYaw = prev.camYaw;
    state.local.camPitch = prev.camPitch;
  } else {
    state.local.setSpawn(res.self.x, res.self.z, res.self.ry);
    world.camera.position.set(res.self.x, 3, res.self.z + 6);
  }
  state.players.set(state.selfId, { id: state.selfId, nickname: res.self.nickname, avatar: res.self.avatar, mic: voice.micOn });

  for (const p of res.players) addRemote(p);

  // 종업원 / 테이블 / 지갑
  state.npcs.load(res.game?.npcs || []);
  state.dining.load(res.game || {});
  state.snow.clear();
  state.fireworks.clear();
  if (res.game?.karaoke) state.games.startKaraoke(res.game.karaoke, serverNow());
  state.party.setItems(res.game?.inventory || []);
  state.xmas.clear();
  (res.game?.gifts || []).forEach((g, i) => state.xmas.addGift(g, i));
  document.body.dataset.inGame = '1';
  keepScreenOn();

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
    if (res.chat?.length) {
      UI.addChatLine({ system: true, text: '--- 이전 대화 ---' });
      for (const m of res.chat) UI.addChatLine({ nickname: m.nickname, text: m.text, self: m.nickname === res.self.nickname });
      UI.addChatLine({ system: true, text: '--------------' });
    }
    UI.addChatLine({ system: true, text: `방 ${res.roomId} 에 입장했습니다. 상단 '초대 링크'로 친구를 불러보세요!` });
    UI.addChatLine({ system: true, text: `지갑에 ${formatWon(res.game?.money || 0)}이 있어요. 의자에 앉아 주문하고, 돈이 모자라면 광장 ATM으로!` });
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
  state.npcs?.clear();
  state.dining?.clear();
  state.snow?.clear();
  state.fireworks?.clear();
  state.xmas?.clear();
  document.body.dataset.inGame = '0';
  if (state.games?.karaoke) {
    state.games.karaoke = null;
    clearInterval(state.games.karaokeTimer);
    audio.endKaraoke();
    state.world.setStageActive(false);
    UI.hide('#karaoke-banner');
  }
  UI.hide('#emote-bar');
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
    },
    onWhisper: (name) => {
      UI.hide('#player-panel');
      UI.openChatInput();
      const input = UI.$('#chat-input');
      input.value = `/귓 ${name} `;
      input.focus();
    }
  });
}

function avatarOf(id) {
  if (id === state.selfId) return state.local?.avatar || null;
  return state.remotes.get(id)?.avatar || state.npcs?.npcs.get(id)?.avatar || null;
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
  avatarOf(m.from)?.say(m.text);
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
      if (state.local && distXZ(r.position, state.local.pos) < 8) audio.sfx('clink');
      break;
    case 'emote':
      state.games.showRemoteEmote(r.avatar, a.item);
      break;
    case 'pet':
    case 'feed':
      state.pets.react(a.item, a.type);
      r.avatar.playAction(a.type === 'feed' ? 'eat' : 'wave', 1.2);
      break;
    case 'dance':
      r.avatar.playAction('dance', 4);
      r.avatar.say('둠칫 둠칫~ 🎶', 3);
      break;
    case 'eat': {
      r.avatar.playAction('eat', 1.5);
      const food = world.foods.find((f) => f.id === a.item);
      if (food) {
        r.avatar.say(food.line, 3);
        world.bounceFood(food, state.elapsed);
      } else if (MENU[a.item]) {
        r.avatar.say(MENU[a.item].line, 3);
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

// --- 종업원 / 주문 / 계산 ---
net.on('npc:state', (list) => state.npcs?.setStates(list));
net.on('npc:say', ({ id, text }) => state.npcs?.say(id, text));
net.on('table:update', (t) => state.dining?.apply(t));
net.on('wallet', ({ money }) => state.dining?.setMoney(money));

net.on('order:event', (e) => {
  if (!state.inGame) return;
  const table = tableById(e.tableId);
  if (e.type === 'placed') {
    UI.addChatLine({ system: true, text: `${e.by}님 주문: ${e.summary} (${table?.name || e.tableId})` });
  } else if (e.type === 'served') {
    UI.addChatLine({ system: true, text: `${table?.name || e.tableId}에 ${e.summary} 나왔습니다!` });
    if (state.dining.currentTable === e.tableId) {
      UI.toast(`${e.summary} 나왔어요! '먹기'를 눌러 보세요`, 'info', 3500);
      audio.sfx('serve');
    }
  }
  if (e.type === 'placed' && state.dining.currentTable === e.tableId) audio.sfx('sizzle');
});

net.on('bill:paid', (e) => {
  if (!state.inGame) return;
  const msg = `${e.payer}님이 ${e.tableName} ${formatWon(e.amount)} 계산${e.mode === 'all' ? ' (내가 쏜다!)' : ''}`;
  UI.addChatLine({ system: true, text: msg });
  if (e.payer !== state.selfNickname) {
    UI.toast(msg, 'info', 3000);
    if (state.dining.currentTable === e.tableId) audio.sfx('cash');
  }
});

// --- 꾸미기 / 산타 / 다트 / 31 / 눈치 / 귓속말 / 앨범 ---
net.on('player:look', ({ id, look }) => avatarOf(id)?.setLook(look));
net.on('inventory', ({ items }) => state.party?.setItems(items));
net.on('santa:start', (e) => {
  if (!state.inGame) return;
  state.xmas.startFlight(e);
  UI.toast('🎅 산타 썰매가 나타났어요! 떨어지는 선물을 먼저 주우세요!', 'info', 5000);
  UI.addChatLine({ system: true, text: `산타가 골목 위를 지나갑니다! 선물 ${e.gifts.length}개를 떨어뜨렸어요.` });
});
net.on('gift:picked', (e) => {
  state.xmas?.removeGift(e.giftId);
  if (state.inGame && e.by !== state.selfNickname) UI.addChatLine({ system: true, text: `${e.by}님이 선물을 주웠어요! (${e.label})` });
});
net.on('darts:done', (e) => {
  if (state.inGame) UI.addChatLine({ system: true, text: `🎯 ${e.by}님 다트 ${e.score}점${e.prize ? ` → 상금 ${formatWon(e.prize)}` : ''}` });
});
net.on('br31:state', (s) => state.inGame && state.party.showBr31(s));
net.on('br31:end', (e) => state.inGame && state.party.endBr31(e));
net.on('nunchi:state', (s) => state.inGame && state.party.showNunchi(s, serverNow));
net.on('nunchi:end', (e) => state.inGame && state.party.endNunchi(e));
net.on('chat:whisper', (m) => {
  if (!state.inGame) return;
  const mine = m.from === state.selfId;
  UI.addChatLine({ whisper: true, nickname: mine ? `나 → ${m.toName}` : `${m.fromName} → 나`, text: m.text });
  if (!mine) {
    audio.sfx('pop');
    UI.toast(`귓속말: ${m.fromName}`, 'info', 1800);
  }
});
net.on('photo:new', (p) => {
  if (state.inGame && p.by !== state.selfNickname) UI.toast(`${p.by}님이 앨범에 사진을 올렸어요 🖼️`, 'info', 2500);
});

// --- 룰렛 / 가위바위보 / 노래방 / 폭죽 ---
net.on('roulette:result', (e) => {
  if (!state.inGame) return;
  if (state.dining.currentTable === e.tableId) state.games.showRoulette(e);
  else UI.addChatLine({ system: true, text: `${e.tableName} 룰렛 결과: ${e.winner}님이 쏩니다!` });
});
net.on('rps:round', (e) => state.inGame && state.games.showRpsRound(e));
net.on('rps:result', (e) => state.inGame && state.games.showRpsResult(e));
net.on('karaoke:start', (e) => state.inGame && state.games.startKaraoke(e, serverNow()));
net.on('karaoke:end', (e) => state.inGame && state.games.endKaraoke(e));
net.on('fireworks', (e) => {
  if (!state.inGame) return;
  state.fireworks.show({ seed: e.seed, count: e.count });
  UI.addChatLine({ system: true, text: `${e.by}님이 폭죽을 터뜨렸어요! 🎆` });
});

// --- 눈싸움 ---
net.on('snow:throw', ({ id, o, d }) => {
  state.snow?.spawn({ o, d, ownerId: id, local: false });
  state.remotes.get(id)?.avatar.playAction('throw', 0.6);
  if (state.local && Math.hypot(o[0] - state.local.pos.x, o[2] - state.local.pos.z) < 12) audio.sfx('throw');
});

net.on('snow:hit', (e) => {
  const av = avatarOf(e.target);
  av?.playAction('hit', 0.9);
  if (e.target === state.selfId || e.from === state.selfId) audio.sfx('hit');
  if (e.target === state.selfId) {
    const flash = UI.$('#hit-flash');
    flash.classList.remove('on');
    void flash.offsetWidth;
    flash.classList.add('on');
    av?.say('앗 차가워!', 2);
    UI.toast(`${e.fromName}님이 던진 눈덩이에 맞았어요! 반격하세요!`, 'warn', 2500);
  } else if (e.from === state.selfId) {
    UI.toast(`명중! ${e.targetName}`, 'info', 1500);
    if (!e.npc) av?.say('앗 차가워!', 2);
  } else if (!e.npc) {
    av?.say('앗 차가워!', 2);
  }
});

// --- 음성 ---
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
    consider(s, distXZ(local.pos, s.position), 1.3, { kind: 'seat', label: '앉기', prompt: `앉기 · ${s.label} (앉으면 주문 가능)` });
  }
  const tableNear = state.dining.nearestTableWithDishes(local.pos, 1.9);
  if (tableNear) {
    consider(tableNear.table, tableNear.dist * 0.8, 1.9, {
      kind: 'eatTable',
      label: '먹기',
      prompt: `먹기 · ${tableNear.table.name} 음식 ${state.dining.dishCount(tableNear.table.id)}접시`
    });
  }
  for (const f of world.foods) {
    consider(f, distXZ(local.pos, f.position), 1.9, { kind: 'food', label: '맛보기', prompt: `맛보기 · ${f.name} (진열대 시식)` });
  }
  for (const st of world.stalls) {
    consider(st, distXZ(local.pos, st.position), 2.4, { kind: 'stall', label: '구경하기', prompt: `구경하기 · ${st.name}` });
  }
  consider(world.atm, distXZ(local.pos, world.atm.position), 1.9, { kind: 'atm', label: '돈 찾기', prompt: 'ATM · 3만원 인출' });
  consider(world.fireworkBox, distXZ(local.pos, world.fireworkBox.position), 2.2, { kind: 'fireworks', label: '폭죽!', prompt: '폭죽 터뜨리기 (모두에게 보여요)' });
  if (inStage(local.pos.x, local.pos.z, 0.3)) {
    const k = state.games.karaoke;
    if (k && k.singerId === state.selfId) consider(world.stage, 0.01, 1, { kind: 'stageStop', label: '그만 부르기', prompt: '노래 중! 그만 부르려면 터치' });
    else if (!k) consider(world.stage, 0.01, 1, { kind: 'stage', label: '노래 부르기', prompt: '노래자랑 무대 · 캐럴 반주로 노래 부르기' });
  }
  const npc = state.npcs.nearest(local.pos, 2.4);
  if (npc) consider(npc.npc, npc.dist * 0.9, 2.4, { kind: 'npc', label: '말 걸기', prompt: `말 걸기 · ${npc.npc.name}` });
  consider(world.dartboard, distXZ(local.pos, world.dartboard.position), 1.8, { kind: 'darts', label: '다트!', prompt: '포차 다트 · 3번 던져서 상금 받기' });
  const pet = state.pets.nearest(local.pos, 1.7);
  if (pet) {
    const touched = (state.petTouch.get(pet.pet.def.id) || 0) > performance.now() - 6000;
    consider(pet.pet, pet.dist * 0.7, 1.7, touched
      ? { kind: 'feed', label: '간식 주기', prompt: `간식 주기 · ${pet.pet.def.name}` }
      : { kind: 'pet', label: '쓰다듬기', prompt: `쓰다듬기 · ${pet.pet.def.name}` });
  }
  const gift = state.xmas.nearestGift(local.pos, 1.8);
  if (gift) consider(gift, gift.dist * 0.5, 1.8, { kind: 'gift', label: '선물 줍기', prompt: '산타 선물 줍기! 🎁' });
  return best;
}

async function interact() {
  const n = state.nearest;
  const local = state.local;
  if (!n || !local) {
    UI.toast('주변에 상호작용할 대상이 없어요. 의자, 음식, 포장마차, 종업원 가까이 가 보세요.', 'info', 2200);
    return;
  }
  switch (n.kind) {
    case 'stand':
      standUp();
      break;
    case 'seat': {
      const res = await net.sit(n.item.id);
      if (res?.ok) {
        local.sitAt(n.item);
        state.dining.setCurrentTable(tableIdFromSeat(n.item.id));
        UI.toast("자리에 앉았어요. 아래 '주문하기'로 주문해 보세요! (움직이면 일어나요)", 'info', 2600);
      } else {
        UI.toast(res?.message || '앉을 수 없어요.', 'warn');
      }
      break;
    }
    case 'eatTable':
      afterEat(await state.dining.eat(n.item.id, local.avatar));
      break;
    case 'fireworks': {
      const res = await net.request('fireworks:launch', {});
      if (!res?.ok) UI.toast(res?.message || '폭죽을 터뜨릴 수 없어요.', 'warn', 2000);
      else local.avatar.say('불꽃놀이 간다~!', 2);
      break;
    }
    case 'stage':
      state.games.openSongPicker();
      break;
    case 'stageStop':
      state.games.stopKaraoke();
      break;
    case 'food': {
      const food = n.item;
      local.avatar.playAction('eat', 1.5);
      local.avatar.say(`${food.name} 시식! ${food.line}`, 3);
      state.world.bounceFood(food, state.elapsed);
      net.action('eat', { item: food.id });
      break;
    }
    case 'stall':
      openStallInfo(n.item);
      break;
    case 'atm': {
      const res = await net.request('atm:withdraw', {});
      if (res?.ok) {
        state.dining.setMoney(res.money);
        audio.sfx('atm');
        local.avatar.say(`${formatWon(res.amount)} 인출! 오늘 내가 쏜다`, 3);
        UI.toast(`${formatWon(res.amount)} 인출! 잔액 ${formatWon(res.money)}`, 'info', 2500);
      } else {
        UI.toast(res?.message || 'ATM 을 이용할 수 없어요.', 'warn', 2500);
      }
      break;
    }
    case 'npc':
      net.send('npc:talk', { npcId: n.item.id });
      local.avatar.say(`${n.item.name}님~`, 2);
      break;
    case 'darts':
      state.party.openDarts();
      break;
    case 'pet':
    case 'feed': {
      const id = n.item.def.id;
      state.petTouch.set(id, n.kind === 'pet' ? performance.now() : 0);
      state.pets.react(id, n.kind);
      local.avatar.playAction(n.kind === 'feed' ? 'eat' : 'wave', 1.2);
      local.avatar.say(n.kind === 'feed' ? `${n.item.def.name}야 간식 먹어~` : `${n.item.def.name} 귀여워~`, 2);
      audio.sfx('pop');
      net.action(n.kind, { item: id });
      break;
    }
    case 'gift': {
      const res = await net.request('gift:pick', { giftId: n.item.id });
      if (res?.ok) {
        state.xmas.removeGift(n.item.id);
        audio.sfx('fanfare');
        local.avatar.say(`선물! ${res.reward.label}`, 3);
        UI.toast(`🎁 ${res.reward.label} 획득!${res.reward.type === 'hat' ? " '꾸미기'에서 착용해 보세요" : ''}`, 'info', 4000);
        UI.addChatLine({ system: true, text: `${state.selfNickname}님이 선물을 주웠어요! (${res.reward.label})` });
      } else {
        UI.toast(res?.message || '선물을 주울 수 없어요.', 'warn', 2000);
        if (/가져갔/.test(res?.message || '')) state.xmas.removeGift(n.item.id);
      }
      break;
    }
    default:
      break;
  }
}

function openStallInfo(st) {
  state.local.avatar.playAction('look', 2);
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
    tip.className = 'modal-desc small';
    tip.textContent = '안쪽 의자에 앉으면 종업원에게 주문할 수 있어요. 진열대 앞에서는 무료 시식도 가능!';
    body.append(p, ul, tip);
  });
}

function currentTableId() {
  return state.local?.seat ? tableIdFromSeat(state.local.seat.id) : null;
}

function openOrder() {
  const id = currentTableId();
  if (!id) return UI.toast('의자에 앉아야 주문할 수 있어요.', 'info', 2000);
  state.dining.openMenu(id);
}

function openBill() {
  const id = currentTableId() || state.dining.nearestTableWithDishes(state.local.pos, 2.5)?.table.id;
  if (!id) return UI.toast('테이블에 앉아서 계산서를 확인하세요.', 'info', 2000);
  state.dining.openBill(id);
}

async function eatAtTable() {
  const id = currentTableId() || state.dining.nearestTableWithDishes(state.local.pos, 1.9)?.table.id;
  if (!id) return UI.toast('먹을 음식이 있는 테이블 가까이 가세요.', 'info', 2000);
  afterEat(await state.dining.eat(id, state.local.avatar));
}

// 취기: 술을 마시면 오르고, 어묵 국물·음식을 먹으면 내려감
function afterEat(res) {
  if (!res?.ok || !state.local) return;
  const local = state.local;
  const before = local.dk;
  if (res.menuId === 'soju') local.dk += 1.5;
  else if (res.menuId === 'beer') local.dk += 1;
  else if (res.menuId === 'odeng') local.dk -= 2;
  else local.dk -= 0.4;
  local.dk = Math.max(0, Math.min(10, local.dk));
  if (before < 3 && local.dk >= 3) UI.toast('알딱하게 취했어요~ (어묵 국물이나 음식을 먹으면 깨요)', 'warn', 3000);
  if (before < 7 && local.dk >= 7) UI.toast('많이 취했어요! 화면이 빙글빙글...', 'warn', 3000);
  if (before >= 3 && local.dk < 3) UI.toast('술이 깨고 있어요. 개운하다!', 'info', 2000);
  updateDrunkChip();
}

function updateDrunkChip() {
  const chip = UI.$('#drunk-chip');
  const dk = Math.round(state.local?.dk || 0);
  if (dk <= 0) {
    chip.classList.add('hidden');
    return;
  }
  chip.classList.remove('hidden');
  const level = Math.ceil(dk / 2);
  chip.textContent = `취기 ${'●'.repeat(level)}${'○'.repeat(5 - level)}`;
}

function toggleEmoteBar() {
  const bar = UI.$('#emote-bar');
  if (!bar.childElementCount) {
    for (const em of EMOTES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = em.text;
      b.addEventListener('click', () => {
        state.games.emote(em.id, state.local?.avatar);
        bar.classList.add('hidden');
      });
      bar.appendChild(b);
    }
  }
  bar.classList.toggle('hidden');
}

function standUp() {
  if (!state.local?.seat) return;
  net.leaveSeat();
  state.local.standUp();
  state.dining.setCurrentTable(null);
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
  audio.sfx('clink');
  net.action('cheers');
}

function dance() {
  if (!state.local) return;
  state.local.avatar.playAction('dance', 4);
  state.local.avatar.say('둠칫 둠칫~ 🎶', 3);
  net.action('dance');
}

function jump() {
  if (!state.local) return;
  if (state.local.seat) {
    standUp();
    return;
  }
  if (state.local.jump()) audio.sfx('jump');
}

function throwSnow() {
  const local = state.local;
  if (!local) return;
  const now = performance.now();
  if (now < state.throwReadyAt) return;
  state.throwReadyAt = now + 600;
  const { o, d } = SnowballSystem.aim(local.pos, local.camYaw, local.camPitch);
  if (!local.seat) local.yaw = Math.atan2(d[0], d[2]);
  local.avatar.playAction('throw', 0.6);
  audio.sfx('throw');
  state.snow.spawn({ o, d, ownerId: state.selfId, local: true });
  net.send('snow:throw', { o, d });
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
    if (UI.isModalOpen() && e.code !== 'Escape') return;
    switch (e.code) {
      case 'KeyE':
        interact();
        break;
      case 'Space':
        e.preventDefault();
        jump();
        break;
      case 'KeyF':
      case 'Digit1':
        wave();
        break;
      case 'KeyG':
      case 'Digit2':
        cheers();
        break;
      case 'KeyH':
      case 'Digit3':
        dance();
        break;
      case 'KeyT':
        throwSnow();
        break;
      case 'KeyO':
        openOrder();
        break;
      case 'KeyB':
        openBill();
        break;
      case 'KeyR':
        eatAtTable();
        break;
      case 'KeyM':
        toggleMic();
        break;
      case 'KeyP':
        takePhoto({ world: state.world, roomId: state.roomId, audio, upload: (blob) => state.party.uploadPhoto(blob) });
        break;
      case 'Enter':
        e.preventDefault();
        UI.openChatInput();
        break;
      case 'Escape':
        UI.closeModal();
        break;
      default:
        break;
    }
  }
});

function gatherInput() {
  if (UI.isModalOpen()) return { x: 0, y: 0, run: false };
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
  UI.$('#btn-jump').addEventListener('click', jump);
  UI.$('#btn-wave').addEventListener('click', wave);
  UI.$('#btn-cheers').addEventListener('click', cheers);
  UI.$('#btn-dance').addEventListener('click', dance);
  UI.$('#btn-snow').addEventListener('click', throwSnow);
  UI.$('#btn-run').addEventListener('click', () => {
    state.runToggle = !state.runToggle;
    UI.$('#btn-run').setAttribute('aria-pressed', String(state.runToggle));
  });
  UI.$('#tb-order').addEventListener('click', openOrder);
  UI.$('#tb-eat').addEventListener('click', eatAtTable);
  UI.$('#tb-bill').addEventListener('click', openBill);
  UI.$('#tb-roulette').addEventListener('click', () => currentTableId() && state.games.startRoulette(currentTableId()));
  UI.$('#tb-rps').addEventListener('click', () => currentTableId() && state.games.startRps(currentTableId()));
  UI.$('#btn-emote').addEventListener('click', toggleEmoteBar);
  UI.$('#tb-br31').addEventListener('click', () => currentTableId() && state.party.startBr31(currentTableId()));
  UI.$('#tb-nunchi').addEventListener('click', () => currentTableId() && state.party.startNunchi(currentTableId()));
  UI.$('#btn-receipt').addEventListener('click', () => state.party?.openReceipt());
  UI.$('#btn-album').addEventListener('click', () => state.party?.openAlbum());
  UI.$('#btn-wardrobe').addEventListener('click', () => state.party?.openWardrobe({ inGame: true }));
  UI.$('#btn-wardrobe-lobby').addEventListener('click', () => {
    const p = state.party || new Party({ net, audio, getRoomId: () => null, getSelfId: () => null, getSelfName: () => '' });
    p.openWardrobe({ inGame: false });
  });
  UI.$('#karaoke-stop').addEventListener('click', () => state.games.stopKaraoke());
  UI.$('#btn-photo').addEventListener('click', () => state.world && takePhoto({ world: state.world, roomId: state.roomId, audio, upload: (blob) => state.party.uploadPhoto(blob) }));
  UI.$('#btn-settings').addEventListener('click', () =>
    openSettings({
      audio,
      prefs: state.prefs,
      currentQuality: state.world?.quality,
      onPrefs: (p) => (state.prefs = p),
      onSantaCall: async () => {
        const r = await net.request('santa:call', {});
        if (!r?.ok) UI.toast(r?.message || '산타를 부를 수 없어요.', 'warn', 3000);
      }
    })
  );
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
  UI.$('#chat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = UI.$('#chat-input');
    const text = input.value.trim();
    const wm = /^\/(귓|귓속말|w)\s+(\S+)\s+([\s\S]+)$/i.exec(text);
    if (wm) {
      const r = await net.request('chat:whisper', { to: wm[2], text: wm[3] });
      if (!r?.ok) UI.toast(r?.message || '귓속말을 보내지 못했어요.', 'warn', 2500);
    } else if (text) net.chat(text);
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
function snowTargets() {
  const list = state.npcs.targets();
  for (const r of state.remotes.values()) list.push({ id: r.id, position: r.position });
  return list;
}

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
  state.npcs.update(dt);
  state.snow.update(dt, {
    targets: snowTargets(),
    isBlocked: (x, z) => !world.isWalkable(x, z, 0),
    onHit: (id) => net.send('snow:hit', { target: id })
  });
  state.fireworks.update(dt);
  state.newYear.update(dt);
  state.pets.update(dt);
  state.xmas.update(dt, state.elapsed);
  world.update(dt, state.elapsed, local.pos);

  // 취기는 시간이 지나면 서서히 깨고, 많이 취하면 딸꾹질
  if (local.dk > 0) {
    const before = Math.round(local.dk);
    local.dk = Math.max(0, local.dk - dt / 45);
    if (Math.round(local.dk) !== before) updateDrunkChip();
    if (local.dk >= 6) {
      state.hiccupTimer -= dt;
      if (state.hiccupTimer <= 0) {
        state.hiccupTimer = 6 + Math.random() * 6;
        local.avatar.say('딸꾹!', 1.2);
        audio.sfx('hiccup');
      }
    }
  }

  // 근거리 음성: 가까운 친구 목소리는 크게, 멀면 작게 (같은 테이블은 항상 크게)
  state.proxTimer -= dt;
  if (state.proxTimer <= 0) {
    state.proxTimer = 0.3;
    const myTable = currentTableId();
    for (const r of state.remotes.values()) {
      let v = 1;
      if (state.prefs.proximity) {
        const d = distXZ(local.pos, r.position);
        v = Math.max(0.15, Math.min(1, 1.15 - d / 18));
        if (myTable && state.seatOwners && [...state.seatOwners].some(([sid, pid]) => pid === r.id && tableIdFromSeat(sid) === myTable)) v = 1;
      }
      voice.setPeerVolume(r.id, v);
    }
  }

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
setupPWA();

// 디버그/테스트용 (브라우저 콘솔에서 상태 확인)
window.__jyw = { state, net, voice, audio };
