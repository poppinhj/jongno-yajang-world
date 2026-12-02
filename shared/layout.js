// 종로 야장 월드 - 서버/클라이언트 공용 데이터 (메뉴, 포장마차, 테이블, 종업원, ATM)
// 서버(server/game.js)와 클라이언트(client/src/*.js)가 같은 파일을 import 해서 배치가 항상 일치한다.

export const START_MONEY = 50000;
export const ATM_AMOUNT = 30000;
export const ATM_COOLDOWN_MS = 20000;
export const MAX_DISHES_PER_TABLE = 8;
export const MAX_ITEMS_PER_ORDER = 6;

export const MENU = {
  tteokbokki: { name: '떡볶이', price: 5000, bites: 4, hot: true, kind: 'food', line: '떡볶이 한 입! 맵다 맵다~' },
  odeng: { name: '어묵꼬치', price: 2000, bites: 3, hot: true, kind: 'food', line: '어묵 국물 후루룩, 속이 풀린다~' },
  sundae: { name: '모둠순대', price: 7000, bites: 4, hot: true, kind: 'food', line: '순대에 소금 콕! 맛있다' },
  skewer: { name: '닭꼬치', price: 3500, bites: 3, hot: true, kind: 'food', line: '닭꼬치 냠냠, 불맛 최고!' },
  soju: { name: '소주', price: 5000, bites: 5, hot: false, kind: 'drink', line: '캬~ 소주 한 잔!' },
  beer: { name: '생맥주', price: 4500, bites: 4, hot: false, kind: 'drink', line: '시원한 생맥주 꿀꺽꿀꺽!' },
  pajeon: { name: '해물파전', price: 13000, bites: 5, hot: true, kind: 'food', line: '바삭한 해물파전 한 조각!' },
  bungeoppang: { name: '붕어빵(3개)', price: 2000, bites: 3, hot: true, kind: 'food', line: '붕어빵은 머리부터 먹는 파!' },
  hotteok: { name: '꿀호떡', price: 1500, bites: 2, hot: true, kind: 'food', line: '앗 뜨거! 꿀호떡 최고' },
  nogari: { name: '노가리', price: 4000, bites: 4, hot: false, kind: 'food', line: '노가리에 마요네즈 콕!' }
};

export const STALLS = [
  {
    id: 'stall-1',
    name: '종로 할매포차',
    side: 1,
    z: 10,
    color: 0xd8342a,
    display: ['tteokbokki', 'odeng', 'sundae'],
    menu: ['tteokbokki', 'odeng', 'sundae', 'soju', 'beer'],
    desc: '종로 3가 골목의 터줏대감. 매콤한 떡볶이와 뜨끈한 어묵 국물로 유명한 집이에요.'
  },
  {
    id: 'stall-2',
    name: '을지로 꼼장어',
    side: -1,
    z: 0,
    color: 0xe0622a,
    display: ['skewer', 'soju', 'pajeon'],
    menu: ['pajeon', 'skewer', 'odeng', 'soju', 'beer'],
    desc: '연탄불에 구운 꼼장어와 바삭한 해물파전. 퇴근길 직장인들의 성지.'
  },
  {
    id: 'stall-3',
    name: '청계 닭꼬치',
    side: 1,
    z: -14,
    color: 0xc92a3a,
    display: ['skewer', 'beer', 'hotteok'],
    menu: ['skewer', 'hotteok', 'nogari', 'beer', 'soju'],
    desc: '숯불 닭꼬치와 시원한 생맥주. 연말에는 줄 서서 먹는 곳이에요.'
  },
  {
    id: 'stall-4',
    name: '겨울 붕어빵',
    side: -1,
    z: -26,
    color: 0xd8342a,
    display: ['bungeoppang', 'hotteok', 'odeng'],
    menu: ['bungeoppang', 'hotteok', 'odeng', 'tteokbokki'],
    desc: '겨울에만 열리는 간식 포차. 팥붕 vs 슈붕 논쟁은 여기서 끝내세요.'
  }
];

export const OUTDOOR_TABLES = [
  { id: 'out-1', name: '야장 1번 테이블', x: -4.3, z: 13, menu: ['nogari', 'beer', 'soju', 'pajeon'] },
  { id: 'out-2', name: '야장 2번 테이블', x: 4.3, z: -2.5, menu: ['nogari', 'beer', 'soju', 'skewer'] },
  { id: 'out-3', name: '야장 3번 테이블', x: -4.3, z: -13, menu: ['nogari', 'beer', 'soju', 'tteokbokki'] },
  { id: 'out-4', name: '야장 4번 테이블', x: 4.3, z: -29, menu: ['nogari', 'beer', 'soju', 'odeng'] }
];

