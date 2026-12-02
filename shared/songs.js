// 종로 야장 월드 - 캐럴 악보 (저작권이 만료된 전통 캐럴 멜로디)
// 음원 파일 없이 브라우저(Web Audio)가 직접 연주한다. 서버는 노래방 재생 시간을 계산할 때 사용한다.
// 표기: 음이름+옥타브:박자  (R = 쉼표, | 는 마디 구분으로 무시됨)

export const SONGS = [
  {
    id: 'jingle',
    title: '징글벨 (Jingle Bells)',
    tempo: 140,
    beatsPerBar: 4,
    repeat: 2,
    bells: true,
    melody: `
      E4:1 E4:1 E4:2 | E4:1 E4:1 E4:2 | E4:1 G4:1 C4:1.5 D4:0.5 | E4:4 |
      F4:1 F4:1 F4:1.5 F4:0.5 | F4:1 E4:1 E4:1 E4:0.5 E4:0.5 | E4:1 D4:1 D4:1 E4:1 | D4:2 G4:2 |
      E4:1 E4:1 E4:2 | E4:1 E4:1 E4:2 | E4:1 G4:1 C4:1.5 D4:0.5 | E4:4 |
      F4:1 F4:1 F4:1.5 F4:0.5 | F4:1 E4:1 E4:1 E4:0.5 E4:0.5 | G4:1 G4:1 F4:1 D4:1 | C4:4`,
    chords: ['C', 'C', 'C', 'C', 'F', 'C', 'D7', 'G7', 'C', 'C', 'C', 'C', 'F', 'C', 'G7', 'C'],
    // 가사: 반복(절)마다 [시작 마디, 가사] (1857년 원곡, 퍼블릭 도메인)
    lyrics: [
      [
        [0, 'Jingle bells, jingle bells, jingle all the way'],
        [4, 'Oh what fun it is to ride in a one-horse open sleigh, hey!'],
        [8, 'Jingle bells, jingle bells, jingle all the way'],
        [12, 'Oh what fun it is to ride in a one-horse open sleigh!']
      ]
    ]
  },
  {
    id: 'wewish',
    title: 'We Wish You a Merry Christmas',
    tempo: 150,
    beatsPerBar: 3,
    repeat: 3,
    bells: true,
    melody: `
      R:2 G3:1 | C4:1 C4:0.5 D4:0.5 C4:0.5 B3:0.5 | A3:1 A3:1 A3:1 | D4:1 D4:0.5 E4:0.5 D4:0.5 C4:0.5 |
      B3:1 G3:1 G3:1 | E4:1 E4:0.5 F4:0.5 E4:0.5 D4:0.5 | C4:1 A3:1 G3:0.5 G3:0.5 | A3:1 D4:1 B3:1 | C4:3`,
    chords: ['C', 'C', 'F', 'D7', 'G', 'E7', 'Am', 'G7', 'C'],
    lyrics: [
      [
        [0, 'We wish you a merry Christmas,'],
        [2, 'we wish you a merry Christmas,'],
        [4, 'we wish you a merry Christmas'],
        [6, 'and a happy New Year!']
      ]
    ]
  },
  {
    id: 'silent',
    title: '고요한 밤 (Silent Night)',
    tempo: 96,
    beatsPerBar: 3,
    repeat: 1,
    bells: false,
    melody: `
      G4:1.5 A4:0.5 G4:1 | E4:3 | G4:1.5 A4:0.5 G4:1 | E4:3 |
      D5:2 D5:1 | B4:3 | C5:2 C5:1 | G4:3 |
      A4:2 A4:1 | C5:1.5 B4:0.5 A4:1 | G4:1.5 A4:0.5 G4:1 | E4:3 |
      A4:2 A4:1 | C5:1.5 B4:0.5 A4:1 | G4:1.5 A4:0.5 G4:1 | E4:3 |
      D5:2 D5:1 | F5:1.5 D5:0.5 B4:1 | C5:3 | E5:3 |
      C5:1.5 G4:0.5 E4:1 | G4:1.5 F4:0.5 D4:1 | C4:3 | R:3`,
    chords: ['C', 'C', 'C', 'C', 'G', 'G', 'C', 'C', 'F', 'F', 'C', 'C', 'F', 'F', 'C', 'C', 'G', 'G7', 'C', 'C', 'C', 'G7', 'C', 'C'],
    // 1859년 J. F. Young 영어 번역 (퍼블릭 도메인)
    lyrics: [
      [
        [0, 'Silent night, holy night'],
        [4, 'All is calm, all is bright'],
        [8, "Round yon virgin mother and child"],
        [12, 'Holy infant so tender and mild'],
        [16, 'Sleep in heavenly peace'],
        [20, 'Sleep in heavenly peace']
      ]
    ]
  },
  {
    id: 'deck',
    title: 'Deck the Halls',
    tempo: 130,
    beatsPerBar: 4,
    repeat: 2,
    bells: true,
    melody: `
      G4:1.5 F4:0.5 E4:1 D4:1 | C4:1 D4:1 E4:1 C4:1 | D4:0.5 E4:0.5 F4:0.5 D4:0.5 E4:1.5 D4:0.5 | C4:1 B3:1 C4:2 |
      G4:1.5 F4:0.5 E4:1 D4:1 | C4:1 D4:1 E4:1 C4:1 | D4:0.5 E4:0.5 F4:0.5 D4:0.5 E4:1.5 D4:0.5 | C4:1 B3:1 C4:2 |
      D4:1.5 E4:0.5 F4:1 D4:1 | E4:1.5 F4:0.5 G4:1 D4:1 | E4:0.5 F#4:0.5 G4:1 A4:0.5 B4:0.5 C5:1 | B4:1 A4:1 G4:2 |
      G4:1.5 F4:0.5 E4:1 D4:1 | C4:1 D4:1 E4:1 C4:1 | A4:0.5 A4:0.5 A4:0.5 A4:0.5 G4:1.5 F4:0.5 | E4:1 D4:1 C4:2`,
    chords: ['C', 'C', 'G7', 'C', 'C', 'C', 'G7', 'C', 'G', 'C', 'D7', 'G', 'C', 'C', 'F', 'C'],
    // 1862년 T. Oliphant 영어 가사 (퍼블릭 도메인)
    lyrics: [
      [
        [0, 'Deck the halls with boughs of holly, fa la la la la, la la la la'],
        [4, "'Tis the season to be jolly, fa la la la la, la la la la"],
        [8, 'Don we now our gay apparel, fa la la, la la la, la la la'],
        [12, 'Troll the ancient Yuletide carol, fa la la la la, la la la la']
      ],
      [
        [0, 'See the blazing Yule before us, fa la la la la, la la la la'],
        [4, 'Strike the harp and join the chorus, fa la la la la, la la la la'],
        [8, 'Follow me in merry measure, fa la la, la la la, la la la'],
        [12, 'While I tell of Yuletide treasure, fa la la la la, la la la la']
      ]
    ]
  }
];

