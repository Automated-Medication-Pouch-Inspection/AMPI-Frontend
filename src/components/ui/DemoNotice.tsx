import { Alert } from 'antd';
import { serverMode } from '../../lib/api/mode';

/** 지금 보는 값이 어디서 왔는지 모든 업무 화면 위에 알린다. */
export function DemoNotice() {
  return (
    <Alert
      type="info"
      showIcon
      message={serverMode
        ? '서버 연결 중 · 로그인, 약국 선택, 실시간 검수, 약포지 판정, 검수 이력이 실제 서버에 연결됐습니다. 다른 화면은 아직 준비 중입니다.'
        : '시연 데이터 · 서버와 AI가 연결되지 않은 프런트엔드 기본 화면입니다.'}
    />
  );
}
