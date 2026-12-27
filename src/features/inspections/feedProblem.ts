import type { FeedProblem } from './feedStore';

/** 새 검수 결과를 받지 못하는 이유의 문구. title은 화면 맨 위 띠, short는 최신 촬영 칸에 쓴다. */
export const feedProblemText: Record<FeedProblem, { title: string; short: string }> = {
  offline: { title: '이 브라우저의 네트워크 연결이 끊겼습니다', short: '이 브라우저의 네트워크 연결 끊김' },
  network: { title: '서버가 응답하지 않습니다', short: '서버 응답 없음' },
  server: { title: '서버 오류로 새 검수 결과를 받지 못하고 있습니다', short: '서버 오류' },
  format: { title: '서버가 보낸 검수 결과를 읽을 수 없습니다', short: '읽을 수 없는 서버 응답' },
  forbidden: { title: '이 약국의 검수 결과를 볼 수 있는지 확인하지 못했습니다', short: '약국 접근 권한 확인 안 됨' },
  expired: { title: '로그인이 만료돼 새 검수 결과를 받지 못하고 있습니다', short: '로그인 만료' },
};