/** 노래 시작 후 elapsedSec 초에 보여줄 가사 { now, next } */
export function lyricAt(song, elapsedSec) {
  if (!song?.lyrics?.length || elapsedSec < 0) return { now: '', next: song?.lyrics?.[0]?.[0]?.[1] || '' };
  const beats = (elapsedSec * song.tempo) / 60;
  const perRepeat = songBeats(song);
  const rep = Math.floor(beats / perRepeat);
  if (rep >= song.repeat) return { now: '', next: '' };
  const bar = Math.floor((beats % perRepeat) / song.beatsPerBar);
  const verse = song.lyrics[Math.min(rep, song.lyrics.length - 1)];
  let idx = 0;
  for (let i = 0; i < verse.length; i++) if (verse[i][0] <= bar) idx = i;
  const nextLine = verse[idx + 1]?.[1] || (rep + 1 < song.repeat ? song.lyrics[Math.min(rep + 1, song.lyrics.length - 1)][0][1] : '');
  return { now: verse[idx][1], next: nextLine };
}

export const CHORDS = {
  C: ['C3', 'E3', 'G3'],
  F: ['F3', 'A3', 'C4'],
  G: ['G3', 'B3', 'D4'],
  G7: ['G3', 'B3', 'F4'],
  D7: ['D3', 'F#3', 'C4'],
  E7: ['E3', 'G#3', 'D4'],
  Am: ['A3', 'C4', 'E4'],
  Dm: ['D3', 'F3', 'A3']
};

const NOTE_INDEX = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };

/** "E4" → 주파수(Hz) */
export function noteFreq(name) {
  const m = /^([A-G]#?)(\d)$/.exec(name);
  if (!m) return 0;
  const midi = (Number(m[2]) + 1) * 12 + NOTE_INDEX[m[1]];
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function parseMelody(text) {
  return text
    .split(/\s+/)
    .filter((t) => t && t !== '|')
    .map((t) => {
      const [n, b] = t.split(':');
      return { note: n === 'R' ? null : n, beats: Number(b) || 1 };
    });
}

export function songBeats(song) {
  return parseMelody(song.melody).reduce((s, n) => s + n.beats, 0);
}

/** 반복 포함 전체 재생 시간(초) */
export function songDurationSec(song) {
  return (songBeats(song) * 60 * song.repeat) / song.tempo;
}

export function songById(id) {
  return SONGS.find((s) => s.id === id) || null;
}
