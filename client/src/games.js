// 종로 야장 월드 - 테이블 게임(누가 쏘나 룰렛, 가위바위보), 노래방, 이모티콘
import { SONGS, songById, lyricAt } from '../../shared/songs.js';
import { EMOTES, formatWon } from '../../shared/layout.js';
import * as UI from './ui.js';

const RPS = {
  rock: { label: '바위', icon: '✊' },
  scissors: { label: '가위', icon: '✌️' },
  paper: { label: '보', icon: '✋' }
};

export class Games {
  /**
   * @param {{ net: any, audio: any, getSelfId: () => string, getSelfName: () => string, getAvatar: (id:string)=>any, world: any }} opts
   */
  constructor(opts) {
    Object.assign(this, opts);
    this.karaoke = null;
    this.karaokeTimer = null;
  }

  // ---------- 누가 쏘나 룰렛 ----------
  async startRoulette(tableId) {
    const res = await this.net.request('table:roulette', { tableId });
    if (!res?.ok) UI.toast(res?.message || '룰렛을 돌릴 수 없어요.', 'warn', 3000);
  }

  showRoulette(e) {
    const me = this.getSelfName();
    UI.openModal(`${e.tableName} · 오늘은 누가 쏘나?`, (body) => {
      const wheel = document.createElement('div');
      wheel.className = 'roulette';
      const items = e.names.map((n) => {
        const d = document.createElement('div');
        d.className = 'roulette-item';
        d.textContent = n;
        wheel.appendChild(d);
        return d;
      });
      const result = document.createElement('p');
      result.className = 'roulette-result';
      result.textContent = `${e.by}님이 룰렛을 돌렸어요! 두구두구...`;
      body.append(wheel, result);
      this.audio?.sfx('drumroll');
      const winnerIdx = e.names.indexOf(e.winner);
      const total = e.spinMs || 3500;
      let idx = 0;
      let elapsed = 0;
      let delay = 60;
      const step = () => {
        items.forEach((el, i) => el.classList.toggle('on', i === idx));
        this.audio?.sfx('tick');
        elapsed += delay;
        const remaining = total - elapsed;
        if (remaining <= 0 && idx === winnerIdx) {
          items[idx].classList.add('winner');
          result.textContent = `당첨! 오늘은 ${e.winner}님이 쏩니다!${e.total ? ` (현재 계산서 ${formatWon(e.total)})` : ''}`;
          this.audio?.sfx('fanfare');
          this.getAvatarByName?.(e.winner)?.say('으악! 내가 쏜다...', 3);
          if (e.winner === me) UI.toast('당첨! 계산서에서 "내가 쏜다!"를 눌러 주세요 ㅎㅎ', 'warn', 4000);
          return;
        }
        idx = (idx + 1) % items.length;
        delay = Math.min(320, delay * (remaining < 1200 ? 1.25 : 1.05));
        setTimeout(step, delay);
      };
      step();
    });
    UI.addChatLine({ system: true, text: `${e.tableName} 룰렛 결과: ${e.winner}님이 쏩니다!` });
  }

  // ---------- 가위바위보 ----------
  async startRps(tableId) {
    const res = await this.net.request('rps:start', { tableId });
    if (!res?.ok) UI.toast(res?.message || '가위바위보를 시작할 수 없어요.', 'warn', 3000);
  }

  showRpsRound(e) {
    const me = this.getSelfId();
    if (!e.players.some((p) => p.id === me)) {
      UI.toast(`${e.tableName}에서 가위바위보 중!`, 'info', 2000);
      return;
    }
    this.audio?.sfx('pop');
    UI.openModal(`가위바위보! (${e.players.map((p) => p.name).join(' vs ')})`, (body) => {
      const p = document.createElement('p');
      p.className = 'modal-desc';
      let left = e.seconds || 9;
      p.textContent = `${left}초 안에 골라 주세요! (안 고르면 자동으로 냅니다)`;
      const row = document.createElement('div');
      row.className = 'rps-row';
      for (const [key, v] of Object.entries(RPS)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rps-btn';
        b.textContent = `${v.icon}\n${v.label}`;
        b.addEventListener('click', async () => {
          row.querySelectorAll('button').forEach((x) => (x.disabled = true));
          b.classList.add('picked');
          this.audio?.sfx('click');
          const res = await this.net.request('rps:pick', { roundId: e.roundId, pick: key });
          p.textContent = res?.ok ? '냈어요! 다른 사람을 기다리는 중...' : res?.message || '오류';
        });
        row.appendChild(b);
      }
      body.append(p, row);
      clearInterval(this.rpsTimer);
      this.rpsTimer = setInterval(() => {
        left -= 1;
        if (left <= 0) return clearInterval(this.rpsTimer);
        if (!row.querySelector('.picked')) p.textContent = `${left}초 안에 골라 주세요! (안 고르면 자동으로 냅니다)`;
      }, 1000);
    });
  }

