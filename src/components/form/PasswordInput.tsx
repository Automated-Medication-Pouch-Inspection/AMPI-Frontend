import { Button, Input } from 'antd';
import type { InputRef } from 'antd';
import { forwardRef, useState, type ChangeEvent } from 'react';

// 비밀번호 칸 + 보기 버튼. antd Input.Password의 눈 아이콘은 키보드로 누를 수 없어 따로 버튼을 둔다.
interface Props {
  id: string;
  name: string;
  autoComplete: 'current-password' | 'new-password';
  value: string;
  invalid: boolean;
  describedBy?: string;
  readOnly?: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}

export const PasswordInput = forwardRef<InputRef, Props>(function PasswordInput({ id, name, autoComplete, value, invalid, describedBy, readOnly, onChange }, ref) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="password-row">
      <Input
        id={id}
        ref={ref}
        type={visible ? 'text' : 'password'}
        name={name}
        autoComplete={autoComplete}
        spellCheck={false}
        autoCapitalize="none"
        value={value}
        status={invalid ? 'error' : undefined}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        readOnly={readOnly}
        onChange={onChange}
      />
      <Button aria-pressed={visible} aria-controls={id} onClick={() => setVisible(current => !current)}>
        {/* 이름은 그대로 두고 켜짐 상태는 aria-pressed로 알린다(이름과 상태를 같이 바꾸면 화면 읽기 프로그램이 반대로 읽힐 수 있음). */}
        비밀번호 보기
      </Button>
    </div>
  );
});
