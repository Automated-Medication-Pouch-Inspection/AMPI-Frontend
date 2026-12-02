import type { ReactNode } from 'react';

// 입력 칸(인증·계정 화면 공통): 라벨, 도움말, 칸 바로 아래 오류(aria-describedby로 연결).
interface Props {
  id: string;
  label: string;
  error?: string;
  help?: ReactNode;
  children: (describedBy: string | undefined) => ReactNode;
}

export function FormField({ id, label, error, help, children }: Props) {
  const helpId = help ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, helpId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(describedBy)}
      {error && <p id={errorId} className="field-error">{error}</p>}
      {help && <p id={helpId} className="muted small field-help">{help}</p>}
    </div>
  );
}
