import { Tag } from 'antd';
import type { ReactNode } from 'react';

/** 상태 태그 색 이름. 실제 색은 tokens.css의 같은 이름 토큰에 있다. */
export type StatusTone = 'danger' | 'warn' | 'caution' | 'error' | 'ok' | 'info' | 'neutral';

// 상태 태그는 모두 이 컴포넌트를 거친다. 화면 코드에 antd 색 이름(green·orange 등)을 직접 쓰지 않는다.
export function StatusTag({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return <Tag bordered className={`status-tag ${tone}`}>{children}</Tag>;
}