/** 포장마차 로컬 좌표(앞쪽 = +z, 골목 중앙 방향) → 월드 좌표 */
export function stallLocal(stall, lx, lz) {
  return { x: stall.side * 4.7 - stall.side * lz, z: stall.z + stall.side * lx };
}

function nearestStall(z) {
  return STALLS.reduce((best, s) => (Math.abs(s.z - z) < Math.abs(best.z - z) ? s : best), STALLS[0]);
}

export const TABLES = [
  ...STALLS.map((s) => {
    const c = stallLocal(s, 0, 0.75);
    return { id: s.id, name: s.name, kind: 'steel', x: c.x, z: c.z, menu: s.menu, kitchen: s.id, serve: stallLocal(s, -1.35, 1.9) };
  }),
  ...OUTDOOR_TABLES.map((t) => ({
    id: t.id,
    name: t.name,
    kind: 'plastic',
    x: t.x,
    z: t.z,
    menu: t.menu,
    kitchen: nearestStall(t.z).id,
    serve: { x: t.x - Math.sign(t.x) * 1.35, z: t.z + 0.9 }
  }))
];

export const KITCHENS = Object.fromEntries(
  STALLS.map((s) => [s.id, { id: s.id, name: s.name, cook: stallLocal(s, -1.7, -0.9) }])
);

export const NPCS = [
  { id: 'npc-imo', name: '포차 이모', look: 'imo', home: 'stall-1' },
  { id: 'npc-boss', name: '사장님', look: 'boss', home: 'stall-2' },
  { id: 'npc-alba', name: '알바생', look: 'alba', home: 'stall-3' }
];

// 종업원이 한가할 때 돌아다니는 지점 (골목 중앙 + 광장 앞쪽)
export const PATROL = [
  { x: 0, z: 20 },
  { x: -1, z: 8 },
  { x: 1, z: -4 },
  { x: -1, z: -17 },
  { x: 1, z: -31 },
  { x: 0, z: -39 },
  { x: -9, z: -43.5 },
  { x: 9, z: -43.5 },
  { x: -4, z: -43 },
  { x: 4, z: -43 }
];

export const ATM = { x: -13.4, z: -47, use: { x: -12.3, z: -47 } };

// 광장 노래자랑 무대 (사각형 안에 서 있으면 노래 시작 가능)
export const STAGE = { x: 9, z: -55, w: 5, d: 3.2 };
// 폭죽 상자
export const FIREWORK_BOX = { x: -3.5, z: -45 };
// 눈사람 위치
export const SNOWMAN = { x: -8, z: -55.5 };

export const EMOTES = [
  { id: 'heart', text: '❤️' },
  { id: 'lol', text: 'ㅋㅋㅋ' },
  { id: 'clap', text: '👏' },
  { id: 'yum', text: '😋' },
  { id: 'cold', text: '🥶' },
  { id: 'party', text: '🎉' }
];

export const MAX_SAVED_MONEY = 2000000;

// ---------- 아바타 꾸미기 ----------
export const HATS = [
  { id: 'none', name: '없음', free: true },
  { id: 'beanie', name: '니트 모자', free: true },
  { id: 'cap', name: '야구 모자', free: true },
  { id: 'earmuff', name: '귀마개', free: true },
  { id: 'santa', name: '산타 모자', free: false },
  { id: 'antlers', name: '루돌프 뿔', free: false },
  { id: 'crown', name: '왕관', free: false },
  { id: 'party', name: '파티 고깔', free: false }
];
export const SCARVES = {
  red: { name: '빨강', color: 0xd32f2f },
  green: { name: '초록', color: 0x2e7d32 },
  blue: { name: '파랑', color: 0x1e63c6 },
  yellow: { name: '노랑', color: 0xf0c040 },
  white: { name: '하양', color: 0xeeeeee },
  pink: { name: '분홍', color: 0xff6fae }
};
export function isFreeHat(id) {
  return !!HATS.find((h) => h.id === id && h.free);
}
export function hatById(id) {
  return HATS.find((h) => h.id === id) || HATS[0];
}

// ---------- 포차 다트 (광장 오른쪽 건물 벽) ----------
export const DARTBOARD = { x: 14.92, y: 1.7, z: -47.5, throwAt: { x: 12.2, z: -47.5 } };
export function dartPrize(score) {
  if (score >= 120) return 10000;
  if (score >= 80) return 5000;
  if (score >= 40) return 2000;
  return 0;
}

