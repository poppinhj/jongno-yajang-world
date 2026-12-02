// 종로 야장 월드 - WebRTC 음성 채팅 (최대 3명 메시 연결)
// - 시그널링: Socket.IO (server/webrtc.js 가 같은 방 안에서만 중계)
// - "Perfect Negotiation" 패턴으로 offer 충돌(glare)을 안전하게 처리
// - 늦게 들어온 사람이 기존 사람들에게 연결을 시작한다.

function silentWavDataUri() {
  // 0.1초 무음 WAV (모바일 브라우저의 오디오 자동재생 잠금 해제용)
  const sampleRate = 8000;
  const samples = 800;
  const buffer = new ArrayBuffer(44 + samples * 2);
  const v = new DataView(buffer);
  const writeStr = (off, s) => [...s].forEach((c, i) => v.setUint8(off + i, c.charCodeAt(0)));
  writeStr(0, 'RIFF');
  v.setUint32(4, 36 + samples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  writeStr(36, 'data');
  v.setUint32(40, samples * 2, true);
  let bin = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return `data:audio/wav;base64,${btoa(bin)}`;
}

const SILENT = silentWavDataUri();

export class VoiceChat {
  /**
   * @param {import('./network.js').Network} network
   * @param {{ onPeerState?:Function, onSpeaking?:Function, onNeedUnlock?:Function, onError?:Function }} callbacks
   */
  constructor(network, callbacks = {}) {
    this.net = network;
    this.cb = callbacks;
    this.peers = new Map();
    this.iceServers = [{ urls: ['stun:stun.l.google.com:19302'] }];
    this.localStream = null;
    this.micOn = false;
    this.speakerMuted = false;
    this.mutedPeers = new Set();
    this.audioPool = [];
    this.audioCtx = null;
    this.levelTimer = null;
    this.analysers = new Map();
    this.speaking = new Map();
  }

  get supported() {
    return !!(window.RTCPeerConnection && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  get secure() {
    return window.isSecureContext;
  }

  async loadIceServers(selfId) {
    try {
      const res = await fetch(`/api/ice?id=${encodeURIComponent(selfId || 'guest')}`);
      if (res.ok) {
        const body = await res.json();
        if (Array.isArray(body.iceServers) && body.iceServers.length) this.iceServers = body.iceServers;
      }
    } catch (err) {
      console.warn('[voice] ICE 서버 정보를 불러오지 못해 기본 STUN 을 사용합니다.', err);
    }
  }

  /** 사용자 터치(클릭) 이벤트 안에서 호출해야 한다. */
  unlockAudio() {
    while (this.audioPool.length < 6) {
      const a = document.createElement('audio');
      a.autoplay = true;
      a.setAttribute('playsinline', '');
      a.src = SILENT;
      a.play().catch(() => {});
      a.style.display = 'none';
      document.body.appendChild(a);
      this.audioPool.push(a);
    }
    try {
      if (!this.audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) this.audioCtx = new Ctx();
      }
      this.audioCtx?.resume?.();
    } catch {
      this.audioCtx = null;
    }
    if (!this.levelTimer) this.levelTimer = setInterval(() => this.pollLevels(), 200);
  }

  /** 자동재생이 막혔을 때 버튼 클릭으로 모든 원격 오디오 재생 */
  resumeAll() {
    this.audioCtx?.resume?.();
    for (const peer of this.peers.values()) {
      if (peer.audio) peer.audio.play().catch(() => {});
    }
  }

  takeAudioElement() {
    const a = this.audioPool.pop() || document.createElement('audio');
    a.autoplay = true;
    a.setAttribute('playsinline', '');
    a.removeAttribute('src');
    if (!a.isConnected) {
      a.style.display = 'none';
      document.body.appendChild(a);
    }
    return a;
  }

  get localTrack() {
    return this.localStream?.getAudioTracks()[0] || null;
  }

  // ---------- 피어 연결 ----------
  createPeer(peerId, initiator) {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers, iceCandidatePoolSize: 2 });
    const peer = {
      id: peerId,
      pc,
      polite: String(this.net.id) < String(peerId),
      makingOffer: false,
      ignoreOffer: false,
      transceiver: null,
      audio: null,
      state: 'connecting',
      restartTried: false
    };
    this.peers.set(peerId, peer);

    if (initiator) {
      peer.transceiver = pc.addTransceiver('audio', { direction: 'sendrecv' });
      if (this.localTrack) peer.transceiver.sender.replaceTrack(this.localTrack).catch(() => {});
    }

    pc.onnegotiationneeded = async () => {
      try {
        peer.makingOffer = true;
        await pc.setLocalDescription();
        this.net.signal(peerId, { description: pc.localDescription.toJSON() });
      } catch (err) {
        console.warn('[voice] offer 생성 실패', err);
      } finally {
        peer.makingOffer = false;
      }
    };

    pc.onicecandidate = ({ candidate }) => {
      this.net.signal(peerId, { candidate: candidate ? candidate.toJSON() : null });
    };

    pc.ontrack = (ev) => {
      const stream = ev.streams && ev.streams[0] ? ev.streams[0] : new MediaStream([ev.track]);
      if (!peer.audio) peer.audio = this.takeAudioElement();
      peer.audio.srcObject = stream;
      peer.audio.muted = this.speakerMuted || this.mutedPeers.has(peerId);
      const p = peer.audio.play();
      if (p && p.catch) {
        p.catch(() => this.cb.onNeedUnlock?.());
      }
      this.attachAnalyser(peerId, stream);
    };

    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      peer.state = s;
      this.cb.onPeerState?.(peerId, s);
      if (s === 'failed') {
        if (!peer.restartTried && pc.restartIce) {
          peer.restartTried = true;
          pc.restartIce();
        } else {
          this.cb.onError?.(
            '음성 연결에 실패했습니다. 서로 다른 통신망(LTE/5G)에서는 TURN 서버가 필요할 수 있어요. (README 참고)'
          );
        }
      }
      if (s === 'connected') peer.restartTried = false;
    };

    this.cb.onPeerState?.(peerId, 'connecting');
    return peer;
  }

  /** 새로 입장한 내가 기존 플레이어에게 연결을 시작 */
  connectTo(peerId) {
    if (!this.supported || this.peers.has(peerId)) return;
    this.createPeer(peerId, true);
  }

  async handleSignal(from, data) {
    if (!this.supported || !data) return;
    let peer = this.peers.get(from);
    if (!peer) peer = this.createPeer(from, false);
    const pc = peer.pc;
    try {
      if (data.description) {
        const desc = data.description;
        const offerCollision = desc.type === 'offer' && (peer.makingOffer || pc.signalingState !== 'stable');
        peer.ignoreOffer = !peer.polite && offerCollision;
        if (peer.ignoreOffer) return;
        await pc.setRemoteDescription(desc);
        if (desc.type === 'offer') {
          if (!peer.transceiver) {
            const tr = pc.getTransceivers().find((t) => t.receiver?.track?.kind === 'audio');
            if (tr) {
              tr.direction = 'sendrecv';
              peer.transceiver = tr;
              if (this.localTrack) await tr.sender.replaceTrack(this.localTrack);
            }
          }
          await pc.setLocalDescription();
          this.net.signal(from, { description: pc.localDescription.toJSON() });
        }
      } else if ('candidate' in data) {
        try {
          if (data.candidate) await pc.addIceCandidate(data.candidate);
        } catch (err) {
          if (!peer.ignoreOffer) console.warn('[voice] ICE 후보 추가 실패', err);
        }
      }
    } catch (err) {
      console.warn('[voice] 시그널 처리 실패', err);
    }
  }

  /** 상대가 연결을 다시 맺자고 요청 */
  handleReset(from) {
    this.removePeer(from);
  }

  /** 모든 음성 연결을 처음부터 다시 시도 (내가 시작) */
  reconnectAll() {
    const ids = [...this.peers.keys()];
    for (const id of ids) {
      this.removePeer(id);
      this.net.resetPeer(id);
    }
    setTimeout(() => ids.forEach((id) => this.connectTo(id)), 400);
  }

  removePeer(peerId) {
    const peer = this.peers.get(peerId);
    if (!peer) return;
    try {
      peer.pc.ontrack = null;
      peer.pc.onicecandidate = null;
      peer.pc.onnegotiationneeded = null;
      peer.pc.onconnectionstatechange = null;
      peer.pc.close();
    } catch {
      /* 무시 */
    }
    if (peer.audio) {
      peer.audio.srcObject = null;
      peer.audio.remove();
    }
    this.detachAnalyser(peerId);
    this.peers.delete(peerId);
    this.cb.onPeerState?.(peerId, 'closed');
  }

  closeAll() {
    for (const id of [...this.peers.keys()]) this.removePeer(id);
  }

  getPeerState(peerId) {
    return this.peers.get(peerId)?.state || 'none';
  }

  // ---------- 마이크 / 스피커 ----------
  async setMic(on) {
    if (on) {
      if (!this.secure) throw new Error('HTTPS 주소에서만 마이크를 사용할 수 있습니다.');
      if (!this.supported) throw new Error('이 브라우저는 음성 채팅(WebRTC)을 지원하지 않습니다.');
      if (!this.localStream) {
        try {
          this.localStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            video: false
          });
        } catch (err) {
          const name = err?.name || '';
          if (name === 'NotAllowedError' || name === 'SecurityError') {
            throw new Error('마이크 권한이 거부되었습니다. 브라우저 주소창의 자물쇠 → 권한에서 마이크를 허용해 주세요.');
          }
          if (name === 'NotFoundError') throw new Error('마이크 장치를 찾을 수 없습니다.');
          if (name === 'NotReadableError') throw new Error('다른 앱이 마이크를 사용 중입니다. 통화/녹음 앱을 종료해 주세요.');
          throw new Error(`마이크를 켤 수 없습니다. (${name || err.message})`);
        }
        this.attachAnalyser('self', this.localStream);
      }
      const track = this.localTrack;
      track.enabled = true;
      for (const peer of this.peers.values()) {
        if (peer.transceiver) await peer.transceiver.sender.replaceTrack(track).catch(() => {});
      }
      this.micOn = true;
    } else {
      if (this.localTrack) this.localTrack.enabled = false;
      this.micOn = false;
    }
    return this.micOn;
  }

  setSpeakerMuted(muted) {
    this.speakerMuted = muted;
    for (const peer of this.peers.values()) {
      if (peer.audio) peer.audio.muted = muted || this.mutedPeers.has(peer.id);
    }
    if (!muted) this.resumeAll();
  }

  setPeerMuted(peerId, muted) {
    if (muted) this.mutedPeers.add(peerId);
    else this.mutedPeers.delete(peerId);
    const peer = this.peers.get(peerId);
    if (peer?.audio) peer.audio.muted = this.speakerMuted || muted;
  }

  isPeerMuted(peerId) {
    return this.mutedPeers.has(peerId);
  }

  /** 근거리 음성: 0~1 (아이폰 Safari 는 audio.volume 을 무시할 수 있음) */
  setPeerVolume(peerId, volume) {
    const peer = this.peers.get(peerId);
    if (!peer?.audio) return;
    const v = Math.max(0, Math.min(1, volume));
    if (Math.abs((peer.audio.volume ?? 1) - v) > 0.02) {
      try {
        peer.audio.volume = v;
      } catch {
        /* 일부 브라우저는 설정 불가 */
      }
    }
  }

  anySpeaking() {
    for (const [id, on] of this.speaking) if (on && id !== 'self') return true;
    return false;
  }

  // ---------- 말하는 중 표시 ----------
  attachAnalyser(id, stream) {
    if (!this.audioCtx) return;
    try {
      this.detachAnalyser(id);
      const src = this.audioCtx.createMediaStreamSource(stream);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      this.analysers.set(id, { src, analyser, buf: new Uint8Array(analyser.fftSize) });
    } catch (err) {
      console.warn('[voice] 음량 분석기 연결 실패 (표시만 안 됨)', err);
    }
  }

  detachAnalyser(id) {
    const a = this.analysers.get(id);
    if (!a) return;
    try {
      a.src.disconnect();
    } catch {
      /* 무시 */
    }
    this.analysers.delete(id);
    this.speaking.delete(id);
  }

  pollLevels() {
    for (const [id, a] of this.analysers) {
      a.analyser.getByteTimeDomainData(a.buf);
      let sum = 0;
      for (let i = 0; i < a.buf.length; i++) {
        const v = (a.buf[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / a.buf.length);
      const active = id === 'self' ? this.micOn && rms > 0.04 : rms > 0.03;
      if (this.speaking.get(id) !== active) {
        this.speaking.set(id, active);
        this.cb.onSpeaking?.(id, active);
      }
    }
  }
}
