import { defineConfig, loadEnv } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// 개발 모드:  npm run dev        -> http://localhost:5173 (PC 테스트)
// HTTPS 개발: npm run dev:https  -> https://<PC의 IP>:5173 (같은 와이파이의 스마트폰 + 마이크 테스트)
// 빌드:       npm run build      -> dist/ 폴더 생성, Express 서버(npm start)가 dist/를 서비스
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const serverPort = Number(env.PORT) || 3000;
  // localhost 대신 127.0.0.1 사용 (Node 18+ 에서 localhost → ::1 로 해석되어 프록시가 실패하는 문제 방지)
  const target = `http://127.0.0.1:${serverPort}`;

  return {
    root: 'client',
    publicDir: 'public',
    plugins: mode === 'https' ? [basicSsl({ name: 'jongno-yajang-dev' })] : [],
    server: {
      host: true,
      port: 5173,
      strictPort: true,
      // client/ 바깥의 shared/layout.js (서버와 공용 데이터) 를 읽을 수 있도록 허용
      fs: { allow: ['..'] },
      proxy: {
        '/api': { target, changeOrigin: true },
        '/health': { target, changeOrigin: true },
        '/socket.io': { target, ws: true, changeOrigin: true }
      }
    },
    preview: {
      host: true,
      port: 4173
    },
    build: {
      outDir: '../dist',
      emptyOutDir: true,
      target: 'es2020',
      chunkSizeWarningLimit: 1500
    }
  };
});
