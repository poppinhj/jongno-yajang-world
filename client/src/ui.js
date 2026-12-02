// 종로 야장 월드 - UI (로비, HUD, 채팅, 접속자 목록, 조이스틱, 시점 조작, 키보드)
export const $ = (sel) => document.querySelector(sel);

export function show(el) {
  (typeof el === 'string' ? $(el) : el).classList.remove('hidden');
}

export function hide(el) {
  (typeof el === 'string' ? $(el) : el).classList.add('hidden');
}

export const isTouchDevice = () => window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;

// ---------- 알림 ----------
export function toast(message, type = 'info', ms = 3200) {
  const box = $('#toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  box.appendChild(el);
  while (box.children.length > 4) box.firstElementChild.remove();
  setTimeout(() => el.classList.add('out'), ms);
  setTimeout(() => el.remove(), ms + 450);
}

// ---------- 채팅 ----------
export function addChatLine({ nickname, text, self = false, system = false, whisper = false }) {
  const log = $('#chat-log');
  const line = document.createElement('div');
  line.className = `chat-line${self ? ' self' : ''}${system ? ' system' : ''}${whisper ? ' whisper' : ''}`;
  if (!system) {
    const who = document.createElement('span');
    who.className = 'who';
    who.textContent = nickname;
    line.appendChild(who);
  }
  const body = document.createElement('span');
  body.textContent = text;
  line.appendChild(body);
  log.appendChild(line);
  while (log.children.length > 60) log.firstElementChild.remove();
  log.scrollTop = log.scrollHeight;
  setTimeout(() => line.classList.add('faded'), 15000);
}

export function clearChat() {
  $('#chat-log').textContent = '';
}

export function openChatInput() {
  show('#chat-form');
  const input = $('#chat-input');
  input.focus();
  document.querySelectorAll('.chat-line.faded').forEach((l) => l.classList.remove('faded'));
}

export function closeChatInput() {
  const input = $('#chat-input');
  input.blur();
  hide('#chat-form');
}

// ---------- 상호작용 안내 ----------
let lastPrompt = null;
export function setPrompt(text, buttonLabel) {
  if (text === lastPrompt) return;
  lastPrompt = text;
  const p = $('#prompt');
  const btn = $('#btn-interact');
  if (text) {
    p.textContent = text;
    show(p);
    btn.textContent = buttonLabel || '상호작용';
    btn.classList.remove('disabled');
  } else {
    hide(p);
    btn.textContent = '상호작용';
    btn.classList.add('disabled');
  }
}

// ---------- 모달 ----------
export function openModal(title, build) {
  $('#modal-title').textContent = title;
  const body = $('#modal-body');
  body.textContent = '';
  build(body);
  show('#modal');
}

export function closeModal() {
  hide('#modal');
}

export function isModalOpen() {
  return !$('#modal').classList.contains('hidden');
}

// ---------- 접속자 목록 ----------
const VOICE_LABEL = {
  none: '음성 대기',
  new: '음성 대기',
  connecting: '음성 연결 중',
  connected: '음성 연결됨',
  disconnected: '음성 끊김',
  failed: '음성 실패',
  closed: '음성 없음'
};

/**
 * @param {Array<{id:string,nickname:string,color:string,self:boolean,mic:boolean,voice:string,speaking:boolean,muted:boolean}>} list
 */
export function renderPlayerList(list, { maxPlayers, onToggleMute, onWhisper }) {
  $('#player-count').textContent = `${list.length}/${maxPlayers}`;
  const ul = $('#player-list');
  ul.textContent = '';
  for (const p of list) {
    const li = document.createElement('li');
    const sw = document.createElement('span');
    sw.className = 'pl-swatch';
    sw.style.background = p.color;
    const name = document.createElement('span');
    name.className = 'pl-name';
    name.textContent = p.nickname;
    if (p.self) {
      const tag = document.createElement('span');
      tag.className = 'pl-tag';
      tag.textContent = ' (나)';
      name.appendChild(tag);
    }
    const voice = document.createElement('span');
    voice.className = `pl-voice${p.mic ? ' on' : ''}${p.speaking ? ' speaking' : ''}`;
    voice.textContent = p.self
      ? p.mic
        ? p.speaking
          ? '말하는 중'
          : '마이크 ON'
        : '마이크 OFF'
      : `${p.mic ? (p.speaking ? '말하는 중' : '마이크 ON') : '마이크 OFF'} · ${VOICE_LABEL[p.voice] || p.voice}`;
    li.append(sw, name, voice);
    if (!p.self) {
      const mute = document.createElement('button');
      mute.type = 'button';
      mute.className = 'pl-mute';
      mute.setAttribute('aria-pressed', String(!!p.muted));
      mute.textContent = p.muted ? '음소거됨' : '음소거';
      mute.addEventListener('click', () => onToggleMute(p.id));
      li.appendChild(mute);
      if (onWhisper) {
        const wb = document.createElement('button');
        wb.type = 'button';
        wb.className = 'pl-whisper';
        wb.textContent = '귓속말';
        wb.addEventListener('click', () => onWhisper(p.nickname));
        li.appendChild(wb);
      }
    }
    ul.appendChild(li);
  }
}

// ---------- 가상 조이스틱 (화면 왼쪽) ----------
export class Joystick {
  constructor(zone, base, knob, radius = 52) {
    this.zone = zone;
    this.base = base;
    this.knob = knob;
    this.radius = radius;
    this.value = { x: 0, y: 0 };
    this.pointerId = null;
    this.origin = { x: 0, y: 0 };

    zone.addEventListener('pointerdown', (e) => this.start(e));
    zone.addEventListener('pointermove', (e) => this.move(e));
    zone.addEventListener('pointerup', (e) => this.end(e));
    zone.addEventListener('pointercancel', (e) => this.end(e));
    zone.addEventListener('lostpointercapture', (e) => this.end(e));
  }

  start(e) {
    if (this.pointerId !== null) return;
    e.preventDefault();
    this.pointerId = e.pointerId;
    try {
      this.zone.setPointerCapture(e.pointerId);
    } catch {
      /* 무시 */
    }
    const zr = this.zone.getBoundingClientRect();
    this.origin = { x: e.clientX, y: e.clientY };
    this.base.style.left = `${e.clientX - zr.left - 60}px`;
    this.base.style.top = `${e.clientY - zr.top - 60}px`;
    this.base.style.bottom = 'auto';
    this.base.classList.add('active');
    this.move(e);
  }

  move(e) {
    if (e.pointerId !== this.pointerId) return;
    e.preventDefault();
    let dx = e.clientX - this.origin.x;
    let dy = e.clientY - this.origin.y;
    const d = Math.hypot(dx, dy);
    if (d > this.radius) {
      dx = (dx / d) * this.radius;
      dy = (dy / d) * this.radius;
    }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    this.value = { x: dx / this.radius, y: -dy / this.radius };
  }

  end(e) {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.value = { x: 0, y: 0 };
    this.knob.style.transform = 'translate(0px, 0px)';
    this.base.classList.remove('active');
    this.base.style.left = '';
    this.base.style.top = '';
    this.base.style.bottom = '';
  }
}

// ---------- 시점 조작 (화면 오른쪽 드래그 / PC 마우스 드래그 + 휠) ----------
export class LookControl {
  constructor(el, { onLook, onZoom }) {
    this.el = el;
    this.pointers = new Map();
    this.onLook = onLook;
    this.onZoom = onZoom;
    this.pinchDist = 0;

    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
      e.preventDefault();
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* 무시 */
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) this.pinchDist = this.currentPinch();
    });
    el.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      e.preventDefault();
      if (this.pointers.size === 2) {
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const d = this.currentPinch();
        if (this.pinchDist) this.onZoom((this.pinchDist - d) * 0.02);
        this.pinchDist = d;
        return;
      }
      this.onLook(e.clientX - prev.x, e.clientY - prev.y);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    const up = (e) => {
      this.pointers.delete(e.pointerId);
      this.pinchDist = 0;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.onZoom(e.deltaY * 0.004);
      },
      { passive: false }
    );
  }

  currentPinch() {
    const pts = [...this.pointers.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }
}

// ---------- 키보드 (PC) ----------
export class Keyboard {
  constructor({ onKey }) {
    this.keys = new Set();
    window.addEventListener('keydown', (e) => {
      if (isTyping()) return;
      this.keys.add(e.code);
      if (!e.repeat) onKey?.(e);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  vector() {
    if (isTyping()) return { x: 0, y: 0, run: false };
    const k = this.keys;
    const x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const y = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    return { x, y, run: k.has('ShiftLeft') || k.has('ShiftRight') };
  }
}

export function isTyping() {
  const a = document.activeElement;
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
}

// ---------- 초대 링크 ----------
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 아래 대체 방법 */
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}
