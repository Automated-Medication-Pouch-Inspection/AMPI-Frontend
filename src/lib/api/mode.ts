/**
 * 데이터를 어디서 받는지. 앱 전체를 한 번에 바꾼다(화면마다 따로 바꾸지 않는다).
 * - mock(기본): 가상 데이터와 가상 로그인
 * - server: 실제 서버. 아직 연결하지 않은 화면은 가상 값 대신 안내를 보여 준다(app/PendingPage.tsx).
 * 허용하지 않는 값은 vite.config.ts가 시작할 때 막는다.
 */
export const serverMode = import.meta.env.VITE_API_MODE === 'server';
