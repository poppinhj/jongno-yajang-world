// 종로 야장 월드 - 소리 (캐럴 배경음악 신시사이저, 효과음, 거리 소음, 노래방 반주)
// 음원 파일 없이 Web Audio 로 직접 합성한다. client/public/music/playlist.json 이 있으면 그 mp3 를 배경음으로 사용.
import { SONGS, CHORDS, parseMelody, noteFreq, songById, songDurationSec } from '../../shared/songs.js';

const STORE = 'jyw:audio';

function loadSettings() {
  try {
    return { bgmOn: true, bgmVol: 0.5, sfxVol: 0.7, ...JSON.parse(localStorage.getItem(STORE) || '{}') };
  } catch {
    return { bgmOn: true, bgmVol: 0.5, sfxVol: 0.7 };
  }
}

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.settings = loadSettings();
    this.song = null; // 현재 연주 중 { events, index, timer, endTime, karaoke }
    this.bgmIndex = Math.floor(Math.random() * SONGS.length);
    this.nextTimer = null;
    this.karaoke = false;
    this.ducked = false;
    this.files = [];
    this.fileAudio = null;
    this.onSongChange = null;
  }

  get ready() {
    return !!this.ctx;
  }

  /** 사용자 터치(클릭) 이벤트 안에서 호출 */
  unlock() {
    if (this.ctx) {
      this.ctx.resume?.();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);

    // 배경음악 버스 (+ 약한 에코)
    this.bgmGain = ctx.createGain();
    this.bgmGain.gain.value = this.bgmLevel();
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.27;
    const fb = ctx.createGain();
    fb.gain.value = 0.25;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    this.bgmIn = ctx.createGain();
    this.bgmIn.connect(this.bgmGain);
    this.bgmIn.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(this.bgmGain);
    this.bgmGain.connect(this.master);

    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = this.settings.sfxVol;
    this.sfxGain.connect(this.master);

    this.noiseBuf = this.makeNoise();
    this.startAmbience();
    ctx.resume?.();
    this.loadPlaylist().finally(() => {
      if (this.settings.bgmOn && !this.karaoke) this.playNextBgm(0.8);
    });
  }

  bgmLevel() {
    if (!this.settings.bgmOn && !this.karaoke) return 0;
    const base = this.karaoke ? Math.max(0.55, this.settings.bgmVol) : this.settings.bgmVol;
    return base * (this.ducked && !this.karaoke ? 0.35 : 1) * 0.9;
  }

  applyBgmLevel(ramp = 0.4) {
    if (!this.ctx) return;
    const g = this.bgmGain.gain;
    g.cancelScheduledValues(this.ctx.currentTime);
    g.setTargetAtTime(this.bgmLevel(), this.ctx.currentTime, ramp / 3);
    if (this.fileAudio) this.fileAudio.volume = Math.min(1, this.bgmLevel());
  }

  saveSettings() {
    localStorage.setItem(STORE, JSON.stringify(this.settings));
  }

  setBgmEnabled(on) {
    this.settings.bgmOn = on;
    this.saveSettings();
    if (!this.ctx) return;
    if (on && !this.song && !this.karaoke && !this.fileAudio?.src) this.playNextBgm(0.3);
    if (!on && !this.karaoke) {
      this.stopSong();
      this.fileAudio?.pause();
    }
    if (on && this.fileAudio && this.files.length) this.fileAudio.play().catch(() => {});
    this.applyBgmLevel();
  }

  setBgmVolume(v) {
    this.settings.bgmVol = v;
    this.saveSettings();
    this.applyBgmLevel(0.1);
  }

  setSfxVolume(v) {
    this.settings.sfxVol = v;
    this.saveSettings();
    if (this.sfxGain) this.sfxGain.gain.value = v;
    if (this.ambGain) this.ambGain.gain.value = 0.045 * v;
  }

  /** 음성 채팅 중 누가 말하면 배경음을 줄임 */
  duck(on) {
    if (this.ducked === on) return;
    this.ducked = on;
    this.applyBgmLevel(on ? 0.2 : 1.2);
  }

  // ------------------------------------------------------------
  // 사용자 mp3 재생목록 (선택)
  // ------------------------------------------------------------
  async loadPlaylist() {
    try {
      const res = await fetch('/music/playlist.json', { cache: 'no-cache' });
      if (!res.ok) return;
      const list = await res.json();
      this.files = (Array.isArray(list) ? list : list.files || []).filter((f) => typeof f === 'string' && f);
    } catch {
      this.files = [];
    }
  }

  playFile(index) {
    const name = this.files[index % this.files.length];
    if (!this.fileAudio) {
      this.fileAudio = new Audio();
      this.fileAudio.addEventListener('ended', () => {
        if (!this.karaoke && this.settings.bgmOn) this.playNextBgm(1.5);
      });
    }
    this.fileAudio.src = `/music/${encodeURIComponent(name)}`;
    this.fileAudio.volume = Math.min(1, this.bgmLevel());
    this.fileAudio.play().catch(() => {});
    this.currentTitle = name.replace(/\.[a-z0-9]+$/i, '');
    this.onSongChange?.(this.currentTitle);
  }

  // ------------------------------------------------------------
  // 캐럴 신시사이저
  // ------------------------------------------------------------
  playNextBgm(delaySec = 2.5) {
    clearTimeout(this.nextTimer);
    if (!this.ctx || !this.settings.bgmOn || this.karaoke) return;
    this.nextTimer = setTimeout(() => {
      if (!this.settings.bgmOn || this.karaoke) return;
      if (this.files.length) {
        this.playFile(this.bgmIndex++);
        return;
      }
      const song = SONGS[this.bgmIndex % SONGS.length];
      this.bgmIndex++;
      this.startSong(song, this.ctx.currentTime + 0.1, { onEnd: () => this.playNextBgm(2.5) });
    }, delaySec * 1000);
  }

  nextTrack() {
    if (!this.ctx || this.karaoke) return;
    this.stopSong();
    this.fileAudio?.pause();
    this.playNextBgm(0.2);
  }

  buildEvents(song, t0, karaoke) {
    const spb = 60 / song.tempo;
    const melody = parseMelody(song.melody);
    const total = melody.reduce((s, n) => s + n.beats, 0);
    const events = [];
    const vol = karaoke ? 1.15 : 1;
    for (let r = 0; r < song.repeat; r++) {
      const base = t0 + r * total * spb;
      let beat = 0;
      for (const n of melody) {
        if (n.note) events.push({ t: base + beat * spb, kind: 'mel', f: noteFreq(n.note), dur: n.beats * spb, vol });
        beat += n.beats;
      }
      const bars = Math.ceil(total / song.beatsPerBar);
      for (let b = 0; b < bars; b++) {
        const chord = CHORDS[song.chords[b % song.chords.length]] || CHORDS.C;
        const bt = base + b * song.beatsPerBar * spb;
        const barDur = song.beatsPerBar * spb;
        events.push({ t: bt, kind: 'pad', notes: chord, dur: barDur, vol });
        events.push({ t: bt, kind: 'bass', f: noteFreq(chord[0]) / 2, dur: barDur * 0.55, vol });
        if (song.beatsPerBar === 4) events.push({ t: bt + 2 * spb, kind: 'bass', f: noteFreq(chord[0]) / 2, dur: barDur * 0.45, vol: vol * 0.8 });
        if (song.bells) for (let k = 0; k < song.beatsPerBar; k++) events.push({ t: bt + k * spb, kind: 'shaker', vol: k % 2 ? 0.6 : 1 });
      }
    }
    events.sort((a, b) => a.t - b.t);
    return { events, endTime: t0 + total * spb * song.repeat };
  }

  startSong(song, startTime, { karaoke = false, onEnd } = {}) {
    this.stopSong();
    const { events, endTime } = this.buildEvents(song, startTime, karaoke);
    const state = { song, events, index: 0, endTime, karaoke, onEnd, timer: null };
    this.song = state;
    this.currentTitle = song.title;
    this.onSongChange?.(song.title);
    const pump = () => {
      if (this.song !== state) return;
      const now = this.ctx.currentTime;
      while (state.index < events.length && events[state.index].t < now + 0.6) {
        const e = events[state.index++];
        if (e.t < now - 0.05) continue;
        this.playEvent(e);
      }
      if (now > state.endTime + 0.3) {
        clearInterval(state.timer);
        if (this.song === state) this.song = null;
        state.onEnd?.();
      }
    };
    state.timer = setInterval(pump, 100);
    pump();
  }

  stopSong() {
    if (this.song) {
      clearInterval(this.song.timer);
      this.song = null;
    }
    clearTimeout(this.nextTimer);
  }

  playEvent(e) {
    const dest = this.bgmIn;
    switch (e.kind) {
      case 'mel':
        // 오르골 / 종소리 느낌: 기음 + 배음, 빠른 감쇠
        this.tone(e.f, e.t, Math.max(0.45, e.dur * 1.6), { type: 'sine', vol: 0.16 * e.vol, dest, attack: 0.004 });
        this.tone(e.f * 2, e.t, Math.max(0.3, e.dur), { type: 'sine', vol: 0.05 * e.vol, dest, attack: 0.002 });
        this.tone(e.f * 3.01, e.t, 0.25, { type: 'sine', vol: 0.025 * e.vol, dest, attack: 0.002 });
        break;
      case 'pad':
        for (const n of e.notes) this.tone(noteFreq(n), e.t, e.dur * 0.95, { type: 'triangle', vol: 0.022 * e.vol, dest, attack: 0.08, sustain: true });
        break;
      case 'bass':
        this.tone(e.f, e.t, e.dur, { type: 'triangle', vol: 0.11 * e.vol, dest, attack: 0.01 });
        break;
      case 'shaker':
        this.noise(e.t, 0.07, { type: 'highpass', freq: 7000, vol: 0.035 * e.vol, dest });
        break;
      default:
        break;
    }
  }

  tone(freq, t, dur, { type = 'sine', vol = 0.2, dest, attack = 0.005, sustain = false, slideTo } = {}) {
    if (!this.ctx || !freq) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    if (sustain) {
      g.gain.setValueAtTime(vol, t + Math.max(attack, dur - 0.15));
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
    } else {
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    osc.connect(g);
    g.connect(dest || this.sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  makeNoise() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  noise(t, dur, { type = 'bandpass', freq = 1000, q = 1, vol = 0.2, dest, sweepTo } = {}) {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(dest || this.sfxGain);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  startAmbience() {
    // 거리 웅성거림: 낮은 대역 노이즈를 천천히 흔들기
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.value = 420;
    lp.Q.value = 0.6;
    this.ambGain = this.ctx.createGain();
    this.ambGain.gain.value = 0.045 * this.settings.sfxVol;
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.15;
    lfoGain.gain.value = 120;
    lfo.connect(lfoGain);
    lfoGain.connect(lp.frequency);
    src.connect(lp);
    lp.connect(this.ambGain);
    this.ambGain.connect(this.master);
    src.start();
    lfo.start();
  }

  // ------------------------------------------------------------
  // 노래방 반주 (모든 접속자가 같은 시각에 시작)
  // ------------------------------------------------------------
  playKaraoke(songId, delaySec, onEnd) {
    const song = songById(songId);
    if (!this.ctx || !song) return 0;
    this.karaoke = true;
    this.stopSong();
    this.fileAudio?.pause();
    this.applyBgmLevel(0.2);
    // 이미 시작 시각이 지났으면(늦게 입장) 남은 부분부터
    const start = this.ctx.currentTime + Math.max(0.05, delaySec);
    const offset = Math.max(0, -delaySec);
    this.startSong(song, start - offset, { karaoke: true, onEnd: () => this.endKaraoke(onEnd) });
    return songDurationSec(song);
  }

  endKaraoke(onEnd) {
    if (!this.karaoke) return;
    this.karaoke = false;
    this.stopSong();
    this.applyBgmLevel(0.5);
    onEnd?.();
    if (this.settings.bgmOn) {
      if (this.files.length && this.fileAudio?.src) this.fileAudio.play().catch(() => {});
      else this.playNextBgm(3);
    }
  }

  // ------------------------------------------------------------
  // 효과음
  // ------------------------------------------------------------
  sfx(name) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.01;
    switch (name) {
      case 'clink': // 건배 "짠"
        this.tone(2093, t, 0.6, { vol: 0.12 });
        this.tone(2637, t + 0.015, 0.5, { vol: 0.08 });
        this.tone(3520, t + 0.03, 0.35, { vol: 0.05 });
        break;
      case 'throw':
        this.noise(t, 0.25, { type: 'bandpass', freq: 600, sweepTo: 2400, q: 2, vol: 0.25 });
        break;
      case 'hit':
        this.noise(t, 0.22, { type: 'lowpass', freq: 1800, sweepTo: 300, vol: 0.5 });
        this.tone(180, t, 0.15, { type: 'triangle', vol: 0.15, slideTo: 80 });
        break;
      case 'serve': // 딩동
        this.tone(1318, t, 0.5, { vol: 0.12 });
        this.tone(1046, t + 0.22, 0.7, { vol: 0.12 });
        break;
      case 'sizzle':
        for (let i = 0; i < 6; i++) this.noise(t + i * 0.18, 0.25, { type: 'highpass', freq: 4000, vol: 0.06 });
        break;
      case 'cash': // 계산 "띠링"
        this.tone(1568, t, 0.12, { type: 'square', vol: 0.05 });
        this.tone(2093, t + 0.09, 0.6, { vol: 0.12 });
        this.noise(t + 0.08, 0.3, { type: 'highpass', freq: 6000, vol: 0.06 });
        break;
      case 'atm':
        for (let i = 0; i < 3; i++) this.tone(1200, t + i * 0.12, 0.08, { type: 'square', vol: 0.04 });
        this.noise(t + 0.45, 0.5, { type: 'bandpass', freq: 3000, q: 4, vol: 0.08 });
        break;
      case 'jump':
        this.tone(320, t, 0.22, { type: 'triangle', vol: 0.12, slideTo: 720 });
        break;
      case 'pop':
        this.tone(880, t, 0.12, { type: 'sine', vol: 0.1, slideTo: 1400 });
        break;
      case 'eat':
        this.noise(t, 0.08, { type: 'bandpass', freq: 1500, q: 3, vol: 0.12 });
        this.noise(t + 0.15, 0.08, { type: 'bandpass', freq: 1300, q: 3, vol: 0.1 });
        break;
      case 'drink':
        for (let i = 0; i < 3; i++) this.tone(420 + i * 40, t + i * 0.16, 0.12, { type: 'sine', vol: 0.08, slideTo: 260 });
        break;
      case 'hiccup':
        this.tone(500, t, 0.12, { type: 'triangle', vol: 0.12, slideTo: 900 });
        break;
      case 'boom': // 폭죽
        this.noise(t, 1.4, { type: 'lowpass', freq: 900, sweepTo: 80, vol: 0.55 });
        this.noise(t + 0.05, 1.2, { type: 'highpass', freq: 3000, vol: 0.08 });
        break;
      case 'launch':
        this.noise(t, 0.9, { type: 'bandpass', freq: 800, sweepTo: 3500, q: 3, vol: 0.12 });
        break;
      case 'tick':
        this.tone(1000, t, 0.05, { type: 'square', vol: 0.03 });
        break;
      case 'drumroll':
        for (let i = 0; i < 24; i++) this.noise(t + i * 0.06, 0.06, { type: 'bandpass', freq: 220, q: 1, vol: 0.12 + i * 0.006 });
        break;
      case 'fanfare': {
        const notes = [523, 659, 784, 1046];
        notes.forEach((f, i) => this.tone(f, t + i * 0.12, 0.5, { type: 'triangle', vol: 0.1 }));
        this.tone(1046, t + 0.5, 0.9, { type: 'triangle', vol: 0.12 });
        break;
      }
      case 'countdown':
        this.tone(880, t, 0.25, { type: 'sine', vol: 0.18 });
        break;
      case 'bell': // 제야의 종
        this.tone(196, t, 4.5, { type: 'sine', vol: 0.3 });
        this.tone(392.5, t, 3.5, { type: 'sine', vol: 0.12 });
        this.tone(588, t, 2.5, { type: 'sine', vol: 0.06 });
        break;
      case 'click':
        this.tone(1400, t, 0.04, { type: 'square', vol: 0.02 });
        break;
      case 'shutter':
        this.noise(t, 0.06, { type: 'highpass', freq: 2000, vol: 0.3 });
        this.noise(t + 0.09, 0.05, { type: 'highpass', freq: 2500, vol: 0.25 });
        break;
      default:
        break;
    }
  }
}
