import { Alert } from 'antd';
import { serverMode } from '../../lib/api/mode';

/** 지금 보는 값이 어디서 왔는지 모든 업무 화면 위에 알린다. */
export function DemoNotice() {
  return (
    <Alert
      type="info"
      showIcon
      message={serverMode
        ? '서버 연결 중 · 지금은 로그인과 약국 선택만 실제 서버에 연결됐습니다. 새 이상 약포지가 생겨도 이 화면에서 알리지 않습니다.'
        : '시연 데이터 · 서버와 AI가 연결되지 않은 프런트엔드 기본 화면입니다.'}
    />
  );
}