// ---------- 길냥이 / 강아지 (서버 시간 기준으로 모두에게 같은 위치) ----------
export const PETS = [
  {
    id: 'cat-cheese',
    kind: 'cat',
    name: '치즈냥',
    color: 0xf0a030,
    speed: 0.7,
    path: [
      { x: -2.2, z: 16 }, { x: -2.2, z: 6 }, { x: 2.0, z: 3 }, { x: 2.2, z: -9 }, { x: -1.8, z: -18 },
      { x: -2.0, z: -33 }, { x: 0.5, z: -38 }, { x: 2.2, z: -24 }, { x: 1.8, z: 8 }
    ]
  },
  {
    id: 'dog-baekgu',
    kind: 'dog',
    name: '백구',
    color: 0xf3eee2,
    speed: 1.0,
    path: [
      { x: 0, z: -41.5 }, { x: -9, z: -44 }, { x: -11, z: -52 }, { x: -3, z: -56 }, { x: 4, z: -56.5 },
      { x: 12, z: -52 }, { x: 11, z: -43 }, { x: 3, z: -42 }, { x: 0, z: -30 }, { x: 0, z: -41.5 }
    ]
  }
];

/** t(ms) 시점의 펫 위치: 경로를 따라 걷다가 각 지점에서 4초씩 쉬어 감 */
export function petState(pet, tMs) {
  const pts = pet.path;
  const pause = 4;
  const segs = [];
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const dur = len / pet.speed;
    segs.push({ a, b, dur, start: total });
    total += dur + pause;
  }
  let t = (tMs / 1000) % total;
  for (const s of segs) {
    if (t < s.start + s.dur) {
      const k = Math.max(0, (t - s.start) / s.dur);
      return { x: s.a.x + (s.b.x - s.a.x) * k, z: s.a.z + (s.b.z - s.a.z) * k, ry: Math.atan2(s.b.x - s.a.x, s.b.z - s.a.z), moving: true };
    }
    if (t < s.start + s.dur + pause) {
      return { x: s.b.x, z: s.b.z, ry: Math.atan2(s.b.x - s.a.x, s.b.z - s.a.z), moving: false };
    }
  }
  return { x: pts[0].x, z: pts[0].z, ry: 0, moving: false };
}

// ---------- 크리스마스 이브 산타 이벤트 ----------
// 12월 24일 22:00 ~ 12월 25일 02:00 (KST) 사이, 매 정각과 30분에 산타 썰매가 지나가며 선물을 떨어뜨린다.
export const SANTA_FLIGHT_MS = 14000;
export function santaSlot(nowMs) {
  const KST = 9 * 3600 * 1000;
  const k = new Date(nowMs + KST);
  const mon = k.getUTCMonth();
  const day = k.getUTCDate();
  const h = k.getUTCHours();
  const inWindow = (mon === 11 && day === 24 && h >= 22) || (mon === 11 && day === 25 && h < 2);
  if (!inWindow) return null;
  return Math.floor(nowMs / (30 * 60 * 1000)); // 30분 단위 슬롯 번호
}

export const GIFT_REWARDS = [
  { type: 'money', amount: 5000, weight: 30 },
  { type: 'money', amount: 10000, weight: 25 },
  { type: 'money', amount: 30000, weight: 8 },
  { type: 'hat', item: 'santa', weight: 12 },
  { type: 'hat', item: 'antlers', weight: 12 },
  { type: 'hat', item: 'party', weight: 10 },
  { type: 'hat', item: 'crown', weight: 3 }
];

export function inStage(x, z, margin = 0) {
  return Math.abs(x - STAGE.x) <= STAGE.w / 2 + margin && Math.abs(z - STAGE.z) <= STAGE.d / 2 + margin;
}

/** 다음 한국 시간(KST) 1월 1일 0시 (epoch ms). 1월 1일 당일에는 그날 0시를 돌려줌 */
export function newYearTarget(nowMs) {
  const KST = 9 * 3600 * 1000;
  const k = new Date(nowMs + KST);
  const thisYear = Date.UTC(k.getUTCFullYear(), 0, 1) - KST;
  if (nowMs - thisYear < 24 * 3600 * 1000) return thisYear;
  return Date.UTC(k.getUTCFullYear() + 1, 0, 1) - KST;
}

export function tableById(id) {
  return TABLES.find((t) => t.id === id) || null;
}

export function tableIdFromSeat(seatId) {
  const m = /^seat-(.+)-\d+$/.exec(seatId || '');
  return m ? m[1] : null;
}

export function formatWon(n) {
  return `${Number(n || 0).toLocaleString('ko-KR')}원`;
}

export function summarizeItems(items) {
  const counts = new Map();
  for (const it of items) counts.set(it.menuId, (counts.get(it.menuId) || 0) + 1);
  return [...counts].map(([id, n]) => `${MENU[id]?.name || id} ${n}`).join(', ');
}
