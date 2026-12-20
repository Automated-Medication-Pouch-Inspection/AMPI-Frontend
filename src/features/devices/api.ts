import { checkAuthError } from '../../lib/api/client';
import * as mock from '../../mocks/mockDevices';
import type { DeviceInfo } from './types';

// 장비 정보 API 연동 지점(S-06, V1-201~207). 지금은 개발용 가상 서버(mocks/mockDevices.ts)를 부른다.
// 서버 연동 시 이 파일만 request()로 바꾼다. 화면은 이 함수들만 쓴다.
//
// 계약 가정(서버팀 확인 필요, 회의 안건 32):
// - 선택한 약국의 장비만 돌려준다. 약국 ID를 주소에 넣지 않는다(서버가 세션으로 정한다). 약국의 모든 역할이 볼 수 있다.
// - 연결·구성 요소·세션·마스킹 상태는 이 응답에 넣지 않고 실시간 이벤트(device.status·session.status·masking.status)와
//   첫 화면 스냅샷으로 받는다(features/inspections/realtime.ts). 두 값이 어긋나지 않게 상태의 출처를 하나로 둔다.
// - 이 응답에는 자주 바뀌지 않는 값만 있다: 소프트웨어·모델 버전(V1-206), 마지막 촬영 시각(V1-205), 등록일.
// - 401이면 인증 기능에 알려 다시 로그인하게 한다(checkAuthError). 없는 장비는 404.

/** GET /devices */
export function fetchDevices(): Promise<DeviceInfo[]> {
  return mock.listDevices().catch(checkAuthError);
}

/** GET /devices/:id */
export function fetchDevice(deviceId: string): Promise<DeviceInfo> {
  return mock.getDevice(deviceId).catch(checkAuthError);
}
