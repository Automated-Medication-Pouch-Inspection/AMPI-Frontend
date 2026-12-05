// 상단 탭. 통계(S-11)는 이후 단계에서 제공하므로 자리만 표시한다.
export const navigation = [
  { path: '/live', label: '실시간 검수' },
  { path: '/history', label: '검수 이력' },
  { path: '/devices', label: '장비 상태' },
] as const;

export const upcomingNavigation = ['통계'] as const;
