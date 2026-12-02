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