  showRpsResult(e) {
    clearInterval(this.rpsTimer);
    const lines = e.picks.map((p) => `${RPS[p.pick].icon} ${p.name} (${RPS[p.pick].label}${p.auto ? ', 자동' : ''})`);
    const msg = e.draw ? '비겼어요! 다시 한 번!' : `이긴 사람: ${e.winners.join(', ')}  /  진 사람: ${e.losers.join(', ')}`;
    const me = this.getSelfName();
    if (e.picks.some((p) => p.id === this.getSelfId())) {
      UI.openModal('가위바위보 결과', (body) => {
        const ul = document.createElement('ul');
        ul.className = 'menu-list';
        for (const l of lines) {
          const li = document.createElement('li');
          li.textContent = l;
          ul.appendChild(li);
        }
        const r = document.createElement('p');
        r.className = 'roulette-result';
        r.textContent = e.draw ? msg : e.losers.includes(me) ? `졌다! ${msg}` : e.winners.includes(me) ? `이겼다! ${msg}` : msg;
        body.append(ul, r);
      });
    }
    this.audio?.sfx(e.draw ? 'pop' : 'fanfare');
    for (const p of e.picks) this.getAvatar(p.id)?.say(`${RPS[p.pick].icon} ${RPS[p.pick].label}!`, 2.5);
    UI.addChatLine({ system: true, text: `가위바위보: ${lines.join(' · ')} → ${msg}` });
  }

  // ---------- 노래방 ----------
  openSongPicker() {
    UI.openModal('노래자랑 무대 · 곡 선택', (body) => {
      const p = document.createElement('p');
      p.className = 'modal-desc';
      p.textContent = '반주가 모든 친구에게 동시에 나와요. 마이크를 켜고 불러 보세요! 끝나면 점수가 나옵니다.';
      const ul = document.createElement('ul');
      ul.className = 'menu-list';
      for (const s of SONGS) {
        const li = document.createElement('li');
        const t = document.createElement('span');
        t.textContent = s.title;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn small primary';
        b.textContent = '부르기';
        b.addEventListener('click', async () => {
          b.disabled = true;
          const res = await this.net.request('karaoke:start', { songId: s.id });
          if (res?.ok) UI.closeModal();
          else {
            b.disabled = false;
            UI.toast(res?.message || '노래를 시작할 수 없어요.', 'warn', 3000);
          }
        });
        li.append(t, b);
        ul.appendChild(li);
      }
      body.append(p, ul);
    });
  }

  /** e.startAt 은 서버 시각(ms) */
  startKaraoke(e, serverNow) {
    this.karaoke = e;
    const delaySec = (e.startAt - serverNow) / 1000;
    this.audio?.playKaraoke(e.songId, delaySec);
    this.world.setStageActive(true);
    const isMe = e.singerId === this.getSelfId();
    const banner = UI.$('#karaoke-banner');
    banner.classList.remove('hidden');
    UI.$('#karaoke-stop').classList.toggle('hidden', !isMe);
    const endAt = performance.now() + Math.max(0, delaySec) * 1000 + e.duration;
    const songStartPerf = performance.now() + delaySec * 1000;
    const song = songById(e.songId);
    const lyricsBox = UI.$('#lyrics');
    lyricsBox.classList.remove('hidden');
    const tick = () => {
      const left = Math.max(0, Math.round((endAt - performance.now()) / 1000));
      UI.$('#karaoke-text').textContent = `🎤 ${e.singerName}님 열창 중 · ${song?.title || e.title} · ${left}초`;
      const elapsed = (performance.now() - songStartPerf) / 1000;
      const ly = lyricAt(song, elapsed);
      UI.$('#lyrics-now').textContent = elapsed < 0 ? `전주 중... ${Math.ceil(-elapsed)}` : ly.now;
      UI.$('#lyrics-next').textContent = ly.next;
    };
    tick();
    clearInterval(this.karaokeTimer);
    this.karaokeTimer = setInterval(tick, 250);
    this.getAvatar(e.singerId)?.playAction('sing', e.duration / 1000 + Math.max(0, delaySec));
    if (isMe) UI.toast('반주 시작! 마이크를 켜고 불러 보세요 🎤', 'info', 3500);
    UI.addChatLine({ system: true, text: `${e.singerName}님이 '${e.title}'을(를) 부릅니다!` });
  }

  endKaraoke(e) {
    this.karaoke = null;
    clearInterval(this.karaokeTimer);
    UI.hide('#karaoke-banner');
    UI.hide('#lyrics');
    this.audio?.endKaraoke();
    this.world.setStageActive(false);
    this.audio?.sfx('fanfare');
    UI.openModal('노래방 점수', (body) => {
      const big = document.createElement('div');
      big.className = 'score-big';
      big.textContent = `${e.score}점`;
      const p = document.createElement('p');
      p.className = 'roulette-result';
      p.textContent = `${e.singerName}님 · ${e.title}${e.early ? ' (중간에 멈춤)' : ''} · ${e.comment}`;
      body.append(big, p);
    });
    UI.addChatLine({ system: true, text: `${e.singerName}님 노래 점수: ${e.score}점! ${e.comment}` });
  }

  stopKaraoke() {
    this.net.send('karaoke:stop', {});
  }

  // ---------- 이모티콘 ----------
  emote(id, avatar) {
    const em = EMOTES.find((x) => x.id === id);
    if (!em) return;
    avatar?.say(em.text, 2.5);
    this.audio?.sfx('pop');
    this.net.action('emote', { item: id });
  }

  showRemoteEmote(avatar, id) {
    const em = EMOTES.find((x) => x.id === id);
    if (em) avatar?.say(em.text, 2.5);
  }
}
