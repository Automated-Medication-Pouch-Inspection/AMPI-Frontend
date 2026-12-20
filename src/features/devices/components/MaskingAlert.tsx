import type { Device } from '../../inspections/types';
import { maskingWarning } from '../deviceRules';

// 마스킹 미작동 경고(V1-207 "최고 수준 경고"). 상태 표시 중 가장 강한 모양(위험 색 채움)으로 화면 맨 위에 둔다.
// 장비 마스킹이 실패·확인 불가인 동안 계속 보이며 닫을 수 없다. 이미지 차단은 MaskedImage가 한다.
export function MaskingAlert({ devices }: { devices: Device[] }) {
  const failed = devices.filter(device => device.maskingStatus !== 'ok');
  if (!failed.length) return null;
  return (
    <div className="critical-alert" role="alert" data-testid="masking-alert">
      <strong>개인정보 보호 경고</strong>
      <ul>
        {failed.map(device => <li key={device.id}>{maskingWarning(device)}</li>)}
      </ul>
      <span>장비의 마스킹 설정을 확인하고, 해결되지 않으면 장비 공급사에 문의하세요.</span>
    </div>
  );
}
