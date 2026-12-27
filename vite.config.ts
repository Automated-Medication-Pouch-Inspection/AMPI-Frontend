import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // 오타가 나면 조용히 가상 데이터로 켜지지 않고 여기서 멈춘다.
  if (env.VITE_API_MODE && !['mock', 'server'].includes(env.VITE_API_MODE)) {
    throw new Error(`VITE_API_MODE는 mock 또는 server여야 합니다(지금 값: ${env.VITE_API_MODE}).`);
  }
  return {
    plugins: [react()],
    server: {
      proxy: {
        // 브라우저는 자기 주소의 /api/v1만 부르고, 개발 서버가 백엔드로 넘긴다. 그래야 로그인 쿠키가 이 주소에 남는다.
        // Origin은 바꾸지 않는다. 백엔드가 허용한 주소(localhost:3000, localhost:5173)에서만 로그인된다.
        // API_PROXY_TARGET에는 VITE_를 붙이지 않는다(브라우저 코드에 들어가지 않게).
        '/api/v1': { target: env.API_PROXY_TARGET || 'http://127.0.0.1:8000', changeOrigin: true },
      },
    },
  };
});
