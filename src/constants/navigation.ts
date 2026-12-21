// 상단 탭. 통계(S-11)는 상단 탭으로 연다(D-014).
export const navigation = [
  { path: '/live', label: '실시간 검수' },
  { path: '/history', label: '검수 이력' },
  { path: '/devices', label: '장비 상태' },
  { path: '/stats', label: '통계' },
] as const;
