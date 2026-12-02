// 종로 야장 월드 - 메인 서버 (Express + Socket.IO)
// 실행: npm start  (빌드된 dist/ 를 서비스)  /  npm run dev (Vite 개발 서버와 함께 실행)
import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { setupSocket, createRoom, getRoomSummary, isValidRoomId, MAX_PLAYERS, getRoom, addPhoto, listPhotos, getPhoto } from './socket.js';
import { getIceServers, describeIceConfig } from './webrtc.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT) || 3000;
// HOST 미지정 시 IPv4/IPv6 모두 수신 (localhost 가 ::1 로 해석되는 환경 대응)
const HOST = process.env.HOST || undefined;
const SSL_KEY_PATH = process.env.SSL_KEY_PATH || '';
const SSL_CERT_PATH = process.env.SSL_CERT_PATH || '';
const FORCE_HTTPS = process.env.FORCE_HTTPS === 'true';
const HTTP_REDIRECT_PORT = Number(process.env.HTTP_REDIRECT_PORT) || 0;

const app = express();
app.disable('x-powered-by');
// Render / Railway / Nginx 같은 리버스 프록시 뒤에서 실제 프로토콜(https)을 인식
app.set('trust proxy', 1);
// 일반 API 는 작은 JSON 만, 사진 업로드는 크게 허용
const smallJson = express.json({ limit: '10kb' });
const photoJson = express.json({ limit: '900kb' });
app.use((req, res, next) => (/^\/api\/rooms\/[^/]+\/photos$/.test(req.path) ? photoJson : smallJson)(req, res, next));

// 기본 보안 헤더
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
  next();
});

// 프록시 뒤에서 http 로 들어온 요청을 https 로 강제 이동 (FORCE_HTTPS=true 일 때)
if (FORCE_HTTPS) {
  app.use((req, res, next) => {
    const proto = req.headers['x-forwarded-proto'];
    if (req.secure || proto === 'https' || req.path === '/health') return next();
    res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
  });
}

// 간단한 IP 기반 요청 제한 (방 생성 남용 방지)
const createHits = new Map();
function rateLimitCreate(req, res, next) {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const hits = (createHits.get(key) || []).filter((t) => now - t < 60_000);
  if (hits.length >= 20) {
    return res.status(429).json({ error: 'TOO_MANY_REQUESTS', message: '잠시 후 다시 시도해 주세요.' });
  }
  hits.push(now);
  createHits.set(key, hits);
  next();
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of createHits) {
    if (v.every((t) => now - t > 60_000)) createHits.delete(k);
  }
}, 60_000).unref();

// ---------- REST API ----------
app.get('/health', (req, res) => {
  res.json({ ok: true, uptime: Math.round(process.uptime()), maxPlayers: MAX_PLAYERS });
});

app.post('/api/rooms', rateLimitCreate, (req, res) => {
  const room = createRoom();
  res.json({ roomId: room.id, maxPlayers: MAX_PLAYERS });
});

app.get('/api/rooms/:id', (req, res) => {
  const id = String(req.params.id || '').toUpperCase();
  if (!isValidRoomId(id)) return res.status(400).json({ error: 'INVALID_ROOM_ID' });
  res.json(getRoomSummary(id));
});

// ---------- 사진 앨범 ----------
app.post('/api/rooms/:id/photos', rateLimitCreate, (req, res) => {
  const id = String(req.params.id || '').toUpperCase();
  if (!isValidRoomId(id) || !getRoom(id)) return res.status(404).json({ error: 'NO_ROOM', message: '방이 없습니다.' });
  const data = String(req.body?.data || '');
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(data);
  if (!m) return res.status(400).json({ error: 'BAD_IMAGE', message: 'JPEG 이미지만 올릴 수 있어요.' });
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length > 650 * 1024 || buf[0] !== 0xff || buf[1] !== 0xd8) {
    return res.status(400).json({ error: 'BAD_IMAGE', message: '사진이 너무 크거나 올바르지 않아요.' });
  }
  const photo = addPhoto(id, { by: req.body?.by, buf });
  io.to(id).emit('photo:new', { id: photo.id, by: photo.by, ts: photo.ts });
  res.json({ ok: true, id: photo.id });
});

app.get('/api/rooms/:id/photos', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ photos: listPhotos(String(req.params.id || '').toUpperCase()) });
});

app.get('/api/rooms/:id/photos/:photoId.jpg', (req, res) => {
  const photo = getPhoto(String(req.params.id || '').toUpperCase(), String(req.params.photoId || ''));
  if (!photo) return res.status(404).end();
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.end(photo.buf);
});

