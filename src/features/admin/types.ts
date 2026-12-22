import type { DeviceComponents, DeviceConnection, MaskingStatus } from '../inspections/types';

// S-13 운영자 콘솔(V1-901~905) 계약 가정. 서버팀 확정 전 임시값이다(회의 안건 45~54).

/**
 * 운영자가 보는 장비 한 대(V1-901). 약국의 검수 내용은 담지 않는다(임시값, 회의 안건 47):
 * 처방 패턴·촬영 이미지·AI 결과·약사 판정·메모는 이 응답에 없다.
 */
export interface AdminDevice {
  id: string;
  /** 장비 이름은 약국 안에서만 고유하다(예: 1호기). 화면에는 약국 이름과 함께 표시한다. */
  name: string;
  pharmacy: { id: string; name: string };
  connection: DeviceConnection;
  components: DeviceComponents;
  maskingStatus: MaskingStatus;
  /** 검수가 중단된 시각. 연결돼 있으면 null. */
  offlineSince: string | null;
  softwareVersion: string;
  modelVersion: string;
}

export interface AdminOverview {
  /** 서버가 상태를 모은 시각. 실시간으로 바뀌지 않으므로 화면에 함께 표시한다. */
  generatedAt: string;
  devices: AdminDevice[];
}
