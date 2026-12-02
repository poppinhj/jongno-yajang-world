// 종로 야장 월드 - 설정(소리/그래픽/근거리 음성) + 기념사진
import * as UI from './ui.js';

const PREF = 'jyw:prefs';
// 입장 후 주소가 ?room=... 으로 바뀌므로 처음 주소의 테스트 옵션을 미리 기억한다
const SANTA_TEST = new URLSearchParams(location.search).get('santa') === '1';

export function loadPrefs() {
  try {
    return { proximity: true, quality: 'auto', ...JSON.parse(localStorage.getItem(PREF) || '{}') };
  } catch {
    return { proximity: true, quality: 'auto' };
  }
}

export function savePrefs(p) {
  localStorage.setItem(PREF, JSON.stringify(p));
}

/** URL 파라미터 > 저장된 설정 > 자동 */
export function preferredQuality(detect) {
  const q = new URLSearchParams(location.search).get('quality');
  if (q === 'low' || q === 'high') return q;
  const p = loadPrefs().quality;
  if (p === 'low' || p === 'high') return p;
  return detect();
}

function row(label, control) {
  const r = document.createElement('label');
  r.className = 'set-row';
  const s = document.createElement('span');
  s.textContent = label;
  r.append(s, control);
  return r;
}

function slider(value, onInput) {
  const i = document.createElement('input');
  i.type = 'range';
  i.min = '0';
  i.max = '1';
  i.step = '0.05';
  i.value = String(value);
  i.addEventListener('input', () => onInput(Number(i.value)));
  return i;
}

function toggle(checked, onChange) {
  const i = document.createElement('input');
  i.type = 'checkbox';
  i.checked = checked;
  i.addEventListener('change', () => onChange(i.checked));
  return i;
}

export function openSettings({ audio, prefs, onPrefs, currentQuality, onSantaCall }) {
  UI.openModal('설정', (body) => {
    body.appendChild(
      row('배경음악 (캐럴)', toggle(audio.settings.bgmOn, (v) => audio.setBgmEnabled(v)))
    );
    body.appendChild(row('배경음악 볼륨', slider(audio.settings.bgmVol, (v) => audio.setBgmVolume(v))));
    body.appendChild(row('효과음 볼륨', slider(audio.settings.sfxVol, (v) => audio.setSfxVolume(v))));
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'btn small';
    next.textContent = '다음 곡';
    next.addEventListener('click', () => audio.nextTrack());
    body.appendChild(row(`지금 곡: ${audio.currentTitle || '-'}`, next));
    body.appendChild(
      row(
        '가까운 친구 목소리 크게 (근거리 음성)',
        toggle(prefs.proximity, (v) => {
          prefs.proximity = v;
          savePrefs(prefs);
          onPrefs?.(prefs);
        })
      )
    );
    const sel = document.createElement('select');
    for (const [v, t] of [
      ['auto', '자동'],
      ['low', '낮음 (저사양 폰)'],
      ['high', '높음']
    ]) {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = t;
      if (prefs.quality === v) o.selected = true;
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => {
      prefs.quality = sel.value;
      savePrefs(prefs);
      UI.toast('그래픽 설정은 새로고침 후 적용됩니다. (같은 방으로 다시 들어와요)', 'info', 3500);
    });
    body.appendChild(row(`그래픽 품질 (현재: ${currentQuality === 'high' ? '높음' : '낮음'})`, sel));
    if (onSantaCall && SANTA_TEST) {
      const sb = document.createElement('button');
      sb.type = 'button';
      sb.className = 'btn small fun';
      sb.textContent = '산타 부르기';
      sb.addEventListener('click', () => {
        UI.closeModal();
        onSantaCall();
      });
      body.appendChild(row('크리스마스 이벤트 미리보기 (방마다 10분에 1번)', sb));
    }
    const p = document.createElement('p');
    p.className = 'modal-desc small';
    p.textContent =
      '캐럴은 저작권이 끝난 전통 곡을 브라우저가 직접 연주합니다. 아이폰은 무음 스위치가 켜져 있으면 소리가 안 나요. 근거리 음성은 아이폰 Safari 에서는 지원되지 않을 수 있어요.';
    body.appendChild(p);
  });
}

// ---------- 기념사진 ----------
export async function takePhoto({ world, roomId, audio, upload }) {
  audio?.sfx('shutter');
  const flash = UI.$('#hit-flash');
  flash.classList.remove('on');
  void flash.offsetWidth;
  flash.classList.add('on');

  world.render();
  const src = world.renderer.domElement;
  const w = src.width;
  const h = src.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  const scale = Math.max(1, w / 800);
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.fillRect(0, h - 56 * scale, w, 56 * scale);
  g.fillStyle = '#ffe2b8';
  g.font = `800 ${22 * scale}px "Apple SD Gothic Neo","Malgun Gothic",sans-serif`;
  g.textBaseline = 'middle';
  const d = new Date();
  const stamp = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  g.fillText(`종로 야장 월드 · 방 ${roomId} · ${stamp}`, 16 * scale, h - 28 * scale);

  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
  if (!blob) {
    UI.toast('사진을 만들지 못했어요.', 'warn');
    return;
  }
  const url = URL.createObjectURL(blob);
  const fileName = `jongno-yajang-${Date.now()}.jpg`;
  UI.openModal('기념사진', (body) => {
    const img = document.createElement('img');
    img.src = url;
    img.className = 'photo-preview';
    img.alt = '기념사진';
    const actions = document.createElement('div');
    actions.className = 'modal-actions';
    const save = document.createElement('a');
    save.className = 'btn primary';
    save.href = url;
    save.download = fileName;
    save.textContent = '사진 저장';
    actions.appendChild(save);
    if (upload) {
      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'btn fun';
      up.textContent = '방 앨범에 올리기';
      up.addEventListener('click', async () => {
        up.disabled = true;
        up.textContent = '올리는 중...';
        const ok = await upload(blob);
        up.textContent = ok ? '올림 완료!' : '다시 시도';
        up.disabled = ok;
      });
      actions.appendChild(up);
    }
    const file = new File([blob], fileName, { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      const share = document.createElement('button');
      share.type = 'button';
      share.className = 'btn';
      share.textContent = '카톡 등으로 공유';
      share.addEventListener('click', () => navigator.share({ files: [file], title: '종로 야장 월드' }).catch(() => {}));
      actions.appendChild(share);
    }
    const tip = document.createElement('p');
    tip.className = 'modal-desc small';
    tip.textContent = '폰에서 저장이 안 되면 사진을 길게 눌러 "이미지 저장"을 선택하세요.';
    body.append(img, actions, tip);
  });
}
