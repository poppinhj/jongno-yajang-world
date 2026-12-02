# 종로 야장 월드

스마트폰 웹브라우저로 접속하는 **실시간 3D 멀티플레이 가상공간**입니다.
안산, 인천, 거제에 있는 친구 3명이 각자 접속해 연말 종로 포장마차 거리를 함께 걷고, 의자에 앉고, 채팅하고, 음성으로 대화할 수 있습니다.

- 3D: Three.js (모바일 최적화: 정적 메시 병합, 저사양 자동 감지)
- 서버: Node.js + Express + Socket.IO (방 생성, 초대 링크, 실시간 동기화)
- 음성: WebRTC (최대 3명 메시 연결, 시그널링은 Socket.IO)
- 빌드: Vite

---

## 목차
1. [주요 기능](#1-주요-기능)
2. [폴더 구조](#2-폴더-구조)
3. [준비물](#3-준비물)
4. [설치](#4-설치)
5. [실행 방법 (PC / 같은 와이파이 스마트폰 / 운영 모드)](#5-실행-방법)
6. [친구 3명이 원격으로 접속하기 (배포)](#6-친구-3명이-원격으로-접속하기-배포)
7. [HTTPS 와 WebRTC(음성) 설정](#7-https-와-webrtc음성-설정)
8. [조작법](#8-조작법)
9. [개발 완료 조건 검증 방법](#9-개발-완료-조건-검증-방법)
10. [오류 해결](#10-오류-해결)
11. [환경 변수](#11-환경-변수)
12. [동작 구조 (이벤트 명세)](#12-동작-구조-이벤트-명세)

---

## 1. 주요 기능

| 구분 | 내용 |
|---|---|
| 가상세계 | 빨간 포장마차 천막 4곳, 종로 골목(양쪽 18개 가게), 따뜻한 가로등, 네온사인(깜빡임), 포장마차 원형 스텐 테이블 + 빨강/파랑 플라스틱 의자, 음식 진열대(떡볶이·어묵·순대·닭꼬치·소주·생맥주·파전·붕어빵·호떡), 야외 야장 테이블 + 난로, 줄 조명, 홍등, 입구 아치, 크리스마스 트리 광장, 눈사람, 눈 내리는 밤하늘 |
| 플레이어 | 최대 4명(`MAX_PLAYERS` 로 1~8명 조정), 닉네임, 아바타 6종(산타/루돌프/롱패딩/직장인/대학생/눈사람), 위치·방향·걷기/달리기/앉기 동기화, 머리 위 이름표, 입장/퇴장 알림 |
| 조작 | 폰: 왼쪽 가상 조이스틱, 오른쪽 드래그 시점, 두 손가락 확대/축소, 상호작용·인사·건배·달리기 버튼 / PC: WASD, 마우스 드래그 시점, 휠 줌, E·F·G 키 |
| 커뮤니케이션 | 실시간 텍스트 채팅(말풍선 표시), WebRTC 음성 채팅, 마이크 ON/OFF, 전체 음소거, 사람별 음소거, 접속자 목록(마이크 상태·음성 연결 상태·말하는 중 표시) |
| 상호작용 | 의자에 앉기(중복 착석 방지), 테이블 주변 모이기, 진열대 시식, 친구에게 인사하기(가까운 친구에게 알림), 포장마차 구경하기(메뉴판), 건배, 춤 |
| 종업원 NPC | 포차 이모 / 사장님 / 알바생 3명이 골목을 돌아다님 (서버가 움직여서 모든 접속자에게 똑같이 보임), 가까이 가면 인사, 말 걸기, 눈덩이 맞으면 반응 |
| 주문 / 먹기 / 계산 | 의자에 앉아 메뉴판에서 주문 → 종업원이 주문 받으러 옴 → 주방에서 조리 → 쟁반에 들고 테이블까지 서빙 → 테이블에 음식이 놓임(모두에게 보임) → 한 입씩 먹기(양이 줄어듦) → 계산서에서 "내가 쏜다" / "내 것만" 계산. 지갑 5만원으로 시작, 광장 ATM 에서 3만원씩 인출 |
| 액티브 | 점프, 달리기, 눈싸움(눈덩이 던지기, 친구/종업원 명중 판정, 맞으면 화면 효과), 춤, 이모티콘(❤️ ㅋㅋㅋ 👏 😋 🥶 🎉) |
| 소리 | 캐럴 배경음악 4곡(징글벨, 고요한 밤, We Wish You a Merry Christmas, Deck the Halls)을 브라우저가 직접 연주(저작권 만료 전통 멜로디, 음원 파일 없음), 거리 웅성거림, 효과음(건배 짠, 눈덩이, 서빙 딩동, 지글지글, 계산, ATM, 점프, 폭죽, 제야의 종), 누가 말하면 배경음 자동으로 줄임 |
| 테이블 게임 | 같은 테이블 2명 이상: "누가 쏘나?" 룰렛, 가위바위보 (결과가 모두에게 같게 표시) |
| 노래방 | 광장 "종로 노래자랑" 무대: 곡 선택 → 모든 친구에게 반주가 동시에 나오고 무대 조명이 켜짐 → 끝나면 점수 발표 |
| 연말 이벤트 | 광장 입구 새해 카운트다운 전광판, 0시 10초 전 화면 카운트다운, 0시에 제야의 종 + 45초 불꽃놀이 + "HAPPY NEW YEAR 2027", 광장 폭죽 상자(언제든 불꽃놀이) |
| 파티 게임 | 베스킨라빈스 31, 눈치게임(테이블 2명 이상, 지면 벌칙 원샷 = 취기 상승), 광장 포차 다트(3번 던져 상금) |
| 크리스마스 이브 | 12/24 22:00 ~ 12/25 02:00(한국시간) 매 정각·30분마다 산타 썰매가 골목 위를 날며 선물 8개를 떨어뜨림 → 먼저 주운 사람이 용돈 또는 한정 모자(산타 모자/루돌프 뿔/파티 고깔/왕관) |
| 꾸미기 | 모자 8종(4종 무료 + 4종 선물 한정), 목도리 6색. 로비와 게임 중 모두 변경 가능, 친구 화면에도 반영, 얻은 아이템은 기기에 저장 |
| 골목 친구들 | 길냥이 '치즈냥'(골목), 강아지 '백구'(광장)가 돌아다님. 쓰다듬기/간식 주기 (모두에게 같은 위치·반응) |
| 소통 추가 | 늦게 온 친구에게 최근 대화 30개 표시, 귓속말(`/귓 닉네임 내용` 또는 접속자 목록 버튼), 방 사진 앨범(기념사진 올리기/보기), 노래방 가사 자막(저작권 만료 영어 원곡 가사), 오늘의 영수증(물주·먹방왕·술고래·노래왕 등 랭킹) |
| 앱 / 서버 | 홈 화면 앱 설치(PWA, 전체화면), 게임 중 화면 꺼짐 방지, GitHub Actions 로 Render 서버 깨워 두기 |
| 기타 | 취기 게이지(술 마시면 화면과 걸음이 비틀, 어묵 국물로 해장), 기념사진(저장/공유), 근거리 음성(가까운 친구 목소리 크게), 지갑 기기 저장(서버 재시작 후에도 유지), 설정 창(음악/효과음 볼륨, 그래픽 품질) |
| 서버 | 방 생성, 초대 링크 생성/공유, 초대 링크로 같은 방 입장, 상태 실시간 중계, 접속 종료 시 제거, 자동 재연결, 채팅 도배 방지 |

---

## 2. 폴더 구조

```
jongno-yajang-world/
├─ README.md                 ← 이 문서
├─ PROJECT.md                ← 개발 지시서
├─ package.json              ← 의존성 및 실행 스크립트
├─ vite.config.js            ← Vite 설정 (개발 프록시, HTTPS 개발 모드, 빌드)
├─ .env.example              ← 환경 변수 예시
├─ .gitignore / .dockerignore
├─ Dockerfile                ← Docker 배포
├─ render.yaml               ← Render.com 원클릭 배포
├─ shared/
│  ├─ layout.js              ← 서버/클라이언트 공용: 메뉴·가격, 포장마차, 테이블, 종업원, ATM, 무대, 폭죽, 이모티콘
│  └─ songs.js               ← 캐럴 악보 4곡 (배경음 + 노래방 반주)
├─ server/
│  ├─ index.js               ← Express + HTTP/HTTPS 서버, REST API, 정적 파일
│  ├─ socket.js              ← 방/플레이어/채팅/의자 동기화 (Socket.IO)
│  ├─ game.js                ← 종업원 NPC, 주문→조리→서빙, 먹기, 계산, ATM, 눈싸움, 룰렛, 가위바위보, 노래방, 폭죽
│  ├─ party.js               ← 꾸미기/인벤토리, 산타 선물, 영수증 통계, 다트, 31게임, 눈치게임
│  └─ webrtc.js              ← ICE(STUN/TURN) 설정 + 음성 시그널링 중계
├─ client/
│  ├─ index.html             ← 로비 + 게임 HUD
│  ├─ public/favicon.svg
│  ├─ public/music/README.txt ← (선택) 직접 가진 mp3 를 배경음으로 쓰는 방법
│  ├─ public/manifest.webmanifest, sw.js, icons/ ← 홈 화면 앱(PWA)
│  └─ src/
│     ├─ main.js             ← 진입점 (로비, 입장, 게임 루프, 상호작용)
│     ├─ style.css           ← 모바일 우선 스타일
│     ├─ world.js            ← 3D 종로 야장 거리
│     ├─ player.js           ← 아바타, 내 캐릭터 이동/카메라, 원격 플레이어 보간
│     ├─ network.js          ← Socket.IO 클라이언트
│     ├─ voice.js            ← WebRTC 음성 채팅
│     ├─ npc.js              ← 종업원 표시 (서버 위치 보간, 쟁반, 말풍선)
│     ├─ dining.js           ← 메뉴판/주문, 테이블 음식, 먹기, 계산서, 지갑
│     ├─ snowball.js         ← 눈덩이 물리/명중 판정/눈 튀는 효과
│     ├─ audio.js            ← 캐럴 신시사이저, 효과음, 거리 소음, 노래방 반주
│     ├─ fx.js               ← 불꽃놀이, 새해 카운트다운 전광판·연출
│     ├─ games.js            ← 누가 쏘나 룰렛, 가위바위보, 노래방, 이모티콘
│     ├─ settings.js         ← 설정 창, 기념사진
│     ├─ party.js            ← 꾸미기, 오늘의 영수증, 사진 앨범, 다트, 31게임, 눈치게임
│     ├─ pets.js             ← 길냥이·강아지
│     ├─ xmas.js             ← 산타 썰매 + 선물 상자
│     ├─ pwa.js              ← 홈 화면 앱 설치, 화면 꺼짐 방지
│     └─ ui.js               ← 조이스틱, 시점 조작, 채팅, 접속자 목록, 알림
├─ scripts/
│  └─ bot-test.js            ← 가상 친구 3명 자동 검증 스크립트
├─ .github/workflows/keep-awake.yml ← Render 무료 서버 깨워 두기 (10분마다 호출)
└─ deploy/
   ├─ nginx.conf             ← Nginx HTTPS + WebSocket 프록시
   ├─ turnserver.conf        ← coturn(TURN) 설정 예시
   └─ jongno-yajang.service  ← systemd 서비스
```

---

## 3. 준비물

- **Node.js 18.18 이상** (권장: 20 LTS 또는 22 LTS) - https://nodejs.org
- npm (Node.js 설치 시 함께 설치됨)
- (원격 테스트용) Cloudflare Tunnel 또는 Render.com 계정 또는 VPS
- 스마트폰 브라우저: Android Chrome / iPhone Safari 최신 버전 (WebGL, WebRTC 지원)

설치 확인 (Windows PowerShell / macOS 터미널):
```bash
node -v     # v18.18 이상
npm -v
```

---

## 4. 설치

```bash
# 1) 프로젝트 폴더로 이동
cd C:\Users\Administrator\Downloads\ASide\jongno-yajang-world     # Windows 예시

# 2) 의존성 설치
npm install

# 3) 환경 변수 파일 만들기 (선택, 기본값으로도 실행됨)
copy .env.example .env        # Windows
# cp .env.example .env        # macOS / Linux
```

---

## 5. 실행 방법

### A. PC 개발 모드 (가장 빠른 확인)
```bash
npm run dev
```
- 서버(3000번)와 Vite 개발 서버(5173번)가 함께 실행됩니다.
- 브라우저에서 **http://localhost:5173** 접속 → 닉네임 입력 → `새 방 만들기`
- 같은 PC에서 창을 2~3개 더 열고 `초대 링크`를 붙여넣으면 여러 명 접속을 바로 확인할 수 있습니다.
- localhost 는 브라우저가 "보안 컨텍스트"로 취급하므로 PC에서는 마이크도 동작합니다.

### B. 같은 와이파이의 스마트폰에서 테스트 (HTTPS 개발 모드)
스마트폰은 `http://192.168.x.x` 주소에서 **마이크 사용이 금지**되므로 HTTPS 로 실행합니다.
```bash
npm run dev:https
```
1. 터미널에 표시되는 `Network: https://192.168.x.x:5173/` 주소를 확인합니다.
2. PC와 같은 와이파이에 연결된 폰에서 그 주소로 접속합니다.
3. "연결이 비공개로 설정되어 있지 않습니다" 경고가 나오면 (자체 서명 인증서라서 정상)
   - Android Chrome: `고급` → `192.168.x.x(안전하지 않음)(으)로 이동`
   - iPhone Safari: `세부사항 보기` → `이 웹 사이트 방문`
4. 입장 후 `마이크` 버튼을 눌러 권한을 허용하면 음성 채팅이 됩니다.

> Windows 방화벽 팝업이 뜨면 "개인 네트워크" 허용을 눌러야 폰에서 접속됩니다.

### C. 운영 모드 (빌드 후 Node 서버 하나로 실행)
```bash
npm run build      # client → dist/ 생성
npm start          # http://localhost:3000 에서 게임 + API + Socket.IO 를 모두 제공
```

### D. 자동 검증 (가상 친구 3명)
서버를 실행한 상태에서 다른 터미널에서:
```bash
npm run test:bots                                  # http://localhost:3000 검사
node scripts/bot-test.js https://내-배포-주소      # 배포 서버 검사
```
`결과: 50/50 통과` 가 나오면 (채팅 기록·귓속말·꾸미기·산타 선물·다트·31·눈치·영수증·앨범 포함) (룰렛·가위바위보·노래방·폭죽·이모티콘·취기·지갑 복원 포함) 방 생성·최대 인원·위치·채팅·음성 시그널링·의자·퇴장, 그리고 종업원 주문→조리→서빙·먹기·계산·ATM·눈싸움·점프 동기화까지 정상입니다. (종업원이 실제로 걸어서 서빙하므로 20초 정도 걸립니다.)
(`npm run dev` 로 실행 중이면 서버 포트 3000 을 그대로 검사합니다.)

---

## 6. 친구 3명이 원격으로 접속하기 (배포)

안산·인천·거제처럼 **서로 다른 장소**에서 접속하려면 인터넷에서 열리는 **HTTPS 주소**가 필요합니다.
아래 4가지 중 하나를 선택하세요. (처음이면 **방법 1로 바로 테스트 → 방법 2로 상시 운영** 추천)

### 방법 1. Cloudflare Quick Tunnel (가입 없이 5분, 내 PC가 서버)
```bash
# 1) 설치 (Windows)
winget install --id Cloudflare.cloudflared
#    macOS: brew install cloudflared

# 2) 게임 빌드 후 실행
npm run build
npm start

# 3) 새 터미널에서 터널 열기
cloudflared tunnel --url http://localhost:3000
```
- 출력되는 `https://xxxx-xxxx.trycloudflare.com` 주소로 접속 → 방 만들기 → `초대 링크`를 카카오톡으로 친구에게 보내면 끝입니다.
- HTTPS 와 WebSocket 이 자동 지원되어 음성 채팅도 됩니다.
- PC를 끄거나 터널을 닫으면 주소가 사라집니다. (매번 새 주소 발급)

### 방법 2. Render.com 무료 배포 (상시 주소, 권장)
1. 이 폴더를 GitHub 저장소에 올립니다.
   ```bash
   git init
   git add .
   git commit -m "종로 야장 월드"
   git branch -M main
   git remote add origin https://github.com/<내아이디>/jongno-yajang-world.git
   git push -u origin main
   ```
2. https://render.com 로그인 → `New +` → `Blueprint` → 저장소 선택 (`render.yaml` 자동 인식)
   - 또는 `New +` → `Web Service` 에서 직접 입력:
     - Build Command: `npm install --include=dev && npm run build`
     - Start Command: `npm start`
     - Health Check Path: `/health`
3. 배포가 끝나면 `https://jongno-yajang-world.onrender.com` 같은 주소가 생깁니다.
4. 무료 플랜은 15분간 접속이 없으면 잠들고, 첫 접속 시 30~60초 정도 걸립니다.
5. 서로 다른 통신망(LTE/5G)에서 음성이 안 되면 Environment 에 TURN 값을 추가하세요. ([7-3](#7-3-turn-서버-설정-서로-다른-통신망에서-음성이-안-될-때))

> 서버가 방 정보를 메모리에 저장하므로 **인스턴스는 1개**로 운영하세요. (무료 플랜 기본값)

### 방법 3. VPS (Ubuntu) + Nginx + Let's Encrypt
```bash
# 서버 접속 후
sudo apt update && sudo apt install -y nginx certbot python3-certbot-nginx git
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt install -y nodejs

sudo git clone https://github.com/<내아이디>/jongno-yajang-world.git /opt/jongno-yajang-world
cd /opt/jongno-yajang-world
sudo npm install --include=dev
sudo npm run build
sudo cp .env.example .env            # 필요한 값 수정 (FORCE_HTTPS=true 권장)
sudo chown -R www-data:www-data /opt/jongno-yajang-world

# 상시 실행 (systemd)
sudo cp deploy/jongno-yajang.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now jongno-yajang

# Nginx + HTTPS (도메인 DNS A 레코드를 서버 IP로 먼저 연결)
sudo cp deploy/nginx.conf /etc/nginx/sites-available/jongno-yajang
sudo sed -i 's/yajang.example.com/내도메인/g' /etc/nginx/sites-available/jongno-yajang
sudo ln -s /etc/nginx/sites-available/jongno-yajang /etc/nginx/sites-enabled/
sudo certbot certonly --nginx -d 내도메인        # 인증서 발급
sudo nginx -t && sudo systemctl reload nginx
```
- 방화벽: `sudo ufw allow 80,443/tcp`
- 인증서 자동 갱신은 certbot 이 설치 시 자동 등록합니다. (`sudo certbot renew --dry-run` 으로 확인)

### 방법 4. Docker
```bash
docker build -t jongno-yajang-world .
docker run -d -p 3000:3000 --env-file .env --restart unless-stopped --name jyw jongno-yajang-world
```
- HTTPS 는 앞단의 Nginx(방법 3의 nginx.conf) 또는 Cloudflare Tunnel 로 붙입니다.

---

## 7. HTTPS 와 WebRTC(음성) 설정

### 7-1. 왜 HTTPS 가 꼭 필요한가
- 브라우저는 **보안 컨텍스트(HTTPS 또는 localhost)** 에서만 마이크(`getUserMedia`)를 허용합니다.
- `http://192.168.x.x` 나 `http://공인IP` 로 접속하면 이동/채팅은 되지만 **마이크 버튼이 동작하지 않습니다.** (로비에 경고 문구 표시)
- 따라서 운영 시에는 반드시 `https://` 주소(Render, Cloudflare Tunnel, Nginx + Let's Encrypt)를 사용하세요.
- Socket.IO 는 HTTPS 페이지에서 자동으로 `wss://` 로 연결되므로 별도 설정이 필요 없습니다. (Nginx 사용 시 `deploy/nginx.conf` 의 `/socket.io/` 블록 필수)

### 7-2. Node 서버가 직접 HTTPS 제공하기 (프록시 없이)
```bash
# 예: Let's Encrypt 인증서가 있을 때 .env
SSL_KEY_PATH=/etc/letsencrypt/live/내도메인/privkey.pem
SSL_CERT_PATH=/etc/letsencrypt/live/내도메인/fullchain.pem
PORT=443
HTTP_REDIRECT_PORT=80
```
로컬에서 신뢰되는 인증서를 쓰고 싶다면 [mkcert](https://github.com/FiloSottile/mkcert):
```bash
mkcert -install
mkdir certs
mkcert -key-file certs/key.pem -cert-file certs/cert.pem localhost 127.0.0.1 192.168.0.10
# .env 에 SSL_KEY_PATH=./certs/key.pem, SSL_CERT_PATH=./certs/cert.pem
npm run build && npm start      # https://192.168.0.10:3000
```
(폰에서 경고 없이 쓰려면 mkcert 루트 인증서를 폰에도 설치해야 합니다. 번거로우면 경고 화면에서 "계속" 을 누르면 됩니다.)

### 7-3. TURN 서버 설정 (서로 다른 통신망에서 음성이 안 될 때)
- 음성은 친구끼리 **직접(P2P)** 연결됩니다. 연결 주소를 찾기 위해 기본으로 Google/Cloudflare 공개 **STUN** 을 사용합니다.
- 집 와이파이끼리는 대부분 STUN 만으로 연결되지만, **LTE/5G 이동통신망, 회사/학교 망**은 NAT 가 엄격해서 실패할 수 있습니다. 이때 접속자 목록에 `음성 실패` 가 표시되고 안내 알림이 뜹니다.
- 해결: 음성을 중계해 주는 **TURN 서버**를 추가합니다. (텍스트/위치 동기화는 TURN 과 무관하게 항상 동작)

**(추천) Metered.ca 무료 TURN - 값 2개만 넣기**
1. https://dashboard.metered.ca 에서 무료 가입 (무료 플랜으로 친구 4명 음성에는 충분)
2. 가입 시 만든 앱 이름(예: `jongno` → 주소 `jongno.metered.live`)과 대시보드의 **API Key** 확인
3. Render 대시보드 → 서비스 → **Environment** → 아래 2개 추가 → Save (자동 재배포)
   ```
   METERED_APP=jongno
   METERED_API_KEY=발급받은-API-Key
   ```
4. 배포 로그의 `ICE 설정:` 줄에 `Metered TURN` 이 보이면 적용 완료. 로컬은 `.env` 에 같은 값을 넣으면 됩니다.

**(A) 외부 TURN 서비스 고정 계정** - Metered 의 고정 자격 증명이나 다른 서비스를 쓸 때 → `.env`
```bash
TURN_URLS=turn:global.relay.metered.ca:80,turn:global.relay.metered.ca:443,turns:global.relay.metered.ca:443?transport=tcp
TURN_USERNAME=발급받은-username
TURN_CREDENTIAL=발급받은-credential
```

**(B) 직접 운영 coturn (VPS)**
```bash
sudo apt install -y coturn
sudo sed -i 's/#TURNSERVER_ENABLED=1/TURNSERVER_ENABLED=1/' /etc/default/coturn
sudo cp deploy/turnserver.conf /etc/turnserver.conf      # external-ip, realm, static-auth-secret 수정
sudo systemctl restart coturn
sudo ufw allow 3478/udp && sudo ufw allow 3478/tcp && sudo ufw allow 5349/tcp && sudo ufw allow 49152:65535/udp
```
`.env`:
```bash
TURN_URLS=turn:내도메인:3478?transport=udp,turn:내도메인:3478?transport=tcp,turns:내도메인:5349?transport=tcp
TURN_SECRET=turnserver.conf 의 static-auth-secret 과 같은 값
```
서버는 `/api/ice` 에서 24시간짜리 임시 자격 증명을 자동 발급합니다. 서버 시작 로그의 `ICE 설정:` 줄에서 적용 여부를 확인할 수 있습니다.

### 7-4. 음성 채팅 사용 순서
1. 입장 후 오른쪽 위 `마이크` 버튼 → 권한 `허용` → 버튼이 초록색 `마이크 ON`
2. 친구 목소리가 안 들리면 화면 가운데 `친구 목소리 듣기 (터치)` 버튼을 누릅니다. (아이폰 자동재생 차단 대응)
3. `소리 ON/음소거` 버튼: 모든 친구 소리 끄기 / `접속자` 목록의 `음소거`: 특정 친구만 끄기
4. 접속자 목록에서 `음성 연결됨`, `말하는 중` 표시로 실제 연결 상태를 확인할 수 있습니다.
5. 이어폰 사용을 권장합니다. (에코 제거가 켜져 있지만 스피커폰은 울림이 생길 수 있음)

---

## 8. 조작법

| 동작 | 스마트폰 | PC |
|---|---|---|
| 이동 | 화면 왼쪽 아래를 누르고 끌기 (가상 조이스틱) | W A S D / 방향키 |
| 달리기 | `달리기` 버튼 (켜기/끄기) | Shift |
| 시점 회전 | 화면 오른쪽 드래그 | 마우스 왼쪽 버튼 드래그 |
| 확대/축소 | 오른쪽에서 두 손가락 벌리기/모으기 | 마우스 휠 |
| 상호작용 (앉기/일어나기/먹기/시식/구경하기/ATM/종업원에게 말 걸기) | `상호작용` 버튼 (가까이 가면 이름이 바뀜) | E |
| 점프 | `점프` 버튼 (앉아 있을 때는 일어나기) | Space |
| 눈덩이 던지기 (화면 중앙 방향) | `눈덩이` 버튼 | T |
| 주문 / 먹기 / 계산서 (의자에 앉았을 때) | 왼쪽 아래 테이블 바의 버튼 | O / R / B |
| 인사 (가까운 친구에게) | `인사` 버튼 | F 또는 1 |
| 건배 | `건배` 버튼 | G 또는 2 |
| 춤 | `춤` 버튼 | H 또는 3 |
| 이모티콘 | `😊` 버튼 → 선택 | - |
| 누가 쏘나 / 가위바위보 | 앉았을 때 테이블 바 보라색 버튼 | - |
| 노래 부르기 | 광장 무대 위에서 `상호작용` | E |
| 폭죽 | 광장 폭죽 상자 앞에서 `상호작용` | E |
| 기념사진 | 오른쪽 위 `사진` | P |
| 배경음악·효과음·그래픽 설정 | 오른쪽 위 `설정` | - |
| 꾸미기 / 앨범 | 오른쪽 `꾸미기` / `앨범` (로비에도 꾸미기 버튼) | - |
| 오늘의 영수증 | 상단 🧾 | - |
| 31게임 / 눈치게임 | 앉았을 때 테이블 바 보라색 버튼 | - |
| 다트 / 길냥이·강아지 / 산타 선물 | 가까이 가서 `상호작용` | E |
| 귓속말 | 채팅에 `/귓 닉네임 내용` 또는 접속자 목록 `귓속말` | - |
| 채팅 | `채팅` 버튼 → 입력 → 전송 | Enter → 입력 → Enter |
| 마이크 ON/OFF | `마이크` 버튼 | M |
| 앉아 있다가 일어나기 | 조이스틱 움직이기 또는 `일어나기` | 이동키 또는 E |

- 그래픽 품질은 기기에 따라 자동 선택됩니다. `설정`에서 바꾸거나 주소 뒤에 `&quality=low` / `&quality=high` 를 붙이세요.
- 새해 연출 미리 보기: 주소 뒤에 `&newyear=15` 를 붙이면 15초 뒤에 0시 연출이 나옵니다. (그 기기에서만)
- 산타 미리 부르기: 주소 뒤에 `&santa=1` 을 붙여 입장 → `설정` → `산타 부르기` (방마다 10분에 1번, 방 전체에 보임)

### 홈 화면 앱으로 설치 (PWA)
- **안드로이드 Chrome**: 로비의 `홈 화면에 앱으로 설치하기` 버튼 (또는 메뉴 ⋮ → 홈 화면에 추가)
- **아이폰 Safari**: 아래 공유 버튼(□↑) → `홈 화면에 추가`
- 설치하면 주소창 없이 전체 화면으로 열리고, 게임 중에는 화면이 자동으로 꺼지지 않습니다. (HTTPS 주소에서만 동작)
- 앱으로 열면 초대 링크 대신 로비에서 방 코드를 입력해 들어오면 됩니다.

### Render 서버 깨워 두기 (GitHub Actions)
- `.github/workflows/keep-awake.yml` 이 한국시간 오후 5시 ~ 새벽 3시 사이 10분마다 `/health` 를 호출해 서버가 잠들지 않게 합니다. `git push` 만 하면 자동으로 켜집니다.
- 확인: GitHub 저장소 → **Actions** 탭 → `keep-awake` → `Run workflow` 로 바로 한 번 실행해 보면 `OK: https://...` 가 찍힙니다.
- 주소가 다르면 저장소 Settings → Secrets and variables → Actions → Variables 에 `SITE_URL` 추가. 하루 종일 깨우려면 cron 을 `'*/10 * * * *'` 로 변경 (공개 저장소는 무료 무제한, 비공개는 월 2,000분 무료).
- GitHub 예약 실행은 붐비는 시간에 몇 분 늦어질 수 있어요. 더 확실하게 하려면 UptimeRobot(무료) 에서 5분 간격 HTTP 모니터를 추가하세요.

### 배경음악 (캐럴)
- 입장하면 자동으로 캐럴이 나옵니다. `설정`에서 켜기/끄기, 볼륨, 다음 곡을 고를 수 있어요. 각자 기기에서 따로 재생됩니다.
- 저작권이 끝난 전통 캐럴 4곡의 멜로디를 브라우저가 직접 연주하므로 음원 파일과 저작권 걱정이 없습니다. 곡을 추가하려면 `shared/songs.js` 에 악보를 넣으면 됩니다.
- 가진 mp3 를 틀고 싶으면 `client/public/music/README.txt` 를 참고하세요. (시중 가수 음원은 공개 사이트에서 틀면 저작권 침해가 될 수 있음)
- 아이폰은 무음 스위치가 켜져 있으면 배경음/효과음이 나오지 않습니다.

---

## 9. 개발 완료 조건 검증 방법

| # | 조건 | 검증 방법 | 확인 결과 기준 |
|---|---|---|---|
| 1 | 서버 정상 실행 | `npm start` 후 `http://localhost:3000/health` | `{"ok":true,...}` 응답, 터미널에 `[종로 야장 월드] 서버 시작` |
| 2 | 스마트폰 접속 | 방법 1(터널) 또는 2(Render) 주소를 폰에서 열기 | 로비 화면 표시, 입장 후 3D 거리 표시 |
| 3 | 3명 동시 입장 | 폰 3대(또는 폰+PC)로 같은 초대 링크 입장 / `npm run test:bots` | 상단 `접속자 3/3`, 4번째는 "방이 가득 찼습니다" |
| 4 | 서로의 아바타 | 입장 후 주변 확인 | 친구 아바타와 머리 위 닉네임 표시 |
| 5 | 이동 실시간 반영 | 한 명이 이동 | 다른 화면에서 부드럽게 따라 움직임 (걷기 애니메이션 포함) |
| 6 | 채팅 | 채팅 전송 | 모든 화면의 채팅창 + 머리 위 말풍선 |
| 7 | 음성 채팅 | 두 기기에서 마이크 ON 후 대화 | 상대 목소리 들림, 목록에 `음성 연결됨`/`말하는 중` |
| 8 | 모바일 조작 | 폰에서 조이스틱/시점/버튼 | 이동, 회전, 앉기, 인사 동작 |
| 9 | 초대 링크 입장 | `초대 링크` → 복사 → 다른 기기에서 열기 | 같은 방 코드로 자동 입장 화면 (`초대받은 방 입장`) |

`npm run test:bots` 는 1, 3, 4, 5, 6, 7(시그널링), 9 를 자동으로 검사합니다. 실제 음성(7), 폰 조작(8)은 기기에서 직접 확인하세요.

---

## 10. 오류 해결

| 증상 | 원인 | 해결 |
|---|---|---|
| `npm install` 중 `EACCES`/권한 오류 | 폴더 권한 | 관리자 권한 터미널 사용, 또는 프로젝트를 사용자 폴더(문서 등)로 이동 |
| `npm install` 이 매우 느리거나 실패 | 네트워크/캐시 | `npm cache clean --force` 후 재시도, 회사망이면 프록시 설정 확인 |
| `'vite' 은(는) ... 명령이 아닙니다` | devDependencies 미설치 | `npm install --include=dev` (NODE_ENV=production 이 설정된 환경) |
| `포트 3000 이 이미 사용 중` | 다른 프로그램 사용 | Windows: `netstat -ano \| findstr :3000` → `taskkill /PID 번호 /F`, 또는 `.env` 에서 `PORT=3100` |
| `Port 5173 is already in use` | 이전 Vite 가 실행 중 | 이전 터미널 종료 (Ctrl+C) 후 재실행 |
| `http://localhost:3000` 에 "dist/ 폴더가 없습니다" | 빌드 안 함 | 개발은 `http://localhost:5173`, 운영은 `npm run build` 후 `npm start` |
| 개발 모드에서 "서버에 연결할 수 없습니다" | 서버(3000) 미실행 또는 프록시 실패 | `npm run dev` 로 둘 다 실행했는지 확인, 터미널의 `[server]` 로그 확인 |
| 폰에서 접속이 안 됨 (같은 와이파이) | 방화벽 / 다른 네트워크 | Windows 방화벽에서 Node.js 개인 네트워크 허용, 폰이 게스트 와이파이가 아닌지 확인, `npm run dev:https` 사용 |
| 마이크 버튼을 누르면 "HTTPS 주소에서만..." | http 로 접속 | 6장 방법 1~3 의 `https://` 주소 사용 |
| "마이크 권한이 거부되었습니다" | 권한 차단 | Android: 주소창 자물쇠 → 권한 → 마이크 허용 / iPhone: 설정 → Safari → 마이크 → 허용 후 새로고침 |
| "다른 앱이 마이크를 사용 중" | 통화/녹음 앱 | 전화, 카카오 보이스톡, 녹음 앱 종료 |
| 음성 `연결 중` 이 계속되거나 `음성 실패` | NAT 가 엄격한 망(LTE/5G, 회사망) | 7-3 의 TURN 서버 설정. 접속자 목록에서 상태 확인 |
| 상대 목소리가 안 들림 (아이폰) | 자동재생 차단 | 화면의 `친구 목소리 듣기 (터치)` 버튼, 무음 스위치 해제, 볼륨 확인, `소리 ON` 상태 확인 |
| 울림/하울링 | 스피커폰 사용 | 이어폰 사용 |
| 3D 화면이 검게 나옴 / "3D 화면을 만들 수 없습니다" | WebGL 비활성 | Chrome 설정 → 시스템 → 하드웨어 가속 켜기, 브라우저 최신화 |
| 폰에서 버벅임 | 저사양 기기 | 주소 뒤에 `&quality=low`, 다른 앱 종료, 절전 모드 해제 |
| "방이 가득 찼습니다" | 3명 초과 | 다른 방을 만들거나 `.env` 의 `MAX_PLAYERS` 조정 (최대 8) |
| Render 에서 처음 접속이 느림 | 무료 플랜 절전 | 30~60초 기다리면 깨어남. 상시 운영은 유료 플랜/VPS |
| Nginx 뒤에서 계속 재연결 | WebSocket 업그레이드 헤더 누락 | `deploy/nginx.conf` 의 `/socket.io/` 블록 그대로 사용 |
| 화면이 바뀌어도 이전 버전이 보임 | 브라우저 캐시 | 새로고침(폰은 탭 닫고 다시 열기). index.html 은 no-cache 로 제공됨 |
| `ECONNREFUSED ::1:3000` 또는 `127.0.0.1:3000` | localhost 가 IPv6 로 해석되거나 서버 미실행 | 서버가 실행 중인지 확인. Vite 프록시와 봇 테스트는 `127.0.0.1` 을 사용하므로 `.env` 의 `HOST` 는 비워 두거나 `0.0.0.0` 으로 |

브라우저 콘솔에서 상태 확인: `window.__jyw.state`, `window.__jyw.voice.peers`

---

## 11. 환경 변수

| 이름 | 기본값 | 설명 |
|---|---|---|
| `PORT` | 3000 | 서버 포트 |
| `HOST` | (비움) | 바인딩 주소. 비우면 IPv4/IPv6 모두 |
| `MAX_PLAYERS` | 4 | 방 최대 인원 (1~8) |
| `ROOM_TTL_MINUTES` | 30 | 빈 방 보관 시간 |
| `SSL_KEY_PATH`, `SSL_CERT_PATH` | - | Node 가 직접 HTTPS 제공 시 인증서 경로 |
| `HTTP_REDIRECT_PORT` | - | 직접 HTTPS 시 HTTP→HTTPS 리다이렉트 포트 |
| `FORCE_HTTPS` | false | 프록시 뒤에서 http 요청을 https 로 이동 |
| `CORS_ORIGIN` | - | 다른 도메인에서 Socket.IO 접속 허용 |
| `STUN_URLS` | Google/Cloudflare | STUN 서버 목록 |
| `TURN_URLS` | - | TURN 서버 목록 |
| `TURN_SECRET` | - | coturn static-auth-secret (임시 자격 증명 자동 생성) |
| `TURN_TTL_SECONDS` | 86400 | 임시 자격 증명 유효 시간 |
| `TURN_USERNAME`, `TURN_CREDENTIAL` | - | 외부 TURN 서비스 고정 계정 |

---

## 12. 동작 구조 (이벤트 명세)

```
[폰 A] ──Socket.IO(wss)──┐                      ┌── 위치/채팅/의자/시그널 중계
[폰 B] ──Socket.IO(wss)──┼──> Node 서버 (방 관리) ┤
[폰 C] ──Socket.IO(wss)──┘                      └── /api/ice : STUN/TURN 정보
   A <──WebRTC 음성(P2P, 필요 시 TURN 중계)──> B, C   (3명 메시: 연결 3개)
```

REST API
| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/health` | 서버 상태 |
| POST | `/api/rooms` | 새 방 생성 → `{ roomId, maxPlayers }` |
| GET | `/api/rooms/:id` | 방 인원 확인 |
| GET | `/api/ice?id=` | WebRTC ICE 서버 목록 |

Socket.IO 이벤트
| 방향 | 이벤트 | 데이터 |
|---|---|---|
| C→S | `room:join` (ack) | `{ roomId, nickname, avatar }` → `{ ok, roomId, self, players, seats, maxPlayers }` |
| C→S | `room:leave` | - |
| C→S | `player:state` | `{ x, y, z, ry, anim }` (움직일 때 최대 15Hz, 정지 시 1Hz) |
| C→S | `chat:send` | `{ text }` (최대 200자, 5초에 6개 제한) |
| C→S | `player:action` | `{ type: wave/cheers/eat/look, target?, item? }` |
| C→S | `seat:sit` (ack) / `seat:leave` | `{ seatId }` |
| C→S | `rtc:signal` | `{ to, data: { description } 또는 { candidate } }` |
| C→S | `rtc:mic` / `rtc:reset` | `{ on }` / `{ to }` |
| S→C | `player:joined` / `player:left` | 플레이어 정보 / `{ id, nickname }` |
| S→C | `player:state` | `{ id, x, y, z, ry, anim }` |
| S→C | `chat:message` | `{ id, from, nickname, text, ts }` |
| S→C | `player:action` | `{ id, nickname, type, target?, item? }` |
| S→C | `seat:update` | `{ seatId, playerId \| null }` |
| S→C | `rtc:signal` / `rtc:mic` / `rtc:reset` | 시그널 중계 / 마이크 상태 / 재연결 요청 |
| C→S | `order:place` (ack) | `{ tableId, items: [{ menuId, qty }] }` (해당 테이블 의자에 앉아 있어야 함) |
| C→S | `table:eat` (ack) | `{ tableId }` → `{ ok, menuId, left, max }` |
| C→S | `bill:pay` (ack) | `{ tableId, mode: 'all' \| 'mine' }` → `{ ok, amount, money }` |
| C→S | `atm:withdraw` (ack) / `npc:talk` | ATM 앞에서 3만원 인출(20초 쿨타임) / `{ npcId }` |
| C→S | `snow:throw` / `snow:hit` | `{ o:[x,y,z], d:[x,y,z] }` / `{ target }` |
| S→C | `npc:state` | 종업원 위치·방향·쟁반 (5Hz) |
| S→C | `npc:say` | `{ id, text }` 종업원 대사 |
| S→C | `table:update` | `{ tableId, dishes, bill, total, orders }` |
| S→C | `order:event` / `bill:paid` / `wallet` | 주문·서빙 알림 / 계산 알림 / 내 지갑 |
| S→C | `snow:throw` / `snow:hit` | 다른 사람의 눈덩이 / 명중 알림 |
| C→S | `table:roulette` (ack) / `rps:start` (ack) / `rps:pick` (ack) | `{ tableId }` / `{ tableId }` / `{ roundId, pick: rock\|paper\|scissors }` |
| C→S | `karaoke:start` (ack) / `karaoke:stop` | `{ songId }` (무대 위에서만) |
| C→S | `fireworks:launch` (ack) | 폭죽 상자 앞에서만, 방 전체 4초 쿨타임 |
| S→C | `roulette:result` / `rps:round` / `rps:result` | 당첨자 / 참가자·제한시간 / 각자 낸 것·승패 |
| S→C | `karaoke:start` / `karaoke:end` | `{ singerName, songId, startAt(서버시각), duration }` / `{ score, comment }` |
| S→C | `fireworks` | `{ by, seed, count }` (같은 seed → 모두에게 같은 불꽃) |
| C→S | `chat:whisper` (ack) | `{ to: 닉네임, text }` → 받는 사람과 보낸 사람에게만 |
| C→S | `player:equip` (ack) | `{ hat, scarf }` (가진 아이템만) → S→C `player:look` |
| C→S | `gift:pick` (ack) / `santa:call` (ack) | 선물 줍기 / 산타 미리 부르기 → S→C `santa:start`, `gift:picked`, `inventory` |
| C→S | `darts:result` (ack) | `{ score }` → 상금, S→C `darts:done` |
| C→S | `br31:start` / `br31:say` / `nunchi:start` / `nunchi:press` | 테이블 파티 게임 → S→C `br31:state`, `br31:end`, `nunchi:state`, `nunchi:end` |
| C→S | `stats:get` (ack) | 오늘의 영수증 통계 |
| REST | `POST/GET /api/rooms/:id/photos`, `GET /api/rooms/:id/photos/:photoId.jpg` | 사진 앨범 (방마다 최근 30장, 서버 메모리) → S→C `photo:new` |

음성 연결 규칙
- 나중에 들어온 사람이 기존 사람들에게 offer 를 보냅니다.
- "Perfect Negotiation" 패턴으로 동시 offer 충돌을 처리하고, 연결 실패 시 ICE 재시작을 1회 시도합니다.
- 마이크를 나중에 켜도 재협상 없이 `replaceTrack` 으로 바로 전달됩니다.

한계 및 확장 아이디어
- 방 정보는 서버 메모리에 저장됩니다. 서버가 재시작되면 방이 비워지지만, 초대 링크는 같은 코드로 다시 열 수 있습니다. (빈 방 자동 생성)
- 여러 서버 인스턴스로 확장하려면 `@socket.io/redis-adapter` 와 Redis 에 방 상태 저장이 필요합니다.
- 3명 초과 음성은 메시 연결 수가 급격히 늘어나므로 SFU(mediasoup, LiveKit 등) 도입을 권장합니다.
