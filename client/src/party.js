// 종로 야장 월드 - 파티 UI (꾸미기, 오늘의 영수증, 사진 앨범, 다트, 베스킨라빈스 31, 눈치게임)
import { HATS, SCARVES, dartPrize, formatWon } from '../../shared/layout.js';
import * as UI from './ui.js';

const LOOK_KEY = 'jyw:look';
const ITEMS_KEY = 'jyw:items';

export function loadLook() {
  try {
    return { hat: 'none', scarf: 'red', ...JSON.parse(localStorage.getItem(LOOK_KEY) || '{}') };
  } catch {
    return { hat: 'none', scarf: 'red' };
  }
}

export function saveLook(look) {
  localStorage.setItem(LOOK_KEY, JSON.stringify(look));
}

export function loadItems() {
  try {
    const v = JSON.parse(localStorage.getItem(ITEMS_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function saveItems(items) {
  localStorage.setItem(ITEMS_KEY, JSON.stringify(items || []));
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class Party {
  /**
   * @param {{ net:any, audio:any, getRoomId:()=>string, getSelfId:()=>string, getSelfName:()=>string, onLook:(look)=>void, onPenalty:(kind:string)=>void, onMoney:(m:number)=>void }} opts
   */
  constructor(opts) {
    Object.assign(this, opts);
    this.items = loadItems();
    this.br31 = null;
    this.nunchi = null;
    this.timer = null;
  }

  setItems(items) {
    this.items = items || [];
    saveItems(this.items);
  }

  // ---------- 꾸미기 ----------
  openWardrobe({ inGame }) {
    const look = loadLook();
    UI.openModal('아바타 꾸미기', (body) => {
      const p = el('p', 'modal-desc small', '자물쇠 아이템은 크리스마스 이브 산타 선물에서 얻을 수 있어요.');
      const hatTitle = el('b', 'set-title', '모자');
      const hats = el('div', 'chip-grid');
      const renderHats = () => {
        hats.textContent = '';
        for (const h of HATS) {
          const owned = h.free || this.items.includes(h.id);
          const b = el('button', `pick-chip${look.hat === h.id ? ' on' : ''}${owned ? '' : ' locked'}`, owned ? h.name : `🔒 ${h.name}`);
          b.type = 'button';
          b.disabled = !owned;
          b.addEventListener('click', () => {
            look.hat = h.id;
            renderHats();
          });
          hats.appendChild(b);
        }
      };
      const scarfTitle = el('b', 'set-title', '목도리 색');
      const scarves = el('div', 'chip-grid');
      const renderScarves = () => {
        scarves.textContent = '';
        for (const [id, s] of Object.entries(SCARVES)) {
          const b = el('button', `pick-chip color${look.scarf === id ? ' on' : ''}`, s.name);
          b.type = 'button';
          b.style.borderLeft = `14px solid #${s.color.toString(16).padStart(6, '0')}`;
          b.addEventListener('click', () => {
            look.scarf = id;
            renderScarves();
          });
          scarves.appendChild(b);
        }
      };
      renderHats();
      renderScarves();
      const actions = el('div', 'modal-actions');
      const save = el('button', 'btn primary', '적용하기');
      save.type = 'button';
      save.addEventListener('click', async () => {
        saveLook(look);
        if (inGame) {
          const res = await this.net.request('player:equip', look);
          if (res?.ok) this.onLook?.(res.look);
        }
        UI.closeModal();
        UI.toast('꾸미기를 저장했어요!', 'info', 1800);
      });
      actions.appendChild(save);
      body.append(p, hatTitle, hats, scarfTitle, scarves, actions);
    });
  }

  // ---------- 오늘의 영수증 ----------
  async openReceipt() {
    const res = await this.net.request('stats:get', {});
    if (!res?.ok) return UI.toast('기록을 불러오지 못했어요.', 'warn');
    const rows = res.rows || [];
    const me = this.getSelfName();
    const top = (key, unit, fmt = (v) => `${v}${unit}`) => {
      const best = rows.filter((r) => r[key] > 0).sort((a, b) => b[key] - a[key])[0];
      return best ? `${best.nickname} (${fmt(best[key])})` : '-';
    };
    UI.openModal('오늘의 영수증 🧾', (body) => {
      const awards = [
        ['💸 오늘의 물주', top('paid', '', formatWon)],
        ['🍢 먹방왕', top('bites', '입')],
        ['🍺 술고래', top('drinks', '잔')],
        ['🎤 노래왕', top('karaoke', '점')],
        ['☃️ 눈싸움 에이스', top('snowHits', '번 명중')],
        ['🎯 다트왕', top('darts', '점')],
        ['🎁 행운아 (선물)', top('gifts', '개')],
        ['✊ 가위바위보 승', top('rpsWins', '승')],
        ['🎲 룰렛 당첨 (쏜 사람)', top('shots', '번')],
        ['😵 31게임 벌칙왕', top('br31Loss', '번')],
        ['🙈 눈치게임 꼴찌', top('nunchiLoss', '번')]
      ];
      const ul = el('ul', 'menu-list');
      for (const [k, v] of awards) {
        const li = el('li');
        li.append(el('span', '', k), el('span', '', v));
        ul.appendChild(li);
      }
      const mine = rows.find((r) => r.nickname === me);
      const my = el('p', 'bill-sum');
      my.textContent = mine
        ? `내 기록 · 먹은 ${mine.bites}입 · 마신 ${mine.drinks}잔 · 결제 ${formatWon(mine.paid)} · 선물 ${mine.gifts}개 · 지갑 ${formatWon(mine.money)}`
        : '아직 내 기록이 없어요. 주문하고, 먹고, 놀아 보세요!';
      body.append(ul, my);
    });
  }

  // ---------- 사진 앨범 ----------
  async uploadPhoto(blob) {
    const img = await createImageBitmap(blob);
    const scale = Math.min(1, 1024 / img.width);
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    let data = c.toDataURL('image/jpeg', 0.8);
    if (data.length > 800000) data = c.toDataURL('image/jpeg', 0.6);
    const res = await fetch(`/api/rooms/${encodeURIComponent(this.getRoomId())}/photos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ by: this.getSelfName(), data })
    })
      .then((r) => r.json())
      .catch(() => null);
    if (res?.ok) UI.toast('방 앨범에 올렸어요! 친구들도 볼 수 있어요 🖼', 'info', 2500);
    else UI.toast(res?.message || '앨범에 올리지 못했어요.', 'warn', 3000);
    return !!res?.ok;
  }

  async openAlbum() {
    const room = this.getRoomId();
    const res = await fetch(`/api/rooms/${encodeURIComponent(room)}/photos`)
      .then((r) => r.json())
      .catch(() => null);
    const photos = res?.photos || [];
    UI.openModal(`방 사진 앨범 (${photos.length}장)`, (body) => {
      if (!photos.length) {
        body.appendChild(el('p', 'modal-desc', '아직 사진이 없어요. 📷 버튼으로 찍고 "앨범에 올리기"를 눌러 보세요!'));
        return;
      }
      const grid = el('div', 'album-grid');
      for (const ph of photos) {
        const src = `/api/rooms/${encodeURIComponent(room)}/photos/${ph.id}.jpg`;
        const card = el('a', 'album-item');
        card.href = src;
        card.target = '_blank';
        card.rel = 'noopener';
        const img = el('img');
        img.src = src;
        img.alt = `${ph.by}님 사진`;
        img.loading = 'lazy';
        const cap = el('span', '', `${ph.by} · ${new Date(ph.ts).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`);
        card.append(img, cap);
        grid.appendChild(card);
      }
      body.append(grid, el('p', 'modal-desc small', '사진을 누르면 크게 열려요. 길게 눌러 저장할 수 있어요. (서버가 재시작되면 앨범이 비워져요)'));
    });
  }

  // ---------- 포차 다트 ----------
  openDarts() {
    UI.openModal('포차 다트 🎯 (3번 던지기)', (body) => {
      const info = el('p', 'modal-desc', '움직이는 조준점이 가운데에 왔을 때 "던지기"! 120점 이상 1만원, 80점 5천원, 40점 2천원 상금.');
      const canvas = el('canvas', 'dart-canvas');
      canvas.width = 300;
      canvas.height = 300;
      const score = el('p', 'roulette-result', '점수 0');
      const btn = el('button', 'btn primary dart-btn', '던지기!');
      btn.type = 'button';
      body.append(info, canvas, score, btn);
      const g = canvas.getContext('2d');
      const R = 130;
      const hits = [];
      let total = 0;
      let t = 0;
      let running = true;
      const wobble = 1 + (this.getDrunk?.() || 0) * 0.15;
      const draw = (aim) => {
        g.clearRect(0, 0, 300, 300);
        const rings = [
          [1, '#1b5e20'],
          [0.7, '#f5f0e6'],
          [0.45, '#c62828'],
          [0.25, '#f5f0e6'],
          [0.08, '#c62828']
        ];
        for (const [r, c] of rings) {
          g.beginPath();
          g.arc(150, 150, R * r, 0, Math.PI * 2);
          g.fillStyle = c;
          g.fill();
        }
        g.fillStyle = '#111';
        for (const h of hits) {
          g.beginPath();
          g.arc(h.x, h.y, 5, 0, Math.PI * 2);
          g.fill();
        }
        if (aim) {
          g.strokeStyle = '#2962ff';
          g.lineWidth = 3;
          g.beginPath();
          g.arc(aim.x, aim.y, 12, 0, Math.PI * 2);
          g.moveTo(aim.x - 18, aim.y);
          g.lineTo(aim.x + 18, aim.y);
          g.moveTo(aim.x, aim.y - 18);
          g.lineTo(aim.x, aim.y + 18);
          g.stroke();
        }
      };
      let aim = { x: 150, y: 150 };
      const loop = () => {
        if (!running || !canvas.isConnected) return;
        t += 0.016;
        aim = {
          x: 150 + Math.sin(t * 2.3 * wobble) * 110 * Math.min(1, wobble),
          y: 150 + Math.sin(t * 3.1 * wobble + 1) * 110 * Math.min(1, wobble)
        };
        draw(aim);
        requestAnimationFrame(loop);
      };
      loop();
      btn.addEventListener('click', async () => {
        if (hits.length >= 3) return;
        const d = Math.hypot(aim.x - 150, aim.y - 150) / R;
        const s = d < 0.08 ? 50 : d < 0.25 ? 25 : d < 0.45 ? 15 : d < 0.7 ? 10 : d <= 1 ? 5 : 0;
        hits.push({ ...aim });
        total += s;
        this.audio?.sfx('hit');
        score.textContent = `점수 ${total} (${hits.map((_, i) => `${i + 1}번째`).join(', ')})  +${s}`;
        if (hits.length === 3) {
          running = false;
          draw(null);
          btn.disabled = true;
          const res = await this.net.request('darts:result', { score: total });
          if (res?.ok) {
            if (res.prize) this.onMoney?.(res.money);
            this.audio?.sfx(res.prize ? 'fanfare' : 'pop');
            score.textContent = `최종 ${total}점! ${res.prize ? `상금 ${formatWon(res.prize)} 획득!` : '아쉽게 상금 없음 ㅠ'}`;
          } else {
            score.textContent = `최종 ${total}점 (${res?.message || '기록 실패'})`;
          }
        }
      });
    });
  }

  // ---------- 베스킨라빈스 31 ----------
  async startBr31(tableId) {
    const res = await this.net.request('br31:start', { tableId });
    if (!res?.ok) UI.toast(res?.message || '시작할 수 없어요.', 'warn', 3000);
  }

  showBr31(s) {
    const me = this.getSelfId();
    const mineTable = this.getTableId?.() === s.tableId;
    if (!mineTable) return;
    this.br31 = s;
    const myTurn = s.turnId === me;
    if (myTurn) this.audio?.sfx('pop');
    UI.openModal(`베스킨라빈스 31 · ${s.tableName}`, (body) => {
      const big = el('div', 'score-big', String(s.count));
      const last = el('p', 'roulette-result', s.last ? `${s.last.name}: ${s.last.nums.join(', ')}!` : '1부터 시작! 31을 말하는 사람이 벌칙(원샷)!');
      const order = el('p', 'modal-desc small', `순서: ${s.order.join(' → ')}`);
      const turn = el('p', 'modal-desc', myTurn ? '내 차례! 몇 개 말할까요? (12초 안에)' : `${s.turnName}님 차례...`);
      body.append(big, last, turn);
      if (myTurn) {
        const row = el('div', 'rps-row');
        for (const n of [1, 2, 3]) {
          const nums = [];
          for (let i = 1; i <= n && s.count + i <= 31; i++) nums.push(s.count + i);
          if (!nums.length) continue;
          const b = el('button', 'rps-btn', nums.join('\n'));
          b.type = 'button';
          b.addEventListener('click', async () => {
            row.querySelectorAll('button').forEach((x) => (x.disabled = true));
            await this.net.request('br31:say', { roundId: s.roundId, n });
          });
          row.appendChild(b);
        }
        body.appendChild(row);
      }
      body.appendChild(order);
    });
  }

  endBr31(e) {
    if (this.getTableId?.() !== e.tableId) {
      if (e.loser) UI.addChatLine({ system: true, text: `31게임: ${e.loser}님 벌칙!` });
      return;
    }
    this.br31 = null;
    UI.openModal('베스킨라빈스 31 결과', (body) => {
      body.append(
        el('div', 'score-big', '31!'),
        el('p', 'roulette-result', e.loser ? `${e.loser}님이 31을 외쳤어요! 벌칙: 소주 원샷 🍶` : '인원이 부족해 게임이 끝났어요.')
      );
    });
    this.audio?.sfx('fanfare');
    if (e.loser) {
      UI.addChatLine({ system: true, text: `31게임: ${e.loser}님 벌칙! 원샷~` });
      if (e.loser === this.getSelfName()) this.onPenalty?.('br31');
    }
  }

  // ---------- 눈치게임 ----------
  async startNunchi(tableId) {
    const res = await this.net.request('nunchi:start', { tableId });
    if (!res?.ok) UI.toast(res?.message || '시작할 수 없어요.', 'warn', 3000);
  }

  showNunchi(s, serverNow) {
    if (this.getTableId?.() !== s.tableId) return;
    const first = !this.nunchi || this.nunchi.roundId !== s.roundId;
    this.nunchi = s;
    if (!first && UI.isModalOpen()) {
      const list = document.querySelector('#nunchi-called');
      if (list) list.textContent = s.called.map((c) => `${c.num}! ${c.name}`).join('   ');
      this.audio?.sfx('pop');
      return;
    }
    const me = this.getSelfId();
    UI.openModal(`눈치게임 · ${s.tableName}`, (body) => {
      const info = el('p', 'modal-desc', `${s.players.join(', ')} · 1부터 차례로 외치기! 동시에 외치거나 마지막까지 못 외치면 벌칙!`);
      const count = el('div', 'score-big', '3');
      const btn = el('button', 'btn primary dart-btn', '외치기!');
      btn.type = 'button';
      btn.disabled = true;
      const called = el('p', 'roulette-result');
      called.id = 'nunchi-called';
      body.append(info, count, btn, called);
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        this.audio?.sfx('click');
        await this.net.request('nunchi:press', { roundId: s.roundId });
      });
      clearInterval(this.timer);
      this.timer = setInterval(() => {
        if (!count.isConnected) return clearInterval(this.timer);
        const left = s.startsAt - serverNow();
        if (left > 0) {
          count.textContent = String(Math.ceil(left / 1000));
          btn.disabled = false; // 부정 출발도 가능 (벌칙)
        } else {
          const remain = Math.max(0, Math.ceil((s.endsAt - serverNow()) / 1000));
          count.textContent = `시작! ${remain}`;
        }
      }, 100);
      if (s.called.some((c) => c.id === me)) btn.disabled = true;
    });
  }

  endNunchi(e) {
    clearInterval(this.timer);
    if (this.getTableId?.() !== e.tableId) return;
    this.nunchi = null;
    UI.openModal('눈치게임 결과', (body) => {
      body.append(
        el('p', 'roulette-result', `${e.reason}`),
        el('div', 'score-big', e.losers.length ? `벌칙: ${e.losers.join(', ')}` : '무승부'),
        el('p', 'modal-desc small', e.called.map((c) => `${c.num}! ${c.name}`).join('  '))
      );
    });
    this.audio?.sfx('fanfare');
    UI.addChatLine({ system: true, text: `눈치게임: ${e.losers.join(', ')} 벌칙! (${e.reason})` });
    if (e.losers.includes(this.getSelfName())) this.onPenalty?.('nunchi');
  }
}
