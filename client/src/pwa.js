// 종로 야장 월드 - 홈 화면 앱(PWA): 서비스워커 등록, 설치 버튼, 화면 꺼짐 방지
import * as UI from './ui.js';

let deferredPrompt = null;
let wakeLock = null;

export function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

export function setupPWA() {
  const prod = !!(import.meta.env && import.meta.env.PROD);
  if ('serviceWorker' in navigator && prod && window.isSecureContext) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }

  const btn = UI.$('#btn-install');
  const tip = UI.$('#ios-install-tip');
  if (isStandalone()) return;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    UI.show(btn);
  });
  window.addEventListener('appinstalled', () => {
    UI.hide(btn);
    UI.toast('홈 화면에 설치됐어요! 다음부터는 아이콘으로 바로 들어오세요.', 'info', 3500);
  });
  btn?.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice.catch(() => null);
    deferredPrompt = null;
    UI.hide(btn);
  });

  // 아이폰/아이패드 Safari 는 설치 버튼 이벤트가 없어서 안내 문구를 보여준다
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios && tip) UI.show(tip);
}

/** 게임 중 화면이 자동으로 꺼지지 않도록 (지원 브라우저만) */
export async function keepScreenOn() {
  try {
    if (!('wakeLock' in navigator) || wakeLock) return;
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => {
      wakeLock = null;
    });
  } catch {
    wakeLock = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && document.body.dataset.inGame === '1') keepScreenOn();
});