app.get('/api/ice', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    res.json({ iceServers: await getIceServers(String(req.query.id || 'guest')) });
  } catch (err) {
    console.error('[ICE]', err);
    res.json({ iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }] });
  }
});

// ---------- 정적 파일 (빌드 결과) ----------
const hasDist = fs.existsSync(path.join(DIST, 'index.html'));
if (hasDist) {
  app.use(
    express.static(DIST, {
      index: false,
      maxAge: '7d',
      setHeaders(res, filePath) {
        // index.html / 서비스워커 / 매니페스트는 항상 최신 버전을 받도록
        if (/\.(html|webmanifest)$/.test(filePath) || filePath.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache');
        if (filePath.endsWith('.webmanifest')) res.setHeader('Content-Type', 'application/manifest+json');
      }
    })
  );
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(DIST, 'index.html'));
  });
} else {
  app.get('/', (req, res) => {
    res
      .type('html')
      .send(
        '<meta charset="utf-8"><body style="font-family:sans-serif;padding:24px;background:#111;color:#eee">' +
          '<h2>종로 야장 월드 서버 실행 중</h2>' +
          '<p>dist/ 폴더가 없습니다. 아래 중 하나를 실행하세요.</p>' +
          '<ul><li>개발: <code>npm run dev</code> 후 <b>http://localhost:5173</b> 접속</li>' +
          '<li>배포용: <code>npm run build</code> 후 <code>npm start</code></li></ul></body>'
      );
  });
}

app.use('/api', (req, res) => res.status(404).json({ error: 'NOT_FOUND' }));

// ---------- HTTP / HTTPS 서버 ----------
let server;
let protocol = 'http';
if (SSL_KEY_PATH && SSL_CERT_PATH) {
  try {
    server = https.createServer(
      { key: fs.readFileSync(SSL_KEY_PATH), cert: fs.readFileSync(SSL_CERT_PATH) },
      app
    );
    protocol = 'https';
  } catch (err) {
    console.error('[HTTPS] 인증서 파일을 읽을 수 없습니다:', err.message);
    console.error('        SSL_KEY_PATH / SSL_CERT_PATH 경로를 확인하세요. HTTP 로 실행합니다.');
    server = http.createServer(app);
  }
} else {
  server = http.createServer(app);
}

const corsOrigin = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean)
  : null;

const io = new Server(server, {
  path: '/socket.io',
  pingInterval: 10_000,
  pingTimeout: 20_000,
  maxHttpBufferSize: 100_000,
  ...(corsOrigin ? { cors: { origin: corsOrigin, methods: ['GET', 'POST'] } } : {})
});

setupSocket(io);

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address);
    }
  }
  return out;
}

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n[오류] 포트 ${PORT} 가 이미 사용 중입니다.`);
    console.error('  - 이미 실행 중인 서버를 종료하거나 .env 에서 PORT 를 바꾸세요.');
    console.error('  - Windows: netstat -ano | findstr :' + PORT + '  →  taskkill /PID <번호> /F\n');
  } else {
    console.error('[서버 오류]', err);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log('\n[종로 야장 월드] 서버 시작');
  console.log(`  - 로컬:     ${protocol}://localhost:${PORT}`);
  for (const ip of lanAddresses()) console.log(`  - 네트워크: ${protocol}://${ip}:${PORT}`);
  console.log(`  - 방 최대 인원: ${MAX_PLAYERS}명`);
  console.log(`  - 정적 파일: ${hasDist ? 'dist/ 서비스 중' : '없음 (npm run dev 로 Vite 개발 서버 사용)'}`);
  console.log(`  - ICE 설정: ${describeIceConfig()}\n`);
});

if (protocol === 'https' && HTTP_REDIRECT_PORT) {
  http
    .createServer((req, res) => {
      const host = (req.headers.host || '').replace(/:\d+$/, '');
      const portPart = PORT === 443 ? '' : `:${PORT}`;
      res.writeHead(301, { Location: `https://${host}${portPart}${req.url}` });
      res.end();
    })
    .listen(HTTP_REDIRECT_PORT, HOST, () => {
      console.log(`  - HTTP → HTTPS 리다이렉트: 포트 ${HTTP_REDIRECT_PORT}`);
    });
}

function shutdown(signal) {
  console.log(`\n${signal} 수신, 서버를 종료합니다...`);
  io.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
